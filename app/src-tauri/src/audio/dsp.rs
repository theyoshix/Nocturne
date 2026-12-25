//! Shaping the sound on its way out (equalizer, crossfeed, balance, mono, a limiter for peaks), and measuring how loud a song is.
//! With everything off, samples go by untouched.
use super::engine::{AudioSettings, Side, Type};
use serde::{Deserialize, Serialize};
use std::f64::consts::{FRAC_1_SQRT_2, PI, TAU};

/// The ten pitches the equalizer had before bands could go anywhere, an octave apart.
pub const TEN: [f64; 10] = [31.25, 62.5, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0];
/// The most bands at once.
pub const MOST: usize = 32;
/// The most curves one band is made of.
const STEEP: usize = 4;

/// One band of the equalizer. The window draws the same curves from the same sums, in src/eq.ts.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Band {
    pub on: bool, pub kind: Type, pub hz: f32, pub db: f32,
    /// How narrow it is.
    pub q: f32,
    pub side: Side,
    /// How steep a high or low pass is, in steps of 12 dB an octave.
    pub steep: u8,
}
impl Default for Band { fn default() -> Self { Band { on: true, kind: Type::Bell, hz: 1000.0, db: 0.0, q: 1.41, side: Side::Both, steep: 1 } } }
impl Band {
    fn fair(self) -> Band {
        let ok = |v: f32, a: f32, b: f32, or: f32| if v.is_finite() { v.clamp(a, b) } else { or };
        Band { hz: ok(self.hz, 10.0, 24000.0, 1000.0), db: ok(self.db, -30.0, 30.0, 0.0), q: ok(self.q, 0.1, 30.0, 1.0), steep: self.steep.clamp(1, STEEP as u8), ..self }
    }
    fn pass(&self) -> bool { matches!(self.kind, Type::Highpass | Type::Lowpass) }
    /// The curves it's made of at this rate. None if it wouldn't change anything.
    fn curves(&self, rate: f64, out: &mut [Curve; STEEP]) -> usize {
        let top = rate * 0.45;
        let hz = self.hz as f64;
        let level = matches!(self.kind, Type::Bell | Type::Lowshelf | Type::Highshelf);
        if (level && self.db == 0.0) || (hz > top && self.kind != Type::Lowshelf) { return 0 }
        let n = if self.pass() { self.steep.clamp(1, STEEP as u8) as usize } else { 1 };
        for (k, c) in out.iter_mut().take(n).enumerate() {
            // Several gentle curves add up to one steep one that's still flat before it falls. The sharpness asked for goes to the last.
            let q = if n == 1 { self.q as f64 } else { 0.5 / (PI * (2 * k + 1) as f64 / (4 * n) as f64).cos() * if k == n - 1 { self.q as f64 / FRAC_1_SQRT_2 } else { 1.0 } };
            *c = Curve::new(self.kind, hz.min(top), self.db as f64, q, rate);
        }
        n
    }
}

