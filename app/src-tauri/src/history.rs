//! What was heard, and when. Each listen is a line of its own, so a month can be looked back on and not only counted. It stays on this PC.
use crate::{library::{Library, now, say}, words};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;
use std::sync::Arc;

type Res<T> = Result<T, String>;

pub(crate) fn prepare(db: &Connection) -> Res<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS heard(id INTEGER PRIMARY KEY, at INT NOT NULL, secs REAL NOT NULL, length REAL NOT NULL, done INT NOT NULL, track INT, title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, cover TEXT NOT NULL, source TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS heard_at ON heard(at);
        CREATE INDEX IF NOT EXISTS heard_track ON heard(track);").map_err(say)
}

/// Something that's on. `track` is the song in your library, if it's one of those. `source` is the station or program it came from, and
/// empty for Nocturne's own playing. A length of nought means nobody knows.
#[derive(Clone, Default, Debug, PartialEq)]
pub struct What { pub track: Option<i64>, pub title: String, pub artist: String, pub album: String, pub cover: String, pub length: f64, pub source: String }

/// Less than this isn't written down at all: it's somebody looking for the right song.
const LEAST: f64 = 5.0;
/// How often a listen that's going on is brought up to date, in seconds. If the PC goes off, no more than this is lost.
const OFTEN: f64 = 20.0;

