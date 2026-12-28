//! Making copies of songs in another format, with the encoders that come with Windows. The songs themselves are only read. Each copy is
//! written under a name nothing takes for a song, and gets its own once it's whole. A lossless one is read back first, and has to be the same.
use crate::{audio::{decode::{Source, careful, media}, format::{Kind, Rate, pack, remix}}, library::{Library, say}, podcasts::safe, tags::PART};
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io::{Seek, SeekFrom, Write}, path::{Path, PathBuf}, sync::{Arc, Mutex, MutexGuard, atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed}, mpsc::{self, RecvTimeoutError}}, time::{Duration, Instant}};
use windows::{Win32::Media::MediaFoundation::*, core::{HSTRING, Interface}};

type Res<T> = Result<T, String>;
/// What it says when it was called off.
const STOPPED: &str = "stopped";
const STUCK: &str = "Windows stopped answering";
/// Windows counts time in tenths of a millionth of a second.
const TICK: u64 = 10_000_000;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
/// Windows can write ALAC too, but fills each song up with silence to the end of its last block. FLAC is just as good, and exact.
pub enum To { Flac, Wav, Mp3, Aac }
impl To {
    fn ending(self) -> &'static str { match self { To::Flac => "flac", To::Aac => "m4a", To::Wav => "wav", To::Mp3 => "mp3" } }
    fn lossless(self) -> bool { matches!(self, To::Flac | To::Wav) }
}
#[derive(Deserialize, Clone)]
pub struct Order { pub ids: Vec<i64>, pub to: To, /** For MP3 and AAC. */ pub kbps: u32, pub folder: PathBuf }
/// `had` were there already. `lost` is what couldn't be made, and why.
#[derive(Serialize, Default, Debug)]
pub struct Made { pub made: usize, pub had: usize, pub lost: Vec<(String, String)>, pub stopped: bool }

fn oops(e: windows::core::Error) -> String {
    match e.code().0 as u32 { 0x8007_0070 => "the disk is full".into(), 0x8007_0005 => "Windows won’t let anything be written there".into(), _ => e.message().trim().trim_end_matches('.').to_string() }
}
fn file(e: std::io::Error) -> String { match e.raw_os_error() { Some(112) => "the disk is full".into(), Some(5) => "Windows won’t let anything be written there".into(), _ => e.to_string() } }

