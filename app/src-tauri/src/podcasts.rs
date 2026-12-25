//! Podcasts: the shows you follow, how far you've got in their episodes, and the episodes themselves, which are downloaded into a folder of
//! their own. Nothing here goes online by itself, only when you search, follow, look for new ones or download one. Shows are found in
//! Apple's directory, which anybody may ask, and everything else comes from wherever a show keeps its feed.
use crate::{audio::{decode::Source, engine::Item, live::{NAME, frames::{Found as Bit, Frames, Kind}, net::{Fail, Line, address, ask}}}, covers::Palette, feeds::{self, Feed}, library::{Library, now, say}, stations::Directory};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::{collections::{HashMap, HashSet, VecDeque}, fs::File, io::{Read, Write}, path::{Path, PathBuf}, sync::{Arc, Mutex, atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed}}, time::{Duration, Instant}};
use ureq::ResponseExt;
use url::Url;

type Res<T> = Result<T, String>;

/// The engine and the window know an episode by its number with this added, so it's never mistaken for a song.
pub const EPISODE: i64 = 1 << 40;

/// `strip` is its latest episodes, newest first: which, how long, how far in you are, and 1 for heard, 2 for new, 4 for downloaded.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Show { pub id: i64, pub url: String, pub name: String, pub by: String, pub about: String, pub home: String, pub art: String, pub cover: String, pub palette: Option<Palette>, pub serial: bool, pub speed: Option<f64>, pub looked: i64, pub trouble: String, pub count: u32, pub left: u32, pub fresh: u32, pub got: u32, pub last: i64, pub strip: Vec<(i64, f64, f64, u8)> }
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Episode { pub id: i64, pub show: i64, pub title: String, pub at: i64, pub secs: f64, pub size: i64, pub no: u32, pub season: u32, pub place: f64, pub heard: bool, pub fresh: bool, pub got: bool }
/// A show in the directory.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Found { pub name: String, pub by: String, pub url: String, pub art: String, pub kind: String, pub count: u32, pub last: i64 }
/// A show you're thinking of following. `id` is there if you already do.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Peek { pub id: Option<i64>, pub url: String, pub name: String, pub by: String, pub about: String, pub home: String, pub art: String, pub serial: bool, pub episodes: Vec<Episode> }
/// How a download's going. Once it's here, `e` is the episode as it is now.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Fetch { pub id: i64, pub state: &'static str, pub done: u64, pub of: u64, pub note: String, pub e: Option<Episode> }

/// A feed as it arrived. `tag` and `since` are handed back next time, so it's only sent again if it's changed.
#[derive(Clone)]
struct Got { url: String, tag: String, since: String, feed: Arc<Feed> }

pub fn prepare(db: &Connection) -> Res<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS shows(id INTEGER PRIMARY KEY, url TEXT UNIQUE NOT NULL, name TEXT NOT NULL, by TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', home TEXT NOT NULL DEFAULT '', art TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT '', tag TEXT NOT NULL DEFAULT '', since TEXT NOT NULL DEFAULT '', serial INT NOT NULL DEFAULT 0, speed REAL, looked INT NOT NULL DEFAULT 0, trouble TEXT NOT NULL DEFAULT '', added INT NOT NULL);
        CREATE TABLE IF NOT EXISTS episodes(id INTEGER PRIMARY KEY, show INT NOT NULL REFERENCES shows(id) ON DELETE CASCADE, guid TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, at INT NOT NULL, secs REAL NOT NULL, size INT NOT NULL, no INT NOT NULL, season INT NOT NULL, place REAL NOT NULL DEFAULT 0, heard INT NOT NULL DEFAULT 0, fresh INT NOT NULL DEFAULT 0, last INT NOT NULL DEFAULT 0, file TEXT, loud REAL, top REAL, shape BLOB, about TEXT NOT NULL DEFAULT '', UNIQUE(show,guid));
        CREATE INDEX IF NOT EXISTS by_show ON episodes(show, at);").map_err(say)
}

fn show(r: &rusqlite::Row) -> rusqlite::Result<Show> {
    let palette = match r.get::<_, Option<String>>(12)? { Some(a) => Some([a, r.get(13)?, r.get(14)?]), None => None };
    Ok(Show { id: r.get(0)?, url: r.get(1)?, name: r.get(2)?, by: r.get(3)?, about: r.get(4)?, home: r.get(5)?, art: r.get(6)?, cover: if palette.is_some() { r.get(7)? } else { String::new() }, serial: r.get(8)?, speed: r.get(9)?, looked: r.get(10)?, trouble: r.get(11)?, palette, ..Default::default() })
}
const EP: &str = "SELECT id,show,title,at,secs,size,no,season,place,heard,fresh,file FROM episodes";
fn episode(r: &rusqlite::Row) -> rusqlite::Result<Episode> {
    // Somebody may have tidied the folder up by hand.
    let got = r.get::<_, Option<String>>(11)?.is_some_and(|f| Path::new(&f).exists());
    Ok(Episode { id: r.get(0)?, show: r.get(1)?, title: r.get(2)?, at: r.get(3)?, secs: r.get(4)?, size: r.get(5)?, no: r.get(6)?, season: r.get(7)?, place: r.get(8)?, heard: r.get(9)?, fresh: r.get(10)?, got })
}