/// Follows one listen at a time and writes it down.
pub struct Ear { lib: Arc<Library>, on: Option<What>, at: i64, secs: f64, kept: f64, row: Option<i64>, done: bool }
impl Ear {
    pub fn new(lib: Arc<Library>) -> Ear { Ear { lib, on: None, at: 0, secs: 0.0, kept: 0.0, row: None, done: false } }
    /// Something else is on. None is for silence, or when no history is kept.
    pub fn start(&mut self, what: Option<What>) {
        if self.secs > self.kept { self.write() }
        (self.on, self.at, self.secs, self.kept, self.row, self.done) = (what, now(), 0.0, 0.0, None, false);
    }
    pub fn more(&mut self, secs: f64) {
        self.secs += secs;
        if self.row.is_none() || self.secs - self.kept >= OFTEN { self.write() }
    }
    /// All at once, from somewhere that kept count itself. It began that long ago.
    pub fn done(&mut self, secs: f64) { self.at -= secs as i64; self.done = true; self.more(secs) }
    /// Enough of it's been heard to count as a play.
    pub fn counts(&mut self) { if !self.done { self.done = true; self.write() } }
    fn write(&mut self) {
        let Some(w) = self.on.as_ref().filter(|_| self.secs >= LEAST) else { return };
        let db = self.lib.db();
        let r = match self.row {
            Some(id) => db.execute("UPDATE heard SET secs=?2, done=?3 WHERE id=?1", params![id, self.secs, self.done]).map(|_| id),
            None => db.execute("INSERT INTO heard(at,secs,length,done,track,title,artist,album,cover,source) VALUES(?,?,?,?,?,?,?,?,?,?)", params![self.at, self.secs, w.length, self.done, w.track, w.title, w.artist, w.album, w.cover, w.source]).map(|_| db.last_insert_rowid()),
        };
        drop(db);
        match r { Ok(id) => { self.row = Some(id); self.kept = self.secs } Err(e) => eprintln!("history: {e}") }
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Day { pub day: String, pub secs: f64, pub plays: u32 }
/// A song, an artist or an album, and how much of it was heard. `id` is the song's or the album's, if you have it.
#[derive(Serialize, Debug)]
pub struct Top { pub id: Option<i64>, pub name: String, pub by: String, pub cover: String, pub plays: u32, pub secs: f64 }
/// A stretch of time, summed up. `hours` are seconds for each hour of the day, and `fresh` is how many songs were heard for the first time.
#[derive(Serialize, Debug)]
pub struct Past { pub secs: f64, pub plays: u32, pub skips: u32, pub fresh: u32, pub hours: Vec<f64>, pub songs: Vec<Top>, pub artists: Vec<Top>, pub albums: Vec<Top>, pub sources: Vec<(String, f64)> }
#[derive(Serialize, Debug)]
pub struct Listen { pub id: i64, pub at: i64, pub secs: f64, pub length: f64, pub done: bool, pub track: Option<i64>, pub title: String, pub artist: String, pub album: String, pub cover: String, pub source: String }

/// Songs you have go by what they're called now, not what they were called when they were heard.
const NAMED: &str = "FROM heard h LEFT JOIN tracks t ON t.id=h.track LEFT JOIN albums a ON a.id=t.album";
/// Days go from midnight to midnight, here. The last one named isn't part of it.
const SPAN: &str = "h.at>=CAST(strftime('%s',?1,'utc') AS INT) AND h.at<CAST(strftime('%s',?2,'utc') AS INT)";
const TITLE: &str = "COALESCE(t.title,h.title)";
const ARTIST: &str = "COALESCE(t.artist,h.artist)";
const ALBUM: &str = "COALESCE(a.title,h.album)";
const COVER: &str = "COALESCE(a.own,a.cover,h.cover,'')";

impl Library {
    /// What a song in the library is, for writing down that it's on.
    pub fn what(&self, id: i64) -> Option<What> {
        self.db().query_row("SELECT t.title,t.artist,a.title,COALESCE(a.own,a.cover,''),t.duration FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [id], |r| Ok(What { track: Some(id), title: r.get(0)?, artist: r.get(1)?, album: r.get(2)?, cover: r.get(3)?, length: r.get(4)?, source: String::new() })).optional().ok()?
    }
    /// Your own copy of a song that came from somewhere else. Remasters, live versions and guests are all said differently from place to place.
    pub fn own(&self, title: &str, artist: &str, album: &str) -> Option<i64> {
        let (bare, first) = (words::bare(title), words::first_artist(artist));
        if words::key(&bare).is_empty() || words::key(&first).is_empty() { return None }
        let db = self.db();
        let mut q = db.prepare_cached("SELECT t.id,t.title,t.artist,a.artist,a.title FROM tracks t JOIN albums a ON a.id=t.album WHERE t.gone=0").ok()?;
        let l = q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?))).ok()?.flatten();
        // The one with the very same name, off the same album, if there are several.
        // Some put everyone on a song in one line, with commas. Some names have commas in them, so that's only tried as well.
        let lead = artist.split(", ").next().unwrap_or("");
        l.filter(|x| words::same(&words::bare(&x.1), &bare) && (words::same(&words::first_artist(&x.2), &first) || words::same(&x.2, artist) || words::same(&x.2, lead) || words::same(&x.3, &first)))
            .max_by_key(|x| (words::same(&x.1, title), words::same(&x.4, album))).map(|x| x.0)
    }
    /// A song a station named. Between songs many send their own name, and that isn't one.
    pub fn aired(&self, name: &str, air: &crate::Air) -> Option<What> {
        if words::key(name).is_empty() || words::same(name, &air.name) { return None }
        let (title, artist) = parts(name);
        let track = self.own(&title, &artist, "");
        Some(What { track, title, artist, album: String::new(), cover: air.cover.clone(), length: 0.0, source: if air.name.is_empty() { "Radio".into() } else { air.name.clone() } })
    }
    /// Every day there was anything, the first one first.
    pub fn days(&self) -> Res<Vec<Day>> {
        let db = self.db();
        let mut q = db.prepare("SELECT date(at,'unixepoch','localtime') d, SUM(secs), SUM(done) FROM heard GROUP BY d ORDER BY d").map_err(say)?;
        q.query_map([], |r| Ok(Day { day: r.get(0)?, secs: r.get(1)?, plays: r.get(2)? })).map_err(say)?.collect::<Result<_, _>>().map_err(say)
    }
    /// From one day up to another, both said like 2026-12-24.
    pub fn past(&self, from: &str, to: &str) -> Res<Past> {
        let db = self.db();
        let (secs, plays, skips) = db.query_row(&format!("SELECT COALESCE(SUM(secs),0), COALESCE(SUM(done),0), COALESCE(SUM(done=0 AND secs<20),0) FROM heard h WHERE {SPAN}"), [from, to], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(say)?;
        let mut hours = vec![0.0; 24];
        let mut q = db.prepare(&format!("SELECT CAST(strftime('%H',at,'unixepoch','localtime') AS INT) o, SUM(secs) FROM heard h WHERE {SPAN} GROUP BY o")).map_err(say)?;
        for x in q.query_map([from, to], |r| Ok((r.get::<_, u8>(0)?, r.get::<_, f64>(1)?))).map_err(say)?.flatten() { if let Some(h) = hours.get_mut(x.0 as usize) { *h = x.1 } }
        let top = |id: &str, name: &str, by: &str, key: &str, but: &str| -> Res<Vec<Top>> {
            // With MAX(at) in there, SQLite takes everything else from the latest of the lines it's putting together.
            let mut q = db.prepare(&format!("SELECT {id},{name},{by},{COVER},SUM(h.done) n,SUM(h.secs) s,MAX(h.at) {NAMED} WHERE {SPAN} AND {but}<>'' GROUP BY {key} HAVING n>0 OR s>=30 ORDER BY n DESC, s DESC LIMIT 100")).map_err(say)?;
            q.query_map([from, to], |r| Ok(Top { id: r.get(0)?, name: r.get(1)?, by: r.get(2)?, cover: r.get(3)?, plays: r.get(4)?, secs: r.get(5)? })).map_err(say)?.collect::<Result<_, _>>().map_err(say)
        };
        let songs = top("h.track", TITLE, ARTIST, &format!("COALESCE(h.track, lower({TITLE})||'/'||lower({ARTIST}))"), TITLE)?;
        let artists = top("NULL", ARTIST, "''", &format!("lower({ARTIST})"), ARTIST)?;
        let albums = top("t.album", ALBUM, &format!("COALESCE(NULLIF(a.artist,''),{ARTIST})"), &format!("COALESCE(t.album, lower(h.album)||'/'||lower(h.artist))"), ALBUM)?;
        // Songs that had been played before any of this was written down aren't new.
        let fresh = db.query_row(&format!("SELECT COUNT(*) FROM (SELECT MIN(h.at) f, SUM(h.done) n, MAX(COALESCE(t.plays,0)) p FROM heard h LEFT JOIN tracks t ON t.id=h.track GROUP BY COALESCE(h.track, lower(h.title)||'/'||lower(h.artist)) HAVING n>0 AND p<=n) h WHERE {}", SPAN.replace("h.at", "h.f")), [from, to], |r| r.get(0)).map_err(say)?;
        let mut q = db.prepare(&format!("SELECT source,SUM(secs) s FROM heard h WHERE {SPAN} GROUP BY source ORDER BY s DESC")).map_err(say)?;
        let sources = q.query_map([from, to], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        Ok(Past { secs, plays, skips, fresh, hours, songs, artists, albums, sources })
    }
    /// The listens themselves, the latest first, two hundred at a time.
    pub fn listens(&self, from: &str, to: &str, skip: u32) -> Res<Vec<Listen>> {
        let db = self.db();
        let mut q = db.prepare(&format!("SELECT h.id,h.at,h.secs,h.length,h.done,CASE WHEN t.gone=0 THEN h.track END,{TITLE},{ARTIST},{ALBUM},{COVER},h.source {NAMED} WHERE {SPAN} ORDER BY h.at DESC, h.id DESC LIMIT 200 OFFSET ?3")).map_err(say)?;
        let one = |r: &Row| Ok(Listen { id: r.get(0)?, at: r.get(1)?, secs: r.get(2)?, length: r.get(3)?, done: r.get(4)?, track: r.get(5)?, title: r.get(6)?, artist: r.get(7)?, album: r.get(8)?, cover: r.get(9)?, source: r.get(10)? });
        q.query_map(params![from, to, skip], one).map_err(say)?.collect::<Result<_, _>>().map_err(say)
    }
    /// Takes one listen out, or all of them. Play counts stay as they are.
    pub fn forget(&self, id: Option<i64>) -> Res<()> { match id { Some(id) => self.db().execute("DELETE FROM heard WHERE id=?", [id]), None => self.db().execute("DELETE FROM heard", []) }.map(drop).map_err(say) }
}

/// Stations send "Artist - Title", nearly always.
pub fn parts(name: &str) -> (String, String) {
    let mut it = name.char_indices().peekable();
    let mut before = ' ';
    while let Some((i, c)) = it.next() {
        if matches!(c, '-' | '–' | '—') && before.is_whitespace() && i > 0 && it.peek().is_some_and(|n| n.1.is_whitespace()) {
            let (a, t) = (name[..i].trim(), name[i + c.len_utf8()..].trim());
            if !a.is_empty() && !t.is_empty() { return (t.into(), a.into()) }
        }
        before = c;
    }
    (name.trim().into(), String::new())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn station_names() {
        for (n, t, a) in [("Mono Ghost - Glass Rain", "Glass Rain", "Mono Ghost"), ("A-ha – Take On Me", "Take On Me", "A-ha"), ("Just a name", "Just a name", ""), ("X - Y - Z", "Y - Z", "X"), (" - ", "-", "")] { assert_eq!(parts(n), (t.into(), a.into()), "{n}") }
    }
    #[test]
    fn listens_are_written_down_and_summed_up() {
        let dir = crate::tests_dir().join(format!("nocturne-history-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let music = dir.join("music");
        std::fs::create_dir_all(&music).unwrap();
        for (f, t) in [("tagged.flac", "1.flac"), ("one.flac", "plain.flac")] { std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(f), music.join(t)).unwrap(); }
        let lib = Arc::new(Library::open(&dir.join("data")).unwrap());
        lib.add_folder(music.to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let (a, b) = (lib.find(&music.join("1.flac")).unwrap(), lib.find(&music.join("plain.flac")).unwrap());
        let mut ear = Ear::new(lib.clone());
        // Flicking past something leaves nothing behind, and neither does keeping no history.
        ear.start(lib.what(a)); ear.more(2.0); ear.start(None); ear.more(600.0); ear.counts(); ear.start(None);
        assert!(lib.days().unwrap().is_empty());
        // A listen is there while it's still going on, and grows.
        ear.start(lib.what(a)); ear.more(6.0);
        assert_eq!(lib.days().unwrap()[0].secs, 6.0);
        ear.more(10.0);
        assert_eq!(lib.days().unwrap()[0].secs, 6.0);
        ear.more(10.0);
        assert_eq!((lib.days().unwrap()[0].secs, lib.days().unwrap()[0].plays), (26.0, 0));
        lib.played(a).unwrap(); ear.counts(); ear.more(4.0);
        ear.start(lib.what(b)); ear.more(8.0);
        ear.start(Some(What { title: "Somewhere".into(), artist: "Else".into(), source: "Night FM".into(), ..Default::default() })); ear.more(70.0); ear.counts();
        ear.start(None);
        let day = lib.days().unwrap();
        assert_eq!((day.len(), day[0].secs, day[0].plays), (1, 108.0, 2));
        let p = lib.past("2000-01-01", "2100-01-01").unwrap();
        assert_eq!((p.secs, p.plays, p.skips, p.fresh, p.hours.iter().sum::<f64>()), (108.0, 2, 1, 2, 108.0));
        assert_eq!(p.songs.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Somewhere", "Glass & <b>Rain</b>"]);
        assert_eq!((p.artists[1].name.as_str(), p.albums[0].name.as_str(), p.albums[0].cover.is_empty()), ("Lunaris", "Moonlit", false));
        assert_eq!(p.sources, [("Night FM".into(), 70.0), (String::new(), 38.0)]);
        // The day itself, and the days either side of it.
        let today = &day[0].day;
        let next: String = lib.db().query_row("SELECT date(?,'+1 day')", [today], |r| r.get(0)).unwrap();
        assert_eq!((lib.past(today, &next).unwrap().plays, lib.past(&next, "2100-01-01").unwrap().plays, lib.past("2000-01-01", today).unwrap().secs), (2, 0, 0.0));
        let l = lib.listens(today, &next, 0).unwrap();
        assert_eq!((l.len(), l[0].source.as_str(), l[2].track, l[2].done), (3, "Night FM", Some(a), true));
        assert!(lib.listens(today, &next, 3).unwrap().is_empty());
        // It counts towards the last month, and a song's own name now is the one that's shown.
        let shelf = || serde_json::to_value(lib.shelf(0.0).unwrap()).unwrap()["tracks"].as_array().unwrap().clone();
        assert_eq!(shelf().iter().find(|t| t["id"] == a).unwrap()["month"], 1);
        lib.db().execute("UPDATE tracks SET title='New name' WHERE id=?", [a]).unwrap();
        assert_eq!(lib.past("2000-01-01", "2100-01-01").unwrap().songs[1].name, "New name");
        // Your own copy, however it's said elsewhere.
        lib.db().execute("UPDATE tracks SET title='Glass Rain' WHERE id=?", [a]).unwrap();
        for (t, who, yes) in [("Glass Rain", "Lunaris", true), ("Glass Rain (feat. Mono Ghost)", "Lunaris, Mono Ghost", true), ("Glass Rain - 2021 Remaster", "LUNARIS", true), ("Glass", "Lunaris", false), ("Glass Rain", "Somebody", false), ("", "", false)] { assert_eq!(lib.own(t, who, "").is_some(), yes, "{t} by {who}") }
        lib.forget(Some(l[0].id)).unwrap();
        assert_eq!(lib.past("2000-01-01", "2100-01-01").unwrap().plays, 1);
        lib.forget(None).unwrap();
        assert!(lib.days().unwrap().is_empty() && shelf().len() == 2);
        drop(ear); drop(lib);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
