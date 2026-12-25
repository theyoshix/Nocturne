//! Finding the singer, so the vocals can be turned down for karaoke. The voice in most songs sits right in the middle, the same in both ears,
//! while much of the rest is spread out to the sides. So whatever's in the middle, in the range of a voice and not a drum hit, is taken for
//! singing. It's a good guess and no more: a lead guitar in the middle goes too, and echoes spread to the sides stay behind.
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex, num_complex::Complex};
use std::{collections::VecDeque, sync::Arc};

/// The sound's looked at in pieces of about 85 ms, four of them over each other everywhere.
const OVER: usize = 4;
/// A drum hit covers many pitches at one moment, a note one pitch for many moments. To tell them apart, it looks this many pieces back and
/// ahead, and this many steps up and down. Any longer, and quick words are taken for drums.
const LONG: usize = 4;
const WIDE: usize = 8;

/// One piece: what's in the middle, how strong each pitch of that is, and how much it's the same on both sides, nought to one.
struct Piece { mid: Vec<Complex<f32>>, size: Vec<f32>, same: Vec<f32> }

pub struct Voice {
    n: usize, hop: usize, fwd: Arc<dyn RealToComplex<f32>>, inv: Arc<dyn ComplexToReal<f32>>, win: Vec<f32>, /** How much of each pitch can be a voice. */ range: Vec<f32>,
    left: Vec<f32>, right: Vec<f32>, past: VecDeque<Piece>, /** Which of those is next. */ next: usize, sum: Vec<f32>,
    /** Frames taken in and given back, and how many come first that belong to nothing. */ given: usize, made: usize, early: usize,
    /// How strong what the two sides share is, and what they don't, over the last ten seconds.
    shared: f32, apart: f32,
}

fn ease(v: f32, from: f32, to: f32) -> f32 { let k = ((v - from) / (to - from)).clamp(0.0, 1.0); k * k * (3.0 - 2.0 * k) }
fn middle(l: &mut [f32]) -> f32 { let k = l.len() / 2; *l.select_nth_unstable_by(k, f32::total_cmp).1 }

impl Voice {
    pub fn new(rate: u32) -> Voice {
        let n = 4096 * ((rate as usize + 24000) / 48000).max(1).next_power_of_two();
        let hop = n / OVER;
        let mut p = RealFftPlanner::new();
        let hz = |k: usize| k as f32 * rate as f32 / n as f32;
        Voice {
            n, hop, fwd: p.plan_fft_forward(n), inv: p.plan_fft_inverse(n),
            win: (0..n).map(|i| (std::f32::consts::PI * (i as f32 + 0.5) / n as f32).sin()).collect(),
            // Bass and kick drum live below the voice, and cymbals above it.
            range: (0..=n / 2).map(|k| if k == 0 || k == n / 2 { 0.0 } else { ease(hz(k), 95.0, 175.0) * (1.0 - 0.7 * ease(hz(k), 9000.0, 15000.0)) }).collect(),
            left: vec![0.0; n - hop], right: vec![0.0; n - hop], past: VecDeque::new(), next: 0, sum: vec![0.0; n], given: 0, made: 0, early: n - hop, shared: 0.0, apart: 0.0,
        }
    }
    /// Takes in more sound, two samples a frame, and gives back the singing in it, one sample a frame. That comes about 150 ms later.
    pub fn push(&mut self, data: &[f32]) -> Vec<f32> {
        let mut out = vec![];
        self.given += data.len() / 2;
        for f in data.chunks_exact(2) {
            self.left.push(f[0]); self.right.push(f[1]);
            if self.left.len() == self.n { self.look(); if self.past.len() > self.next + LONG { self.make(&mut out) } }
        }
        self.made += out.len();
        out
    }
    /// How much there is to go by: nought for a song that's the same on both sides, where everything's in the middle.
    fn wide(&self) -> f32 { ease(self.apart / (self.shared + 1e-9), 0.0006, 0.003) }
    /// Another song, which may be nothing like the last.
    pub fn fresh(&mut self) { (self.shared, self.apart) = (0.0, 0.0) }
    pub fn flat(&self) -> bool { self.shared > 1e-3 && self.wide() == 0.0 }
    /// The rest of it, once there's no more sound to come.
    pub fn finish(mut self) -> Vec<f32> {
        let (given, made) = (self.given, self.made);
        let mut out = vec![];
        while out.len() < given - made { out.extend(self.push(&vec![0.0; self.hop * 2])) }
        out.truncate(given - made);
        out
    }

