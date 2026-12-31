//! Mixes the end of one song into the start of the next, on the beat. It's worked out and mixed while the first one plays, and the engine only
//! puts it in the right place. The tempo slides from one song's to the other's while both are heard: the first starts at its own speed and
//! the second arrives at its own, so neither is touched anywhere else. The pitch slides along, as on a turntable, which keeps drums whole.
//!
//! With handoffs on, one singer stops before the next begins. The singing in the overlap is found once the mix is there, and if there's any
//! need for it, a second mix takes the first one's place. Only the music changes speed and swaps its bass in that one: a voice that did would
//! sound like somebody else's. Without it, or if it's late, the first one stands.
//!
//! For karaoke, a mix comes with the singing that's in it, which has been through all the same things, so it can be turned down there too.
use super::{decode::Source, ears::Score, engine::{Item, Length}, format::{OutFormat, Rate, remix}};
use std::{f64::consts::FRAC_PI_2, path::{Path, PathBuf}, sync::{Arc, Mutex, MutexGuard}};

/// How far apart two tempos can be, and how many seconds an overlap may take.
const APART: f64 = 1.06;
const LONGEST: f64 = 24.0;
/// Beats further off an even row than this aren't steady enough to line anything up with.
const LOOSE: f64 = 0.025;
/// Everything under this belongs to the bass.
const BASS: f64 = 160.0;
/// Both ends of a mix are on a hundredth of a second, where every usual rate has a whole sample.
const TICK: f64 = 0.01;
/// A bit of the first song alone goes in front, to ease over into the mix.
const LEAD: f64 = 0.02;

/// How a song goes, and its key.
#[derive(Clone, Default)]
pub struct Heard { pub score: Score, pub key: Option<u8> }

#[derive(Clone, PartialEq, Debug)]
pub struct Side { pub id: i64, pub path: PathBuf, pub secs: f64, pub gain: f32 }
#[derive(Clone, PartialEq, Debug)]
pub struct Want { pub a: Side, pub b: Side, pub out: OutFormat, pub length: Length, /** One singer stops before the next begins. */ pub hand: bool, /** It's no use without the singing in it, for karaoke. */ pub sing: bool }

/// The mix itself. It takes over at `from` in the first song and hands back at `to` in the second, which is heard from frame `lead` on.
pub struct Bridge { pub want: Want, pub from: f64, pub to: f64, pub lead: usize, pub data: Vec<f32>, /** The singing in it from the overlap on, left and right, if that was asked for. */ pub voice: Vec<f32>, /** Every so many frames: where the second song is, and how fast. */ pub marks: Vec<(usize, f64, f64)>, /** How many seconds into the overlap one singer hands over to the other, if they do. */ pub hand: Option<f64> }

/// Where two songs meet: when each one's first beat of the overlap is, how long its beats are, and how many there are.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plan { pub a: f64, pub b: f64, pub ga: f64, pub gb: f64, pub beats: usize }
impl Plan {
    /// Which part of each song is needed: a second extra on both sides, for looking around and for easing over.
    pub fn reads(&self) -> [(f64, f64); 2] { [(self.a, self.ga), (self.b, self.gb)].map(|(t, g)| (((t - 1.0) / TICK).floor().max(0.0) * TICK, ((t + g * self.beats as f64 + 1.0) / TICK).ceil() * TICK)) }
}

type Ask = Box<dyn Fn(i64) -> Option<Heard> + Send + Sync>;
/// Finds the singing in a file between two times, for as long as it's told to go on: left and right at `SUNG`.
type Sing = Box<dyn Fn(&Path, f64, f64, &dyn Fn() -> bool) -> Option<Vec<f32>> + Send + Sync>;
const SUNG: f64 = 44100.0;
#[derive(Default)]
struct Desk { want: Option<Want>, got: Option<(Want, Option<Arc<Bridge>>)>, busy: bool }
pub struct Blend { ask: Ask, sing: Sing, desk: Mutex<Desk> }

impl Blend {
    pub fn new(ask: impl Fn(i64) -> Option<Heard> + Send + Sync + 'static, sing: impl Fn(&Path, f64, f64, &dyn Fn() -> bool) -> Option<Vec<f32>> + Send + Sync + 'static) -> Blend { Blend { ask: Box::new(ask), sing: Box::new(sing), desk: Mutex::default() } }
    fn lock(&self) -> MutexGuard<'_, Desk> { self.desk.lock().unwrap_or_else(|e| e.into_inner()) }