#[derive(Clone, Copy, Default)]
struct Curve { b: [f64; 3], a: [f64; 2] }
impl Curve {
    fn new(kind: Type, hz: f64, db: f64, q: f64, rate: f64) -> Curve {
        let w = TAU * hz / rate;
        let (c, k, up) = (w.cos(), w.sin() / (2.0 * q), 10f64.powf(db / 40.0));
        let (b, a) = match kind {
            Type::Bell => ([1.0 + k * up, -2.0 * c, 1.0 - k * up], [1.0 + k / up, -2.0 * c, 1.0 - k / up]),
            Type::Highpass => ([(1.0 + c) / 2.0, -1.0 - c, (1.0 + c) / 2.0], [1.0 + k, -2.0 * c, 1.0 - k]),
            Type::Lowpass => ([(1.0 - c) / 2.0, 1.0 - c, (1.0 - c) / 2.0], [1.0 + k, -2.0 * c, 1.0 - k]),
            Type::Notch => ([1.0, -2.0 * c, 1.0], [1.0 + k, -2.0 * c, 1.0 - k]),
            Type::Bandpass => ([k, 0.0, -k], [1.0 + k, -2.0 * c, 1.0 - k]),
            Type::Lowshelf | Type::Highshelf => {
                // The two are mirror images.
                let c = if kind == Type::Lowshelf { c } else { -c };
                let (p, m, r) = (up + 1.0, up - 1.0, 2.0 * up.sqrt() * k);
                let s = if kind == Type::Lowshelf { 1.0 } else { -1.0 };
                ([up * (p - m * c + r), s * 2.0 * up * (m - p * c), up * (p - m * c - r)], [p + m * c + r, s * -2.0 * (m + p * c), p + m * c - r])
            }
        };
        Curve { b: b.map(|v| v / a[0]), a: [a[1] / a[0], a[2] / a[0]] }
    }
    fn run(&self, m: &mut [f64; 2], x: f64) -> f64 {
        let y = self.b[0] * x + m[0];
        m[0] = self.b[1] * x - self.a[0] * y + m[1];
        m[1] = self.b[2] * x - self.a[1] * y;
        y
    }
    /// How much it lifts one pitch, in decibels.
    fn at(&self, hz: f64, rate: f64) -> f64 {
        let w = TAU * hz / rate;
        let size = |c: [f64; 3]| { let (re, im) = (c[0] + c[1] * w.cos() + c[2] * (2.0 * w).cos(), c[1] * w.sin() + c[2] * (2.0 * w).sin()); re * re + im * im };
        10.0 * (size(self.b).max(1e-12) / size([1.0, self.a[0], self.a[1]])).log10()
    }
}

/// How much all the bands together lift one pitch on one side, in decibels.
#[cfg(test)]
pub fn lift(bands: &[Band], side: Side, hz: f64, rate: f64) -> f64 {
    let mut c = [Curve::default(); STEEP];
    bands.iter().filter(|b| b.on && (b.side == Side::Both || b.side == side)).map(|b| { let b = b.fair(); let n = b.curves(rate, &mut c); c[..n].iter().map(|c| c.at(hz, rate)).sum::<f64>() }).sum()
}
/// The highest point of the whole curve on either side, in decibels. Never below nought.
pub fn highest(bands: &[Band], rate: f64) -> f64 {
    let made: Vec<(Side, Vec<Curve>)> = bands.iter().take(MOST).filter(|b| b.on).map(|b| { let mut c = [Curve::default(); STEEP]; let n = b.fair().curves(rate, &mut c); (b.side, c[..n].to_vec()) }).filter(|m| !m.1.is_empty()).collect();
    if made.is_empty() { return 0.0 }
    // Evenly spread, and at each band's own pitch, or the tip of a narrow one could slip through.
    let at: Vec<f64> = (0..160).map(|i| 20.0 * 1000f64.powf(i as f64 / 159.0)).chain(bands.iter().map(|b| b.fair().hz as f64)).filter(|hz| *hz < rate / 2.0).collect();
    [Side::Left, Side::Right].iter().flat_map(|s| at.iter().map(|&hz| made.iter().filter(|m| m.0 == Side::Both || m.0 == *s).flat_map(|m| &m.1).map(|c| c.at(hz, rate)).sum::<f64>())).fold(0.0, f64::max)
}

/// A band as it is right now, and how much of it is heard.
#[derive(Clone, Copy, PartialEq, Default)]
struct Slot { band: Band, wet: f32 }
/// What isn't pitch.
#[derive(Clone, Copy, PartialEq, Default)]
struct Mix { up: f32, left: f32, right: f32, mono: f32, feed: f32 }

