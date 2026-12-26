//! Beats for a station. There's no going through it beforehand, but its sound gets here a few seconds before it's heard, and that's enough to
//! know when the next beats land and often that a drop is coming. The last minute is kept only as how loud each band was, never as sound.
use super::ears::{BANDS, Score, Skim, drops, heard, leaning, rhythm, score, starts};
use serde::Serialize;
use std::sync::{Mutex, MutexGuard};

/// Seconds that say how loud this station gets, and seconds that say what its beat is. More of those would drag the last song into this one.
const LONG: f32 = 60.0;
const BEAT: f32 = 22.0;

#[derive(Default)]
struct Heard { skim: Option<Skim>, rate: u32, ch: usize, rows: Vec<[f32; BANDS]>, /** When the first row is, and when the sound ends, in seconds since the station was called. */ from: f64, end: f64, kind: String, wheel: Wheel }

/// The beat, once there is one. It keeps turning by itself and is only nudged by what's found, because in real music what's found comes and
/// goes from one look to the next, and single beats of it land half a beat off. Times are in seconds since the call.
#[derive(Default, Clone)]
struct Wheel {
    /// Seconds from beat to beat, nought without one, and the beats that won't be moved any more because they're about to be heard.
    gap: f64, set: Vec<f64>,
    /// Since when there's been a beat, and up to where in the sound there plainly was.
    since: f64, sure: f64,
    /// Since when it's looked like another tempo, and which, and since when it's looked like it's beside the beat.
    other: Option<(f64, f64)>, beside: Option<f64>, wrong: Option<f64>,
}
impl Wheel {
    /// Takes in what a look at the sound up to `end` found, and says when the beats are from a second ago until a bit after that.
    fn turn(&mut self, now: f64, end: f64, tempo: f32, sure: f32, found: &[f64], side: impl Fn(f64, f64) -> f32) -> Vec<f64> {
        if self.set.last().is_some_and(|l| (now - l).abs() > 4.0) { self.set.clear() }
        let gap = if tempo > 0.0 { 60.0 / tempo as f64 } else { 0.0 };
        // It takes a plainer beat to start than to go on.
        let mut good = gap > 0.0 && sure > if self.gap > 0.0 { 0.1 } else { 0.2 };
        if good && self.gap > 0.0 {
            let by = (gap / self.gap).log2();
            if by.abs() < 0.05 { self.gap = gap; self.other = None }
            else {
                // Another tempo has to last, and longest if it's only half or twice of this one.
                let since = match self.other { Some((t, g)) if (gap / g).log2().abs() < 0.05 => t, _ => now };
                self.other = Some((since, gap));
                let twin = (by.abs() - 1.0).abs() < 0.05;
                if now - since >= if twin { 8.0 } else { 1.5 } { *self = Wheel { gap, since: now, ..Wheel::default() } } else { good = twin }
            }
        } else if good { (self.gap, self.since) = (gap, now) }
        if good { self.sure = end }
        // The longer there's been a beat, the longer it's believed in without one to be found.
        if self.gap > 0.0 && end - self.sure > (now - self.since).clamp(2.0, 12.0) { *self = Wheel::default() }
        if self.gap == 0.0 { return vec![] }
        let gap = self.gap;
        let near: Vec<f64> = if good { found.to_vec() } else { vec![] };
        // How far the beats found around a moment are from where they'd be if one was right there, and how much they agree.
        let off = |at: f64| {
            let (mut x, mut y, mut n) = (0.0, 0.0, 0.0);
            for b in near.iter().filter(|b| (*b - at).abs() < gap * 8.5) { let a = (b - at) / gap * std::f64::consts::TAU; x += a.cos(); y += a.sin(); n += 1.0 }
            (n >= 5.0).then(|| (y.atan2(x) / std::f64::consts::TAU * gap, x.hypot(y) / n))
        };
        let (mut l, mut moved) = (self.set.clone(), None);
        let mut at = match self.set.last() {
            // The kick's plainly been halfway between for a while.
            Some(&l) if side(l, gap) < -0.35 && { let t = *self.wrong.get_or_insert(now); now - t >= 3.0 } => { (self.wrong, self.beside) = (None, None); moved = Some(l + gap * 1.5); l + gap * 0.5 }
            Some(&l) => {
                if side(l, gap) >= -0.35 { self.wrong = None }
                match off(l) { Some((by, like)) if by.abs() > gap * 0.2 && like > 0.6 && (by.abs() < gap * 0.35 || side(l, gap) < 0.0) => {
                    let t = *self.beside.get_or_insert(now);
                    if now - t >= 2.5 { self.beside = None; let at = if by < -gap * 0.35 { l + by + gap } else { l + by }; moved = Some(at + gap); at } else { l }
                } Some(_) => { self.beside = None; l } None => l }
            }
            None => { let Some((by, _)) = off(now) else { return vec![] }; let by = if side(now + by, gap) < -0.1 { by + gap * 0.5 } else { by }; now + by - gap * ((1.0 + by) / gap).ceil() }
        };
        while at + gap < end + 1.5 {
            at += gap;
            if let Some(b) = near.iter().min_by(|a, b| (*a - at).abs().total_cmp(&(*b - at).abs())).filter(|b| (*b - at).abs() < gap * 0.2) { at += (b - at) * 0.3 }
            l.push(at);
        }
        // The first one after it's been put right stays too, or the next look would start from the wrong ones again.
        self.set = l.iter().copied().filter(|b| *b > now - 2.0 && *b < moved.map_or(now + 0.5, |m| (m + gap * 0.5).max(now + 0.5))).collect();
        l
    }
}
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
        let (rows, from, fps, kind, was) = { let h = self.lock(); (h.rows.clone(), h.from, h.skim.as_ref()?.fps(), h.kind.clone(), h.wheel.gap) };
        let l = heard(&rows)?;
        // A tempo it's had for a while is likelier than half or twice of it.
        let usual = leaning(&kind);
        let lean = if was > 0.0 { ((usual.0 * 60.0 / was as f32).sqrt(), usual.1.min(0.6)) } else { usual };
        let find = |secs: f32| { let skip = rows.len().saturating_sub((secs * fps) as usize); rhythm(&rows[skip..], fps, lean).map(|(t, sure, b)| (t, sure, b.iter().map(|b| b + skip as f32 / fps).collect::<Vec<f32>>())) };
        let (long, short) = (find(BEAT), find(BEAT / 2.0));
        // Once the last few seconds go at another speed, and plainly, there's another song on.
        let other = |a: f32, b: f32| { let r = (a / b).log2(); (r - r.round()).abs() > 0.03 };
        let (tempo, sure, beats) = match (long, short) { (Some(l), Some(s)) if other(l.0, s.0) && s.1 > l.1 * 0.8 => Some(s), (None, s) => s, (l, _) => l }.unwrap_or_default();
        let drops = drops(&l, fps, &beats, 1.5);
        let found: Vec<f64> = beats.iter().map(|b| *b as f64 + from).collect();
        // Loud open hats halfway between the kicks are easily taken for the beat. Kicks are low, and those hats aren't. Above nought, the kicks
        // around a moment are on it and on what's a whole number of beats away, and below, they're halfway between.
        let [low, mid, high] = [(0, 3), (6, 20), (22, BANDS)].map(|(a, b)| starts(&l, a, b));
        let side = |at: f64, gap: f64| {
            let sum = |v: &[f32], by: f64| (-8..=8).filter_map(|k| { let r = ((at + (k as f64 + by) * gap - from) * fps as f64 - 2.0).round(); (r >= 2.0 && r + 2.0 < v.len() as f64).then(|| v[r as usize - 2..=r as usize + 2].iter().copied().fold(0.0, f32::max)) }).sum::<f32>();
            let than = |v: &[f32]| { let (a, b) = (sum(v, 0.0), sum(v, 0.5)); ((a + 1.0) / (b + 1.0)).ln() };
            than(&low) + 0.7 * than(&mid) - 0.3 * than(&high)
        };
        let (beats, gap) = { let mut h = self.lock(); let b = h.wheel.turn(now, from + rows.len() as f64 / fps as f64, tempo, sure, &found, side); (b, h.wheel.gap) };
        let tempo = if gap > 0.0 { (60.0 / gap) as f32 } else { 0.0 };
        let power = power(&l, fps, (now - from) as f32);
        let mut s = score(&rows, &[], fps, vec![], tempo);
        // Only what's still to come is worth sending.
        let cut = (((now - 1.0 - from).max(0.0) as f32 * s.fps) as usize).min(s.rows.len() / 8);
        s.rows.drain(..cut * 8);
        let by = cut as f32 / s.fps;
        s.beats = beats.into_iter().map(|b| (b - from) as f32 - by).filter(|b| *b > -1.0).collect();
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
    /// Real music is only plain now and then, and some of what's found in it is half a beat off. Neither may stop the beat or double it.
    #[test]
    fn a_beat_carries_on_through_doubt() {
        let (mut w, mut hit, mut now) = (Wheel::default(), Vec::<f64>::new(), 10.0f64);
        for look in 0..150 {
            let found: Vec<f64> = (0..200).map(|k| k as f64 * 0.5).filter(|b| (now - 12.0..now + 8.0).contains(b)).map(|b| if (b * 2.0) as i64 % 11 == 0 { b + 0.25 } else { b }).collect();
            let l = if look % 7 > 3 && look > 5 { w.turn(now, now + 8.0, 0.0, 0.0, &[], |_, _| 0.0) } else { w.turn(now, now + 8.0, if look % 25 == 24 { 240.0 } else { 120.0 }, 0.5, &found, |_, _| 0.0) };
            hit.extend(l.iter().filter(|b| (now..now + 0.4).contains(*b)));
            now += 0.4;
        }
        assert!(hit.len() > 115 && hit.windows(2).all(|w| (w[1] - w[0] - 0.5).abs() < 0.12), "{hit:?}");
        // With nothing to be found for long enough, it does stop.
        for _ in 0..40 { now += 0.4; w.turn(now, now + 8.0, 0.0, 0.0, &[], |_, _| 0.0); }
        assert!(w.turn(now, now + 8.0, 0.0, 0.0, &[], |_, _| 0.0).is_empty());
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

    /// Listens to real stations and keeps how loud each band was, and what had come by when.
    #[test]
    #[ignore = "needs real stations"]
    fn keep_bands() {
        let (Ok(list), Ok(dir)) = (std::env::var("NOCTURNE_LISTEN"), std::env::var("NOCTURNE_BANDS")) else { return };
        let secs: f64 = std::env::var("NOCTURNE_SECS").ok().and_then(|s| s.parse().ok()).unwrap_or(150.0);
        let jobs: Vec<_> = std::fs::read_to_string(list).unwrap().lines().map(|l| { let (n, u) = l.split_once('\t').unwrap(); (n.to_string(), u.to_string(), dir.clone()) }).map(|(name, url, dir)| std::thread::spawn(move || {
            use super::super::live::{Air, Piece};
            let (air, t0) = (Air::tune(&url, || {}), std::time::Instant::now());
            let (p, mut rows, mut came, mut played, mut start, mut fps) = (air.pulse(), Vec::<[f32; BANDS]>::new(), Vec::<(f64, f64)>::new(), 0.0, None::<f64>, 0.0);
            while t0.elapsed().as_secs_f64() < secs {
                std::thread::sleep(std::time::Duration::from_millis(50));
                let t = t0.elapsed().as_secs_f64();
                { let h = p.lock(); if let Some(s) = &h.skim { fps = s.fps(); let first = (h.from * fps as f64).round() as usize; rows.extend(&h.rows[(rows.len() - first.min(rows.len())).min(h.rows.len())..]); if came.last().is_none_or(|c| c.1 < h.end) { came.push((t, h.end)) } if start.is_none() && h.end >= 2.0 { start = Some(t) } } }
                while start.is_some_and(|s| played < t - s) { match air.take() { Some(Piece::Sound { rate, ch, data }) => played += (data.len() / ch) as f64 / rate as f64, Some(Piece::Name(n)) => println!("{name} {played:.1}: {n}"), Some(_) => {} None => break } }
            }
            let kind = p.lock().kind.clone();
            println!("{name}: {} rows, {kind}, starts {start:?}", rows.len());
            std::fs::write(format!("{dir}/{name}.json"), serde_json::to_string(&(fps, kind, start, came, rows.iter().map(|r| r.to_vec()).collect::<Vec<_>>())).unwrap()).unwrap();
        })).collect();
        for j in jobs { j.join().unwrap() }
    }

    /// Plays those back against the clock and says where the beat stopped, doubled or went off on its own.
    #[test]
    #[ignore = "needs kept bands"]
    fn play_bands() {
        let Ok(dir) = std::env::var("NOCTURNE_BANDS") else { return };
        let jobs: Vec<_> = std::fs::read_dir(dir).unwrap().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|x| x == "json")).map(|f| std::thread::spawn(move || {
            type Kept = (f32, String, f64, Vec<(f64, f64)>, Vec<Vec<f32>>);
            let (fps, kind, start, came, rows): Kept = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
            let rows: Vec<[f32; BANDS]> = rows.into_iter().map(|r| r.try_into().unwrap()).collect();
            let p = Pulse::default(); p.kind(&kind);
            let (mut n, mut k, mut t, mut hit, mut out) = (0, 0, start, Vec::<f64>::new(), String::new());
            let mut have: Vec<f64> = vec![];
            let end = came.last().unwrap().0;
            while t < end {
                while k < came.len() && came[k].0 <= t { k += 1 }
                let upto = ((came[k.max(1) - 1].1 * fps as f64) as usize).min(rows.len());
                { let mut h = p.lock(); if h.skim.is_none() { h.skim = Some(Skim::new(44100)) } h.rows.extend(&rows[n..upto]); h.end = upto as f64 / fps as f64; let most = (LONG * fps) as usize; if h.rows.len() > most + most / 8 { let d = h.rows.len() - most; h.rows.drain(..d); h.from += d as f64 / fps as f64 } }
                n = upto;
                let now = t - start;
                if let Some(b) = p.at(now, 0.0) {
                    let gap = if b.score.tempo > 0.0 { 60.0 / b.score.tempo as f64 } else { 0.5 };
                    let was = have.len();
                    have.retain(|x| *x < now + 0.12);
                    let last = have.last().copied().unwrap_or(-1.0);
                    have.extend(b.score.beats.iter().map(|x| *x as f64 + b.from).filter(|x| *x > last + gap * 0.5 && *x > now - 1.0));
                    let _ = was;
                    if ((now / 0.4) as usize).is_multiple_of(5) { out += &format!("{}", b.score.tempo.round()); out.push(' ') }
                }
                hit.extend(have.iter().filter(|x| **x >= now && **x < now + 0.4));
                t += 0.4;
            }
            // What it'd be with everything known: half a minute around each moment.
            let mut off = [0usize; 4];
            let mut plain = 0;
            let mut s = 15.0f64;
            while s < end - start - 5.0 {
                let [a, z] = [s - 12.0, s + 12.0].map(|x| ((x.max(0.0) * fps as f64) as usize).min(rows.len()));
                if let Some((bpm, sure, b)) = rhythm(&rows[a..z], fps, leaning(&kind)) && sure > 0.3 {
                    plain += 1;
                    let gap = 60.0 / bpm as f64;
                    let want: Vec<f64> = b.iter().map(|x| *x as f64 + a as f64 / fps as f64).filter(|x| (s..s + 5.0).contains(x)).collect();
                    let got: Vec<f64> = hit.iter().copied().filter(|x| (s..s + 5.0).contains(x)).collect();
                    let miss = want.iter().filter(|w| !got.iter().any(|g| (g - *w).abs() < gap * 0.15)).count();
                    if got.is_empty() { off[0] += 1 } else if got.len() * 3 > want.len() * 4 + 3 { off[1] += 1 } else if got.len() * 4 < want.len() * 3 { off[2] += 1 } else if miss * 3 > want.len() { off[3] += 1 }
                }
                s += 5.0;
            }
            let (l, mut low) = (heard(&rows).unwrap(), [0f32; 2]);
            let v = starts(&l, 0, 3);
            let mut away = vec![];
            for (j, w) in hit.windows(9).enumerate().step_by(8) {
                let near = |t: f64| { let r = (t * fps as f64 - 2.0) as usize; v[r.saturating_sub(2).min(v.len() - 1)..(r + 3).min(v.len())].iter().copied().fold(0.0, f32::max) };
                let (a, b) = w.windows(2).fold((0.0, 0.0), |s, x| (s.0 + near(x[0]), s.1 + near((x[0] + x[1]) / 2.0)));
                low[0] += a; low[1] += b; if b > a * 1.3 + 0.5 { away.push(format!("{:.0}", hit[j])) }
            }
            println!("{:12} kick on the beat {:.1}, halfway {:.1}, beside it at {}", f.file_stem().unwrap().to_string_lossy(), low[0], low[1], away.join(" "));
            let odd: Vec<String> = hit.windows(3).filter_map(|w| { let (a, b) = (w[1] - w[0], w[2] - w[1]); let r = b / a; (!(0.75..1.33).contains(&r)).then(|| format!("{:.0}:x{r:.1}", w[1])) }).collect();
            println!("{:12} plain {plain:2}  none {} too many {} too few {} elsewhere {} | jumps {:3} | {}\n    {out}", f.file_stem().unwrap().to_string_lossy(), off[0], off[1], off[2], off[3], odd.len(), odd.iter().take(24).cloned().collect::<Vec<_>>().join(" "));
        })).collect();
        for j in jobs { j.join().unwrap() }
    }
}
