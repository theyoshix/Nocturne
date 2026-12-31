//! The music library: which folders to look in, what was found there, and everything remembered about it.
use crate::{asf, cue, audio::{decode::{EXTENSIONS, Source}, dsp::{Meter, TARGET}, ears::{self, Ears, Report, Score}, engine::Item}, covers::{self, Palette}, history, podcasts::{self, EPISODE}, stations::Look, tags, wants, words};
use lofty::{ape::{ApeFile, ApeTag}, config::ParseOptions, file::{AudioFile, TaggedFile, TaggedFileExt}, flac::FlacFile, id3::v2::Frame, mpeg::MpegFile, ogg::OpusFile, picture::PictureType, probe::Probe, tag::{Accessor, ItemKey, ItemValue}, wavpack::WavPackFile};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::{collections::{HashMap, HashSet}, path::{Path, PathBuf}, sync::{Mutex, MutexGuard, atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed}, mpsc::channel}, time::{Duration, SystemTime, UNIX_EPOCH}};

type Res<T> = Result<T, String>;
pub(crate) fn say(e: impl std::fmt::Display) -> String { e.to_string() }
pub fn now() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64) }

#[derive(Serialize)]
pub struct Track { id: i64, title: String, artist: String, album: i64, no: u32, disc: u32, duration: f64, genre: String, year: u32, bpm: u32, plays: u32, played: i64, added: i64, format: String, rate: u32, bits: u32, kbps: u32, rating: u8, love: bool, skips: u32,
    /// Whether it's known how loud it is.
    level: bool,
    /// Plays in the last thirty days.
    month: u32,
    #[serde(flatten)]
    sound: Sound }
/// What was worked out from listening to a song. `key` is -1 if it isn't clear, and `energy` nought if nobody's listened yet. `flaw` is what's
/// wrong with a lossless file (see `ears::Flaw`), and `edge` where its sound stops, in Hz.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Sound { key: i64, energy: u8, range: u8, flaw: u8, edge: u32 }
/// A song that's just been listened to.
#[derive(Serialize, Clone, Copy, Debug)]
pub struct Learned { id: i64, bpm: u32, level: bool, #[serde(flatten)] sound: Sound }
#[derive(Serialize, Clone)]
pub struct Album { id: i64, title: String, artist: String, year: u32, genre: String, cover: String, palette: Palette, own: bool }
#[derive(Serialize)]
pub struct Shelf { tracks: Vec<Track>, albums: Vec<Album> }
#[derive(Serialize)]
pub struct Line { pub at: Option<f64>, pub end: Option<f64>, pub text: String, pub words: Vec<Word> }
/// A playlist. With `rules` it's worked out by the window as it goes; without, `ids` are the songs you put in it.
#[derive(Serialize)]
pub struct List { id: i64, name: String, rules: Option<String>, ids: Vec<i64> }
/// When a word starts, and how many letters into the line it is (counted the way JavaScript does).
#[derive(Serialize)]
pub struct Word { pub at: f64, pub from: usize }

pub struct Library { db: Mutex<Connection>, pub covers: PathBuf, pub dir: PathBuf, busy: AtomicBool, again: AtomicBool, /** How the last few songs that were asked about go, and their keys. */ scored: Mutex<Vec<(i64, Score, Option<u8>)>> }

/// What a file says about itself. `start` and `stop` are for one song out of several in it (see `cue`).
#[derive(Clone)]
pub(crate) struct Found { pub path: String, mtime: i64, size: i64, pub start: i64, pub stop: i64, pub title: String, pub artist: String, pub album: String, pub album_artist: String, pub no: u32, pub disc: u32, pub duration: f64, pub genre: String, pub year: u32, pub bpm: u32, pub format: String, pub rate: u32, pub bits: u32, pub kbps: u32, pub gain: [Option<f32>; 4], pub cover: Option<String>, pub key: String, pub rating: u8 }

impl Library {
    /// Everything there is to ask for by name, and how the window finds it. Playlists first, songs near the end.
    pub fn names(&self) -> Res<Vec<(String, String)>> {
        let db = self.db();
        let mut q = db.prepare("SELECT name, 'list:'||id, 0 FROM lists UNION ALL SELECT DISTINCT artist, 'artist:'||artist, 1 FROM tracks WHERE artist<>'' UNION ALL SELECT DISTINCT artist, 'artist:'||artist, 2 FROM albums WHERE artist<>''
            UNION ALL SELECT title, 'album:'||id, 3 FROM albums UNION ALL SELECT DISTINCT genre, 'genre:'||genre, 4 FROM tracks WHERE genre<>'' UNION ALL SELECT name, 'station:'||id, 5 FROM stations UNION ALL SELECT title, 'song:'||id, 6 FROM tracks WHERE title<>'' ORDER BY 3").map_err(say)?;
        let l = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        Ok(l)
    }
}

/// Makes every table, and adds what an older library doesn't have yet.
fn prepare(db: &Connection) -> Res<()> {
    db.busy_timeout(Duration::from_secs(10)).map_err(say)?;
    db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS folders(path TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS covers(name TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, c TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS albums(id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL DEFAULT '', year INT NOT NULL DEFAULT 0, genre TEXT NOT NULL DEFAULT '', cover TEXT, own TEXT);
        CREATE TABLE IF NOT EXISTS tracks(id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, mtime INT, size INT, title TEXT, artist TEXT, album INT NOT NULL REFERENCES albums(id), no INT, disc INT, duration REAL, genre TEXT, year INT, bpm INT, format TEXT, rate INT, bits INT, kbps INT, gain REAL, peak REAL, album_gain REAL, album_peak REAL, cover TEXT, plays INT NOT NULL DEFAULT 0, played INT NOT NULL DEFAULT 0, added INT NOT NULL, gone INT NOT NULL DEFAULT 0, shape BLOB);
        CREATE TABLE IF NOT EXISTS words(track INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE, kind TEXT NOT NULL, chosen INT NOT NULL DEFAULT 0, hidden INT NOT NULL DEFAULT 0, text TEXT NOT NULL DEFAULT '', at INT NOT NULL);
        CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, name TEXT NOT NULL, rules TEXT, at INT NOT NULL);
        CREATE TABLE IF NOT EXISTS list_songs(list INT NOT NULL REFERENCES lists(id) ON DELETE CASCADE, n INT NOT NULL, track INT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE, PRIMARY KEY(list,n)) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS stations(id INTEGER PRIMARY KEY, uuid TEXT NOT NULL, name TEXT NOT NULL, url TEXT UNIQUE NOT NULL, home TEXT NOT NULL, logo TEXT NOT NULL, tags TEXT NOT NULL, country TEXT NOT NULL, codec TEXT NOT NULL, kbps INT NOT NULL, cover TEXT NOT NULL, n INT NOT NULL);
        CREATE TABLE IF NOT EXISTS logos(url TEXT PRIMARY KEY, cover TEXT NOT NULL, at INT NOT NULL);
        CREATE TABLE IF NOT EXISTS ears(track INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE, v INT NOT NULL, tempo REAL NOT NULL, sure REAL NOT NULL, key INT NOT NULL, energy INT NOT NULL, range INT NOT NULL, flaw INT NOT NULL, edge INT NOT NULL);
        CREATE INDEX IF NOT EXISTS by_album ON tracks(album);").map_err(say)?;
    podcasts::prepare(db)?;
    tags::prepare(db)?;
    history::prepare(db)?;
    words::prepare(db)?;
    wants::prepare(db)?;
    crate::bee::prepare(db)?;
    crate::pocket::prepare(db)?;
    // Added since the first version.
    // `rated` means you did it here, so the file's own rating is no longer looked at. `loud` and `top` are what was measured: LUFS and peak.
    for (t, c) in [("words", "shift REAL NOT NULL DEFAULT 0"), ("words", "rev INT NOT NULL DEFAULT 0"), ("tracks", "rating INT NOT NULL DEFAULT 0"), ("tracks", "rated INT NOT NULL DEFAULT 0"), ("tracks", "love INT NOT NULL DEFAULT 0"), ("tracks", "skips INT NOT NULL DEFAULT 0"), ("tracks", "loud REAL"), ("tracks", "top REAL"), ("tracks", "start INT NOT NULL DEFAULT 0"), ("tracks", "stop INT NOT NULL DEFAULT 0")] {
        let there: bool = db.query_row("SELECT COUNT(*) FROM pragma_table_info(?) WHERE name=?", [t, c.split(' ').next().unwrap_or("")], |r| r.get(0)).map_err(say)?;
        if !there {
            db.execute(&format!("ALTER TABLE {t} ADD COLUMN {c}"), []).map_err(say)?;
            // Whole albums may have a sheet inside that nobody's looked for yet.
            if c.starts_with("start ") { db.execute("UPDATE tracks SET mtime=-ABS(mtime) WHERE duration>? AND format IN ('FLAC','APE','WV')", [LONG]).map_err(say)?; }
        }
    }
    Ok(())
}

impl Library {
    pub fn open(dir: &Path) -> Res<Library> {
        let covers = dir.join("covers");
        std::fs::create_dir_all(&covers).map_err(say)?;
        let db = Connection::open(dir.join("library.db")).map_err(say)?;
        prepare(&db)?;
        Ok(Library { db: Mutex::new(db), covers, dir: dir.into(), busy: false.into(), again: false.into(), scored: Mutex::default() })
    }
    pub(crate) fn db(&self) -> MutexGuard<'_, Connection> { self.db.lock().unwrap_or_else(|e| e.into_inner()) }

    // ---- small things to remember: settings, the arrangement, colors
    pub fn save(&self, key: &str, value: &str) -> Res<()> { self.db().execute("INSERT INTO kv VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=?2", [key, value]).map(drop).map_err(say) }
    pub fn saved(&self) -> Res<HashMap<String, String>> {
        let db = self.db();
        let mut q = db.prepare("SELECT key,value FROM kv").map_err(say)?;
        q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)
    }

    // ---- folders
    pub fn folders(&self) -> Res<Vec<String>> {
        let db = self.db();
        let mut q = db.prepare("SELECT path FROM folders ORDER BY path").map_err(say)?;
        q.query_map([], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say)
    }
    pub fn add_folder(&self, path: &str) -> Res<()> {
        let p = Path::new(path);
        if !p.is_dir() { return Err("that folder isn't there".into()) }
        for had in self.folders()? {
            if p.starts_with(&had) { return Ok(()) }
            // The new one takes in the old one.
            if Path::new(&had).starts_with(p) { self.db().execute("DELETE FROM folders WHERE path=?", [had]).map_err(say)?; }
        }
        self.db().execute("INSERT OR IGNORE INTO folders VALUES(?)", [path]).map(drop).map_err(say)
    }
    /// Its songs are hidden, not forgotten: add the folder again and their plays are still there. No file is ever touched.
    pub fn drop_folder(&self, path: &str) -> Res<()> {
        self.db().execute("DELETE FROM folders WHERE path=?", [path]).map_err(say)?;
        self.hide(|p| p.starts_with(path)).map(drop)
    }
    fn hide(&self, gone: impl Fn(&Path) -> bool) -> Res<usize> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        let list: Vec<(i64, String)> = { let mut q = tx.prepare("SELECT id,path FROM tracks WHERE gone=0").map_err(say)?; q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        let mut n = 0;
        for (id, p) in list { if gone(Path::new(&p)) { n += tx.execute("UPDATE tracks SET gone=1 WHERE id=?", [id]).map_err(say)?; } }
        tx.commit().map_err(say)?;
        Ok(n)
    }

    // ---- reading it back
    /// Everything there is, apart from songs shorter than `short` seconds.
    pub fn shelf(&self, short: f64) -> Res<Shelf> {
        let db = self.db();
        let mut q = db.prepare(&format!("SELECT id,title,artist,album,no,disc,duration,genre,year,{BPM},plays,played,added,format,rate,bits,kbps,rating,love,skips,gain IS NOT NULL OR loud IS NOT NULL,COALESCE(n,0),{SOUND} FROM tracks LEFT JOIN ears ON ears.track=tracks.id LEFT JOIN (SELECT track,COUNT(*) n FROM heard WHERE done=1 AND at>=?2 GROUP BY track) h ON h.track=tracks.id WHERE gone=0 AND (duration>=?1 OR duration=0)")).map_err(say)?;
        let tracks = q.query_map(params![short, now() - 30 * 86400], |r| Ok(Track { id: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, album: r.get(3)?, no: r.get(4)?, disc: r.get(5)?, duration: r.get(6)?, genre: r.get(7)?, year: r.get(8)?, bpm: r.get(9)?, plays: r.get(10)?, played: r.get(11)?, added: r.get(12)?, format: r.get(13)?, rate: r.get(14)?, bits: r.get(15)?, kbps: r.get(16)?, rating: r.get(17)?, love: r.get(18)?, skips: r.get(19)?, level: r.get(20)?, month: r.get(21)?, sound: sound(r, 22)? })).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        let mut q = db.prepare(&format!("{ALBUM} WHERE EXISTS(SELECT 1 FROM tracks t WHERE t.album=a.id AND t.gone=0 AND (t.duration>=?1 OR t.duration=0))")).map_err(say)?;
        let albums = q.query_map([short], album).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        Ok(Shelf { tracks, albums })
    }
    pub fn items(&self, ids: &[i64]) -> Res<Vec<Item>> {
        let db = self.db();
        let mut q = db.prepare_cached("SELECT path,album,duration,gain,peak,album_gain,album_peak,loud,top,start,stop FROM tracks WHERE id=?").map_err(say)?;
        let mut of = db.prepare_cached("SELECT duration,loud,top FROM tracks WHERE album=? AND gone=0").map_err(say)?;
        let mut albums: HashMap<i64, (Option<f32>, Option<f32>)> = HashMap::new();
        // Every id gets an entry, so the numbering matches the list on screen. A song that's gone just fails to open.
        ids.iter().map(|&id| {
            let one = q.query_row([id], |r| Ok((Item { id, live: None, talk: None, path: cue::place(r.get(0)?, r.get(9)?, r.get(10)?), album: r.get(1)?, secs: r.get(2)?, gain: r.get(3)?, peak: r.get(4)?, album_gain: r.get(5)?, album_peak: r.get(6)? }, r.get::<_, Option<f64>>(7)?, r.get::<_, Option<f32>>(8)?))).optional().map_err(say)?;
            let Some((mut i, loud, top)) = one else { return Ok(Item { id, ..Default::default() }) };
            // The file's own word comes first. What was measured here fills in what it doesn't say.
            if i.album_gain.is_none() {
                let had = match albums.get(&i.album) {
                    Some(a) => *a,
                    None => {
                        let l: Vec<(f64, Option<f64>, Option<f32>)> = of.query_map([i.album], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
                        // An album is as loud as its songs put together, so it has to wait until they've all been measured.
                        let (mut sum, mut secs) = (0.0, 0.0);
                        for (d, l, _) in &l { if let Some(l) = l && *l > SILENT { sum += d * 10f64.powf(l / 10.0); secs += d } }
                        let a = if secs > 0.0 && l.iter().all(|x| x.1.is_some()) { (level(Some(10.0 * (sum / secs).log10())), l.iter().filter_map(|x| x.2).reduce(f32::max)) } else { (None, None) };
                        albums.insert(i.album, a);
                        a
                    }
                };
                if i.gain.is_none() { (i.album_gain, i.album_peak) = had }
            }
            if i.gain.is_none() { (i.gain, i.peak) = (level(loud), top.or(i.peak)) }
            Ok(i)
        }).collect()
    }
    pub fn path(&self, id: i64) -> Res<PathBuf> { if id >= EPISODE { return self.episode_file(id - EPISODE) } self.db().query_row("SELECT path,start,stop FROM tracks WHERE id=?", [id], |r| Ok(cue::place(r.get(0)?, r.get(1)?, r.get(2)?))).map_err(say) }
    /// The song in this file, if it's in the library.
    pub fn find(&self, p: &Path) -> Option<i64> { self.db().query_row("SELECT id FROM tracks WHERE path=? COLLATE NOCASE AND gone=0", [p.to_str()?.replace('/', "\\")], |r| r.get(0)).ok() }
    /// Every song in this file, which is only more than one if there's a sheet for it. A sheet stands for the songs it's about.
    pub fn all_in(&self, p: &Path) -> Vec<i64> {
        if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("cue")) {
            let mut l: Vec<_> = p.parent().map(cue::around).unwrap_or_default().into_iter().filter(|b| b.1.from == p).map(|b| (b.1.file, b.0)).collect();
            l.sort();
            return l.iter().flat_map(|s| self.all_in(Path::new(&s.1))).collect()
        }
        if let Some(id) = self.find(p) { return vec![id] }
        let Some(p) = p.to_str().map(|p| p.replace('/', "\\") + "|") else { return vec![] };
        let db = self.db();
        db.prepare("SELECT id FROM tracks WHERE gone=0 AND substr(path,1,length(?1))=?1 COLLATE NOCASE ORDER BY start").and_then(|mut q| q.query_map([p], |r| r.get(0)).map(|l| l.flatten().collect())).unwrap_or_default()
    }
    pub fn length(&self, id: i64) -> Option<f64> { self.db().query_row("SELECT duration FROM tracks WHERE id=?", [id], |r| r.get(0)).ok() }
    pub fn played(&self, id: i64) -> Res<()> { self.db().execute("UPDATE tracks SET plays=plays+1, played=?2 WHERE id=?1", [id, now()]).map(drop).map_err(say) }

    pub fn skipped(&self, id: i64) -> Res<()> { self.db().execute("UPDATE tracks SET skips=skips+1 WHERE id=?", [id]).map(drop).map_err(say) }
    /// Nought to five stars. Kept here, not in the files.
    pub fn rate(&self, ids: &[i64], stars: u8) -> Res<()> { self.each(ids, "UPDATE tracks SET rating=?2, rated=1 WHERE id=?1", stars.min(5)) }
    pub fn love(&self, ids: &[i64], on: bool) -> Res<()> { self.each(ids, "UPDATE tracks SET love=?2 WHERE id=?1", on) }
    fn each(&self, ids: &[i64], sql: &str, v: impl rusqlite::ToSql) -> Res<()> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        for id in ids { tx.execute(sql, params![id, v]).map_err(say)?; }
        tx.commit().map_err(say)
    }

