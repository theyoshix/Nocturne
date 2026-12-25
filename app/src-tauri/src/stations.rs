//! Radio stations: the ones you've kept, and finding new ones in Radio Browser, a directory kept up by volunteers. Nothing here goes online
//! by itself, only when you search, or when a station's logo is about to be shown.
use crate::{audio::live::{NAME, address, tidy}, covers::{self, Palette}, library::{Library, say}};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, time::Duration};

type Res<T> = Result<T, String>;

/// `id` is nought until it's kept. `logo` is where its picture is on the web, and `cover` is our copy of it.
#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(default)]
pub struct Station { pub id: i64, pub uuid: String, pub name: String, pub url: String, pub home: String, pub logo: String, pub tags: String, pub country: String, pub codec: String, pub kbps: u32, pub clicks: u32, pub cover: String, pub palette: Option<Palette> }
#[derive(Serialize, Clone, Debug)]
pub struct Look { pub cover: String, pub palette: Palette }

/// The directory's own words for things.
#[derive(Deserialize)]
struct Entry { #[serde(default)] stationuuid: String, name: String, url: String, #[serde(default)] url_resolved: String, #[serde(default)] homepage: String, #[serde(default)] favicon: String, #[serde(default)] tags: String, #[serde(default)] countrycode: String, #[serde(default)] codec: String, #[serde(default)] bitrate: u32, #[serde(default)] clickcount: u32 }
impl Entry {
    fn station(self) -> Option<Station> {
        let url = if self.url_resolved.is_empty() { self.url } else { self.url_resolved };
        address(&url).ok()?;
        let name = tidy(&self.name);
        let codec = self.codec.split(',').next().unwrap_or("");
        let web = |s: String| if s.starts_with("http") { s } else { String::new() };
        let mut had = HashSet::new();
        let tags: Vec<&str> = self.tags.split(',').map(str::trim).filter(|t| (2..=24).contains(&t.chars().count()) && had.insert(t.to_lowercase())).take(6).collect();
        Some(Station { uuid: self.stationuuid, name: if name.is_empty() { "A station with no name".into() } else { name }, url, home: web(self.homepage), logo: web(self.favicon), tags: tags.join(", "), country: self.countrycode.to_ascii_uppercase(), codec: if codec == "UNKNOWN" { String::new() } else { codec.into() }, kbps: self.bitrate, clicks: self.clickcount, ..Default::default() })
    }
}

pub struct Directory { base: String, agent: ureq::Agent, away: ureq::Agent }
const PAGE: usize = 60;
/// Logos nobody's looked at for this long are let go.
const STALE: i64 = 60 * 86400;

impl Directory {
    /// The name with "all" in it is every server they have. Which one answers is up to the network.
    pub fn new() -> Directory { Directory::at("https://all.api.radio-browser.info") }
    pub(crate) fn at(base: &str) -> Directory {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        let make = |secs| ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(secs))).user_agent(NAME).tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build()).build().into();
        Directory { base: base.into(), agent: make(15), away: make(8) }
    }
    fn get(&self, ask: &[(&str, &str)], from: usize, most: usize) -> Res<Vec<Entry>> {
        let mut q = self.agent.get(format!("{}/json/stations/search", self.base)).query("hidebroken", "true").query("order", "clickcount").query("reverse", "true").query("limit", most.to_string()).query("offset", from.to_string());
        for (k, v) in ask { if !v.is_empty() { q = q.query(*k, *v) } }
        let mut r = q.call().map_err(|e| match e { ureq::Error::StatusCode(_) => "Radio Browser is having trouble. Try again in a little while", _ => "couldn’t reach Radio Browser" })?;
        let s = r.body_mut().with_config().limit(8 << 20).read_to_string().map_err(|_| "couldn’t reach Radio Browser")?;
        serde_json::from_str(&s).map_err(|_| "Radio Browser sent something Nocturne can’t read".into())
    }
    /// The most listened to first. What's typed can be a name or a kind of music. The second value says whether there's more to be had.
    pub fn find(&self, typed: &str, tag: &str, country: &str, from: usize) -> Res<(Vec<Station>, bool)> {
        let typed = typed.trim();
        let mut l = self.get(&[("name", typed), ("tag", tag), ("countrycode", country)], from, PAGE)?;
        let mut more = l.len() == PAGE;
        if !typed.is_empty() && tag.is_empty() {
            let kind = self.get(&[("tag", &typed.to_lowercase()), ("countrycode", country)], from, PAGE)?;
            more |= kind.len() == PAGE;
            l.extend(kind);
            l.sort_by_key(|e| std::cmp::Reverse(e.clickcount));
            // It only finds names with exactly that in them, so "soma groove salad" misses SomaFM Groove Salad. Ask for the longest word
            // instead, and look for the others in what comes back.
            let low = typed.to_lowercase();
            let words: Vec<&str> = low.split_whitespace().collect();
            if l.is_empty() && from == 0 && words.len() > 1 && let Some(long) = words.iter().max_by_key(|w| w.chars().count()) {
                l = self.get(&[("name", long), ("countrycode", country)], 0, 400)?;
                l.retain(|e| { let all = format!("{} {}", e.name, e.tags).to_lowercase(); words.iter().all(|w| all.contains(w)) });
            }
        }
        // Popular stations are often in there several times over.
        let mut had = HashSet::new();
        Ok((l.into_iter().filter_map(Entry::station).filter(|s| had.insert(s.url.trim_end_matches('/').replacen("https:", "http:", 1))).collect(), more))
    }
    /// Tells the directory somebody's listening, which is how it knows what's popular. Only if you've said it may.
    pub fn count(&self, uuid: &str) { if uuid.len() == 36 && uuid.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-') { let _ = self.agent.get(format!("{}/json/url/{uuid}", self.base)).call(); } }
    fn picture(&self, url: &str) -> Option<Vec<u8>> {
        address(url).ok()?;
        self.away.get(url).call().ok()?.body_mut().with_config().limit(12 << 20).read_to_vec().ok()
    }
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Station> {
    let palette = match r.get::<_, Option<String>>(11)? { Some(a) => Some([a, r.get(12)?, r.get(13)?]), None => None };
    Ok(Station { id: r.get(0)?, uuid: r.get(1)?, name: r.get(2)?, url: r.get(3)?, home: r.get(4)?, logo: r.get(5)?, tags: r.get(6)?, country: r.get(7)?, codec: r.get(8)?, kbps: r.get(9)?, clicks: 0, cover: if palette.is_some() { r.get(10)? } else { String::new() }, palette })
}
const KEPT: &str = "SELECT s.id,s.uuid,s.name,s.url,s.home,s.logo,s.tags,s.country,s.codec,s.kbps,s.cover,c.a,c.b,c.c FROM stations s LEFT JOIN covers c ON c.name=s.cover";

impl Library {
    pub fn stations(&self) -> Res<Vec<Station>> {
        let db = self.db();
        let mut q = db.prepare(&format!("{KEPT} ORDER BY s.n, s.id")).map_err(say)?;
        q.query_map([], row).map_err(say)?.collect::<Result<_, _>>().map_err(say)
    }
    /// Keeps a station, or changes one that's kept. The same address is never kept twice.
    pub fn keep_station(&self, s: &Station) -> Res<Station> {
        let url = address(&s.url).map_err(|e| e.say)?;
        let name = tidy(&s.name);
        let name = if name.is_empty() { url.host_str().unwrap_or("A station").to_string() } else { name };
        let db = self.db();
        let id: Option<i64> = db.query_row("SELECT id FROM stations WHERE id=?1 OR url=?2 ORDER BY id=?1 DESC", params![s.id, s.url], |r| r.get(0)).optional().map_err(say)?;
        let v = params![id, s.uuid, name, s.url, s.home, s.logo, s.tags, s.country, s.codec, s.kbps, s.cover];
        match id {
            Some(_) => db.execute("UPDATE stations SET uuid=?2,name=?3,url=?4,home=?5,logo=?6,tags=?7,country=?8,codec=?9,kbps=?10,cover=?11 WHERE id=?1", v),
            None => db.execute("INSERT INTO stations(id,uuid,name,url,home,logo,tags,country,codec,kbps,cover,n) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,(SELECT COALESCE(MAX(n),0)+1 FROM stations))", v),
        }.map_err(|e| if e.to_string().contains("UNIQUE") { "that address is on your list already".into() } else { say(e) })?;
        db.query_row(&format!("{KEPT} WHERE s.id=?"), [id.unwrap_or_else(|| db.last_insert_rowid())], row).map_err(say)
    }
    pub fn drop_station(&self, id: i64) -> Res<()> { self.db().execute("DELETE FROM stations WHERE id=?", [id]).map(drop).map_err(say) }
    pub fn order_stations(&self, ids: &[i64]) -> Res<()> {
        let mut db = self.db();
        let tx = db.transaction().map_err(say)?;
        for (n, id) in ids.iter().enumerate() { tx.execute("UPDATE stations SET n=?2 WHERE id=?1", params![id, n as i64 + 1]).map_err(say)?; }
        tx.commit().map_err(say)
    }

    pub(crate) fn face(&self, cover: &str) -> Option<Look> {
        if !self.covers.join(format!("{cover}-{}.jpg", covers::SIZES[0])).exists() { return None }
        self.db().query_row("SELECT a,b,c FROM covers WHERE name=?", [cover], |r| Ok(Look { cover: cover.into(), palette: [r.get(0)?, r.get(1)?, r.get(2)?] })).ok()
    }
    /// A station's logo, fetched once and then kept. If there isn't one that works, `or` is a name to draw a stand-in for.
    pub fn logo(&self, dir: &Directory, url: &str, or: Option<&str>) -> Res<Option<Look>> {
        let had: Option<(String, i64)> = if url.is_empty() { Some((String::new(), i64::MAX)) } else { self.db().query_row("SELECT cover,at FROM logos WHERE url=?", [url], |r| Ok((r.get(0)?, r.get(1)?))).optional().map_err(say)? };
        let now = crate::library::now();
        let found = match had {
            Some((c, at)) if !c.is_empty() => { let l = self.face(&c); if l.is_some() && now - at > 86400 { self.db().execute("UPDATE logos SET at=?2 WHERE url=?1", params![url, now]).map_err(say)?; } l }
            // One that didn't work is worth another go after a week.
            Some((_, at)) if now - at.min(now) < 7 * 86400 => None,
            _ => {
                let new = dir.picture(url).and_then(|b| { let n = covers::name(&b); let p = covers::logo(&self.covers, &n, &b).ok()?; self.keep_palette(&n, &p).ok()?; Some(Look { cover: n, palette: p }) });
                self.db().execute("INSERT OR REPLACE INTO logos VALUES(?,?,?)", params![url, new.as_ref().map_or("", |l| &l.cover), now]).map_err(say)?;
                new
            }
        };
        if found.is_some() || or.is_none() { return Ok(found) }
        let of = format!("radio:{}", or.unwrap_or(""));
        if let Some(l) = self.face(&covers::name(of.as_bytes())) { return Ok(Some(l)) }
        let (cover, palette) = covers::stand_in(&self.covers, &of)?;
        self.keep_palette(&cover, &palette)?;
        Ok(Some(Look { cover, palette }))
    }
    /// Lets go of logos from searches long ago.
    pub fn sweep_logos(&self) -> Res<()> {
        let db = self.db();
        let old: Vec<String> = { let mut q = db.prepare("SELECT cover FROM logos WHERE at<?1 AND cover<>'' AND cover NOT IN (SELECT cover FROM stations UNION SELECT cover FROM shows UNION SELECT cover FROM heard UNION SELECT cover FROM wants) AND cover NOT IN (SELECT cover FROM logos WHERE at>=?1) AND NOT EXISTS(SELECT 1 FROM albums a WHERE a.cover=logos.cover OR a.own=logos.cover)").map_err(say)?; q.query_map([crate::library::now() - STALE], |r| r.get(0)).map_err(say)?.collect::<Result<_, _>>().map_err(say)? };
        for c in old {
            for z in covers::SIZES { let _ = std::fs::remove_file(self.covers.join(format!("{c}-{z}.jpg"))); }
            db.execute("DELETE FROM covers WHERE name=?", [&c]).map_err(say)?;
            db.execute("DELETE FROM logos WHERE cover=?", [&c]).map_err(say)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{Read, Write}, net::TcpListener, sync::{Arc, Mutex}};

    fn lib(n: &str) -> Library { let d = crate::tests_dir().join(format!("nocturne-radio-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); Library::open(&d).unwrap() }
    /// A pretend directory. Answers with whatever `f` makes of the address, and remembers what it was asked.
    fn web(f: impl Fn(&str) -> (u16, Vec<u8>) + Send + 'static) -> (String, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let (base, asked) = (format!("http://{}", l.local_addr().unwrap()), Arc::new(Mutex::new(vec![])));
        let a = asked.clone();
        std::thread::spawn(move || for c in l.incoming().flatten() {
            let mut c = c;
            let mut b = vec![]; let mut one = [0];
            while !b.ends_with(b"\r\n\r\n") && c.read(&mut one).unwrap_or(0) > 0 { b.push(one[0]) }
            let s = String::from_utf8_lossy(&b).to_string();
            a.lock().unwrap().push(s.clone());
            let (code, body) = f(s.split(' ').nth(1).unwrap_or(""));
            let _ = write!(c, "HTTP/1.1 {code} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).and_then(|_| c.write_all(&body));
        });
        (base, asked)
    }

    #[test]
    fn finding_and_keeping() {
        let (base, asked) = web(|p| (200, if p.contains("tag=synth") { br#"[{"stationuuid":"b","name":"Night  Drive\t","url":"http://a.b/2","url_resolved":"","tags":"synthwave,Synthwave, retro ,x","countrycode":"de","codec":"AAC+","bitrate":64,"clickcount":90},{"name":"x","url":"javascript:alert(1)"}]"#.to_vec() } else { br#"[{"stationuuid":"a","name":"Synth FM","url":"http://a.b/pls","url_resolved":"https://a.b/1","codec":"UNKNOWN","clickcount":5},{"name":"Synth FM again","url":"http://a.b/1/","clickcount":1}]"#.to_vec() }));
        let d = Directory::at(&base);
        let (l, more) = d.find(" Synth ", "", "DE", 0).unwrap();
        assert_eq!(l.iter().map(|s| (s.name.as_str(), s.url.as_str(), s.tags.as_str(), s.codec.as_str())).collect::<Vec<_>>(), [("Night Drive", "http://a.b/2", "synthwave, retro", "AAC+"), ("Synth FM", "https://a.b/1", "", "")]);
        assert!(!more);
        let q = asked.lock().unwrap().clone();
        assert!(q.len() == 2 && q.iter().all(|q| q.contains("countrycode=DE") && q.contains("hidebroken=true") && q.to_lowercase().contains("user-agent: nocturne/")));

        let lib = lib("keep");
        let a = lib.keep_station(&l[0]).unwrap();
        let b = lib.keep_station(&l[1]).unwrap();
        assert_eq!(lib.keep_station(&Station { name: "Renamed".into(), ..a.clone() }).unwrap().id, a.id);
        assert_eq!(lib.keep_station(&Station { id: 0, ..a.clone() }).unwrap().id, a.id);
        assert!(lib.keep_station(&Station { url: b.url.clone(), ..a.clone() }).unwrap_err().contains("already"));
        assert!(lib.keep_station(&Station { url: "file:///c:/x".into(), ..Default::default() }).is_err());
        lib.order_stations(&[b.id, a.id]).unwrap();
        assert_eq!(lib.stations().unwrap().iter().map(|s| s.id).collect::<Vec<_>>(), [b.id, a.id]);
        lib.drop_station(b.id).unwrap();
        assert_eq!(lib.stations().unwrap().len(), 1);
        // Words that aren't next to each other in the name.
        let (base, asked) = web(|p| (200, if p.ends_with("name=groove") { br#"[{"name":"SomaFM Groove Salad","url":"http://a.b/1","clickcount":5},{"name":"Groove Street","url":"http://a.b/2"}]"#.to_vec() } else { b"[]".to_vec() }));
        let (l, more) = Directory::at(&base).find("Soma groove sal", "", "", 0).unwrap();
        assert!(l.len() == 1 && l[0].name == "SomaFM Groove Salad" && !more && asked.lock().unwrap().len() == 3);
        // Counting goes to the right place, and only with something that looks like one of the directory's own names.
        let d = Directory::at(&base);
        for id in ["", "../stats", "e35e3676-58e2-48ba-94bf-e32cc024b7cb"] { d.count(id) }
        assert!(asked.lock().unwrap().len() == 4 && asked.lock().unwrap()[3].starts_with("GET /json/url/e35e3676-58e2-48ba-94bf-e32cc024b7cb "));
        assert!(Directory::at("http://127.0.0.1:1").find("x", "", "", 0).unwrap_err().contains("reach"));
    }

    #[test]
    fn logos_are_fetched_once_and_fit_a_square() {
        // Wide, see-through at the edges, with a dark name on it.
        let mut img = image::RgbaImage::new(300, 100);
        for (x, y, p) in img.enumerate_pixels_mut() { if (20..280).contains(&x) && (30..70).contains(&y) { *p = image::Rgba([20, 20, 120, 255]) } }
        let mut png = std::io::Cursor::new(vec![]);
        img.write_to(&mut png, image::ImageFormat::Png).unwrap();
        let png = png.into_inner();
        let (base, asked) = web(move |p| if p == "/logo.png" { (200, png.clone()) } else { (404, vec![]) });
        let (d, lib) = (Directory::at(&base), lib("logo"));
        let a = lib.logo(&d, &format!("{base}/logo.png"), None).unwrap().unwrap();
        assert_eq!(lib.logo(&d, &format!("{base}/logo.png"), None).unwrap().unwrap().cover, a.cover);
        assert!(lib.logo(&d, &format!("{base}/none.png"), None).unwrap().is_none());
        assert!(lib.logo(&d, &format!("{base}/none.png"), Some("Night Drive")).unwrap().is_some());
        assert_eq!(asked.lock().unwrap().len(), 2);
        let p = image::open(lib.covers.join(format!("{}-128.jpg", a.cover))).unwrap().to_rgb8();
        assert_eq!(p.dimensions(), (128, 128));
        // Nothing cut off, and light behind the dark letters.
        assert!(p.get_pixel(64, 3).0[0] > 200 && p.get_pixel(64, 64).0[0] < 60 && p.get_pixel(20, 64).0[0] < 60 && p.get_pixel(108, 64).0[0] < 60);

        // Kept stations keep theirs. The rest go after a while.
        let s = lib.keep_station(&Station { name: "A".into(), url: "http://a.b/1".into(), cover: a.cover.clone(), ..Default::default() }).unwrap();
        assert!(s.palette.is_some());
        lib.db().execute("UPDATE logos SET at=5", []).unwrap();
        lib.sweep_logos().unwrap();
        assert!(lib.face(&a.cover).is_some());
        lib.drop_station(s.id).unwrap();
        lib.sweep_logos().unwrap();
        assert!(lib.face(&a.cover).is_none());
    }

    #[test]
    #[ignore = "goes online"]
    fn the_real_directory() {
        let d = Directory::new();
        for (q, t, c) in [("synthwave", "", ""), ("", "jazz", "FR"), ("soma", "", "US"), ("soma groove salad", "", "")] { let (l, more) = d.find(q, t, c, 0).unwrap(); println!("{q}/{t}/{c}: {} {more} {:?}", l.len(), l.iter().take(5).map(|s| (&s.name, &s.codec, s.kbps, &s.tags)).collect::<Vec<_>>()); assert!(l.len() > 1) }
        let (l, _) = d.find("", "", "", 0).unwrap();
        let lib = lib("real");
        let n = l.iter().take(24).filter(|s| !s.logo.is_empty()).map(|s| (s.name.clone(), lib.logo(&d, &s.logo, None).unwrap().is_some())).collect::<Vec<_>>();
        println!("{} of {} logos work, in {}: {:?}", n.iter().filter(|x| x.1).count(), n.len(), lib.covers.display(), n);
    }
}
