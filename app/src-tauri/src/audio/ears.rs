//! Listening for real. A song goes through here once from end to end, and what comes out is how fast it is, what key it's in, how lively
//! it feels, where its beats and big moments are, and whether a lossless file was made from one that wasn't. It's all sums on the sound
//! itself: nothing is looked up, and there's no model.
use realfft::{RealFftPlanner, RealToComplex, num_complex::Complex32};
use serde::Serialize;
use std::{f32::consts::TAU, sync::Arc};

/// Goes up when the sums here change enough that songs are worth listening to again.
pub const VERSION: i64 = 1;
/// How finely pitch is split up when looking for beats, and how many steps there are in a semitone when looking for the key.
pub const BANDS: usize = 32;
const FINE: usize = 10;
/// Beats are looked for in this much of a song. A mix that goes on for hours hasn't got one tempo anyway.
const MOST: usize = 15 * 60;

/// What's wrong with a file that says it's lossless, if anything.
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Flaw {
    #[default] None,
    /// The sound stops dead where an MP3 or something like it would have cut it off.
    Lossy,
    /// A high sample rate with nothing in it that a CD couldn't hold.
    Upsampled,
    /// 24 bits, the last eight of which are always empty.
    Padded,
}
impl Flaw {
    pub fn code(self) -> i64 { self as i64 }
}

/// What a song turned out to be.
#[derive(Clone, Debug, Default)]
pub struct Report {
    /// Beats a minute, or nought if there's no steady beat.
    pub tempo: f32,
    /// How plain the beat is.
    pub sure: f32,
    /// 0 to 11 are C to B major, 12 to 23 are C to B minor.
    pub key: Option<u8>,
    /// How lively it feels, from 1 to 100.
    pub energy: u8,
    /// How far the loud parts stick out, in decibels, the way DR meters count it.
    pub range: u8,
    /// Where the sound stops dead, in Hz. Nought if it doesn't.
    pub top: u32,
    pub flaw: Flaw,
    pub score: Score,
}

/// How a song goes, moment by moment, for pictures that move with it.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Score {
    /// How many rows there are in a second. Each is eight loudnesses, from the lowest sounds to the highest, and 255 is as loud as this song gets.
    pub fps: f32,
    pub rows: Vec<u8>,
    /// When every beat is, and which of the first four starts a bar.
    pub beats: Vec<f32>,
    pub first: u8,
    /// When it takes off, and by how much, from 0 to 1.
    pub drops: Vec<(f32, f32)>,
    pub tempo: f32,
}

/// One size of transform, with everything it needs to be used over and over.
struct Lens { fft: Arc<dyn RealToComplex<f32>>, bell: Vec<f32>, take: Vec<f32>, out: Vec<Complex32>, spare: Vec<Complex32>, scale: f32 }
impl Lens {
    fn new(n: usize) -> Lens {
        let fft = RealFftPlanner::new().plan_fft_forward(n);
        // A tone as loud as can be comes to one.
        Lens { bell: (0..n).map(|i| 0.5 - 0.5 * (TAU * i as f32 / n as f32).cos()).collect(), take: fft.make_input_vec(), out: fft.make_output_vec(), spare: fft.make_scratch_vec(), scale: (4.0 / n as f32).powi(2), fft }
    }
    fn look(&mut self, s: &[f32]) {
        for ((t, s), b) in self.take.iter_mut().zip(s).zip(&self.bell) { *t = s * b }
        let _ = self.fft.process_with_scratch(&mut self.take, &mut self.out, &mut self.spare);
    }
    fn power(&self, k: usize) -> f32 { self.out[k].norm_sqr() * self.scale }
}

/// How much to look at together, about 46 ms whatever the rate, and which bins of that make up each band.
fn split(rate: u32) -> (usize, Vec<(usize, usize)>) {
    let win = ((rate as f32 * 0.046).log2().round().exp2() as usize).clamp(256, 16384);
    let (hz, half) = (rate as f32 / win as f32, win / 2);
    let mel = |f: f32| 2595.0 * (1.0 + f / 700.0).log10();
    let (from, to) = (mel(30.0), mel((rate as f32 / 2.0).min(16000.0)));
    let edge = |i: usize| (((10f32.powf((from + (to - from) * i as f32 / BANDS as f32) / 2595.0) - 1.0) * 700.0 / hz).round() as usize).clamp(1, half);
    (win, (0..BANDS).map(|i| (edge(i), edge(i + 1).max(edge(i) + 1))).collect())
}
fn banded(power: &[f32], bins: &[(usize, usize)]) -> [f32; BANDS] {
    let mut b = [0.0; BANDS];
    for (b, &(from, to)) in b.iter_mut().zip(bins) { *b = power[from..to.min(power.len())].iter().sum::<f32>().sqrt() }
    b
}

/// Only the part of listening that beats need, for sound that never ends.
pub struct Skim { near: Lens, bins: Vec<(usize, usize)>, win: usize, rate: f32, wait: Vec<f32> }
impl Skim {
    pub fn new(rate: u32) -> Skim { let (win, bins) = split(rate); Skim { near: Lens::new(win), bins, win, rate: rate as f32, wait: vec![] } }
    /// Rows in a second.
    pub fn fps(&self) -> f32 { self.rate / (self.win / 4) as f32 }
    pub fn push(&mut self, sound: &[f32], ch: usize, rows: &mut Vec<[f32; BANDS]>) {
        self.wait.extend(sound.chunks_exact(ch).map(|f| f.iter().sum::<f32>() / ch as f32));
        let mut at = 0;
        while at + self.win <= self.wait.len() {
            self.near.look(&self.wait[at..at + self.win]);
            let power: Vec<f32> = (0..self.win / 2).map(|k| self.near.power(k)).collect();
            rows.push(banded(&power, &self.bins));
            at += self.win / 4;
        }
        self.wait.drain(..at);
    }
}

pub struct Ears {
    rate: f32, ch: usize, win: usize, hop: usize,
    /// Both ears together, waiting to be looked at, and how much of it already has been: by the short lens and by the long one.
    wait: Vec<f32>, short: usize, long: usize,
    near: Lens, far: Lens,
    /// Which bins make up each band.
    bins: Vec<(usize, usize)>,
    bands: Vec<[f32; BANDS]>,
    /// Loudness of every 100 Hz or so, in decibels, added up over the song. Moments with a lot of treble count for the most: only those
    /// can show where it's been cut off.
    cells: Vec<f64>, wide: usize, loud: f64,
    /// How much there is of each note, a tenth of a semitone apart, and the same for each long look.
    notes: Vec<f32>, chords: Vec<[f32; 12]>, tune: (f32, f32),
    /// Whether anything has been in the last eight bits, and how much there's been that isn't silence.
    deep: bool, some: u64,
    /// Loudness and peak of every three seconds, for each channel.
    blocks: Vec<Vec<(f64, f32)>>, run: Vec<(f64, f32)>, n: usize,
}