    // ---- playlists
    pub fn lists(&self) -> Res<Vec<List>> {
        let db = self.db();
        let mut q = db.prepare("SELECT id,name,rules FROM lists ORDER BY id").map_err(say)?;
        let mut l: Vec<List> = q.query_map([], |r| Ok(List { id: r.get(0)?, name: r.get(1)?, rules: r.get(2)?, ids: vec![] })).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        let mut q = db.prepare("SELECT track FROM list_songs WHERE list=? ORDER BY n").map_err(say)?;
        for l in &mut l { l.ids = q.query_map([l.id], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say)? }
        Ok(l)
    }
    /// Makes a playlist, or changes the one with this id.
    pub fn keep_list(&self, id: Option<i64>, name: &str, rules: Option<&str>, ids: &[i64]) -> Res<List> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        let id = match id {
            Some(id) => { if tx.execute("UPDATE lists SET name=?2, rules=?3 WHERE id=?1", params![id, name, rules]).map_err(say)? == 0 { return Err("that playlist isn’t there any more".into()) } id }
            None => { tx.execute("INSERT INTO lists(name,rules,at) VALUES(?1,?2,?3)", params![name, rules, now()]).map_err(say)?; tx.last_insert_rowid() }
        };
        tx.execute("DELETE FROM list_songs WHERE list=?", [id]).map_err(say)?;
        // A song that's been forgotten since is left out.
        for (n, t) in ids.iter().enumerate() { tx.prepare_cached("INSERT INTO list_songs SELECT ?1,?2,id FROM tracks WHERE id=?3").map_err(say)?.execute(params![id, n as i64, t]).map_err(say)?; }
        tx.commit().map_err(say)?;
        Ok(List { id, name: name.into(), rules: rules.map(String::from), ids: ids.to_vec() })
    }
    pub fn drop_list(&self, id: i64) -> Res<()> { self.db().execute("DELETE FROM lists WHERE id=?", [id]).map(drop).map_err(say) }
    /// Reads an .m3u or .m3u8 file. Says how many of its songs aren't in the library.
    pub fn read_list(&self, path: &Path) -> Res<(List, usize)> {
        let b = std::fs::read(path).map_err(say)?;
        let text = String::from_utf8(b).unwrap_or_else(|e| e.into_bytes().iter().map(|&c| c as char).collect());
        let dir = path.parent().unwrap_or(path);
        let (mut ids, mut lost) = (vec![], 0);
        {
            let find = self.finder()?;
            let mut part = None;
            for l in text.trim_start_matches('\u{feff}').lines().map(str::trim).filter(|l| !l.is_empty()) {
                if let Some(n) = l.strip_prefix(PART) { part = Some(n.trim()); continue }
                if l.starts_with('#') { continue }
                let p = l.replace('/', "\\");
                let one = part.take().and_then(|n| find.at(&dir.join(format!("{p}|{n}"))));
                // The whole of a file that's several songs here is all of them.
                let l = one.map(|id| vec![id]).unwrap_or_else(|| find.whole(&dir.join(p)));
                if l.is_empty() { lost += 1 } else { ids.extend(l) }
            }
        }
        if ids.is_empty() { return Err("none of its songs are in your library".into()) }
        let name = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Playlist");
        Ok((self.keep_list(None, name, None, &ids)?, lost))
    }
    pub fn write_list(&self, path: &Path, ids: &[i64]) -> Res<()> {
        let mut out = String::from("#EXTM3U\n");
        {
            let db = self.db();
            let mut q = db.prepare("SELECT duration,artist,title,path FROM tracks WHERE id=?").map_err(say)?;
            for id in ids {
                let row = q.query_row([id], |r| Ok((r.get::<_, f64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?))).optional().map_err(say)?;
                // Other players only know the file, so which part of it is said beside it.
                if let Some((d, a, t, p)) = row { let (p, n) = p.rsplit_once('|').map_or((p.as_str(), String::new()), |(p, n)| (p, format!("{PART}{n}\n"))); out += &format!("#EXTINF:{},{a} - {t}\n{n}{p}\n", d.round()) }
            }
        }
        std::fs::write(path, out).map_err(say)
    }

