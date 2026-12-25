//! Brings play counts, skips, stars and hearts over from MusicBee.
//!
//! MusicBee keeps its library in one file, `MusicBeeLibrary.mbl`, in a format it doesn't describe anywhere. This is the part of it that's needed,
//! worked out from a real one. The file is only read. Anything that doesn't add up stops the whole thing before the library's touched.

use crate::library::{Library, say};
use rusqlite::params;
use std::path::Path;

type Res<T> = Result<T, String>;

/// What MusicBee remembers about one song. `last` is in seconds since 1970, or 0.
#[derive(Debug, Default, PartialEq)]
struct Song { path: String, plays: i64, skips: i64, last: i64, stars: u8, love: bool }

#[derive(serde::Serialize, Debug, Default, PartialEq)]
pub struct Brought { pub songs: usize, pub plays: i64, pub stars: usize, pub hearts: usize, pub lost: usize }

struct Bytes<'a>(&'a [u8]);
impl<'a> Bytes<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> { let (a, b) = self.0.split_at_checked(n)?; self.0 = b; Some(a) }
    fn byte(&mut self) -> Option<u8> { Some(self.take(1)?[0]) }
    fn short(&mut self) -> Option<i64> { Some(u16::from_le_bytes(self.take(2)?.try_into().ok()?) as i64) }
    fn long(&mut self) -> Option<u64> { Some(u64::from_le_bytes(self.take(8)?.try_into().ok()?)) }
    /// Its length comes first, seven bits at a time.
    fn text(&mut self) -> Option<String> {
        let mut n = 0usize;
        for i in 0..4 { let b = self.byte()?; n |= ((b & 127) as usize) << (7 * i); if b < 128 { return String::from_utf8(self.take(n)?.to_vec()).ok() } }
        None
    }
}

/// .NET counts tenths of a microsecond from the year 1. The top two bits say which time zone, and MusicBee writes UTC.
fn when(t: u64) -> i64 { match (t & (u64::MAX >> 2)) / 10_000_000 { 0 => 0, s => (s as i64 - 62_135_596_800).max(0) } }
/// Written as 0 to 5 with halves, or as 0 to 100. Nocturne has no halves, so those go up.
fn stars(s: &str) -> u8 { let v: f64 = s.trim().replace(',', ".").parse().unwrap_or(0.0); (if v > 5.0 { v / 20.0 } else { v }).round().clamp(0.0, 5.0) as u8 }

fn read(b: &[u8]) -> Option<Vec<Song>> {
    let (mut b, mut all) = (Bytes(b), vec![]);
    b.take(4)?;
    loop {
        if b.byte()? == 1 { return Some(all) }
        b.take(2)?;
        let (plays, last, skips, path) = (b.short()?, when(b.long()?), b.short()?, b.text()?);
        if path.is_empty() { return None }
        // Size, sample rate, channels, kind, bitrate, length, and when it was added and changed.
        b.take(4 + 4 + 1 + 1 + 2 + 4 + 8 + 8)?;
        // Its covers, up to a byte that isn't one.
        while b.byte()? < 254 { b.text()?; b.byte()?; b.text()?; }
        b.byte()?;
        let mut s = Song { path, plays, skips, last, ..Song::default() };
        loop { match b.byte()? { 0 => break, 75 => s.stars = stars(&b.text()?), 76 => s.love = b.text()? == "L", _ => { b.text()?; } } }
        all.push(s);
    }
}

pub fn prepare(db: &rusqlite::Connection) -> Res<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS bee(track INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE, plays INT NOT NULL, skips INT NOT NULL);").map_err(say)
}

