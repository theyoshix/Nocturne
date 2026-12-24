//! Getting a station's stream over the network. It's a small HTTP reader of its own, for two reasons: older stations answer "ICY 200 OK",
//! which ordinary ones turn away, and hanging up has to work at once, even in the middle of waiting for more. Podcast episodes come down the
//! same way, for the second reason.
use std::{io::{self, BufRead, BufReader, Read, Write}, net::{Shutdown, TcpStream, ToSocketAddrs}, sync::{Arc, Mutex, OnceLock, atomic::{AtomicBool, Ordering::Relaxed}}, time::Duration};
use url::Url;

pub const NAME: &str = concat!("Nocturne/", env!("CARGO_PKG_VERSION"));
/// How long to wait for a connection, and then for each next bit of sound. A station that's quiet for longer than this has gone.
const CONNECT: Duration = Duration::from_secs(6);
const QUIET: Duration = Duration::from_secs(10);

/// What went wrong, and whether trying again could help.
#[derive(Debug, Clone)]
pub struct Fail { pub say: String, pub never: bool }
impl Fail {
    pub fn never(s: impl Into<String>) -> Fail { Fail { say: s.into(), never: true } }
    pub fn lost(s: impl Into<String>) -> Fail { Fail { say: s.into(), never: false } }
}
impl From<io::Error> for Fail {
    fn from(e: io::Error) -> Fail { Fail::lost(match e.kind() { io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => "the station went quiet", _ => "the connection was lost" }) }
}

/// Lets whoever's listening hang up from another thread.
#[derive(Default)]
pub struct Line { cut: AtomicBool, wire: Mutex<Option<Arc<TcpStream>>> }
impl Line {
    pub fn cut(&self) {
        self.cut.store(true, Relaxed);
        if let Some(s) = self.wire.lock().unwrap_or_else(|e| e.into_inner()).take() { let _ = s.shutdown(Shutdown::Both); }
    }
    pub fn is_cut(&self) -> bool { self.cut.load(Relaxed) }
}