impl Ears {
    pub fn new(rate: u32, ch: usize) -> Ears {
        let (win, bins) = split(rate);
        let (hz, half) = (rate as f32 / win as f32, win / 2);
        let wide = (100.0 / hz).round().max(1.0) as usize;
        Ears {
            rate: rate as f32, ch, win, hop: win / 4, wait: vec![], short: 0, long: 0, near: Lens::new(win), far: Lens::new(win * 8),
            bins, bands: vec![], cells: vec![0.0; half / wide], wide, loud: 0.0,
            notes: vec![0.0; 12 * FINE], chords: vec![], tune: (0.0, 0.0), deep: false, some: 0, blocks: vec![vec![]; ch], run: vec![(0.0, 0.0); ch], n: 0,
        }
    }

    pub fn push(&mut self, sound: &[f32]) {
        let (part, three) = (1.0 / self.ch as f32, (self.rate * 3.0) as usize);
        for f in sound.chunks_exact(self.ch) {
            let mut sum = 0.0;
            for (r, &s) in self.run.iter_mut().zip(f) {
                sum += s;
                r.0 += (s * s) as f64;
                r.1 = r.1.max(s.abs());
                if s != 0.0 { self.some += 1; if !self.deep { self.deep = (s * 32768.0).fract() != 0.0 } }
            }
            self.wait.push(sum * part);
            self.n += 1;
            if self.n == three { for (b, r) in self.blocks.iter_mut().zip(&mut self.run) { b.push((r.0 / three as f64, r.1)); *r = (0.0, 0.0) } self.n = 0 }
        }
        while self.short + self.win <= self.wait.len() { self.glance(); self.short += self.hop }
        while self.long + self.win * 8 <= self.wait.len() { self.gaze(); self.long += self.win * 4 }
        // What both have finished with can go.
        let done = self.short.min(self.long);
        if done > 1 << 18 { self.wait.drain(..done); self.short -= done; self.long -= done }
    }

    /// A short look: when things happen, and how high the sound goes.
    fn glance(&mut self) {
        self.near.look(&self.wait[self.short..self.short + self.win]);
        let power: Vec<f32> = (0..self.win / 2).map(|k| self.near.power(k)).collect();
        if self.bands.len() * self.hop < MOST * self.rate as usize {
            self.bands.push(banded(&power, &self.bins));
        }
        if power[1..].iter().sum::<f32>() < 1e-5 { return }
        let level: Vec<f32> = power.chunks_exact(self.wide).map(|p| 10.0 * (p.iter().sum::<f32>() + 1e-17).log10()).collect();
        let near = |hz: f32| ((hz / self.rate * self.win as f32) as usize / self.wide).min(level.len() - 1);
        let high = &level[near(9_000.0)..=near(14_000.0)];
        let much = ((high.iter().sum::<f32>() / high.len() as f32 + 110.0) / 40.0).clamp(0.05, 1.0).powi(2) as f64;
        self.loud += much;
        for (c, v) in self.cells.iter_mut().zip(&level) { *c += *v as f64 * much }
    }

    /// A long look, which can tell notes apart: which ones are sounding.
    fn gaze(&mut self) {
        self.far.look(&self.wait[self.long..self.long + self.win * 8]);
        let hz = self.rate / (self.win * 8) as f32;
        let (from, to) = ((60.0 / hz) as usize + 1, ((2200.0 / hz) as usize).min(self.win * 4 - 2));
        let p: Vec<f32> = (from - 1..=to + 1).map(|k| self.far.power(k).sqrt()).collect();
        let top = p.iter().copied().fold(0.0, f32::max);
        let mut now = [0f32; 12 * FINE];
        if top > 1e-4 {
            for i in 1..p.len() - 1 {
                let (a, b, c) = (p[i - 1], p[i], p[i + 1]);
                if b < top * 0.02 || b < a || b <= c { continue }
                // Between bins, where the tip of the hill really is.
                let at = 0.5 * (a - c) / (a - 2.0 * b + c).min(-1e-12);
                let note = 12.0 * (((from + i - 1) as f32 + at) * hz / 440.0).log2() + 9.0;
                let much = (b / top).sqrt();
                let off = (note - note.round()) * TAU;
                self.tune.0 += off.cos() * much; self.tune.1 += off.sin() * much;
                // What sounds like this note could also be ringing along with one an octave, a twelfth or two octaves below.
                for (h, by) in [(0.0, 1.0), (12.0, 0.5), (19.02, 0.35), (24.0, 0.2)] {
                    let slot = ((note - h) * FINE as f32).round().rem_euclid((12 * FINE) as f32) as usize % (12 * FINE);
                    now[slot] += much * by;
                }
            }
        }
        let top = now.iter().copied().fold(1e-9, f32::max);
        let mut chord = [0.0; 12];
        for (i, v) in now.iter().enumerate() { self.notes[i] += v / top; chord[((i + FINE / 2) / FINE) % 12] += v / top }
        self.chords.push(chord);
    }

    /// Everything's been heard. `lufs` is how loud it was, `lossless` whether the file says nothing's been left out, `bits` how deep it says
    /// it is, and `kind` the genre it's tagged with, which settles whether a song is fast or half as fast when it could be either.
    pub fn finish(self, lufs: Option<f64>, lossless: bool, bits: Option<u32>, kind: &str) -> Report {
        let fps = self.rate / self.hop as f32;
        let beat = rhythm(&self.bands, fps, leaning(kind));
        let key = key(&self.notes, self.tune);
        let c = self.levels();
        let ((top, sharp), up) = (self.edge(&c), self.thin(&c));
        let flaw = match () {
            _ if !lossless || self.some < 100_000 => Flaw::None,
            _ if sharp && (9_000.0..19_700.0).contains(&top) => Flaw::Lossy,
            _ if up > 0.0 => Flaw::Upsampled,
            _ if bits == Some(24) && !self.deep => Flaw::Padded,
            _ => Flaw::None,
        };
        let (tempo, sure, beats) = beat.unwrap_or_default();
        let score = score(&self.bands, &self.chords, fps, beats, tempo);
        Report { tempo, sure, key, energy: energy(&self.bands, fps, lufs, sure), range: self.range(), top: match flaw { Flaw::Upsampled => up as u32, _ if sharp => top as u32, _ => 0 }, flaw, score }
    }

