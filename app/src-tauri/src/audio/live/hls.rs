//! Stations that come as a chain of small files (HLS): a list says which files there are, and has to be asked for again and again as new
//! ones are added to its end. In here they're joined back up into one long stream.
use super::net::{Fail, Line, NAME, Names, call, tidy};
use std::{collections::{HashMap, VecDeque}, io::{self, Read}, sync::Arc, time::{Duration, Instant}};
use url::Url;

/// What a list says, line by line.
#[derive(Default, Debug)]
pub struct List { pub ways: Vec<Way>, pub files: Vec<File>, first: u64, long: f64, pub over: bool, locked: bool }
/// One of several versions of the same station.
#[derive(Debug, Clone)]
pub struct Way { pub url: Url, pub rate: u32, video: bool, odd: bool }
#[derive(Debug, Clone)]
pub struct File { url: Url, map: Option<Url>, name: Option<String> }

/// `KEY=value,KEY="a, b"` as pairs.
fn pairs(s: &str) -> HashMap<String, String> {
    let (mut m, mut rest) = (HashMap::new(), s);
    while let Some((k, v)) = rest.split_once('=') {
        let (v, r) = if let Some(q) = v.strip_prefix('"') { q.split_once('"').unwrap_or((q, "")) } else { let i = v.find(',').unwrap_or(v.len()); v.split_at(i) };
        m.insert(k.trim().trim_start_matches(',').trim().to_ascii_uppercase(), v.to_string());
        rest = r.trim_start_matches(',');
    }
    m
}

pub fn read(text: &str, at: &Url) -> List {
    let mut l = List::default();
    let (mut way, mut name, mut map, mut sounds): (Option<HashMap<String, String>>, _, _, HashMap<String, Url>) = (None, None, None, HashMap::new());
    for s in text.lines().map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(v) = s.strip_prefix("#EXT-X-STREAM-INF:") { way = Some(pairs(v)) }
        else if let Some(v) = s.strip_prefix("#EXT-X-MEDIA:") {
            let p = pairs(v);
            if p.get("TYPE").is_some_and(|t| t == "AUDIO") && let (Some(g), Some(u)) = (p.get("GROUP-ID"), p.get("URI").and_then(|u| at.join(u).ok())) && (p.get("DEFAULT").is_some_and(|d| d == "YES") || !sounds.contains_key(g)) { sounds.insert(g.clone(), u); }
        }
        else if let Some(v) = s.strip_prefix("#EXT-X-MEDIA-SEQUENCE:") { l.first = v.trim().parse().unwrap_or(0) }
        else if let Some(v) = s.strip_prefix("#EXT-X-TARGETDURATION:") { l.long = v.trim().parse().unwrap_or(0.0) }
        else if let Some(v) = s.strip_prefix("#EXT-X-MAP:") { map = pairs(v).get("URI").and_then(|u| at.join(u).ok()) }
        else if let Some(v) = s.strip_prefix("#EXT-X-KEY:") { l.locked = pairs(v).get("METHOD").is_some_and(|m| m != "NONE") }
        else if s.starts_with("#EXT-X-ENDLIST") { l.over = true }
        else if let Some(v) = s.strip_prefix("#EXTINF:") {
            // Some stations write the song's name here.
            let p = pairs(v.split_once(',').map_or("", |x| x.1));
            name = p.get("TITLE").map(|t| tidy(&match p.get("ARTIST") { Some(a) if !a.trim().is_empty() && !t.trim().is_empty() => format!("{a} - {t}"), _ => t.clone() }));
        }
        else if s.starts_with('#') {}
        else if let Ok(url) = at.join(s) {
            if let Some(p) = way.take() {
                let codecs = p.get("CODECS").map(|c| c.to_ascii_lowercase()).unwrap_or_default();
                let video = p.contains_key("RESOLUTION") || ["avc", "hvc", "hev", "vp0", "av01"].iter().any(|c| codecs.contains(c));
                let url = p.get("AUDIO").and_then(|g| sounds.get(g)).cloned().unwrap_or(url);
                l.ways.push(Way { url, rate: p.get("BANDWIDTH").and_then(|b| b.parse().ok()).unwrap_or(0), video, odd: codecs.contains("ec-3") || codecs.contains("ac-3") });
            } else { l.files.push(File { url, map: map.clone(), name: name.take() }) }
        }
    }
    l
}
/// The best-sounding version. If they all have a picture with them, the smallest.
pub fn best(l: &List) -> Option<&Way> {
    let sound = |w: &&Way| !w.video && !w.odd;
    l.ways.iter().filter(sound).max_by_key(|w| w.rate).or_else(|| l.ways.iter().filter(|w| !w.odd).min_by_key(|w| w.rate))
}