/// Puts what a feed says beside what's already known. Episodes that have gone from the feed stay, because you may have started one, and
/// what you've heard is never touched. Says how many are new.
fn merge(db: &Connection, id: i64, f: &Feed, first: bool) -> Res<usize> {
    let had: Vec<(i64, String, String, i64)> = { let mut q = db.prepare("SELECT id,guid,url,at FROM episodes WHERE show=?").map_err(say)?; q.query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
    let (guids, urls): (HashMap<&str, i64>, HashMap<&str, i64>) = (had.iter().map(|h| (h.1.as_str(), h.0)).collect(), had.iter().map(|h| (h.2.as_str(), h.0)).collect());
    // Of a show you've only just followed, only the latest counts as new. Later on, an old one turning up isn't news either.
    let newest = if first { f.items.iter().map(|i| i.at).max().unwrap_or(0) } else { had.iter().map(|h| h.3).max().unwrap_or(0) - 14 * 86400 };
    let (mut put, mut new) = (db.prepare("INSERT OR IGNORE INTO episodes(show,guid,title,url,at,secs,size,no,season,about,fresh) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)").map_err(say)?, 0);
    let mut change = db.prepare("UPDATE episodes SET title=?2,url=?3,at=?4,secs=CASE WHEN file IS NULL AND ?5>0 THEN ?5 ELSE secs END,size=CASE WHEN file IS NULL THEN ?6 ELSE size END,no=?7,season=?8,about=?9 WHERE id=?1 AND (title,url,at,no,season,about) IS NOT (?2,?3,?4,?7,?8,?9)").map_err(say)?;
    // Oldest first, so that ones with no date still come in the right order.
    for (n, i) in f.items.iter().enumerate().rev() {
        if let Some(&was) = guids.get(i.guid.as_str()).or_else(|| urls.get(i.url.as_str())) { change.execute(params![was, i.title, i.url, i.at, i.secs, i.size, i.no, i.season, i.about]).map_err(say)?; continue }
        let fresh = if !first { i.at == 0 || i.at > newest } else if newest == 0 { n == 0 } else { i.at == newest };
        new += put.execute(params![id, i.guid, i.title, i.url, i.at, i.secs, i.size, i.no, i.season, i.about, fresh]).map_err(say)?;
    }
    Ok(new)
}

impl Library {
    pub fn shows(&self) -> Res<Vec<Show>> { self.shows_by("1", 0) }
    pub fn show(&self, id: i64) -> Res<Show> { self.shows_by("s.id=?1", id)?.pop().ok_or_else(|| "you don’t follow that podcast any more".into()) }
    fn shows_by(&self, which: &str, id: i64) -> Res<Vec<Show>> {
        let db = self.db();
        let mut q = db.prepare(&format!("SELECT s.id,s.url,s.name,s.by,s.about,s.home,s.art,s.cover,s.serial,s.speed,s.looked,s.trouble,c.a,c.b,c.c FROM shows s LEFT JOIN covers c ON c.name=s.cover WHERE {which} AND ?1=?1 ORDER BY s.id")).map_err(say)?;
        let mut l: Vec<Show> = q.query_map([id], show).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        let mut sum = db.prepare("SELECT COUNT(*),COALESCE(SUM(heard=0),0),COALESCE(SUM(fresh),0),COUNT(file),COALESCE(MAX(at),0) FROM episodes WHERE show=?").map_err(say)?;
        let mut strip = db.prepare("SELECT id,secs,place,heard,fresh,file IS NOT NULL FROM episodes WHERE show=? ORDER BY at DESC,id DESC LIMIT 60").map_err(say)?;
        for s in &mut l {
            (s.count, s.left, s.fresh, s.got, s.last) = sum.query_row([s.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))).map_err(say)?;
            s.strip = strip.query_map([s.id], |r| { let (secs, at): (f64, f64) = (r.get(1)?, r.get(2)?); Ok((r.get(0)?, secs, if secs > 0.0 { (at / secs).min(1.0) } else { 0.0 }, r.get::<_, u8>(3)? | r.get::<_, u8>(4)? << 1 | r.get::<_, u8>(5)? << 2)) }).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        }
        Ok(l)
    }
    pub fn episodes(&self, show: i64) -> Res<Vec<Episode>> {
        let db = self.db();
        let mut q = db.prepare(&format!("{EP} WHERE show=? ORDER BY at DESC,id DESC")).map_err(say)?;
        q.query_map([show], episode).map_err(say)?.collect::<Result<_, _>>().map_err(say)
    }
    pub fn one_episode(&self, id: i64) -> Res<Episode> { self.db().query_row(&format!("{EP} WHERE id=?"), [id], episode).optional().map_err(say)?.ok_or_else(|| "that episode isn’t there any more".into()) }
    /// What there is to hear: the ones you're in the middle of, then the ones that are ready, then the new ones.
    pub fn waiting(&self) -> Res<Vec<Episode>> {
        let db = self.db();
        let mut l = vec![];
        for w in ["place>0 ORDER BY last DESC", "place=0 AND heard=0 AND file IS NOT NULL ORDER BY at,id", "place=0 AND heard=0 AND file IS NULL AND fresh=1 ORDER BY at DESC,id DESC"] {
            let mut q = db.prepare(&format!("{EP} WHERE {w} LIMIT 80")).map_err(say)?;
            for e in q.query_map([], episode).map_err(say)? { l.push(e.map_err(say)?) }
        }
        Ok(l)
    }
    pub fn notes(&self, id: i64) -> Res<String> { self.db().query_row("SELECT about FROM episodes WHERE id=?", [id], |r| r.get(0)).map_err(say) }

    /// Marks episodes as heard, or as not started.
    pub fn mark_episodes(&self, ids: &[i64], heard: bool) -> Res<()> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        for id in ids { tx.execute("UPDATE episodes SET heard=?2, place=0, fresh=0 WHERE id=?1", params![id, heard]).map_err(say)?; }
        tx.commit().map_err(say)
    }
    /// Remembers how far into an episode you are.
    pub fn spot(&self, id: i64, at: f64) -> Res<()> { self.db().execute("UPDATE episodes SET place=?2, last=?3, fresh=0 WHERE id=?1", params![id, if at.is_finite() { at.max(0.0) } else { 0.0 }, now()]).map(drop).map_err(say) }
    pub fn show_speed(&self, id: i64, speed: Option<f64>) -> Res<()> { self.db().execute("UPDATE shows SET speed=?2 WHERE id=?1", params![id, speed.map(|v| v.clamp(0.5, 3.0))]).map(drop).map_err(say) }

    pub(crate) fn episode_file(&self, id: i64) -> Res<PathBuf> { self.db().query_row("SELECT file FROM episodes WHERE id=?", [id], |r| r.get::<_, Option<String>>(0)).optional().map_err(say)?.flatten().map(PathBuf::from).ok_or_else(|| "that episode hasn’t been downloaded".into()) }
    /// An episode, ready for the engine.
    pub fn episode_item(&self, id: i64, speed: f64) -> Res<Item> {
        let path = self.episode_file(id)?;
        let (secs, loud, top): (f64, Option<f64>, Option<f32>) = self.db().query_row("SELECT secs,loud,top FROM episodes WHERE id=?", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(say)?;
        Ok(Item { id: EPISODE + id, talk: Some(speed.clamp(0.5, 3.0) as f32), path, secs, gain: crate::library::level(loud), peak: top, ..Default::default() })
    }
    pub(crate) fn kept_shape(&self, id: i64) -> Res<Option<Vec<u8>>> { self.db().query_row("SELECT shape FROM episodes WHERE id=?", [id], |r| r.get(0)).map_err(say) }
    pub(crate) fn keep_shape(&self, id: i64, shape: &[u8], loud: f64, top: f32) -> Res<()> { self.db().execute("UPDATE episodes SET shape=?2, loud=?3, top=?4 WHERE id=?1", params![id, shape, loud, top]).map(drop).map_err(say) }

    // ---- where they're kept
    pub fn pods_folder(&self) -> PathBuf { self.db().query_row("SELECT value FROM kv WHERE key='podcasts'", [], |r| r.get::<_, String>(0)).ok().filter(|p| !p.is_empty()).map_or_else(|| self.dir.join("podcasts"), PathBuf::from) }
    /// Where new ones go from now on. The ones that are here already stay where they are. None goes back to the usual place.
    pub fn set_pods_folder(&self, to: Option<&str>) -> Res<PathBuf> {
        if let Some(to) = to {
            let p = Path::new(to);
            if !p.is_dir() { return Err("that folder isn’t there".into()) }
            for f in self.folders()? { if p.starts_with(&f) || Path::new(&f).starts_with(p) { return Err(format!("that’s where your music is ({f}). Podcasts need a folder of their own")) } }
        }
        self.save("podcasts", to.unwrap_or(""))?;
        Ok(self.pods_folder())
    }
    /// Every episode that's on this PC, wherever it is, so a look through the music leaves them out.
    pub(crate) fn episode_files(&self) -> Res<HashSet<String>> { let db = self.db(); let mut q = db.prepare("SELECT file FROM episodes WHERE file IS NOT NULL").map_err(say)?; q.query_map([], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say) }
    /// Deletes a downloaded episode. It can always be downloaded again.
    pub fn drop_episode(&self, id: i64) -> Res<Episode> {
        if let Ok(p) = self.episode_file(id) { self.bin(&p)? }
        self.db().execute("UPDATE episodes SET file=NULL WHERE id=?", [id]).map_err(say)?;
        self.one_episode(id)
    }
    fn bin(&self, p: &Path) -> Res<()> {
        match std::fs::remove_file(p) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(format!("it couldn’t be deleted: {e}")), _ => {} }
        // Its folder goes too, if that was the last one in it. Windows won't delete one with anything in.
        if let Some(d) = p.parent().filter(|d| *d != self.pods_folder()) { let _ = std::fs::remove_dir(d); }
        Ok(())
    }
    /// Stops following a show, and deletes what was downloaded of it.
    pub fn drop_show(&self, id: i64) -> Res<()> {
        let files: Vec<String> = { let db = self.db(); let mut q = db.prepare("SELECT file FROM episodes WHERE show=? AND file IS NOT NULL").map_err(say)?; q.query_map([id], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        for f in files { self.bin(Path::new(&f))? }
        self.db().execute("DELETE FROM shows WHERE id=?", [id]).map(drop).map_err(say)
    }
    pub fn write_shows(&self, to: &Path) -> Res<usize> {
        let l: Vec<_> = self.shows()?.into_iter().map(|s| (s.name, s.url, s.home)).collect();
        if l.is_empty() { return Err("you don’t follow any podcasts yet".into()) }
        std::fs::write(to, feeds::write_outline(&l)).map_err(say)?;
        Ok(l.len())
    }

    fn followed(&self, url: &str) -> Option<i64> { self.db().query_row("SELECT id FROM shows WHERE url=?", [url], |r| r.get(0)).ok() }
    /// Writes down a feed, for a show that's new or one that's already followed.
    fn take_feed(&self, id: Option<i64>, g: &Got) -> Res<(i64, usize)> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        let f = &g.feed;
        let id = match id {
            Some(id) => {
                tx.execute("UPDATE shows SET name=?2,by=?3,about=?4,home=?5,art=?6,serial=?7 WHERE id=?1", params![id, f.name, f.by, f.about, f.home, f.art, f.serial]).map_err(say)?;
                // It may have moved to where another one you follow already is.
                let _ = tx.execute("UPDATE shows SET url=?2 WHERE id=?1", params![id, g.url]);
                id
            }
            None => { tx.execute("INSERT INTO shows(url,name,by,about,home,art,serial,added) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)", params![g.url, f.name, f.by, f.about, f.home, f.art, f.serial, now()]).map_err(say)?; tx.last_insert_rowid() }
        };
        let first = tx.query_row("SELECT NOT EXISTS(SELECT 1 FROM episodes WHERE show=?)", [id], |r| r.get(0)).map_err(say)?;
        let new = merge(&tx, id, f, first)?;
        tx.execute("UPDATE shows SET tag=?2,since=?3,looked=?4,trouble='' WHERE id=?1", params![id, g.tag, g.since, now()]).map_err(say)?;
        tx.commit().map_err(say)?;
        Ok((id, new))
    }
}

