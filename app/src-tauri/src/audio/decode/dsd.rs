//! DSD: one bit at a time, millions of times a second. DSF and DSDIFF files, plain or packed the way SACDs are (DST).
//! It's turned into ordinary samples at 88.2 or 96 kHz, flat to 30 kHz, with the noise DSD hides above that taken out.
use super::{Decode, Info};
use dsd_file::{Container, DsdReader};
use dsd_pcm::Decimator;
use std::{fs, io::{BufReader, Read, Seek, SeekFrom}, path::Path};

/// DSD bytes in, ordinary samples out. WavPack uses it too.
pub struct Pcm { d: Decimator, ch: usize, skip: usize, done: bool }

impl Pcm {
    pub fn new(rate: u32, ch: usize) -> Result<Pcm, String> { Ok(Pcm { d: Decimator::new(rate, ch).map_err(|e| e.to_string())?, ch, skip: 0, done: false }) }
    pub fn rate(&self) -> u32 { self.d.output_rate() }
    fn out(&mut self, v: Vec<f64>) -> Vec<f32> {
        let cut = (self.skip * self.ch).min(v.len());
        self.skip -= cut / self.ch;
        v[cut..].iter().map(|&s| s as f32).collect()
    }
    /// A byte for each channel in turn, the earliest bit first.
    pub fn push(&mut self, bytes: &[u8]) -> Result<Vec<f32>, String> {
        let mut v = vec![];
        self.d.process_interleaved(bytes, &mut v).map_err(|e| e.to_string())?;
        Ok(self.out(v))
    }
    /// What's still inside the filters, once.
    pub fn end(&mut self) -> Option<Vec<f32>> {
        if std::mem::replace(&mut self.done, true) { return None }
        let mut v = vec![];
        self.d.finish(&mut v);
        Some(self.out(v))
    }
    pub fn stop(&mut self) { self.d.reset(); self.done = true; }
    /// Gets ready for a jump, and says which byte of each channel to start from: a multiple of `step`, and early enough for the
    /// filters to have settled by the moment asked for.
    pub fn aim(&mut self, seconds: f64, step: u64) -> u64 {
        self.d.reset();
        self.done = false;
        let (each, to) = (self.d.factor() as u64 / 8, (seconds.max(0.0) * self.rate() as f64).round() as u64);
        let step = step.max(each).next_multiple_of(each);
        let from = to.saturating_sub(self.d.latency() as u64 * 2) * each / step * step;
        self.skip = (to - from / each) as usize;
        from
    }
}

enum Kind {
    /// Blocks of one channel after another. Usually the earliest bit is each byte's lowest.
    Dsf { block: usize, low_first: bool },
    Dff,
    /// Packed frames, 75 a second, and where each one starts once a jump has needed to know.
    Dst { d: Box<dsd_dst::Decoder>, starts: Vec<u64> },
}

pub struct File { f: BufReader<fs::File>, pcm: Pcm, kind: Kind, ch: usize, start: u64, end: u64, /** Bytes of each channel: all of them, and how many have gone by. */ all: u64, at: u64 }

fn say(e: impl std::fmt::Display) -> String { e.to_string() }

impl File {
    pub fn open(path: &Path) -> Result<File, String> {
        let len = fs::metadata(path).map_err(say)?.len();
        let r = DsdReader::new(BufReader::with_capacity(1 << 16, fs::File::open(path).map_err(say)?)).map_err(say)?;
        let (ch, rate, head) = (r.channels(), r.sample_rate(), r.container().clone());
        let mut f = r.into_inner();
        let start = f.stream_position().map_err(say)?;
        let (kind, all, size) = match head {
            Container::Dsf(h) => (Kind::Dsf { block: h.block_size as usize, low_first: h.bits_per_sample == 1 }, h.payload_bytes_per_channel(), h.data_size),
            Container::Dff(h) if h.dst_frames.is_some() => (Kind::Dst { d: Box::new(dsd_dst::Decoder::new(rate, ch).map_err(say)?), starts: vec![] }, h.bytes_per_channel(), h.data_size),
            Container::Dff(h) => (Kind::Dff, h.bytes_per_channel(), h.data_size),
        };
        Ok(File { f, pcm: Pcm::new(rate, ch)?, kind, ch, start, end: len.min(start.saturating_add(size)), all, at: 0 })
    }