/// What the sound should be like, worked out from the settings.
#[derive(Clone, Copy, PartialEq, Default)]
pub struct Tone { slots: [Slot; MOST], mix: Mix }
impl Tone {
    pub fn new(s: &AudioSettings, rate: u32) -> Tone {
        let mut slots = [Slot::default(); MOST];
        for (t, b) in slots.iter_mut().zip(&s.bands) { *t = Slot { band: b.fair(), wet: if s.eq_on && b.on { 1.0 } else { 0.0 } } }
        let up = if s.eq_on { s.eq_pre.clamp(-30.0, 30.0) - if s.eq_room { highest(&s.bands, rate as f64) as f32 } else { 0.0 } } else { 0.0 };
        let side = s.balance.clamp(-1.0, 1.0);
        // How much each side is turned down, so that everything at nought means "leave it alone".
        Tone { slots, mix: Mix { up, left: side.max(0.0), right: (-side).max(0.0), mono: if s.mono { 1.0 } else { 0.0 }, feed: s.feed.clamp(0.0, 1.0) } }
    }
}

/// A band that's changing the sound: which one, whom it's for, and how much of it was heard a moment ago and is now.
struct Going { i: usize, side: Side, n: usize, curves: [Curve; STEEP], from: f64, to: f64 }

/// Changes never jump: every value slides to where it's going over a few hundredths of a second, so moving a band can't click.
pub struct Shaper { rate: u32, ch: usize, now: Tone, going: Vec<Going>, left: Vec<[[f64; 2]; STEEP]>, low: f64, still: bool }

/// Frames between one small change and the next.
const PIECE: usize = 16;

impl Shaper {
    pub fn new(rate: u32, ch: usize, want: Tone) -> Shaper {
        let mut s = Shaper { rate, ch, now: want, going: Vec::with_capacity(MOST), left: vec![[[0.0; 2]; STEEP]; ch * MOST], low: 0.0, still: false };
        let was = s.now.slots.map(|s| s.wet);
        s.bend(&was);
        s
    }
    fn bend(&mut self, was: &[f32; MOST]) {
        self.going.clear();
        for (i, s) in self.now.slots.iter().enumerate() {
            let mut curves = [Curve::default(); STEEP];
            let n = if s.wet > 0.0 || was[i] > 0.0 { s.band.curves(self.rate as f64, &mut curves) } else { 0 };
            if n == 0 { for l in &mut self.left[i * self.ch..(i + 1) * self.ch] { *l = [[0.0; 2]; STEEP] } }
            else { self.going.push(Going { i, side: s.band.side, n, curves, from: was[i] as f64, to: s.wet as f64 }) }
        }
        self.still = self.going.is_empty() && self.now.mix == Mix::default();
    }
    fn slide(&mut self, want: &Tone) {
        // Settled, unless a band was still coming in or going out.
        if self.now == *want { if self.going.iter().any(|g| g.from != g.to) { let was = self.now.slots.map(|s| s.wet); self.bend(&was) } return }
        // About 25 ms to get most of the way there, whatever the rate.
        let k = 1.0 - (-(PIECE as f32) / (self.rate as f32 * 0.025)).exp();
        let to = |a: &mut f32, b: f32, near: f32| { *a += (b - *a) * k; if (b - *a).abs() < near { *a = b } };
        // Pitch and width are heard as steps up from each other, not as numbers.
        let up = |a: &mut f32, b: f32| { *a *= (b / *a).powf(k); if (b / *a - 1.0).abs() < 1e-3 { *a = b } };
        let was = self.now.slots.map(|s| s.wet);
        for (a, b) in self.now.slots.iter_mut().zip(&want.slots) {
            if a == b { continue }
            // Nobody hears it, so it can be anything.
            if a.wet == 0.0 { a.band = b.band }
            // Another kind of band altogether: this one fades out first.
            let other = (a.band.kind, a.band.side, a.band.steep) != (b.band.kind, b.band.side, b.band.steep);
            to(&mut a.wet, if other { 0.0 } else { b.wet }, 1e-3);
            if other { continue }
            to(&mut a.band.db, b.band.db, 0.01); up(&mut a.band.hz, b.band.hz); up(&mut a.band.q, b.band.q);
            a.band.on = b.band.on;
        }
        let (a, b) = (&mut self.now.mix, &want.mix);
        to(&mut a.up, b.up, 0.01);
        to(&mut a.left, b.left, 1e-3);
        to(&mut a.right, b.right, 1e-3);
        to(&mut a.mono, b.mono, 1e-3);
        to(&mut a.feed, b.feed, 1e-3);
        self.bend(&was);
    }
    pub fn run(&mut self, sound: &mut [f32], want: &Tone) {
        if self.still && self.now == *want { return }
        let slow = 1.0 - (-TAU * 700.0 / self.rate as f64).exp();
        for piece in sound.chunks_mut(PIECE * self.ch) {
            let was = self.now.mix;
            self.slide(want);
            let now = self.now.mix;
            if self.still && was == now { continue }
            let n = (piece.len() / self.ch) as f32;
            let loud = |m: &Mix| 10f64.powf(m.up as f64 / 20.0);
            let (from, to) = (loud(&was), loud(&now));
            for (k, f) in piece.chunks_exact_mut(self.ch).enumerate() {
                let along = (k + 1) as f32 / n;
                let up = from + (to - from) * along as f64;
                for (c, s) in f.iter_mut().enumerate() {
                    let mut v = *s as f64 * up;
                    for g in &self.going {
                        if (g.side == Side::Left && c != 0) || (g.side == Side::Right && c != 1) { continue }
                        let (mut y, left) = (v, &mut self.left[g.i * self.ch + c]);
                        for (x, m) in g.curves[..g.n].iter().zip(left) { y = x.run(m, y) }
                        v = if g.from == 1.0 && g.to == 1.0 { y } else { v + (y - v) * (g.from + (g.to - g.from) * along as f64) };
                    }
                    *s = v as f32;
                }
                if let [l, r] = f {
                    let at = |a: f32, b: f32| a + (b - a) * along;
                    if was.feed > 0.0 || now.feed > 0.0 {
                        // What only one side has, below about 700 Hz, is shared a little with the other, as it is between speakers in a room.
                        // What both sides have isn't touched.
                        self.low += ((*l as f64 - *r as f64) / 2.0 - self.low) * slow;
                        let d = self.low as f32 * at(was.feed, now.feed);
                        *l -= d; *r += d;
                    }
                    let (mid, mono) = ((*l + *r) / 2.0, at(was.mono, now.mono));
                    *l = (*l + (mid - *l) * mono) * (1.0 - at(was.left, now.left));
                    *r = (*r + (mid - *r) * mono) * (1.0 - at(was.right, now.right));
                }
            }
        }
    }
}

