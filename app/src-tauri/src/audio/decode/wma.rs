//! Windows Media Audio, every kind of it, through the decoder that comes with Windows.
use super::{Decode, Info, far, floats};
use std::{path::Path, sync::OnceLock};
use windows::{Win32::{Foundation::PROPERTYKEY, Media::MediaFoundation::*, System::Com::{CoInitializeEx, COINIT_MULTITHREADED, StructuredStorage::PROPVARIANT}, UI::Shell::{PropertiesSystem::IPropertyStore, SHCreateMemStream}}, core::{GUID, HSTRING, Interface}};

const SOUND: u32 = MF_SOURCE_READER_FIRST_AUDIO_STREAM.0 as u32;
/// MFPKEY_WMADEC_HIRESOUTPUT, from wmcodecdsp.h in the Windows SDK.
const HIRES: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x8d3fe592_eecc_4f4e_9aff_5af1679d38d2), pid: 0 };
/// Windows counts time in tenths of a millionth of a second.
const TICK: f64 = 1e7;
const GRID: f64 = 128.0;

/// Gets Windows' own decoders ready, for this thread.
pub fn media() -> Result<(), String> {
    static ON: OnceLock<Result<(), String>> = OnceLock::new();
    // SAFETY: neither takes anything of ours. The first is fine if this thread already did it.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        ON.get_or_init(|| MFStartup(MF_VERSION, MFSTARTUP_LITE).map_err(|_| "this Windows came without its media features".to_string())).clone()
    }
}

fn seconds(samples: i64, rate: u32) -> f64 { samples as f64 / rate as f64 }

pub struct Wma { r: IMFSourceReader, info: Info, float: bool, wide: u32, all: f64, /** Where the file's own clock starts, in samples. */ zero: Option<i64>, aim: Option<(i64, f64)>, past: bool }

fn say(e: windows::core::Error) -> String {
    match e.code() { MF_E_UNSUPPORTED_BYTESTREAM_TYPE | MF_E_TOPO_CODEC_NOT_FOUND | MF_E_INVALIDMEDIATYPE => "Windows doesn't have a decoder for it".into(), _ => e.message().trim().trim_end_matches('.').to_string() }
}

impl Wma {
    pub fn open(path: &Path) -> Result<Wma, String> {
        // SAFETY: plain calls into Windows, with everything they point at alive until they return.
        unsafe {
            media()?;
            let r = if far(path) == path { MFCreateSourceReaderFromURL(&HSTRING::from(path), None).map_err(say)? } else {
                // This part of Windows can't reach very long names at all, so those files are read into memory first.
                let all = std::fs::read(path).map_err(|e| e.to_string())?;
                let s = SHCreateMemStream(Some(&all)).ok_or("there isn't enough memory")?;
                MFCreateSourceReaderFromByteStream(&MFCreateMFByteStreamOnStream(&s).map_err(say)?, None).map_err(say)?
            };
            r.SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS.0 as u32, false).map_err(say)?;
            r.SetStreamSelection(SOUND, true).map_err(|_| "there's no sound in it")?;
            let native = r.GetNativeMediaType(SOUND, 0).map_err(say)?;
            let lossless = native.GetGUID(&MF_MT_SUBTYPE).map_err(say)? == MFAudioFormat_WMAudio_Lossless;
            let bits = native.GetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE).unwrap_or(16);
            let ask = |kind: GUID, bits: Option<u32>| -> windows::core::Result<()> {
                let t = MFCreateMediaType()?;
                t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
                t.SetGUID(&MF_MT_SUBTYPE, &kind)?;
                if let Some(b) = bits { t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, b)? }
                r.SetCurrentMediaType(SOUND, None, &t)
            };
            ask(MFAudioFormat_PCM, None).map_err(say)?;
            // The decoder only exists once it's been asked for something, and only then can it be told not to
            // cut corners: left alone, it quietly turns 24-bit and surround files into 16-bit stereo.
            let mut d = std::ptr::null_mut();
            if r.GetServiceForStream(SOUND, &GUID::zeroed(), &IMFTransform::IID, &mut d).is_ok() {
                let d = IMFTransform::from_raw(d);
                if let Ok(p) = d.cast::<IPropertyStore>() { let _ = p.SetValue(&HIRES, &PROPVARIANT::from(true)); }
            }
            let ch = native.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS).unwrap_or(2);
            // Lossless sound comes out as the numbers that went in. The rest is best as float, which has nothing to round.
            if lossless || ask(MFAudioFormat_Float, None).is_err() {
                let t = MFCreateMediaType().map_err(say)?;
                (|| {
                    t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
                    t.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM)?;
                    t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, bits)?;
                    t.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, ch)?;
                    r.SetCurrentMediaType(SOUND, None, &t)
                })().or_else(|_| ask(MFAudioFormat_PCM, None)).map_err(say)?;
            }
            let now = r.GetCurrentMediaType(SOUND).map_err(say)?;
            let get = |k| now.GetUINT32(k).unwrap_or(0);
            let info = Info { rate: get(&MF_MT_AUDIO_SAMPLES_PER_SECOND), ch: get(&MF_MT_AUDIO_NUM_CHANNELS) as usize, bits: lossless.then_some(bits) };
            let float = now.GetGUID(&MF_MT_SUBTYPE).map_err(say)? == MFAudioFormat_Float;
            let all = r.GetPresentationAttribute(MF_SOURCE_READER_MEDIASOURCE.0 as u32, &MF_PD_DURATION).ok().and_then(|v| u64::try_from(&v).ok()).map_or(f64::MAX, |t| t as f64 / TICK);
            Ok(Wma { r, info, float, wide: get(&MF_MT_AUDIO_BITS_PER_SAMPLE), all, zero: None, aim: None, past: false })
        }
    }
}