/// Something sound can be written to.
enum Out {
    Wav { f: std::io::BufWriter<fs::File>, bytes: u64, rate: u32, ch: usize, bits: usize },
    Win { w: IMFSinkWriter, stream: u32, frames: u64, rate: u32, block: usize, ended: bool, /** Held for as long as it's the one FLAC being made. */ _turn: Option<MutexGuard<'static, ()>> },
}
/// Two of Windows' FLAC encoders at once trip over each other now and then.
static FLAC: Mutex<()> = Mutex::new(());
/// Windows' FLAC encoder has a thread of its own, which crashes everything if it's let go of before it's done. So it always gets to finish, also
/// when what it made isn't wanted.
impl Drop for Out {
    fn drop(&mut self) { if let Out::Win { w, ended: false, .. } = self { let _ = unsafe { w.Finalize() }; } }
}
/// The format Windows can write that's nearest to this one.
fn kinds(to: To) -> Res<Vec<IMFMediaType>> {
    let k = match to { To::Flac => MFAudioFormat_FLAC, To::Mp3 => MFAudioFormat_MP3, _ => MFAudioFormat_AAC };
    // SAFETY: plain calls into Windows, with everything they point at alive until they return.
    unsafe {
        let l = MFTranscodeGetAudioOutputAvailableTypes(&k, (MFT_ENUM_FLAG_ALL.0 & !MFT_ENUM_FLAG_FIELDOFUSE.0) as u32, None).map_err(|_| "this Windows doesn’t have an encoder for it")?;
        Ok((0..l.GetElementCount().map_err(oops)?).filter_map(|i| l.GetElement(i).ok()?.cast().ok()).collect())
    }
}
fn num(t: &IMFMediaType, k: &windows::core::GUID) -> u32 { unsafe { t.GetUINT32(k) }.unwrap_or(0) }
/// What a song's turned into on the way: its rate, its channels and how it's packed.
#[derive(Debug, PartialEq, Clone, Copy)]
struct Shape { rate: u32, ch: usize, kind: Kind }
fn shape(to: To, rate: u32, ch: usize, bits: Option<u32>) -> Shape {
    // Sound that was squeezed before has nothing to put in more than 16 bits. DSD says it has one, and has more than enough.
    let kind = if to.lossless() && bits.is_some_and(|b| b > 16 || b == 1) { Kind::I24 } else { Kind::I16 };
    let family = |top: &[u32; 2]| if rate.is_multiple_of(11025) { top[0] } else { top[1] };
    let rate = match to {
        To::Wav => if rate > 384_000 { family(&[352_800, 384_000]) } else { rate },
        To::Flac => if [44100, 48000, 88200, 96000, 176_400, 192_000].contains(&rate) { rate } else if rate > 96_000 { family(&[176_400, 192_000]) } else { family(&[44100, 48000]) },
        _ => family(&[44100, 48000]),
    };
    Shape { rate, ch: if to.lossless() { ch.min(8) } else { ch.min(2) }, kind }
}

impl Out {
    fn open(p: &Path, to: To, s: Shape, kbps: u32) -> Res<Out> {
        let bits = s.kind.bits().0;
        if to == To::Wav {
            let mut f = std::io::BufWriter::with_capacity(1 << 18, fs::File::create(p).map_err(file)?);
            f.write_all(&head(s.rate, s.ch, bits, 0)).map_err(file)?;
            return Ok(Out::Wav { f, bytes: 0, rate: s.rate, ch: s.ch, bits });
        }
        media()?;
        let _turn = (to == To::Flac).then(|| FLAC.lock().unwrap_or_else(|e| e.into_inner()));
        let fits = kinds(to)?.into_iter().filter(|t| num(t, &MF_MT_AUDIO_SAMPLES_PER_SECOND) == s.rate && num(t, &MF_MT_AUDIO_NUM_CHANNELS) as usize == s.ch && if to.lossless() { num(t, &MF_MT_AUDIO_BITS_PER_SAMPLE) as usize == bits } else { num(t, &MF_MT_AAC_PAYLOAD_TYPE) == 0 });
        // As much as was asked for, or the most there is below that. One channel needs less than two.
        let mut l: Vec<(u32, IMFMediaType)> = fits.map(|t| (num(&t, &MF_MT_AUDIO_AVG_BYTES_PER_SECOND) * 8 / 1000, t)).collect();
        l.sort_by_key(|x| x.0);
        let t = l.iter().rfind(|x| to.lossless() || x.0 <= kbps).or(l.first()).ok_or("Windows can’t write it at this sample rate")?.1.clone();
        // SAFETY: as above.
        unsafe {
            let mut a = None;
            MFCreateAttributes(&mut a, 1).map_err(oops)?;
            let a = a.ok_or("there isn’t enough memory")?;
            a.SetUINT32(&MF_SINK_WRITER_DISABLE_THROTTLING, 1).map_err(oops)?;
            let w = MFCreateSinkWriterFromURL(&HSTRING::from(p), None, &a).map_err(oops)?;
            let stream = w.AddStream(&t).map_err(oops)?;
            let i = MFCreateMediaType().map_err(oops)?;
            let block = s.ch * bits / 8;
            i.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).map_err(oops)?;
            i.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM).map_err(oops)?;
            for (k, v) in [(&MF_MT_AUDIO_SAMPLES_PER_SECOND, s.rate), (&MF_MT_AUDIO_NUM_CHANNELS, s.ch as u32), (&MF_MT_AUDIO_BITS_PER_SAMPLE, bits as u32), (&MF_MT_AUDIO_BLOCK_ALIGNMENT, block as u32), (&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, s.rate * block as u32), (&MF_MT_ALL_SAMPLES_INDEPENDENT, 1)] { i.SetUINT32(k, v).map_err(oops)?; }
            w.SetInputMediaType(stream, &i, None).map_err(oops)?;
            w.BeginWriting().map_err(oops)?;
            Ok(Out::Win { w, stream, frames: 0, rate: s.rate, block, ended: false, _turn })
        }
    }
    fn put(&mut self, b: &[u8]) -> Res<()> {
        if b.is_empty() { return Ok(()) }
        match self {
            Out::Wav { f, bytes, .. } => { *bytes += b.len() as u64; if *bytes > u32::MAX as u64 - 100 { return Err("it’s too long for a WAV file".into()) } f.write_all(b).map_err(file) }
            // SAFETY: the buffer's as long as what's copied into it, and it's unlocked before it's handed over.
            Out::Win { w, stream, frames, rate, block, .. } => unsafe {
                let m = MFCreateMemoryBuffer(b.len() as u32).map_err(oops)?;
                let mut p = std::ptr::null_mut();
                m.Lock(&mut p, None, None).map_err(oops)?;
                std::ptr::copy_nonoverlapping(b.as_ptr(), p, b.len());
                m.Unlock().map_err(oops)?;
                m.SetCurrentLength(b.len() as u32).map_err(oops)?;
                let s = MFCreateSample().map_err(oops)?;
                s.AddBuffer(&m).map_err(oops)?;
                let at = |n: u64| (n * TICK / *rate as u64) as i64;
                let next = *frames + (b.len() / *block) as u64;
                s.SetSampleTime(at(*frames)).map_err(oops)?;
                s.SetSampleDuration(at(next) - at(*frames)).map_err(oops)?;
                *frames = next;
                w.WriteSample(*stream, &s).map_err(oops)
            },
        }
    }
    fn finish(&mut self) -> Res<()> {
        match self {
            Out::Wav { f, bytes, rate, ch, bits } => { if *bytes % 2 == 1 { f.write_all(&[0]).map_err(file)? } f.seek(SeekFrom::Start(0)).map_err(file)?; f.write_all(&head(*rate, *ch, *bits, *bytes as u32)).map_err(file)?; f.flush().map_err(file) }
            Out::Win { w, ended, .. } => { *ended = true; unsafe { w.Finalize() }.map_err(oops) }
        }
    }
}
/// The start of a WAV file. More than two channels have to say which speakers they're for.
fn head(rate: u32, ch: usize, bits: usize, bytes: u32) -> Vec<u8> {
    let (many, block) = (ch > 2, (ch * bits / 8) as u16);
    let mut h = b"RIFF".to_vec();
    h.extend((bytes + bytes % 2 + if many { 60 } else { 36 }).to_le_bytes());
    h.extend(b"WAVEfmt ");
    h.extend(if many { 40u32 } else { 16 }.to_le_bytes());
    h.extend(if many { 0xfffeu16 } else { 1 }.to_le_bytes());
    h.extend((ch as u16).to_le_bytes()); h.extend(rate.to_le_bytes()); h.extend((rate * block as u32).to_le_bytes()); h.extend(block.to_le_bytes()); h.extend((bits as u16).to_le_bytes());
    if many {
        let speakers = [0u32, 0x4, 0x3, 0x7, 0x33, 0x37, 0x3f, 0x13f, 0x63f][ch.min(8)];
        h.extend(22u16.to_le_bytes()); h.extend((bits as u16).to_le_bytes()); h.extend(speakers.to_le_bytes());
        h.extend([1, 0, 0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71]);
    }
    h.extend(b"data"); h.extend(bytes.to_le_bytes()); h
}

