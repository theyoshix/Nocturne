//! WavPack, through its own C library: lossless, lossy, lossy with a .wvc file beside it that makes it whole again, float, and DSD.
use super::{Decode, Info, dsd::Pcm, far};
use std::{ffi::{CStr, CString, c_char, c_int, c_void}, path::Path};

unsafe extern "C" {
    fn WavpackOpenFileInput(name: *const c_char, error: *mut c_char, flags: c_int, norm: c_int) -> *mut c_void;
    fn WavpackCloseFile(w: *mut c_void) -> *mut c_void;
    fn WavpackGetMode(w: *mut c_void) -> c_int;
    fn WavpackGetQualifyMode(w: *mut c_void) -> c_int;
    fn WavpackGetNumSamples64(w: *mut c_void) -> i64;
    fn WavpackGetSampleRate(w: *mut c_void) -> u32;
    fn WavpackGetNativeSampleRate(w: *mut c_void) -> u32;
    fn WavpackGetNumChannels(w: *mut c_void) -> c_int;
    fn WavpackGetBitsPerSample(w: *mut c_void) -> c_int;
    fn WavpackGetBytesPerSample(w: *mut c_void) -> c_int;
    fn WavpackUnpackSamples(w: *mut c_void, to: *mut i32, n: u32) -> u32;
    fn WavpackSeekSample64(w: *mut c_void, at: i64) -> c_int;
}
const WVC: c_int = 0x1;
const NORMALIZE: c_int = 0x10;
const UTF8: c_int = 0x80;
const DSD_NATIVE: c_int = 0x100;
const ALT_TYPES: c_int = 0x400;
const MODE_FLOAT: c_int = 0x8;
const IS_DSD: c_int = 0x30;
const STEP: usize = 4096;

pub struct WavPack { w: *mut c_void, ch: usize, rate: u32, float: bool, bits: u32, scale: f64, all: i64, at: i64, dsd: Option<Pcm>, buf: Vec<i32> }

impl WavPack {
    pub fn open(path: &Path) -> Result<WavPack, String> {
        let name = CString::new(far(path).to_str().ok_or("its name can't be read")?).map_err(|e| e.to_string())?;
        let mut why = [0 as c_char; 81];
        // SAFETY: the name ends in a nought, and the library writes at most 80 characters of explanation.
        let w = unsafe { WavpackOpenFileInput(name.as_ptr(), why.as_mut_ptr(), WVC | NORMALIZE | UTF8 | DSD_NATIVE | ALT_TYPES, 0) };
        if w.is_null() { return Err(unsafe { CStr::from_ptr(why.as_ptr()) }.to_string_lossy().into_owned()) }
        // SAFETY: `w` is open until it's dropped, for this and every call below.
        let (mode, kind, ch, rate, all) = unsafe { (WavpackGetMode(w), WavpackGetQualifyMode(w), WavpackGetNumChannels(w) as usize, WavpackGetSampleRate(w), WavpackGetNumSamples64(w)) };
        let (bits, bytes) = unsafe { (WavpackGetBitsPerSample(w) as u32, WavpackGetBytesPerSample(w) as u32) };
        let mut s = WavPack { w, ch, rate, float: mode & MODE_FLOAT != 0, bits, scale: 1.0 / (1u64 << (bytes.max(1) * 8 - 1)) as f64, all, at: 0, dsd: None, buf: vec![0; STEP * ch] };
        if kind & IS_DSD != 0 { s.dsd = Some(Pcm::new(unsafe { WavpackGetNativeSampleRate(w) }, ch)?) }
        Ok(s)
    }
}
impl Drop for WavPack { fn drop(&mut self) { unsafe { WavpackCloseFile(self.w) }; } }

impl Decode for WavPack {
    fn info(&self) -> Info { match &self.dsd { Some(d) => Info { rate: d.rate(), ch: self.ch, bits: Some(1) }, None => Info { rate: self.rate, ch: self.ch, bits: Some(self.bits) } } }

    fn next(&mut self) -> Result<Option<Vec<f32>>, String> {
        loop {
            // SAFETY: there's room for STEP samples of every channel.
            let n = unsafe { WavpackUnpackSamples(self.w, self.buf.as_mut_ptr(), STEP as u32) } as usize;
            self.at += n as i64;
            let b = &self.buf[..n * self.ch];
            if let Some(d) = &mut self.dsd {
                // One sample is eight of DSD's: a byte for each channel.
                let bytes: Vec<u8> = b.iter().map(|&v| v as u8).collect();
                let out = if n == 0 { d.end() } else { Some(d.push(&bytes)?) };
                match out { Some(o) if o.is_empty() && n > 0 => continue, o => return Ok(o.filter(|o| !o.is_empty())) }
            }
            if n == 0 { return Ok(None) }
            return Ok(Some(if self.float { b.iter().map(|&v| f32::from_bits(v as u32)).collect() } else { b.iter().map(|&v| (v as f64 * self.scale) as f32).collect() }));
        }
    }

    fn seek(&mut self, seconds: f64) -> Result<(), String> {
        let to = match &mut self.dsd { Some(d) => d.aim(seconds, 1) as i64, None => (seconds.max(0.0) * self.rate as f64).round() as i64 };
        // The library can't stand at the very end, so read what little is left before it instead.
        if self.all >= 0 && to >= self.all {
            if let Some(d) = &mut self.dsd { d.stop() }
            if self.all > 0 && unsafe { WavpackSeekSample64(self.w, self.all - 1) } != 0 { unsafe { WavpackUnpackSamples(self.w, self.buf.as_mut_ptr(), 1) }; }
            return Ok(());
        }
        if unsafe { WavpackSeekSample64(self.w, to) } == 0 { return Err("it's damaged".into()) }
        self.at = to;
        Ok(())
    }
}
