//! Nocturne on your phone: a small web server that hands out a player page, the library and the songs.
//!
//! It's off until it's switched on, and only answers phones that were paired. Pairing takes a code that's shown as a square on this screen, works
//! once, and runs out after five minutes. A phone then holds a key of its own; only a fingerprint of it is kept here, and removing the phone in
//! Settings ends it. Songs are asked for by number, never by where they are, and nothing here writes to a music file.

use crate::{audio::decode::Source, history::Ear, library::{Library, say}, podcasts::EPISODE};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{collections::HashMap, fs::File, io::{Read, Seek, SeekFrom, Write}, net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket}, path::Path, sync::{Arc, Mutex, MutexGuard, atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed}}, time::{Duration, Instant}};

type Res<T> = Result<T, String>;
/// How long a pairing code works.
const FRESH: Duration = Duration::from_secs(300);
/// More at once than any few phones need.
const MOST: usize = 48;
const COOKIE: &str = "nocturne";

pub enum News { /** A phone was paired. */ Paired, /** A song counts as played. */ Played(i64), /** A heart was given or taken. */ Loved(i64, bool) }
/// The page's own files: what's in them, and what kind they are.
type Site = Box<dyn Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync>;
/// What the phone has to know besides the library: how much of a song counts, and whether listens are written down.
#[derive(Clone, Copy)]
pub struct Rules { pub part: f64, pub secs: f64, pub history: bool, pub short: f64 }
type Say = Box<dyn Fn(News) + Send + Sync>;
struct Shared { lib: Arc<Library>, site: Site, say: Say, rules: Mutex<Rules>, code: Mutex<Option<(String, Instant)>>, busy: AtomicUsize }
pub struct Pocket { s: Arc<Shared>, on: Mutex<Option<(u16, Arc<AtomicBool>)>> }

#[derive(Serialize)]
pub struct Phone { id: i64, name: String, at: i64, seen: i64 }
/// What goes in the square. `at` is the address alone, to show under it.
#[derive(Serialize)]
pub struct Invite { url: String, at: String, secs: u64 }

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }
fn now() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64) }
/// Something nobody could guess, in letters that can go anywhere.
fn secret(bytes: usize) -> Res<String> { let mut b = vec![0u8; bytes]; getrandom::fill(&mut b).map_err(say)?; Ok(hex(&b)) }
fn hex(b: &[u8]) -> String { b.iter().map(|b| format!("{b:02x}")).collect() }
fn print(key: &str) -> String { hex(&Sha256::digest(key.as_bytes())) }

pub fn prepare(db: &rusqlite::Connection) -> Res<()> { db.execute_batch("CREATE TABLE IF NOT EXISTS phones(id INTEGER PRIMARY KEY, name TEXT NOT NULL, print TEXT UNIQUE NOT NULL, at INT NOT NULL, seen INT NOT NULL);").map_err(say) }
impl Library {
    pub fn phones(&self) -> Res<Vec<Phone>> { let db = self.db(); let mut q = db.prepare("SELECT id,name,at,seen FROM phones ORDER BY at").map_err(say)?; q.query_map([], |r| Ok(Phone { id: r.get(0)?, name: r.get(1)?, at: r.get(2)?, seen: r.get(3)? })).map_err(say)?.collect::<Result<_, _>>().map_err(say) }
    pub fn drop_phone(&self, id: i64) -> Res<()> { self.db().execute("DELETE FROM phones WHERE id=?", [id]).map(drop).map_err(say) }
}

/// This PC's address on the network at home. Nothing's sent: it's only asked which way a message would go.
fn address() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.0.2.1:9").ok()?;
    match s.local_addr().ok()?.ip() { IpAddr::V4(a) if !a.is_loopback() && !a.is_unspecified() => Some(a), _ => None }
}