type Tell = Arc<dyn Fn(Fetch) + Send + Sync>;
#[derive(Default)]
struct Jobs { list: VecDeque<i64>, on: Option<(i64, Arc<Line>)>, busy: bool }

pub struct Pods { apple: String, agent: ureq::Agent, peeked: Mutex<Option<(Got, Instant)>>, jobs: Mutex<Jobs>, looking: AtomicBool }
/// A feed that's longer than this isn't one.
const MOST: u64 = 48 << 20;

fn trouble(e: ureq::Error) -> String {
    match e {
        ureq::Error::StatusCode(401 | 403) => "it turned Nocturne away. It may be for people who pay for it",
        ureq::Error::StatusCode(404 | 410) => "there’s no podcast at that address any more",
        ureq::Error::StatusCode(_) => "the place it’s kept is having trouble. Try again in a little while",
        ureq::Error::BodyExceedsLimit(_) => "that’s far too long to be a podcast feed",
        ureq::Error::HostNotFound => "its address couldn’t be found. Is this PC online?",
        _ => "it couldn’t be reached",
    }.into()
}
/// An address however it was copied: podcast apps have their own ways of writing them.
fn tidy_address(s: &str) -> Res<Url> {
    let s = s.trim();
    let low = s.to_ascii_lowercase();
    let cut = ["feed:", "pcast:", "itpc:", "podcast:", "podcasts:", "rss:"].iter().find(|p| low.starts_with(*p)).map_or(s, |p| s[p.len()..].trim_start_matches('/'));
    let u = address(cut).map_err(|e| e.say)?;
    if u.host_str().is_some_and(|h| h.ends_with("spotify.com") && !h.starts_with("anchor")) { return Err("Spotify doesn’t give out its feeds. Search for the show by name instead".into()) }
    Ok(u)
}