    // ---- copies of the library
    /// A copy of everything remembered: ratings, plays, playlists, settings. Not the music, and not the covers, which can be found again.
    pub fn back_up(&self, to: &Path) -> Res<()> {
        // Written beside it first, so a copy that fails halfway doesn't cost you the one that was there.
        let part = to.with_extension("part");
        let _ = std::fs::remove_file(&part);
        self.db().execute("VACUUM INTO ?", [part.to_str().ok_or("that path can’t be written")?]).map_err(say)?;
        std::fs::rename(&part, to).map_err(say)
    }
    /// One copy a week, in the library's own folder. The newest four are kept.
    pub fn weekly(&self) -> Res<()> {
        let dir = self.dir.join("copies");
        std::fs::create_dir_all(&dir).map_err(say)?;
        let list = || -> Vec<(i64, PathBuf)> { let mut l: Vec<_> = std::fs::read_dir(&dir).into_iter().flatten().flatten().filter_map(|e| Some((e.path().file_stem()?.to_str()?.strip_prefix("library-")?.parse().ok()?, e.path()))).collect(); l.sort(); l };
        if list().last().is_some_and(|l| now() - l.0 < 7 * 86400) { return Ok(()) }
        self.back_up(&dir.join(format!("library-{}.db", now())))?;
        let l = list();
        for (_, p) in l.iter().take(l.len().saturating_sub(4)) { let _ = std::fs::remove_file(p); }
        Ok(())
    }
    /// Puts a copy back in place of what's here. What's here is kept beside it, just in case.
    pub fn restore(&self, from: &Path) -> Res<()> {
        {
            let c = Connection::open_with_flags(from, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(say)?;
            let n: i64 = c.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('tracks','albums','folders','kv')", [], |r| r.get(0)).map_err(|_| "that isn’t a copy of a Nocturne library")?;
            if n != 4 { return Err("that isn’t a copy of a Nocturne library".into()) }
        }
        self.back_up(&self.dir.join("library-before-restore.db"))?;
        let mut db = self.db();
        db.restore("main", from, None::<fn(rusqlite::backup::Progress)>).map_err(say)?;
        prepare(&db)?;
        // Covers it knows of that aren't on this computer: have the files looked at again.
        let names: Vec<String> = { let mut q = db.prepare("SELECT name FROM covers").map_err(say)?; q.query_map([], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        let lost: Vec<_> = names.into_iter().filter(|n| !self.covers.join(format!("{n}-{}.jpg", covers::SIZES[0])).exists()).collect();
        for n in &lost { db.execute("DELETE FROM covers WHERE name=?", [n]).map_err(say)?; db.execute("UPDATE albums SET own=NULL WHERE own=?", [n]).map_err(say)?; db.execute("UPDATE albums SET cover=NULL WHERE cover=?", [n]).map_err(say)?; }
        if !lost.is_empty() { db.execute("UPDATE tracks SET mtime=-ABS(mtime)", []).map_err(say)?; }
        Ok(())
    }

    /// Your own picture for an album, or None to go back to the one it came with.
    pub fn set_cover(&self, id: i64, from: Option<&Path>) -> Res<Album> {
        let name = match from {
            None => None,
            Some(p) => { let data = std::fs::read(p).map_err(say)?; let n = covers::name(&data); let pal = covers::keep(&self.covers, &n, &data).map_err(|_| "that file isn't a picture this can read".to_string())?; self.keep_palette(&n, &pal)?; Some(n) }
        };
        let db = self.db();
        db.execute("UPDATE albums SET own=?2 WHERE id=?1", params![id, name]).map_err(say)?;
        db.query_row(&format!("{ALBUM} WHERE a.id=?"), [id], album).map_err(say)
    }
    pub(crate) fn keep_palette(&self, n: &str, p: &Palette) -> Res<()> { self.db().execute("INSERT OR REPLACE INTO covers VALUES(?,?,?,?)", [n, &p[0], &p[1], &p[2]]).map(drop).map_err(say) }

    // ---- looking through the folders
    #[cfg(test)]
    pub fn scan(&self, tell: impl Fn(usize, usize)) -> Res<()> { self.scan_showing(tell, |_| {}) }
    /// Reads what's new or changed. `tell` hears (done, of) as it goes. Asking again while it runs makes it go round once more.
    /// `show` hears each cover as it turns up, but only when there's no music here yet.
    pub fn scan_showing(&self, tell: impl Fn(usize, usize), show: impl Fn(&str)) -> Res<()> {
        self.again.store(true, Relaxed);
        if self.busy.swap(true, Relaxed) { return Ok(()) }
        let mut out = Ok(());
        while out.is_ok() && self.again.swap(false, Relaxed) { out = self.look(&tell, &show) }
        self.busy.store(false, Relaxed);
        out
    }

    /// Reads every file's tags again next time, even if the file hasn't changed.
    pub fn stale(&self) -> Res<()> { self.db().execute("UPDATE tracks SET mtime=-ABS(mtime)", []).map(drop).map_err(say) }

    fn look(&self, tell: &impl Fn(usize, usize), show: &impl Fn(&str)) -> Res<()> {
        let folders = self.folders()?;
        let had: HashMap<String, (i64, i64, bool)> = { let db = self.db(); let mut q = db.prepare("SELECT path,mtime,size,gone FROM tracks").map_err(say)?; q.query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?, r.get(3)?)))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        let (mut seen, mut todo, mut back) = (HashSet::new(), vec![], vec![]);
        // What's known of each file: itself, or the songs in it.
        let mut known: HashMap<&str, Vec<&str>> = HashMap::new();
        for p in had.keys() { known.entry(p.rsplit_once('|').map_or(p, |x| x.0)).or_default().push(p) }
        let (mut sheets, mut files): (Vec<PathBuf>, HashMap<String, (i64, i64)>) = (vec![], HashMap::new());
        // A folder that isn't there may be a drive that's unplugged: leave its songs as they are.
        let there: Vec<_> = folders.iter().filter(|f| Path::new(f).is_dir()).collect();
        // Podcasts aren't music, even if a folder that was added has them somewhere inside.
        let (pods, talk) = (self.pods_folder(), self.episode_files()?);
        for f in &there {
            for e in walkdir::WalkDir::new(f).into_iter().filter_entry(|e| e.path() != pods).filter_map(Result::ok).filter(|e| e.file_type().is_file()) {
                // Left behind if the power went while a song was being saved.
                if e.file_name().to_str().is_some_and(|n| n.starts_with(tags::PART)) { if e.metadata().is_ok_and(|m| m.modified().is_ok_and(|t| t.elapsed().is_ok_and(|t| t.as_secs() > 3600))) { let _ = std::fs::remove_file(e.path()); } continue }
                if e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("cue")) { sheets.push(e.into_path()); continue }
                if !e.path().extension().and_then(|x| x.to_str()).is_some_and(|x| EXTENSIONS.contains(&x.to_lowercase().as_str())) { continue }
                let (Some(p), Ok(m)) = (e.path().to_str().filter(|p| !talk.contains(*p)), e.metadata()) else { continue };
                let t = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs() as i64);
                files.insert(p.to_string(), (t, m.len() as i64));
            }
        }
        sheets.sort();
        let mut names: Vec<String> = files.keys().cloned().collect();
        names.sort();
        let sheets = cue::pair(&sheets, &names);
        for p in names {
            let (mut t, mut size) = files[&p];
            // A file changes when its sheet does.
            if let Some(b) = sheets.get(&p) { (t, size) = (t.max(b.mtime), size + b.size) }
            let same: Vec<&str> = known.get(p.as_str()).into_iter().flatten().copied().filter(|k| (had[*k].0, had[*k].1) == (t, size)).collect();
            if same.is_empty() { todo.push((p, t, size)); continue }
            for k in same { seen.insert(k.to_string()); if had[k].2 { back.push(k.to_string()) } }
        }
        { let db = self.db(); for p in back { db.execute("UPDATE tracks SET gone=0 WHERE path=?", [p]).map_err(say)?; } }
        let new: HashSet<&str> = todo.iter().map(|x| x.0.as_str()).collect();
        self.hide(|p| there.iter().any(|f| p.starts_with(f)) && !p.to_str().is_some_and(|p| seen.contains(p) || new.contains(p.rsplit_once('|').map_or(p, |x| x.0))))?;