    /// What's coming up. The work's done on a thread that's only there while there's some.
    pub fn want(self: &Arc<Self>, w: Option<Want>) {
        let mut d = self.lock();
        if d.want == w { return }
        d.got = d.got.take().filter(|g| w.as_ref() == Some(&g.0));
        d.want = w;
        if d.want.is_none() || d.got.is_some() || d.busy { return }
        d.busy = true;
        let me = self.clone();
        if std::thread::Builder::new().name("blend".into()).spawn(move || me.work()).is_err() { d.busy = false }
    }
    /// The mix that was asked for, once it's there.
    pub fn ready(&self) -> Option<Arc<Bridge>> { self.lock().got.as_ref().and_then(|g| g.1.clone()) }
    /// Whether it's been settled, one way or the other.
    #[cfg(test)]
    pub fn settled(&self) -> bool { let d = self.lock(); !d.busy && (d.want.is_none() || d.got.is_some()) }

    fn work(&self) {
        crate::calm();
        loop {
            let w = { let mut d = self.lock(); match d.want.clone() { Some(w) if d.got.is_none() => w, _ => { d.busy = false; return } } };
            let r = super::decode::careful(|| Ok(self.make(&w))).ok().flatten();
            let p = r.as_ref().map(|r| r.0);
            { let mut d = self.lock(); if d.want.as_ref() != Some(&w) { continue } d.got = Some((w.clone(), r.map(|r| Arc::new(r.1)))) }
            let Some(p) = p.filter(|_| w.hand && !w.sing && w.out.ch == 2 && w.out.rate as f64 >= SUNG) else { continue };
            let Some(r) = super::decode::careful(|| Ok(self.hand(&w, p))).ok().flatten() else { continue };
            let mut d = self.lock();
            if d.want.as_ref() == Some(&w) { d.got = Some((w, Some(Arc::new(r)))) }
        }
    }
    /// The same mix with one singer at a time. None if they don't get in each other's way, or it isn't wanted anymore.
    fn hand(&self, w: &Want, p: Plan) -> Option<Bridge> {
        let go = || self.lock().want.as_ref() == Some(w);
        let [a, b] = p.reads();
        let one = (self.sing)(&w.a.path, a.0, a.1, &go)?;
        // Nobody's singing, so there's nobody to wait for.
        if one.iter().all(|s| s.abs() < 0.01) { return None }
        let two = (self.sing)(&w.b.path, b.0, b.1, &go)?;
        mix(w, p, Some([&one, &two])).ok().filter(|b| b.hand.is_some())
    }
    fn make(&self, w: &Want) -> Option<(Plan, Bridge)> {
        let a = (self.ask)(w.a.id)?;
        // Not worth listening to the next one if this one has nothing to line up with.
        if a.score.beats.len() < 32 || self.lock().want.as_ref() != Some(w) { return None }
        let b = (self.ask)(w.b.id)?;
        let p = plan(&a, w.a.secs, &b, w.b.secs, w.length)?;
        if !w.sing { return Some((p, mix(w, p, None).ok()?)) }
        if w.out.ch != 2 || (w.out.rate as f64) < SUNG { return None }
        let go = || self.lock().want.as_ref() == Some(w);
        let [x, y] = p.reads();
        let (one, two) = ((self.sing)(&w.a.path, x.0, x.1, &go)?, (self.sing)(&w.b.path, y.0, y.1, &go)?);
        Some((p, mix(w, p, Some([&one, &two])).ok()?))
    }
}