impl Pods {
    pub fn new() -> Pods { Pods::at("https://itunes.apple.com") }
    fn at(apple: &str) -> Pods {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        let agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(45))).timeout_connect(Some(Duration::from_secs(10))).user_agent(NAME).tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build()).build().into();
        Pods { apple: apple.into(), agent, peeked: Mutex::default(), jobs: Mutex::default(), looking: false.into() }
    }

    // ---- finding them
    fn apple(&self, path: &str, ask: &[(&str, &str)]) -> Res<Vec<serde_json::Value>> {
        let mut q = self.agent.get(format!("{}/{path}", self.apple));
        for (k, v) in ask { if !v.is_empty() { q = q.query(*k, *v) } }
        let s = q.call().and_then(|mut r| r.body_mut().with_config().limit(8 << 20).read_to_string()).map_err(|e| match e { ureq::Error::StatusCode(_) => "Apple’s directory is busy. Try again in a minute", _ => "couldn’t reach Apple’s directory" })?;
        let v: serde_json::Value = serde_json::from_str(&s).map_err(|_| "Apple’s directory sent something Nocturne can’t read")?;
        Ok(v["results"].as_array().cloned().unwrap_or_default())
    }
    /// `kind` is one of Apple's numbers for a kind of show, which only narrows down what the words find.
    pub fn find(&self, words: &str, kind: &str, country: &str) -> Res<Vec<Found>> {
        let country = if country.len() == 2 && country.bytes().all(|c| c.is_ascii_alphabetic()) { country } else { "US" };
        let l = self.apple("search", &[("media", "podcast"), ("entity", "podcast"), ("limit", "60"), ("country", country), ("genreId", kind), ("term", words.trim())])?;
        let mut had = HashSet::new();
        Ok(l.iter().filter_map(|v| {
            let s = |k: &str| v[k].as_str().unwrap_or("").to_string();
            // Shows that only Apple's own app can play have no feed.
            let url = address(&s("feedUrl")).ok().filter(|_| !s("feedUrl").is_empty())?.to_string();
            had.insert(url.clone()).then(|| Found { name: s("collectionName"), by: s("artistName"), url, art: s("artworkUrl100").replace("100x100", "200x200"), kind: s("primaryGenreName"), count: v["trackCount"].as_u64().unwrap_or(0) as u32, last: feeds::date(&s("releaseDate")).unwrap_or(0) })
        }).collect())
    }

    /// None if it's the same as last time.
    fn get(&self, u: &Url, tag: &str, since: &str) -> Res<Option<(Vec<u8>, Url, String, String)>> {
        let mut q = self.agent.get(u.as_str());
        if !tag.is_empty() { q = q.header("If-None-Match", tag) }
        if !since.is_empty() { q = q.header("If-Modified-Since", since) }
        let mut r = q.call().map_err(trouble)?;
        if r.status().as_u16() == 304 { return Ok(None) }
        let at = Url::parse(&r.get_uri().to_string()).unwrap_or_else(|_| u.clone());
        let head = |k: &str| r.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        let (tag, since) = (head("etag"), head("last-modified"));
        Ok(Some((r.body_mut().with_config().limit(MOST).read_to_vec().map_err(trouble)?, at, tag, since)))
    }
    fn feed(&self, u: &Url, tag: &str, since: &str) -> Res<Option<Got>> {
        let Some((b, at, tag, since)) = self.get(u, tag, since)? else { return Ok(None) };
        let feed = feeds::read(&b, &at)?;
        let g = Got { url: u.to_string(), tag, since, feed: Arc::new(feed) };
        // It says it's moved. Believe it once there's a podcast at the other end.
        if let Some(to) = Url::parse(&g.feed.moved).ok().filter(|to| to != u) && let Ok(Some((b, at, tag, since))) = self.get(&to, "", "") && let Ok(f) = feeds::read(&b, &at) && !f.items.is_empty() { return Ok(Some(Got { url: to.to_string(), tag, since, feed: Arc::new(f) })) }
        Ok(Some(g))
    }
    /// Has a look at whatever's at an address: a feed, a page with a feed, or a show in Apple's directory.
    fn reach(&self, typed: &str) -> Res<Got> {
        let mut u = tidy_address(typed)?;
        if let Some((g, t)) = &*self.peeked.lock().unwrap_or_else(|e| e.into_inner()) && g.url == u.as_str() && t.elapsed() < Duration::from_secs(900) { return Ok(g.clone()) }
        if u.host_str().is_some_and(|h| h.ends_with("apple.com")) && let Some(id) = u.path_segments().and_then(|mut p| p.find_map(|s| s.strip_prefix("id").filter(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit())))) {
            let l = self.apple("lookup", &[("id", id), ("entity", "podcast")])?;
            u = l.iter().find_map(|v| address(v["feedUrl"].as_str().filter(|s| !s.is_empty())?).ok()).ok_or("that one can only be heard in Apple’s own app")?;
        }
        let g = match self.get(&u, "", "")? {
            Some((b, at, tag, since)) => match feeds::read(&b, &at) {
                Ok(f) if f.moved.is_empty() || f.moved == u.as_str() => Got { url: u.to_string(), tag, since, feed: Arc::new(f) },
                Ok(_) => self.feed(&u, "", "")?.ok_or("it couldn’t be reached")?,
                Err(e) => { let to = feeds::beside(&b, &at).filter(|to| *to != u).ok_or(e)?; self.feed(&to, "", "")?.ok_or("it couldn’t be reached")? }
            },
            None => return Err("it couldn’t be reached".into()),
        };
        *self.peeked.lock().unwrap_or_else(|e| e.into_inner()) = Some((g.clone(), Instant::now()));
        Ok(g)
    }
    pub fn peek(&self, lib: &Library, typed: &str) -> Res<Peek> {
        let g = self.reach(typed)?;
        let f = &g.feed;
        let mut l: Vec<Episode> = f.items.iter().map(|i| Episode { title: i.title.clone(), at: i.at, secs: i.secs, size: i.size, no: i.no, season: i.season, ..Default::default() }).collect();
        l.sort_by_key(|e| std::cmp::Reverse(e.at));
        Ok(Peek { id: lib.followed(&g.url), name: f.name.clone(), by: f.by.clone(), about: f.about.clone(), home: f.home.clone(), art: f.art.clone(), serial: f.serial, episodes: l, url: g.url })
    }
    pub fn follow(&self, lib: &Library, dir: &Directory, typed: &str) -> Res<Show> {
        let g = self.reach(typed)?;
        let id = match lib.followed(&g.url) { Some(id) => id, None => lib.take_feed(None, &g)?.0 };
        self.face(lib, dir, id);
        lib.show(id)
    }
    /// Its picture. A drawn one stands in for one that won't come, which is tried again after a week.
    fn face(&self, lib: &Library, dir: &Directory, id: i64) {
        let Ok(s) = lib.show(id) else { return };
        if let Ok(Some(l)) = lib.logo(dir, &s.art, Some(&s.name)) && l.cover != s.cover { let _ = lib.db().execute("UPDATE shows SET cover=?2 WHERE id=?1", params![id, l.cover]); }
    }

    /// Asks each show whether there's anything new, a few at a time. `tell` hears (done, of). Says how many episodes there were, or None if
    /// it's at it already.
    pub fn look(&self, lib: &Library, dir: &Directory, only: Option<i64>, tell: impl Fn(usize, usize) + Sync) -> Res<Option<usize>> {
        if self.looking.swap(true, Relaxed) { return Ok(None) }
        let r = self.look_through(lib, dir, only, &tell);
        self.looking.store(false, Relaxed);
        r.map(Some)
    }
    fn look_through(&self, lib: &Library, dir: &Directory, only: Option<i64>, tell: &(impl Fn(usize, usize) + Sync)) -> Res<usize> {
        let l: Vec<(i64, String, String, String)> = { let db = lib.db(); let mut q = db.prepare("SELECT id,url,tag,since FROM shows WHERE ?1 IS NULL OR id=?1").map_err(say)?; q.query_map([only], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        let new = AtomicUsize::new(0);
        each(&l, tell, |(id, url, tag, since)| {
            let r = Url::parse(url).map_err(say).and_then(|u| self.feed(&u, tag, since));
            let r = match r {
                Ok(Some(g)) => lib.take_feed(Some(*id), &g).map(|n| { new.fetch_add(n.1, Relaxed); }),
                Ok(None) => lib.db().execute("UPDATE shows SET looked=?2, trouble='' WHERE id=?1", params![id, now()]).map(drop).map_err(say),
                Err(e) => Err(e),
            };
            if let Err(e) = r { let _ = lib.db().execute("UPDATE shows SET trouble=?2 WHERE id=?1", params![id, e]); }
            self.face(lib, dir, *id);
        });
        Ok(new.into_inner())
    }
    /// Follows everything in a list from another app. One that can't be reached is followed all the same, and says so. Hands back how many
    /// were added, how many you had, and how many couldn't be reached.
    pub fn read_shows(&self, lib: &Library, dir: &Directory, from: &Path, tell: impl Fn(usize, usize) + Sync) -> Res<(usize, usize, usize)> {
        let l = feeds::outline(&std::fs::read(from).map_err(say)?)?;
        let (added, had, lost) = (AtomicUsize::new(0), AtomicUsize::new(0), AtomicUsize::new(0));
        each(&l, &tell, |(name, url)| {
            let Ok(u) = tidy_address(url) else { lost.fetch_add(1, Relaxed); return };
            if lib.followed(u.as_str()).is_some() { had.fetch_add(1, Relaxed); return }
            match self.feed(&u, "", "") {
                Ok(Some(g)) => { if lib.followed(&g.url).is_some() { had.fetch_add(1, Relaxed); } else if let Ok((id, _)) = lib.take_feed(None, &g) { added.fetch_add(1, Relaxed); self.face(lib, dir, id) } }
                r => {
                    lost.fetch_add(1, Relaxed);
                    let why = r.err().unwrap_or_default();
                    let _ = lib.db().execute("INSERT OR IGNORE INTO shows(url,name,trouble,added) VALUES(?1,?2,?3,?4)", params![u.as_str(), if name.is_empty() { u.host_str().unwrap_or("A podcast") } else { name }, why, now()]);
                    if let Some(id) = lib.followed(u.as_str()) { self.face(lib, dir, id) }
                }
            }
        });
        Ok((added.into_inner(), had.into_inner(), lost.into_inner()))
    }

    // ---- downloading
    fn jobs(&self) -> std::sync::MutexGuard<'_, Jobs> { self.jobs.lock().unwrap_or_else(|e| e.into_inner()) }
    /// Puts an episode in line to be downloaded, at the front if you're waiting to hear it. They come one at a time, on a thread that's only
    /// there while there's something to do.
    pub fn fetch(self: &Arc<Self>, lib: &Arc<Library>, id: i64, first: bool, tell: Tell) {
        let mut j = self.jobs();
        if j.on.as_ref().is_some_and(|o| o.0 == id) { return }
        j.list.retain(|x| *x != id);
        if first { j.list.push_front(id) } else { j.list.push_back(id) }
        tell(Fetch { id, state: "waiting", ..Default::default() });
        if std::mem::replace(&mut j.busy, true) { return }
        drop(j);
        let (me, lib) = (self.clone(), lib.clone());
        std::thread::spawn(move || loop {
            let (id, line) = { let mut j = me.jobs(); let Some(id) = j.list.pop_front() else { j.busy = false; return }; let l = Arc::new(Line::default()); j.on = Some((id, l.clone())); (id, l) };
            let r = me.bring(&lib, id, &line, &tell);
            me.jobs().on = None;
            tell(match r {
                Ok(e) => Fetch { id, state: "here", e: Some(e), ..Default::default() },
                // It's been said already.
                Err(_) if line.is_cut() => continue,
                Err(note) => Fetch { id, state: "failed", note, ..Default::default() },
            });
        });
    }
    pub fn stop_fetch(&self, id: i64, tell: &Tell) {
        let mut j = self.jobs();
        let n = j.list.len();
        j.list.retain(|x| *x != id);
        // Said at once: the other end can take a few seconds to let go.
        let on = j.on.take_if(|o| o.0 == id);
        if let Some((_, l)) = &on { l.cut() }
        if on.is_some() || j.list.len() < n { drop(j); tell(Fetch { id, state: "off", ..Default::default() }) }
    }

    fn bring(&self, lib: &Library, id: i64, line: &Line, tell: &Tell) -> Res<Episode> {
        let (url, title, at, guess, show): (String, String, i64, i64, String) = lib.db().query_row("SELECT e.url,e.title,e.at,e.size,s.name FROM episodes e JOIN shows s ON s.id=e.show WHERE e.id=?", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))).map_err(|_| "that episode isn’t there any more")?;
        if let Ok(p) = lib.episode_file(id) && p.exists() { return lib.one_episode(id) }
        let (dir, guess) = (lib.pods_folder(), guess.max(0) as u64);
        let room = |e: std::io::Error| if e.kind() == std::io::ErrorKind::StorageFull { "there’s no room left on the drive".to_string() } else { format!("it couldn’t be written to {}: {e}", dir.display()) };
        std::fs::create_dir_all(&dir).map_err(room)?;
        let part = dir.join(format!("nocturne-{id}.part"));
        tell(Fetch { id, state: "coming", of: guess, ..Default::default() });
        let r = pull(&Url::parse(&url).map_err(say)?, &part, line, |done, of| tell(Fetch { id, state: "coming", done, of: if of > 0 { of } else { guess }, ..Default::default() }), &room).and_then(|_| {
            let kind = sniff(&part).or_else(|| Some(feeds::ending(&url)).filter(|e| crate::audio::decode::EXTENSIONS.contains(&e.as_str()))).unwrap_or_else(|| "mp3".into());
            let name = safe(&if at > 0 { format!("{} {title}", feeds::day(at)) } else { title }, 110, "Podcast");
            let home = dir.join(safe(&show, 60, "Podcast"));
            std::fs::create_dir_all(&home).map_err(room)?;
            let to = (1..).map(|n| home.join(if n == 1 { format!("{name}.{kind}") } else { format!("{name} ({n}).{kind}") })).find(|p| !p.exists()).unwrap_or_default();
            std::fs::rename(&part, &to).map_err(room)?;
            let Some(secs) = measure(&to) else { lib.bin(&to)?; return Err("what came isn’t sound Nocturne can play".into()) };
            let size = to.metadata().map_or(0, |m| m.len());
            // Stopped, or the show was let go, while the last of it was being looked at.
            if line.is_cut() || lib.db().execute("UPDATE episodes SET file=?2,secs=?3,size=?4,shape=NULL,loud=NULL,top=NULL WHERE id=?1", params![id, to.to_str(), secs, size as i64]).map_err(say)? == 0 { lib.bin(&to)?; return Err("stopped".into()) }
            lib.one_episode(id)
        });
        let _ = std::fs::remove_file(&part);
        r
    }
    /// Deletes what's left of downloads that were cut off when the app closed.
    pub fn sweep(&self, lib: &Library) {
        if self.jobs().busy { return }
        for e in std::fs::read_dir(lib.pods_folder()).into_iter().flatten().flatten() { if e.file_name().to_str().is_some_and(|n| n.strip_prefix("nocturne-").and_then(|n| n.strip_suffix(".part")).is_some_and(|n| n.parse::<i64>().is_ok())) { let _ = std::fs::remove_file(e.path()); } }
    }
}