/// Turns one song into another file. `tell` hears how many seconds more are done, and says whether to go on. Hands back how many frames of
/// music are in it, and how many there are with the padding.
fn turn(from: &Path, out: &Path, to: To, kbps: u32, tell: &dyn Fn(f64) -> bool, step: &dyn Fn(&'static str)) -> Res<(u64, u64)> {
    step("opening the song");
    let mut src = Source::open(from)?;
    let s = shape(to, src.rate, src.ch, src.bits);
    let mut rate = if src.rate == s.rate { None } else { Some(Rate::new(src.rate, s.rate, s.ch)?) };
    step("starting the encoder");
    let mut o = Out::open(out, to, s, kbps)?;
    step("encoding");
    let (mut b, mut seed, mut sum, mut frames) = (vec![], 7, Sha256::new(), 0u64);
    let mut put = |v: &[f32]| -> Res<()> { pack(s.kind, v, &mut b, &mut seed); if to.lossless() { sum.update(&b) } frames += (v.len() / s.ch) as u64; o.put(&b) };
    while let Some(v) = src.next()? {
        if !tell((v.len() / src.ch) as f64 / src.rate as f64) { return Err(STOPPED.into()) }
        let v = remix(v, src.ch, s.ch);
        match &mut rate { Some(r) => put(&r.push(&v)?)?, None => put(&v)? }
    }
    if let Some(r) = rate { put(&r.finish()?)? }
    // Windows' MP3 encoder keeps the last few blocks to itself. With silence after them, it's only silence that's lost.
    if to == To::Mp3 { o.put(&vec![0; 1152 * 6 * s.ch * 2])? }
    step("finishing the file");
    o.finish()?;
    drop(o);
    if to == To::Mp3 { label(out, frames)? }
    // Read back the way anything would play it.
    step("reading it back");
    let mut src = Source::open(out)?;
    let (mut n, mut had) = (0u64, Sha256::new());
    while let Some(v) = src.next()? {
        n += (v.len() / src.ch) as u64;
        if to.lossless() { pack(s.kind, &v, &mut b, &mut seed); had.update(&b) }
        if n.is_multiple_of(64) && !tell(0.0) { return Err(STOPPED.into()) }
    }
    if to.lossless() && had.finalize() != sum.finalize() || n.abs_diff(frames) > if to == To::Aac { 4096 } else { 0 } { return Err("it didn’t come out right".into()) }
    Ok((frames, n))
}

/// Puts a frame in front of an MP3 that says how much of it is silence from the encoder, the way LAME does, so songs can follow each other
/// without a gap. Players only believe it with LAME's name on it.
fn label(p: &Path, frames: u64) -> Res<()> {
    const LATE: u64 = 672;
    let mut b = fs::read(p).map_err(file)?;
    // Windows starts with a tag of its own, which only says how long it is.
    if b.starts_with(b"ID3") && b.len() > 10 { let n = 10 + b[6..10].iter().fold(0, |n, &x| n << 7 | x as usize); b.drain(..n.min(b.len())); }
    let (mut at, mut n) = (0, 0u64);
    let need = (frames + LATE + 529).div_ceil(1152) + 1;
    while n < need && let Some(h) = b.get(at..).and_then(crate::audio::live::frames::mpeg) { at += h.len; n += 1 }
    let odd = || String::from("it didn’t come out right");
    if n == 0 || at > b.len() || n * 1152 < frames + LATE + 529 { return Err(odd()) }
    b.truncate(at);
    // 128 kbps, so there's room whatever the rest is.
    let mono = b[3] >> 6 == 3;
    let rate = match b[2] >> 2 & 3 { 0 => 44100, 1 => 48000, _ => return Err(odd()) };
    let mut f = vec![0xff, 0xfb, 0x90 | b[2] & 0x0c, b[3]];
    f.resize(4 + if mono { 17 } else { 32 }, 0);
    f.extend(b"Info"); f.extend(15u32.to_be_bytes()); f.extend((n as u32).to_be_bytes());
    let size = 144 * 128_000 / rate;
    f.extend(((b.len() + size) as u32).to_be_bytes());
    f.extend((0..100).map(|i| (i * 256 / 100) as u8));
    f.extend(100u32.to_be_bytes());
    f.extend(b"LAME     "); f.extend([1, 0]); f.extend([0; 8]); f.extend([0, (b.len() as u64 * 8 * rate as u64 / (n * 1152) / 1000).min(255) as u8]);
    let pad = (n * 1152 - LATE - frames).min(4095);
    f.extend(&((LATE << 12 | pad) as u32).to_be_bytes()[1..]);
    f.extend([0; 4]); f.extend(((b.len() + size) as u32).to_be_bytes()); f.extend([0; 2]);
    let sum = f.iter().fold(0u16, |c, &x| (0..8).fold(c ^ x as u16, |c, _| if c & 1 == 1 { c >> 1 ^ 0xa001 } else { c >> 1 }));
    f.extend(sum.to_be_bytes());
    f.resize(size, 0);
    f.extend(b);
    fs::write(p, f).map_err(file)
}

/// How long nothing may happen before a song's given up on, and how long after Stop.
const QUIET: Duration = Duration::from_secs(60);
const LEAVE: Duration = Duration::from_secs(3);
/// `turn`, on a thread of its own. An encoder that never answers can't be ended, only left behind, and then the other songs still go on.
/// What counts as something happening is more music done, another step, or a file that's grown.
fn watched(from: &Path, out: &Path, to: To, kbps: u32, tell: &dyn Fn(f64) -> bool) -> Res<(u64, u64)> {
    enum Say { More(f64), Step(&'static str), End(Res<(u64, u64)>) }
    let (tx, rx) = mpsc::channel();
    let (go, on) = (Arc::new(AtomicBool::new(true)), (from.to_path_buf(), out.to_path_buf()));
    let going = go.clone();
    std::thread::spawn(move || {
        let r = careful(|| turn(&on.0, &on.1, to, kbps, &|s| { let _ = tx.send(Say::More(s)); going.load(Relaxed) }, &|s| { let _ = tx.send(Say::Step(s)); }));
        // If nobody waited for this one, nobody else tidies up after it.
        let bad = r.is_err();
        if tx.send(Say::End(r)).is_err() || bad { let _ = fs::remove_file(&on.1); }
    });
    let (mut step, mut last, mut size, mut off) = ("", Instant::now(), 0, None);
    loop {
        match rx.recv_timeout(Duration::from_millis(500)) {
            // It may have been quicker than Stop was.
            Ok(Say::End(r)) => return if off.is_some() { Err(STOPPED.into()) } else { r },
            Ok(Say::Step(s)) => { step = s; last = Instant::now() }
            Ok(Say::More(s)) => { last = Instant::now(); if !tell(s) { go.store(false, Relaxed); off.get_or_insert(last); } }
            Err(RecvTimeoutError::Disconnected) => return Err("it didn’t come out right".into()),
            Err(RecvTimeoutError::Timeout) => {
                let n = fs::metadata(out).map_or(0, |m| m.len());
                if n != size { size = n; last = Instant::now() }
                if !tell(0.0) { go.store(false, Relaxed); off.get_or_insert(Instant::now()); }
            }
        }
        if off.is_some_and(|t: Instant| t.elapsed() > LEAVE) { return Err(STOPPED.into()) }
        if last.elapsed() > QUIET { go.store(false, Relaxed); eprintln!("{} to {to:?} got stuck while {step}", from.display()); return Err(format!("{STUCK} while {step}")) }
    }
}

struct Job { id: i64, from: PathBuf, to: PathBuf, name: String, secs: f64 }
impl Library {
    /// Where each copy goes: `Artist\Album\01 Title.flac`.
    fn plan(&self, o: &Order) -> Res<Vec<Job>> {
        let mut l: Vec<Job> = vec![];
        let mut taken = std::collections::HashSet::new();
        for &id in &o.ids {
            let r = self.db().query_row("SELECT t.title,a.title,a.artist,t.no,t.disc,t.duration,(SELECT MAX(disc) FROM tracks WHERE album=a.id AND gone=0) FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, u32>(3)?, r.get::<_, u32>(4)?, r.get::<_, f64>(5)?, r.get::<_, u32>(6)?))).optional().map_err(say)?;
            let Some((title, album, artist, no, disc, secs, discs)) = r else { continue };
            let no = match (no, discs > 1) { (0, _) => String::new(), (n, false) => format!("{n:02} "), (n, true) => format!("{disc}-{n:02} ") };
            let dir = o.folder.join(safe(&artist, 80, "Unknown artist")).join(safe(&album, 80, "Unknown album"));
            let mut name = safe(&format!("{no}{title}"), 100, "Song");
            let mut i = 2;
            while !taken.insert(dir.join(&name).to_string_lossy().to_lowercase()) { name = format!("{} ({i})", safe(&format!("{no}{title}"), 100, "Song")); i += 1 }
            l.push(Job { id, from: self.path(id)?, to: dir.join(format!("{name}.{}", o.to.ending())), name: title, secs: secs.max(1.0) });
        }
        Ok(l)
    }
    /// Makes the copies, a few at a time. Whatever's there already stays as it is, so one that was stopped can be carried on. `tell` hears how
    /// much is done, in hundredths of a second of music.
    pub fn convert(&self, o: &Order, tell: &(dyn Fn(u64, u64) + Sync), stop: &AtomicBool) -> Res<Made> {
        if !o.folder.is_dir() { return Err("that folder isn’t there".into()) }
        let l = self.plan(o)?;
        let (all, done, at, out) = ((l.iter().map(|j| j.secs).sum::<f64>() * 100.0) as u64, AtomicU64::new(0), AtomicUsize::new(0), Mutex::new(Made::default()));
        tell(0, all);
        let one = |j: &Job| -> Res<bool> {
            if j.to.exists() { return Ok(false) }
            let dir = j.to.parent().ok_or("that folder isn’t there")?;
            fs::create_dir_all(dir).map_err(file)?;
            let part = dir.join(format!("{PART}{}.{}", j.id, o.to.ending()));
            let r = watched(&j.from, &part, o.to, o.kbps, &|s| { let n = (s * 100.0) as u64; let d = done.fetch_add(n, Relaxed) + n; tell(d.min(all), all); !stop.load(Relaxed) })
                .and_then(|(n, all)| self.carry(j.id, &j.from, &part, (o.to == To::Aac).then(|| format!(" 00000000 00000000 {:08X} {n:016X}", all.saturating_sub(n))))).and_then(|_| fs::rename(&part, &j.to).map_err(file));
            if r.is_err() { let _ = fs::remove_file(&part); }
            r.map(|_| true)
        };
        // FLACs are made one by one: see FLAC. If one of them gets stuck, no other can be made until Nocturne starts again.
        let (many, dead) = (if o.to == To::Flac { 1 } else { std::thread::available_parallelism().map_or(2, |n| n.get() / 2).clamp(1, 6) }, AtomicBool::new(false));
        std::thread::scope(|s| for _ in 0..many.min(l.len()) {
            s.spawn(|| while let Some(j) = l.get(at.fetch_add(1, Relaxed)) {
                if stop.load(Relaxed) { break }
                let r = if dead.load(Relaxed) { Err(format!("{STUCK} at an earlier song")) } else { one(j) };
                if o.to == To::Flac && r.as_ref().is_err_and(|e| e.starts_with(STUCK)) { dead.store(true, Relaxed) }
                let mut m = out.lock().unwrap_or_else(|e| e.into_inner());
                match r { Ok(true) => m.made += 1, Ok(false) => { m.had += 1; done.fetch_add((j.secs * 100.0) as u64, Relaxed); } Err(e) if e == STOPPED => {} Err(e) => m.lost.push((j.name.clone(), e)) }
            });
        });
        let mut m = out.into_inner().unwrap_or_else(|e| e.into_inner());
        // Folders nothing came to be in go again, if they're empty. Only now, as songs from one album share theirs.
        for d in l.iter().filter(|j| !j.to.exists()).filter_map(|j| j.to.parent()) { if fs::remove_dir(d).is_ok() && let Some(d) = d.parent() { let _ = fs::remove_dir(d); } }
        m.stopped = stop.load(Relaxed);
        Ok(m)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(n: &str) -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(n) }
    fn all(p: &Path) -> (Vec<f32>, u32) { let mut s = Source::open(p).unwrap(); let mut v = vec![]; while let Some(b) = s.next().unwrap() { v.extend(b) } (v, s.rate) }
    #[test]
    fn copies_of_a_library() {
        let dir = crate::tests_dir().join(format!("nocturne-copies-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let (m, to) = (dir.join("music"), dir.join("copies"));
        for d in [&m, &to] { fs::create_dir_all(d).unwrap(); }
        for f in ["tagged.flac", "tagged.mp3", "whole.flac"] { fs::copy(at(f), m.join(f)).unwrap(); }
        fs::write(m.join("whole.cue"), "PERFORMER \"Night: Bus?\"\nTITLE \"Last Stop\"\nREM DATE 2001\nFILE \"whole.flac\" WAVE\nTRACK 01 AUDIO\nTITLE \"雨\"\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nTITLE \"雨\"\nINDEX 01 00:01:10\n").unwrap();
        image::RgbImage::from_pixel(300, 300, image::Rgb([9, 80, 200])).save(m.join("cover.png")).unwrap();
        let lib = Library::open(&dir.join("data")).unwrap();
        lib.add_folder(m.to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let ids: Vec<i64> = ["tagged.flac", "tagged.mp3", "whole.cue"].iter().flat_map(|f| lib.all_in(&m.join(f))).collect();
        let before: Vec<_> = ["tagged.flac", "tagged.mp3", "whole.flac"].map(|f| fs::read(m.join(f)).unwrap()).into();
        let said = |l: &Library, ids: &[i64]| serde_json::to_value(l.read_tags(ids)).unwrap().as_array().unwrap().iter().map(|s| (s["words"].clone(), !s["pic"].is_null())).collect::<Vec<_>>();
        let was = said(&lib, &ids);
        for f in [To::Flac, To::Wav, To::Mp3, To::Aac] {
            let folder = to.join(format!("{f:?}"));
            fs::create_dir_all(&folder).unwrap();
            let o = Order { ids: ids.clone(), to: f, kbps: 256, folder: folder.clone() };
            let r = lib.convert(&o, &|_, _| {}, &AtomicBool::new(false)).unwrap();
            assert_eq!((r.made, r.had, r.stopped, &r.lost), (4, 0, false, &vec![]), "{f:?}");
            assert_eq!(lib.convert(&o, &|_, _| {}, &AtomicBool::new(false)).unwrap().had, 4);
            // Seen by a library that knows nothing of the first one.
            let other = Library::open(&dir.join(format!("data-{f:?}"))).unwrap();
            other.add_folder(folder.to_str().unwrap()).unwrap();
            other.scan(|_, _| {}).unwrap();
            let files: Vec<PathBuf> = lib.plan(&o).unwrap().into_iter().map(|j| j.to).collect();
            assert_eq!(walkdir::WalkDir::new(&folder).into_iter().flatten().filter(|e| e.file_type().is_file()).count(), 4);
            let is = said(&other, &files.iter().map(|p| other.find(p).unwrap()).collect::<Vec<_>>());
            // Songs that ran into each other still do.
            for (a, b) in ids.iter().map(|&i| lib.path(i).unwrap()).zip(&files) { assert_eq!(all(&a).0.len(), all(b).0.len(), "{f:?} {b:?}"); }
            for (i, (a, b)) in was.iter().zip(&is).enumerate() {
                assert!(b.1, "{f:?} {i} has no cover");
                for (k, v) in a.0.as_object().unwrap() { let (v, w) = (v.as_str().unwrap(), b.0[k].as_str().unwrap_or("")); assert!(v.trim_start_matches('0') == w.trim_start_matches('0'), "{f:?} {i} {k}: {v} became {w}"); }
            }
        }
        assert!(["tagged.flac", "tagged.mp3", "whole.flac"].map(|f| fs::read(m.join(f)).unwrap()).to_vec() == before);
        // Called off, nothing's left half made.
        let folder = to.join("none");
        fs::create_dir_all(&folder).unwrap();
        let stop = AtomicBool::new(false);
        let r = lib.convert(&Order { ids, to: To::Flac, kbps: 0, folder: folder.clone() }, &|n, _| if n > 0 { stop.store(true, Relaxed) }, &stop).unwrap();
        let left: Vec<_> = walkdir::WalkDir::new(&folder).into_iter().flatten().map(|e| e.path().to_path_buf()).collect();
        assert!(r.stopped && r.made == 0 && r.lost.is_empty() && left.len() == 1, "{r:?} {left:?}");
        let _ = fs::remove_dir_all(&dir);
    }
    #[test]
    fn every_format() {
        let dir = crate::tests_dir().join(format!("nocturne-turn-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let go = |f: &str, to: To, kbps| { let out = dir.join(format!("{f}-{to:?}-{kbps}.{}", to.ending())); watched(&at(f), &out, to, kbps, &|_| true).map(|_| out) };
        for f in ["whole.flac", "hi.flac", "whole.ape", "mono.flac"] { for to in [To::Flac, To::Wav] { let o = go(f, to, 0).unwrap_or_else(|e| panic!("{f} {to:?}: {e}")); assert!(all(&o) == all(&at(f)), "{f} {to:?}"); } }
        // Whatever its length, all of it's there and nothing more.
        for k in [100usize, 1152, 5000, 40500, 41472, 100_003] { for ch in [1, 2] { for to in [To::Mp3, To::Flac] {
            let p = dir.join("k.wav");
            let v: Vec<u8> = (0..k * ch).flat_map(|i| (((i as f32 * 0.05).sin() * 9000.0) as i16).to_le_bytes()).collect();
            fs::write(&p, [head(48000, ch, 16, v.len() as u32), v].concat()).unwrap();
            let o = dir.join(format!("k.{}", to.ending()));
            watched(&p, &o, to, 256, &|_| true).unwrap_or_else(|e| panic!("{k} {ch} {to:?}: {e}"));
            assert_eq!(all(&o).0.len(), k * ch);
        } } }
        for f in ["whole.mp3", "dsd64.dsf"] { for to in [To::Flac, To::Wav, To::Mp3, To::Aac] { go(f, to, 256).unwrap_or_else(|e| panic!("{f} {to:?}: {e}")); } }
        for to in [To::Mp3, To::Aac] { for k in [128, 192, 256, 320] {
            let o = go("whole.flac", to, k).unwrap();
            let ((a, _), (b, _)) = (all(&at("whole.flac")), all(&o));
            // How far off is it?
            let near = |d: i64| (20000..30000).map(|i| (a[i * 2] - b.get(((i as i64 + d) * 2) as usize).copied().unwrap_or(0.0)).abs() as f64).sum::<f64>();
            let best = (-100..4000).min_by(|x, y| near(*x).total_cmp(&near(*y))).unwrap();
            if to == To::Mp3 { assert_eq!((b.len(), best), (a.len(), 0)) }
            println!("{to:?} {k}: {} for {}, {best} late, off by {:.5}, {} bytes", b.len() / 2, a.len() / 2, near(best) / 10000.0, fs::metadata(&o).unwrap().len());
        } }
        for to in [To::Mp3, To::Aac] { go("mono.flac", to, 320).unwrap(); go("hi.flac", to, 320).unwrap(); }
        let _ = fs::remove_dir_all(&dir);
    }
}