impl Pocket {
    pub fn new(lib: Arc<Library>, rules: Rules, site: Site, say: Say) -> Pocket { Pocket { s: Arc::new(Shared { lib, site, say, rules: Mutex::new(rules), code: Mutex::new(None), busy: AtomicUsize::new(0) }), on: Mutex::new(None) } }
    pub fn rules(&self, r: Rules) { *lock(&self.s.rules) = r }
    /// Starts or stops listening. Nothing happens if that's how it is already. A test run (see NOCTURNE_DATA) is only heard by this PC.
    pub fn set(&self, on: bool, port: u16) -> Res<()> { self.listen(on, port, if std::env::var_os("NOCTURNE_DATA").is_some() { Ipv4Addr::LOCALHOST } else { Ipv4Addr::UNSPECIFIED }) }
    fn listen(&self, on: bool, port: u16, at: Ipv4Addr) -> Res<()> {
        let mut had = lock(&self.on);
        if had.as_ref().map(|x| x.0) == on.then_some(port) { return Ok(()) }
        if let Some((port, stop)) = had.take() {
            stop.store(true, Relaxed);
            *lock(&self.s.code) = None;
            // It's waiting for somebody to call.
            let _ = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, port)), Duration::from_millis(300));
        }
        if !on { return Ok(()) }
        // The last one may take a moment to let go.
        let mut l = TcpListener::bind((at, port));
        for _ in 0..10 { if l.is_ok() { break } std::thread::sleep(Duration::from_millis(50)); l = TcpListener::bind((at, port)) }
        let l = l.map_err(|_| format!("another program is using port {port}"))?;
        let port = l.local_addr().map_err(say)?.port();
        let (s, stop) = (self.s.clone(), Arc::new(AtomicBool::new(false)));
        *had = Some((port, stop.clone()));
        std::thread::spawn(move || for c in l.incoming() {
            if stop.load(Relaxed) { return }
            let Ok(c) = c else { std::thread::sleep(Duration::from_millis(50)); continue };
            if s.busy.load(Relaxed) >= MOST { continue }
            s.busy.fetch_add(1, Relaxed);
            let (s, stop) = (s.clone(), stop.clone());
            std::thread::spawn(move || { let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| talk(&s, c, &stop))); s.busy.fetch_sub(1, Relaxed); });
        });
        Ok(())
    }
    /// A new code, which takes the place of the last one.
    pub fn invite(&self) -> Res<Invite> {
        let Some(port) = lock(&self.on).as_ref().map(|x| x.0) else { return Err("phone streaming is off".into()) };
        let at = format!("{}:{port}", address().ok_or("this PC isn’t on a network")?);
        let code = secret(16)?;
        // After the #, so a browser never sends it along with the address.
        let url = format!("http://{at}/#{code}");
        *lock(&self.s.code) = Some((code, Instant::now()));
        Ok(Invite { url, at, secs: FRESH.as_secs() })
    }
    pub fn uninvite(&self) { *lock(&self.s.code) = None }
}

struct Ask { way: String, path: String, head: HashMap<String, String>, body: Vec<u8> }
/// One request, or None if they've hung up or aren't making sense.
fn hear(c: &mut TcpStream, left: &mut Vec<u8>) -> Option<Ask> {
    let mut b = [0u8; 4096];
    let end = loop {
        if let Some(i) = left.windows(4).position(|w| w == b"\r\n\r\n") { break i }
        if left.len() > 16384 { return None }
        match c.read(&mut b) { Ok(n) if n > 0 => left.extend(&b[..n]), _ => return None }
    };
    let text = String::from_utf8(left[..end].to_vec()).ok()?;
    left.drain(..end + 4);
    let mut l = text.split("\r\n");
    let mut first = l.next()?.split(' ');
    let (way, path) = (first.next()?.to_string(), first.next()?.split('?').next()?.to_string());
    let head: HashMap<String, String> = l.filter_map(|x| x.split_once(':')).map(|(k, v)| (k.trim().to_lowercase(), v.trim().to_string())).collect();
    if head.contains_key("transfer-encoding") { return None }
    let n: usize = head.get("content-length").map_or(Some(0), |v| v.parse().ok())?;
    if n > 4096 { return None }
    while left.len() < n { match c.read(&mut b) { Ok(k) if k > 0 => left.extend(&b[..k]), _ => return None } }
    Some(Ask { way, path, head, body: left.drain(..n).collect() })
}
/// Only by number, by a name for this PC, or through Tailscale. Any other name is a web page trying to reach in through a browser.
fn known(host: &str) -> bool {
    let name = host.rsplit_once(':').map_or(host, |x| x.0).to_lowercase();
    name == "localhost" || name.parse::<Ipv4Addr>().is_ok() || name.ends_with(".ts.net") || std::env::var("COMPUTERNAME").is_ok_and(|n| { let n = n.to_lowercase(); name == n || name == format!("{n}.local") })
}