/// Does something for each of a list, four at a time.
fn each<T: Sync>(l: &[T], tell: &(impl Fn(usize, usize) + Sync), f: impl Fn(&T) + Sync) {
    let (at, done) = (AtomicUsize::new(0), AtomicUsize::new(0));
    tell(0, l.len());
    std::thread::scope(|s| for _ in 0..l.len().min(4) { s.spawn(|| while let Some(x) = l.get(at.fetch_add(1, Relaxed)) { f(x); tell(done.fetch_add(1, Relaxed) + 1, l.len()) }); });
}

/// Brings a file down, picking up where it was if the connection drops, as long as it's still the same file. Some are put together afresh
/// each time, with different advertising in them, and half of one and half of another would be no good.
fn pull(url: &Url, to: &Path, line: &Line, tell: impl Fn(u64, u64), room: &impl Fn(std::io::Error) -> String) -> Res<()> {
    let (mut had, mut size, mut mark, mut said) = (0u64, 0u64, String::new(), Instant::now());
    let mut f = File::create(to).map_err(room)?;
    let mut why = String::new();
    for go in 0..6 {
        for _ in 0..[0, 5, 10, 20, 40, 80][go] { if line.is_cut() { return Err("stopped".into()) } std::thread::sleep(Duration::from_millis(100)) }
        let more = if had > 0 { format!("Range: bytes={had}-\r\nIf-Range: {mark}\r\n") } else { String::new() };
        let mut r = match ask(url, line, &more) { Ok(r) => r, Err(Fail { say, never }) => { why = plainly(&say); if never || line.is_cut() { break } continue } };
        match r.code {
            200 | 206 => {}
            401 | 403 => return Err("the podcast’s site turned Nocturne away".into()),
            404 | 410 => return Err("it isn’t there any more. Look for new episodes, in case it’s moved".into()),
            416 => { had = 0; continue }
            _ => { why = "the podcast’s site is having trouble".into(); continue }
        }
        if r.head("content-type").is_some_and(|t| t.starts_with("text/html")) { return Err("the podcast’s site sent a web page instead".into()) }
        let long = r.head("content-length").and_then(|n| n.parse::<u64>().ok());
        let same = r.code == 206 && r.head("content-range").is_some_and(|c| c.starts_with(&format!("bytes {had}-")) && c.rsplit('/').next().and_then(|n| n.parse().ok()) == Some(size));
        if !same { if r.code == 206 && had > 0 { (had, size) = (0, 0); f = File::create(to).map_err(room)?; continue } had = 0; size = long.unwrap_or(0); f = File::create(to).map_err(room)?; }
        // Without one of these there's no telling whether it's the same file next time.
        mark = r.head("etag").filter(|e| !e.starts_with("W/")).or_else(|| r.head("last-modified")).unwrap_or("").into();
        let mut b = vec![0; 64 << 10];
        loop {
            match r.body.read(&mut b) {
                Ok(0) => { if size > 0 && had < size { why = "the connection was lost".into(); break } if had == 0 { return Err("the podcast’s site sent nothing".into()) } f.flush().map_err(room)?; tell(had, had); return Ok(()) }
                Ok(n) => { f.write_all(&b[..n]).map_err(room)?; had += n as u64; if said.elapsed() > Duration::from_millis(250) { said = Instant::now(); tell(had, size) } }
                Err(_) => { why = "the connection was lost".into(); break }
            }
        }
        if line.is_cut() { return Err("stopped".into()) }
        if mark.is_empty() { (had, size) = (0, 0); f = File::create(to).map_err(room)? }
    }
    Err(if why.is_empty() { "it couldn’t be downloaded".into() } else { why })
}
/// The network part was written for radio, and says so.
fn plainly(s: &str) -> String { s.replace("the station", "the podcast’s site").replace("that isn’t a station", "that makes no sense") }

