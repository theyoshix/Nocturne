//! Most formats: read by Symphonia, with Opus added.
use super::{Decode, Info};
use crate::audio::format::{Rate, remix};
use std::{fs::File, io::{self, Read, Seek, SeekFrom}, path::Path, sync::OnceLock};
use symphonia::core::{
    codecs::{audio::{AudioDecoder, AudioDecoderOptions, AudioCodecParameters, well_known::{CODEC_ID_MP3, CODEC_ID_OPUS}}, registry::CodecRegistry},
    errors::{Error, SeekErrorKind},
    formats::{FormatOptions, FormatReader, SeekMode, SeekTo, TrackType, probe::Hint},
    io::{MediaSource, MediaSourceStream},
    meta::MetadataOptions,
    units::{Time, TimeBase},
};

pub fn codecs() -> &'static CodecRegistry {
    static C: OnceLock<CodecRegistry> = OnceLock::new();
    C.get_or_init(|| {
        let mut c = CodecRegistry::new();
        symphonia::default::register_enabled_codecs(&mut c);
        c.register_audio_decoder::<symphonia_opus::OpusDecoder>();
        c
    })
}

/// A file without the tag at its front. Symphonia looks for the sound a byte at a time and gives up after a megabyte, which is less than
/// some covers, podcasts' above all.
struct Bare { file: File, skip: u64 }
impl Bare {
    fn new(mut file: File) -> io::Result<Bare> {
        let (long, mut skip, mut b) = (file.metadata()?.len(), 0, [0; 10]);
        // There can be more than one. Its size is seven bits to a byte, and doesn't count these ten, or ten more at the end if there are any.
        while file.seek(SeekFrom::Start(skip)).and_then(|_| file.read_exact(&mut b)).is_ok() && b.starts_with(b"ID3") && b[6..].iter().all(|x| x & 0x80 == 0) {
            let to = skip + 10 + b[6..].iter().fold(0, |n, x| n << 7 | *x as u64) + if b[5] & 0x10 > 0 { 10 } else { 0 };
            if to >= long { break }
            skip = to;
        }
        file.seek(SeekFrom::Start(skip))?;
        Ok(Bare { file, skip })
    }
}
impl Read for Bare { fn read(&mut self, b: &mut [u8]) -> io::Result<usize> { self.file.read(b) } }
impl Seek for Bare {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        let at = self.file.seek(if let SeekFrom::Start(n) = to { SeekFrom::Start(n + self.skip) } else { to })?;
        at.checked_sub(self.skip).ok_or_else(|| io::ErrorKind::InvalidInput.into())
    }
}
impl MediaSource for Bare {
    fn is_seekable(&self) -> bool { true }
    fn byte_len(&self) -> Option<u64> { self.file.metadata().ok().map(|m| m.len() - self.skip) }
}

pub struct Common {
    format: Box<dyn FormatReader>,
    decoder: Box<dyn AudioDecoder>,
    track: u32,
    base: Option<TimeBase>,
    rate: u32,
    ch: usize,
    /// The rate and channels of the part being read, which only an MP3 can change halfway.
    spec: (u32, usize),
    bits: Option<u32>,
    /// Opus only: its silent lead-in and tail, which nothing below this takes off, and how long it needs to hear before it's right again
    /// after a jump. `lead` is where the song really starts, by the file's own clock.
    opus: bool,
    lead: i64,
    /// The first block, read while opening: some files only say what they hold once they're decoded.
    ready: Option<Vec<f32>>,
    /// Where a jump should land, until the first sound after it says how far off it is.
    aim: Option<i64>,
    skip: usize,
    /// Jumped past the end, which happens when a file says it's longer than it is. There's nothing left to play.
    past: bool,
    /// MP3 only: how long it says it is, and what it takes to decode it. Podcasts are often several MP3s stuck together, with advertising
    /// put in when they're downloaded, so there can be more than the first one admits to, and it needn't have the same rate or channels.
    mp3: Option<(i64, AudioCodecParameters)>,
    fit: Option<Rate>,
}
/// This far past the end it gives is more than padding.
const MORE: i64 = 1152 * 3;

impl Common {
    pub fn open(path: &Path) -> Result<Common, String> {
        let file = File::open(path).and_then(Bare::new).map_err(|e| e.to_string())?;
        let mut hint = Hint::new();
        if let Some(x) = path.extension().and_then(|x| x.to_str()) {
            hint.with_extension(x);
        }
        let format = symphonia::default::get_probe()
            .probe(&hint, MediaSourceStream::new(Box::new(file), Default::default()), FormatOptions::default(), MetadataOptions::default())
            .map_err(|e| e.to_string())?;
        let t = format.default_track(TrackType::Audio).ok_or("there's no sound in it")?;
        let params = t.codec_params.as_ref().and_then(|p| p.audio()).ok_or("its format isn't supported")?;
        let decoder = codecs().make_audio_decoder(params, &AudioDecoderOptions::default()).map_err(|e| e.to_string())?;
        let opus = params.codec == CODEC_ID_OPUS;
        let delay = if opus { t.delay.unwrap_or(0) as i64 } else { 0 };
        let mp3 = (params.codec == CODEC_ID_MP3).then(|| (t.num_frames.map_or(i64::MAX - MORE, |n| n as i64), params.clone()));
        let mut s = Common { mp3, fit: None, opus, lead: delay, track: t.id, base: t.time_base, bits: params.bits_per_sample.or_else(|| (params.codec == symphonia::core::codecs::audio::well_known::CODEC_ID_ALAC).then(|| params.extra_data.as_ref()?.get(5).map(|&b| b as u32)).flatten().filter(|b| (16..=32).contains(b))), format, decoder, rate: 0, ch: 0, spec: (0, 0), ready: None, aim: None, skip: 0, past: false };
        if opus { s.aim = Some(i64::MIN) }
        s.ready = s.decode()?;
        if s.ready.is_none() {
            return Err("there's no sound in it".into());
        }
        Ok(s)
    }

