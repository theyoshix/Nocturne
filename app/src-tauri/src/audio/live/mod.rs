//! Radio: sound that comes over the network, has no length, and can stop at any moment. A thread for each station that's on keeps the
//! connection, decodes what arrives and puts it on a short queue. If the station drops out it calls back, and the queue hides short gaps.
//! Dropping an `Air` hangs up.
mod aac;
pub mod frames;
mod hls;
pub mod net;
#[cfg(test)]
mod tests;
use super::{decode::{careful, codecs}, pulse::Pulse};
use frames::{Found, Frames, Head, Kind};
use net::{Fail, Icy, Line, Names, Reply, Solo};
use serde::Serialize;
use std::{collections::VecDeque, io::{self, Read}, sync::{Arc, Condvar, Mutex, MutexGuard}, time::Duration};
use symphonia::core::{codecs::audio::{AudioCodecParameters, AudioDecoder, AudioDecoderOptions, well_known::{CODEC_ID_AAC, CODEC_ID_FLAC, CODEC_ID_MP1, CODEC_ID_MP2, CODEC_ID_MP3, CODEC_ID_OPUS, CODEC_ID_VORBIS}}, errors::Error, formats::{FormatOptions, FormatReader, TrackType, probe::Hint}, io::{MediaSourceStream, ReadOnlySource}, meta::{MetadataOptions, StandardTag}, packet::Packet, units::{Duration as Ticks, Timestamp}};

pub use net::{NAME, address, letters, tidy};

/// What a station says about itself, and what its sound turned out to be.
#[derive(Clone, Default, Debug, PartialEq, Serialize)]
pub struct About { pub codec: &'static str, pub kbps: u32, pub name: String, pub home: String, pub genre: String }

pub enum Piece {
    Sound { rate: u32, ch: usize, data: Vec<f32> },
    /// A different song from here on. Empty if the station's stopped saying.
    Name(String),
    About(About),
    /// It's finished, or can't be had.
    Over(Result<(), String>),
}

#[derive(Default)]
struct Store { l: VecDeque<Piece>, secs: f64 }
struct Box_ { m: Mutex<Store>, room: Condvar, line: Arc<Line>, ring: Box<dyn Fn() + Send + Sync>, pulse: Arc<Pulse> }
impl Box_ {
    fn lock(&self) -> MutexGuard<'_, Store> { self.m.lock().unwrap_or_else(|e| e.into_inner()) }
    /// Adds to the queue, waiting first if it's full. That holds the station back, so nothing piles up. False once nobody's listening.
    fn put(&self, p: Piece) -> bool {
        match &p { Piece::Sound { rate, ch, data } => self.pulse.hear(data, *ch, *rate), Piece::About(a) => self.pulse.kind(&a.genre), _ => {} }
        let mut q = self.lock();
        while q.secs > MOST && !self.line.is_cut() { q = self.room.wait_timeout(q, Duration::from_secs(1)).unwrap_or_else(|e| e.into_inner()).0 }
        if self.line.is_cut() { return false }
        if let Piece::Sound { rate, ch, data } = &p { q.secs += data.len() as f64 / *ch as f64 / *rate as f64 }
        q.l.push_back(p);
        drop(q);
        (self.ring)();
        true
    }
}
/// Seconds kept ready at most. Stations send a burst at first, and small files come all at once.
const MOST: f64 = 12.0;

/// A station that's on.
pub struct Air(Arc<Box_>);
impl Air {
    /// Calls a station. `ring` is called whenever there's something new, from another thread.
    pub fn tune(url: &str, ring: impl Fn() + Send + Sync + 'static) -> Air {
        let b = Arc::new(Box_ { m: Mutex::default(), room: Condvar::new(), line: Arc::default(), ring: Box::new(ring), pulse: Arc::default() });
        let (c, url) = (b.clone(), url.to_string());
        let _ = std::thread::Builder::new().name("radio".into()).spawn(move || run(&c, &url));
        Air(b)
    }
    /// What finds its beats, with everything that's come so far.
    pub fn pulse(&self) -> Arc<Pulse> { self.0.pulse.clone() }
    pub fn take(&self) -> Option<Piece> {
        let mut q = self.0.lock();
        let p = q.l.pop_front()?;
        if let Piece::Sound { rate, ch, data } = &p { q.secs = (q.secs - data.len() as f64 / *ch as f64 / *rate as f64).max(0.0); self.0.room.notify_one(); }
        Some(p)
    }
    pub fn empty(&self) -> bool { self.0.lock().l.is_empty() }
    /// Whether to go on: there's this many seconds of sound, or something else to be told first.
    pub fn ready(&self, secs: f64) -> bool { let q = self.0.lock(); q.secs >= secs || q.l.front().is_some_and(|p| !matches!(p, Piece::Sound { .. })) || q.l.back().is_some_and(|p| matches!(p, Piece::Over(_))) }
}
impl Drop for Air { fn drop(&mut self) { self.0.line.cut(); self.0.room.notify_all(); } }

/// Waits before calling again, in seconds. After the last one it gives up.
const AGAIN: [f64; 12] = [0.2, 1.0, 2.0, 4.0, 8.0, 10.0, 15.0, 15.0, 20.0, 30.0, 30.0, 30.0];

fn run(b: &Box_, url: &str) {
    let (mut tries, mut ever, mut last) = (0, false, String::new());
    loop {
        let mut t = Tuner { b, names: Names::default(), last: std::mem::take(&mut last), about: About::default(), sent: 0.0, bytes: (0, 0.0) };
        let mut r = Err(Fail::lost("the connection was lost"));
        let trip = careful(|| { r = t.open(url); Ok(()) });
        if let Err(e) = trip { r = Err(Fail::lost(e)) }
        if b.line.is_cut() { return }
        ever |= t.sent > 0.0;
        if t.sent > 10.0 { tries = 0 }
        last = t.last;
        match r {
            Ok(()) => { b.put(Piece::Over(Ok(()))); return }
            Err(e) if tries >= AGAIN.len() || !ever && (e.never || tries >= 2) => { b.put(Piece::Over(Err(e.say))); return }
            Err(_) => {}
        }
        let q = b.lock();
        let _ = b.room.wait_timeout_while(q, Duration::from_secs_f64(AGAIN[tries]), |_| !b.line.is_cut());
        if b.line.is_cut() { return }
        tries += 1;
    }
}

/// One call to a station.
struct Tuner<'a> { b: &'a Box_, names: Names, last: String, about: About, sent: f64, bytes: (usize, f64) }
type Done = Result<(), Fail>;
fn gone() -> Fail { Fail::lost("stopped") }
/// Errors from reading may have what really happened inside.
fn deep(e: io::Error) -> Fail { match e.downcast::<hls::Broke>() { Ok(b) => b.0, Err(e) => e.into() } }

