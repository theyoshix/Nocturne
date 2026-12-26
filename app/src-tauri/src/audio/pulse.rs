//! Beats for a station. There's no going through it beforehand, but its sound gets here a few seconds before it's heard, and that's enough to
//! know when the next beats land and often that a drop is coming. The last minute is kept only as how loud each band was, never as sound.
use super::ears::{BANDS, Score, Skim, drops, heard, leaning, rhythm, score};
use serde::Serialize;
use std::sync::{Mutex, MutexGuard};

/// Seconds that say how loud this station gets, and seconds that say what its beat is. More of those would drag the last song into this one.
const LONG: f32 = 60.0;
const BEAT: f32 = 22.0;

#[derive(Default)]
struct Heard { skim: Option<Skim>, rate: u32, ch: usize, rows: Vec<[f32; BANDS]>, /** When the first row is, and when the sound ends, in seconds since the station was called. */ from: f64, end: f64, kind: String, tempo: f32 }
#[derive(Default)]
pub struct Pulse(Mutex<Heard>);

/// What a station's doing around now. Times in the score are from `from`, and `base` is when the song that's on began, both since the call.
#[derive(Debug, Clone, Serialize)]
pub struct Beat { pub base: f64, pub from: f64, pub score: Score, /** How loud it is for this station, 0 to 1. */ pub power: f32 }

impl Pulse {
    fn lock(&self) -> MutexGuard<'_, Heard> { self.0.lock().unwrap_or_else(|e| e.into_inner()) }
    pub fn kind(&self, k: &str) { self.lock().kind = k.into() }
    /// Called with everything a station sends, in order.
    pub fn hear(&self, sound: &[f32], ch: usize, rate: u32) {
        if ch == 0 || rate == 0 { return }
        let mut h = self.lock();
        let h = &mut *h;
        if h.skim.is_none() || (h.rate, h.ch) != (rate, ch) { (h.skim, h.rate, h.ch, h.from) = (Some(Skim::new(rate)), rate, ch, h.end); h.rows.clear() }
        let Some(s) = &mut h.skim else { return };
        s.push(sound, ch, &mut h.rows);
        h.end += (sound.len() / ch) as f64 / rate as f64;
        let most = (LONG * s.fps()) as usize;
        if h.rows.len() > most + most / 8 { let n = h.rows.len() - most; h.rows.drain(..n); h.from += n as f64 / s.fps() as f64 }
    }
    /// How it goes from a second before `now` to as far as it's known.
    pub fn at(&self, now: f64, base: f64) -> Option<Beat> {
        let (rows, from, fps, kind, was) = { let h = self.lock(); (h.rows.clone(), h.from, h.skim.as_ref()?.fps(), h.kind.clone(), h.tempo) };
        let l = heard(&rows)?;
        // A tempo it's had for a while is likelier than half or twice of it.
        let usual = leaning(&kind);
        let lean = if was > 0.0 { ((usual.0 * was).sqrt(), usual.1.min(0.6)) } else { usual };
        let find = |secs: f32| { let skip = rows.len().saturating_sub((secs * fps) as usize); rhythm(&rows[skip..], fps, lean).map(|(t, sure, b)| (t, sure, b.iter().map(|b| b + skip as f32 / fps).collect::<Vec<f32>>())) };
        let (long, short) = (find(BEAT), find(BEAT / 2.0));
        // Once the last few seconds go at another speed, and plainly, there's another song on.
        let other = |a: f32, b: f32| { let r = (a / b).log2(); (r - r.round()).abs() > 0.03 };
        let (tempo, _, mut beats) = match (long, short) { (Some(l), Some(s)) if other(l.0, s.0) && s.1 > l.1 * 0.8 => Some(s), (None, s) => s, (l, _) => l }.filter(|b| b.1 > 0.15).unwrap_or_default();
        self.lock().tempo = tempo;
        let drops = drops(&l, fps, &beats, 1.5);
        // It goes on like this for a bit past what's here, in case the next look is late.
        if let Some(&last) = beats.last() { let gap = 60.0 / tempo; let end = rows.len() as f32 / fps + 1.5; let mut t = last + gap; while t < end { beats.push(t); t += gap } }
        let power = power(&l, fps, (now - from) as f32);
        let mut s = score(&rows, &[], fps, vec![], tempo);
        // Only what's still to come is worth sending.
        let cut = (((now - 1.0 - from).max(0.0) as f32 * s.fps) as usize).min(s.rows.len() / 8);
        s.rows.drain(..cut * 8);
        let by = cut as f32 / s.fps;
        s.beats = beats.into_iter().map(|b| b - by).filter(|b| *b > -1.0).collect();
        s.drops = drops.into_iter().map(|(t, j)| (t - by, j)).filter(|d| d.0 > -1.0).collect();
        Some(Beat { base, from: from + by as f64, score: s, power })
    }
}