/// The last moment of sound that went out, for visualizers and the picture behind the equalizer. Kept only while somebody's looking.
#[derive(Default)]
pub struct Scope { pub until: std::sync::atomic::AtomicU64, pub ring: std::sync::Mutex<(Vec<[f32; 2]>, usize, u32)> }
const SCOPE: usize = 8192;
/// Enough for `picture` at 192 kHz and up.
const HELD: usize = 32768;
/// How many moments of left and right a picture gets.
pub const WAVE: usize = 2048;
impl Scope {
    fn now() -> u64 { std::time::SystemTime::UNIX_EPOCH.elapsed().map_or(0, |d| d.as_millis() as u64) }
    /// Called with everything that's heard, so it must cost nothing while nobody looks, and never wait.
    pub fn hear(&self, sound: &[f32], ch: usize, rate: u32) {
        if self.until.load(std::sync::atomic::Ordering::Relaxed) < Self::now() { return }
        let Ok(mut r) = self.ring.try_lock() else { return };
        let (ring, at, had) = &mut *r;
        if ring.len() != HELD { ring.resize(HELD, [0.0; 2]) }
        *had = rate;
        for f in sound.chunks_exact(ch) {
            // With more than two speakers, the middle is all of them and the difference is the front two's.
            let (mid, side) = (f.iter().sum::<f32>() / ch as f32, if ch > 1 { (f[0] - f[1]) / 2.0 } else { 0.0 });
            ring[*at] = [mid + side, mid - side]; *at = (*at + 1) % HELD
        }
    }
    /// The last `n` moments, oldest first, and how many there are in a second.
    fn last(&self, n: usize) -> Option<(Vec<[f32; 2]>, u32)> {
        self.until.store(Self::now() + 600, std::sync::atomic::Ordering::Relaxed);
        let r = self.ring.lock().unwrap_or_else(|e| e.into_inner());
        if r.0.len() != HELD { return None }
        Some((r.0[r.1..].iter().chain(&r.0[..r.1]).skip(HELD - n).copied().collect(), r.2))
    }
    /// How loud each of `n` steps from 20 Hz to 20 kHz is, in decibels under the loudest there can be.
    pub fn look(&self, n: usize) -> Vec<f32> {
        let Some((sound, rate)) = self.last(SCOPE) else { return vec![-120.0; n] };
        spectrum(&sound.iter().map(|f| (f[0] + f[1]) / 2.0).collect::<Vec<_>>(), rate, n)
    }
    /// For a visualizer: `n` steps as above but from half as long, so it's quicker, and then left and right as they went. Both are from about a
    /// twelfth of a second back, because what's here has yet to come out of the speakers.
    pub fn picture(&self, n: usize) -> Vec<f32> {
        let every = |rate: u32| if rate > 100_000 { 4 } else if rate > 50_000 { 2 } else { 1 };
        let Some((all, rate)) = self.last(SCOPE * 3) else { return [vec![-120.0; n], vec![0.0; WAVE * 2]].concat() };
        let k = every(rate);
        let all = &all[all.len() - 6144 * k..];
        let mut out = spectrum(&all[..4096 * k].iter().map(|f| (f[0] + f[1]) / 2.0).collect::<Vec<_>>(), rate, n);
        out.extend(all[1024 * k..(1024 + WAVE) * k].iter().step_by(k).flatten());
        out
    }
}
fn spectrum(sound: &[f32], rate: u32, n: usize) -> Vec<f32> {
    let len = sound.len();
    let mut v: Vec<[f64; 2]> = sound.iter().enumerate().map(|(i, s)| [*s as f64 * (0.5 - 0.5 * (TAU * i as f64 / len as f64).cos()), 0.0]).collect();
    fft(&mut v);
    // A tone as loud as can be comes to nought: half its size is in one bin, and the window takes half of that and spreads it over 1.5 bins.
    let power: Vec<f64> = v[..len / 2].iter().map(|c| (c[0] * c[0] + c[1] * c[1]) / (len as f64 / 4.0).powi(2) / 1.5).collect();
    let step = rate as f64 / len as f64;
    // The sum up to any point between two bins, so even a step narrower than a bin gets its fair share.
    let mut sum = vec![0.0; power.len() + 1];
    for (i, p) in power.iter().enumerate() { sum[i + 1] = sum[i] + p }
    let upto = |hz: f64| { let x = (hz / step + 0.5).clamp(0.0, power.len() as f64); let i = (x as usize).min(power.len() - 1); sum[i] + power[i] * (x - i as f64) };
    let edge = |i: usize| 20.0 * 1000f64.powf((i as f64 - 0.5) / (n - 1) as f64);
    (0..n).map(|i| (10.0 * (upto(edge(i + 1)) - upto(edge(i))).max(1e-12).log10()) as f32).collect()
}
/// In place. The length has to be a power of two.
fn fft(v: &mut [[f64; 2]]) {
    let n = v.len();
    let mut j = 0;
    for i in 1..n { let mut b = n >> 1; while j & b != 0 { j ^= b; b >>= 1 } j |= b; if i < j { v.swap(i, j) } }
    let mut len = 2;
    while len <= n {
        let turn: Vec<(f64, f64)> = (0..len / 2).map(|k| (-TAU * k as f64 / len as f64).sin_cos()).collect();
        for part in v.chunks_exact_mut(len) {
            let (a, b) = part.split_at_mut(len / 2);
            for ((x, y), (s, c)) in a.iter_mut().zip(b).zip(&turn) { let t = [y[0] * c - y[1] * s, y[0] * s + y[1] * c]; *y = [x[0] - t[0], x[1] - t[1]]; *x = [x[0] + t[0], x[1] + t[1]] }
        }
        len *= 2;
    }
}
#[cfg(test)]
pub fn spectrum_of(sound: &[f32], rate: u32, n: usize) -> Vec<f32> { spectrum(sound, rate, n) }