const SAFE: &str = "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nCross-Origin-Resource-Policy: same-origin\r\nContent-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; base-uri 'none'; form-action 'none'\r\n";
fn head(c: &mut TcpStream, code: &str, kind: &str, long: u64, more: &str) -> std::io::Result<()> { c.write_all(format!("HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {long}\r\n{SAFE}{more}\r\n").as_bytes()) }
fn give(c: &mut TcpStream, a: &Ask, code: &str, kind: &str, b: &[u8], more: &str) -> std::io::Result<()> { head(c, code, kind, b.len() as u64, more)?; if a.way != "HEAD" { c.write_all(b)? } Ok(()) }
fn no(c: &mut TcpStream, a: &Ask, code: &str) -> std::io::Result<()> { give(c, a, code, "text/plain", code.as_bytes(), "Cache-Control: no-store\r\n") }

fn talk(s: &Shared, mut c: TcpStream, stop: &AtomicBool) -> std::io::Result<()> {
    c.set_nodelay(true)?;
    c.set_read_timeout(Some(Duration::from_secs(40)))?;
    // A phone that's paused, or has enough for now, stops taking more. It asks again from where it was.
    c.set_write_timeout(Some(Duration::from_secs(90)))?;
    let mut left = vec![];
    while !stop.load(Relaxed) {
        let Some(a) = hear(&mut c, &mut left) else { break };
        if stop.load(Relaxed) { break }
        let close = a.head.get("connection").is_some_and(|v| v.eq_ignore_ascii_case("close"));
        answer(s, &mut c, &a, stop)?;
        if close { break }
    }
    Ok(())
}
fn answer(s: &Shared, c: &mut TcpStream, a: &Ask, stop: &AtomicBool) -> std::io::Result<()> {
    let host = a.head.get("host").map_or("", |h| h.as_str());
    if !known(host) { return no(c, a, "421 Misdirected Request") }
    let post = a.way == "POST";
    if !post && a.way != "GET" && a.way != "HEAD" { return no(c, a, "405 Method Not Allowed") }
    // Changes only come from our own page.
    if post && !a.head.get("origin").is_some_and(|o| o.split_once("://").is_some_and(|x| x.1.eq_ignore_ascii_case(host))) { return no(c, a, "403 Forbidden") }
    // The page itself has nothing private in it.
    if !post && (a.path == "/" || a.path.starts_with("/assets/")) {
        let (name, keep) = if a.path == "/" { ("phone.html", "no-cache") } else { (&a.path[1..], "public, max-age=31536000, immutable") };
        if name.contains("..") { return no(c, a, "404 Not Found") }
        return match (s.site)(name) { Some((b, kind)) => give(c, a, "200 OK", &kind, &b, &format!("Cache-Control: {keep}\r\n")), None => no(c, a, "404 Not Found") };
    }
    if post && a.path == "/pair" { return pair(s, c, a) }
    let key = a.head.get("cookie").and_then(|l| l.split(';').find_map(|x| x.trim().strip_prefix(COOKIE)?.strip_prefix('='))).unwrap_or("");
    let who: Option<(i64, String)> = if key.len() == 64 { s.lib.db().query_row("SELECT id,name FROM phones WHERE print=?", [print(key)], |r| Ok((r.get(0)?, r.get(1)?))).optional().unwrap_or(None) } else { None };
    let Some((me, name)) = who else { return no(c, a, "401 Unauthorized") };
    let id = |of: &str| a.path.strip_prefix(of).and_then(|x| x.parse::<i64>().ok());
    match (post, a.path.as_str()) {
        (false, "/api/shelf") => {
            let _ = s.lib.db().execute("UPDATE phones SET seen=?2 WHERE id=?1", params![me, now()]);
            let r = *lock(&s.rules);
            let look = s.lib.saved().ok().and_then(|mut k| k.remove("ui.phone-look")).unwrap_or_default();
            let (Ok(shelf), Ok(lists)) = (s.lib.shelf(r.short), s.lib.lists()) else { return no(c, a, "500 Internal Server Error") };
            let b = serde_json::to_vec(&json!({ "shelf": shelf, "lists": lists, "look": look, "part": r.part, "secs": r.secs })).unwrap_or_default();
            let mut z = flate2::write::GzEncoder::new(vec![], flate2::Compression::fast());
            z.write_all(&b)?;
            give(c, a, "200 OK", "application/json", &z.finish()?, "Content-Encoding: gzip\r\nCache-Control: no-store\r\n")
        }
        (false, p) if p.starts_with("/cover/") => {
            let n = &p[7..];
            let fine = n.strip_suffix("-128.jpg").or(n.strip_suffix("-640.jpg")).is_some_and(|x| !x.is_empty() && x.bytes().all(|b| b.is_ascii_alphanumeric()));
            match fine.then(|| std::fs::read(s.lib.covers.join(n)).ok()).flatten() { Some(b) => give(c, a, "200 OK", "image/jpeg", &b, "Cache-Control: private, max-age=31536000, immutable\r\n"), None => no(c, a, "404 Not Found") }
        }
        (false, _) => match id("/song/") { Some(id) => song(s, c, a, id, stop), None => no(c, a, "404 Not Found") },
        (true, "/api/here") => { stir(); no(c, a, "200 OK") }
        (true, "/api/heard") => {
            #[derive(Deserialize)] struct Heard { id: i64, secs: f64, done: bool }
            let Ok(h) = serde_json::from_slice::<Heard>(&a.body) else { return no(c, a, "400 Bad Request") };
            let Some(mut w) = (h.id < EPISODE).then(|| s.lib.what(h.id)).flatten() else { return no(c, a, "404 Not Found") };
            let secs = if h.secs.is_finite() { h.secs.clamp(0.0, w.length.max(1.0) * 3.0) } else { 0.0 };
            if lock(&s.rules).history { w.source = name; let mut e = Ear::new(s.lib.clone()); e.start(Some(w)); if h.done { e.done(secs) } else { e.more(secs) } }
            if h.done && s.lib.played(h.id).is_ok() { (s.say)(News::Played(h.id)) }
            no(c, a, "200 OK")
        }
        (true, "/api/love") => {
            #[derive(Deserialize)] struct Love { id: i64, on: bool }
            let Ok(l) = serde_json::from_slice::<Love>(&a.body) else { return no(c, a, "400 Bad Request") };
            if s.lib.love(&[l.id], l.on).is_err() { return no(c, a, "500 Internal Server Error") }
            (s.say)(News::Loved(l.id, l.on));
            no(c, a, "200 OK")
        }
        _ => no(c, a, "404 Not Found"),
    }
}
fn pair(s: &Shared, c: &mut TcpStream, a: &Ask) -> std::io::Result<()> {
    let said = String::from_utf8_lossy(&a.body).trim().to_string();
    // Right or not, comparing takes as long: it's the fingerprints that are compared.
    let good = { let mut code = lock(&s.code); let ok = code.as_ref().is_some_and(|(k, at)| at.elapsed() < FRESH && print(k) == print(&said)); if ok { *code = None } ok };
    if !good { return no(c, a, "403 Forbidden") }
    let agent = a.head.get("user-agent").map_or("", |x| x.as_str());
    let name = if agent.contains("iPhone") { "iPhone" } else if agent.contains("iPad") { "iPad" } else if agent.contains("Android") { if agent.contains("Mobile") { "Android phone" } else { "Android tablet" } } else { "Browser" };
    let Ok(key) = secret(32) else { return no(c, a, "500 Internal Server Error") };
    if s.lib.db().execute("INSERT INTO phones(name,print,at,seen) VALUES(?1,?2,?3,?3)", params![name, print(&key), now()]).is_err() { return no(c, a, "500 Internal Server Error") }
    (s.say)(News::Paired);
    give(c, a, "200 OK", "text/plain", b"paired", &format!("Cache-Control: no-store\r\nSet-Cookie: {COOKIE}={key}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Strict\r\n"))
}
/// Puts off the PC going to sleep, the way moving the mouse does. The screen can still go dark.
fn stir() { use windows::Win32::System::Power::{ES_SYSTEM_REQUIRED, SetThreadExecutionState}; unsafe { SetThreadExecutionState(ES_SYSTEM_REQUIRED) }; }

