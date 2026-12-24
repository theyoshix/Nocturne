//! Monkey's Audio. Its frames are several seconds long, and each one can be decoded on its own.
use super::{Decode, Info, floats};
use ape_decoder::{ApeDecoder, ApeError};
use std::{fs::File, io::BufReader, path::Path};

pub struct Ape { d: ApeDecoder<BufReader<File>>, frame: u32, skip: usize }

fn say(e: ApeError) -> String { match e { ApeError::UnsupportedVersion(_) => "it was made by a very old version of Monkey's Audio".into(), e => e.to_string() } }

impl Ape {
    pub fn open(path: &Path) -> Result<Ape, String> {
        let d = ApeDecoder::new(BufReader::new(File::open(path).map_err(|e| e.to_string())?)).map_err(say)?;
        if d.info().is_floating_point { return Err("it holds floating-point sound, which APE files hardly ever do".into()) }
        Ok(Ape { d, frame: 0, skip: 0 })
    }
}

impl Decode for Ape {
    fn info(&self) -> Info { let i = self.d.info(); Info { rate: i.sample_rate, ch: i.channels as usize, bits: Some(i.bits_per_sample as u32) } }

    fn next(&mut self) -> Result<Option<Vec<f32>>, String> {
        if self.frame >= self.d.total_frames() { return Ok(None) }
        let b = self.d.decode_frame(self.frame).map_err(say)?;
        self.frame += 1;
        let i = self.d.info();
        let from = (std::mem::take(&mut self.skip) * i.block_align as usize).min(b.len());
        Ok(Some(floats(&b[from..], i.bits_per_sample as u32)))
    }

    fn seek(&mut self, seconds: f64) -> Result<(), String> {
        let (rate, all, end) = { let i = self.d.info(); (i.sample_rate, i.total_samples, i.total_frames) };
        let to = (seconds.max(0.0) * rate as f64).round() as u64;
        if to >= all { self.frame = end; return Ok(()) }
        let at = self.d.seek(to).map_err(say)?;
        (self.frame, self.skip) = (at.frame_index, at.skip_samples as usize);
        Ok(())
    }
}