    /// How loud every 100 Hz or so was, smoothed a little. Nothing, if there's been too little to go by.
    fn levels(&self) -> Vec<f32> {
        if self.loud < 5.0 { return vec![] }
        let c: Vec<f32> = self.cells.iter().map(|v| (v / self.loud) as f32).collect();
        (0..c.len()).map(|i| { let l = &c[i.saturating_sub(1)..(i + 2).min(c.len())]; l.iter().sum::<f32>() / l.len() as f32 }).collect()
    }
    /// For high sample rates: how far up the sound goes, if there's nothing at all above what a CD or DVD could hold. Even the quietest
    /// microphone hisses up there.
    fn thin(&self, c: &[f32]) -> f32 {
        let step = self.rate / self.win as f32 * self.wide as f32;
        let near = |hz: f32| ((hz / step) as usize).min(c.len() - 1);
        if self.rate < 80_000.0 || c.is_empty() { return 0.0 }
        let below = c[near(15_000.0)..near(19_000.0)].iter().sum::<f32>() / (near(19_000.0) - near(15_000.0)) as f32;
        let above = c[near(27_000.0)..near(self.rate * 0.45)].iter().copied().fold(f32::MIN, f32::max);
        if above > -135.0 || below - above < 45.0 { return 0.0 }
        (near(19_000.0)..c.len()).find(|&i| c[i] < below - 20.0).map_or(0.0, |i| i as f32 * step)
    }
    /// Where the sound stops, and whether it does so all at once. Real sound fades out towards the top. An encoder's cut is a cliff.
    fn edge(&self, c: &[f32]) -> (f32, bool) {
        let step = self.rate / self.win as f32 * self.wide as f32;
        if c.len() < 100 { return (0.0, false) }
        let mean = |a: usize, b: usize| { let l = &c[a.min(c.len() - 1)..b.clamp(a.min(c.len() - 1) + 1, c.len())]; l.iter().sum::<f32>() / l.len() as f32 };
        let near = |hz: f32| (hz / step) as usize;
        // The quietest there is up there is the floor: rounding, or nothing at all.
        let floor = c[near(9000.0).min(c.len() - 1)..c.len() - 1].iter().copied().fold(0.0, f32::min);
        let Some(e) = (near(8000.0)..c.len()).rev().find(|&i| c[i] > floor + 8.0) else { return (0.0, false) };
        let gap = c.len() - 1 - e;
        if gap < near(400.0) + 2 { return (0.0, false) }
        let drop = mean(e.saturating_sub(near(1000.0)), e.saturating_sub(near(150.0))) - mean(e + near(200.0) + 1, e + near(1000.0) + 1);
        ((e + 1) as f32 * step, floor < -100.0 && drop > 15.0)
    }

    fn range(&self) -> u8 {
        let one = |l: &Vec<(f64, f32)>| {
            if l.len() < 5 { return None }
            let (mut rms, mut top): (Vec<f64>, Vec<f32>) = l.iter().map(|b| (b.0 * 2.0, b.1)).unzip();
            rms.sort_by(|a, b| b.total_cmp(a)); top.sort_by(|a, b| b.total_cmp(a));
            let n = (l.len() / 5).max(1);
            let loud = (rms[..n].iter().sum::<f64>() / n as f64).sqrt();
            (loud > 0.0 && top[1] > 0.0).then(|| 20.0 * (top[1] as f64 / loud).log10())
        };
        let l: Vec<f64> = self.blocks.iter().filter_map(one).collect();
        if l.is_empty() { 0 } else { (l.iter().sum::<f64>() / l.len() as f64).round().clamp(1.0, 40.0) as u8 }
    }
}

/// Where a kind of music's tempo usually is, and how strictly. Without a word for it, most songs are somewhere around 125.
pub fn leaning(kind: &str) -> (f32, f32) {
    let k = kind.to_lowercase();
    let has = |l: &[&str]| l.iter().any(|w| k.contains(w));
    match () {
        _ if has(&["drum & bass", "drum and bass", "drum n bass", "drum'n'bass", "dnb", "d&b", "jungle", "neurofunk", "breakcore"]) => (172.0, 0.25),
        _ if has(&["hardcore techno", "happy hardcore", "gabber", "nightcore", "eurobeat"]) => (165.0, 0.3),
        _ if has(&["dubstep", "trap", "future bass", "riddim"]) => (142.0, 0.3),
        _ if has(&["trance"]) => (136.0, 0.25),
        _ if has(&["house", "techno", "disco", "garage", "electro"]) => (124.0, 0.35),
        _ if has(&["hip hop", "hip-hop", "rap", "lo-fi", "lofi", "r&b", "rnb", "soul", "reggae", "trip hop", "trip-hop", "downtempo", "chill"]) => (92.0, 0.4),
        _ if has(&["punk", "metal", "thrash"]) => (135.0, 0.7),
        _ => (125.0, 0.8),
    }
}

/// How loud each band is to an ear, against the loud parts of this song.
pub fn heard(bands: &[[f32; BANDS]]) -> Option<Vec<[f32; BANDS]>> {
    let mut l: Vec<f32> = bands.iter().map(|b| b.iter().copied().fold(0.0, f32::max)).collect();
    if l.len() < 200 { return None }
    let at = l.len() * 19 / 20;
    let top = *l.select_nth_unstable_by(at, f32::total_cmp).1;
    (top > 1e-6).then(|| bands.iter().map(|b| b.map(|v| (1.0 + 300.0 * v / top).ln())).collect())
}

/// How much is starting, moment by moment. A note that only wavers in pitch doesn't count as a new one.
pub fn starts(l: &[[f32; BANDS]], from: usize, to: usize) -> Vec<f32> {
    let mut out = vec![0.0; l.len()];
    for t in 2..l.len() {
        let was = &l[t - 2];
        out[t] = (from..to).map(|b| { let near = was[b].max(if b > 0 { was[b - 1] } else { 0.0 }).max(if b + 1 < BANDS { was[b + 1] } else { 0.0 }); (l[t][b] - near).max(0.0) }).sum();
    }
    out
}

/// A running mean over `n` on either side.
fn around(v: &[f32], n: usize) -> Vec<f32> {
    let mut sum = vec![0f64; v.len() + 1];
    for (i, x) in v.iter().enumerate() { sum[i + 1] = sum[i] + *x as f64 }
    (0..v.len()).map(|i| { let (a, b) = (i.saturating_sub(n), (i + n + 1).min(v.len())); ((sum[b] - sum[a]) / (b - a) as f64) as f32 }).collect()
}

/// Leaves only what sticks out, and makes quiet parts count as much as loud ones.
fn even(v: &[f32], fps: f32) -> Vec<f32> {
    let mean = around(v, (fps * 0.5) as usize);
    let v: Vec<f32> = v.iter().zip(&mean).map(|(a, m)| (a - m).max(0.0)).collect();
    // Nothing is ever quite on one moment, so each is spread over its neighbours a little.
    let v: Vec<f32> = (0..v.len()).map(|i| 0.5 * v[i] + 0.25 * (v[i.saturating_sub(1)] + v[(i + 1).min(v.len() - 1)])).collect();
    let power: Vec<f32> = v.iter().map(|x| x * x).collect();
    let all = power.iter().sum::<f32>() / power.len().max(1) as f32;
    let near = around(&power, (fps * 4.0) as usize);
    v.iter().zip(near).map(|(x, p)| x / (p + all * 0.05 + 1e-9).sqrt()).collect()
}

/// How much something is like itself so many moments later, for up to twelve seconds, averaged over the song.
fn again(v: &[f32]) -> Vec<f32> {
    const N: usize = 1024;
    let (there, back) = { let mut p = RealFftPlanner::<f32>::new(); (p.plan_fft_forward(2 * N), p.plan_fft_inverse(2 * N)) };
    let (mut take, mut out) = (there.make_input_vec(), there.make_output_vec());
    let (mut sum, mut n) = (vec![0f32; N], 0);
    let mut at = 0;
    while at == 0 || at + N <= v.len() {
        let part = &v[at..(at + N).min(v.len())];
        let mean = part.iter().sum::<f32>() / part.len() as f32;
        take.fill(0.0);
        for (t, x) in take.iter_mut().zip(part) { *t = x - mean }
        let _ = there.process(&mut take, &mut out);
        // Squashing it makes the tips of the hills sharper.
        for c in &mut out { *c = Complex32::new(c.norm_sqr().powf(0.35), 0.0) }
        let _ = back.process(&mut out, &mut take);
        if take[0] > 0.0 { for (s, t) in sum.iter_mut().zip(&take) { *s += t / take[0] } n += 1 }
        at += N / 2;
    }
    // Further apart there's less to compare, which would make long gaps look less alike than they are.
    sum.iter().enumerate().map(|(i, s)| s / n.max(1) as f32 / (1.0 - i as f32 / N as f32 * 0.9)).collect()
}