/// Which part was asked for: from, and up to but not including. None if it makes no sense.
fn part(ask: Option<&String>, all: u64) -> Option<Option<(u64, u64)>> {
    let Some(r) = ask.and_then(|r| r.strip_prefix("bytes=")).filter(|r| !r.contains(',')) else { return Some(None) };
    let (a, b) = r.split_once('-')?;
    let (from, to) = match (a.trim(), b.trim()) { ("", n) => (all.saturating_sub(n.parse().ok()?), all), (n, "") => (n.parse().ok()?, all), (n, m) => (n.parse().ok()?, m.parse::<u64>().ok()?.saturating_add(1).min(all)) };
    (from < to).then_some(Some((from, to)))
}
/// What phones can play as it is. Everything else is unpacked here and sent as WAV, which is just as good and only bigger.
fn plays(path: &Path) -> Option<&'static str> {
    let x = path.extension()?.to_str()?.to_lowercase();
    Some(match x.as_str() {
        "flac" => "audio/flac", "mp3" => "audio/mpeg", "ogg" | "oga" | "opus" => "audio/ogg", "wav" => "audio/wav", "aac" => "audio/aac",
        // ALAC hides in the same kind of file as AAC, and Android's browser doesn't know it. It says so near the start or the end.
        "m4a" | "m4b" | "mp4" => { let mut f = File::open(path).ok()?; let long = f.metadata().ok()?.len(); let mut b = vec![]; Read::by_ref(&mut f).take(1 << 20).read_to_end(&mut b).ok()?; if long > 1 << 20 { f.seek(SeekFrom::Start(long.saturating_sub(4 << 20).max(1 << 20))).ok()?; f.read_to_end(&mut b).ok()?; } if b.windows(8).any(|w| w == b"stsd\0\0\0\0") && !b.windows(4).any(|w| w == b"alac") { "audio/mp4" } else { return None } }
        _ => return None,
    })
}
fn song(s: &Shared, c: &mut TcpStream, a: &Ask, id: i64, stop: &AtomicBool) -> std::io::Result<()> {
    let Some(path) = (id < EPISODE).then(|| s.lib.path(id).ok()).flatten() else { return no(c, a, "404 Not Found") };
    stir();
    let Some(kind) = plays(&path) else { return unpacked(s, c, a, id, &path, stop) };
    let Ok(mut f) = File::open(&path) else { return no(c, a, "404 Not Found") };
    let all = f.metadata()?.len();
    let Some((from, to)) = begin(c, a, kind, all)? else { return Ok(()) };
    f.seek(SeekFrom::Start(from))?;
    let (mut b, mut left) = (vec![0u8; 65536], to - from);
    while left > 0 && !stop.load(Relaxed) { let n = f.read(&mut b[..left.min(65536) as usize])?; if n == 0 { break } c.write_all(&b[..n])?; left -= n as u64 }
    whole(left)
}
/// Sends the top of an answer, and says which part has to follow, if any does.
fn begin(c: &mut TcpStream, a: &Ask, kind: &str, all: u64) -> std::io::Result<Option<(u64, u64)>> {
    const KEEP: &str = "Accept-Ranges: bytes\r\nCache-Control: private, no-cache\r\n";
    let Some(p) = part(a.head.get("range"), all) else { give(c, a, "416 Range Not Satisfiable", "text/plain", b"", &format!("Content-Range: bytes */{all}\r\n"))?; return Ok(None) };
    let (from, to) = p.unwrap_or((0, all));
    if p.is_some() { head(c, "206 Partial Content", kind, to - from, &format!("{KEEP}Content-Range: bytes {from}-{}/{all}\r\n", to - 1))? } else { head(c, "200 OK", kind, all, KEEP)? }
    Ok((a.way != "HEAD").then_some((from, to)))
}
/// An answer that came up short can't be followed by another on the same line.
fn whole(left: u64) -> std::io::Result<()> { if left == 0 { Ok(()) } else { Err(std::io::ErrorKind::UnexpectedEof.into()) } }