/// What kind of file it really is, going by how it begins. Addresses and servers are often wrong about it.
fn sniff(p: &Path) -> Option<String> {
    let mut b = [0; 16];
    File::open(p).ok()?.read_exact(&mut b).ok()?;
    Some(match &b { [b'I', b'D', b'3', ..] => "mp3", [0xff, x, ..] if x & 0xe0 == 0xe0 => if x & 6 == 0 { "aac" } else { "mp3" }, [_, _, _, _, b'f', b't', b'y', b'p', ..] => "m4a", [b'O', b'g', b'g', b'S', ..] => "ogg", [b'f', b'L', b'a', b'C', ..] => "flac", [b'R', b'I', b'F', b'F', ..] => "wav", _ => return None }.into())
}
/// How long a file really is, or None if it can't be played. MP3s are counted through, because ones with advertising put in say how long
/// they were before.
fn measure(p: &Path) -> Option<f64> {
    let mut s = Source::open(p).ok()?;
    if p.extension().is_some_and(|x| x == "mp3") && let Some(t) = count(p) { return Some(t) }
    if let Some(d) = lofty::read_from_path(p).ok().map(|f| { use lofty::file::AudioFile; f.properties().duration().as_secs_f64() }).filter(|d| *d > 0.0) { return Some(d) }
    let mut n = 0;
    while let Ok(Some(b)) = s.next() { n += b.len() / s.ch }
    Some(n as f64 / s.rate as f64)
}
fn count(p: &Path) -> Option<f64> {
    let (mut f, mut fr, mut b, mut t) = (File::open(p).ok()?, Frames::default(), vec![0; 1 << 18], 0.0);
    loop {
        let n = f.read(&mut b).ok()?;
        // Whatever's still inside at the end needs something after it before it's let go.
        fr.push(if n == 0 { &[0; 2048] } else { &b[..n] });
        while let Some(x) = fr.next() { if let Bit::Frame(h, _) = x { if h.kind != Kind::Mp3 { return None } t += h.samples as f64 / h.rate as f64 } }
        if n == 0 { return (t > 0.0).then_some(t) }
    }
}