    fn decode(&mut self) -> Result<Option<Vec<f32>>, String> {
        if self.past {
            return Ok(None);
        }
        let mut bad = 0;
        loop {
            let mut packet = match self.format.next_packet() {
                Ok(Some(p)) => p,
                Ok(None) | Err(Error::ResetRequired) => return Ok(None),
                // A file that was cut short plays up to the cut.
                Err(Error::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(None),
                Err(e) => return Err(e.to_string()),
            };
            if packet.track_id != self.track {
                continue;
            }
            // What's past the end it gives would otherwise be cut off as padding.
            if let Some((end, _)) = &self.mp3 && packet.pts.get() > end + MORE { packet.trim_end = Default::default() }
            if let Some((_, p)) = &self.mp3 && self.rate > 0 && let Some(h) = crate::audio::live::frames::mpeg(&packet.data) && (h.rate, h.ch) != self.spec {
                self.decoder = codecs().make_audio_decoder(p, &AudioDecoderOptions::default()).map_err(|e| e.to_string())?;
                self.spec = (h.rate, h.ch);
                self.fit = if h.rate == self.rate { None } else { Some(Rate::new(h.rate, self.rate, self.ch)?) };
            }
            match self.decoder.decode(&packet) {
                Ok(b) if b.is_empty() => {}
                Ok(b) => {
                    let (rate, ch) = (b.spec().rate(), b.spec().channels().count());
                    if self.rate == 0 {
                        (self.rate, self.ch) = (rate, ch);
                        self.spec = (rate, ch);
                    } else if (rate, ch) != self.spec {
                        return Err("its format changes halfway through".into());
                    }
                    let mut v = Vec::new();
                    // Some formats land early, and some need a packet or two before any sound comes out. Go by what actually did.
                    if let Some(mut aim) = self.aim.take() {
                        // The very first block: this is where the file's clock starts.
                        if aim == i64::MIN {
                            if packet.trim_start.get() > 0 { self.lead = 0 }
                            self.lead += packet.pts.get();
                            aim = self.lead;
                        }
                        let tick = self.base.map_or(1.0 / rate as f64, |b| b.numer.get() as f64 / b.denom.get() as f64);
                        self.skip = ((aim - packet.pts.get()).max(0) as f64 * tick * rate as f64).round() as usize * self.ch;
                    }
                    b.copy_to_vec_interleaved(&mut v);
                    if self.opus { v.truncate(v.len().saturating_sub(packet.trim_end.get() as usize * ch)) }
                    if ch != self.ch { v = remix(v, ch, self.ch) }
                    if let Some(f) = &mut self.fit { v = f.push(&v)? }
                    return Ok(Some(v));
                }
                // Damaged pieces are skipped, but not a whole file of them.
                Err(Error::DecodeError(e)) => {
                    bad += 1;
                    if bad > 200 {
                        return Err(format!("it's damaged ({e})"));
                    }
                }
                Err(e) => return Err(e.to_string()),
            }
        }
    }

    /// Jumps past the end the file gives, in case there's more. That takes going through it from the last place it'll jump to.
    fn beyond(&mut self, want: i64) -> Result<(), String> {
        self.past = true;
        let Some(end) = self.mp3.as_ref().map(|m| m.0).filter(|&n| n < want) else { return Ok(()) };
        let last = SeekTo::Timestamp { ts: symphonia::core::units::Timestamp::from(end), track_id: self.track };
        if self.format.seek(SeekMode::Accurate, last).is_err() { return Ok(()) }
        // A few pieces early, because each needs the one before it to come out right.
        while let Ok(Some(p)) = self.format.next_packet() { if p.pts.get() + 1152 * 4 >= want { self.past = false; break } }
        Ok(())
    }
}

impl Decode for Common {
    fn info(&self) -> Info { Info { rate: self.rate, ch: self.ch, bits: self.bits } }

    fn next(&mut self) -> Result<Option<Vec<f32>>, String> {
        loop {
            let Some(mut b) = self.ready.take().map_or_else(|| self.decode(), |b| Ok(Some(b)))? else { return Ok(None) };
            let cut = self.skip.min(b.len());
            self.skip -= cut;
            b.drain(..cut);
            if !b.is_empty() {
                return Ok(Some(b));
            }
        }
    }

    fn seek(&mut self, seconds: f64) -> Result<(), String> {
        let per = self.base.map_or(self.rate as f64, |b| b.denom.get() as f64 / b.numer.get() as f64);
        let want = (seconds.max(0.0) * per).round() as i64 + self.lead;
        let early = if self.opus { (want - (0.2 * per) as i64).max(0) } else { want };
        let time = Time::try_from_secs_f64(early as f64 / per).ok_or("bad position")?;
        self.ready = None;
        self.skip = 0;
        self.past = false;
        let to = match self.format.seek(SeekMode::Accurate, SeekTo::Time { time, track_id: Some(self.track) }) {
            Ok(to) => to,
            Err(Error::SeekError(SeekErrorKind::OutOfRange)) => {
                self.decoder.reset();
                self.aim = Some(want);
                return self.beyond(want);
            }
            Err(e) => return Err(e.to_string()),
        };
        self.decoder.reset();
        // Turning ticks into seconds and back can be one out.
        let off = to.required_ts.get() - early;
        self.aim = Some(want + if off.abs() > 1 { off } else { 0 });
        Ok(())
    }
}