        let (n, at) = (todo.len(), AtomicUsize::new(0));
        tell(0, n);
        let art = Art::new(self);
        let (tx, rx) = channel();
        std::thread::scope(|s| {
            for _ in 0..std::thread::available_parallelism().map_or(2, |n| n.get() / 2).clamp(1, 4) {
                let (tx, todo, at, art, sheets) = (tx.clone(), &todo, &at, &art, &sheets);
                s.spawn(move || while let Some((p, t, size)) = todo.get(at.fetch_add(1, Relaxed)) { if tx.send(songs(p, *t, *size, art, sheets)).is_err() { break } });
            }
            drop(tx);
            let (mut wait, mut done, mut shown) = (vec![], 0, HashSet::new());
            for f in rx {
                if had.is_empty() && let Some(c) = &f[0].cover && !shown.contains(c) { show(c); shown.insert(c.clone()); }
                wait.push(f);
                done += 1;
                if wait.len() == 100 || done == n { self.write(&mut wait)?; tell(done, n) }
            }
            Ok::<_, String>(())
        })?;
        self.sum_up()
    }

    /// `l` has the songs of each file.
    fn write(&self, l: &mut Vec<Vec<Found>>) -> Res<()> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        for file in l.drain(..) {
            let whole = file[0].path.rsplit_once('|').map_or(file[0].path.clone(), |x| x.0.to_string());
            // Whatever else it was before goes: the file as a whole, or songs its sheet doesn't have any more.
            let was: Vec<(i64, String)> = { let mut q = tx.prepare_cached("SELECT id,path FROM tracks WHERE path=?1 OR (path>?1||'|' AND path<?1||'}')").map_err(say)?; q.query_map([&whole], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
            for (id, p) in was { if !file.iter().any(|f| f.path == p) { tx.execute("UPDATE tracks SET gone=1, mtime=-ABS(mtime) WHERE id=?", [id]).map_err(say)?; } }
            for f in file {
                tx.prepare_cached("INSERT INTO albums(key,title) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET title=?2").map_err(say)?.execute([&f.key, &f.album]).map_err(say)?;
                let album: i64 = tx.prepare_cached("SELECT id FROM albums WHERE key=?").map_err(say)?.query_row([&f.key], |r| r.get(0)).map_err(say)?;
                if !f.album_artist.is_empty() { tx.prepare_cached("UPDATE albums SET artist=?2 WHERE id=?1").map_err(say)?.execute(params![album, f.album_artist]).map_err(say)?; }
                tx.prepare_cached("INSERT INTO tracks(path,mtime,size,title,artist,album,no,disc,duration,genre,year,bpm,format,rate,bits,kbps,gain,peak,album_gain,album_peak,cover,added,rating,start,stop) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25)
                    ON CONFLICT(path) DO UPDATE SET mtime=?2,size=?3,title=?4,artist=?5,album=?6,no=?7,disc=?8,duration=?9,genre=?10,year=?11,bpm=?12,format=?13,rate=?14,bits=?15,kbps=?16,gain=?17,peak=?18,album_gain=?19,album_peak=?20,cover=?21,start=?24,stop=?25,gone=0,rating=CASE WHEN rated THEN rating ELSE ?23 END,
                    shape=CASE WHEN ABS(mtime)=?2 AND size=?3 THEN shape END,loud=CASE WHEN ABS(mtime)=?2 AND size=?3 THEN loud END,top=CASE WHEN ABS(mtime)=?2 AND size=?3 THEN top END").map_err(say)?
                    .execute(params![f.path, f.mtime, f.size, f.title, f.artist, album, f.no, f.disc, f.duration, f.genre, f.year, f.bpm, f.format, f.rate, f.bits, f.kbps, f.gain[0], f.gain[1], f.gain[2], f.gain[3], f.cover, now(), f.rating, f.start, f.stop]).map_err(say)?;
                // One that couldn't be played before might be a different file by now.
                tx.prepare_cached("DELETE FROM ears WHERE energy=0 AND track=(SELECT id FROM tracks WHERE path=?)").map_err(say)?.execute([&f.path]).map_err(say)?;
            }
        }
        tx.commit().map_err(say)
    }

    /// Reads these files again after their tags were changed here. The sound is the same, so what was worked out from it still holds.
    pub(crate) fn again(&self, l: &[PathBuf]) -> Res<()> {
        let art = Art::new(self);
        // An album that changes its name keeps the cover you picked for it.
        let owns: Vec<(i64, i64, String)> = { let db = self.db(); let mut q = db.prepare("SELECT t.id,a.id,a.own FROM tracks t JOIN albums a ON a.id=t.album WHERE a.own IS NOT NULL").map_err(say)?; q.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        for some in l.chunks(100) {
            let mut found = vec![];
            let mut dirs = HashMap::new();
            for p in some {
                let sheets = dirs.entry(p.parent()).or_insert_with(|| p.parent().map(cue::around).unwrap_or_default());
                let (Some(p), Ok(m)) = (p.to_str(), p.metadata()) else { continue };
                let (mut t, mut size) = (m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs() as i64), m.len() as i64);
                if let Some(b) = sheets.get(p) { (t, size) = (t.max(b.mtime), size + b.size) }
                self.db().execute("UPDATE tracks SET mtime=?2,size=?3 WHERE path=?1", params![p, t, size]).map_err(say)?;
                found.push(songs(p, t, size, &art, sheets));
            }
            self.write(&mut found)?;
        }
        self.sum_up()?;
        let db = self.db();
        for (track, was, own) in owns {
            db.execute("UPDATE albums SET own=?2 WHERE own IS NULL AND id=(SELECT album FROM tracks WHERE id=?1) AND NOT EXISTS(SELECT 1 FROM albums WHERE id=?3)", params![track, own, was]).map_err(say)?;
        }
        Ok(())
    }

    /// Works out each album from its songs: who it's by, its year and kind, and its cover.
    fn sum_up(&self) -> Res<()> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        tx.execute_batch("DELETE FROM albums WHERE NOT EXISTS(SELECT 1 FROM tracks WHERE album=albums.id);
            UPDATE albums SET year=IFNULL((SELECT MAX(year) FROM tracks WHERE album=albums.id AND gone=0),0), genre=IFNULL((SELECT genre FROM tracks WHERE album=albums.id AND genre<>'' GROUP BY genre ORDER BY COUNT(*) DESC, genre LIMIT 1),''), cover=(SELECT cover FROM tracks WHERE album=albums.id AND cover IS NOT NULL ORDER BY gone,disc,no LIMIT 1);
            UPDATE albums SET artist=(SELECT CASE WHEN COUNT(DISTINCT artist)=1 THEN MIN(artist) ELSE 'Various artists' END FROM tracks WHERE album=albums.id) WHERE key LIKE 'f|%';").map_err(say)?;
        let bare: Vec<(i64, String)> = { let mut q = tx.prepare("SELECT id,key FROM albums WHERE cover IS NULL").map_err(say)?; q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        for (id, key) in bare {
            let name = covers::name(key.as_bytes());
            let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM covers WHERE name=?)", [&name], |r| r.get(0)).map_err(say)?;
            if !known { let (n, p) = covers::stand_in(&self.covers, &key)?; tx.execute("INSERT INTO covers VALUES(?,?,?,?)", [&n, &p[0], &p[1], &p[2]]).map_err(say)?; }
            tx.execute("UPDATE albums SET cover=?2 WHERE id=?1", params![id, name]).map_err(say)?;
        }
        tx.commit().map_err(say)
    }

    /// The picture of the album a song is on, unless it's one we drew ourselves.
    pub fn real_cover(&self, track: i64) -> Option<Look> {
        let (key, cover, own): (String, Option<String>, Option<String>) = self.db().query_row("SELECT a.key,a.cover,a.own FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [track], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).ok()?;
        let c = own.or(cover.filter(|c| *c != covers::name(key.as_bytes())))?;
        self.face(&c)
    }
    /// A picture another program handed over, kept for as long as a logo is.
    pub fn guest_look(&self, data: &[u8], framed: bool) -> Option<Look> {
        let n = covers::name(data);
        let l = match self.face(&n) { Some(l) => l, None => { let palette = covers::visitor(&self.covers, &n, data, framed).ok()?; self.keep_palette(&n, &palette).ok()?; Look { cover: n, palette } } };
        self.db().execute("INSERT OR REPLACE INTO logos VALUES(?,?,?)", params![format!("app:{}", l.cover), l.cover, now()]).ok()?;
        Some(l)
    }

    /// How loud a song is all the way through, in 400 steps. Worked out once, by reading the whole song, then remembered.
    pub fn shape(&self, id: i64) -> Res<Vec<u8>> {
        let had = if id >= EPISODE { self.kept_shape(id - EPISODE)? } else { self.db().query_row("SELECT shape FROM tracks WHERE id=?", [id], |r| r.get::<_, Option<Vec<u8>>>(0)).map_err(say)? };
        had.map_or_else(|| self.listen(id), Ok)
    }
    /// Songs whose loudness nobody has said and nobody has measured.
    pub fn unmeasured(&self) -> Res<Vec<i64>> { let db = self.db(); let mut q = db.prepare("SELECT id FROM tracks WHERE gone=0 AND gain IS NULL AND loud IS NULL ORDER BY album,disc,no").map_err(say)?; q.query_map([], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say) }
    /// Reads a whole song, and keeps its shape, how loud it is and what else can be told from it.
    pub fn listen(&self, id: i64) -> Res<Vec<u8>> { self.attend(id, &mut |f| f()) }
    /// The same. `hush` runs the long part, so that can be put behind everything else without anybody waiting on the library meanwhile.
    fn attend(&self, id: i64, hush: &mut dyn FnMut(&mut dyn FnMut())) -> Res<Vec<u8>> {
        let (path, about) = (self.path(id)?, if id < EPISODE { Some(self.db().query_row("SELECT genre,bits FROM tracks WHERE id=?", [id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))).map_err(say)?) } else { None });
        let mut out = Err(String::new());
        hush(&mut || out = hear(&path, about.as_ref()));
        let (shape, loud, top, r) = out?;
        if id >= EPISODE { self.keep_shape(id - EPISODE, &shape, loud, top)?; return Ok(shape) }
        let db = self.db();
        db.execute("UPDATE tracks SET shape=?2, loud=?3, top=?4 WHERE id=?1", params![id, shape, loud, top]).map_err(say)?;
        if let Some(r) = r { db.execute("INSERT OR REPLACE INTO ears VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![id, ears::VERSION, r.tempo, r.sure, r.key.map_or(-1, i64::from), r.energy, r.range, r.flaw.code(), r.top]).map_err(say)?; }
        Ok(shape)
    }
    /// Songs nobody's listened to yet, or not since their file changed or there was more to hear in them. The newest come first.
    pub fn unheard(&self) -> Res<Vec<i64>> { let db = self.db(); let mut q = db.prepare("SELECT id FROM tracks LEFT JOIN ears ON track=id AND v=? WHERE gone=0 AND (track IS NULL OR (shape IS NULL AND energy>0)) ORDER BY added DESC,album,disc,no").map_err(say)?; q.query_map([ears::VERSION], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say) }
    /// Listens to one of those. A file that can't be played is written down as well, so it isn't tried forever.
    pub fn study(&self, id: i64, hush: &mut dyn FnMut(&mut dyn FnMut())) -> Res<Learned> {
        if self.attend(id, hush).is_err() { self.db().execute("INSERT OR REPLACE INTO ears VALUES(?1,?2,0,0,-1,0,0,0,0)", params![id, ears::VERSION]).map_err(say)?; }
        self.db().query_row(&format!("SELECT id,{BPM},gain IS NOT NULL OR loud IS NOT NULL,{SOUND} FROM tracks LEFT JOIN ears ON ears.track=id WHERE id=?"), [id], |r| Ok(Learned { id: r.get(0)?, bpm: r.get(1)?, level: r.get(2)?, sound: sound(r, 3)? })).map_err(say)
    }
    /// How a song goes from moment to moment. That's too much to keep, so it's worked out again whenever it's wanted. Only the last three stay,
    /// as the Theater, whoever sits on a window and a mix ask at about the same time.
    pub fn score(&self, id: i64) -> Res<Score> { self.going(id).map(|s| s.0) }
    pub fn going(&self, id: i64) -> Res<(Score, Option<u8>)> {
        let mut last = self.scored.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, s, k)) = last.iter().find(|l| l.0 == id) { return Ok((s.clone(), *k)) }
        let kind = self.db().query_row("SELECT genre FROM tracks WHERE id=?", [id], |r| r.get::<_, String>(0)).map_err(say)?;
        let (s, k) = hear(&self.path(id)?, Some(&(kind, 0)))?.3.map(|r| (r.score, r.key)).unwrap_or_default();
        if last.len() > 2 { last.remove(0); }
        last.push((id, s.clone(), k));
        Ok((s, k))
    }
}
/// The file's own tempo, or else the one that was worked out.
const BPM: &str = "CASE WHEN COALESCE(bpm,0)>0 THEN bpm ELSE CAST(ROUND(COALESCE(tempo,0)) AS INT) END";
const SOUND: &str = "COALESCE(key,-1),COALESCE(energy,0),COALESCE(range,0),COALESCE(flaw,0),COALESCE(edge,0)";
fn sound(r: &rusqlite::Row, i: usize) -> rusqlite::Result<Sound> { Ok(Sound { key: r.get(i)?, energy: r.get(i + 1)?, range: r.get(i + 2)?, flaw: r.get(i + 3)?, edge: r.get(i + 4)? }) }
/// Reads a whole file. What comes out is its shape in 400 steps, how loud it is, its peak, and for a song what else there is to tell:
/// that takes its genre, and its bits if it's lossless.
fn hear(path: &Path, about: Option<&(String, u32)>) -> Res<(Vec<u8>, f64, f32, Option<Report>)> {
    let mut src = Source::open(path)?;
    let (mut run, mut sum, mut n, mut m, mut e) = (vec![], 0f64, 0usize, Meter::new(src.rate, src.ch), about.map(|_| Ears::new(src.rate, src.ch)));
    let step = src.ch * 1024;
    while let Some(b) = src.next()? {
        m.push(&b);
        if let Some(e) = &mut e { e.push(&b) }
        for s in b { sum += (s * s) as f64; n += 1; if n == step { run.push((sum / n as f64).sqrt()); (sum, n) = (0.0, 0) } }
    }
    if run.is_empty() { run.push(0.0) }
    let part: Vec<f64> = (0..400).map(|i| { let a = i * run.len() / 400; let b = ((i + 1) * run.len() / 400).max(a + 1); run[a..b.min(run.len())].iter().sum::<f64>() / (b - a) as f64 }).collect();
    let top = part.iter().copied().fold(1e-6, f64::max);
    let shape: Vec<u8> = part.iter().map(|v| ((v / top).powf(0.8) * 255.0) as u8).collect();
    // DSD says it has one bit. It's lossless, but there's nothing here to hold it to.
    let report = e.zip(about).map(|(e, (kind, bits))| e.finish(m.loudness(), *bits > 8, src.bits, kind));
    Ok((shape, m.loudness().unwrap_or(SILENT), m.peak, report))
}

/// What's written down for a song that's silent all the way through.
const SILENT: f64 = -70.0;
/// How far to turn something up or down, going by how loud it was measured to be.
pub(crate) fn level(loud: Option<f64>) -> Option<f32> { loud.filter(|l| *l > SILENT).map(|l| (TARGET - l) as f32) }

/// A path as Windows would compare it: no `..`, one kind of slash, small letters.
/// Finds songs by where another program, or another computer, says they are.
pub struct Finder { by: HashMap<String, i64>, parts: HashMap<String, Vec<i64>>, ends: HashMap<String, Option<i64>> }
/// The folder and file name together are nearly always enough when the rest is different.
fn end(p: &str) -> String { p.rsplit('\\').take(2).collect::<Vec<_>>().join("|") }
impl Finder {
    /// Every song in a file.
    pub fn whole(&self, p: &Path) -> Vec<i64> { self.parts.get(&plain(p)).cloned().unwrap_or_else(|| self.at(p).into_iter().collect()) }
    pub fn at(&self, p: &Path) -> Option<i64> { let p = plain(p); self.by.get(&p).copied().or_else(|| self.ends.get(&end(&p)).copied().flatten()) }
}
impl Library {
    pub fn finder(&self) -> Res<Finder> {
        let db = self.db();
        let split: Vec<(i64, String)> = { let mut q = db.prepare("SELECT id,path FROM tracks WHERE gone=0 AND instr(path,'|') ORDER BY start").map_err(say)?; q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        let mut parts: HashMap<String, Vec<i64>> = HashMap::new();
        for (id, p) in split { parts.entry(plain(&cue::file(Path::new(&p)))).or_default().push(id) }
        let all: Vec<(i64, String)> = { let mut q = db.prepare("SELECT id,path FROM tracks ORDER BY gone DESC").map_err(say)?; q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        let by: HashMap<String, i64> = all.iter().map(|(id, p)| (plain(Path::new(p)), *id)).collect();
        let mut ends: HashMap<String, Option<i64>> = HashMap::new();
        for (p, id) in &by { ends.entry(end(p)).and_modify(|e| *e = None).or_insert(Some(*id)); }
        Ok(Finder { by, parts, ends })
    }
}
fn plain(p: &Path) -> String {
    let mut out: Vec<String> = vec![];
    for c in p.components() { match c { std::path::Component::ParentDir => { out.pop(); } std::path::Component::CurDir | std::path::Component::RootDir => {} c => out.push(c.as_os_str().to_string_lossy().to_lowercase()) } }
    out.join("\\")
}

/// Lyrics from a .lrc file beside the song, or from its tags. Timed if they come with times.
pub(crate) fn own_words(p: &Path) -> Vec<Line> {
    // Those of a whole album aren't those of one song on it.
    if cue::split(p).1.is_some() { return vec![] }
    let text = std::fs::read(p.with_extension("lrc")).ok().map(|b| String::from_utf8_lossy(&b).into_owned()).or_else(|| {
        let f = tagged(p)?;
        f.tags().iter().find_map(|t| t.get_string(ItemKey::Lyrics).or_else(|| t.get_string(ItemKey::UnsyncLyrics)).map(String::from))
    });
    text.map_or(vec![], |t| timed(&t))
}

const ALBUM: &str = "SELECT a.id,a.title,a.artist,a.year,a.genre,COALESCE(a.own,a.cover),c.a,c.b,c.c,a.own IS NOT NULL FROM albums a JOIN covers c ON c.name=COALESCE(a.own,a.cover)";
fn album(r: &rusqlite::Row) -> rusqlite::Result<Album> { Ok(Album { id: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, year: r.get(3)?, genre: r.get(4)?, cover: r.get(5)?, palette: [r.get(6)?, r.get(7)?, r.get(8)?], own: r.get(9)? }) }

fn clock(t: &str) -> Option<f64> { let (m, s) = t.split_once(':')?; let (m, s) = (m.trim().parse::<f64>().ok()?, s.trim().parse::<f64>().ok()?); (m >= 0.0 && s >= 0.0 && m.is_finite() && s.is_finite()).then_some(m * 60.0 + s) }

/// `[01:23.45] words` on each line, sometimes with several times for the same words. Each word can have its own time in front of it too:
/// `[01:23.45] <01:23.45>just <01:23.90>words<01:24.60>`, where one at the very end says when the line's over.
pub(crate) fn timed(t: &str) -> Vec<Line> {
    let mut out = vec![];
    for l in t.trim_start_matches('\u{feff}').lines() {
        let (mut rest, mut at) = (l.trim(), vec![]);
        while let Some((tag, more)) = rest.strip_prefix('[').and_then(|r| r.split_once(']')) {
            match clock(tag) { Some(s) => at.push(s), None if tag.contains(':') && at.is_empty() => { rest = ""; break } None => break }
            rest = more.trim_start();
        }
        let (mut text, mut words, mut end) = (String::new(), vec![], None);
        let mut left = rest;
        while let Some(i) = left.find('<') {
            let tag = left[i + 1..].split_once('>').and_then(|(t, more)| Some((clock(t)?, more)));
            let Some((s, more)) = tag else { text.push_str(&left[..=i]); left = &left[i + 1..]; continue };
            text.push_str(&left[..i]);
            left = more;
            if more.trim().is_empty() { end = Some(s) } else { words.push(Word { at: s, from: text.encode_utf16().count() }) }
        }
        text.push_str(left);
        let text = text.trim_end().to_string();
        // Times that go backwards can't be followed.
        if words.windows(2).any(|w| w[1].at < w[0].at) { words.clear(); end = None }
        if at.is_empty() { if !text.is_empty() { out.push(Line { at: None, end: None, text, words: vec![] }) } } else {
            let first = at[0];
            out.extend(at.into_iter().map(|a| Line { at: Some(a), end: end.map(|e| e + a - first), text: text.clone(), words: words.iter().map(|w| Word { at: w.at + a - first, from: w.from }).collect() }))
        }
    }
    if out.iter().any(|l| l.at.is_some()) { out.retain(|l| l.at.is_some()); out.sort_by(|a, b| a.at.partial_cmp(&b.at).unwrap_or(std::cmp::Ordering::Equal)) }
    out
}

/// Covers found during one scan, so an album's picture is only shrunk once however many songs carry it.
pub(crate) struct Art<'a> { lib: &'a Library, done: Mutex<HashMap<String, bool>>, dirs: Mutex<HashMap<PathBuf, Option<String>>> }
impl Art<'_> {
    pub fn new(lib: &Library) -> Art<'_> { Art { lib, done: Mutex::default(), dirs: Mutex::default() } }
    /// Leaves the pictures in a folder alone.
    pub fn skip(&self, dir: &Path) { self.dirs.lock().unwrap_or_else(|e| e.into_inner()).insert(dir.into(), None); }
    pub fn keep(&self, data: &[u8]) -> Option<String> {
        let n = covers::name(data);
        // Held while it's shrunk, so two songs with the same cover don't both do it.
        let mut done = self.done.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(ok) = done.get(&n) { return ok.then_some(n) }
        let ok = covers::keep(&self.lib.covers, &n, data).is_ok_and(|p| self.lib.keep_palette(&n, &p).is_ok());
        done.insert(n.clone(), ok);
        ok.then_some(n)
    }
    fn beside(&self, song: &Path) -> Option<String> {
        let dir = song.parent()?.to_path_buf();
        if let Some(c) = self.dirs.lock().unwrap_or_else(|e| e.into_inner()).get(&dir) { return c.clone() }
        let mut best: Option<(usize, PathBuf)> = None;
        for e in std::fs::read_dir(&dir).ok()?.flatten() {
            let p = e.path();
            let (Some(s), Some(x)) = (p.file_stem().and_then(|s| s.to_str()).map(str::to_lowercase), p.extension().and_then(|s| s.to_str()).map(str::to_lowercase)) else { continue };
            if !["jpg", "jpeg", "png", "webp", "bmp", "gif"].contains(&x.as_str()) { continue }
            let Some(r) = ["cover", "folder", "front", "album"].iter().position(|w| s.starts_with(w)) else { continue };
            if best.as_ref().is_none_or(|b| r < b.0) { best = Some((r, p)) }
        }
        let c = best.and_then(|(_, p)| std::fs::read(p).ok()).and_then(|d| self.keep(&d));
        self.dirs.lock().unwrap_or_else(|e| e.into_inner()).insert(dir, c.clone());
        c
    }
}

pub(crate) fn number(s: &str) -> Option<f32> { let e = s.trim(); e.split_whitespace().next()?.trim_end_matches(['d', 'B', 'D', 'b']).parse().ok().filter(|v: &f32| v.is_finite()) }

/// A file's tags and details. A file with broken tags should cost its tags, not the scan.
fn tagged(p: &Path) -> Option<TaggedFile> {
    std::panic::catch_unwind(|| if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("wma")) { asf::read(p) } else { Probe::open(p).ok()?.options(ParseOptions::new()).guess_file_type().ok()?.read().ok() }).ok().flatten()
}