/// Tempo, how plain it is, and when the beats are.
pub fn rhythm(bands: &[[f32; BANDS]], fps: f32, (usual, loose): (f32, f32)) -> Option<(f32, f32, Vec<f32>)> {
    let l = heard(bands)?;
    // Everything together, then kicks and basses, then snares and claps.
    let [all, low, mid] = [(0, BANDS), (0, 3), (6, 24)].map(|(a, b)| even(&starts(&l, a, b), fps));
    let [a, k, m] = [&all, &low, &mid].map(|v| again(v));
    let at = |v: &[f32], lag: f32| { let i = lag as usize; if i + 1 >= v.len() { 0.0 } else { let f = lag - i as f32; v[i] * (1.0 - f) + v[i + 1] * f } };
    let alike = |lag: f32| 0.5 * at(&a, lag) + 0.3 * at(&k, lag) + 0.2 * at(&m, lag);
    // How well a beat this long explains what comes back when, in bars of four and in bars of three.
    let fits = |bpm: f32| {
        let p = 60.0 * fps / bpm;
        let one = alike(p);
        let four = (one + alike(2.0 * p) + 1.2 * alike(4.0 * p) + 0.5 * alike(8.0 * p)) / 3.7;
        let three = (one + 0.5 * alike(2.0 * p) + 1.2 * alike(3.0 * p) + 0.5 * alike(6.0 * p)) / 3.2;
        // Snares and claps usually fall on every other beat, which tells a tempo from half or twice of it.
        let turn = (at(&m, 2.0 * p) - at(&m, p)).max(0.0);
        // If nothing's the same one beat later, that isn't the beat, whatever happens after three of them.
        let (on, sane) = (four.max(three * 0.9), ((one + 0.02) / 0.08).clamp(0.3, 1.0));
        let far = (bpm / usual).log2() / loose;
        ((on + 0.5 * turn) * sane * (-0.5 * far * far).exp(), on * sane)
    };
    let (mut best, mut bpm) = ((0.0, 0.0, 0.0), 48.0);
    while bpm < 215.0 { let (s, on) = fits(bpm); if s > best.0 { best = (s, bpm, on) } bpm *= 1.004 }
    let (_, bpm, on) = best;
    if bpm == 0.0 { return None }
    // Kicks and snares say where the beat is. Hats are as often in between.
    let v: Vec<f32> = (0..all.len()).map(|i| 0.4 * all[i] + 0.7 * low[i] + 0.4 * mid[i]).collect();
    let beats = follow(&v, 60.0 * fps / bpm);
    if beats.len() < 16 { return None }
    // How much more is going on where the beats are than anywhere else.
    let mean = v.iter().sum::<f32>() / v.len() as f32;
    let hit = beats.iter().map(|&b| { let i = b.round() as usize; v[i.saturating_sub(1)..(i + 2).min(v.len())].iter().copied().fold(0.0, f32::max) }).sum::<f32>() / beats.len() as f32 / mean.max(1e-9);
    let sure = (on * 3.5).clamp(0.0, 1.0) * ((hit - 1.6) / 2.4).clamp(0.0, 1.0);
    // The length of a beat, going by sixteen at a time, so that one landing early or late doesn't matter.
    let n = 16.min(beats.len() / 2);
    let mut long: Vec<f32> = beats.windows(n + 1).map(|w| (w[n] - w[0]) / n as f32).collect();
    let half = long.len() / 2;
    let p = *long.select_nth_unstable_by(half, f32::total_cmp).1;
    (sure > 0.1).then(|| (60.0 * fps / p, sure, beats.iter().map(|b| (b + 2.0) / fps).collect()))
}

/// Follows the beat from start to end: each one lands where something starts, about a beat after the last.
fn follow(v: &[f32], p: f32) -> Vec<f32> {
    let (from, to) = ((p * 0.6) as usize, (p * 1.6) as usize);
    let cost: Vec<f32> = (from..=to).map(|d| { let x = (d as f32 / p).ln(); 90.0 * x * x }).collect();
    let (mut sum, mut last) = (vec![0f32; v.len()], vec![usize::MAX; v.len()]);
    for t in 0..v.len() {
        let mut best = (0.0, usize::MAX);
        for (i, c) in cost.iter().enumerate() { let d = from + i; if d > t { break } let s = sum[t - d] - c; if s > best.0 { best = (s, t - d) } }
        sum[t] = v[t] + best.0;
        last[t] = best.1;
    }
    // From the best of the last few, back to the start.
    let tail = v.len().saturating_sub(to);
    let Some(mut t) = (tail..v.len()).max_by(|&a, &b| sum[a].total_cmp(&sum[b])) else { return vec![] };
    let mut l = vec![];
    while t != usize::MAX {
        // The tip is usually between two moments.
        let (a, b, c) = (v[t.saturating_sub(1)], v[t], v[(t + 1).min(v.len() - 1)]);
        let by = if b >= a && b >= c && a - 2.0 * b + c < -1e-6 { (0.5 * (a - c) / (a - 2.0 * b + c)).clamp(-0.5, 0.5) } else { 0.0 };
        l.push(t as f32 + by);
        t = last[t];
    }
    l.reverse();
    // Beats before the first sound and after the last one aren't there.
    let loud = |i: f32| { let i = i as usize; v[i.saturating_sub(2)..(i + 3).min(v.len())].iter().any(|x| *x > 0.5) };
    let (a, b) = (l.iter().position(|&t| loud(t)).unwrap_or(0), l.iter().rposition(|&t| loud(t)).map_or(0, |i| i + 1));
    l.drain(b.max(a)..); l.drain(..a);
    l
}

/// Which notes belong to a key, and how much, from C (Krumhansl and Kessler, then Shaath, who measured it on dance music).
const MAJOR: [[f32; 12]; 2] = [[6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], [7.239, 3.503, 3.584, 2.845, 5.819, 4.559, 2.448, 6.991, 3.391, 4.557, 4.074, 4.46]];
const MINOR: [[f32; 12]; 2] = [[6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17], [7.003, 3.144, 4.36, 5.404, 3.672, 4.089, 3.907, 6.2, 3.634, 2.872, 5.555, 3.831]];
fn key(notes: &[f32], tune: (f32, f32)) -> Option<u8> {
    if notes.iter().sum::<f32>() < 20.0 { return None }
    // Whole recordings are often a little sharp or flat.
    let off = tune.1.atan2(tune.0) / TAU * FINE as f32;
    let mut c = [0f32; 12];
    for (i, v) in notes.iter().enumerate() {
        let at = (i as f32 - off) / FINE as f32;
        let near = at.round();
        c[near.rem_euclid(12.0) as usize % 12] += v * (1.0 - (at - near).abs() * 1.6).max(0.0);
    }
    let like = |of: &[f32; 12], by: usize| {
        let (ma, mb) = (c.iter().sum::<f32>() / 12.0, of.iter().sum::<f32>() / 12.0);
        let (mut ab, mut aa, mut bb) = (0.0, 0.0, 0.0);
        for i in 0..12 { let (a, b) = (c[(i + by) % 12] - ma, of[i] - mb); ab += a * b; aa += a * a; bb += b * b }
        ab / (aa * bb).sqrt().max(1e-9)
    };
    let (k, s) = (0..24).map(|k| { let of = if k < 12 { &MAJOR } else { &MINOR }; (k, of.iter().map(|p| like(p, k % 12)).sum::<f32>() / 2.0) }).max_by(|a, b| a.1.total_cmp(&b.1))?;
    (s > 0.35).then_some(k as u8)
}