fn agent() -> &'static ureq::Agent {
    use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
    static A: std::sync::OnceLock<ureq::Agent> = std::sync::OnceLock::new();
    A.get_or_init(|| ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(12))).user_agent(NAME).tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build()).build().into())
}
/// A whole small file, and where it turned out to be. Connections are kept open for the next one.
fn fetch(u: &Url, most: u64) -> Result<(Vec<u8>, Url), Fail> {
    use ureq::ResponseExt;
    let mut r = agent().get(u.as_str()).call().map_err(|e| match e { ureq::Error::StatusCode(n @ (401 | 403)) => Fail { say: format!("the station turned Nocturne away ({n}). Some only play in their own country or app"), never: true }, ureq::Error::StatusCode(404 | 410) => Fail::lost("there’s no station at that address any more"), _ => Fail::lost("the connection was lost") })?;
    let at = Url::parse(&r.get_uri().to_string()).unwrap_or_else(|_| u.clone());
    Ok((r.body_mut().with_config().limit(most).read_to_vec().map_err(|_| Fail::lost("the connection was lost"))?, at))
}
pub fn text(u: &Url) -> Result<(String, Url), Fail> { fetch(u, 4 << 20).map(|(b, u)| (super::net::letters(&b), u)) }

/// The station as one long stream of bytes. Reading waits until there's more.
pub struct Chain { list: Url, line: Arc<Line>, names: Names, todo: VecDeque<File>, next: Option<u64>, now: Vec<u8>, at: usize, map: Option<Url>, asked: Instant, wait: Duration, over: bool, pub mp4: bool }

impl Chain {
    pub fn new(l: List, list: Url, line: Arc<Line>, names: Names) -> Result<Chain, Fail> {
        let mut c = Chain { list, line, names, todo: VecDeque::new(), next: None, now: vec![], at: 0, map: None, asked: Instant::now(), wait: Duration::ZERO, over: false, mp4: false };
        c.queue(l)?;
        c.mp4 = c.todo.front().is_some_and(|f| f.map.is_some());
        Ok(c)
    }
    /// Queues whatever's new on the list.
    fn queue(&mut self, l: List) -> Result<(), Fail> {
        if l.locked { return Err(Fail::never("the station is locked to its own app")) }
        let end = l.first + l.files.len() as u64;
        // Three from the end is where you're meant to join. Fallen too far behind, or the station started counting afresh: join again.
        let from = match self.next { Some(n) if n >= l.first && n <= end => n, _ if l.over => l.first, _ => end.saturating_sub(3).max(l.first) };
        let new = l.files.into_iter().skip((from - l.first) as usize);
        let had = self.todo.len();
        self.todo.extend(new);
        self.next = Some(end);
        self.over = l.over;
        // Nothing new yet means it's a bit late, so look again sooner.
        let long = l.long.clamp(1.0, 20.0);
        self.wait = Duration::from_secs_f64(if self.todo.len() > had { long * 0.9 } else { (long / 3.0).max(0.7) });
        Ok(())
    }
    fn more(&mut self) -> Result<bool, Fail> {
        let mut late = 0;
        loop {
            if self.line.is_cut() { return Err(Fail::lost("stopped")) }
            if let Some(f) = self.todo.pop_front() {
                let mut b = vec![];
                if f.map != self.map {
                    // A new kind of file in the middle can't be joined on. Start over with it.
                    if self.map.is_some() || self.at > 0 { return Err(Fail::lost("the station changed")) }
                    if let Some(m) = &f.map { b = fetch(m, 1 << 20)?.0 }
                    self.map = f.map.clone();
                }
                // One missing file is a hiccup. Going on with the next is better than starting over.
                match fetch(&f.url, 32 << 20).or_else(|e| if e.never { Err(e) } else { fetch(&f.url, 32 << 20) }) {
                    Ok((v, _)) => b.extend(v),
                    Err(e) if e.never || self.todo.is_empty() => return Err(e),
                    Err(_) => continue,
                }
                if let Some(n) = f.name { call(&self.names, n) }
                (self.now, self.at) = (b, 0);
                return Ok(true);
            }
            if self.over { return Ok(false) }
            // In short naps, so hanging up doesn't have to wait.
            while self.asked.elapsed() < self.wait { if self.line.is_cut() { return Err(Fail::lost("stopped")) } std::thread::sleep(Duration::from_millis(80).min(self.wait - self.asked.elapsed().min(self.wait))) }
            self.asked = Instant::now();
            let (t, u) = text(&self.list)?;
            self.queue(read(&t, &u))?;
            if self.todo.is_empty() { late += 1; if late > 12 { return Err(Fail::lost("the station went quiet")) } }
        }
    }
}
impl Read for Chain {
    fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
        while self.at >= self.now.len() { if !self.more().map_err(|e| io::Error::other(Broke(e)))? { return Ok(0) } }
        let n = b.len().min(self.now.len() - self.at);
        b[..n].copy_from_slice(&self.now[self.at..self.at + n]);
        self.at += n;
        Ok(n)
    }
}
/// Carries what went wrong through places that only know about reading.
#[derive(Debug)]
pub struct Broke(pub Fail);
impl std::fmt::Display for Broke { fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str(&self.0.say) } }
impl std::error::Error for Broke {}