/// Opus has its own way of saying how loud a song is: 256ths of a decibel, aiming 5 dB quieter than everything else does.
fn opus_gain(p: &Path) -> Option<[Option<f32>; 2]> {
    let f = std::panic::catch_unwind(|| OpusFile::read_from(&mut std::fs::File::open(p).ok()?, ParseOptions::new().read_properties(false).read_cover_art(false)).ok()).ok()??;
    Some(["R128_TRACK_GAIN", "R128_ALBUM_GAIN"].map(|k| f.vorbis_comments().get(k)?.trim().parse::<i16>().ok().map(|g| g as f32 / 256.0 + 5.0)))
}

fn one_star(p: &Path) -> bool {
    std::panic::catch_unwind(|| {
        let mut f = std::fs::File::open(p).ok()?;
        let o = ParseOptions::new().read_properties(false).read_cover_art(false);
        match p.extension()?.to_str()?.to_lowercase().as_str() {
            "mp3" => MpegFile::read_from(&mut f, o).ok()?.id3v2()?.into_iter().find_map(|f| match f { Frame::Popularimeter(p) => Some(p.rating > 0), _ => None }),
            "flac" => FlacFile::read_from(&mut f, o).ok()?.vorbis_comments()?.get("RATING").and_then(number).map(|v| v > 0.0),
            _ => None,
        }
    }).ok().flatten().unwrap_or(false)
}