/// Reads the first few bytes, then hands them out again.
struct Peek<R> { first: Vec<u8>, at: usize, r: R }
impl<R: Read> Peek<R> {
    fn new(mut r: R, n: usize) -> Result<Peek<R>, Fail> {
        let (mut first, mut n0) = (vec![0; n], 0);
        while n0 < n { match r.read(&mut first[n0..]).map_err(deep)? { 0 => break, k => n0 += k } }
        first.truncate(n0);
        Ok(Peek { first, at: 0, r })
    }
}
impl<R: Read> Read for Peek<R> {
    fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
        if self.at < self.first.len() { let n = (&self.first[self.at..]).read(b)?; self.at += n; return Ok(n) }
        self.r.read(b)
    }
}

impl Tuner<'_> {
    /// Follows an address to the sound at the end of it: straight there, or through playlists.
    fn open(&mut self, url: &str) -> Done {
        let mut todo = vec![address(url)?];
        let mut err = None;
        for _ in 0..12 {
            let Some(u) = (!todo.is_empty()).then(|| todo.remove(0)) else { break };
            match self.call(&u) {
                Ok(l) if l.is_empty() => return Ok(()),
                Ok(l) => { todo.splice(0..0, l); }
                // It played for a while, so this was the right one. Otherwise the playlist may have others.
                Err(e) if self.sent > 0.0 || self.b.line.is_cut() => return Err(e),
                Err(e) => err = Some(e),
            }
        }
        Err(err.unwrap_or_else(|| Fail::never("there’s no station in that playlist")))
    }
    /// Plays what's there, or hands back the addresses it lists.
    fn call(&mut self, u: &url::Url) -> Result<Vec<url::Url>, Fail> {
        let r: Reply = net::get(u, &self.b.line)?;
        let get = |k: &str| net::tidy(r.head(k).unwrap_or(""));
        self.about = About { codec: "", kbps: r.head("icy-br").and_then(|b| b.split(',').next()?.trim().parse().ok()).filter(|b| (8..10_000).contains(b)).unwrap_or(0), name: get("icy-name"), home: r.head("icy-url").filter(|h| h.starts_with("http")).unwrap_or("").into(), genre: get("icy-genre") };
        let (kind, every, whole, at) = (r.head("content-type").unwrap_or("").to_ascii_lowercase(), r.head("icy-metaint").and_then(|n| n.parse().ok()).unwrap_or(0), r.whole, r.url.clone());
        let mut p = Peek::new(Icy::new(r.body, every, self.names.clone()), 16)?;
        let first = String::from_utf8_lossy(&p.first).trim_start_matches('\u{feff}').trim_start().to_ascii_lowercase();
        let lists = kind.contains("mpegurl") || kind.contains("scpls") || kind.contains("x-ms-asf") || kind.contains("ms-wax");
        if first.starts_with("#ext") || first.starts_with("[playlist") || first.starts_with("<asx") || (lists && first.is_ascii()) {
            let mut b = vec![];
            (&mut p).take(4 << 20).read_to_end(&mut b).map_err(deep)?;
            let t = letters(&b);
            if !t.contains("#EXT-X-") { return Ok(net::listed(&t, &at)) }
            return self.chain(hls::read(&t, &at), at).map(|_| vec![]);
        }
        if first.starts_with("<!doc") || first.starts_with("<htm") || (kind.contains("html") && first.starts_with('<')) { return Err(Fail::never("that’s a web page, not a station")) }
        self.sound(p, whole)?;
        Ok(vec![])
    }
    fn chain(&mut self, mut l: hls::List, mut at: url::Url) -> Done {
        for _ in 0..3 {
            if l.ways.is_empty() { break }
            let w = hls::best(&l).ok_or_else(|| Fail::never("its sound is in a kind Nocturne can’t play"))?.clone();
            self.about.kbps = w.rate.div_ceil(1000);
            let (t, u) = hls::text(&w.url)?;
            (l, at) = (hls::read(&t, &u), u);
        }
        if l.files.is_empty() && l.over { return Err(Fail::never("there’s nothing in that playlist")) }
        let whole = l.over;
        let c = hls::Chain::new(l, at, self.b.line.clone(), self.names.clone())?;
        let mp4 = c.mp4;
        let p = Peek::new(c, 189)?;
        if mp4 { return self.boxed(p, Some("mp4"), whole) }
        if p.first.len() == 189 && p.first[0] == 0x47 && p.first[188] == 0x47 { return self.framed(hls::Ts::new(p, self.names.clone()), whole) }
        self.sound(p, whole)
    }
    /// Two ways to go: sound that's just one frame after another, or wrapped up in a file format.
    fn sound<R: Read + Send + 'static>(&mut self, p: Peek<R>, whole: bool) -> Done {
        match &p.first[..] {
            [b'O', b'g', b'g', b'S', ..] => self.boxed(p, Some("ogg"), whole),
            [b'f', b'L', b'a', b'C', ..] => self.boxed(p, Some("flac"), whole),
            [b'R', b'I', b'F', b'F', ..] | [0x1a, 0x45, 0xdf, 0xa3, ..] | [_, _, _, _, b'f', b't', b'y', b'p', ..] => self.boxed(p, None, whole),
            [] => Err(Fail::lost("the station hung up")),
            _ => self.framed(p, whole),
        }
    }

    fn framed(&mut self, mut r: impl Read, whole: bool) -> Done {
        let (mut f, mut d, mut b) = (Frames::default(), None::<Voice>, vec![0; 8192]);
        loop {
            let n = r.read(&mut b).map_err(deep)?;
            if n == 0 { return if whole && self.sent > 0.0 { Ok(()) } else { Err(Fail::lost("the station hung up")) } }
            f.push(&b[..n]);
            while let Some(x) = f.next() {
                match x {
                    Found::Tag(t) => if let Some(s) = frames::tag(&t) { net::call(&self.names, s) },
                    Found::Frame(h, x) => self.frame(&mut d, &h, &x)?,
                }
            }
            if f.lost > 1 << 17 { return Err(Fail::never("its sound is in a kind Nocturne can’t play")) }
        }
    }
    fn frame(&mut self, d: &mut Option<Voice>, h: &Head, x: &[u8]) -> Done {
        if d.as_ref().is_none_or(|d| !d.fits(h)) { *d = Some(Voice::new(h).map_err(Fail::never)?) }
        // A damaged frame costs that frame. The rest still plays.
        let Some((rate, ch, v)) = d.as_mut().and_then(|d| d.decode(x)) else { return Ok(()) };
        let codec = match h.kind { Kind::Aac if rate > h.rate => "AAC+", Kind::Aac => "AAC", Kind::Mp3 => "MP3", _ => "MP2" };
        self.give(rate, ch, v, codec, x.len())
    }

    /// Everything that comes in a container: Ogg, FLAC, and the small MP4 files some stations send.
    fn boxed<R: Read + Send + 'static>(&mut self, r: R, ext: Option<&str>, whole: bool) -> Done {
        let mut hint = Hint::new();
        if let Some(x) = ext { hint.with_extension(x); }
        let count = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let r = Count { r: Solo::new(r), n: count.clone() };
        let oops = |e: Error| match e { Error::IoError(e) => deep(e), Error::Unsupported(_) => Fail::never("its sound is in a kind Nocturne can’t play"), _ => Fail::lost("the station sent something damaged") };
        let mut f = symphonia::default::get_probe().probe(&hint, MediaSourceStream::new(Box::new(ReadOnlySource::new(r)), Default::default()), FormatOptions::default(), MetadataOptions::default()).map_err(oops)?;
        // Ogg stations start afresh with every song.
        loop {
            self.read_tags(f.as_mut());
            let (id, params) = { let t = f.default_track(TrackType::Audio).ok_or_else(|| Fail::never("there’s no sound in it"))?; (t.id, t.codec_params.as_ref().and_then(|p| p.audio()).ok_or_else(|| Fail::never("its sound is in a kind Nocturne can’t play"))?.clone()) };
            let codec = match params.codec { CODEC_ID_OPUS => "Opus", CODEC_ID_VORBIS => "Vorbis", CODEC_ID_FLAC => "FLAC", CODEC_ID_AAC => "AAC", _ => "" };
            let asc = params.extra_data.clone().unwrap_or_default();
            let (mut voice, mut d) = (None, if codec == "AAC" { None } else { Some(codecs().make_audio_decoder(&params, &AudioDecoderOptions::default()).map_err(|_| Fail::never("its sound is in a kind Nocturne can’t play"))?) });
            loop {
                let p = match f.next_packet() {
                    Ok(Some(p)) => p,
                    Err(Error::ResetRequired) => break,
                    Ok(None) => return if whole { Ok(()) } else { Err(Fail::lost("the station hung up")) },
                    Err(Error::IoError(e)) if e.kind() == io::ErrorKind::UnexpectedEof => return if whole { Ok(()) } else { Err(Fail::lost("the station hung up")) },
                    Err(e) => return Err(oops(e)),
                };
                if p.track_id != id { continue }
                match &mut d {
                    None => if let Some((h, x)) = aac::dress(&asc, &p.data) { self.frame(&mut voice, &h, &x)? } else { return Err(Fail::never("its sound is in a kind Nocturne can’t play")) },
                    Some(d) => if let Some((rate, ch, v)) = sound(d.as_mut(), &p) { let n = count.swap(0, std::sync::atomic::Ordering::Relaxed); self.give(rate, ch, v, codec, n)? },
                }
            }
        }
    }
    fn read_tags(&mut self, f: &mut dyn FormatReader) {
        let mut m = f.metadata();
        let Some(r) = m.skip_to_latest() else { return };
        let (mut title, mut who) = (None, None);
        for t in r.media.tags.iter().chain(r.per_track.iter().flat_map(|p| &p.metadata.tags)) { match &t.std { Some(StandardTag::TrackTitle(t)) => title = Some(t.to_string()), Some(StandardTag::Artist(a)) => who = Some(a.to_string()), _ => {} } }
        if let Some(t) = title { net::call(&self.names, net::tidy(&match who { Some(w) if !w.is_empty() && !t.contains(&w) => format!("{w} - {t}"), _ => t })) }
    }

    /// Sends some sound on, with the news that belongs in front of it.
    fn give(&mut self, rate: u32, ch: usize, data: Vec<f32>, codec: &'static str, bytes: usize) -> Done {
        if data.is_empty() || ch == 0 || rate == 0 { return Ok(()) }
        let secs = data.len() as f64 / ch as f64 / rate as f64;
        // If the station doesn't say how much it sends, work it out from the first few seconds.
        if self.about.kbps == 0 || self.bytes.1 > 0.0 { self.bytes.0 += bytes; self.bytes.1 += secs }
        let settled = self.bytes.1 > 4.0;
        if settled { self.about.kbps = (self.bytes.0 as f64 * 8.0 / self.bytes.1 / 1000.0).round() as u32; self.bytes = (0, 0.0) }
        if self.about.codec != codec || settled { self.about.codec = codec; if !self.b.put(Piece::About(self.about.clone())) { return Err(gone()) } }
        if let Some(s) = self.names.lock().unwrap_or_else(|e| e.into_inner()).take() && s != self.last { self.last = s.clone(); if !self.b.put(Piece::Name(s)) { return Err(gone()) } }
        self.sent += secs;
        if self.b.put(Piece::Sound { rate, ch, data }) { Ok(()) } else { Err(gone()) }
    }
}

