//! What the sound device is given, and turning float samples into it.
use rubato::{Fft, FixedSync, Resampler, WindowFunction, audioadapter_buffers::direct::InterleavedSlice};
use serde::Serialize;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub enum Kind { F32, I32, I24In32, I24, I16 }

impl Kind {
    /// Bits stored, and bits that count.
    pub fn bits(self) -> (usize, usize) {
        match self { Kind::F32 | Kind::I32 => (32, 32), Kind::I24In32 => (32, 24), Kind::I24 => (24, 24), Kind::I16 => (16, 16) }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub struct OutFormat { pub rate: u32, pub ch: usize, pub kind: Kind, pub exclusive: bool }

/// Writes samples the way the device wants them. Going down to 16 bits adds a touch of noise (dither) so quiet parts don't crackle,
/// but only to samples that don't already fit: an untouched 16-bit song goes through exactly as it is.
pub fn pack(kind: Kind, from: &[f32], to: &mut Vec<u8>, seed: &mut u32) {
    to.clear();
    let mut noise = || {
        *seed ^= *seed << 13;
        *seed ^= *seed >> 17;
        *seed ^= *seed << 5;
        *seed as f64 / u32::MAX as f64
    };
    for &s in from {
        let v = s as f64;
        match kind {
            Kind::F32 => to.extend(s.to_le_bytes()),
            Kind::I32 => to.extend(((v * 2147483648.0).round().clamp(-2147483648.0, 2147483647.0) as i32).to_le_bytes()),
            Kind::I24In32 => to.extend((((v * 8388608.0).round().clamp(-8388608.0, 8388607.0) as i32) << 8).to_le_bytes()),
            Kind::I24 => to.extend(&((v * 8388608.0).round().clamp(-8388608.0, 8388607.0) as i32).to_le_bytes()[..3]),
            Kind::I16 => {
                let x = v * 32768.0;
                let x = if x.fract() == 0.0 { x } else { (x + noise() - noise()).round() };
                to.extend((x.clamp(-32768.0, 32767.0) as i16).to_le_bytes())
            }
        }
    }
}

/// Fits a song's channels to the device's. Mono goes to both sides; surround folds down to stereo when there's nowhere else for it to go.
pub fn remix(from: Vec<f32>, ich: usize, och: usize) -> Vec<f32> {
    if ich == och {
        return from;
    }
    let mut to = Vec::with_capacity(from.len() / ich * och);
    for f in from.chunks_exact(ich) {
        if ich == 1 {
            to.extend((0..och).map(|c| if c < 2 { f[0] } else { 0.0 }));
        } else if och == 2 {
            const H: f32 = std::f32::consts::FRAC_1_SQRT_2;
            let at = |c: usize| f.get(c).copied().unwrap_or(0.0);
            // Front left, front right, center, bass, then pairs behind and beside. Three channels means left, right, center.
            let (mid, back) = (if ich == 4 { 0.0 } else { at(2) }, if ich == 4 { 2 } else if ich == 5 { 3 } else { 4 });
            let side = |o: usize| (back + o..ich).step_by(2).map(at).sum::<f32>();
            let k = 1.0 / (1.0 + H + H * ((ich.saturating_sub(back)) as f32 / 2.0).ceil());
            to.extend([(f[0] + H * mid + H * side(0)) * k, (f[1] + H * mid + H * side(1)) * k]);
        } else {
            to.extend((0..och).map(|c| f.get(c).copied().unwrap_or(0.0)));
        }
    }
    to
}

const CHUNK: usize = 1024;

/// Changes the sample rate. Songs that follow each other at the same rate run straight through it, so there's still no gap between them.
pub struct Rate { inner: Fft<f32>, pub from: u32, pub to: u32, ch: usize, wait: Vec<f32>, late: usize, owed: f64 }

impl Rate {
    pub fn new(from: u32, to: u32, ch: usize) -> Result<Rate, String> {
        // An even number of the smallest whole steps between the two rates: an odd one leaves the sound half a sample late. The length
        // decides how sharply it cuts off above what the lower rate can hold.
        let (mut a, mut b) = (from as usize, to as usize);
        while b != 0 { (a, b) = (b, a % b) }
        let step = from as usize / a;
        let chunk = step * (CHUNK * 2).div_ceil(step).next_multiple_of(2);
        let inner = Fft::<f32>::new_custom(from as usize, to as usize, chunk, 1, ch, WindowFunction::BlackmanHarris2, FixedSync::Input).map_err(|e| e.to_string())?;
        let late = inner.output_delay();
        Ok(Rate { inner, from, to, ch, wait: vec![], late, owed: 0.0 })
    }

    /// Frames that went in and haven't come out yet.
    pub fn owed(&self) -> i64 { self.owed.round() as i64 }
    /// The part of a frame that leaves out.
    pub fn odd(&self) -> f64 { self.owed - self.owed.round() }

    pub fn push(&mut self, more: &[f32]) -> Result<Vec<f32>, String> {
        self.owed += (more.len() / self.ch) as f64 * self.to as f64 / self.from as f64;
        self.wait.extend_from_slice(more);
        self.run()
    }

    fn run(&mut self) -> Result<Vec<f32>, String> {
        let (mut out, mut at) = (vec![], 0);
        loop {
            let n = self.inner.input_frames_next() * self.ch;
            if self.wait.len() - at < n {
                break;
            }
            let room = self.inner.output_frames_max();
            let mut part = vec![0.0; room * self.ch];
            let src = InterleavedSlice::new(&self.wait[at..at + n], self.ch, n / self.ch).map_err(|e| e.to_string())?;
            let mut dst = InterleavedSlice::new_mut(&mut part, self.ch, room).map_err(|e| e.to_string())?;
            let (_, made) = self.inner.process_into_buffer(&src, &mut dst, None).map_err(|e| e.to_string())?;
            let cut = self.late.min(made);
            self.late -= cut;
            out.extend_from_slice(&part[cut * self.ch..made * self.ch]);
            at += n;
        }
        self.wait.drain(..at);
        self.owed -= (out.len() / self.ch) as f64;
        Ok(out)
    }

    /// What's still inside, once nothing more is coming.
    pub fn finish(mut self) -> Result<Vec<f32>, String> {
        let (want, mut out) = (self.owed.round().max(0.0) as usize * self.ch, vec![]);
        while out.len() < want {
            self.wait.resize(self.wait.len() + CHUNK * self.ch, 0.0);
            out.extend(self.run()?);
        }
        out.truncate(want);
        Ok(out)
    }
}