/// The tempo and the cover in an APE tag, as APE and WavPack files have. The tag library reads them but doesn't pass them on.
fn ape_extras(p: &Path) -> Option<(Option<f32>, Option<Vec<u8>>)> {
    std::panic::catch_unwind(|| {
        let mut f = std::fs::File::open(p).ok()?;
        let o = ParseOptions::new().read_properties(false);
        let find = |t: &ApeTag| {
            let tempo = match t.get("BPM").map(|i| i.value()) { Some(ItemValue::Text(s)) => number(s), _ => None };
            // A file name that ends in a nought comes before the picture.
            let art = ["Cover Art (Front)", "Cover Art (Other)", "Cover Art (Back)"].into_iter().find_map(|k| match t.get(k)?.value() { ItemValue::Binary(b) => Some(b[b.iter().position(|&c| c == 0)? + 1..].to_vec()), _ => None });
            (tempo, art)
        };
        if p.extension()?.eq_ignore_ascii_case("ape") { ApeFile::read_from(&mut f, o).ok()?.ape().map(find) } else { WavPackFile::read_from(&mut f, o).ok()?.ape().map(find) }
    }).ok().flatten()
}

/// "CD1", "Disc 2": a folder for one part of an album.
pub(crate) fn disc_folder(n: &str) -> bool { let n = n.to_lowercase(); ["cd", "disc", "disk"].iter().any(|w| n.strip_prefix(w).is_some_and(|r| r.trim_matches([' ', '-', '_', '.']).chars().all(|c| c.is_ascii_digit()))) }