/// Takes the sound out of the wrapping meant for television (MPEG-TS): packets of 188 bytes, with the sound's in between others'.
pub struct Ts<R> { r: R, table: Option<u16>, sound: Option<u16>, tags: Option<u16>, tag: Vec<u8>, out: VecDeque<u8>, names: Names }
impl<R: Read> Ts<R> {
    pub fn new(r: R, names: Names) -> Ts<R> { Ts { r, table: None, sound: None, tags: None, tag: vec![], out: VecDeque::new(), names } }
    fn packet(&mut self, p: &[u8; 188]) {
        let (start, id) = (p[1] & 0x40 != 0, (p[1] as u16 & 31) << 8 | p[2] as u16);
        let skip = if p[3] & 0x20 != 0 { 5 + p[4] as usize } else { 4 };
        let Some(d) = p.get(skip..).filter(|d| p[3] & 0x10 != 0 && !d.is_empty()) else { return };
        if id == 0 || Some(id) == self.table {
            // Tables say which packets are what. Each starts with a count of bytes to skip.
            let Some(t) = d.get(1 + d[0] as usize..).filter(|t| start && t.len() > 12) else { return };
            let end = (3 + ((t[1] as usize & 15) << 8 | t[2] as usize)).saturating_sub(4).min(t.len());
            if id == 0 { self.table = t[8..end.max(8)].as_chunks::<4>().0.iter().find(|c| c[0] | c[1] != 0).map(|c| (c[2] as u16 & 31) << 8 | c[3] as u16); return }
            let mut at = 12 + ((t[10] as usize & 15) << 8 | t[11] as usize);
            let (mut sound, mut tags) = (None, None);
            while let Some(e) = t.get(at..at + 5).filter(|_| at + 5 <= end) {
                let pid = (e[1] as u16 & 31) << 8 | e[2] as u16;
                match e[0] { 0x03 | 0x04 | 0x0f if sound.is_none() => sound = Some(pid), 0x15 => tags = Some(pid), _ => {} }
                at += 5 + ((e[3] as usize & 15) << 8 | e[4] as usize);
            }
            if sound.is_some() { (self.sound, self.tags) = (sound, tags) }
            return;
        }
        if Some(id) != self.sound && Some(id) != self.tags { return }
        // Every so often a bigger packet begins, with a header of its own.
        let d = if start { d.get(9 + d.get(8).copied().unwrap_or(0) as usize..).unwrap_or(&[]) } else { d };
        if Some(id) == self.sound { self.out.extend(d); return }
        if start { self.tag.clear() }
        if self.tag.len() < 1 << 16 { self.tag.extend_from_slice(d) }
        if self.tag.starts_with(b"ID3") && let Some(n) = super::frames::tag(&self.tag) { self.tag.clear(); call(&self.names, n) }
    }
}
impl<R: Read> Read for Ts<R> {
    fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
        let mut p = [0u8; 188];
        while self.out.is_empty() {
            // A file that ends early leaves the next one out of step: look for the mark every packet starts with.
            loop { if self.r.read(&mut p[..1])? == 0 { return Ok(0) } if p[0] == 0x47 { break } }
            self.r.read_exact(&mut p[1..])?;
            self.packet(&p);
        }
        self.out.read(b)
    }
}