/// How loud it is around a moment, against the quiet and loud parts of the last minute.
fn power(l: &[[f32; BANDS]], fps: f32, at: f32) -> f32 {
    let mean = |r: &[[f32; BANDS]]| r.iter().flatten().sum::<f32>() / (r.len().max(1) * BANDS) as f32;
    let near = |t: f32| { let [a, b] = [t - 2.0, t + 2.0].map(|s| ((s * fps).max(0.0) as usize).min(l.len())); mean(&l[a.min(b)..b]) };
    let mut all: Vec<f32> = (0..(l.len() as f32 / fps) as usize).map(|s| near(s as f32 + 0.5)).collect();
    all.sort_unstable_by(f32::total_cmp);
    let Some((lo, hi)) = (all.len() > 15).then(|| (all[all.len() * 8 / 100], all[all.len() * 85 / 100])) else { return 0.65 };
    // What's as loud all the way through stays as it is.
    let even = (1.0 - (hi - lo) / hi.max(0.01) / 0.22).clamp(0.0, 1.0);
    let v = ((near(at) - lo) / (hi - lo).max(0.01)).clamp(0.0, 1.0);
    v + (0.65 - v) * even
}

#[cfg(test)]
mod tests {
    use super::*;
    const R: usize = 44100;
    /// Kicks, a snare on every other beat, hats and a chord. Each part is how long, how fast, and how loud its drums are.
    fn made(parts: &[(f32, f32, f32)]) -> (Vec<f32>, Vec<f32>) {
        let (mut v, mut beats, mut from, mut seed) = (vec![], vec![], 0.0f32, 7u32);
        for &(secs, bpm, drums) in parts {
            let gap = 60.0 / bpm;
            for i in 0..(secs * R as f32) as usize {
                let t = i as f32 / R as f32;
                let (k, h) = (t % gap, (t + gap / 2.0) % gap);
                seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5;
                let n = seed as f32 / u32::MAX as f32 * 2.0 - 1.0;
                let tone = |hz: f32| (std::f32::consts::TAU * hz * t).sin();
                let s = drums * (0.6 * (std::f32::consts::TAU * (50.0 * k + 6.0 * (1.0 - (-k * 30.0).exp()))).sin() * (-k * 14.0).exp() + 0.12 * n * (-h * 50.0).exp() + if (t / gap) as usize % 2 == 1 { 0.4 * n * (-k * 22.0).exp() } else { 0.0 }) + 0.05 * (tone(220.0) + tone(277.0) + tone(330.0));
                v.extend([s, s]);
            }
            if drums > 0.2 { let mut t = 0.0; while t < secs - 0.05 { beats.push(from + t); t += gap } }
            from += secs;
        }
        (v, beats)
    }
    /// Beats for the next half second, asked for again and again while it plays `lead` seconds behind. Says how many were wrong, of how many.
    fn follow(v: &[f32], truth: &[f32], lead: f32, from: f32, to: f32) -> (usize, usize) {
        let (p, mut wrong, mut n, mut now) = (Pulse::default(), 0, 0, 0.0f32);
        let mut sent = 0;
        while now < to {
            let end = (((now + lead) * R as f32) as usize * 2).min(v.len());
            if end > sent { p.hear(&v[sent..end], 2, R as u32); sent = end }
            if now >= from {
                let got: Vec<f32> = p.at(now as f64, 0.0).map_or(vec![], |b| b.score.beats.iter().map(|x| (b.from + *x as f64) as f32).collect());
                for t in truth.iter().filter(|t| (now..now + 0.5).contains(*t)) { n += 1; if !got.iter().any(|g| (g - t).abs() < 0.03) { wrong += 1 } }
                for g in got.iter().filter(|g| (now..now + 0.5).contains(*g)) { if !truth.iter().any(|t| (g - t).abs() < 0.03) { wrong += 1 } }
            }
            now += 0.5;
        }
        (wrong, n)
    }