/// Readers further along have to be shareable, which a secure connection by itself isn't.
pub struct Solo(Mutex<Box<dyn Read + Send>>);
impl Solo { pub fn new(r: impl Read + Send + 'static) -> Solo { Solo(Mutex::new(Box::new(r))) } }
impl Read for Solo { fn read(&mut self, b: &mut [u8]) -> io::Result<usize> { self.0.get_mut().unwrap_or_else(|e| e.into_inner()).read(b) } }

pub struct Reply { pub url: Url, pub code: u16, heads: Vec<(String, String)>, pub body: Solo, /** It says how long it is, so it's a file rather than a station. */ pub whole: bool }
impl Reply { pub fn head(&self, k: &str) -> Option<&str> { self.heads.iter().find(|h| h.0 == k).map(|h| h.1.as_str()).filter(|v| !v.is_empty()) } }

pub fn address(s: &str) -> Result<Url, Fail> {
    let s = s.trim();
    let u = Url::parse(s).or_else(|e| if s.contains("://") { Err(e) } else { Url::parse(&format!("http://{s}")) }).map_err(|_| Fail::never("that isn’t an address"))?;
    if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none() { return Err(Fail::never("only addresses that start with http or https work")) }
    Ok(u)
}

fn tls() -> Result<&'static native_tls::TlsConnector, Fail> {
    static T: OnceLock<Option<native_tls::TlsConnector>> = OnceLock::new();
    T.get_or_init(|| native_tls::TlsConnector::new().ok()).as_ref().ok_or_else(|| Fail::lost("Windows couldn’t set up a safe connection"))
}

fn dial(u: &Url, line: &Line) -> Result<Box<dyn Wire>, Fail> {
    let (host, port) = (u.host_str().unwrap_or("").trim_matches(['[', ']']), u.port_or_known_default().unwrap_or(80));
    let mut to: Vec<_> = (host, port).to_socket_addrs().map_err(|_| Fail::lost("its address couldn’t be found. Is this PC online?"))?.collect();
    // Plenty of homes have half-working IPv6, and plenty of stations too.
    to.sort_by_key(|a| a.is_ipv6());
    let mut got = None;
    for a in to.iter().take(4) {
        if line.is_cut() { return Err(Fail::lost("stopped")) }
        if let Ok(s) = TcpStream::connect_timeout(a, CONNECT) { got = Some(s); break }
    }
    let s = got.ok_or_else(|| Fail::lost("it didn’t answer"))?;
    let _ = (s.set_read_timeout(Some(QUIET)), s.set_write_timeout(Some(QUIET)), s.set_nodelay(true));
    let s = Arc::new(s);
    *line.wire.lock().unwrap_or_else(|e| e.into_inner()) = Some(s.clone());
    let s = Tie(s);
    // Hung up while this was dialling: the line above came too late to be cut by it.
    if line.is_cut() { line.cut(); return Err(Fail::lost("stopped")) }
    if u.scheme() == "http" { return Ok(Box::new(s)) }
    Ok(Box::new(tls()?.connect(host, s).map_err(|_| Fail::lost("it couldn’t prove it’s who it says it is, so the connection isn’t safe"))?))
}
/// The connection, held by whoever's reading and by the `Line` that can cut it. It has to be the same one, not a `try_clone`: a copy made
/// right after connecting can be left thinking it never connected, and then Windows won't let it hang up.
struct Tie(Arc<TcpStream>);
impl Read for Tie { fn read(&mut self, b: &mut [u8]) -> io::Result<usize> { (&*self.0).read(b) } }
impl Write for Tie {
    fn write(&mut self, b: &[u8]) -> io::Result<usize> { (&*self.0).write(b) }
    fn flush(&mut self) -> io::Result<()> { (&*self.0).flush() }
}
trait Wire: Read + Write + Send {}
impl<T: Read + Write + Send> Wire for T {}

/// Asks a station for its sound.
pub fn get(url: &Url, line: &Line) -> Result<Reply, Fail> {
    let r = ask(url, line, "Icy-MetaData: 1\r\n")?;
    match r.code {
        200 | 206 => Ok(r),
        401 | 403 => Err(Fail::never("the station turned Nocturne away. Some only play in their own country or app")),
        404 | 410 => Err(Fail::never("there’s no station at that address any more")),
        429 | 500..=599 => Err(Fail::lost("the station is full, or having trouble")),
        n => Err(Fail::never(format!("the station wouldn’t play ({n})"))),
    }
}

/// Asks for an address, following it wherever it points. `more` is any extra lines to send, and what the answer's worth is up to the asker.
/// Podcasts go through a chain of places that count downloads, so it's patient.
pub fn ask(url: &Url, line: &Line, more: &str) -> Result<Reply, Fail> {
    let mut u = url.clone();
    for _ in 0..12 {
        let mut c = dial(&u, line)?;
        let host = u.host_str().unwrap_or("").to_string() + &u.port().map_or(String::new(), |p| format!(":{p}"));
        let path = u.path().to_string() + &u.query().map_or(String::new(), |q| format!("?{q}"));
        // All at once: SHOUTcast only looks at the first piece that arrives.
        let ask = format!("GET {path} HTTP/1.1\r\nHost: {host}\r\nUser-Agent: {NAME}\r\nAccept: */*\r\n{more}Connection: close\r\n\r\n");
        c.write_all(ask.as_bytes())?;
        c.flush()?;
        let mut r = BufReader::with_capacity(16 << 10, c);
        let first = row(&mut r)?;
        let code: u16 = first.split_whitespace().nth(1).and_then(|c| c.parse().ok()).filter(|_| first.starts_with("HTTP/") || first.starts_with("ICY")).ok_or_else(|| Fail::lost("it sent something that isn’t a station"))?;
        let mut heads = vec![];
        loop {
            let l = row(&mut r)?;
            if l.is_empty() { break }
            if heads.len() > 100 { return Err(Fail::never("it sent something that isn’t a station")) }
            if let Some((k, v)) = l.split_once(':') { heads.push((k.trim().to_ascii_lowercase(), v.trim().to_string())) }
        }
        let find = |k: &str| heads.iter().find(|h: &&(String, String)| h.0 == k).map(|h| h.1.clone());
        if matches!(code, 301 | 302 | 303 | 307 | 308) { u = find("location").and_then(|l| u.join(&l).ok()).filter(|u| matches!(u.scheme(), "http" | "https")).ok_or_else(|| Fail::never("it points somewhere else, but doesn’t say where"))?; continue }
        let long = find("content-length").and_then(|l| l.parse::<u64>().ok());
        let parts = find("transfer-encoding").is_some_and(|t| t.to_ascii_lowercase().contains("chunked"));
        // Some stations give a made-up length of a few gigabytes, for players that insist on one.
        let whole = !parts && long.is_some_and(|n| n < 2_000_000_000);
        let body = if parts { Solo::new(Parts { r, left: 0, first: true }) } else if let Some(n) = long.filter(|_| whole) { Solo::new(r.take(n)) } else { Solo::new(r) };
        return Ok(Reply { url: u, code, heads, body, whole });
    }
    Err(Fail::never("its address goes round in circles"))
}

/// One line of the reply's top part. Old stations write names in whatever letters they please.
fn row(r: &mut impl BufRead) -> Result<String, Fail> {
    let mut b = vec![];
    r.take(16 << 10).read_until(b'\n', &mut b)?;
    if b.last() != Some(&b'\n') { return Err(Fail::lost(if b.is_empty() { "the station hung up" } else { "it sent something that isn’t a station" })) }
    while b.last().is_some_and(|c| matches!(c, b'\r' | b'\n')) { b.pop(); }
    Ok(letters(&b))
}

/// Text that's nearly always UTF-8, and otherwise the old Western letters.
pub fn letters(b: &[u8]) -> String {
    const HIGH: [char; 32] = ['€', ' ', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', ' ', 'Ž', ' ', ' ', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', ' ', 'ž', 'Ÿ'];
    std::str::from_utf8(b).map_or_else(|_| b.iter().map(|&c| if (0x80..0xa0).contains(&c) { HIGH[c as usize - 0x80] } else { c as char }).collect(), String::from)
}

/// A reply that comes in pieces, each with its length in front.
struct Parts<R> { r: R, left: u64, first: bool }
impl<R: BufRead> Read for Parts<R> {
    fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
        if self.left == 0 {
            let l = |r: &mut R| -> io::Result<String> { let mut s = vec![]; r.take(256).read_until(b'\n', &mut s)?; Ok(letters(&s).trim().to_string()) };
            if !std::mem::take(&mut self.first) { l(&mut self.r)?; }
            let n = l(&mut self.r)?;
            self.left = u64::from_str_radix(n.split(';').next().unwrap_or("").trim(), 16).map_err(|_| io::ErrorKind::UnexpectedEof)?;
            if self.left == 0 { self.first = true; return Ok(0) }
        }
        let n = b.len().min(self.left.min(1 << 20) as usize);
        let n = self.r.read(&mut b[..n])?;
        if n == 0 { return Err(io::ErrorKind::UnexpectedEof.into()) }
        self.left -= n as u64;
        Ok(n)
    }
}