impl Library {
    /// Adds what MusicBee counted to what's been counted here. What was brought over before is written down, so doing it again only brings what's new.
    /// Stars you gave here stay as they are.
    pub fn from_bee(&self, path: &Path) -> Res<Brought> {
        let b = std::fs::read(path).map_err(say)?;
        let all = read(&b).ok_or("that isn’t a MusicBee library Nocturne can read")?;
        let find = self.finder()?;
        let (mut out, mut db) = (Brought::default(), self.db());
        let tx = db.transaction().map_err(say)?;
        for s in all {
            let Some(id) = find.at(Path::new(&s.path)) else { out.lost += 1; continue };
            let (p, k): (i64, i64) = tx.query_row("SELECT COALESCE(MAX(plays),0), COALESCE(MAX(skips),0) FROM bee WHERE track=?", [id], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?;
            let (plays, skips) = ((s.plays - p).max(0), (s.skips - k).max(0));
            tx.execute("UPDATE tracks SET plays=plays+?2, skips=skips+?3, played=MAX(played,?4) WHERE id=?1", params![id, plays, skips, s.last]).map_err(say)?;
            tx.execute("INSERT INTO bee VALUES(?1,?2,?3) ON CONFLICT(track) DO UPDATE SET plays=MAX(plays,?2), skips=MAX(skips,?3)", params![id, s.plays, s.skips]).map_err(say)?;
            let star = if s.stars > 0 { tx.execute("UPDATE tracks SET rating=?2, rated=1 WHERE id=?1 AND rated=0 AND rating<>?2", params![id, s.stars]).map_err(say)? } else { 0 };
            let heart = if s.love { tx.execute("UPDATE tracks SET love=1 WHERE id=? AND love=0", [id]).map_err(say)? } else { 0 };
            out.plays += plays; out.stars += star; out.hearts += heart;
            if plays + skips > 0 || star + heart > 0 { out.songs += 1 }
        }
        tx.commit().map_err(say)?;
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn text(o: &mut Vec<u8>, s: &str) { let mut n = s.len(); while n > 127 { o.push(n as u8 | 128); n >>= 7 } o.push(n as u8); o.extend(s.as_bytes()) }
    fn file(l: &[(&str, u16, u16, &[(u8, &str)])]) -> Vec<u8> {
        let mut o = vec![1, l.len() as u8, 0, 0];
        for (path, plays, skips, tags) in l {
            o.extend([2, 1, 255]); o.extend(plays.to_le_bytes()); o.extend(((62_135_596_800u64 + 1_700_000_000) * 10_000_000 | 1 << 62).to_le_bytes()); o.extend(skips.to_le_bytes());
            text(&mut o, path); o.extend([0; 32]);
            o.push(3); text(&mut o, "Cover.jpg"); o.extend([1, 0, 255, 0]);
            for (c, s) in *tags { o.push(*c); text(&mut o, s) }
            o.push(0);
        }
        o.push(1); o.resize(o.len() + 64, 0); o
    }
    #[test]
    fn bee_reads_what_musicbee_wrote() {
        let long = "x".repeat(300);
        let l = read(&file(&[("E:\\M\\a.flac", 7, 2, &[(65, &long), (75, "3.5"), (76, "L")]), ("E:\\M\\b.flac", 0, 0, &[(75, "80")])])).unwrap();
        assert_eq!(l[0], Song { path: "E:\\M\\a.flac".into(), plays: 7, skips: 2, last: 1_700_000_000, stars: 4, love: true });
        assert_eq!((l.len(), l[1].stars, l[1].love), (2, 4, false));
    }
    #[test]
    fn bee_turns_away_anything_else() {
        let b = file(&[("E:\\M\\a.flac", 7, 2, &[(65, "A")])]);
        for n in 0..b.len() - 65 { assert!(read(&b[..n]).is_none(), "{n}") }
        assert!(read(&[0xAB; 4000]).is_none());
    }
    #[test]
    fn bee_never_counts_twice() {
        let dir = crate::tests_dir().join(format!("nocturne-bee-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let music = dir.join("music");
        std::fs::create_dir_all(&music).unwrap();
        std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data/one.flac"), music.join("a.flac")).unwrap();
        let lib = Library::open(&dir.join("data")).unwrap();
        lib.add_folder(music.to_str().unwrap()).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let id = lib.find(&music.join("a.flac")).unwrap();
        lib.played(id).unwrap();
        let now = || lib.db().query_row("SELECT plays,skips,rating,love FROM tracks WHERE id=?", [id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?))).unwrap();
        // It's in another folder by MusicBee's account, and there's a song that isn't here.
        let bee = dir.join("lib.mbl");
        let bring = |plays, stars| { std::fs::write(&bee, file(&[("Q:\\old\\music\\a.flac", plays, 2, &[(75, stars), (76, "L")]), ("Q:\\old\\none.flac", 9, 0, &[])])).unwrap(); lib.from_bee(&bee).unwrap() };
        assert_eq!(bring(7, "4"), Brought { songs: 1, plays: 7, stars: 1, hearts: 1, lost: 1 });
        assert_eq!(now(), (8, 2, 4, 1));
        assert_eq!(bring(7, "4"), Brought { lost: 1, ..Brought::default() });
        // More was played over there since, and the stars were changed over here.
        lib.rate(&[id], 2).unwrap();
        assert_eq!(bring(10, "5"), Brought { songs: 1, plays: 3, lost: 1, ..Brought::default() });
        assert_eq!(now(), (11, 2, 2, 1));
        drop(lib); let _ = std::fs::remove_dir_all(&dir);
    }
    /// `NOCTURNE_BEE` is a MusicBee library to try it on. Says how much is in it, and no names.
    /// `NOCTURNE_BEE_DATA` is a copy of a Nocturne library to bring it into.
    #[test] #[ignore]
    fn bee_real() { let l = read(&std::fs::read(std::env::var("NOCTURNE_BEE").unwrap()).unwrap()).unwrap(); println!("{} songs, {} plays, {} skips", l.len(), l.iter().map(|s| s.plays).sum::<i64>(), l.iter().map(|s| s.skips).sum::<i64>());
        if let Ok(d) = std::env::var("NOCTURNE_BEE_DATA") { let (lib, f) = (Library::open(Path::new(&d)).unwrap(), std::env::var("NOCTURNE_BEE").unwrap()); println!("{:?}\nagain: {:?}", lib.from_bee(Path::new(&f)).unwrap(), lib.from_bee(Path::new(&f)).unwrap()) } }
}