impl Decode for Wma {
    fn info(&self) -> Info { self.info }

    fn next(&mut self) -> Result<Option<Vec<f32>>, String> {
        while !self.past {
            let (mut flags, mut at, mut s) = (0, 0, None);
            // SAFETY: as above. The buffer is copied before it's unlocked.
            let b = unsafe {
                self.r.ReadSample(SOUND, 0, None, Some(&mut flags), Some(&mut at), Some(&mut s)).map_err(say)?;
                if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 { self.past = true }
                if flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED.0 as u32 != 0 { return Err("its format changes halfway through".into()) }
                let Some(s) = s else { continue };
                let b = s.ConvertToContiguousBuffer().map_err(say)?;
                let (mut p, mut n) = (std::ptr::null_mut(), 0);
                b.Lock(&mut p, None, Some(&mut n)).map_err(say)?;
                let v = std::slice::from_raw_parts(p, n as usize).to_vec();
                b.Unlock().map_err(say)?;
                v
            };
            let mut v = if self.float { b.as_chunks::<4>().0.iter().map(|&v| f32::from_le_bytes(v)).collect() } else { floats(&b, self.wide) };
            // The file's clock is cut down to whole milliseconds, but its sound comes in blocks of many samples, so the true start is the
            // nearest block edge.
            let at = ((at as f64 / TICK + 0.0005) * self.info.rate as f64 / GRID).round() as i64 * GRID as i64;
            let zero = *self.zero.get_or_insert(at);
            if let Some((aim, early)) = self.aim {
                let cut = aim + zero - at;
                // Windows can land after the moment asked for. Step further back until it doesn't.
                if cut < 0 && early < seconds(aim, self.info.rate) { self.go(aim, early * 2.5)?; continue }
                let cut = cut.max(0) as usize * self.info.ch;
                if cut >= v.len() { continue }
                v.drain(..cut);
                self.aim = None;
            }
            if !v.is_empty() { return Ok(Some(v)) }
        }
        Ok(None)
    }

    fn seek(&mut self, seconds: f64) -> Result<(), String> {
        self.past = seconds >= self.all;
        if self.past { return Ok(()) }
        // The clock's start is only known once something has been read.
        if self.zero.is_none() { self.next()?; self.past = false }
        // A little early, because the first moment after a jump isn't quite right yet.
        self.go((seconds.max(0.0) * self.info.rate as f64).round() as i64, 0.4)
    }
}

impl Wma {
    fn go(&mut self, aim: i64, early: f64) -> Result<(), String> {
        self.past = false;
        let to = ((seconds(aim + self.zero.unwrap_or(0), self.info.rate) - early).max(0.0) * TICK) as i64;
        unsafe { self.r.SetCurrentPosition(&GUID::zeroed(), &PROPVARIANT::from(to)) }.map_err(say)?;
        self.aim = Some((aim, early));
        Ok(())
    }
}