/// How lively a song feels: how loud it is, how much is going on, how bright it is, and how plain its beat.
fn energy(bands: &[[f32; BANDS]], fps: f32, lufs: Option<f64>, sure: f32) -> u8 {
    let (Some(l), Some(lufs)) = (heard(bands), lufs) else { return 1 };
    let part = |v: f32, from: f32, to: f32| ((v - from) / (to - from)).clamp(0.0, 1.0);
    let busy = starts(&l, 0, BANDS).iter().sum::<f32>() / l.len() as f32 * fps / 86.0;
    let (mut high, mut all) = (0f64, 0f64);
    for b in bands { for (i, v) in b.iter().enumerate() { all += *v as f64; if i >= 14 { high += *v as f64 } } }
    let bright = (high / all.max(1e-9)) as f32;
    let e = 0.36 * part(lufs as f32, -24.0, -7.0) + 0.4 * part(busy, 0.4, 4.5) + 0.14 * part(bright, 0.03, 0.3) + 0.1 * sure;
    // Most songs land in the middle, so that's pulled apart a little.
    (e * e * (3.0 - 2.0 * e) * 100.0).round().clamp(1.0, 100.0) as u8
}

/// How the song goes, for pictures.
pub fn score(bands: &[[f32; BANDS]], chords: &[[f32; 12]], fps: f32, beats: Vec<f32>, tempo: f32) -> Score {
    let Some(l) = heard(bands) else { return Score::default() };
    // Eight wide bands, two moments at a time.
    const GROUPS: [(usize, usize); 8] = [(0, 1), (1, 3), (3, 6), (6, 10), (10, 15), (15, 21), (21, 27), (27, 32)];
    let mut tops = [0f32; 8];
    let wide: Vec<[f32; 8]> = l.chunks(2).map(|two| { let mut r = [0.0; 8]; for (g, &(a, b)) in GROUPS.iter().enumerate() { r[g] = two.iter().map(|t| t[a..b].iter().sum::<f32>()).sum::<f32>() / ((b - a) * two.len()) as f32; tops[g] = tops[g].max(r[g]) } r }).collect();
    let top = tops.iter().copied().fold(0.1, f32::max);
    // Each band has some room of its own, so the highs aren't always small.
    let rows = wide.iter().flat_map(|r| (0..8).map(|g| (r[g] / (0.5 * top + 0.5 * tops[g].max(0.1)) * 255.0).min(255.0) as u8).collect::<Vec<_>>()).collect();
    // The first beat of a bar is where the low end hits and the chords change.
    let low = starts(&l, 0, 2);
    let chord = |a: f32, b: f32| {
        let [a, b] = [a, b].map(|t| ((t * fps / 16.0 - 1.0).max(0.0).round() as usize).min(chords.len()));
        let mut c = [0f32; 12];
        for l in &chords[a..b.max(a)] { let all = l.iter().sum::<f32>().max(1e-9); for (c, v) in c.iter_mut().zip(l) { *c += v / all / (b - a) as f32 } }
        c
    };
    let mut bars = [0f32; 4];
    let gap = if tempo > 0.0 { 60.0 / tempo } else { 0.5 };
    for (i, &t) in beats.iter().enumerate() {
        let k = (t * fps) as usize;
        let kick = low[k.saturating_sub(3).min(low.len())..(k + 3).min(low.len())].iter().copied().fold(0.0, f32::max);
        let change = chord(t - 2.0 * gap, t).iter().zip(chord(t, t + 2.0 * gap)).map(|(a, b)| (a - b).abs()).sum::<f32>();
        bars[i % 4] += kick * 0.1 + change;
    }
    let first = (0..4).max_by(|&a, &b| bars[a].total_cmp(&bars[b])).unwrap_or(0) as u8;
    Score { fps: fps / 2.0, rows, drops: drops(&l, fps, &beats, 8.0), beats, first, tempo }
}

