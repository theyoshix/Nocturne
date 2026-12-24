//! AAC, by the decoder that comes with Windows. Most AAC stations use the kinds called AAC+ (HE-AAC), which send half the sound and a
//! recipe for the rest. The decoder the rest of the player uses only knows the plain kind.
use super::frames::Head;
use crate::audio::decode::media;
use windows::Win32::{Media::MediaFoundation::*, System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance}};

type Win<T> = windows::core::Result<T>;
fn say(e: windows::core::Error) -> String { format!("Windows couldn’t decode it ({:08X})", e.code().0) }

pub struct Aac { d: IMFTransform, of: (u32, usize), out: (u32, usize), room: u32 }

impl Aac {
    pub fn new(h: &Head) -> Result<Aac, String> {
        media()?;
        // SAFETY: plain calls into Windows, with everything they point at alive until they return.
        unsafe {
            let d: IMFTransform = CoCreateInstance(&CMSAACDecMFT, None, CLSCTX_INPROC_SERVER).map_err(|_| "this Windows came without its AAC decoder")?;
            (|| -> Win<()> {
                let t = MFCreateMediaType()?;
                t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
                t.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_AAC)?;
                t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
                t.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, h.rate)?;
                if h.ch > 0 { t.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, h.ch as u32)? }
                // Each frame comes with its own header (ADTS), so there's nothing else to tell it.
                t.SetUINT32(&MF_MT_AAC_PAYLOAD_TYPE, 1)?;
                t.SetUINT32(&MF_MT_AAC_AUDIO_PROFILE_LEVEL_INDICATION, 0xfe)?;
                t.SetBlob(&MF_MT_USER_DATA, &[1, 0, 0xfe, 0, 0, 0, 0, 0, 0, 0, 0, 0])?;
                d.SetInputType(0, &t, 0)
            })().map_err(say)?;
            let mut a = Aac { d, of: (h.rate, h.ch), out: (0, 0), room: 0 };
            a.shape().map_err(say)?;
            a.d.ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0).map_err(say)?;
            Ok(a)
        }
    }
    /// Whether these frames can go through a decoder that was made for others.
    pub fn fits(&self, h: &Head) -> bool { self.of == (h.rate, h.ch) }
    pub fn out(&self) -> (u32, usize) { self.out }

    /// Settles on what comes out: float, at whatever rate and with however many channels it has found.
    unsafe fn shape(&mut self) -> Win<()> {
        unsafe {
            let mut i = 0;
            loop {
                let t = self.d.GetOutputAvailableType(0, i)?;
                i += 1;
                if t.GetGUID(&MF_MT_SUBTYPE)? != MFAudioFormat_Float { continue }
                self.d.SetOutputType(0, &t, 0)?;
                self.out = (t.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND)?, t.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS)? as usize);
                self.room = self.d.GetOutputStreamInfo(0)?.cbSize.max(1 << 16);
                return Ok(());
            }
        }
    }

    /// One frame in, and whatever it makes out. The first few make nothing.
    pub fn decode(&mut self, f: &[u8]) -> Result<Vec<f32>, String> {
        // SAFETY: as above. Buffers are only touched between Lock and Unlock.
        unsafe {
            let s = pack(f).map_err(say)?;
            self.d.ProcessInput(0, &s, 0).map_err(say)?;
            let mut v = vec![];
            loop {
                let to = MFCreateSample().map_err(say)?;
                let b = MFCreateMemoryBuffer(self.room).map_err(say)?;
                to.AddBuffer(&b).map_err(say)?;
                let mut o = [MFT_OUTPUT_DATA_BUFFER { dwStreamID: 0, pSample: std::mem::ManuallyDrop::new(Some(to)), dwStatus: 0, pEvents: std::mem::ManuallyDrop::new(None) }];
                let mut st = 0;
                let r = self.d.ProcessOutput(0, &mut o, &mut st);
                let [o] = o;
                drop((std::mem::ManuallyDrop::into_inner(o.pSample), std::mem::ManuallyDrop::into_inner(o.pEvents)));
                match r {
                    Ok(()) => {
                        let (mut p, mut n) = (std::ptr::null_mut(), 0);
                        b.Lock(&mut p, None, Some(&mut n)).map_err(say)?;
                        v.extend(std::slice::from_raw_parts(p, n as usize).as_chunks::<4>().0.iter().map(|&c| f32::from_le_bytes(c)));
                        b.Unlock().map_err(say)?;
                    }
                    // This is where it finds out that it's really twice the rate, or stereo after all.
                    Err(e) if e.code() == MF_E_TRANSFORM_STREAM_CHANGE => { v.clear(); self.shape().map_err(say)? }
                    Err(e) if e.code() == MF_E_TRANSFORM_NEED_MORE_INPUT => return Ok(v),
                    Err(e) => return Err(say(e)),
                }
            }
        }
    }
}

unsafe fn pack(f: &[u8]) -> Win<IMFSample> {
    unsafe {
        let b = MFCreateMemoryBuffer(f.len() as u32)?;
        let mut p = std::ptr::null_mut();
        b.Lock(&mut p, None, None)?;
        std::ptr::copy_nonoverlapping(f.as_ptr(), p, f.len());
        b.Unlock()?;
        b.SetCurrentLength(f.len() as u32)?;
        let s = MFCreateSample()?;
        s.AddBuffer(&b)?;
        Ok(s)
    }
}

/// Puts a header on a bare frame, from the two bytes MP4 files keep it in, so there's only one way in here.
pub fn dress(asc: &[u8], f: &[u8]) -> Option<(Head, Vec<u8>)> {
    let (a, b) = (*asc.first()?, *asc.get(1)?);
    let (kind, rate, ch) = (a >> 3, (a & 7) << 1 | b >> 7, b >> 3 & 15);
    // AAC+ says so up front here. A header can't, but the decoder works it out from the frames themselves.
    let (kind, rate) = if kind == 5 || kind == 29 { (2, rate) } else { (kind, rate) };
    if !(1..=4).contains(&kind) || rate > 12 || ch == 0 || ch > 7 { return None }
    let n = f.len() + 7;
    let mut v = vec![0xff, 0xf1, (kind - 1) << 6 | rate << 2 | ch >> 2, (ch & 3) << 6 | (n >> 11) as u8, (n >> 3) as u8, (n as u8) << 5 | 0x1f, 0xfc];
    v.extend_from_slice(f);
    Some((super::frames::aac(&v)?, v))
}