/// Turns the sound down for a moment where it would go over the top, and holds by how much. Sound that fits is never touched.
pub struct Limit(f32);
impl Limit {
    pub fn new() -> Limit { Limit(0.0) }
    pub fn run(&mut self, sound: &mut [f32], ch: usize, rate: u32) {
        let back = (-1.0 / (rate as f32 * 0.09)).exp();
        for f in sound.chunks_exact_mut(ch) {
            let top = f.iter().fold(0f32, |a, s| a.max(s.abs()));
            if self.0 == 0.0 && top <= 1.0 { continue }
            self.0 = (self.0 * back).max(top - 1.0);
            if self.0 < 1e-4 { self.0 = 0.0 }
            for s in f { *s = (*s / (1.0 + self.0)).clamp(-1.0, 1.0) }
        }
    }
}

/// How loud ReplayGain wants everything to be.
pub const TARGET: f64 = -18.0;

/// Measures loudness the way broadcasters do (EBU R128): weighted like an ear, and leaving out the quiet parts.
pub struct Meter { ch: usize, step: usize, a: Curve, b: Curve, left: Vec<[[f64; 2]; 2]>, sum: f64, n: usize, tenths: Vec<f64>, pub peak: f32 }
impl Meter {
    pub fn new(rate: u32, ch: usize) -> Meter {
        let r = rate as f64;
        let part = |hz: f64, q: f64| { let k = (PI * hz / r).tan(); (k, q, 1.0 + k / q + k * k) };
        let (k, q, all) = part(1681.974450955533, 0.7071752369554196);
        let high = 10f64.powf(3.999843853973347 / 20.0);
        let band = high.powf(0.4996667741545416);
        let a = Curve { b: [(high + band * k / q + k * k) / all, 2.0 * (k * k - high) / all, (high - band * k / q + k * k) / all], a: [2.0 * (k * k - 1.0) / all, (1.0 - k / q + k * k) / all] };
        let (k, q, all) = part(38.13547087602444, 0.5003270373238773);
        let b = Curve { b: [1.0, -2.0, 1.0], a: [2.0 * (k * k - 1.0) / all, (1.0 - k / q + k * k) / all] };
        Meter { ch, step: (rate as usize / 10).max(1), a, b, left: vec![[[0.0; 2]; 2]; ch], sum: 0.0, n: 0, tenths: vec![], peak: 0.0 }
    }
    pub fn push(&mut self, sound: &[f32]) {
        for f in sound.chunks_exact(self.ch) {
            for (c, &s) in f.iter().enumerate() {
                self.peak = self.peak.max(s.abs());
                // One channel comes out of two speakers. The bass channel doesn't count, and the ones behind count for more.
                let weight = match (self.ch, c) { (1, _) => 2.0, (6.., 3) => 0.0, (5, 3..) | (6.., 4..) => 1.41, _ => 1.0 };
                let v = self.a.run(&mut self.left[c][0], s as f64);
                let v = self.b.run(&mut self.left[c][1], v);
                self.sum += v * v * weight;
            }
            self.n += 1;
            if self.n == self.step { self.tenths.push(self.sum / self.n as f64); (self.sum, self.n) = (0.0, 0) }
        }
    }
    /// In LUFS. None for silence, or less than half a second.
    pub fn loudness(&self) -> Option<f64> {
        let say = |p: f64| -0.691 + 10.0 * p.log10();
        let mean = |l: &[f64]| l.iter().sum::<f64>() / l.len() as f64;
        let l: Vec<f64> = self.tenths.windows(4).map(mean).filter(|p| *p > 0.0 && say(*p) > -70.0).collect();
        if l.is_empty() { return None }
        let floor = say(mean(&l)) - 10.0;
        let l: Vec<f64> = l.into_iter().filter(|p| say(*p) > floor).collect();
        (!l.is_empty()).then(|| say(mean(&l)))
    }
}