/// The moments a song takes off: it was calmer for a while, and from here on it isn't. `wait` is how many seconds of that have to be there.
pub fn drops(l: &[[f32; BANDS]], fps: f32, beats: &[f32], wait: f32) -> Vec<(f32, f32)> {
    let sec = |s: f32| (s * fps) as usize;
    let (all, low): (Vec<f32>, Vec<f32>) = l.iter().map(|b| (b.iter().sum::<f32>() / BANDS as f32, (b[0] + b[1] + b[2]) / 3.0)).unzip();
    let total = |v: &[f32]| { let mut s = vec![0f64; v.len() + 1]; for (i, x) in v.iter().enumerate() { s[i + 1] = s[i] + *x as f64 } s };
    let (sa, sl) = (total(&all), total(&low));
    let mean = |s: &[f64], a: usize, b: usize| { let (a, b) = (a.min(s.len() - 1), b.min(s.len() - 1)); if b > a { ((s[b] - s[a]) / (b - a) as f64) as f32 } else { 0.0 } };
    let mut by = around(&all, sec(1.0));
    let at = by.len() * 7 / 10;
    let loud = *by.select_nth_unstable_by(at, f32::total_cmp).1;
    let mut l: Vec<(f32, f32)> = vec![];
    for &t in beats {
        let i = sec(t);
        if i < sec(6.0) || i + sec(wait) > all.len() { continue }
        let [(after, before), (deep, thin)] = [&sa, &sl].map(|s| (mean(s, i, i + sec(8.0)), mean(s, i - sec(6.0), i - sec(0.1))));
        let jump = (after - before) / loud.max(0.1) + 0.5 * (deep - thin) / loud.max(0.1);
        // Less to go by has to be plainer.
        if after < loud * 0.9 || jump < if i + sec(4.0) > all.len() { 0.45 } else { 0.3 } { continue }
        match l.last_mut() { Some(x) if t - x.0 < 10.0 => if jump > x.1 { *x = (t, jump) }, _ => l.push((t, jump)) }
    }
    l.into_iter().map(|(t, j)| (t, j.min(1.0))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A little studio: drums and synths, put where they're wanted.
    struct Song { v: Vec<f32>, seed: u32 }
    const R: f32 = 44100.0;
    impl Song {
        fn new(secs: f32) -> Song { Song { v: vec![0.0; (secs * R) as usize], seed: 9 } }
        fn hiss(&mut self) -> f32 { self.seed ^= self.seed << 13; self.seed ^= self.seed >> 17; self.seed ^= self.seed << 5; self.seed as f32 / u32::MAX as f32 * 2.0 - 1.0 }
        fn add(&mut self, t: f32, secs: f32, mut f: impl FnMut(f32, f32) -> f32) {
            let from = (t * R).max(0.0) as usize;
            for i in 0..(secs * R) as usize { let n = self.hiss(); let Some(x) = self.v.get_mut(from + i) else { break }; *x += f(i as f32 / R, n) }
        }
        fn kick(&mut self, t: f32, a: f32) { self.add(t, 0.25, |s, n| a * ((TAU * (50.0 * s + 6.0 * (1.0 - (-s * 30.0).exp()))).sin() * (-s * 14.0).exp() + 0.15 * n * (-s * 300.0).exp())) }
        fn snare(&mut self, t: f32, a: f32) { let mut l = 0.0; self.add(t, 0.22, |s, n| { let h = n - l; l = n * 0.5 + l * 0.5; a * (0.5 * h * (-s * 22.0).exp() + 0.5 * (TAU * 190.0 * s).sin() * (-s * 28.0).exp()) }) }
        fn hat(&mut self, t: f32, a: f32, long: f32) { let (mut l, mut m) = (0.0, 0.0); self.add(t, long * 4.0, |s, n| { let h = n - l; l = n; let hh = h - m; m = h; a * 0.3 * hh * (-s / long).exp() }) }
        /// A note with `rich` harmonics, that takes `up` seconds to come in.
        fn note(&mut self, t: f32, secs: f32, midi: f32, a: f32, rich: usize, up: f32) {
            let hz = 440.0 * ((midi - 69.0) / 12.0).exp2();
            self.add(t, secs + 0.05, |s, _| { let e = (s / up).min(1.0) * ((secs + 0.05 - s) / 0.05).min(1.0) * (-s * if up < 0.02 { 2.5 } else { 0.0 }).exp(); a * e * (1..=rich).filter(|k| *k as f32 * hz < 18000.0).map(|k| (TAU * hz * k as f32 * s).sin() / k as f32).sum::<f32>() })
        }
        fn chord(&mut self, t: f32, secs: f32, notes: &[f32], a: f32, rich: usize, up: f32) { for n in notes { self.note(t, secs, *n, a, rich, up) } }
        fn hear(&self, kind: &str) -> Report {
            let top = self.v.iter().fold(0f32, |a, x| a.max(x.abs())).max(1e-6) / 0.8;
            let (mut e, mut m) = (Ears::new(R as u32, 2), crate::audio::dsp::Meter::new(R as u32, 2));
            for b in self.v.chunks(4096) { let b: Vec<f32> = b.iter().flat_map(|x| [x / top; 2]).collect(); e.push(&b); m.push(&b) }
            e.finish(m.loudness(), true, Some(16), kind)
        }
    }
    /// Triads from the root of a key, as steps above it.
    fn triad(root: f32, step: i32, minor: bool) -> [f32; 3] { let r = root + step as f32; [r, r + if minor { 3.0 } else { 4.0 }, r + 7.0] }
    const NAMES: [&str; 12] = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    fn told(k: Option<u8>) -> String { k.map_or("?".into(), |k| format!("{}{}", NAMES[k as usize % 12], if k > 11 { "m" } else { "" })) }

    fn house() -> Song {
        let (mut s, b) = (Song::new(48.0), 60.0 / 128.0);
        // Am, F, C, G.
        let l = [triad(57.0, 0, true), triad(57.0, -4, false), triad(57.0, 3, false), triad(57.0, -2, false)];
        for i in 0..100 {
            let t = i as f32 * b;
            s.kick(t, 0.9); s.hat(t + b / 2.0, 0.5, 0.05); s.hat(t + b / 4.0, 0.15, 0.015); s.hat(t + b * 0.75, 0.15, 0.015);
            if i % 2 == 1 { s.snare(t, 0.5) }
            let c = l[(i / 4) % 4];
            s.note(t + b / 2.0, b * 0.4, c[0] - 24.0, 0.4, 6, 0.005);
            if i % 4 == 0 { s.chord(t, b * 3.8, &c, 0.09, 12, 0.03) }
        }
        s
    }
    fn jungle() -> Song {
        let (mut s, b) = (Song::new(45.0), 60.0 / 174.0);
        // Em, C, D, Bm.
        let l = [triad(52.0, 0, true), triad(52.0, -4, false), triad(52.0, -2, false), triad(52.0, -5, true)];
        for bar in 0..32 {
            let t = bar as f32 * 4.0 * b;
            for (at, a) in [(0.0, 0.9), (2.5, 0.8)] { s.kick(t + at * b, a) }
            for at in [1.0, 3.0] { s.snare(t + at * b, 0.8) }
            for k in 0..8 { s.hat(t + k as f32 * b / 2.0, if k % 2 == 0 { 0.35 } else { 0.25 }, 0.02) }
            for at in [1.75, 2.25] { s.snare(t + at * b, 0.12) }
            let c = l[(bar / 2) % 4];
            s.note(t, b * 3.6, c[0] - 12.0, 0.35, 3, 0.01);
            s.chord(t, b * 3.9, &c.map(|n| n + 12.0), 0.07, 8, 0.2);
        }
        s
    }
    fn hiphop() -> Song {
        let (mut s, b) = (Song::new(48.0), 60.0 / 88.0);
        // Dm7-ish and Gm.
        let l = [triad(50.0, 0, true), triad(50.0, 5, true), triad(50.0, 0, true), triad(50.0, -2, false)];
        for bar in 0..17 {
            let t = bar as f32 * 4.0 * b;
            for (at, a) in [(0.0, 0.9), (1.66, 0.5), (2.5, 0.8)] { s.kick(t + at * b, a) }
            for at in [1.0, 3.0] { s.snare(t + at * b, 0.8) }
            for k in 0..8 { s.hat(t + (k / 2) as f32 * b + if k % 2 == 1 { 0.6 * b } else { 0.0 }, if k % 2 == 0 { 0.3 } else { 0.2 }, 0.02) }
            s.chord(t + 0.02, b * 1.8, &l[bar % 4].map(|n| n + 12.0), 0.1, 5, 0.01);
            s.note(t, b * 1.4, l[bar % 4][0] - 12.0, 0.4, 2, 0.01);
            s.note(t + 2.5 * b, b, l[bar % 4][0] - 5.0, 0.35, 2, 0.01);
        }
        s
    }
    /// Played by people: never quite on the beat, and speeding up a little.
    fn rock() -> Song {
        let mut s = Song::new(50.0);
        // G, D, Em, C.
        let l = [triad(43.0, 0, false), triad(43.0, 7, false), triad(43.0, 9, true), triad(43.0, 5, false)];
        let (mut t, mut i) = (0.3, 0);
        while t < 49.0 {
            let b = 60.0 / (140.0 + 4.0 * t / 50.0);
            let mut off = || s.hiss() * 0.008;
            let (o1, o2, o3) = (off(), off(), off());
            if i % 4 == 0 || i % 4 == 2 { s.kick(t + o1, 0.8) } else { s.snare(t + o1, 0.85) }
            if i % 8 == 5 { s.kick(t + b / 2.0 + o2, 0.6) }
            s.hat(t + o2, 0.35, 0.03); s.hat(t + b / 2.0 + o3, 0.25, 0.03);
            let c = l[(i / 8) % 4];
            for h in 0..2 { s.chord(t + h as f32 * b / 2.0 + o3, b * 0.42, &[c[0], c[2], c[0] + 12.0, c[1] + 12.0], if h == 0 { 0.13 } else { 0.09 }, 24, 0.004) }
            t += b; i += 1;
        }
        s
    }
    fn ballad() -> Song {
        let (mut s, b) = (Song::new(60.0), 60.0 / 68.0);
        // Eb, Bb, Cm, Ab.
        let l = [triad(51.0, 0, false), triad(51.0, -5, false), triad(51.0, -3, true), triad(51.0, 5, false)];
        for bar in 0..16 {
            let (t, c) = (bar as f32 * 4.0 * b, l[bar % 4]);
            for k in 0..8 { s.note(t + k as f32 * b / 2.0, b * 1.2, [c[0], c[2], c[0] + 12.0, c[1] + 12.0][k % 4] + 12.0, if k % 2 == 0 { 0.16 } else { 0.11 }, 5, 0.004) }
            s.note(t, b * 3.5, c[0] - 12.0, 0.25, 4, 0.01);
            s.kick(t, 0.35); s.kick(t + 2.0 * b, 0.3); s.snare(t + b, 0.12); s.snare(t + 3.0 * b, 0.12);
        }
        s
    }
    fn waltz() -> Song {
        let (mut s, b) = (Song::new(46.0), 60.0 / 156.0);
        // F, Bb, C, F.
        let l = [triad(53.0, 0, false), triad(53.0, 5, false), triad(53.0, -5, false), triad(53.0, 0, false)];
        for bar in 0..39 {
            let (t, c) = (bar as f32 * 3.0 * b, l[(bar / 2) % 4]);
            s.note(t, b * 0.9, c[0] - 12.0, 0.4, 6, 0.008);
            for k in 1..3 { s.chord(t + k as f32 * b, b * 0.5, &c.map(|n| n + 12.0), 0.1, 6, 0.006) }
            s.note(t, b * 2.8, c[(bar * 7) % 3] + 24.0, 0.14, 5, 0.03);
        }
        s
    }
    fn trance() -> Song {
        let (mut s, b) = (Song::new(60.0), 60.0 / 138.0);
        // F#m, D, A, E, and quiet in the middle.
        let l = [triad(54.0, 0, true), triad(54.0, -4, false), triad(54.0, 3, false), triad(54.0, -2, false)];
        for i in 0..136 {
            let (t, c) = (i as f32 * b, l[(i / 8) % 4]);
            let calm = (48..80).contains(&i);
            if !calm { s.kick(t, 0.9); s.hat(t + b / 2.0, 0.5, 0.05); if i % 2 == 1 { s.snare(t, 0.35) } for k in 1..4 { s.note(t + k as f32 * b / 4.0, b * 0.2, c[0] - 24.0, 0.35, 6, 0.004) } }
            for k in 0..4 { s.note(t + k as f32 * b / 4.0, b * 0.2, c[(i + k) % 3] + 12.0, 0.1, 14, 0.004) }
            if i % 8 == 0 { s.chord(t, b * 7.8, &c, 0.05, 10, 0.4) }
        }
        s
    }
    fn strum() -> Song {
        let (mut s, b) = (Song::new(46.0), 60.0 / 104.0);
        // D, A, Bm, G.
        let l = [triad(50.0, 0, false), triad(50.0, 7, false), triad(50.0, 9, true), triad(50.0, 5, false)];
        for bar in 0..19 {
            let (t, c) = (bar as f32 * 4.0 * b, l[bar % 4]);
            for (at, a) in [(0.0, 0.14), (1.0, 0.1), (1.5, 0.07), (2.5, 0.08), (3.0, 0.11), (3.5, 0.07)] { for (j, n) in [c[0], c[2], c[0] + 12.0, c[1] + 12.0, c[2] + 12.0].iter().enumerate() { s.note(t + at * b + j as f32 * 0.008, b * 0.9, *n, a, 9, 0.003) } }
        }
        s
    }
    fn trap() -> Song {
        let (mut s, b) = (Song::new(48.0), 60.0 / 140.0);
        let l = [triad(49.0, 0, true), triad(49.0, -4, false)];
        for bar in 0..27 {
            let (t, c) = (bar as f32 * 4.0 * b, l[(bar / 2) % 2]);
            s.kick(t, 0.9); s.kick(t + 2.75 * b, 0.7); s.snare(t + 2.0 * b, 0.8);
            for k in 0..8 { s.hat(t + k as f32 * b / 2.0, 0.3, 0.015) }
            for k in 0..3 { s.hat(t + 3.5 * b + k as f32 * b / 6.0, 0.25, 0.012) }
            s.note(t, b * 2.5, c[0] - 12.0, 0.5, 2, 0.01);
            s.chord(t, b * 3.8, &c.map(|n| n + 12.0), 0.06, 8, 0.02);
        }
        s
    }
    fn ambient() -> Song {
        let mut s = Song::new(60.0);
        for (i, (t, step, minor)) in [(0.0, 0, true), (11.3, -4, false), (23.9, 3, false), (34.2, -2, false), (47.0, 0, true)].into_iter().enumerate() { s.chord(t, 14.0, &triad(57.0, step, minor), 0.12, 6, 3.0 + i as f32 * 0.4) }
        let mut low = 0.0;
        s.add(0.0, 60.0, |t, n| { low += (n - low) * 0.03; low * 0.5 * (0.6 + 0.4 * (t * 0.37).sin()) });
        s
    }

    /// Writes the made-up songs down as WAV files, for other programs to turn into something else: `EARS_OUT` is the folder.
    #[test]
    #[ignore]
    fn write_songs() {
        let to = std::path::PathBuf::from(std::env::var("EARS_OUT").unwrap());
        for (n, f) in [("house", house as fn() -> Song), ("rock", rock), ("ballad", ballad), ("trap", trap)] {
            let s = f();
            let top = s.v.iter().fold(0f32, |a, x| a.max(x.abs())) / 0.8;
            let d: Vec<u8> = s.v.iter().flat_map(|x| { let b = ((x / top) * 32767.0).round() as i16; [b.to_le_bytes(); 2].concat() }).collect();
            let head = [&b"RIFF"[..], &(d.len() as u32 + 36).to_le_bytes(), b"WAVEfmt ", &16u32.to_le_bytes(), &1u16.to_le_bytes(), &2u16.to_le_bytes(), &44100u32.to_le_bytes(), &176400u32.to_le_bytes(), &4u16.to_le_bytes(), &16u16.to_le_bytes(), b"data", &(d.len() as u32).to_le_bytes()].concat();
            std::fs::write(to.join(format!("{n}.wav")), [head, d].concat()).unwrap();
        }
    }
    /// What it makes of files: `EARS_FILES` is a folder of them.
    #[test]
    #[ignore]
    fn files() {
        let mut l: Vec<_> = walkdir::WalkDir::new(std::env::var("EARS_FILES").unwrap()).into_iter().flatten().filter(|e| e.file_type().is_file()).map(|e| e.path().to_path_buf()).collect();
        l.sort();
        let next = std::sync::Mutex::new(l.into_iter());
        std::thread::scope(|s| for _ in 0..6 { s.spawn(|| loop {
            let Some(p) = next.lock().unwrap().next() else { break };
            let Ok(mut src) = crate::audio::decode::Source::open(&p) else { continue };
            let (mut e, mut m) = (Ears::new(src.rate, src.ch), crate::audio::dsp::Meter::new(src.rate, src.ch));
            while let Ok(Some(b)) = src.next() { e.push(&b); m.push(&b) }
            let c = e.levels();
            let step = e.rate / e.win as f32 * e.wide as f32;
            let look: Vec<String> = [12.0, 14.0, 15.0, 15.8, 16.4, 17.0, 18.0, 19.0, 19.6, 20.2, 21.0, 21.8, 22.5, 24.0, 30.0].iter().filter_map(|k| c.get((k * 1000.0 / step) as usize).map(|v| format!("{k}k {v:.0}"))).collect();
            let edge = e.edge(&c);
            let r = e.finish(m.loudness(), true, src.bits, "");
            println!("{:>30} {:>6} Hz {:?} bit: {:?} edge {:.0?}, {:.1} bpm, energy {}, DR{}\n      {}", p.file_name().unwrap().to_str().unwrap(), src.rate, src.bits, r.flaw, edge, r.tempo, r.energy, r.range, look.join(", "));
        }); });
    }
    #[test]
    fn how_songs_go() {
        let l: Vec<(&str, fn() -> Song, f32, &str, &str)> = vec![("house", house, 128.0, "Am", ""), ("jungle", jungle, 174.0, "Em", ""), ("hip hop", hiphop, 88.0, "Dm", ""), ("rock", rock, 142.0, "G", ""), ("ballad", ballad, 68.0, "Eb", ""), ("waltz", waltz, 156.0, "F", ""), ("trance", trance, 138.0, "F#m", ""), ("strum", strum, 104.0, "D", ""), ("trap", trap, 140.0, "C#m", ""), ("trap, tagged", trap, 140.0, "C#m", "Trap"), ("ambient", ambient, 0.0, "Am", "")];
        let at = std::time::Instant::now();
        let l: Vec<_> = std::thread::scope(|s| l.into_iter().map(|(n, f, t, k, g)| (n, t, k, s.spawn(move || { let x = f(); let a = std::time::Instant::now(); (x.hear(g), a.elapsed()) }))).collect::<Vec<_>>().into_iter().map(|(n, t, k, h)| (n, t, k, h.join().unwrap())).collect());
        for (n, t, k, (r, took)) in &l { println!("{n:>13}: {:6.2} bpm (want {t}), sure {:.2}, {:>3} (want {k}), energy {:>2}, DR{}, {} beats from {:.3}, bar {}, drops {:.1?}, top {} {:?}, {took:.1?}", r.tempo, r.sure, told(r.key), r.energy, r.range, r.score.beats.len(), r.score.beats.first().unwrap_or(&0.0), r.score.first, r.score.drops, r.top, r.flaw) }
        println!("{:.1?}", at.elapsed());
        for (n, t, k, (r, _)) in &l {
            assert!((r.tempo - t).abs() <= t * 0.003, "{n}: {}", r.tempo);
            // Four chords going round can be heard in a minor key or in its relative major.
            let near = r.key.map(|k| if k > 11 { (k - 12 + 3) % 12 } else { (k + 9) % 12 + 12 });
            assert!([told(r.key), told(near)].contains(&k.to_string()), "{n}: {}", told(r.key));
            assert!(r.flaw == Flaw::None && r.top == 0, "{n}");
            // The beats are where they were put, and so are the bars.
            if *t > 0.0 && *n != "waltz" && *n != "rock" {
                let b = 60.0 / t;
                assert!(r.score.beats.iter().filter(|x| { let off = (*x / b).fract(); off.min(1.0 - off) * b > if *n == "strum" { 0.05 } else { 0.02 } }).count() < 3, "{n}: {:?}", r.score.beats);
                assert_eq!(((r.score.beats[r.score.first as usize] / b).round() as usize) % 4, 0, "{n}");
            }
            assert_eq!(r.score.drops.len(), (*n == "trance") as usize, "{n}");
            assert_eq!(r.score.rows.len() % 8, 0);
        }
        let of = |n: &str| l.iter().find(|x| x.0 == n).map_or(0, |x| x.3.0.energy);
        assert!(of("ambient") < of("ballad") && of("ballad") + 20 < of("hip hop") && of("hip hop") < of("jungle"));
        let drop = l.iter().find(|x| x.0 == "trance").unwrap().3.0.score.drops[0].0;
        assert!((drop - 80.0 * 60.0 / 138.0).abs() < 0.05);
    }
    #[test]
    fn what_files_hide() {
        const N: usize = 1 << 19;
        // Noise with a beat to it, and everything above some height cut off, as an encoder would.
        let made = |rate: f32, cut: f32, bits: i32| {
            let mut s = Song::new(0.0);
            let mut v: Vec<f32> = (0..N).map(|i| s.hiss() * 0.4 * (1.0 - (i as f32 / rate * 2.0).fract() * 0.8)).collect();
            let mut p = RealFftPlanner::<f32>::new();
            let (there, back) = (p.plan_fft_forward(N), p.plan_fft_inverse(N));
            let mut c = there.make_output_vec();
            there.process(&mut v, &mut c).unwrap();
            for (k, c) in c.iter_mut().enumerate() { if k as f32 * rate / N as f32 > cut { *c = Complex32::default() } }
            c[0].im = 0.0; c[N / 2].im = 0.0;
            back.process(&mut c, &mut v).unwrap();
            let top = ((1 << (bits - 1)) - 1) as f32;
            v.iter().map(|x| (x / N as f32 * top).round() / (top + 1.0)).collect::<Vec<f32>>()
        };
        let look = |rate: f32, cut: f32, real: i32, says: u32, lossless: bool| { let mut e = Ears::new(rate as u32, 1); e.push(&made(rate, cut, real)); let r = e.finish(Some(-14.0), lossless, Some(says), ""); (r.flaw, r.top) };
        let l = std::thread::scope(|s| [(44100.0, 1e9, 16, 16, true), (44100.0, 16000.0, 16, 16, true), (44100.0, 19000.0, 16, 16, true), (44100.0, 20500.0, 16, 16, true), (44100.0, 16000.0, 16, 0, false), (44100.0, 1e9, 16, 24, true), (44100.0, 1e9, 24, 24, true), (96000.0, 22000.0, 24, 24, true), (96000.0, 1e9, 24, 24, true)].map(|(a, b, c, d, e)| s.spawn(move || look(a, b, c, d, e))).map(|h| h.join().unwrap()));
        println!("{l:?}");
        assert_eq!(l.map(|x| x.0), [Flaw::None, Flaw::Lossy, Flaw::Lossy, Flaw::None, Flaw::None, Flaw::Padded, Flaw::None, Flaw::Upsampled, Flaw::None]);
        assert!((15_800..16_400).contains(&l[1].1) && (18_800..19_400).contains(&l[2].1) && (21_800..22_600).contains(&l[7].1));
    }
}
