//! Looks albums and songs up in MusicBrainz, and their covers in the Cover Art Archive. Both are free, kept up by volunteers, and need no account.
//!
//! Asked only when someone presses the button in the tag editor, with the artist, album and title in its search boxes and nothing else. Nothing here
//! changes a file: what's found goes into the tag editor, and is saved, or not, from there.

use crate::{library::{Library, say}, tags::Pic};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashSet, sync::Mutex, time::{Duration, Instant}};

type Res<T> = Result<T, String>;
/// They ask for no more than one question a second.
const APART: Duration = Duration::from_millis(1100);

pub struct Brainz { base: String, art: String, agent: ureq::Agent, next: Mutex<Instant>, apart: Duration }

#[derive(Deserialize)]
pub struct Ask { title: String, artist: String, album: String, /** How many songs it's for. One is looked for by its title, more by their album. */ songs: usize, secs: f64 }
/// An album, whichever pressing of it. `recording` is the song that was looked for, if it was one song.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Found { id: String, group: String, title: String, artist: String, date: String, kind: String, songs: u64, recording: String }
#[derive(Deserialize)]
pub struct Mine { id: i64, title: String, no: u64, disc: u64, secs: f64 }
#[derive(Serialize, Debug)]
pub struct Whole { album: String, artist: String, date: String, genre: String, discs: u64, tracks: Vec<Line> }
/// One song on an album. `song` is which of yours it is.
#[derive(Serialize, Debug)]
pub struct Line { disc: u64, no: u64, of: u64, title: String, artist: String, secs: f64, song: Option<i64> }
#[derive(Serialize)]
pub struct Art { #[serde(flatten)] pic: Pic, path: String }

fn text(v: &Value) -> String { v.as_str().unwrap_or("").to_string() }
fn list(v: &Value) -> &[Value] { v.as_array().map_or(&[], |l| l) }
/// Everyone on it, joined the way the cover does.
fn credit(v: &Value) -> String { list(&v["artist-credit"]).iter().map(|a| text(&a["name"]) + a["joinphrase"].as_str().unwrap_or("")).collect() }
fn kind(group: &Value) -> String { list(&group["secondary-types"]).iter().chain([&group["primary-type"]]).filter_map(|v| v.as_str()).collect::<Vec<_>>().join(" ") }
fn real_id(s: &str) -> bool { s.len() == 36 && s.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-') }
fn capitals(s: &str) -> String { let mut up = true; s.chars().map(|c| { let r = if up { c.to_uppercase().next().unwrap_or(c) } else { c }; up = !c.is_alphanumeric() && c != '\''; r }).collect() }

/// Small letters and digits only, without brackets and who's featured, which everyone writes differently.
fn bare(s: &str) -> String {
    let (mut deep, mut out) = (0, String::new());
    for c in s.to_lowercase().chars() { match c { '(' | '[' => deep += 1, ')' | ']' => deep = (deep - 1).max(0), c if deep == 0 => out.push(if c.is_alphanumeric() { c } else { ' ' }), _ => {} } }
    let l: Vec<_> = out.split_whitespace().take_while(|w| !matches!(*w, "feat" | "ft" | "featuring")).collect();
    if l.is_empty() { s.to_lowercase().chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ") } else { l.join(" ") }
}
/// How alike two names are, from 0 to 1: how many pairs of letters they share.
fn alike(a: &str, b: &str) -> f64 {
    let (a, b) = (bare(a), bare(b));
    if a.is_empty() || b.is_empty() { return 0.0 }
    if a == b { return 1.0 }
    let pairs = |s: &str| { let c: Vec<char> = s.chars().collect(); c.windows(2).map(|w| (w[0], w[1])).collect::<Vec<_>>() };
    let (x, mut y) = (pairs(&a), pairs(&b));
    let all = x.len() + y.len();
    let both = x.iter().filter(|p| y.iter().position(|q| q == *p).map(|i| y.swap_remove(i)).is_some()).count();
    if all == 0 { 0.0 } else { 2.0 * both as f64 / all as f64 }
}
/// Quotation marks would end the question early.
fn quoted(s: &str) -> String { format!("\"{}\"", s.replace(['"', '\\'], " ").trim()) }
fn question(l: &[(&str, &str)], loose: bool) -> String {
    let say = |s: &str| if loose { format!("({})", bare(s)) } else { quoted(s) };
    l.iter().filter(|(_, s)| !s.trim().is_empty() && (!loose || !bare(s).is_empty())).map(|(k, s)| format!("{k}:{}", say(s))).collect::<Vec<_>>().join(" AND ")
}

/// One row for each album, however many times it's been pressed: the official one, on something with ordinary track numbers, and the earliest.
fn fold(all: Vec<(Value, String)>, want: &Ask) -> Vec<Found> {
    let mut l: Vec<(i64, usize, Found)> = all.into_iter().enumerate().map(|(n, (r, recording))| {
        let (group, media) = (&r["release-group"], list(&r["media"]));
        let songs = r["track-count"].as_u64().unwrap_or_else(|| media.iter().filter_map(|m| m["track-count"].as_u64()).sum());
        let mut artist = credit(&r); if artist.is_empty() { artist = want.artist.clone() }
        let mut worth = 0;
        if r["status"].as_str() == Some("Official") { worth += 40 }
        if media.iter().all(|m| matches!(m["format"].as_str(), Some("CD" | "Digital Media" | "Hybrid SACD") | None)) { worth += 10 }
        if list(&group["secondary-types"]).is_empty() { worth += 15 }
        // Rather their own album than one of a hundred collections it's on.
        if !want.artist.is_empty() { worth += (alike(&artist, &want.artist) * 40.0) as i64 }
        if !want.album.is_empty() { worth += (alike(&text(&r["title"]), &want.album) * 50.0) as i64 }
        if want.songs > 1 { worth += if songs == want.songs as u64 { 30 } else if songs > want.songs as u64 { 10 } else { 0 } }
        (worth, n, Found { id: text(&r["id"]), group: text(&group["id"]), title: text(&r["title"]), artist, date: text(&r["date"]), kind: kind(group), songs, recording })
    }).filter(|(_, _, f)| real_id(&f.id)).collect();
    let when = |f: &Found| if f.date.is_empty() { "9999".to_string() } else { f.date.clone() };
    l.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| when(&a.2).cmp(&when(&b.2))).then(a.1.cmp(&b.1)));
    let mut seen = HashSet::new();
    l.into_iter().map(|x| x.2).filter(|f| seen.insert((f.group.clone(), f.title.to_lowercase(), f.songs))).take(30).collect()
}

/// Which of your songs is which. The surest pairs go first, and a song that's like nothing on the album is left out.
fn pair(tracks: &mut [Line], ids: &[String], recording: &str, mine: &[Mine]) {
    if let ([m], Some(i)) = (mine, ids.iter().position(|r| !recording.is_empty() && r == recording)) { tracks[i].song = Some(m.id); return }
    let mut all = vec![];
    for (i, t) in tracks.iter().enumerate() { for m in mine {
        let (name, off) = (alike(&t.title, &m.title), if t.secs > 0.0 && m.secs > 0.0 { (t.secs - m.secs).abs() } else { 5.0 });
        let place = m.no > 0 && t.no == m.no && (m.disc == 0 || t.disc == m.disc);
        // Titles can be in another script, so a song that's as long and in the same place counts too.
        if off < 20.0 && name > 0.6 || off < 3.0 && place || name == 1.0 && place { all.push((name * 2.0 + (1.0 - off / 20.0).max(0.0) + if place { 0.6 } else { 0.0 }, i, m.id)) }
    } }
    all.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut had = HashSet::new();
    for (_, i, id) in all { if tracks[i].song.is_none() && had.insert(id) { tracks[i].song = Some(id) } }
}

fn whole(v: &Value, recording: &str, mine: &[Mine]) -> Whole {
    let (mut tracks, mut ids) = (vec![], vec![]);
    for m in list(&v["media"]) { for t in list(&m["tracks"]) {
        let r = &t["recording"];
        let mut artist = credit(t); if artist.is_empty() { artist = credit(r) }
        ids.push(text(&r["id"]));
        tracks.push(Line { disc: m["position"].as_u64().unwrap_or(1), no: t["position"].as_u64().unwrap_or(0), of: m["track-count"].as_u64().unwrap_or(0), title: text(&t["title"]), artist, secs: t["length"].as_f64().or(r["length"].as_f64()).unwrap_or(0.0) / 1000.0, song: None })
    } }
    pair(&mut tracks, &ids, recording, mine);
    let group = &v["release-group"];
    let genre = [group, v].iter().find_map(|g| list(&g["genres"]).iter().rev().max_by_key(|g| g["count"].as_i64().unwrap_or(0))).map_or(String::new(), |g| capitals(&text(&g["name"])));
    // When it first came out, not when this pressing did.
    let date = [&group["first-release-date"], &v["date"]].iter().map(|d| text(d)).find(|d| !d.is_empty()).unwrap_or_default();
    Whole { album: text(&v["title"]), artist: credit(v), date, genre, discs: list(&v["media"]).len() as u64, tracks }
}

impl Brainz {
    pub fn new() -> Brainz { Brainz::at("https://musicbrainz.org", "https://coverartarchive.org", concat!("Nocturne/", env!("CARGO_PKG_VERSION")), true, APART) }
    fn at(base: &str, art: &str, name: &str, https: bool, apart: Duration) -> Brainz {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
        let agent = ureq::Agent::config_builder().https_only(https).http_status_as_error(false).timeout_global(Some(Duration::from_secs(25))).user_agent(name).tls_config(tls).build().into();
        Brainz { base: base.into(), art: art.into(), agent, next: Mutex::new(Instant::now()), apart }
    }
    /// MusicBrainz often says it's busy, and means for a second or two.
    fn get(&self, path: &str, ask: &[(&str, &str)]) -> Res<Value> {
        for _ in 0..5 {
            let mut next = self.next.lock().unwrap_or_else(|e| e.into_inner());
            std::thread::sleep(next.saturating_duration_since(Instant::now()));
            let mut q = self.agent.get(format!("{}/ws/2/{path}", self.base)).query("fmt", "json");
            for (k, v) in ask { q = q.query(k, v) }
            let r = q.call();
            *next = Instant::now() + self.apart;
            let mut r = r.map_err(|_| "couldn’t reach MusicBrainz")?;
            match r.status().as_u16() {
                200 => return r.body_mut().with_config().limit(20 << 20).read_to_string().ok().and_then(|s| serde_json::from_str(&s).ok()).ok_or("MusicBrainz sent something Nocturne can’t read".into()),
                404 => return Err("MusicBrainz doesn’t have that any more".into()),
                429 | 503 => *next += self.apart,
                n => return Err(format!("MusicBrainz had a problem ({n})")),
            }
        }
        Err("MusicBrainz is busy. Try again in a little while".into())
    }
    pub fn find(&self, ask: &Ask) -> Res<Vec<Found>> {
        let one = ask.songs == 1 && !ask.title.trim().is_empty();
        let (what, name) = if one { ("recording", &ask.title) } else { ("release", &ask.album) };
        if name.trim().is_empty() { return Err(if ask.songs == 1 { "there’s no title to look for" } else { "there’s no album to look for" }.into()) }
        // As it's written, album and all, then without the album, then just the words.
        let (short, long) = ([(what, name.as_str()), ("artist", ask.artist.as_str())], [(what, name.as_str()), ("artist", ask.artist.as_str()), ("release", ask.album.as_str())]);
        for (l, loose) in [(&long[..], false), (&short[..], false), (&short[..], true)].into_iter().skip(if one && !ask.album.trim().is_empty() { 0 } else { 1 }) {
            let r = self.get(what, &[("query", &question(l, loose)), ("limit", if one { "50" } else { "40" })])?;
            let all: Vec<(Value, String)> = if one {
                let near = |r: &&Value| ask.secs <= 0.0 || r["length"].as_f64().is_none_or(|l| (l / 1000.0 - ask.secs).abs() < 12.0);
                let (songs, any) = (list(&r["recordings"]), |r: &&Value| !list(&r["releases"]).is_empty());
                // A live take or a remix has another length. If nothing's close, show them all.
                let mut l: Vec<_> = songs.iter().filter(any).filter(near).collect(); if l.is_empty() { l = songs.iter().filter(any).collect() }
                l.into_iter().flat_map(|r| list(&r["releases"]).iter().map(|x| { let mut x = x.clone(); if list(&x["artist-credit"]).is_empty() { x["artist-credit"] = r["artist-credit"].clone() } (x, text(&r["id"])) })).collect()
            } else { list(&r["releases"]).iter().map(|x| (x.clone(), String::new())).collect() };
            let l = fold(all, ask);
            if !l.is_empty() { return Ok(l) }
        }
        Ok(vec![])
    }
    pub fn open(&self, id: &str, recording: &str, mine: &[Mine]) -> Res<Whole> {
        if !real_id(id) { return Err("that isn’t an album".into()) }
        Ok(whole(&self.get(&format!("release/{id}"), &[("inc", "recordings+artist-credits+release-groups+genres")])?, recording, mine))
    }
    /// The front cover, or None if nobody's added one. It waits beside the library until it's put in a song, or until Nocturne starts again.
    pub fn cover(&self, lib: &Library, id: &str, group: &str) -> Res<Option<Art>> {
        for (what, id) in [("release", id), ("release-group", group)] {
            if !real_id(id) { continue }
            let mut r = self.agent.get(format!("{}/{what}/{id}/front-1200", self.art)).call().map_err(|_| "couldn’t reach the Cover Art Archive")?;
            match r.status().as_u16() {
                200 => {
                    let b = r.body_mut().with_config().limit(20 << 20).read_to_vec().map_err(|_| "the cover didn’t arrive")?;
                    let dir = lib.dir.join("finds");
                    std::fs::create_dir_all(&dir).map_err(say)?;
                    let path = dir.join(format!("{id}.jpg"));
                    std::fs::write(&path, b).map_err(say)?;
                    return Ok(Some(Art { pic: lib.peek_cover(&path)?, path: path.to_string_lossy().into() }));
                }
                404 | 400 => {}
                n => return Err(format!("the Cover Art Archive had a problem ({n})")),
            }
        }
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::{io::{Read, Write}, net::TcpListener, sync::Arc};
    const A: &str = "11111111-1111-4111-8111-111111111111"; const B: &str = "22222222-2222-4222-8222-222222222222"; const G: &str = "33333333-3333-4333-8333-333333333333";

    fn server(f: impl Fn(&str, usize) -> (u16, Vec<u8>) + Send + 'static) -> (Brainz, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let (base, seen) = (format!("http://{}", l.local_addr().unwrap()), Arc::new(Mutex::new(vec![])));
        let s2 = seen.clone();
        std::thread::spawn(move || for c in l.incoming() {
            let Ok(mut c) = c else { return };
            let (mut b, mut n) = ([0u8; 8192], 0);
            while !b[..n].windows(4).any(|w| w == b"\r\n\r\n") { match c.read(&mut b[n..]) { Ok(k) if k > 0 => n += k, _ => break } }
            let path = String::from_utf8_lossy(&b[..n]).split(' ').nth(1).unwrap_or("").to_string();
            let at = { let mut s = s2.lock().unwrap(); s.push(path.clone()); s.len() };
            let (code, body) = f(&path, at);
            let _ = write!(c, "HTTP/1.1 {code} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()); let _ = c.write_all(&body);
        });
        (Brainz::at(&base, &base, "test", false, Duration::from_millis(5)), seen)
    }
    fn ask(title: &str, album: &str, songs: usize, secs: f64) -> Ask { Ask { title: title.into(), artist: "Mono Ghost".into(), album: album.into(), songs, secs } }
    fn release(id: &str, title: &str, date: &str, format: &str, n: u64) -> Value { json!({ "id": id, "title": title, "date": date, "status": "Official", "artist-credit": [{ "name": "Mono Ghost", "joinphrase": " & " }, { "name": "Halden" }], "release-group": { "id": G, "primary-type": "Album" }, "track-count": n, "media": [{ "format": format, "track-count": n }] }) }
    fn track(no: u64, title: &str, ms: u64) -> Value { json!({ "position": no, "title": title, "length": ms, "recording": { "id": format!("r{no}") }, "artist-credit": [{ "name": "Mono Ghost" }] }) }
    fn mine(id: i64, title: &str, no: u64, secs: f64) -> Mine { Mine { id, title: title.into(), no, disc: 0, secs } }

    #[test]
    fn brainz_folds_pressings_and_waits_when_busy() {
        let (w, seen) = server(|_, n| if n < 3 { (503, vec![]) } else { (200, json!({ "releases": [release(B, "Night Bus", "2001", "12\" Vinyl", 9), release(A, "Night Bus", "2004", "CD", 9), release(B, "Night Bus", "2005", "CD", 11)] }).to_string().into()) });
        let l = w.find(&ask("", "Night \"Bus\"", 9, 0.0)).unwrap();
        assert_eq!(l.iter().map(|f| (f.id.as_str(), f.songs)).collect::<Vec<_>>(), [(A, 9), (B, 11)]);
        assert_eq!((l[0].artist.as_str(), l[0].kind.as_str()), ("Mono Ghost & Halden", "Album"));
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 3); assert!(!seen[0].contains("%5C") && seen[0].matches("%22").count() == 4, "{}", seen[0]);
    }
    #[test]
    fn brainz_finds_one_song_by_its_length_and_asks_again_loosely() {
        let (w, seen) = server(|p, _| (200, if p.contains("%22") { json!({ "recordings": [] }) } else { json!({ "recordings": [{ "id": "live", "length": 400000, "releases": [release(B, "Live", "2002", "CD", 9)] }, { "id": "r2", "length": 201000, "releases": [release(A, "Night Bus", "2001", "CD", 9)] }] }) }.to_string().into()));
        let l = w.find(&ask("Neon (feat. X)", "", 1, 200.0)).unwrap();
        assert_eq!((l.len(), l[0].id.as_str(), l[0].recording.as_str(), seen.lock().unwrap().len()), (1, A, "r2", 2));
        assert!(w.find(&ask("", "", 1, 0.0)).is_err());
        w.find(&ask("Neon", "Night Bus", 1, 200.0)).unwrap();
        let seen = seen.lock().unwrap();
        assert!(seen[2].contains("release") && !seen[3].contains("release%3A") && !seen[3].contains("release:"), "{seen:?}");
    }
    #[test]
    fn brainz_knows_which_song_is_which() {
        let v = json!({ "title": "Night Bus", "date": "2010", "artist-credit": [{ "name": "Mono Ghost" }], "release-group": { "first-release-date": "2001-05", "genres": [{ "name": "house", "count": 2 }, { "name": "trip hop", "count": 9 }] },
            "media": [{ "position": 1, "track-count": 4, "tracks": [track(1, "雨の夜", 200000), track(2, "Neon", 180000), track(3, "Neon (Reprise)", 60000), track(4, "Last Stop", 240000)] }] });
        let w = whole(&v, "", &[mine(1, "Ame no Yoru", 1, 201.0), mine(2, "Neon feat. Halden", 0, 181.0), mine(3, "Neon Reprise", 3, 60.0), mine(4, "Something Else", 9, 100.0)]);
        assert_eq!(w.tracks.iter().map(|t| t.song).collect::<Vec<_>>(), [Some(1), Some(2), Some(3), None]);
        assert_eq!((w.genre.as_str(), w.date.as_str(), w.tracks[0].of, w.discs), ("Trip Hop", "2001-05", 4, 1));
        // The one that was looked for, whatever it's called.
        assert_eq!(whole(&v, "r4", &[mine(7, "???", 0, 0.0)]).tracks[3].song, Some(7));
    }
    #[test]
    fn brainz_brings_a_cover_or_says_there_is_none() {
        let dir = crate::tests_dir().join(format!("nocturne-brainz-{}", std::process::id()));
        let lib = Library::open(&dir).unwrap();
        let mut png = std::io::Cursor::new(vec![]); image::RgbImage::from_pixel(40, 30, image::Rgb([9, 90, 200])).write_to(&mut png, image::ImageFormat::Png).unwrap();
        let png = png.into_inner();
        let (w, _) = server(move |p, _| if p == format!("/release-group/{G}/front-1200") { (200, png.clone()) } else { (404, vec![]) });
        assert!(std::path::Path::new(&w.cover(&lib, A, G).unwrap().unwrap().path).is_file());
        assert!(w.cover(&lib, A, B).unwrap().is_none());
        assert!(w.cover(&lib, "../../x", "").unwrap().is_none() && w.open("../x", "", &[]).is_err());
        drop(lib); let _ = std::fs::remove_dir_all(&dir);
    }
    /// Asks the real thing for a well-known album.
    #[test] #[ignore]
    fn brainz_online() {
        let dir = crate::tests_dir().join(format!("nocturne-brainz-live-{}", std::process::id()));
        let (w, lib) = (Brainz::at("https://musicbrainz.org", "https://coverartarchive.org", "musicplayer-dev/0.1", true, APART), Library::open(&dir).unwrap());
        let l = w.find(&Ask { title: "One More Time".into(), artist: "Daft Punk".into(), album: "Discovery".into(), songs: 1, secs: 320.0 }).unwrap();
        let a = w.open(&l[0].id, &l[0].recording, &[mine(1, "One More Time", 1, 320.0)]).unwrap();
        assert_eq!(a.tracks[0].song, Some(1));
        let c = w.cover(&lib, &l[0].id, &l[0].group).unwrap().unwrap();
        println!("{:?}, {} {} {}, cover {}", l[0], a.album, a.date, a.genre, serde_json::to_string(&c.pic).unwrap());
        drop(lib); let _ = std::fs::remove_dir_all(&dir);
    }
    /// `NOCTURNE_BRAINZ` is a folder of answers saved from the real thing: rel.json, rec.json and one.json.
    #[test] #[ignore]
    fn brainz_real_answers() {
        let read = |f: &str| -> Value { serde_json::from_slice(&std::fs::read(std::path::Path::new(&std::env::var("NOCTURNE_BRAINZ").unwrap()).join(f)).unwrap()).unwrap() };
        for f in fold(list(&read("rel.json")["releases"]).iter().map(|x| (x.clone(), String::new())).collect(), &ask("", "Discovery", 14, 0.0)) { println!("{f:?}") }
        println!("--"); for f in fold(list(&read("rec.json")["recordings"]).iter().flat_map(|r| list(&r["releases"]).iter().map(|x| (x.clone(), text(&r["id"])))).collect(), &ask("One More Time", "Discovery", 1, 320.0)).iter().take(6) { println!("{f:?}") }
        let w = whole(&read("one.json"), "", &[mine(5, "Aerodynamic", 2, 212.0)]); println!("{} / {} / {} / {} / {:?}", w.album, w.artist, w.date, w.genre, w.tracks.iter().find(|t| t.song.is_some()));
    }
}