// ---- where to meet
/// An even row through some beats: when the first one is, and how long each takes. Those that landed far off don't count.
fn row(l: &[f32]) -> Option<(f64, f64)> {
    let fit = |l: &[(f64, f64)]| {
        let n = l.len() as f64;
        let (mx, my) = (l.iter().map(|p| p.0).sum::<f64>() / n, l.iter().map(|p| p.1).sum::<f64>() / n);
        let g = l.iter().map(|p| (p.0 - mx) * (p.1 - my)).sum::<f64>() / l.iter().map(|p| (p.0 - mx).powi(2)).sum::<f64>();
        (my - g * mx, g)
    };
    let mut l: Vec<(f64, f64)> = l.iter().enumerate().map(|(i, t)| (i as f64, *t as f64)).collect();
    if l.len() < 8 { return None }
    let (t, g) = fit(&l);
    let off = |p: &(f64, f64), t: f64, g: f64| (p.1 - t - g * p.0).abs();
    l.sort_by(|p, q| off(p, t, g).total_cmp(&off(q, t, g)));
    l.truncate((l.len() * 3).div_ceil(4));
    let (t, g) = fit(&l);
    let rms = (l.iter().map(|p| off(p, t, g).powi(2)).sum::<f64>() / l.len() as f64).sqrt();
    (g > 0.1 && rms < LOOSE).then_some((t, g))
}