fn wav(rate: u32, ch: usize, bytes: u32) -> Vec<u8> {
    let (ch, size) = (ch as u16, bytes.saturating_add(36));
    let mut h = b"RIFF".to_vec();
    h.extend(size.to_le_bytes()); h.extend(b"WAVEfmt "); h.extend(16u32.to_le_bytes()); h.extend(1u16.to_le_bytes()); h.extend(ch.to_le_bytes()); h.extend(rate.to_le_bytes());
    h.extend((rate * ch as u32 * 2).to_le_bytes()); h.extend((ch * 2).to_le_bytes()); h.extend(16u16.to_le_bytes()); h.extend(b"data"); h.extend(bytes.to_le_bytes()); h
}
/// Unpacks a song as it goes out. Its length has to be said first, so it goes by the library, and any difference at the very end is silence.
fn unpacked(s: &Shared, c: &mut TcpStream, a: &Ask, id: i64, path: &Path, stop: &AtomicBool) -> std::io::Result<()> {
    let (Ok(mut src), Some(secs)) = (Source::open(path), s.lib.length(id).filter(|l| *l > 0.0)) else { return no(c, a, "404 Not Found") };
    let block = src.ch as u64 * 2;
    let data = ((secs * src.rate as f64).round() as u64 * block).min(u32::MAX as u64 - 64) / block * block;
    let Some((from, to)) = begin(c, a, "audio/wav", data + 44)? else { return Ok(()) };
    let mut left = to - from;
    if from < 44 { let h = wav(src.rate, src.ch, data as u32); let h = &h[from as usize..to.min(44) as usize]; c.write_all(h)?; left -= h.len() as u64 }
    let at = from.saturating_sub(44);
    if at >= block && src.seek((at / block) as f64 / src.rate as f64).is_err() { return whole(left) }
    let (mut skip, mut out) = ((at % block) as usize, vec![]);
    while left > 0 && !stop.load(Relaxed) {
        let Ok(Some(x)) = src.next() else { break };
        out.clear();
        out.extend(x.iter().flat_map(|v| ((v * 32767.0).round().clamp(-32768.0, 32767.0) as i16).to_le_bytes()));
        let n = (out.len() - skip.min(out.len())).min(left as usize);
        c.write_all(&out[out.len().min(skip)..][..n])?;
        skip = skip.saturating_sub(out.len()); left -= n as u64;
    }
    while left > 0 && !stop.load(Relaxed) { let n = left.min(4096); c.write_all(&[0u8; 4096][..n as usize])?; left -= n }
    whole(left)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{path::PathBuf, sync::mpsc::{Receiver, channel}};
    struct Rig { p: Pocket, lib: Arc<Library>, port: u16, music: PathBuf, dir: PathBuf, news: Receiver<String> }
    fn rig(name: &str, files: &[&str]) -> Rig {
        let dir = crate::tests_dir().join(format!("nocturne-pocket-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let music = dir.join("music");
        std::fs::create_dir_all(&music).unwrap();
        for f in files { std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(f), music.join(f)).unwrap(); }
        let lib = Arc::new(Library::open(&dir.join("data")).unwrap());
        lib.add_folder(music.to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let (tx, news) = channel();
        let tx = Mutex::new(tx);
        let p = Pocket::new(lib.clone(), Rules { part: 0.5, secs: 240.0, history: true, short: 0.0 }, Box::new(|n| (n == "phone.html").then(|| (b"page".to_vec(), "text/html".into()))), Box::new(move |n| { let _ = lock(&tx).send(match n { News::Paired => "paired".into(), News::Played(i) => format!("played {i}"), News::Loved(i, on) => format!("loved {i} {on}") }); }));
        // Only this PC can reach it, so Windows has nothing to ask about.
        p.listen(true, 0, Ipv4Addr::LOCALHOST).unwrap();
        let port = lock(&p.on).as_ref().unwrap().0;
        Rig { p, lib, port, music, dir, news }
    }
    impl Rig {
        fn ask(&self, way: &str, path: &str, more: &str, body: &str) -> (u16, String, Vec<u8>) {
            let mut c = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
            let host = if more.contains("Host:") { String::new() } else { format!("Host: 127.0.0.1:{}\r\n", self.port) };
            write!(c, "{way} {path} HTTP/1.1\r\n{host}{more}Content-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            let mut b = vec![]; let _ = c.read_to_end(&mut b);
            let i = b.windows(4).position(|w| w == b"\r\n\r\n").unwrap_or(b.len().saturating_sub(4));
            let h = String::from_utf8_lossy(&b[..i]).into_owned();
            (h.split(' ').nth(1).and_then(|x| x.parse().ok()).unwrap_or(0), h, b[(i + 4).min(b.len())..].to_vec())
        }
        fn home(&self) -> String { format!("Origin: http://127.0.0.1:{}\r\n", self.port) }
        fn code(&self) -> String { let c = secret(16).unwrap(); *lock(&self.p.s.code) = Some((c.clone(), Instant::now())); c }
        fn pair(&self) -> String { let (n, h, _) = self.ask("POST", "/pair", &(self.home() + "User-Agent: X (Linux; Android 10; K) Mobile\r\n"), &self.code()); assert_eq!(n, 200); assert!(h.contains("HttpOnly; SameSite=Strict")); format!("Cookie: a=b; nocturne={}\r\n", h.split("nocturne=").nth(1).unwrap().split(';').next().unwrap()) }
        fn end(self) { self.p.set(false, 0).unwrap(); let dir = self.dir.clone(); drop(self); let _ = std::fs::remove_dir_all(dir); }
    }
    #[test]
    fn pocket_only_answers_phones_that_were_paired() {
        let r = rig("pair", &["tagged.flac"]);
        assert_eq!(r.ask("GET", "/", "", "").2, b"page");
        for p in ["/api/shelf", "/song/1", "/cover/a-128.jpg"] { assert_eq!(r.ask("GET", p, "", "").0, 401); assert_eq!(r.ask("GET", p, &format!("Cookie: nocturne={}\r\n", "0".repeat(64)), "").0, 401) }
        // The wrong code, a page somewhere else, one that's been used, and one that's too old.
        assert_eq!(r.ask("POST", "/pair", &r.home(), "nope").0, 403);
        assert_eq!(r.ask("POST", "/pair", &r.home(), "").0, 403);
        let code = r.code();
        assert_eq!(r.ask("POST", "/pair", "Origin: http://evil.example\r\n", &code).0, 403);
        assert_eq!(r.ask("POST", "/pair", "", &code).0, 403);
        assert_eq!((r.ask("POST", "/pair", &r.home(), &code).0, r.ask("POST", "/pair", &r.home(), &code).0), (200, 403));
        if let Some(old) = Instant::now().checked_sub(FRESH) { *lock(&r.p.s.code) = Some(("old".into(), old)); assert_eq!(r.ask("POST", "/pair", &r.home(), "old").0, 403); }
        // A name that isn't ours, which is how a web page would try to get in.
        assert_eq!(r.ask("GET", "/", "Host: evil.example\r\n", "").0, 421);
        let me = r.pair();
        assert_eq!(r.ask("GET", "/api/shelf", &me, "").0, 200);
        assert_eq!(r.ask("GET", "/cover/..%2f..%2flibrary-128.jpg", &me, "").0, 404);
        assert_eq!(r.ask("GET", "/cover/../library.db", &me, "").0, 404);
        assert_eq!(r.ask("GET", "/assets/../../x", "", "").0, 404);
        assert_eq!(r.ask("POST", "/api/love", &me, "{\"id\":1,\"on\":true}").0, 403);
        let l = r.lib.phones().unwrap();
        assert_eq!((l.len(), l[1].name.as_str(), r.news.recv().unwrap().as_str()), (2, "Android phone", "paired"));
        // Nothing here could be used to get in: only fingerprints are kept.
        let kept: String = r.lib.db().query_row("SELECT print FROM phones WHERE id=?", [l[1].id], |x| x.get(0)).unwrap();
        assert!(!me.contains(&kept));
        r.lib.drop_phone(l[1].id).unwrap();
        assert_eq!(r.ask("GET", "/api/shelf", &me, "").0, 401);
        r.end();
    }
    #[test]
    fn pocket_sends_songs_whole_and_in_parts() {
        let r = rig("songs", &["whole.flac", "whole.wv", "whole.m4a"]);
        let me = r.pair();
        let id = |f: &str| r.lib.find(&r.music.join(f)).unwrap();
        let file = std::fs::read(r.music.join("whole.flac")).unwrap();
        let (n, h, b) = r.ask("GET", &format!("/song/{}", id("whole.flac")), &me, "");
        assert!(n == 200 && h.contains("audio/flac") && b == file);
        let (n, h, b) = r.ask("GET", &format!("/song/{}", id("whole.flac")), &format!("{me}Range: bytes=100-199\r\n"), "");
        assert!(n == 206 && h.contains(&format!("bytes 100-199/{}", file.len())) && b == file[100..200]);
        assert_eq!(r.ask("GET", &format!("/song/{}", id("whole.flac")), &format!("{me}Range: bytes=99999999-\r\n"), "").0, 416);
        // One that a phone can't play, unpacked, and the same bytes again from the middle.
        let wv = format!("/song/{}", id("whole.wv"));
        let (n, h, all) = r.ask("GET", &wv, &me, "");
        assert!(n == 200 && h.contains("audio/wav") && all.starts_with(b"RIFF"));
        assert_eq!(u32::from_le_bytes(all[40..44].try_into().unwrap()) as usize, all.len() - 44);
        let (n, _, some) = r.ask("GET", &wv, &format!("{me}Range: bytes=40001-\r\n"), "");
        assert!(n == 206 && some == all[40001..], "{} {}", some.len(), all.len());
        let mut src = Source::open(&r.music.join("whole.wv")).unwrap(); let first = src.next().unwrap().unwrap();
        let sent: Vec<i16> = all[44..].as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes(*b)).collect();
        assert!(first.iter().zip(&sent).all(|(a, b)| (a * 32767.0 - *b as f32).abs() < 1.0));
        assert!(r.ask("HEAD", &wv, &me, "").2.is_empty());
        assert_eq!((r.ask("GET", "/song/999", &me, "").0, r.ask("GET", &format!("/song/{}", EPISODE + 1), &me, "").0), (404, 404));
        r.end();
    }
    /// For trying the page in a browser on this PC: `npm run build`, then run this with NOCTURNE_LOOK set to a file for the code to go in.
    #[test]
    #[ignore = "stays open for twenty minutes, or until the file's gone"]
    fn pocket_by_hand() {
        let note = PathBuf::from(std::env::var("NOCTURNE_LOOK").unwrap());
        let r = rig("hand", &["whole.flac", "whole.wv", "whole.m4a", "whole.mp3", "whole.opus", "whole.ape", "tagged.flac"]);
        r.p.set(false, 0).unwrap();
        let dist = Path::new(env!("CARGO_MANIFEST_DIR")).join("../dist");
        let kind = |n: &str| match n.rsplit('.').next() { Some("html") => "text/html", Some("js") => "text/javascript", Some("css") => "text/css", Some("png") => "image/png", _ => "application/octet-stream" }.to_string();
        let p = Pocket::new(r.lib.clone(), Rules { part: 0.5, secs: 240.0, history: true, short: 0.0 }, Box::new(move |n| std::fs::read(dist.join(n)).ok().map(|b| (b, kind(n)))), Box::new(|_| {}));
        p.listen(true, 4775, Ipv4Addr::LOCALHOST).unwrap();
        let code = secret(16).unwrap(); *lock(&p.s.code) = Some((code.clone(), Instant::now()));
        std::fs::write(&note, format!("http://127.0.0.1:4775/#{code}")).unwrap();
        for _ in 0..1200 { if !note.exists() { break } std::thread::sleep(Duration::from_secs(1)) }
        p.set(false, 0).unwrap();
        r.end();
    }
    #[test]
    fn pocket_counts_what_was_heard() {
        let r = rig("heard", &["whole.flac"]);
        let me = r.pair() + &r.home(); r.news.recv().unwrap();
        let id = r.lib.find(&r.music.join("whole.flac")).unwrap();
        assert_eq!(r.ask("POST", "/api/heard", &me, &format!("{{\"id\":{id},\"secs\":9.0,\"done\":true}}")).0, 200);
        assert_eq!(r.news.recv().unwrap(), format!("played {id}"));
        assert_eq!(r.ask("POST", "/api/love", &me, &format!("{{\"id\":{id},\"on\":true}}")).0, 200);
        assert_eq!(r.ask("POST", "/api/heard", &me, "what").0, 400);
        let (plays, love, source): (i64, bool, String) = r.lib.db().query_row("SELECT plays,love,(SELECT source FROM heard) FROM tracks WHERE id=?", [id], |x| Ok((x.get(0)?, x.get(1)?, x.get(2)?))).unwrap();
        assert_eq!((plays, love, source.as_str()), (1, true, "Android phone"));
        // Switched off, nobody answers.
        let port = r.port; r.p.set(false, 0).unwrap();
        std::thread::sleep(Duration::from_millis(100));
        assert!(TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, port)), Duration::from_millis(400)).is_err());
        r.end();
    }
}
