//! Reading a song from disk as 32-bit float samples. Float holds every 16 and 24-bit value exactly, so nothing is lost on the way through.
//!
//! Each kind of file has a reader behind the same small interface, so the rest of the player never needs to know which one it's got.
mod ape;
mod common;
mod dsd;
mod m4a;
mod wavpack;
mod wma;
pub use {common::codecs, wma::media};
use std::{panic::{AssertUnwindSafe, catch_unwind}, path::{Path, PathBuf}};

/// Every format this player can decode. The scanner only picks up files that end in one of these.
pub const EXTENSIONS: &[&str] = &["flac", "wav", "aiff", "aif", "aifc", "m4a", "m4b", "mp4", "aac", "mp3", "ogg", "oga", "opus", "mka", "wv", "ape", "wma", "dsf", "dff"];

#[derive(Clone, Copy)]
struct Info { rate: u32, ch: usize, bits: Option<u32> }

trait Decode {
    fn info(&self) -> Info;
    /// The next run of samples, channels side by side. None at the end.
    fn next(&mut self) -> Result<Option<Vec<f32>>, String>;
    /// The next sample out is the one at this moment. Past the end, there just isn't one.
    fn seek(&mut self, seconds: f64) -> Result<(), String>;
}

pub struct Source { d: Box<dyn Decode>, pub rate: u32, pub ch: usize, pub bits: Option<u32> }

impl Source {
    pub fn open(path: &Path) -> Result<Source, String> { careful(|| Source::find(path)).map_err(|e| if far(&crate::cue::file(path)).exists() { e } else { "its file can’t be found".into() }) }
    fn find(path: &Path) -> Result<Source, String> {
        let (path, part) = crate::cue::split(path);
        let path = &path;
        let kind = path.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        let d: Box<dyn Decode> = match kind.as_str() {
            "wv" => Box::new(wavpack::WavPack::open(path)?),
            "ape" => Box::new(ape::Ape::open(path)?),
            "wma" => Box::new(wma::Wma::open(path)?),
            "dsf" | "dff" => Box::new(dsd::File::open(path)?),
            _ => Box::new(common::Common::open(path)?),
        };
        let Info { rate, ch, bits } = d.info();
        if rate == 0 || ch == 0 { return Err("there's no sound in it".into()) }
        // What's only there to fill up its first and last block isn't music.
        let trim = matches!(kind.as_str(), "m4a" | "m4b" | "mp4").then(|| m4a::ends(&far(path), rate)).flatten();
        let d = match trim { Some((from, n)) => Box::new(Part::new(d, from, Some(n))?), None => d };
        let frame = |n: u64| (n * rate as u64 + 37) / 75;
        let d = match part { Some((from, to)) => Box::new(Part::new(d, frame(from), (to > from).then(|| frame(to) - frame(from)))?), None => d };
        Ok(Source { d, rate, ch, bits })
    }
    pub fn next(&mut self) -> Result<Option<Vec<f32>>, String> { careful(|| self.d.next()) }
    pub fn seek(&mut self, seconds: f64) -> Result<(), String> { careful(|| self.d.seek(seconds)) }
}

/// Only some of a file: one song out of several, or all of it but the padding. It starts and stops on the very sample, so the next one can follow it without a seam.
struct Part { d: Box<dyn Decode>, info: Info, from: u64, /** How many frames it is, unless it goes on to the end. */ len: Option<u64>, at: u64, /** Frames to throw away first. */ skip: u64 }
impl Part {
    fn new(d: Box<dyn Decode>, from: u64, len: Option<u64>) -> Result<Part, String> {
        let info = d.info();
        let mut p = Part { d, info, from, len, at: 0, skip: 0 };
        if p.from > 0 { p.seek(0.0)? }
        Ok(p)
    }
}
impl Decode for Part {
    fn info(&self) -> Info { self.info }
    fn next(&mut self) -> Result<Option<Vec<f32>>, String> {
        let left = self.len.map_or(u64::MAX, |l| l.saturating_sub(self.at));
        if left == 0 { return Ok(None) }
        let Some(mut v) = self.d.next()? else { return Ok(None) };
        if self.skip > 0 { let k = self.skip.min((v.len() / self.info.ch) as u64); self.skip -= k; v.drain(..k as usize * self.info.ch); }
        let n = (v.len() / self.info.ch) as u64;
        if n > left { v.truncate(left as usize * self.info.ch) }
        self.at += n.min(left);
        Ok(Some(v))
    }
    fn seek(&mut self, seconds: f64) -> Result<(), String> {
        self.at = (seconds.max(0.0) * self.info.rate as f64).round() as u64;
        if self.len.is_some_and(|l| self.at >= l) { return Ok(()) }
        // Sound that was squeezed isn't quite right just after a jump, and here that'd be heard where two songs meet.
        let to = self.from + self.at;
        self.skip = if self.info.bits.is_none() { to.min(self.info.rate as u64 / 4) } else { 0 };
        self.d.seek((to - self.skip) as f64 / self.info.rate as f64)
    }
}

/// The full path, in the form that lets Windows go past 260 characters when there are nearly that many.
fn far(path: &Path) -> PathBuf {
    match path.to_str() { Some(p) if p.encode_utf16().count() > 240 && !p.starts_with(r"\\") => format!(r"\\?\{}", p.replace('/', r"\")).into(), _ => path.into() }
}

/// A decoder that trips over a damaged file should cost that one song, not the player.
pub fn careful<T>(f: impl FnOnce() -> Result<T, String>) -> Result<T, String> { catch_unwind(AssertUnwindSafe(f)).unwrap_or_else(|_| Err("it's damaged".into())) }

/// Little-endian whole numbers, the way APE and Windows hand them over. 8-bit ones have their middle at 128.
fn floats(b: &[u8], bits: u32) -> Vec<f32> {
    match bits {
        8 => b.iter().map(|&v| (v as f32 - 128.0) / 128.0).collect(),
        16 => b.as_chunks::<2>().0.iter().map(|&v| i16::from_le_bytes(v) as f32 / 32768.0).collect(),
        24 => b.as_chunks::<3>().0.iter().map(|&[x, y, z]| (i32::from_le_bytes([0, x, y, z]) >> 8) as f32 / 8388608.0).collect(),
        _ => b.as_chunks::<4>().0.iter().map(|&v| (i32::from_le_bytes(v) as f64 / 2147483648.0) as f32).collect(),
    }
}