pub(crate) fn read(path: &str, mtime: i64, size: i64, art: &Art) -> Found {
    let p = Path::new(path);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("Untitled").to_string();
    let mut f = Found { path: path.into(), mtime, size, start: 0, stop: 0, title: stem, artist: String::new(), album: String::new(), album_artist: String::new(), no: 0, disc: 1, duration: 0.0, genre: String::new(), year: 0, bpm: 0, format: p.extension().and_then(|x| x.to_str()).unwrap_or("").to_uppercase(), rate: 0, bits: 0, kbps: 0, gain: [None; 4], cover: None, key: String::new(), rating: 0 };
    let file = tagged(p);
    if let Some(file) = file {
        let q = file.properties();
        (f.duration, f.rate, f.bits, f.kbps) = (q.duration().as_secs_f64(), q.sample_rate().unwrap_or(0), q.bit_depth().unwrap_or(0) as u32, q.audio_bitrate().or(q.overall_bitrate()).unwrap_or(0));
        // DSD inside WavPack is described as bytes. Say it the way every other DSD file does.
        if f.format == "WV" && f.bits == 8 && f.rate >= 352_800 { (f.rate, f.bits) = (f.rate * 8, 1) }
        let tags: Vec<_> = file.primary_tag().into_iter().chain(file.tags()).collect();
        let get = |k: ItemKey| tags.iter().find_map(|t| t.get_string(k)).map(str::trim).filter(|s| !s.is_empty()).map(String::from);
        if let Some(t) = get(ItemKey::TrackTitle) { f.title = t }
        f.artist = get(ItemKey::TrackArtist).unwrap_or_default();
        f.album = get(ItemKey::AlbumTitle).unwrap_or_default();
        f.album_artist = get(ItemKey::AlbumArtist).unwrap_or_default();
        f.genre = get(ItemKey::Genre).unwrap_or_default();
        f.no = tags.iter().find_map(|t| t.track()).unwrap_or(0);
        f.disc = tags.iter().find_map(|t| t.disk()).unwrap_or(1).max(1);
        f.year = get(ItemKey::RecordingDate).or_else(|| get(ItemKey::Year)).or_else(|| get(ItemKey::ReleaseDate)).and_then(|y| y.get(..4)?.parse().ok()).unwrap_or(0);
        f.bpm = get(ItemKey::IntegerBpm).or_else(|| get(ItemKey::Bpm)).and_then(|b| number(&b)).map_or(0, |b| b.round().clamp(0.0, 999.0) as u32);
        f.gain = [ItemKey::ReplayGainTrackGain, ItemKey::ReplayGainTrackPeak, ItemKey::ReplayGainAlbumGain, ItemKey::ReplayGainAlbumPeak].map(|k| get(k).and_then(|s| number(&s)));
        f.rating = tags.iter().flat_map(|t| t.ratings()).map(|r| r.rating() as u8).max().unwrap_or(0);
        // Players that keep count of plays in the file write a rating of nought, which reads as one star. Only believe that one if it's really there.
        if f.rating == 1 && !one_star(p) { f.rating = 0 }
        let pics: Vec<_> = tags.iter().flat_map(|t| t.pictures()).collect();
        f.cover = pics.iter().find(|p| p.pic_type() == PictureType::CoverFront).or(pics.first()).and_then(|p| art.keep(p.data()));
    }
    if f.format == "OPUS" && let Some([t, a]) = opus_gain(p) { (f.gain[0], f.gain[2]) = (f.gain[0].or(t), f.gain[2].or(a)) }
    if (f.format == "APE" || f.format == "WV") && let Some((tempo, pic)) = ape_extras(p) {
        if f.bpm == 0 { f.bpm = tempo.map_or(0, |b| b.round().clamp(0.0, 999.0) as u32) }
        if f.cover.is_none() { f.cover = pic.and_then(|d| art.keep(&d)) }
    }
    if f.cover.is_none() { f.cover = art.beside(p) }
    if f.artist.is_empty() { f.artist = if f.album_artist.is_empty() { "Unknown artist".into() } else { f.album_artist.clone() } }
    belong(&mut f);
    f
}
/// Songs belong together if they share an album and an album artist. Without one, sharing a folder has to do.
fn belong(f: &mut Found) {
    let file = cue::file(Path::new(&f.path));
    let p = file.as_path();
    if f.album.is_empty() {
        (f.album, f.album_artist) = ("Loose songs".into(), f.artist.clone());
        f.key = format!("l|{}", f.artist.to_lowercase());
    } else if f.album_artist.is_empty() {
        let mut d = p.parent().unwrap_or(p);
        if disc_folder(d.file_name().and_then(|n| n.to_str()).unwrap_or("")) { d = d.parent().unwrap_or(d) }
        f.key = format!("f|{}|{}", d.display(), f.album.to_lowercase());
    } else {
        f.key = format!("a|{}|{}", f.album_artist.to_lowercase(), f.album.to_lowercase());
    }
}
/// Files shorter than this many seconds aren't whole albums, so nobody looks for a sheet inside them.
const LONG: f64 = if cfg!(test) { 1.0 } else { 600.0 };
/// In a playlist: which song of the file below is meant.
const PART: &str = "#NOCTURNE-PART:";
/// The sheet in a file's own tags.
fn inner(p: &Path) -> Option<cue::Sheet> {
    let text = std::panic::catch_unwind(|| {
        let mut f = std::fs::File::open(p).ok()?;
        let o = ParseOptions::new().read_properties(false).read_cover_art(false);
        let find = |t: &ApeTag| match t.get("Cuesheet").map(|i| i.value()) { Some(ItemValue::Text(s)) => Some(s.to_string()), _ => None };
        match p.extension()?.to_str()?.to_lowercase().as_str() {
            "flac" => FlacFile::read_from(&mut f, o).ok()?.vorbis_comments()?.get("CUESHEET").map(String::from),
            "ape" => ApeFile::read_from(&mut f, o).ok()?.ape().and_then(find),
            "wv" => WavPackFile::read_from(&mut f, o).ok()?.ape().and_then(find),
            _ => None,
        }
    }).ok().flatten()?;
    Some(cue::Sheet::read(&text))
}
/// Reads a file, and makes several songs of it if there's a sheet that says so, beside it or inside it. There's always at least one.
fn songs(path: &str, mtime: i64, size: i64, art: &Art, sheets: &HashMap<String, cue::Beside>) -> Vec<Found> {
    let f = read(path, mtime, size, art);
    if let Some(b) = sheets.get(path) { return b.sheet.cut(b.file, f, belong) }
    match (f.duration > LONG).then(|| inner(Path::new(path))).flatten() { Some(s) => s.cut(0, f, belong), None => vec![f] }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn words_with_times() {
        let l = timed("[ar:Someone]\n[00:10.50]second\n[00:01][01:02.5]first\n");
        assert_eq!(l.iter().map(|l| (l.at.unwrap(), l.text.as_str())).collect::<Vec<_>>(), [(1.0, "first"), (10.5, "second"), (62.5, "first")]);
        assert_eq!(timed("just\n\nwords [live]").len(), 2);
        let l = timed("[00:10.00][00:20.00] <00:10.00>É <3 <00:10.50>two<00:11.25>\n[00:30] [Bridge: all] <hey>\n[00:40] <00:42>back <00:41>wards");
        assert_eq!((l[0].text.as_str(), l[0].end, l[0].words.iter().map(|w| (w.at, w.from)).collect::<Vec<_>>()), ("É <3 two", Some(11.25), vec![(10.0, 0), (10.5, 5)]));
        assert_eq!((l[1].at, l[1].end, l[1].words[1].at), (Some(20.0), Some(21.25), 20.5));
        assert_eq!((l[2].text.as_str(), l[3].text.as_str(), l[3].words.len()), ("[Bridge: all] <hey>", "back wards", 0));
    }
    #[test]
    fn ratings_from_other_players() {
        use lofty::{config::WriteOptions, tag::{Tag, TagExt, TagType, items::popularimeter::{Popularimeter, StarRating}}, id3::v2::{Id3v2Tag, PopularimeterFrame}};
        let dir = crate::tests_dir().join(format!("nocturne-rate-{}", std::process::id()));
        put(&dir, "tagged.mp3", "a.mp3");
        put(&dir, "tagged.mp3", "b.mp3");
        put(&dir, "tagged.mp3", "c.mp3");
        put(&dir, "tagged.flac", "d.flac");
        for (n, kind) in [("a.mp3", TagType::Id3v2), ("d.flac", TagType::VorbisComments)] { let mut t = Tag::new(kind); t.insert_text(ItemKey::Popularimeter, Popularimeter::musicbee(StarRating::Four, 3).to_string()); t.save_to_path(dir.join(n), WriteOptions::default()).unwrap(); }
        for (n, v) in [("b.mp3", 0), ("c.mp3", 1)] { let mut t = Id3v2Tag::new(); t.insert(Frame::Popularimeter(PopularimeterFrame::new("MusicBee", v, 9))); t.save_to_path(dir.join(n), WriteOptions::default()).unwrap(); }
        let lib = Library::open(&dir.join("data")).unwrap();
        lib.add_folder(dir.to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let s = lib.shelf(0.0).unwrap();
        let of = |n: &str| s.tracks.iter().find(|t| lib.path(t.id).unwrap().ends_with(n)).unwrap().rating;
        assert_eq!([of("a.mp3"), of("b.mp3"), of("c.mp3"), of("d.flac")], [4, 0, 1, 4]);
        drop(lib);
        std::fs::remove_dir_all(&dir).unwrap();
    }
    fn put(dir: &Path, from: &str, to: &str) { let p = dir.join(to); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(from), p).unwrap(); }
    #[test]
    fn songs_out_of_one_file() {
        use lofty::{config::WriteOptions, ogg::tag::VorbisComments, tag::TagExt};
        let dir = crate::tests_dir().join(format!("nocturne-cue-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let m = dir.join("music");
        put(&m, "whole.flac", "A/album.flac");
        let sheet = |n: &str, end: &str| format!("PERFORMER \"Night Bus\"\nTITLE \"Last Stop\"\nREM DATE 2001\nFILE \"{n}\" WAVE\nTRACK 01 AUDIO\nTITLE \"One\"\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nTITLE \"Two\"\nPERFORMER \"Guest\"\nINDEX 00 00:01:00\nINDEX 01 00:01:10\n{end}");
        let three = "TRACK 03 AUDIO\nINDEX 01 00:02:05\n";
        let lib = Library::open(&dir.join("data")).unwrap();
        lib.add_folder(m.to_str().unwrap()).unwrap();
        let go = || { lib.scan(|_, _| {}).unwrap(); let s = lib.shelf(0.0).unwrap(); let mut l: Vec<_> = s.tracks.iter().map(|t| (t.no, t.title.clone(), t.artist.clone(), (t.duration * 1000.0).round() as i64, t.id)).collect(); l.sort(); (l, s.albums.iter().map(|a| (a.title.clone(), a.artist.clone(), a.year)).collect::<Vec<_>>()) };
        let whole = go().0[0].4;
        // The sheet still has the name of the file before it was packed.
        let cue = m.join("A/album.cue");
        std::fs::write(&cue, sheet("album.wav", three)).unwrap();
        let (l, a) = go();
        assert_eq!(a, [("Last Stop".into(), "Night Bus".into(), 2001)]);
        assert_eq!(l.iter().map(|t| (t.0, t.1.as_str(), t.2.as_str(), t.3)).collect::<Vec<_>>(), [(1, "One", "Night Bus", 1133), (2, "Two", "Guest", 933), (3, "Track 3", "Night Bus", 933)]);
        // Put back together, they're the file to the sample. Each can be jumped around in.
        let all = |p: &Path, at: f64| { let mut s = Source::open(p).unwrap(); if at > 0.0 { s.seek(at).unwrap() } let mut v = vec![]; while let Some(b) = s.next().unwrap() { v.extend(b) } v };
        let file = m.join("A/album.flac");
        let ids: Vec<i64> = l.iter().map(|t| t.4).collect();
        let parts: Vec<Vec<f32>> = ids.iter().map(|&i| all(&lib.path(i).unwrap(), 0.0)).collect();
        assert!(parts.concat() == all(&file, 0.0) && parts[0].len() == 85 * 588 * 2);
        assert!(all(&lib.path(ids[1]).unwrap(), 0.5) == parts[1][22050 * 2..] && all(&lib.path(ids[1]).unwrap(), 5.0).is_empty());
        assert_eq!(lib.items(&ids).unwrap().iter().map(|i| i.path.clone()).collect::<Vec<_>>(), ids.iter().map(|&i| lib.path(i).unwrap()).collect::<Vec<_>>());
        assert_ne!(lib.shape(ids[0]).unwrap(), lib.shape(ids[1]).unwrap());
        assert_eq!((lib.all_in(&file), lib.all_in(&cue), lib.all_in(&m)), (ids.clone(), ids.clone(), vec![]));
        // Nothing's read again until something changes, and what's known of a song stays when its sheet does.
        lib.rate(&ids[1..2], 5).unwrap();
        lib.scan(|_, n| assert_eq!(n, 0)).unwrap();
        lib.stale().unwrap();
        assert_eq!(go().0.iter().map(|t| t.4).collect::<Vec<_>>(), ids);
        // A playlist says which of them it means, and one from elsewhere that only knows the file means them all.
        let list = dir.join("a.m3u8");
        lib.write_list(&list, &[ids[2], ids[0]]).unwrap();
        assert!(std::fs::read_to_string(&list).unwrap().lines().all(|l| !l.contains('|')));
        assert_eq!(lib.read_list(&list).unwrap().0.ids, [ids[2], ids[0]]);
        std::fs::write(&list, "music/A/album.flac\nmusic/A/none.flac").unwrap();
        let (r, lost) = lib.read_list(&list).unwrap();
        assert_eq!((r.ids, lost), (ids.clone(), 1));
        // Its tags are the whole file's, so they're left alone.
        let before = std::fs::read(&file).unwrap();
        let e = tags::Edit { id: ids[1], set: [("title".to_string(), "New".to_string())].into(), cover: None };
        assert_eq!((lib.write_tags(&[e], |_| {}).unwrap().saved, std::fs::read(&file).unwrap() == before), (0, true));
        let said = serde_json::to_value(lib.read_tags(&ids[1..2])).unwrap();
        assert_eq!((said[0]["file"].as_str(), said[0]["words"]["title"].as_str(), said[0]["stuck"].is_string()), (Some("album.flac"), Some("Two"), true));
        // A shorter sheet, one that's about something longer, and none at all.
        std::fs::write(&cue, sheet("album.flac", "")).unwrap();
        let l = go().0;
        assert_eq!((l.iter().map(|t| t.4).collect::<Vec<_>>(), l[1].3), (ids[..2].to_vec(), 1867));
        assert_eq!(lib.shelf(0.0).unwrap().tracks.iter().find(|t| t.id == ids[1]).unwrap().rating, 5);
        std::fs::write(&cue, sheet("album.flac", "TRACK 03 AUDIO\nINDEX 01 09:00:00\n")).unwrap();
        assert_eq!(go().0.iter().map(|t| t.4).collect::<Vec<_>>(), [whole]);
        std::fs::write(&cue, sheet("album.flac", &format!("{three}\n"))).unwrap();
        assert_eq!(go().0.len(), 3);
        std::fs::remove_file(&cue).unwrap();
        assert_eq!(go().0.iter().map(|t| t.4).collect::<Vec<_>>(), [whole]);
        // The same, inside the file.
        let mut c = VorbisComments::new();
        c.push("CUESHEET".into(), sheet("whatever.wav", three));
        c.save_to_path(&file, WriteOptions::default()).unwrap();
        assert_eq!(go().0.iter().map(|t| t.4).collect::<Vec<_>>(), ids);
        lib.scan(|_, n| assert_eq!(n, 0)).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn a_scan_from_start_to_finish() {
        let dir = crate::tests_dir().join(format!("nocturne-scan-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (music, data) = (dir.join("music"), dir.join("data"));
        put(&music, "tagged.flac", "A/1.flac");
        put(&music, "tagged.mp3", "A/2.mp3");
        put(&music, "one.flac", "B/plain.flac");
        std::fs::write(music.join("B/broken.mp3"), b"nothing here").unwrap();
        std::fs::write(music.join("B/notes.txt"), b"not music").unwrap();
        let lib = Library::open(&data).unwrap();
        lib.add_folder(music.to_str().unwrap()).unwrap();
        lib.add_folder(music.join("A").to_str().unwrap()).unwrap();
        assert_eq!(lib.folders().unwrap().len(), 1);
        let shown = std::cell::RefCell::new(vec![]);
        lib.scan_showing(|_, _| {}, |c| shown.borrow_mut().push(c.to_string())).unwrap();
        // Each cover's said once while a new collection is read, and it's there to be looked at. After that they aren't.
        let l = shown.take();
        assert!(!l.is_empty() && l.iter().collect::<HashSet<_>>().len() == l.len() && l.iter().all(|c| lib.shelf(0.0).unwrap().albums.iter().any(|a| &a.cover == c)));
        lib.stale().unwrap();
        lib.scan_showing(|_, _| {}, |_| panic!("it isn't new")).unwrap();
        let s = lib.shelf(0.0).unwrap();
        assert_eq!((s.tracks.len(), s.albums.len()), (4, 2));
        let t = s.tracks.iter().find(|t| t.title == "Glass & <b>Rain</b>").unwrap();
        assert_eq!((t.artist.as_str(), t.genre.as_str(), t.year, t.no, t.bpm, t.rate, t.bits), ("Lunaris", "Synthwave", 2021, 3, 104, 44100, 16));
        let a = s.albums.iter().find(|a| a.id == t.album).unwrap();
        assert_eq!((a.title.as_str(), a.artist.as_str(), a.year), ("Moonlit", "Lunaris", 2021));
        assert_eq!(s.tracks.iter().filter(|t| t.album == a.id).count(), 2);
        for z in covers::SIZES { assert!(lib.covers.join(format!("{}-{z}.jpg", a.cover)).exists()) }
        let i = lib.items(&[t.id, 999]).unwrap();
        assert_eq!((i[0].gain, i[0].peak, i.len()), (Some(-7.25), Some(0.91), 2));
        assert_eq!(lib.shape(t.id).unwrap().len(), 400);
        assert_eq!(lib.lyrics(t.id).unwrap().lines.len(), 2);
        // Your own cover, and back again.
        let own = lib.set_cover(a.id, Some(&Path::new(env!("CARGO_MANIFEST_DIR")).join("icon-source.png"))).unwrap();
        assert!(own.own && own.cover != a.cover);
        lib.played(t.id).unwrap();
        lib.scan(|_, n| assert_eq!(n, 0)).unwrap();
        assert!(lib.shelf(0.0).unwrap().albums.iter().any(|x| x.own));
        assert_eq!(lib.set_cover(a.id, None).unwrap().cover, a.cover);
        // Loudness from the file, or measured where it doesn't say. An album needs all of its songs.
        let plain = s.tracks.iter().find(|t| t.title == "plain").unwrap().id;
        assert!(lib.items(&[plain]).unwrap()[0].gain.is_none());
        assert_eq!(lib.unmeasured().unwrap().len(), s.tracks.iter().filter(|t| !t.level).count());
        lib.listen(plain).unwrap();
        let g = lib.items(&[plain]).unwrap()[0].gain.unwrap();
        assert!(g.abs() < 30.0 && g != 0.0, "{g}");
        // Everything else there is to hear, once each. A file that can't be played is only tried once, and one that changes is heard again.
        put(&music, "one.flac", "broken.flac");
        std::fs::write(music.join("broken.flac"), [&std::fs::read(music.join("broken.flac")).unwrap()[..3000], &[0; 3000]].concat()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let left = lib.unheard().unwrap();
        assert!(left.len() >= 3 && !left.contains(&plain));
        for id in left { println!("{:?}", lib.study(id, &mut |f| f()).unwrap()) }
        assert!(lib.unheard().unwrap().is_empty() && lib.study(t.id, &mut |f| f()).unwrap().bpm == 104);
        put(&music, "two.flac", "broken.flac");
        lib.scan(|_, _| {}).unwrap();
        assert_eq!(lib.unheard().unwrap().len(), 1);
        std::fs::remove_file(music.join("broken.flac")).unwrap();
        lib.scan(|_, _| {}).unwrap();
        // Ratings, and reading every file again, which mustn't cost what was worked out or chosen.
        lib.rate(&[t.id, plain], 4).unwrap();
        lib.love(&[t.id], true).unwrap();
        lib.stale().unwrap();
        lib.scan(|_, _| {}).unwrap();
        let now = lib.shelf(0.0).unwrap();
        let of = |id| now.tracks.iter().find(|t| t.id == id).unwrap();
        assert_eq!((of(t.id).rating, of(t.id).love, of(plain).rating, of(plain).level), (4, true, 4, true));
        assert_eq!(lib.items(&[plain]).unwrap()[0].gain, Some(g));
        // Leaving out short songs hides them, and nothing more.
        assert!(lib.shelf(2.0).unwrap().tracks.len() < now.tracks.len() && lib.shelf(0.0).unwrap().tracks.len() == now.tracks.len());
        // Playlists, out to a file and in again.
        let l = lib.keep_list(None, "Mix", None, &[plain, t.id, plain, 999]).unwrap();
        assert_eq!(lib.lists().unwrap()[0].ids, [plain, t.id, plain]);
        lib.keep_list(Some(l.id), "Mix 2", None, &[t.id, plain]).unwrap();
        lib.write_list(&music.join("out.m3u8"), &[t.id, plain]).unwrap();
        std::fs::write(music.join("other.m3u"), "\u{feff}#EXTM3U\r\nb/PLAIN.flac\r\n.\\A\\1.flac\r\nQ:\\old\\B\\plain.flac\r\nmissing.mp3\r\n").unwrap();
        let (a1, lost) = lib.read_list(&music.join("out.m3u8")).unwrap();
        assert_eq!((a1.name.as_str(), &a1.ids[..], lost), ("out", &[t.id, plain][..], 0));
        let (a2, lost) = lib.read_list(&music.join("other.m3u")).unwrap();
        assert_eq!((&a2.ids[..], lost), (&[plain, t.id, plain][..], 1));
        lib.drop_list(a1.id).unwrap();
        // A copy, and back to it.
        let copy = dir.join("copy.db");
        lib.back_up(&copy).unwrap();
        lib.rate(&[plain], 1).unwrap();
        lib.drop_list(l.id).unwrap();
        lib.restore(&copy).unwrap();
        assert_eq!((lib.lists().unwrap().len(), lib.shelf(0.0).unwrap().tracks.iter().find(|t| t.id == plain).unwrap().rating), (2, 4));
        assert!(data.join("library-before-restore.db").exists() && lib.restore(&music.join("A/1.flac")).is_err() && lib.restore(&music.join("nothing")).is_err());
        lib.weekly().unwrap();
        lib.weekly().unwrap();
        assert_eq!(std::fs::read_dir(data.join("copies")).unwrap().count(), 1);
        assert_eq!((lib.find(&music.join("b/PLAIN.flac")), lib.find(&dir)), (Some(plain), None));
        // A file that goes away and comes back keeps its plays.
        std::fs::rename(music.join("A"), dir.join("A")).unwrap();
        lib.scan(|_, _| {}).unwrap();
        assert_eq!(lib.shelf(0.0).unwrap().tracks.len(), 2);
        std::fs::rename(dir.join("A"), music.join("A")).unwrap();
        lib.scan(|_, _| {}).unwrap();
        assert_eq!(lib.shelf(0.0).unwrap().tracks.iter().find(|x| x.id == t.id).unwrap().plays, 1);
        // An unplugged drive isn't an empty one.
        std::fs::rename(&music, dir.join("away")).unwrap();
        lib.scan(|_, _| {}).unwrap();
        assert_eq!(lib.shelf(0.0).unwrap().tracks.len(), 4);
        lib.drop_folder(music.to_str().unwrap()).unwrap();
        assert_eq!(lib.shelf(0.0).unwrap().tracks.len(), 0);
        drop(lib);
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn tags_in_every_format() {
        let dir = crate::tests_dir().join(format!("nocturne-tags-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let names = ["whole.opus", "whole.wv", "whole.ape", "std.wma", "dsd64.dsf", "dst.dff"];
        for n in names { put(&dir, n, &format!("m/{n}")) }
        for n in ["hi.wma", "dsd.wv"] { put(&dir, n, &format!("m/{n}")) }
        let lib = Library::open(&dir.join("data")).unwrap();
        lib.add_folder(dir.join("m").to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let s = lib.shelf(0.0).unwrap();
        assert_eq!(s.tracks.len(), 8);
        for n in names {
            let t = s.tracks.iter().find(|t| lib.path(t.id).unwrap().ends_with(n)).unwrap();
            assert_eq!((t.title.as_str(), t.artist.as_str(), t.genre.as_str(), t.year, t.no, t.disc, t.bpm), ("Säg 雨", "Halden", "Synthwave", 2021, 3, 2, 104), "{n}");
            let a = s.albums.iter().find(|a| a.id == t.album).unwrap();
            assert!(a.title == "Moonlit" && lib.covers.join(format!("{}-{}.jpg", a.cover, covers::SIZES[0])).exists(), "{n}");
            let src = Source::open(&lib.path(t.id).unwrap()).unwrap();
            let long = if n.starts_with("ds") { 0.52 } else { 3.0 };
            assert!((t.duration - long).abs() < 0.05, "{n}: {}", t.duration);
            assert!(t.rate == src.rate || t.bits == 1 && t.rate == 2822400, "{n}: {} {}", t.rate, t.bits);
            assert!((lib.items(&[t.id]).unwrap()[0].gain.unwrap() + 7.25).abs() < 0.01, "{n}");
            assert_eq!(lib.lyrics(t.id).unwrap().lines.len(), 2, "{n}");
            assert_eq!(lib.shape(t.id).unwrap().len(), 400, "{n}");
        }
        let by = |n: &str| s.tracks.iter().find(|t| lib.path(t.id).unwrap().ends_with(n)).map(|t| (t.rate, t.bits)).unwrap();
        assert_eq!((by("hi.wma"), by("dsd.wv")), ((96000, 24), (2822400, 1)));
        // Each one's own cover, not one borrowed from the album.
        for n in names {
            let art = Art { lib: &lib, done: Default::default(), dirs: Default::default() };
            assert!(read(dir.join("m").join(n).to_str().unwrap(), 0, 0, &art).cover.is_some(), "{n}");
        }
        drop(lib);
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn gains() { assert_eq!(number("-6.50 dB"), Some(-6.5)); assert_eq!(number("+1.2dB"), Some(1.2)); assert_eq!(number("0.98"), Some(0.98)); assert_eq!(number(""), None) }
}