    fn look(&mut self) {
        let (mut l, mut r) = (self.fwd.make_output_vec(), self.fwd.make_output_vec());
        for (side, to) in [(&mut self.left, &mut l), (&mut self.right, &mut r)] {
            let mut x: Vec<f32> = side.iter().zip(&self.win).map(|(s, w)| s * w).collect();
            let _ = self.fwd.process(&mut x, to);
            side.drain(..self.hop);
        }
        let n = l.len();
        // How much of each pitch the two sides share, with its neighbors' say in it, which keeps it from flickering.
        let (mut both, mut all) = (vec![0.0f32; n], vec![0.0f32; n]);
        for k in 0..n { both[k] = 2.0 * (l[k] * r[k].conj()).re; all[k] = l[k].norm_sqr() + r[k].norm_sqr() }
        let near = |v: &[f32], k: usize| v[k] + 0.5 * (v[k.saturating_sub(1)] + v[(k + 1).min(n - 1)]);
        let same: Vec<f32> = (0..n).map(|k| (near(&both, k) / (near(&all, k) + 1e-12)).clamp(0.0, 1.0)).collect();
        // The part of both that points the same way. What's left on either side of it has nothing more in common.
        let mid: Vec<Complex<f32>> = (0..n).map(|k| {
            let (sum, diff) = ((l[k] + r[k]).norm_sqr(), (l[k] - r[k]).norm_sqr());
            (l[k] + r[k]) * 0.5 * (1.0 - (diff / (sum + 1e-12)).sqrt()).max(0.0).sqrt()
        }).collect();
        let size = mid.iter().map(|c| c.norm()).collect();
        let (a, b) = (0..n).fold((0.0, 0.0), |(a, b), k| (a + (l[k] + r[k]).norm_sqr(), b + (l[k] - r[k]).norm_sqr()));
        self.shared = self.shared * 0.998 + a / (self.n * self.n) as f32; self.apart = self.apart * 0.998 + b / (self.n * self.n) as f32;
        self.past.push_back(Piece { mid, size, same });
    }

