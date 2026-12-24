//! Faster or slower speech at the same pitch, for podcasts. Short pieces are taken from the recording further apart than they're played, or
//! closer together, and each is laid over the end of the last where the two waves line up best, so the join can't be heard.

/// Seconds in each piece, and how far either way to look for a better fit: a whole wave of the deepest voice.
const HOP: f64 = 0.02;
const REACH: f64 = 0.01;

pub struct Stretch {
    pub speed: f64, ch: usize, hop: usize, reach: usize,
    /// What's come in and may still be needed, from frame `base` on. `mono` is the same with its channels added up, and `low` is that again
    /// with every `thin` frames made into one, which is enough to find roughly where a wave fits and far quicker to search.
    buf: Vec<f32>, mono: Vec<f32>, low: Vec<f32>, thin: usize, base: usize,
    /// Where the last piece ran on to, which piece is next, frames taken in, and frames given out.
    tail: Option<usize>, k: usize, took: usize, gave: usize, fade: Vec<f32>,
}

impl Stretch {
    pub fn new(rate: u32, ch: usize, speed: f32) -> Stretch {
        let hop = ((rate as f64 * HOP) as usize).max(16);
        let thin = (rate as usize / 8000).max(1);
        Stretch {
            speed: speed as f64, ch, hop, reach: ((rate as f64 * REACH) as usize).next_multiple_of(thin), buf: vec![], mono: vec![], low: vec![], thin, base: 0, tail: None, k: 0, took: 0, gave: 0,
            fade: (0..hop).map(|i| 0.5 - 0.5 * ((i as f32 + 0.5) / hop as f32 * std::f32::consts::PI).cos()).collect(),
        }
    }

    pub fn push(&mut self, more: &[f32]) -> Vec<f32> { self.took += more.len() / self.ch; self.feed(more); self.run() }

    /// What's left once nothing more is coming. All together it's exactly as long as it should be.
    pub fn finish(mut self) -> Vec<f32> {
        let (want, mut out) = (((self.took as f64 / self.speed).round() as usize).saturating_sub(self.gave) * self.ch, vec![]);
        while out.len() < want { self.feed(&vec![0.0; self.hop * self.ch]); out.extend(self.run()) }
        out.truncate(want);
        out
    }

    fn feed(&mut self, more: &[f32]) {
        self.buf.extend_from_slice(more);
        self.mono.extend(more.chunks_exact(self.ch).map(|f| f.iter().sum::<f32>()));
        self.low.extend(self.mono[self.low.len() * self.thin..].chunks_exact(self.thin).map(|c| c.iter().sum::<f32>()));
    }

    fn run(&mut self) -> Vec<f32> {
        let (hop, ch, mut out) = (self.hop, self.ch, vec![]);
        loop {
            let want = (self.k as f64 * hop as f64 * self.speed).round() as usize;
            if self.base + self.mono.len() < want + self.reach + hop * 2 + self.thin { break }
            let from = match self.tail {
                None => { out.extend_from_slice(&self.buf[..hop * ch]); 0 }
                Some(t) => {
                    let p = self.fit(want, t);
                    let (a, b) = ((t - self.base) * ch, (p - self.base) * ch);
                    for i in 0..hop * ch { let f = self.fade[i / ch]; out.push(self.buf[a + i] * (1.0 - f) + self.buf[b + i] * f) }
                    p
                }
            };
            self.tail = Some(from + hop);
            self.k += 1;
            // Whatever's behind both the next piece and the end of this one is done with.
            let next = (self.k as f64 * hop as f64 * self.speed).round() as usize;
            let cut = next.saturating_sub(self.reach).min(from + hop).saturating_sub(self.base).min(self.mono.len()) / self.thin * self.thin;
            if cut > 0 { self.buf.drain(..cut * ch); self.mono.drain(..cut); self.low.drain(..cut / self.thin); self.base += cut }
        }
        self.gave += out.len() / ch;
        out
    }

    /// The place near `want` that carries on best from `tail`: roughly first, and then to the frame.
    fn fit(&self, want: usize, tail: usize) -> usize {
        let (t, thin) = (tail - self.base, self.thin);
        let shape: Vec<f32> = self.mono[t..t + self.hop].chunks_exact(thin).map(|c| c.iter().sum()).collect();
        let first = want.saturating_sub(self.reach).max(self.base).div_ceil(thin) * thin;
        let coarse = best(want, (first..=want + self.reach).step_by(thin), |p| { let i = (p - self.base) / thin; like(&shape, &self.low[i..i + shape.len()]) });
        if thin == 1 { return coarse }
        let near = coarse.saturating_sub(thin).max(self.base)..=(coarse + thin).min(want + self.reach);
        best(coarse, near, |p| { let i = p - self.base; like(&self.mono[t..t + self.hop], &self.mono[i..i + self.hop]) })
    }
}

/// The likeliest place. The one asked for wins unless another is really better, so silence and noise stay where they are.
fn best(home: usize, places: impl Iterator<Item = usize>, score: impl Fn(usize) -> f32) -> usize {
    let (mut top, mut at) = (1e-6, home);
    for p in places { let s = score(p); if s > top { (top, at) = (s, p) } }
    at
}

/// How alike two waves are, whichever's louder: 1 is the same shape. In lanes of eight, which the compiler turns into single steps.
fn like(a: &[f32], b: &[f32]) -> f32 {
    let (mut dot, mut aa, mut bb) = ([0f32; 8], [0f32; 8], [0f32; 8]);
    for (x, y) in a.as_chunks::<8>().0.iter().zip(b.as_chunks::<8>().0) { for i in 0..8 { dot[i] += x[i] * y[i]; aa[i] += x[i] * x[i]; bb[i] += y[i] * y[i] } }
    let all = |v: [f32; 8]| v.iter().sum::<f32>();
    all(dot) / (all(aa) * all(bb)).sqrt().max(1e-9)
}