    /// The next bytes, a byte for each channel in turn. None at the end, or where the file was cut short.
    fn bytes(&mut self) -> Result<Option<Vec<u8>>, String> {
        let left = self.all.saturating_sub(self.at);
        if left == 0 { return Ok(None) }
        let mut out;
        match &mut self.kind {
            Kind::Dsf { block, low_first } => {
                let mut b = vec![0; *block * self.ch];
                if !fill(&mut self.f, &mut b)? { return Ok(None) }
                let n = left.min(*block as u64) as usize;
                out = vec![0; n * self.ch];
                for (c, from) in b.chunks_exact(*block).enumerate() {
                    for (to, &v) in out[c..].iter_mut().step_by(self.ch).zip(&from[..n]) { *to = if *low_first { v.reverse_bits() } else { v } }
                }
            }
            Kind::Dff => {
                out = vec![0; left.min(4096) as usize * self.ch];
                if !fill(&mut self.f, &mut out)? { return Ok(None) }
            }
            Kind::Dst { d, .. } => loop {
                let Some((name, size)) = chunk(&mut self.f, self.end)? else { return Ok(None) };
                if &name != b"DSTF" { self.f.seek_relative((size + size % 2) as i64).map_err(say)?; continue }
                out = vec![0; d.frame_bytes()];
                if size as usize > out.len() * 2 + 64 { return Err("it's damaged".into()) }
                let mut b = vec![0; size as usize];
                if !fill(&mut self.f, &mut b)? { return Ok(None) }
                if size % 2 == 1 { self.f.seek_relative(1).map_err(say)? }
                // A damaged frame is a 75th of a second of silence.
                if d.decode(&b, &mut out).is_err() { out.fill(0x69) }
                break;
            },
        }
        self.at += (out.len() / self.ch) as u64;
        Ok(Some(out))
    }
}

/// The name and size of the next chunk. None past the end.
fn chunk(f: &mut BufReader<fs::File>, end: u64) -> Result<Option<([u8; 4], u64)>, String> {
    if f.stream_position().map_err(say)? + 12 > end { return Ok(None) }
    let mut h = [0; 12];
    if !fill(f, &mut h)? { return Ok(None) }
    let [a, b, c, d, size @ ..] = h;
    Ok(Some(([a, b, c, d], u64::from_be_bytes(size).min(end))))
}
/// False if the file ends first.
fn fill(f: &mut impl Read, b: &mut [u8]) -> Result<bool, String> { match f.read_exact(b) { Ok(()) => Ok(true), Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => Ok(false), Err(e) => Err(say(e)) } }

impl Decode for File {
    fn info(&self) -> Info { Info { rate: self.pcm.rate(), ch: self.ch, bits: Some(1) } }

    fn next(&mut self) -> Result<Option<Vec<f32>>, String> {
        loop {
            let Some(b) = self.bytes()? else { return Ok(self.pcm.end().filter(|v| !v.is_empty())) };
            let v = self.pcm.push(&b)?;
            if !v.is_empty() { return Ok(Some(v)) }
        }
    }

    fn seek(&mut self, seconds: f64) -> Result<(), String> {
        let step = match &self.kind { Kind::Dsf { block, .. } => *block as u64, Kind::Dff => 1, Kind::Dst { d, .. } => d.bytes_per_channel() as u64 };
        if seconds * self.pcm.rate() as f64 >= (self.all * 8 / self.pcm.d.factor() as u64) as f64 { self.pcm.stop(); self.at = self.all; return Ok(()) }
        let from = self.pcm.aim(seconds, step);
        let to = match &mut self.kind {
            Kind::Dst { starts, .. } => {
                if starts.is_empty() {
                    self.f.seek(SeekFrom::Start(self.start)).map_err(say)?;
                    loop {
                        let at = self.f.stream_position().map_err(say)?;
                        let Some((name, size)) = chunk(&mut self.f, self.end)? else { break };
                        if &name == b"DSTF" { starts.push(at) }
                        self.f.seek_relative((size + size % 2) as i64).map_err(say)?;
                    }
                }
                starts.get((from / step) as usize).copied().unwrap_or(self.end)
            }
            _ => self.start + from * self.ch as u64,
        };
        self.f.seek(SeekFrom::Start(to)).map_err(say)?;
        self.at = from;
        Ok(())
    }
}