struct Count<R> { r: R, n: Arc<std::sync::atomic::AtomicUsize> }
impl<R: Read> Read for Count<R> { fn read(&mut self, b: &mut [u8]) -> io::Result<usize> { let n = self.r.read(b)?; self.n.fetch_add(n, std::sync::atomic::Ordering::Relaxed); Ok(n) } }

fn sound(d: &mut dyn AudioDecoder, p: &Packet) -> Option<(u32, usize, Vec<f32>)> {
    let b = d.decode(p).ok().filter(|b| !b.is_empty())?;
    let mut v = Vec::new();
    b.copy_to_vec_interleaved(&mut v);
    Some((b.spec().rate(), b.spec().channels().count(), v))
}

/// What turns frames into sound: Windows for AAC, and the usual decoder for MP3.
enum Voice { Mp3(Box<dyn AudioDecoder>, Kind, u32, usize, u64), Aac(aac::Aac) }
impl Voice {
    fn new(h: &Head) -> Result<Voice, String> {
        if h.kind == Kind::Aac { return aac::Aac::new(h).map(Voice::Aac) }
        let mut p = AudioCodecParameters::new();
        p.for_codec(match h.kind { Kind::Mp1 => CODEC_ID_MP1, Kind::Mp2 => CODEC_ID_MP2, _ => CODEC_ID_MP3 }).with_sample_rate(h.rate);
        Ok(Voice::Mp3(codecs().make_audio_decoder(&p, &AudioDecoderOptions::default()).map_err(|_| "its sound is in a kind Nocturne can’t play")?, h.kind, h.rate, h.ch, 0))
    }
    fn fits(&self, h: &Head) -> bool { match self { Voice::Mp3(_, k, r, c, _) => (*k, *r, *c) == (h.kind, h.rate, h.ch), Voice::Aac(a) => h.kind == Kind::Aac && a.fits(h) } }
    fn decode(&mut self, x: &[u8]) -> Option<(u32, usize, Vec<f32>)> {
        match self {
            Voice::Aac(a) => { let v = a.decode(x).ok()?; let (r, c) = a.out(); (!v.is_empty()).then_some((r, c, v)) }
            Voice::Mp3(d, _, _, _, n) => { *n += 1; sound(d.as_mut(), &Packet::new(0, Timestamp::new(*n as i64), Ticks::new(1), x.to_vec())) }
        }
    }
}
