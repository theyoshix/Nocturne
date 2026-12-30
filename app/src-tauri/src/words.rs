//! Lyrics: the ones that came with a song, and the ones looked up on LRCLIB (https://lrclib.net/docs) and kept in the library.
//! Nothing here goes online unless `ui.lookup` is switched on. Music files are never written to.
use crate::library::{Library, Line, now, own_words, timed};
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use std::{sync::Mutex, time::{Duration, Instant}};

type Res<T> = Result<T, String>;
fn say(e: impl std::fmt::Display) -> String { e.to_string() }

/// `from` is where the lines came from (`file`, `web`), or why there aren't any: `instrumental`, `missing` (LRCLIB hasn't got it),
/// `hidden` (you took them away), `untagged` (there's no telling what song it is), `unknown` (nobody's looked yet).
#[derive(Serialize)]
/// `shift` is how much later than written you've said they should be. `more`: found before Nocturne knew about word timing, so worth
/// asking for again.
pub struct Words { pub lines: Vec<Line>, pub from: &'static str, shift: f64, more: bool }
impl Words { fn of(from: &'static str, lines: Vec<Line>) -> Words { Words { lines, from, shift: 0.0, more: false } } fn none(from: &'static str) -> Words { Words::of(from, vec![]) }
    /// From when to when there's singing, if it's known. Where a line ends is mostly a guess.
    pub fn sung(&self) -> Vec<(f64, f64)> { let l: Vec<_> = self.lines.iter().filter_map(|l| l.at.map(|at| (at, l))).collect(); l.iter().enumerate().map(|(i, (at, line))| (at + self.shift, if line.text.trim().is_empty() { *at } else { line.end.unwrap_or(at + 7.0).min(at + 7.0).min(l.get(i + 1).map_or(f64::MAX, |n| n.0)) } + self.shift)).collect() }
}

/// One song on LRCLIB.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record { id: i64, track_name: Option<String>, artist_name: Option<String>, album_name: Option<String>, #[serde(default)] duration: Option<f64>, #[serde(default)] instrumental: bool, plain_lyrics: Option<String>, synced_lyrics: Option<String>, #[serde(default)] has_word_sync: bool, lyricsfile: Option<String> }
impl Record {
    /// Swaps line timing for word timing, if it has any that can be read.
    fn unpack(mut self) -> Record {
        let by_word = self.lyricsfile.take().filter(|_| self.has_word_sync).and_then(|y| by_word(&y));
        self.has_word_sync = by_word.is_some();
        if by_word.is_some() { self.synced_lyrics = by_word }
        self
    }
    fn timed(&self) -> bool { self.synced_lyrics.as_ref().is_some_and(|s| !s.trim().is_empty()) }
    fn text(&self) -> &str { if self.timed() { self.synced_lyrics.as_deref() } else { self.plain_lyrics.as_deref() }.map_or("", str::trim) }
    /// By the word, by the line, or not at all. Another edit's word times are no use, so those have to be a close fit.
    fn worth(&self, off: f64) -> u8 { if self.has_word_sync && off <= 2.0 { 2 } else { self.timed() as u8 } }
}

enum Y { S(String), L(Vec<Y>), M(Vec<(String, Y)>) }
impl Y {
    fn get(&self, k: &str) -> Option<&Y> { if let Y::M(m) = self { m.iter().find(|(n, _)| n == k).map(|(_, v)| v) } else { None } }
    fn str(&self, k: &str) -> Option<&str> { if let Some(Y::S(s)) = self.get(k) { Some(s) } else { None } }
    fn list(&self, k: &str) -> &[Y] { if let Some(Y::L(l)) = self.get(k) { l } else { &[] } }
    fn secs(&self, k: &str) -> Option<f64> { self.str(k)?.parse::<f64>().ok().filter(|m| (0.0..=36e6).contains(m)).map(|m| m / 1000.0) }
}
/// Anyone can send LRCLIB one of these, so it's read a step at a time: nothing nested deeply, and no aliases (which can unfold forever).
fn yaml(t: &str) -> Option<Y> {
    use yaml_rust2::{Event, parser::Parser};
    if t.len() > 2_000_000 { return None }
    let (mut p, mut open): (_, Vec<(Y, Option<String>)>) = (Parser::new_from_str(t), vec![]);
    loop {
        let mut done = match p.next_token().ok()?.0 {
            Event::Scalar(s, ..) => Y::S(s),
            Event::SequenceStart(..) if open.len() < 8 => { open.push((Y::L(vec![]), None)); continue }
            Event::MappingStart(..) if open.len() < 8 => { open.push((Y::M(vec![]), None)); continue }
            Event::SequenceEnd | Event::MappingEnd => open.pop()?.0,
            Event::Nothing | Event::StreamStart | Event::DocumentStart => continue,
            _ => return None,
        };
        match open.last_mut() {
            None => return Some(done),
            Some((Y::L(l), _)) => l.push(done),
            Some((Y::M(m), key)) => match key.take() { Some(k) => m.push((k, done)), None => { if let Y::S(s) = &mut done { *key = Some(std::mem::take(s)) } else { return None } } },
            Some((Y::S(_), _)) => return None,
        }
    }
}
/// A Lyricsfile (https://lrclib.net/lyricsfile) as .lrc text with a time on every word. None if nothing in it has any.
fn by_word(t: &str) -> Option<String> {
    let y = yaml(t)?;
    let stamp = |s: f64| { let ms = (s * 1000.0).round() as u64; format!("{:02}:{:02}.{:03}", ms / 60000, ms / 1000 % 60, ms % 1000) };
    let flat = |s: &str| s.replace(['\n', '\r'], " ");
    let (mut out, mut any) = (String::new(), false);
    for l in y.list("lines") {
        let Some(at) = l.secs("start_ms") else { continue };
        let words: Vec<_> = l.list("words").iter().filter_map(|w| Some((w.secs("start_ms")?, flat(w.str("text")?)))).collect();
        out += &format!("[{}]", stamp(at));
        if words.is_empty() { out += " "; out += &flat(l.str("text").unwrap_or("")) } else {
            any = true;
            for (s, w) in &words { out += &format!("<{}>{w}", stamp(*s)) }
            if let Some(e) = l.secs("end_ms") { out += &format!("<{}>", stamp(e)) }
        }
        out.push('\n');
    }
    any.then_some(out)
}
/// What there is to choose from.
#[derive(Serialize)]
pub struct Match { id: i64, title: String, artist: String, album: String, duration: f64, timed: bool, words: bool, instrumental: bool }

struct Song { title: String, artist: String, album: String, duration: f64 }

/// One request at a time, a little apart, and none at all while LRCLIB has asked for a rest.
pub struct Web { base: String, agent: ureq::Agent, next: Mutex<Instant> }
const APART: Duration = Duration::from_millis(300);
/// Songs get added to LRCLIB all the time, so one it didn't have is worth asking about again after a month.
const MISSING: i64 = 30 * 86400;

impl Web {
    pub fn new() -> Web { Web::at("https://lrclib.net", true) }
    fn at(base: &str, https: bool) -> Web {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
        let agent = ureq::Agent::config_builder().https_only(https).http_status_as_error(false).timeout_global(Some(Duration::from_secs(12))).user_agent(concat!("Nocturne v", env!("CARGO_PKG_VERSION"))).tls_config(tls).build().into();
        Web { base: base.into(), agent, next: Mutex::new(Instant::now()) }
    }
    /// None if there's no such thing.
    fn get<T: serde::de::DeserializeOwned>(&self, lib: &Library, path: &str, ask: &[(&str, &str)]) -> Res<Option<T>> {
        let mut next = self.next.lock().unwrap_or_else(|e| e.into_inner());
        // Read here, after any wait for the lock, so switching it off also stops what was still in line.
        if !lib.lookup()? { return Err("looking up lyrics is switched off".into()) }
        let wait = next.saturating_duration_since(Instant::now());
        if wait > APART { return Err("LRCLIB is busy. Try again in a little while".into()) }
        std::thread::sleep(wait);
        let mut q = self.agent.get(format!("{}{path}", self.base));
        for (k, v) in ask { q = q.query(k, v) }
        let r = q.call();
        *next = Instant::now() + APART;
        let mut r = r.map_err(|_| "couldn’t reach LRCLIB")?;
        match r.status().as_u16() {
            200 => serde_json::from_str(&r.body_mut().read_to_string().map_err(|_| "couldn’t reach LRCLIB")?).map(Some).map_err(|_| "LRCLIB sent something Nocturne can’t read".into()),
            404 => Ok(None),
            429 | 503 => {
                let s = r.headers().get("retry-after").and_then(|v| v.to_str().ok()?.trim().parse::<u64>().ok()).unwrap_or(60).clamp(1, 86400);
                *next = Instant::now() + Duration::from_secs(s + s / 5 + 1);
                Err("LRCLIB is busy. Try again in a little while".into())
            }
            n => Err(format!("LRCLIB had a problem ({n})")),
        }
    }
    /// The best fit for a song, or None. Getting nothing is better than getting another song's words.
    fn find(&self, lib: &Library, s: &Song) -> Res<Option<Record>> {
        let long = format!("{:.0}", s.duration);
        let mut ask = vec![("track_name", s.title.as_str()), ("artist_name", s.artist.as_str())];
        if !s.album.is_empty() { ask.push(("album_name", &s.album)) }
        if (1.0..=3600.0).contains(&s.duration) { ask.push(("duration", &long)) }
        let first: Option<Record> = self.get(lib, "/api/get", &ask)?.map(Record::unpack).filter(|r| r.instrumental || !r.text().is_empty());
        let off = |r: &Record| (r.duration.unwrap_or(0.0) - s.duration).abs();
        if first.as_ref().is_some_and(|r| r.instrumental || r.worth(off(r)) == 2) { return Ok(first) }
        // Not under exactly that name, or without a time on every word. Look wider, but only take the same song at the same length.
        let (title, artist) = (bare(&s.title), first_artist(&s.artist));
        let l: Vec<Record> = match self.get(lib, "/api/search", &[("track_name", &title), ("artist_name", &artist)]) { Ok(l) => l.unwrap_or_default(), Err(_) if first.is_some() => vec![], Err(e) => return Err(e) };
        let best = l.into_iter().map(Record::unpack).filter(|r| !r.text().is_empty() && off(r) <= 3.0 && same(&title, &bare(r.track_name.as_deref().unwrap_or(""))) && akin(&artist, r.artist_name.as_deref().unwrap_or("")))
            .min_by(|a, b| b.worth(off(b)).cmp(&a.worth(off(a))).then(off(a).total_cmp(&off(b))));
        Ok(match (first, best) { (Some(f), Some(b)) => Some(if b.worth(off(&b)) > f.worth(off(&f)) { b } else { f }), (f, b) => f.or(b) })
    }
}

/// Only the letters and numbers, so punctuation and capitals don't matter.
pub(crate) fn key(s: &str) -> String { s.to_lowercase().replace('&', "and").chars().filter(|c| c.is_alphanumeric()).collect() }
pub(crate) fn same(a: &str, b: &str) -> bool { let a = key(a); !a.is_empty() && a == key(b) }
fn akin(a: &str, b: &str) -> bool { let (a, b) = (key(a), key(b)); !a.is_empty() && !b.is_empty() && (a.contains(&b) || b.contains(&a)) }
fn before_guest(s: &str) -> &str {
    // Lowercasing plain letters only, so places in one are places in the other.
    let l = s.to_ascii_lowercase();
    [" feat. ", " feat ", " ft. ", " ft ", " featuring "].iter().filter_map(|w| l.find(w)).min().map_or(s, |i| &s[..i])
}
/// A title without the notes shops and labels add to it. "Live" and "Remix" stay: those are different recordings.
pub(crate) fn bare(t: &str) -> String {
    let extra = |s: &str| { let s = s.to_ascii_lowercase(); ["remaster", "feat.", "feat ", "ft.", "featuring", "album version", "single version", "explicit", "bonus track"].iter().any(|w| s.contains(w)) };
    let mut out = t.to_string();
    for (a, b) in [('(', ')'), ('[', ']')] {
        let mut from = 0;
        while let Some(i) = out[from..].find(a).map(|i| i + from) {
            let Some(j) = out[i..].find(b).map(|j| j + i) else { break };
            if extra(&out[i..j]) { out.replace_range(i..=j, "") } else { from = j }
        }
    }
    if let Some(i) = out.rfind(" - ") && extra(&out[i..]) { out.truncate(i) }
    let out = before_guest(&out).split_whitespace().collect::<Vec<_>>().join(" ");
    if out.is_empty() { t.into() } else { out }
}
pub(crate) fn first_artist(a: &str) -> String { let a = before_guest(a); a.split(';').flat_map(|s| s.split(" / ")).map(str::trim).find(|s| !s.is_empty()).unwrap_or(a).into() }
/// "Track 07", "Audio Track 3", "12": what a CD is called before anybody names it.
fn unnamed(t: &str) -> bool { let t = key(t); let w = t.trim_end_matches(|c: char| c.is_ascii_digit()); w.len() < t.len() && ["", "track", "audiotrack", "title", "cdtrack"].contains(&w) }

/// Songs that aren't yours, but that another program has played, so their lyrics can be found and kept too. They go by numbers below nought.
pub(crate) fn prepare(db: &rusqlite::Connection) -> Res<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS strangers(id INTEGER PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, duration REAL NOT NULL, at INT NOT NULL);
        CREATE TABLE IF NOT EXISTS file_words(track INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE, mtime INT NOT NULL, text TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS stranger_words(track INTEGER PRIMARY KEY REFERENCES strangers(id) ON DELETE CASCADE, kind TEXT NOT NULL, chosen INT NOT NULL DEFAULT 0, hidden INT NOT NULL DEFAULT 0, text TEXT NOT NULL DEFAULT '', at INT NOT NULL, shift REAL NOT NULL DEFAULT 0, rev INT NOT NULL DEFAULT 0);").map_err(say)
}
/// A song with certain words in its lyrics, and the line that fits best.
#[derive(Serialize, Debug)]
pub struct Sung { pub id: i64, pub line: String }
/// Only letters, numbers and single spaces, with one at either end, so a word can be looked for from its beginning.
fn spaced(s: &str) -> String {
    let t: String = s.to_lowercase().chars().filter(|c| !matches!(c, '\'' | '’')).map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
    format!(" {} ", t.split_whitespace().collect::<Vec<_>>().join(" "))
}
/// Words that are in nearly every song say nothing about which one it is.
const COMMON: [&str; 40] = ["the", "a", "an", "and", "or", "of", "to", "in", "on", "at", "is", "it", "its", "im", "i", "you", "me", "my", "your", "we", "be", "was", "are", "for", "with", "that", "this", "so", "but", "as", "song", "one", "about", "goes", "like", "oh", "yeah", "do", "dont", "just"];
/// How well some lyrics fit what somebody remembers, and which line does best. None if they don't.
fn recalls(text: &str, phrase: &str, words: &[String]) -> Option<(f64, String)> {
    let lines: Vec<(&str, String)> = text.lines().map(|l| (l.trim(), spaced(l))).filter(|l| l.1.len() > 2).collect();
    let whole = lines.iter().map(|l| l.1.trim()).collect::<Vec<_>>().join(" ");
    let whole = format!(" {whole} ");
    let has = |s: &str, w: &str| s.contains(w);
    let found = words.iter().filter(|w| has(&whole, w)).count();
    let exact = whole.contains(phrase);
    if !exact && (found == 0 || (found as f64) < words.len() as f64 * if words.len() < 3 { 1.0 } else { 0.6 }) { return None }
    let (hits, line) = lines.iter().map(|(l, s)| (words.iter().filter(|w| has(s, w)).count() * 2 + s.contains(phrase) as usize, *l)).rev().max_by_key(|x| x.0)?;
    let often: usize = words.iter().map(|w| whole.matches(w.as_str()).count().min(8)).sum();
    let of = words.len().max(1) as f64;
    Some((exact as u8 as f64 * 100.0 + found as f64 / of * 50.0 + hits as f64 / of * 15.0 + often as f64 / of, line.chars().take(120).collect()))
}

fn table(id: i64) -> &'static str { if id < 0 { "stranger_words" } else { "words" } }

struct Kept { kind: String, chosen: bool, hidden: bool, text: String, at: i64, shift: f64, rev: i64 }
/// Goes up when there's more to be had from LRCLIB than before.
const REV: i64 = 1;

impl Library {
    pub fn lookup(&self) -> Res<bool> { Ok(self.db().query_row("SELECT value FROM kv WHERE key='ui.lookup'", [], |r| r.get::<_, String>(0)).optional().map_err(say)?.is_some_and(|v| v == "on")) }
    /// Whether Lunaris may use models that aren't on this PC or your own network.
    pub fn cloud(&self) -> Res<bool> { Ok(self.db().query_row("SELECT value FROM kv WHERE key='ui.cloud'", [], |r| r.get::<_, String>(0)).optional().map_err(say)?.is_some_and(|v| v == "on")) }
    fn kept(&self, id: i64) -> Res<Option<Kept>> { self.db().query_row(&format!("SELECT kind,chosen,hidden,text,at,shift,rev FROM {} WHERE track=?", table(id)), [id], |r| Ok(Kept { kind: r.get(0)?, chosen: r.get(1)?, hidden: r.get(2)?, text: r.get(3)?, at: r.get(4)?, shift: r.get(5)?, rev: r.get(6)? })).optional().map_err(say) }
    /// One that was looked up never replaces one you chose or took away, even if that happened while it was being looked up.
    fn keep_words(&self, id: i64, r: Option<&Record>, chosen: bool) -> Res<()> {
        let (kind, text) = match r { None => ("missing", ""), Some(r) if r.text().is_empty() => ("instrumental", ""), Some(r) => ("web", r.text()) };
        self.db().execute(&format!("INSERT INTO {}(track,kind,chosen,hidden,text,at,rev) VALUES(?1,?2,?3,0,?4,?5,?6) ON CONFLICT(track) DO UPDATE SET kind=?2,chosen=?3,hidden=0,text=?4,at=?5,rev=?6,shift=0 WHERE ?3 OR (chosen=0 AND hidden=0)", table(id)), (id, kind, chosen, text, now(), REV)).map(drop).map_err(say)
    }
    /// The number a song goes by that isn't yours. Always the same one for the same song, at the same length.
    pub fn stranger(&self, title: &str, artist: &str, album: &str, duration: f64) -> Res<i64> {
        use std::hash::{DefaultHasher, Hash, Hasher};
        let mut h = DefaultHasher::new();
        (key(title), key(artist), duration.round() as i64).hash(&mut h);
        // The window counts in numbers that only go up to 53 bits.
        let id = -((h.finish() >> 12) as i64) - 1;
        self.db().execute("INSERT INTO strangers VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(id) DO UPDATE SET at=?6", (id, title, artist, album, duration, now())).map_err(say)?;
        Ok(id)
    }
    /// Lets go of the ones nobody has played for three months.
    pub fn sweep_strangers(&self) -> Res<()> { self.db().execute("DELETE FROM strangers WHERE at<?", [now() - 90 * 86400]).map(drop).map_err(say) }
    fn song(&self, id: i64) -> Res<Song> {
        if id < 0 { return self.db().query_row("SELECT title,artist,album,duration FROM strangers WHERE id=?", [id], |r| Ok(Song { title: r.get(0)?, artist: r.get(1)?, album: r.get(2)?, duration: r.get(3)? })).map_err(say) }
        let mut s = self.db().query_row("SELECT t.title,t.artist,a.title,t.duration FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [id], |r| Ok(Song { title: r.get(0)?, artist: r.get(1)?, album: r.get(2)?, duration: r.get(3)? })).map_err(say)?;
        if s.album == "Loose songs" { s.album.clear() }
        Ok(s)
    }

    /// What's known without going online. Lyrics you chose come first, then the song's own, then ones that were looked up.
    pub fn lyrics(&self, id: i64) -> Res<Words> {
        let kept = self.kept(id)?;
        let mut w = self.known(id, &kept)?;
        if let Some(k) = kept { w.shift = k.shift; w.more = w.from == "web" && !k.chosen && k.rev < REV }
        Ok(w)
    }
    fn known(&self, id: i64, kept: &Option<Kept>) -> Res<Words> {
        let show = |k: &Kept| match k.kind.as_str() {
            "web" => Some(Words::of("web", timed(&k.text))),
            "instrumental" => Some(Words::none("instrumental")),
            "missing" if now() - k.at < MISSING => Some(Words::none("missing")),
            _ => None,
        };
        if kept.as_ref().is_some_and(|k| k.hidden) { return Ok(Words::none("hidden")) }
        if let Some(w) = kept.as_ref().filter(|k| k.chosen).and_then(show) { return Ok(w) }
        let lines = if id < 0 { vec![] } else { own_words(&self.path(id)?) };
        if !lines.is_empty() { return Ok(Words::of("file", lines)) }
        if let Some(w) = kept.as_ref().and_then(show) { return Ok(w) }
        let s = self.song(id)?;
        Ok(Words::none(if s.artist.is_empty() || s.artist == "Unknown artist" || unnamed(&s.title) { "untagged" } else { "unknown" }))
    }
    /// Looks a song up if it has no lyrics. `again` asks even if LRCLIB didn't have it last time.
    pub fn find_lyrics(&self, web: &Web, id: i64, again: bool) -> Res<Words> {
        let w = self.lyrics(id)?;
        if !(w.from == "unknown" || w.more || again && w.from == "missing") { return Ok(w) }
        let r = web.find(self, &self.song(id)?)?;
        // Gone from LRCLIB since? The ones already here are still good.
        if r.is_none() && w.more { self.db().execute(&format!("UPDATE {} SET rev=?2 WHERE track=?1", table(id)), (id, REV)).map_err(say)?; } else { self.keep_words(id, r.as_ref(), false)? }
        self.lyrics(id)
    }
    /// Reads the lyrics that came with the songs, those that are new since last time, so they can be searched.
    fn read_words(&self) -> Res<()> {
        let new: Vec<(i64, i64, String)> = {
            let db = self.db();
            let mut q = db.prepare("SELECT t.id,ABS(t.mtime),t.path FROM tracks t LEFT JOIN file_words w ON w.track=t.id WHERE t.gone=0 AND t.start=0 AND t.stop=0 AND (w.mtime IS NULL OR w.mtime<>ABS(t.mtime))").map_err(say)?;
            q.query_map([], |r| Ok((r.get(0)?, r.get::<_, Option<i64>>(1)?.unwrap_or(0), r.get(2)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)?
        };
        for part in new.chunks(600) {
            let read: Vec<(i64, i64, String)> = std::thread::scope(|s| part.chunks(part.len().div_ceil(6)).map(|l| s.spawn(move || l.iter().map(|(id, at, p)| (*id, *at, own_words(std::path::Path::new(p)).into_iter().map(|l| l.text).collect::<Vec<_>>().join("\n"))).collect::<Vec<_>>())).collect::<Vec<_>>().into_iter().flat_map(|t| t.join().unwrap_or_default()).collect());
            let mut db = self.db();
            let tx = db.transaction().map_err(say)?;
            for (id, at, text) in read { tx.execute("INSERT INTO file_words VALUES(?1,?2,?3) ON CONFLICT(track) DO UPDATE SET mtime=?2,text=?3", (id, at, text)).map_err(say)?; }
            tx.commit().map_err(say)?;
        }
        Ok(())
    }
    /// Songs of yours that have these words in their lyrics, the best first. Only looks at lyrics that are here already.
    pub fn sung(&self, q: &str) -> Res<Vec<Sung>> {
        let phrase = spaced(q);
        let mut words: Vec<String> = phrase.split_whitespace().filter(|w| !COMMON.contains(w)).map(String::from).collect();
        if words.is_empty() { words = phrase.split_whitespace().map(String::from).collect() }
        words.sort(); words.dedup();
        // Satellites are in there as well as a satellite. Not every language has spaces.
        let words: Vec<String> = words.into_iter().map(|w| if !w.is_ascii() { w } else { format!(" {}", if w.len() > 4 { w.strip_suffix('s').unwrap_or(&w) } else { &w }) }).collect();
        if words.is_empty() { return Ok(vec![]) }
        self.read_words()?;
        let db = self.db();
        // The same ones the Lyrics pane would show.
        let mut all = db.prepare("SELECT t.id, CASE WHEN w.chosen=1 OR COALESCE(f.text,'')='' THEN COALESCE(w.text,'') ELSE f.text END, w.kind='web' AND (w.chosen=1 OR COALESCE(f.text,'')='') FROM tracks t LEFT JOIN words w ON w.track=t.id LEFT JOIN file_words f ON f.track=t.id WHERE t.gone=0 AND COALESCE(w.hidden,0)=0").map_err(say)?;
        let mut l: Vec<(f64, Sung)> = all.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<bool>>(2)?.unwrap_or(false)))).map_err(say)?.flatten().filter(|x| !x.1.is_empty()).filter_map(|(id, text, raw)| {
            let text = if raw { timed(&text).into_iter().map(|l| l.text).collect::<Vec<_>>().join("\n") } else { text };
            recalls(&text, &phrase, &words).map(|(n, line)| (n, Sung { id, line }))
        }).collect();
        l.sort_by(|a, b| b.0.total_cmp(&a.0));
        l.truncate(12);
        Ok(l.into_iter().map(|x| x.1).collect())
    }
    /// Everything LRCLIB has for some words typed in.
    pub fn search_lyrics(&self, web: &Web, q: &str) -> Res<Vec<Match>> {
        if q.trim().is_empty() { return Ok(vec![]) }
        let l: Vec<Record> = web.get(self, "/api/search", &[("q", q.trim())])?.unwrap_or_default();
        Ok(l.into_iter().map(Record::unpack).filter(|r| r.instrumental || !r.text().is_empty()).map(|r| Match { id: r.id, timed: r.timed(), words: r.has_word_sync, instrumental: r.instrumental, duration: r.duration.unwrap_or(0.0), title: r.track_name.unwrap_or_default(), artist: r.artist_name.unwrap_or_default(), album: r.album_name.unwrap_or_default() }).collect())
    }
    pub fn pick_lyrics(&self, web: &Web, id: i64, pick: i64) -> Res<Words> {
        let r: Record = web.get(self, &format!("/api/get/{pick}"), &[])?.ok_or("LRCLIB doesn’t have those any more")?;
        self.keep_words(id, Some(&r.unpack()), true)?;
        self.lyrics(id)
    }
    /// Makes a song's lyrics come later, or sooner if it's less than nothing.
    pub fn shift_lyrics(&self, id: i64, shift: f64) -> Res<Words> {
        self.db().execute(&format!("INSERT INTO {}(track,kind,at,shift) VALUES(?1,'file',?2,?3) ON CONFLICT(track) DO UPDATE SET shift=?3", table(id)), (id, now(), shift.clamp(-30.0, 30.0))).map_err(say)?;
        self.lyrics(id)
    }
    /// Takes a song's lyrics away, or brings them back. The song's file isn't touched.
    pub fn hide_lyrics(&self, id: i64, hide: bool) -> Res<Words> {
        self.db().execute(&format!("INSERT INTO {}(track,kind,hidden,at) VALUES(?1,'file',?2,?3) ON CONFLICT(track) DO UPDATE SET hidden=?2", table(id)), (id, hide, now())).map_err(say)?;
        self.lyrics(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{Read, Write}, net::TcpListener, path::Path, sync::Arc};

    /// A pretend LRCLIB. Hands each request's path to `f`, and keeps a list of them.
    fn server(f: impl Fn(&str) -> (u16, String) + Send + 'static) -> (Web, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let (base, seen) = (format!("http://{}", l.local_addr().unwrap()), Arc::new(Mutex::new(vec![])));
        let s2 = seen.clone();
        std::thread::spawn(move || for c in l.incoming() {
            let Ok(mut c) = c else { return };
            let (mut b, mut n) = ([0u8; 8192], 0);
            while !b[..n].windows(4).any(|w| w == b"\r\n\r\n") { match c.read(&mut b[n..]) { Ok(k) if k > 0 => n += k, _ => break } }
            let head = String::from_utf8_lossy(&b[..n]).into_owned();
            assert!(head.to_lowercase().contains("user-agent: nocturne v"), "{head}");
            let path = head.split(' ').nth(1).unwrap_or("").to_string();
            let (code, body) = f(&path);
            s2.lock().unwrap().push(path);
            let _ = write!(c, "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nRetry-After: 40\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        });
        (Web::at(&base, false), seen)
    }
    fn rec(id: i64, title: &str, artist: &str, long: f64, plain: Option<&str>, synced: Option<&str>) -> String { serde_json::json!({ "id": id, "trackName": title, "artistName": artist, "albumName": "X", "duration": long, "instrumental": plain.is_none() && synced.is_none(), "plainLyrics": plain, "syncedLyrics": synced }).to_string() }
    /// A library with one song in it that has no lyrics of its own.
    fn library(name: &str, title: &str, artist: &str) -> (Library, i64, std::path::PathBuf) {
        let dir = crate::tests_dir().join(format!("nocturne-words-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("m")).unwrap();
        std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data/one.flac"), dir.join("m/a.flac")).unwrap();
        let lib = Library::open(&dir.join("data")).unwrap();
        lib.add_folder(dir.join("m").to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        lib.db().execute("UPDATE tracks SET title=?1, artist=?2, duration=200", [title, artist]).unwrap();
        let id = lib.db().query_row("SELECT id FROM tracks", [], |r| r.get(0)).unwrap();
        (lib, id, dir)
    }
    fn done(lib: Library, dir: std::path::PathBuf) { drop(lib); let _ = std::fs::remove_dir_all(dir); }

    #[test]
    fn a_song_by_what_it_says() {
        let (lib, id, dir) = library("sung", "Orbit", "Someone");
        let find = |q: &str| lib.sung(q).unwrap().into_iter().map(|s| (s.id, s.line)).collect::<Vec<_>>();
        assert!(find("satellites").is_empty());
        lib.db().execute("INSERT INTO words(track,kind,text,at) VALUES(?,'web',?,0)", (id, "[00:01.00] Don't look down tonight\n[00:05.00] A satellite is falling on the town\n[00:09.00] and nobody saw")).unwrap();
        let line = "A satellite is falling on the town".to_string();
        assert_eq!(find("the one about satellites"), [(id, line.clone())]);
        assert_eq!(find("satellite is falling on the town and nobody"), [(id, line.clone())]);
        assert_eq!(find("falling satellites purple town"), [(id, line)], "most of it is enough");
        assert_eq!(find("dont look down")[0].1, "Don't look down tonight");
        assert!(find("purple rain").is_empty() && find("").is_empty() && find("lite").is_empty());
        // The song's own come first, and lyrics that were taken away aren't found.
        lib.db().execute("UPDATE file_words SET text='Mine alone'", []).unwrap();
        assert!(find("satellites").is_empty() && find("mine alone").len() == 1);
        lib.db().execute("UPDATE words SET hidden=1", []).unwrap();
        assert!(find("mine alone").is_empty());
        drop(lib);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn off_means_nothing_is_sent() {
        let (web, seen) = server(|_| (200, "[]".into()));
        let (lib, id, dir) = library("off", "Rain & Glass", "Lunaris");
        assert!(lib.find_lyrics(&web, id, false).is_err() && lib.search_lyrics(&web, "x").is_err() && lib.pick_lyrics(&web, id, 1).is_err());
        lib.save("ui.lookup", "off").unwrap();
        assert!(lib.find_lyrics(&web, id, true).is_err());
        assert_eq!(seen.lock().unwrap().len(), 0);
        done(lib, dir);
    }
    #[test]
    fn songs_that_are_not_yours() {
        let (web, seen) = server(|p| if p.starts_with("/api/search") { (200, "[]".into()) } else { (200, rec(5, "Far Away", "Halden", 180.0, Some("one\ntwo"), Some("[00:01.00] one\n[00:02.00] two"))) });
        let (lib, mine, dir) = library("strangers", "Rain & Glass", "Lunaris");
        lib.save("ui.lookup", "on").unwrap();
        let id = lib.stranger("Far Away", "Halden", "", 180.2).unwrap();
        assert!(id < 0 && id > -(1 << 53));
        assert_eq!((lib.stranger("far away!", "HALDEN", "Another album", 180.0).unwrap(), lib.stranger("Far Away", "Halden", "", 240.0).unwrap() == id), (id, false));
        assert_eq!(lib.lyrics(id).unwrap().from, "unknown");
        let w = lib.find_lyrics(&web, id, false).unwrap();
        assert_eq!((w.from, w.lines.len()), ("web", 2));
        assert_eq!((lib.shift_lyrics(id, 1.5).unwrap().shift, lib.hide_lyrics(id, true).unwrap().from, lib.hide_lyrics(id, false).unwrap().from), (1.5, "hidden", "web"));
        assert!(seen.lock().unwrap()[0].contains("track_name=Far%20Away&artist_name=Halden"));
        // Yours are another matter, and a song without an artist can't be looked up.
        assert_eq!((lib.lyrics(mine).unwrap().from, lib.lyrics(lib.stranger("Something", "", "", 9.0).unwrap()).unwrap().from), ("unknown", "untagged"));
        lib.db().execute("UPDATE strangers SET at=5", []).unwrap();
        lib.sweep_strangers().unwrap();
        assert_eq!(lib.db().query_row("SELECT (SELECT COUNT(*) FROM strangers)+(SELECT COUNT(*) FROM stranger_words)", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
        done(lib, dir);
    }
    #[test]
    fn found_once_and_kept() {
        let (web, seen) = server(|p| if p.starts_with("/api/search") { (200, "[]".into()) } else { (200, rec(5, "Rain & Glass", "Lunaris", 200.0, Some("one\ntwo"), Some("[00:01.00] one\n[00:02.00] two"))) });
        let (lib, id, dir) = library("found", "Rain & Glass", "Lunaris");
        lib.save("ui.lookup", "on").unwrap();
        assert_eq!(lib.lyrics(id).unwrap().from, "unknown");
        let w = lib.find_lyrics(&web, id, false).unwrap();
        assert_eq!((w.from, w.lines.len(), w.lines[1].at), ("web", 2, Some(2.0)));
        lib.find_lyrics(&web, id, true).unwrap();
        let l = seen.lock().unwrap().clone();
        // The second was for one with a time on every word. There wasn't one.
        assert_eq!(l.len(), 2);
        assert!(l[0].starts_with("/api/get?track_name=Rain%20%26%20Glass&artist_name=Lunaris") && l[0].ends_with("duration=200") && !l[0].contains("a.flac"), "{}", l[0]);
        // Taken away and brought back, without asking again.
        assert_eq!(lib.hide_lyrics(id, true).unwrap().from, "hidden");
        assert_eq!(lib.find_lyrics(&web, id, true).unwrap().from, "hidden");
        assert_eq!(lib.hide_lyrics(id, false).unwrap().lines.len(), 2);
        // A file of your own beside the song beats one that was found, but not one you chose.
        std::fs::write(dir.join("m/a.lrc"), "[00:01]mine").unwrap();
        assert_eq!(lib.lyrics(id).unwrap().from, "file");
        assert_eq!(lib.pick_lyrics(&web, id, 5).unwrap().from, "web");
        assert_eq!(seen.lock().unwrap()[2], "/api/get/5");
        // Another look through the folders keeps them.
        lib.scan(|_, _| {}).unwrap();
        assert_eq!(lib.lyrics(id).unwrap().lines.len(), 2);
        done(lib, dir);
    }
    #[test]
    fn only_the_same_song_at_the_same_length() {
        let (web, seen) = server(|p| if p.starts_with("/api/get") { (404, "{}".into()) } else { (200, format!("[{}]", [
            rec(1, "Rain and Glass (Live)", "Lunaris", 200.0, None, Some("[00:01]live")), rec(2, "Rain and Glass", "Lunaris", 260.0, None, Some("[00:01]long")), rec(3, "Rain and Glass", "Somebody", 200.0, None, Some("[00:01]else")),
            rec(4, "Rain and Glass", "LUNARIS", 200.0, Some("no times"), None), rec(6, "Rain & Glass", "Lunaris", 202.0, None, Some("[00:01]right")),
        ].join(","))) });
        let (lib, id, dir) = library("same", "Rain & Glass (2011 Remaster)", "Lunaris feat. Halden");
        lib.save("ui.lookup", "on").unwrap();
        assert_eq!(lib.find_lyrics(&web, id, false).unwrap().lines[0].text, "right");
        assert_eq!(seen.lock().unwrap()[1], "/api/search?track_name=Rain%20%26%20Glass&artist_name=Lunaris");
        assert_eq!(lib.search_lyrics(&web, "rain").unwrap().len(), 5);
        done(lib, dir);
    }
    #[test]
    fn not_there_is_remembered_for_a_month() {
        let (web, seen) = server(|p| if p.starts_with("/api/get") { (404, "{}".into()) } else { (200, "[]".into()) });
        let (lib, id, dir) = library("missing", "Rain", "Lunaris");
        lib.save("ui.lookup", "on").unwrap();
        for _ in 0..3 { assert_eq!(lib.find_lyrics(&web, id, false).unwrap().from, "missing") }
        assert_eq!(seen.lock().unwrap().len(), 2);
        lib.find_lyrics(&web, id, true).unwrap();
        assert_eq!(seen.lock().unwrap().len(), 4);
        lib.db().execute("UPDATE words SET at=at-?", [MISSING + 1]).unwrap();
        assert_eq!(lib.lyrics(id).unwrap().from, "unknown");
        done(lib, dir);
    }
    #[test]
    fn waits_when_told_to_and_remembers_nothing() {
        let (web, seen) = server(|_| (429, "{}".into()));
        let (lib, id, dir) = library("busy", "Rain", "Lunaris");
        lib.save("ui.lookup", "on").unwrap();
        for _ in 0..3 { assert!(lib.find_lyrics(&web, id, false).is_err()) }
        assert_eq!((seen.lock().unwrap().len(), lib.lyrics(id).unwrap().from), (1, "unknown"));
        // Nobody there at all.
        assert!(lib.find_lyrics(&Web::at("http://127.0.0.1:1", false), id, false).is_err());
        assert_eq!(lib.lyrics(id).unwrap().from, "unknown");
        done(lib, dir);
    }
    #[test]
    fn instrumental_and_untagged() {
        let (web, seen) = server(|_| (200, rec(1, "Rain", "Lunaris", 200.0, None, None)));
        let (lib, id, dir) = library("instr", "Rain", "Lunaris");
        lib.save("ui.lookup", "on").unwrap();
        assert_eq!(lib.find_lyrics(&web, id, false).unwrap().from, "instrumental");
        lib.db().execute_batch("DELETE FROM words; UPDATE tracks SET title='Track 07'").unwrap();
        assert_eq!(lib.find_lyrics(&web, id, true).unwrap().from, "untagged");
        assert_eq!(seen.lock().unwrap().len(), 1);
        done(lib, dir);
    }
    const FILE: &str = "version: '1.0'\nlines:\n- text: 'No, it''s: 2'\n  start_ms: 1500\n  end_ms: 3000\n  words:\n  - text: 'No, '\n    start_ms: 1500\n  - text: 'it''s: '\n    start_ms: 2000\n  - text: 2\n    start_ms: 2400\n- text: plain one\n  start_ms: 62000\nplain: |-\n  x\n";
    #[test]
    fn a_time_on_every_word() {
        let l = timed(&by_word(FILE).unwrap());
        assert_eq!((l[0].text.as_str(), l[0].at, l[0].end), ("No, it's: 2", Some(1.5), Some(3.0)));
        assert_eq!(l[0].words.iter().map(|w| (w.at, w.from)).collect::<Vec<_>>(), [(1.5, 0), (2.0, 4), (2.4, 10)]);
        assert_eq!((l[1].text.as_str(), l[1].at, l[1].words.len()), ("plain one", Some(62.0), 0));
        for bad in ["", "lines: [", "a: &x [1]\nlines: *x", "lines:\n- text: a\n  start_ms: 5", "lines: 3", &"[".repeat(100_000), &"- ".repeat(100_000), "? [a]\n: b"] { assert!(by_word(bad).is_none(), "{:.40}", bad) }
    }
    #[test]
    fn word_timing_is_worth_looking_for() {
        let words = |id: i64, long: f64| { let mut v: serde_json::Value = serde_json::from_str(&rec(id, "Rain", "Lunaris", long, Some("x"), Some("[00:01]x"))).unwrap(); v["hasWordSync"] = true.into(); v["lyricsfile"] = FILE.into(); v.to_string() };
        let (web, seen) = server(move |p| if p.starts_with("/api/get") { (200, rec(1, "Rain", "Lunaris", 200.0, None, Some("[00:01]by the line"))) } else { (200, format!("[{},{}]", words(2, 202.8), words(3, 201.0))) });
        let (lib, id, dir) = library("byword", "Rain", "Lunaris");
        lib.save("ui.lookup", "on").unwrap();
        // One kept by the version before this one still shows, and is asked about once more.
        lib.db().execute("INSERT INTO words(track,kind,text,at) VALUES(?,'web','[00:01]old',?)", (id, now())).unwrap();
        let w = lib.lyrics(id).unwrap();
        assert!(w.more && w.lines[0].text == "old");
        let w = lib.find_lyrics(&web, id, false).unwrap();
        assert_eq!((w.more, w.lines[0].words.len(), seen.lock().unwrap().len()), (false, 3, 2));
        // Nudging sticks until there are different lyrics.
        assert_eq!(lib.shift_lyrics(id, -0.4).unwrap().shift, -0.4);
        assert_eq!(lib.lyrics(id).unwrap().shift, -0.4);
        lib.pick_lyrics(&web, id, 1).unwrap();
        assert_eq!(lib.lyrics(id).unwrap().shift, 0.0);
        done(lib, dir);
    }
    #[test]
    fn names() {
        for (a, b) in [("Song (feat. X) [2011 Remaster]", "Song"), ("Song - Remastered 2009", "Song"), ("Song (Live)", "Song (Live)"), ("A - B", "A - B"), ("İ feat. ü", "İ"), ("(Remastered)", "(Remastered)"), ("Odd (one", "Odd (one"), ("雨 (Album Version)", "雨")] { assert_eq!(bare(a), b) }
        assert_eq!((first_artist("A1; B1"), first_artist("AC/DC"), first_artist("X ft. Y")), ("A1".into(), "AC/DC".into(), "X".into()));
        assert!(unnamed("Track 01") && unnamed("7") && !unnamed("Track") && !unnamed("Song 2") && !unnamed("雨"));
    }
}