/// How loud a song is from moment to moment, and what it sounds like there.
struct Look<'a> { s: &'a Score, usual: f64 }
impl<'a> Look<'a> {
    fn new(s: &'a Score) -> Look<'a> { let mut l = Look { s, usual: 1.0 }; l.usual = l.mean(0.0, 1e9).iter().sum::<f64>().max(1.0); l }
    fn mean(&self, a: f64, b: f64) -> [f64; 8] {
        let n = self.s.rows.len() / 8;
        let at = |t: f64| ((t.max(0.0) * self.s.fps as f64) as usize).min(n);
        let (a, b) = (at(a), at(b));
        let mut m = [0.0; 8];
        for r in self.s.rows[a * 8..b.max(a) * 8].chunks_exact(8) { for (m, v) in m.iter_mut().zip(r) { *m += *v as f64 / (b - a) as f64 } }
        m
    }
    /// Against how loud the whole song is: 1 is as usual.
    fn loud(&self, a: f64, b: f64) -> f64 { self.mean(a, b).iter().sum::<f64>() / self.usual }
    /// How different it is after `t` from before, 0 to about 1.
    fn turn(&self, t: f64, by: f64) -> f64 {
        let (x, y) = (self.mean(t - by, t), self.mean(t, t + by));
        x.iter().zip(&y).map(|(x, y)| (x - y).abs()).sum::<f64>() / x.iter().zip(&y).map(|(x, y)| x + y).sum::<f64>().max(1.0)
    }
}

/// Steps around the circle of fifths between two keys, the second one `up` semitones higher. Those that aren't known are neither near nor far.
fn steps(a: Option<u8>, b: Option<u8>, up: i32) -> i32 {
    let (Some(a), Some(b)) = (a, b) else { return 2 };
    // A minor key shares its notes with the major one three semitones up.
    let fifth = |k: u8| (if k < 12 { k as i32 } else { k as i32 - 12 + 3 } * 7).rem_euclid(12);
    let d = (fifth(a) - (fifth(b) + up * 7).rem_euclid(12)).abs();
    d.min(12 - d)
}

/// Picks where to leave one song and enter the next, and for how many bars. None if they can't be lined up.
pub fn plan(a: &Heard, la: f64, b: &Heard, lb: f64, length: Length) -> Option<Plan> {
    let (sa, sb) = (&a.score, &b.score);
    if sa.beats.len() < 32 || sb.beats.len() < 32 || sa.tempo <= 0.0 || sb.tempo <= 0.0 { return None }
    // One may be counted twice as fast as the other. Every second beat of that one will do.
    let r = sa.tempo / sb.tempo;
    let (ja, jb) = if r > 1.4 { (2, 1) } else if r < 0.71 { (1, 2) } else { (1, 1) };
    let (xa, xb) = (Look::new(sa), Look::new(sb));
    let mut best: Option<(f64, Plan)> = None;
    for bars in match length { Length::Auto => [8, 4, 2, 1].as_slice(), Length::Short => &[2, 1], Length::Long => &[8, 4] } {
        let n = bars * 4;
        // The rows are fitted over 16 beats at least, so one that's early or late doesn't tilt them.
        let ends = |s: &Score, j: usize| -> Vec<usize> { (0..s.beats.len()).filter(|i| i % (4 * j) == s.first as usize % 4).collect() };
        let every = |s: &Score, i: usize, j: usize, back: bool| {
            let l: Vec<f32> = s.beats.iter().skip(i % j).step_by(j).copied().collect();
            let (i, m) = (i / j, n.max(16));
            let from = if back { (i + n).min(l.len()).saturating_sub(m) } else { i };
            let (t, g) = row(l.get(from..(from + m).min(l.len()))?)?;
            Some((t + g * (i as f64 - from as f64), g))
        };
        let mut outs: Vec<(f64, f64, f64, f64)> = vec![];
        for i in ends(sa, ja) {
            // The last beat may already be the one after the overlap.
            if i + n * ja > sa.beats.len() || (sa.beats[i] as f64) < la * 0.5 { continue }
            let Some((t, g)) = every(sa, i, ja, true) else { continue };
            let end = t + g * n as f64;
            if end + 0.1 > la || t < 1.0 { continue }
            let (lost, loud) = ((la - end) * xa.loud(end, la), xa.loud(t, end));
            outs.push((lost * 0.1 + loud * 0.8 - 1.6 * xa.turn(t, g * 16.0), loud, t, g));
        }
        let mut ins: Vec<(f64, f64, f64, f64)> = vec![];
        for i in ends(sb, jb) {
            if i + n * jb > sb.beats.len() || sb.beats[i] as f64 > (lb * 0.25).min(45.0) { break }
            let Some((t, g)) = every(sb, i, jb, false) else { continue };
            let end = t + g * n as f64;
            if t < 0.0 || end > lb * 0.5 { continue }
            let (lost, loud) = (t * xb.loud(0.0, t), xb.loud(t, end));
            ins.push((lost * 0.25 + loud * 0.8 - 1.6 * xb.turn(end, g * 16.0), loud, t, g));
        }
        let most = LONGEST.min(la / 4.0).min(lb / 4.0);
        for (ca, fa, ta, ga) in &outs {
            for (cb, fb, tb, gb) in &ins {
                if (ga / gb).max(gb / ga) > APART || ga.max(*gb) * n as f64 > most { continue }
                // The pitch goes along with the speed, so they sound this many semitones closer or further apart than they are. Halfway between two
                // notes is out of tune with everything.
                let up = 12.0 * (gb / ga).log2();
                let clash = (up - up.round()).abs() > 0.3 || steps(a.key, b.key, up.round() as i32) > 2;
                // Two songs in full swing are only heard together for a moment, and the same goes for keys that don't get along.
                let ideal = match fa * fb { x if x > 0.85 => 2.0, x if x > 0.45 => 4.0, _ => 8.0 } / if clash { 2.0 } else { 1.0 };
                let cost = ca + cb + 0.7 * (*bars as f64 / ideal).log2().abs() + 6.0 * (ga / gb).ln().abs();
                if best.is_none_or(|b| cost < b.0) { best = Some((cost, Plan { a: *ta, b: *tb, ga: *ga, gb: *gb, beats: n })) }
            }
        }
    }
    best.map(|b| b.1)
}

// ---- mixing
/// Part of a song the way the device takes it. Both ends are on a `TICK`.
fn read(s: &Side, out: OutFormat, from: f64, to: f64) -> Result<Vec<f32>, String> {
    let mut src = Source::open(&s.path)?;
    let start = (from - 0.1).max(0.0);
    if start > 0.0 { src.seek(start)? }
    let (skip, want) = (((from - start) * out.rate as f64).round() as usize * out.ch, ((to - from) * out.rate as f64).round() as usize * out.ch);
    let mut rate = if src.rate != out.rate { Some(Rate::new(src.rate, out.rate, out.ch)?) } else { None };
    let mut v = vec![];
    while v.len() < skip + want {
        let Some(mut b) = src.next()? else { if let Some(r) = rate.take() { v.extend(r.finish()?) } break };
        if s.gain != 1.0 { for x in &mut b { *x *= s.gain } }
        let b = remix(b, src.ch, out.ch);
        match &mut rate { Some(r) => v.extend(r.push(&b)?), None => v.extend(b) }
    }
    v.drain(..skip.min(v.len()));
    v.resize(want, 0.0);
    Ok(v)
}

/// How many seconds the hits really are after the beats of a row, up to 40 ms either way. Finer than the row itself, which goes by 12 ms steps.
fn snap(v: &[f32], out: OutFormat, first: f64, g: f64, n: usize) -> f64 {
    let hop = (out.rate / 500).max(1) as usize;
    // Only what's low or loud: hats fall in between as well.
    let mut low = [0f32; 2];
    let k = 1.0 - (-std::f32::consts::TAU * 200.0 / out.rate as f32).exp();
    let power: Vec<[f32; 2]> = v.chunks(hop * out.ch).map(|c| {
        let mut p = [1e-7f32; 2];
        for f in c.chunks_exact(out.ch) { let m = f.iter().sum::<f32>() / out.ch as f32; low[0] += (m - low[0]) * k; low[1] += (low[0] - low[1]) * k; p[0] += low[1] * low[1] / hop as f32; p[1] += m * m / hop as f32 }
        p
    }).collect();
    let top = power.iter().fold([1e-6f32; 2], |t, p| [t[0].max(p[0]), t[1].max(p[1])]);
    // How much louder the next 8 ms are than the last 8.
    let rise: Vec<f32> = (0..power.len()).map(|i| {
        if i < 4 || i + 4 > power.len() { return 0.0 }
        (0..2).map(|b| { let s = |r: std::ops::Range<usize>| power[r].iter().map(|p| p[b]).sum::<f32>() / 4.0 / top[b] + 1e-3; (s(i..i + 4) / s(i - 4..i)).ln().max(0.0) }).sum()
    }).collect();
    let step = hop as f64 / out.rate as f64;
    let hits: Vec<(f64, f64)> = (-20i32..=20).map(|d| { let d = d as f64 * 0.002; (d, (0..n).filter_map(|i| rise.get(((first + i as f64 * g + d) / step).round().max(0.0) as usize)).map(|x| *x as f64).sum()) }).collect();
    let mean = hits.iter().map(|h| h.1).sum::<f64>() / hits.len() as f64;
    let (i, top) = hits.iter().enumerate().max_by(|a, b| a.1.1.total_cmp(&b.1.1)).map(|(i, h)| (i, h.1)).unwrap_or((20, 0.0));
    // Nothing sticks out: the row knows best.
    if top < mean * 1.6 || top <= 0.0 { return 0.0 }
    // The middle of the peak.
    let l = &hits[i.saturating_sub(2)..(i + 3).min(hits.len())];
    l.iter().map(|h| h.0 * h.1).sum::<f64>() / l.iter().map(|h| h.1).sum::<f64>()
}

/// Sound between two samples. With `at` on a sample, it's exactly that one.
struct Sinc { table: Vec<[f32; Sinc::WIDE]> }
impl Sinc {
    const WIDE: usize = 64;
    const FINE: usize = 512;
    fn new() -> Sinc {
        let half = Sinc::WIDE as f64 / 2.0;
        Sinc { table: (0..=Sinc::FINE).map(|f| std::array::from_fn(|i| {
            let x = i as f64 - (half - 1.0) - f as f64 / Sinc::FINE as f64;
            if x.abs() < 1e-9 { return 1.0 }
            if x.abs() >= half || f % Sinc::FINE == 0 { return 0.0 }
            let w = 0.42 + 0.5 * (std::f64::consts::PI * x / half).cos() + 0.08 * (2.0 * std::f64::consts::PI * x / half).cos();
            ((std::f64::consts::PI * x).sin() / (std::f64::consts::PI * x) * w) as f32
        })).collect() }
    }
    fn at(&self, v: &[f32], ch: usize, at: f64, to: &mut Vec<f32>) {
        let (i, f) = (at.floor() as i64, at.fract() * Sinc::FINE as f64);
        let (k, part) = (f as usize, f.fract() as f32);
        let (p, q) = (&self.table[k], &self.table[(k + 1).min(Sinc::FINE)]);
        let first = i - (Sinc::WIDE as i64 / 2 - 1);
        for c in 0..ch {
            let mut s = 0.0;
            for j in 0..Sinc::WIDE {
                let n = (first + j as i64) * ch as i64 + c as i64;
                if n >= 0 && (n as usize) < v.len() { s += v[n as usize] * (p[j] + (q[j] - p[j]) * part) }
            }
            to.push(s)
        }
    }
}

/// The bass alone. It goes through forwards and then backwards, so it isn't late and taking it away leaves exactly the rest.
fn bass(v: &[f32], ch: usize, rate: u32) -> Vec<f32> {
    let w = (std::f64::consts::PI * BASS / rate as f64).tan();
    let norm = 1.0 / (1.0 + std::f64::consts::SQRT_2 * w + w * w);
    let (b, a1, a2) = (w * w * norm, 2.0 * (w * w - 1.0) * norm, (1.0 - std::f64::consts::SQRT_2 * w + w * w) * norm);
    let mut out = v.to_vec();
    let n = v.len() / ch;
    for c in 0..ch {
        for back in [false, true] {
            let (mut x1, mut x2, mut y1, mut y2) = (0.0, 0.0, 0.0, 0.0);
            for i in 0..n {
                let k = if back { n - 1 - i } else { i } * ch + c;
                let x = out[k] as f64;
                let y = b * (x + 2.0 * x1 + x2) - a1 * y1 - a2 * y2;
                (x2, x1, y2, y1) = (x1, x, y1, y);
                out[k] = y as f32;
            }
        }
    }
    out
}

/// How long a singer takes to go or to come in.
const BREATH: f64 = 0.12;
/// When one singer should hand over to the other, in seconds, for what's sung in the overlap by each, both ends of it already fading. None if
/// they take turns by themselves.
fn turn(a: &[f32], b: &[f32], rate: f64) -> Option<f64> {
    const STEP: f64 = 0.02;
    let hop = (rate * STEP) as usize * 2;
    let level = |v: &[f32]| -> Vec<f64> { v.chunks(hop).map(|c| (c.iter().map(|s| (s * s) as f64).sum::<f64>() / c.len() as f64).sqrt()).collect() };
    let l = [level(a), level(b)];
    let n = l[0].len();
    let top = [0, 1].map(|i| l[i].iter().copied().fold(0.0, f64::max));
    // What the model finds where nobody sings is far below a voice.
    let on = |i: usize, k: usize| l[i][k] > (top[i] * 0.1).max(0.01);
    let edge = (BREATH / STEP) as usize + 1;
    if n < edge * 4 { return None }
    // How long somebody would be cut off for, if it were at every step.
    let (mut cut, mut lost) = ((0..n).filter(|k| on(0, *k)).count() as f64 * STEP, vec![]);
    for k in 0..n { lost.push(cut); if on(0, k) { cut -= STEP } if on(1, k) { cut += STEP } }
    if lost[edge..n - edge].iter().copied().fold(f64::MAX, f64::min) < 0.3 { return None }
    // Best between two words, and not too far from the middle.
    let near = |i: usize, r: std::ops::Range<usize>| l[i][r].iter().copied().fold(0.0, f64::max) / top[i].max(1e-9);
    let cost = |k: usize| lost[k] + 0.8 * (near(0, k - edge + 1..k + 1) + near(1, k..k + edge)) + 0.15 * n as f64 * STEP * (2.0 * k as f64 / n as f64 - 1.0).powi(2);
    (edge..n - edge).min_by(|x, y| cost(*x).total_cmp(&cost(*y))).map(|k| k as f64 * STEP)
}

/// The frames of a voice that go with places in a song which is a little faster or slower than it should be, so that the voice keeps its pitch.
/// It runs at its own speed, and wherever it's gone too far ahead or behind, it goes over to a spot nearby that sounds the same. It starts
/// right on the first place. Left and right.
fn steady(v: &[f32], places: &[f64], rate: f64) -> Vec<f32> {
    // How far off it may get, how long it takes to go over, and how much is compared: a whole wave of the lowest voice.
    let (far, over, look) = ((rate * 0.008) as i64, (rate * 0.01) as i64, (rate * 0.014) as i64);
    let n = v.len() as i64 / 2;
    let get = |i: i64, c: usize| if i >= 0 && i < n { v[i as usize * 2 + c] } else { 0.0 };
    let mid = |i: i64| get(i, 0) + get(i, 1);
    let mut at = places.first().map_or(0, |p| p.round() as i64);
    let mut next: Option<(i64, i64)> = None;
    let mut out = Vec::with_capacity(places.len() * 2);
    for p in places {
        if next.is_none() && (at as f64 - p).abs() > far as f64 {
            let p = p.round() as i64;
            let alike = |q: i64, step: usize| { let (mut xy, mut yy) = (0.0f64, 1e-9f64); for i in (0..look).step_by(step) { let (x, y) = (mid(at + i) as f64, mid(q + i) as f64); xy += x * y; yy += y * y } xy / yy.sqrt() };
            let best = |l: &mut dyn Iterator<Item = i64>, step: usize| l.map(|q| (alike(q, step), q)).max_by(|a, b| a.0.total_cmp(&b.0)).map_or(p, |b| b.1);
            // Roughly first, then to the frame.
            let q = best(&mut (p - far..=p + far).step_by(4), 4);
            next = Some((best(&mut (q - 4..=q + 4), 1), 0));
        }
        match &mut next {
            Some((q, k)) => {
                let x = (*k as f32 + 0.5) / over as f32;
                for c in 0..2 { out.push(get(at, c) * (1.0 - x) + get(*q, c) * x) }
                (*q, *k) = (*q + 1, *k + 1);
                if *k >= over { at = *q; next = None } else { at += 1 }
            }
            None => { for c in 0..2 { out.push(get(at, c)) } at += 1 }
        }
    }
    out
}
/// The same, but right on the last place.
fn steady_to(v: &[f32], places: &[f64], rate: f64) -> Vec<f32> {
    let turned = |v: &[f32]| -> Vec<f32> { v.chunks_exact(2).rev().flatten().copied().collect() };
    let last = v.len() as f64 / 2.0 - 1.0;
    turned(&steady(&turned(v), &places.iter().rev().map(|p| last - p).collect::<Vec<_>>(), rate))
}

/// `sung` is the singing in what's read of both, for handing over from one to the other and for karaoke.
pub fn mix(w: &Want, p: Plan, sung: Option<[&[f32]; 2]>) -> Result<Bridge, String> {
    let (out, r, ch, n) = (w.out, w.out.rate as f64, w.out.ch, p.beats as f64);
    let [(from, a1), (start, b1)] = p.reads();
    let (va, vb) = (read(&w.a, out, from, a1)?, read(&w.b, out, start, b1)?);
    // Where the overlap starts in each, in frames of what was read. The first song's has to be a whole one.
    let sa = snap(&va, out, p.a - from, p.ga, p.beats);
    let sb = snap(&vb, out, p.b - start, p.gb, p.beats);
    let a0 = ((p.a - from + sa).max(LEAD + TICK) * r).round();
    let mut b0 = (p.b - start + sb).max(0.0) * r;
    // How many beats have gone by at every frame, while a beat gets longer or shorter.
    let long = |b: f64| { let x = (b / n).clamp(0.0, 1.0); p.ga * (p.gb / p.ga).powf(x * x * (3.0 - 2.0 * x)) };
    let mut beats = vec![];
    let mut at = 0.0;
    while at < n { beats.push(at); at += 1.0 / (long(at + 0.5 / (long(at) * r)) * r) }
    // The second song goes on by itself from a whole frame. That moves it by half of one at most.
    let end = b0 + at * p.gb * r;
    b0 += end.round() - end;
    let end = end.round() as usize;

    let tone = Sinc::new();
    let (mut a, mut b) = (Vec::with_capacity(beats.len() * ch), Vec::with_capacity(beats.len() * ch));
    for x in &beats { tone.at(&va, ch, a0 + x * p.ga * r, &mut a); tone.at(&vb, ch, b0 + x * p.gb * r, &mut b) }
    let mut hand = None;
    // Both singers as they'll be heard, once there's a handoff.
    let mut voices: Option<Vec<f32>> = None;
    // The same without a handoff: each on its own, the way it is in its song.
    let mut each = None;
    if let Some([one, two]) = sung {
        // The singing goes through the same change of speed, so taking it away leaves the rest as it was.
        let k = SUNG / r;
        let (mut sa, mut sb) = (Vec::with_capacity(a.len()), Vec::with_capacity(b.len()));
        for x in &beats { tone.at(one, 2, (a0 + x * p.ga * r) * k, &mut sa); tone.at(two, 2, (b0 + x * p.gb * r) * k, &mut sb) }
        for s in &mut sa { *s *= w.a.gain }
        for s in &mut sb { *s *= w.b.gain }
        // As loud as they'd be in the mix.
        let faded = |v: &[f32], up: bool| -> Vec<f32> { v.iter().enumerate().map(|(i, s)| { let (hi, ho) = (beats[i / 2] / n * FRAC_PI_2).sin_cos(); s * if up { hi } else { ho } as f32 }).collect() };
        hand = if w.hand { turn(&faded(&sa, false), &faded(&sb, true), r) } else { None };
        if let Some(t) = hand {
            let soft = |x: f64| { let x = x.clamp(0.0, 1.0); (x * x * (3.0 - 2.0 * x)) as f32 };
            for (a, s) in a.iter_mut().zip(&sa) { *a -= s }
            for (b, s) in b.iter_mut().zip(&sb) { *b -= s }
            // At the device's rate, but nowhere near the song's changing speed. One leaves the first song without a seam, the other joins the second.
            let even = |v: &[f32], long: usize, gain: f32| { let mut o = Vec::with_capacity(long * 2); for i in 0..long { tone.at(v, 2, i as f64 * k, &mut o) } for s in &mut o { *s *= gain } o };
            let one = steady(&even(one, va.len() / 2, w.a.gain), &beats.iter().map(|x| a0 + x * p.ga * r).collect::<Vec<_>>(), r);
            // The last frame of the overlap is the one before the second song goes on by itself.
            let off = end as f64 - 1.0 - (b0 + beats[beats.len() - 1] * p.gb * r);
            let two = steady_to(&even(two, vb.len() / 2, w.b.gain), &beats.iter().map(|x| b0 + x * p.gb * r + off).collect::<Vec<_>>(), r);
            voices = Some((0..beats.len() * 2).map(|j| {
                let i = j / 2;
                let now = i as f64 / r;
                let (up, down) = (beats[i] / n * FRAC_PI_2).sin_cos();
                one[j] * down as f32 * (1.0 - soft((now - t) / BREATH + 1.0)) + two[j] * up as f32 * soft((now - t) / BREATH)
            }).collect());
        }
        if w.sing && hand.is_none() { each = Some((sa, sb)) }
    }
    let (la, lb) = (bass(&a, ch, out.rate), bass(&b, ch, out.rate));

    // Handing over on both sides happens on a tick.
    let head = (((a0 / r - LEAD) / TICK + 1e-6).floor() * TICK * r).round() as usize;
    let tail = (((end as f64 / r) / TICK - 1e-6).ceil() * TICK * r).round() as usize;
    let lead = a0 as usize - head;
    let mut data = va[head * ch..a0 as usize * ch].to_vec();
    let join = |[a, la, b, lb]: [&[f32]; 4], ch: usize, to: &mut Vec<f32>| for (i, x) in beats.iter().enumerate() {
        // Equal power, so the loudness holds steady. The bass changes over within a beat in the middle, so there's never two at once.
        let curve = |x: f64| { let (up, down) = (x.clamp(0.0, 1.0) * FRAC_PI_2).sin_cos(); (up as f32, down as f32) };
        let ((hi, ho), (li, lo)) = (curve(x / n), curve(x - n / 2.0 + 0.5));
        for k in i * ch..(i + 1) * ch { to.push((a[k] - la[k]) * ho + la[k] * lo + (b[k] - lb[k]) * hi + lb[k] * li) }
    };
    join([&a, &la, &b, &lb], ch, &mut data);
    if let Some(v) = &voices { for (d, v) in data[lead * ch..].iter_mut().zip(v) { *d += v } }
    let mut voice = vec![];
    if let Some([_, two]) = sung.filter(|_| w.sing) {
        match (voices, each) {
            (Some(v), _) => voice = v,
            (_, Some((sa, sb))) => join([&sa, &bass(&sa, 2, out.rate), &sb, &bass(&sb, 2, out.rate)], 2, &mut voice),
            _ => {}
        }
        // The bit of the second song that goes on the end, up to the tick.
        let from = voice.len();
        for i in end..tail.max(end) { tone.at(two, 2, i as f64 * SUNG / r, &mut voice) }
        for s in &mut voice[from..] { *s *= w.b.gain }
    }
    data.extend_from_slice(&vb[end * ch..tail.max(end) * ch]);
    let tail = tail.max(end);
    let marks = (0..beats.len()).step_by(2048).map(|i| (lead + i, start + (b0 / r) + beats[i] * p.gb, p.gb / long(beats[i]))).chain([(lead + beats.len(), start + end as f64 / r, 1.0)]).collect();
    Ok(Bridge { want: w.clone(), from: from + head as f64 / r, to: start + tail as f64 / r, lead, data, voice, marks, hand })
}

impl Side { pub fn of(i: &Item, gain: f32) -> Side { Side { id: i.id, path: i.path.clone(), secs: i.secs, gain } } }