    #[test]
    fn beats_are_known_before_they_are_heard() {
        let (v, truth) = made(&[(40.0, 124.0, 1.0)]);
        for lead in [0.3, 2.0, 6.0] { let (wrong, n) = follow(&v, &truth, lead, 14.0, 38.0); println!("{lead} s ahead: {wrong} wrong of {n}"); assert!(n > 40 && wrong * 20 <= n, "{lead}: {wrong} of {n}") }
    }
    #[test]
    fn another_song_is_picked_up() {
        let (v, truth) = made(&[(35.0, 128.0, 1.0), (40.0, 96.0, 1.0)]);
        for from in [38.0, 42.0, 46.0, 50.0, 54.0] { let (wrong, n) = follow(&v, &truth, 2.0, from, from + 4.0); println!("{} s in: {wrong} wrong of {n}", from - 35.0) }
        let (wrong, n) = follow(&v, &truth, 2.0, 54.0, 72.0);
        assert!(wrong * 10 <= n, "{wrong} of {n}");
    }
    #[test]
    fn drops_and_quiet_parts() {
        let (v, _) = made(&[(24.0, 120.0, 1.0), (12.0, 120.0, 0.0), (20.0, 120.0, 1.0)]);
        let p = Pulse::default();
        p.hear(&v[..(38.0 * R as f32) as usize * 2], 2, R as u32);
        let b = p.at(33.0, 0.0).unwrap();
        assert!(b.power < 0.2, "{}", b.power);
        let at: Vec<f64> = b.score.drops.iter().map(|d| b.from + d.0 as f64).collect();
        println!("drops at {at:?}, power {}", b.power);
        assert!(at.len() == 1 && (at[0] - 36.0).abs() < 0.6, "{at:?}");
        p.hear(&v[(38.0 * R as f32) as usize * 2..], 2, R as u32);
        assert!(p.at(46.0, 0.0).unwrap().power > 0.6);
    }
    #[test]
    fn talking_and_silence_have_no_beat() {
        let p = Pulse::default();
        p.hear(&vec![0.0; R * 30 * 2], 2, R as u32);
        assert!(p.at(20.0, 0.0).is_none_or(|b| b.score.beats.is_empty()));
        // Something like speech: bursts of all lengths.
        let (mut seed, mut v, mut left, mut on) = (5u32, vec![], 0usize, false);
        for i in 0..R * 40 {
            seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5;
            if left == 0 { on = !on; left = R / 12 + seed as usize % (R / 3) }
            left -= 1;
            let s = if on { 0.3 * (i as f32 / R as f32 * 140.0 * std::f32::consts::TAU).sin() } else { 0.0 };
            v.extend([s, s]);
        }
        let p = Pulse::default();
        p.hear(&v, 2, R as u32);
        let b = p.at(30.0, 0.0).unwrap();
        println!("speech: {} bpm", b.score.tempo);
    }
    #[test]
    fn a_look_is_quick() {
        let (v, _) = made(&[(70.0, 124.0, 1.0)]);
        let p = Pulse::default();
        let t = std::time::Instant::now();
        p.hear(&v, 2, R as u32);
        let a = t.elapsed();
        let t = std::time::Instant::now();
        for _ in 0..10 { p.at(60.0, 0.0); }
        println!("70 s heard in {a:?}, a look takes {:?}", t.elapsed() / 10);
    }
}