/// The name of the song that's on, as last sent.
pub type Names = Arc<Mutex<Option<String>>>;
pub fn call(n: &Names, s: String) { *n.lock().unwrap_or_else(|e| e.into_inner()) = Some(s) }

/// Takes out the song names that stations mix in with the sound, one every so many bytes.
pub struct Icy<R> { r: R, every: usize, left: usize, names: Names }
impl<R: Read> Icy<R> { pub fn new(r: R, every: usize, names: Names) -> Icy<R> { Icy { r, every, left: every, names } } }
impl<R: Read> Read for Icy<R> {
    fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
        if self.every == 0 { return self.r.read(b) }
        if self.left == 0 {
            let mut n = [0];
            self.r.read_exact(&mut n)?;
            let mut m = vec![0; n[0] as usize * 16];
            self.r.read_exact(&mut m)?;
            if let Some(s) = title(&letters(&m)) { call(&self.names, s) }
            self.left = self.every;
        }
        let n = b.len().min(self.left);
        let n = self.r.read(&mut b[..n])?;
        self.left -= n;
        Ok(n)
    }
}

/// The song's name out of "StreamTitle='…';StreamUrl='…';". Names have quotes and semicolons of their own.
pub fn title(m: &str) -> Option<String> {
    let m = m.trim_end_matches('\0');
    let s = &m[m.find("StreamTitle='")? + 13..];
    // It ends where the next KEY=' begins.
    let end = s.match_indices("';").map(|m| m.0).find(|&i| { let r = &s[i + 2..]; r.is_empty() || r.find("='").is_some_and(|k| k > 0 && r[..k].bytes().all(|c| c.is_ascii_alphanumeric())) });
    let s = &s[..end.or_else(|| s.rfind("';")).or_else(|| s.rfind('\'')).unwrap_or(s.len())];
    Some(tidy(s))
}
/// A name fit to show. Empty when it says nothing.
pub fn tidy(s: &str) -> String {
    let mut s = s.to_string();
    // One big chain of stations sends its advertising codes along: Artist - text="Title" song_spot="M" …
    if let Some(i) = s.find("text=\"") { let (a, b) = (s[..i].to_string(), &s[i + 6..]); s = a + b.split('"').next().unwrap_or("") }
    for (a, b) in [("&amp;", "&"), ("&apos;", "’"), ("&#39;", "’"), ("&#039;", "’"), ("&quot;", "\""), ("&lt;", "<"), ("&gt;", ">")] { if s.contains(a) { s = s.replace(a, b) } }
    let s: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
    let s = s.trim_matches(|c: char| c == '-' || c == '–' || c == '~' || c == '|' || c.is_whitespace());
    if !s.chars().any(char::is_alphanumeric) || s.starts_with("http") || s.starts_with('{') { return String::new() }
    s.chars().take(300).collect()
}

/// Station addresses inside a playlist file: .m3u, .pls, or the .asx that Windows Media Player used.
pub fn listed(text: &str, from: &Url) -> Vec<Url> {
    let quoted = text.split(['"', '\'']).filter(|s| s.trim_start().starts_with("http"));
    let l: Vec<&str> = if text.to_ascii_lowercase().contains("<asx") { quoted.collect() } else {
        text.lines().map(str::trim).filter_map(|l| if let Some((k, v)) = l.split_once('=') && k.to_ascii_lowercase().starts_with("file") { Some(v.trim()) } else { (!l.is_empty() && !l.starts_with(['#', '[', '<']) && (l.contains("://") || l.starts_with('/') || !l.contains([' ', '=']))).then_some(l) }).collect()
    };
    l.into_iter().filter_map(|l| from.join(l.trim()).ok()).filter(|u| matches!(u.scheme(), "http" | "https")).take(20).collect()
}