/// A name Windows will take for a file or a folder. `or` is for when there's nothing left of it.
pub(crate) fn safe(s: &str, most: usize, or: &str) -> String {
    let s: String = s.replace(": ", " - ").chars().map(|c| match c { '/' | '\\' | '|' | ':' => '-', '"' => '\'', '<' | '>' | '*' | '?' => ' ', c if c.is_control() => ' ', c => c }).collect();
    let s: String = s.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(most).collect();
    let s = s.trim_matches(|c: char| c == '.' || c == ' ');
    let stem = s.split('.').next().unwrap_or("").to_ascii_uppercase();
    if s.is_empty() { or.into() } else if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT"))) { format!("_{s}") } else { s.into() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{net::TcpListener, sync::mpsc::{Receiver, channel}};

    fn lib(n: &str) -> Arc<Library> { let d = crate::tests_dir().join(format!("nocturne-pods-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); Arc::new(Library::open(&d).unwrap()) }
    /// Its number, headers and body, and how many bytes to send before hanging up.
    type Answer = (u16, Vec<(&'static str, String)>, Vec<u8>, usize);
    /// A pretend podcast site. `f` gets the path and everything that was asked.
    fn web(f: impl Fn(&str, &str) -> Answer + Send + Sync + 'static) -> (String, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let (base, asked, f) = (format!("http://{}", l.local_addr().unwrap()), Arc::new(Mutex::new(vec![])), Arc::new(f));
        let a = asked.clone();
        std::thread::spawn(move || for mut c in l.incoming().flatten() {
            let (a, f) = (a.clone(), f.clone());
            std::thread::spawn(move || {
                let (mut b, mut one) = (vec![], [0]);
                while !b.ends_with(b"\r\n\r\n") && c.read(&mut one).unwrap_or(0) > 0 { b.push(one[0]) }
                let s = String::from_utf8_lossy(&b).to_string();
                a.lock().unwrap().push(s.clone());
                let (code, heads, body, cut) = f(s.split(' ').nth(1).unwrap_or(""), &s);
                let heads: String = heads.iter().map(|(k, v)| format!("{k}: {v}\r\n")).collect();
                let _ = write!(c, "HTTP/1.1 {code} X\r\nContent-Length: {}\r\n{heads}Connection: close\r\n\r\n", body.len()).and_then(|_| c.write_all(&body[..cut.min(body.len())]));
            });
        });
        (base, asked)
    }
    fn plain(b: impl Into<Vec<u8>>) -> Answer { (200, vec![], b.into(), usize::MAX) }
    fn gone() -> Answer { (404, vec![], vec![], usize::MAX) }
    fn data(n: &str) -> Vec<u8> { std::fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(n)).unwrap() }
    fn feed(more: &str, items: &[(&str, &str, i64)]) -> String {
        let i: String = items.iter().map(|(g, u, d)| format!("<item><title>Number {g}</title><guid>{g}</guid><enclosure url='{u}' type='audio/mpeg' length='73394'/><pubDate>{}T00:00:00Z</pubDate><itunes:duration>60</itunes:duration><description>Notes for {g}</description></item>", feeds::day(d * 86400))).collect();
        format!("<rss><channel><title>A Show: Live?</title><itunes:author>Ada</itunes:author>{more}{i}</channel></rss>")
    }
    fn ear() -> (Tell, Receiver<Fetch>) { let (tx, rx) = channel(); let tx = Mutex::new(tx); (Arc::new(move |f| { let _ = tx.lock().unwrap().send(f); }), rx) }
    fn end(rx: &Receiver<Fetch>) -> Fetch { loop { let f = rx.recv_timeout(Duration::from_secs(20)).unwrap(); if matches!(f.state, "here" | "off" | "failed") { return f } } }

    #[test]
    fn following_looking_and_remembering() {
        let now = Arc::new(AtomicUsize::new(0));
        let n = now.clone();
        let (base, asked) = web(move |p, all| match (p, n.load(Relaxed)) {
            ("/page", _) => plain("<html><head><link rel='alternate' type='application/rss+xml' href='/feed'></head></html>"),
            ("/feed", 0) => if all.to_lowercase().contains("if-none-match: \"one\"") { (304, vec![], vec![], 0) } else { (200, vec![("ETag", "\"one\"".into())], feed("", &[("3", "/3.mp3", 20000), ("2", "/2.mp3", 19990), ("1", "/1.mp3", 19980)]).into(), usize::MAX) },
            // One new, one whose number changed, an old one that wasn't there before, and the oldest gone.
            ("/feed", 1) => plain(feed("", &[("4", "/4.mp3", 20010), ("3", "/3.mp3", 20000), ("two", "/2.mp3", 19990), ("0", "/0.mp3", 19000)])),
            ("/feed", 2) => plain(feed(&format!("<itunes:new-feed-url>http://{}/new</itunes:new-feed-url>", all.split("ost: ").nth(1).unwrap().split('\r').next().unwrap()), &[("4", "/4.mp3", 20010)])),
            ("/new", _) => plain(feed("", &[("5", "/5.mp3", 20020), ("4", "/4.mp3", 20010)])),
            _ => gone(),
        });
        let (p, d, lib) = (Pods::at(&base), Directory::at(&base), lib("follow"));
        let k = p.peek(&lib, &format!("{base}/page")).unwrap();
        assert_eq!((k.id, k.name.as_str(), k.by.as_str(), k.url.clone(), k.episodes.len()), (None, "A Show: Live?", "Ada", format!("{base}/feed"), 3));
        // Following asks for nothing more, however the address is written.
        let s = p.follow(&lib, &d, &format!("feed:{}", k.url)).unwrap();
        assert_eq!(asked.lock().unwrap().len(), 2);
        assert_eq!((s.count, s.left, s.fresh, s.got), (3, 3, 1, 0));
        assert!(s.palette.is_some() && p.follow(&lib, &d, &k.url).unwrap().id == s.id && p.peek(&lib, &k.url).unwrap().id == Some(s.id));
        let l = lib.episodes(s.id).unwrap();
        assert_eq!(l.iter().map(|e| (e.title.as_str(), e.fresh)).collect::<Vec<_>>(), [("Number 3", true), ("Number 2", false), ("Number 1", false)]);
        assert_eq!(lib.notes(l[0].id).unwrap(), "Notes for 3");

        // Nothing new: it says it's the same.
        assert_eq!(p.look(&lib, &d, None, |_, _| {}).unwrap(), Some(0));
        lib.spot(l[1].id, 33.0).unwrap();
        lib.mark_episodes(&[l[2].id], true).unwrap();
        now.store(1, Relaxed);
        lib.db().execute("UPDATE shows SET tag=''", []).unwrap();
        assert_eq!(p.look(&lib, &d, Some(s.id), |_, _| {}).unwrap(), Some(2));
        let l = lib.episodes(s.id).unwrap();
        assert_eq!(l.iter().map(|e| (e.title.as_str(), e.fresh, e.place, e.heard)).collect::<Vec<_>>(), [("Number 4", true, 0.0, false), ("Number 3", true, 0.0, false), ("Number two", false, 33.0, false), ("Number 1", false, 0.0, true), ("Number 0", false, 0.0, false)]);
        // In the middle of one, then the new ones.
        assert_eq!(lib.waiting().unwrap().iter().map(|e| e.title.as_str()).collect::<Vec<_>>(), ["Number two", "Number 4", "Number 3"]);
        let s = lib.show(s.id).unwrap();
        assert_eq!((s.count, s.left, s.fresh, s.strip.len()), (5, 4, 2, 5));
        assert_eq!((s.strip[2].2, s.strip[0].3, s.strip[3].3), (0.55, 2, 1));

        // Moved, and it believes it because there's a podcast there.
        now.store(2, Relaxed);
        assert_eq!(p.look(&lib, &d, None, |_, _| {}).unwrap(), Some(1));
        assert_eq!((lib.show(s.id).unwrap().url, lib.show(s.id).unwrap().count), (format!("{base}/new"), 6));
        // The place in an episode is still there when the app starts again.
        let again = Library::open(&lib.dir).unwrap();
        assert_eq!(again.waiting().unwrap()[0].place, 33.0);
        lib.show_speed(s.id, Some(1.5)).unwrap();
        assert_eq!(lib.show(s.id).unwrap().speed, Some(1.5));
        lib.drop_show(s.id).unwrap();
        assert!(lib.shows().unwrap().is_empty() && lib.waiting().unwrap().is_empty());
        for (a, e) in [("open.spotify.com/show/1", "Spotify"), (&format!("{base}/none"), "no podcast"), ("http://127.0.0.1:1/x", "reached"), ("file:///c:/x", "http")] { let r = p.peek(&lib, a).unwrap_err(); assert!(r.contains(e), "{a}: {r}") }
    }

    #[test]
    fn the_directory() {
        let (base, asked) = web(|p, all| {
            let host = all.split("ost: ").nth(1).unwrap().split('\r').next().unwrap();
            if p.starts_with("/search") { plain(format!(r#"{{"resultCount":3,"results":[{{"collectionName":"One","artistName":"Ada","feedUrl":"http://a.b/1","artworkUrl100":"http://a.b/x/100x100bb.jpg","primaryGenreName":"News","trackCount":12,"releaseDate":"2026-12-22T09:00:00Z"}},{{"collectionName":"Only on Apple"}},{{"collectionName":"One again","feedUrl":"http://a.b/1"}}]}}"#)) }
            else if p.starts_with("/lookup?id=123&") { plain(format!(r#"{{"results":[{{"feedUrl":"http://{host}/feed"}}]}}"#)) }
            else if p == "/feed" { plain(feed("", &[("1", "/1.mp3", 1)])) } else { gone() }
        });
        let p = Pods::at(&base);
        let l = p.find(" night & day ", "1489", "gb").unwrap();
        assert_eq!(l, [Found { name: "One".into(), by: "Ada".into(), url: "http://a.b/1".into(), art: "http://a.b/x/200x200bb.jpg".into(), kind: "News".into(), count: 12, last: 1_797_930_000 }]);
        let q = asked.lock().unwrap()[0].clone();
        assert!(q.contains("country=gb") && q.contains("genreId=1489") && q.contains("term=night") && !q.contains("& "), "{q}");
        // A show's page in the directory leads to its feed. The host's the only part that isn't real here.
        let l = p.apple("lookup", &[("id", "123"), ("entity", "podcast")]).unwrap();
        assert!(l[0]["feedUrl"].as_str().unwrap().ends_with("/feed"));
        assert!(Pods::at("http://127.0.0.1:1").find("x", "", "").unwrap_err().contains("reach"));
    }

    #[test]
    fn downloads_carry_on_after_a_drop() {
        let (song, tries) = (data("whole.mp3"), Arc::new(AtomicUsize::new(0)));
        let (s2, t2) = (song.clone(), tries.clone());
        let (base, asked) = web(move |p, all| {
            let from = all.lines().find_map(|l| l.strip_prefix("Range: bytes=")?.strip_suffix('-')?.parse::<usize>().ok());
            let tag = ("ETag", "\"x\"".to_string());
            match p {
                "/feed" => plain(feed("", &[("1", "/hop", 20000), ("2", "/page.mp3", 19999), ("3", "/none.mp3", 19998), ("4", "/junk.mp3", 19997), ("5", "/slow.mp3", 19996), ("6", "/other.mp3", 19995)])),
                "/hop" => (302, vec![("Location", "/a.mp3?x=1".into())], vec![], 0),
                "/a.mp3?x=1" => match (t2.fetch_add(1, Relaxed), from) {
                    (0, None) => (200, vec![tag], s2.clone(), 30_000),
                    (_, Some(n)) => (206, vec![tag, ("Content-Range", format!("bytes {n}-{}/{}", s2.len() - 1, s2.len()))], s2[n..].to_vec(), usize::MAX),
                    _ => gone(),
                },
                "/page.mp3" => (200, vec![("Content-Type", "text/html; charset=utf-8".into())], b"<html>Sorry".to_vec(), usize::MAX),
                "/junk.mp3" => plain(vec![7; 5000]),
                "/slow.mp3" => { std::thread::sleep(Duration::from_secs(3)); plain(s2.clone()) }
                // Not the same file the second time, so it's begun again.
                "/other.mp3" => if t2.fetch_add(1, Relaxed) % 2 == 0 { (200, vec![("ETag", "\"y\"".into())], s2.clone(), 20_000) } else { (200, vec![("ETag", "\"z\"".into())], data("tagged.mp3"), usize::MAX) },
                _ => gone(),
            }
        });
        let (p, d, lib) = (Arc::new(Pods::at(&base)), Directory::at(&base), lib("fetch"));
        let s = p.follow(&lib, &d, &format!("{base}/feed")).unwrap();
        let l = lib.episodes(s.id).unwrap();
        let (tell, rx) = ear();
        p.fetch(&lib, l[0].id, false, tell.clone());
        let f = end(&rx);
        assert_eq!((f.state, f.note.as_str()), ("here", ""));
        let e = f.e.unwrap();
        let file = lib.episode_file(e.id).unwrap();
        assert!(e.got && (e.secs - 3.0).abs() < 0.1 && std::fs::read(&file).unwrap() == song, "{e:?}");
        assert!(file.ends_with("podcasts/A Show - Live/2024-10-04 Number 1.mp3"), "{file:?}");
        assert!(asked.lock().unwrap().iter().any(|a| a.contains("If-Range: \"x\"")));
        assert!(std::fs::read_dir(lib.pods_folder()).unwrap().flatten().all(|e| !e.file_name().to_string_lossy().ends_with(".part")));
        // The next look doesn't put back the length and size the feed claims.
        p.look(&lib, &d, None, |_, _| {}).unwrap();
        assert_eq!(lib.one_episode(e.id).unwrap(), e);

        // As something to play: its own kind of number, its own speed, and nothing in the songs or their plays.
        let i = lib.episode_item(e.id, 1.5).unwrap();
        assert_eq!((i.id, i.talk, i.path.clone()), (EPISODE + e.id, Some(1.5), file.clone()));
        assert_eq!(lib.path(EPISODE + e.id).unwrap(), file);
        assert_eq!(lib.shape(EPISODE + e.id).unwrap().len(), 400);
        assert!(lib.episode_item(e.id, 1.0).unwrap().gain.is_some());
        lib.played(EPISODE + e.id).unwrap();
        assert!(lib.length(EPISODE + e.id).is_none());
        // Not even if the folder it's in is added as music.
        lib.add_folder(lib.dir.to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        assert_eq!(serde_json::to_value(lib.shelf(0.0).unwrap()).unwrap()["tracks"].as_array().unwrap().len(), 0);
        assert!(lib.set_pods_folder(Some(lib.covers.to_str().unwrap())).unwrap_err().contains("where your music is"));

        for (n, why) in [(1, "web page"), (2, "isn’t there"), (3, "isn’t sound")] { p.fetch(&lib, l[n].id, false, tell.clone()); let f = end(&rx); assert!(f.state == "failed" && f.note.contains(why), "{f:?}") }
        p.fetch(&lib, l[5].id, false, tell.clone());
        let f = end(&rx);
        assert_eq!(f.state, "here", "{f:?}");
        assert!(std::fs::read(lib.episode_file(l[5].id).unwrap()).unwrap() == data("tagged.mp3"));
        // Changing your mind works at once, whether it's started or not.
        p.fetch(&lib, l[4].id, false, tell.clone());
        p.fetch(&lib, l[3].id, false, tell.clone());
        std::thread::sleep(Duration::from_millis(300));
        p.stop_fetch(l[3].id, &tell);
        let t = Instant::now();
        p.stop_fetch(l[4].id, &tell);
        let mut off = [end(&rx), end(&rx)].map(|f| { assert_eq!(f.state, "off"); f.id });
        off.sort();
        assert!(off == { let mut w = [l[3].id, l[4].id]; w.sort(); w } && t.elapsed() < Duration::from_millis(900), "{:?}", t.elapsed());

        assert!(!lib.drop_episode(e.id).unwrap().got && !file.exists() && file.parent().unwrap().exists());
        lib.drop_show(s.id).unwrap();
        assert!(!file.parent().unwrap().exists());
    }

    #[test]
    fn a_list_from_another_app() {
        let (base, _) = web(|p, _| if p == "/a" { plain(feed("", &[("1", "/1.mp3", 1)])) } else { gone() });
        let (p, d, lib) = (Pods::at(&base), Directory::at(&base), lib("opml"));
        let f = lib.dir.join("list.opml");
        std::fs::write(&f, feeds::write_outline(&[("A".into(), format!("{base}/a"), String::new()), ("Lost & found".into(), format!("{base}/b"), String::new())])).unwrap();
        assert_eq!(p.read_shows(&lib, &d, &f, |_, _| {}).unwrap(), (1, 0, 1));
        assert_eq!(p.read_shows(&lib, &d, &f, |_, _| {}).unwrap(), (0, 2, 0));
        let mut l = lib.shows().unwrap();
        l.sort_by_key(|s| s.name.clone());
        assert_eq!(l.iter().map(|s| (s.name.as_str(), s.count, s.trouble.is_empty())).collect::<Vec<_>>(), [("A Show: Live?", 1, true), ("Lost & found", 0, false)]);
        assert_eq!(lib.write_shows(&f).unwrap(), 2);
        assert_eq!(feeds::outline(&std::fs::read(&f).unwrap()).unwrap().len(), 2);
    }

    #[test]
    fn names_windows_will_take() {
        for (a, b) in [("Part 1: The \"End\"?", "Part 1 - The 'End'"), ("a/b\\c|d", "a-b-c-d"), ("  ...  ", "Podcast"), ("con", "_con"), ("NUL.txt", "_NUL.txt"), ("Fine.", "Fine")] { assert_eq!(safe(a, 60, "Podcast"), b) }
        assert_eq!(safe(&"é".repeat(500), 60, "").chars().count(), 60);
    }

    #[test]
    #[ignore = "goes online"]
    fn real_shows() {
        let (p, d, lib) = (Arc::new(Pods::new()), Directory::new(), lib("real"));
        for (q, k) in [("99% invisible", ""), ("darknet diaries", ""), ("technology", "1318"), ("comedy", "1303")] { let l = p.find(q, k, "US").unwrap(); println!("{q}: {} {:?}", l.len(), l.iter().take(4).map(|f| (&f.name, &f.kind, f.count)).collect::<Vec<_>>()); assert!(!l.is_empty()) }
        for u in ["https://feeds.megaphone.fm/darknetdiaries", "https://podcasts.apple.com/us/podcast/accidental-tech-podcast/id617416468", "https://changelog.com/podcast", "https://podcasts.files.bbci.co.uk/p02nq0gn.rss"] {
            let t = Instant::now();
            match p.follow(&lib, &d, u) { Ok(s) => println!("{u}\n  {:?} {} {} {} episodes, {:?}", t.elapsed(), s.name, s.cover, s.count, s.palette), Err(e) => println!("{u}\n  {e}") }
        }
        let t = Instant::now();
        println!("looked again: {:?} in {:?}, {:?}", p.look(&lib, &d, None, |_, _| {}), t.elapsed(), lib.shows().unwrap().iter().map(|s| (&s.name, &s.trouble)).collect::<Vec<_>>());
        let (tell, rx) = ear();
        for s in lib.shows().unwrap() {
            // The shortest of its latest, to go easy on them.
            let e = lib.episodes(s.id).unwrap().into_iter().take(10).min_by(|a, b| a.secs.total_cmp(&b.secs)).unwrap();
            let t = Instant::now();
            p.fetch(&lib, e.id, false, tell.clone());
            let f = end(&rx);
            println!("{}: {} said {:.0} s, {} {} {:?} in {:?}", s.name, e.title, e.secs, f.state, f.note, f.e.map(|e| (e.secs, e.size, lib.episode_file(e.id))), t.elapsed());
        }
    }
}