    fn make(&mut self, out: &mut Vec<f32>) {
        let (p, wide) = (&self.past[self.next], self.wide());
        let n = p.mid.len();
        let (mut c, mut some) = (vec![Complex::default(); n], [0.0f32; 2 * WIDE + 1]);
        for k in 0..n {
            if self.range[k] == 0.0 || p.size[k] < 1e-6 || wide == 0.0 { continue }
            let t = self.past.len();
            for (s, q) in some.iter_mut().zip(&self.past) { *s = q.size[k] }
            let held = middle(&mut some[..t]);
            let (from, to) = (k.saturating_sub(WIDE), (k + WIDE + 1).min(n));
            some[..to - from].copy_from_slice(&p.size[from..to]);
            let hit = middle(&mut some[..to - from]);
            let note = held * held / (held * held + hit * hit + 1e-12);
            c[k] = p.mid[k] * self.range[k] * wide * ease(p.same[k], 0.5, 0.9) * (0.1 + 0.9 * ease(note, 0.05, 0.3));
        }
        let mut x = self.inv.make_output_vec();
        let _ = self.inv.process(&mut c, &mut x);
        let k = 2.0 / (OVER * self.n) as f32;
        for ((s, x), w) in self.sum.iter_mut().zip(&x).zip(&self.win) { *s += x * w * k }
        let skip = self.early.min(self.hop);
        self.early -= skip;
        out.extend_from_slice(&self.sum[skip..self.hop]);
        self.sum.copy_within(self.hop.., 0);
        let n = self.n;
        self.sum[n - self.hop..].fill(0.0);
        if self.next == LONG { self.past.pop_front(); } else { self.next += 1 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;
    const RATE: usize = 48000;

    /// Someone singing "ah" up and down a few notes, in the middle.
    fn singer(secs: usize) -> Vec<[f32; 2]> {
        let mut at = [0.0f32; 24];
        (0..secs * RATE).map(|i| {
            let t = i as f32 / RATE as f32;
            let note = [220.0, 246.9, 277.2, 329.6, 293.7, 246.9][(t * 1.6) as usize % 6] * (1.0 + 0.012 * (TAU * 5.4 * t).sin());
            let breath = ((t * 1.6).fract() * 12.0).min(1.0) * (1.0 - (t * 1.6).fract()).min(0.12) / 0.12;
            let v: f32 = at.iter_mut().enumerate().map(|(h, a)| {
                let f = note * (h + 1) as f32;
                *a = (*a + f / RATE as f32).fract();
                let loud = [(800.0, 0.9), (1200.0, 0.6), (2900.0, 0.35)].iter().map(|(c, g): &(f32, f32)| g * (-((f - c) / 260.0).powi(2)).exp()).sum::<f32>() + 0.12 / (h + 1) as f32;
                (*a * TAU).sin() * loud
            }).sum();
            [v * breath * 0.16; 2]
        }).collect()
    }
    /// Chords spread wide, each side a little out of tune with the other.
    fn chords(secs: usize) -> Vec<[f32; 2]> {
        (0..secs * RATE).map(|i| {
            let t = i as f32 / RATE as f32;
            let c = [[220.0, 277.2, 329.6], [196.0, 246.9, 293.7]][(t / 2.0) as usize % 2];
            [0.997, 1.003].map(|off: f32| c.iter().flat_map(|f| (1..6).map(move |h| (f * off * h as f32, h))).map(|(f, h)| (TAU * f * t + f * off).sin() / h as f32).sum::<f32>() * 0.05)
        }).collect()
    }
    fn bass(secs: usize) -> Vec<[f32; 2]> { (0..secs * RATE).map(|i| { let t = i as f32 / RATE as f32; [(TAU * [55.0, 49.0][(t / 2.0) as usize % 2] * t).sin() * 0.25; 2] }).collect() }
    /// Kick and snare, both in the middle.
    fn drums(secs: usize) -> Vec<[f32; 2]> {
        let mut seed = 7u32;
        (0..secs * RATE).map(|i| {
            let t = (i % (RATE / 2)) as f32 / RATE as f32;
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let noise = seed as f32 / u32::MAX as f32 * 2.0 - 1.0;
            let v = if (i / (RATE / 2)) % 2 == 0 { (TAU * (50.0 * t + 6.0 * (1.0 - (-t * 30.0).exp()))).sin() * (-t * 14.0).exp() * 0.6 } else { noise * (-t * 28.0).exp() * 0.4 };
            [v; 2]
        }).collect()
    }
    fn flat(l: &[Vec<[f32; 2]>]) -> Vec<f32> { (0..l[0].len()).flat_map(|i| { let mut s = [0.0; 2]; for x in l { s[0] += x[i][0]; s[1] += x[i][1] } s }).collect() }
    /// The mix without the voice, all of it, put through in uneven pieces.
    fn without(mix: &[f32]) -> Vec<f32> {
        let mut v = Voice::new(RATE as u32);
        let mut sung = vec![];
        let mut rest = mix;
        for n in [1000, 7, 4096, 12000, 333].iter().cycle() { let k = (n * 2).min(rest.len()); sung.extend(v.push(&rest[..k])); rest = &rest[k..]; if rest.is_empty() { break } }
        sung.extend(v.finish());
        assert_eq!(sung.len(), mix.len() / 2, "as much comes out as went in");
        mix.chunks_exact(2).zip(&sung).flat_map(|(f, s)| [f[0] - s, f[1] - s]).collect()
    }
    /// How much of one part is still there, in decibels, leaving out the first and last bit.
    fn left(of: &[[f32; 2]], out: &[f32]) -> f32 {
        let r = RATE / 2..of.len() - RATE / 2;
        let (mut a, mut b) = (0f64, 0f64);
        for i in r { for s in 0..2 { a += (out[i * 2 + s] * of[i][s]) as f64; b += (of[i][s] * of[i][s]) as f64 } }
        20.0 * ((a / b).abs().max(1e-6)).log10() as f32
    }

    /// Takes the singing out of a file, to listen to: NOCTURNE_SONG=in.flac, and NOCTURNE_OUT=out.wav for where it goes.
    #[test]
    #[ignore]
    fn file() {
        let (from, to) = (std::env::var("NOCTURNE_SONG").unwrap(), std::env::var("NOCTURNE_OUT").unwrap());
        let mut s = super::super::decode::Source::open(std::path::Path::new(&from)).unwrap();
        let (mut all, t) = (vec![], std::time::Instant::now());
        while let Some(b) = s.next().unwrap() { all.extend(b) }
        let t = (t.elapsed(), std::time::Instant::now());
        let out = without(&all);
        println!("{} s of sound, read in {:?}, done in {:?}", all.len() / 2 / s.rate as usize, t.0, t.1.elapsed());
        let (n, r) = (out.len() as u32 * 4, s.rate);
        let head: Vec<u8> = [b"RIFF".to_vec(), (n + 36).to_le_bytes().to_vec(), b"WAVEfmt ".to_vec(), 16u32.to_le_bytes().to_vec(), 3u16.to_le_bytes().to_vec(), 2u16.to_le_bytes().to_vec(), r.to_le_bytes().to_vec(), (r * 8).to_le_bytes().to_vec(), 8u16.to_le_bytes().to_vec(), 32u16.to_le_bytes().to_vec(), b"data".to_vec(), n.to_le_bytes().to_vec()].concat();
        std::fs::write(to, [head, out.iter().flat_map(|s| s.to_le_bytes()).collect()].concat()).unwrap();
    }

    #[test]
    fn a_song_thats_the_same_on_both_sides_is_left_alone() {
        let band = flat(&[singer(4), chords(4), drums(4)]);
        let same: Vec<f32> = band.chunks_exact(2).flat_map(|f| [f[0]; 2]).collect();
        let out = without(&same);
        // It takes a moment to notice.
        assert!(out[RATE..].iter().zip(&same[RATE..]).all(|(a, b)| (a - b).abs() < 1e-6));
        let mut v = Voice::new(RATE as u32);
        v.push(&same); assert!(v.flat());
        let mut v = Voice::new(RATE as u32);
        v.push(&band); assert!(!v.flat());
        // Silence says nothing either way.
        let mut v = Voice::new(RATE as u32);
        v.push(&vec![0.0; RATE]); assert!(!v.flat());
    }

    #[test]
    fn the_singer_goes_and_the_band_stays() {
        let (sung, wide, low, hits) = (singer(6), chords(6), bass(6), drums(6));
        let far: Vec<[f32; 2]> = wide.iter().map(|f| f.map(|s| s * 0.25)).collect();
        let gone = left(&sung, &without(&flat(&[sung.clone(), far])));
        let out = without(&flat(&[sung.clone(), wide.clone(), low.clone(), hits.clone()]));
        let l = [("singer", left(&sung, &out)), ("chords", left(&wide, &out)), ("bass", left(&low, &out)), ("drums", left(&hits, &out))];
        println!("nearly alone: {gone:.1} dB, in the mix: {l:?}");
        assert!(gone < -18.0, "a singer who's nearly alone is down by {gone:.1} dB");
        assert!(l[0].1 < -20.0, "{l:?}");
        for x in &l[1..] { assert!(x.1 > -2.5 && x.1 < 1.0, "{l:?}") }
    }
}
