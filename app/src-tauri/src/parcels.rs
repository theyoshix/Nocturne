//! Music that arrives as a download: zips and loose songs. They're looked through and shown to you first, and only filed in your music
//! folder once you say so. What was dropped stays where it is. A zip can come from anywhere, so nothing in one is trusted: only music,
//! pictures and booklets come out of it, under names worked out here, and a path in one is never followed.
use crate::{audio::decode::EXTENSIONS, covers::Palette, library::{Art, Found, Library, disc_folder, now, read, say}, podcasts::safe, tags::PART, words};
use flate2::{Crc, read::DeflateDecoder};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::{collections::{HashMap, HashSet}, fs::{self, File}, io::{BufReader, Read, Seek, SeekFrom, Write}, path::{Path, PathBuf}, sync::atomic::{AtomicBool, Ordering::Relaxed}};
use windows::{Win32::{Globalization::{MB_ERR_INVALID_CHARS, MultiByteToWideChar}, Storage::FileSystem::GetDiskFreeSpaceExW}, core::HSTRING};

type Res<T> = Result<T, String>;
const BROKEN: &str = "it’s damaged, or only part of it was downloaded";
const STOPPED: &str = "stopped";
/// What goes along with an album. Everything else in a zip is left where it is.
const PICTURES: [&str; 6] = ["jpg", "jpeg", "png", "webp", "bmp", "gif"];
const PAPERS: [&str; 4] = ["pdf", "cue", "log", "txt"];

// ---- zips
/// One file in a zip, the way its list of contents has it.
#[derive(Clone, Debug)]
struct Entry { name: String, at: u64, packed: u64, size: u64, sum: u32, how: u64, locked: bool }

/// Numbers in a zip have their small end first.
fn num(b: &[u8], at: usize, n: usize) -> Res<u64> { Ok(b.get(at..at + n).ok_or(BROKEN)?.iter().rev().fold(0, |v, &x| v << 8 | x as u64)) }
fn bytes(f: &mut File, at: u64, n: u64) -> Res<Vec<u8>> { let mut b = vec![0; n as usize]; f.seek(SeekFrom::Start(at)).and_then(|_| f.read_exact(&mut b)).map_err(|_| BROKEN)?; Ok(b) }

/// What's in a zip. The list is at its end.
fn listing(f: &mut File) -> Res<Vec<Entry>> {
    let len = f.metadata().map_err(say)?.len();
    // The last mark is 22 bytes, with a note of up to 65,535 behind it.
    let near = len.min(65_557);
    let b = bytes(f, len - near, near)?;
    let end = (0..=b.len().checked_sub(22).ok_or(BROKEN)?).rev().find(|&i| b[i..].starts_with(b"PK\x05\x06")).ok_or(BROKEN)?;
    let (mut count, mut size, mut from) = (num(&b, end + 10, 2)?, num(&b, end + 12, 4)?, num(&b, end + 16, 4)?);
    // Past 4 GB there's no room for the real numbers here. They're a little further up.
    if count == 0xffff || size == 0xffff_ffff || from == 0xffff_ffff {
        let at = (len - near + end as u64).checked_sub(20).ok_or(BROKEN)?;
        let l = bytes(f, at, 20)?;
        if l.starts_with(b"PK\x06\x07") {
            let z = bytes(f, num(&l, 8, 8)?, 56)?;
            if !z.starts_with(b"PK\x06\x06") { return Err(BROKEN.into()) }
            (count, size, from) = (num(&z, 32, 8)?, num(&z, 40, 8)?, num(&z, 48, 8)?);
        }
    }
    if count > 20_000 || size > 64 << 20 || from.checked_add(size).is_none_or(|e| e > len) { return Err(BROKEN.into()) }
    let b = bytes(f, from, size)?;
    let (mut i, mut out) = (0, vec![]);
    for _ in 0..count {
        let g = |at: usize, n: usize| num(&b, i + at, n);
        if g(0, 4)? != 0x0201_4b50 { return Err(BROKEN.into()) }
        let (flags, how, sum, mut packed, mut size, mut at) = (g(8, 2)?, g(10, 2)?, g(16, 4)? as u32, g(20, 4)?, g(24, 4)?, g(42, 4)?);
        let (name, extra, note) = (g(28, 2)? as usize, g(30, 2)? as usize, g(32, 2)? as usize);
        let mut x = b.get(i + 46 + name..i + 46 + name + extra).ok_or(BROKEN)?;
        while let (Ok(id), Ok(n)) = (num(x, 0, 2), num(x, 2, 2)) {
            let Some(body) = x.get(4..4 + n as usize) else { break };
            if id == 1 { let mut k = 0; for v in [&mut size, &mut packed, &mut at] { if *v == 0xffff_ffff { *v = num(body, k, 8)?; k += 8 } } }
            x = &x[4 + n as usize..];
        }
        out.push(Entry { name: named(b.get(i + 46..i + 46 + name).ok_or(BROKEN)?), at, packed, size, sum, how, locked: flags & 1 != 0 });
        i += 46 + name + extra + note;
    }
    Ok(out)
}

/// Names are UTF-8 these days. Older zips have them the way the PC that made them did: Japanese ones in Shift JIS, the rest in the letters
/// of DOS. Two Japanese letters side by side is what gives the first kind away.
fn named(b: &[u8]) -> String {
    const DOS: &str = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿";
    if let Ok(s) = std::str::from_utf8(b) { return s.into() }
    let mut w = vec![0u16; b.len()];
    let n = unsafe { MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, b, Some(&mut w)) } as usize;
    let s = String::from_utf16_lossy(&w[..n]);
    let far = |c: char| ('\u{3040}'..='\u{30ff}').contains(&c) || ('\u{4e00}'..='\u{9fff}').contains(&c);
    if s.chars().zip(s.chars().skip(1)).any(|(a, b)| far(a) && far(b)) { return s }
    b.iter().map(|&c| if c < 128 { c as char } else { DOS.chars().nth(c as usize - 128).unwrap_or('_') }).collect()
}

/// Takes one file out, and checks it against the sum that's kept of it. `go` hears how much there's been, and can call it off.
fn unpack(f: &mut File, e: &Entry, out: &mut impl Write, go: &mut dyn FnMut(u64) -> Res<()>) -> Res<()> {
    let h = bytes(f, e.at, 30)?;
    if !h.starts_with(b"PK\x03\x04") { return Err(BROKEN.into()) }
    f.seek(SeekFrom::Start(e.at + 30 + num(&h, 26, 2)? + num(&h, 28, 2)?)).map_err(say)?;
    let r = f.take(e.packed);
    let mut r: Box<dyn Read> = match e.how { 0 => Box::new(r), 8 => Box::new(DeflateDecoder::new(BufReader::with_capacity(1 << 18, r))), _ => return Err("it’s packed in a way Nocturne can’t read".into()) };
    let (mut b, mut sum) = (vec![0; 1 << 18], Crc::new());
    let mut n = 0;
    loop {
        let k = r.read(&mut b).map_err(|_| BROKEN)?;
        if k == 0 { break }
        n += k as u64;
        // Never more than it said there'd be, whatever's inside.
        if n > e.size { return Err(BROKEN.into()) }
        sum.update(&b[..k]);
        out.write_all(&b[..k]).map_err(say)?;
        go(k as u64)?;
    }
    if n != e.size || sum.sum() != e.sum { return Err(BROKEN.into()) }
    Ok(())
}

// ---- looking
enum From { File(PathBuf), Zip(usize, Entry) }
/// One file to put away, what it'll be called, and how big it is.
struct Piece { from: From, name: String, size: u64 }
/// Everything about the parcel that the window doesn't need to know.
pub struct Open { zips: Vec<PathBuf>, albums: Vec<(Vec<Piece>, Vec<Piece>)> }

/// `had` says what your own copy is, if you have one that's at least as good.
#[derive(Serialize, Debug, Clone)]
pub struct New { pub title: String, pub artist: String, pub no: u32, pub secs: f64, pub had: String }
/// An album that could be added. `to` is where it'd go in your music folder.
#[derive(Serialize, Debug, Clone)]
pub struct Arrival { pub title: String, pub artist: String, pub year: u32, pub cover: String, pub palette: Option<Palette>, pub to: String, pub format: String, pub size: u64, pub songs: Vec<New> }
/// What's in what was dropped. `left` is how many files aren't music and won't be taken, and `bad` what couldn't be read, and why.
#[derive(Serialize, Debug, Clone, Default)]
pub struct Parcel { pub albums: Vec<Arrival>, pub folders: Vec<String>, pub folder: String, pub left: usize, pub bad: Vec<(String, String)> }
/// Where an album should go: which music folder, where in it, and which of its songs.
#[derive(Deserialize, Debug, Clone)]
pub struct Order { pub folder: String, pub to: String, pub songs: Vec<usize> }

fn ext(n: &str) -> String { n.rsplit_once('.').map_or(String::new(), |x| x.1.to_lowercase()) }
fn stem(n: &str) -> &str { n.rsplit_once('.').map_or(n, |x| x.0) }
/// The folder a file's in and its own name. Some zips have their slashes the wrong way round.
fn split(n: &str) -> (&str, &str) { n.rfind(['/', '\\']).map_or(("", n), |i| (&n[..i], &n[i + 1..])) }
pub fn is_song(p: &Path) -> bool { p.file_name().and_then(|n| n.to_str()).is_some_and(|n| EXTENSIONS.contains(&ext(n).as_str())) }
/// Which picture is the cover, best first.
fn cover_like(n: &str) -> Option<usize> { let s = stem(split(n).1).to_lowercase(); PICTURES.contains(&ext(n).as_str()).then(|| ["cover", "folder", "front", "album"].iter().position(|w| s.contains(w)))? }
/// "FLAC, 24-bit, 96 kHz" or "MP3, 320 kbps".
fn quality(format: &str, bits: u32, rate: u32, kbps: u32) -> String { if bits > 0 { format!("{format}, {bits}-bit, {} kHz", rate as f64 / 1000.0) } else if kbps > 0 { format!("{format}, {kbps} kbps") } else { format.into() } }

/// What every song of an album is called at the front, if that's only the artist and the album again: "Marrow & Pine - Night Shift - ".
fn shared<'a>(names: &[&'a str], artist: &str, album: &str) -> &'a str {
    let Some(&first) = names.first() else { return "" };
    let n = names.iter().map(|s| first.char_indices().zip(s.chars()).take_while(|(a, b)| a.1 == *b).last().map_or(0, |(a, _)| a.0 + a.1.len_utf8())).min().unwrap_or(0);
    // With one song there's nothing to compare with, so only what's known for sure can go.
    let mut at = first[..n].match_indices(" - ").map(|(i, _)| i + 3).filter(|&i| names.iter().all(|s| s.len() > i)).collect::<Vec<_>>();
    while let Some(i) = at.pop() {
        let k = words::key(&first[..i]);
        if [format!("{artist}{album}"), album.to_string(), artist.to_string()].iter().any(|w| !words::key(w).is_empty() && words::key(w) == k) { return &first[..i] }
    }
    ""
}

impl Library {
    /// Looks through what was dropped. Nothing's filed yet: songs are unpacked one at a time, to somewhere of our own, only to read their
    /// tags. `tell` hears how many bytes of all of them there have been, and can call it off.
    pub fn look_through(&self, paths: &[PathBuf], tell: &dyn Fn(u64, u64) -> bool) -> Res<(Parcel, Open)> {
        let tmp = self.dir.join("unpacking");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).map_err(say)?;
        let r = self.look_in(paths, &tmp, tell);
        let _ = fs::remove_dir_all(&tmp);
        r
    }
    fn look_in(&self, paths: &[PathBuf], tmp: &Path, tell: &dyn Fn(u64, u64) -> bool) -> Res<(Parcel, Open)> {
        let folders = self.folders()?;
        let (mut p, mut zips, mut all) = (Parcel { folder: self.fullest(&folders), folders, ..Default::default() }, vec![], vec![]);
        for path in paths {
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
            if ext(&name) != "zip" { if let (Some(full), Ok(m)) = (path.to_str(), path.metadata()) { all.push((From::File(path.clone()), full.to_string(), m.len())) } continue }
            match File::open(path).map_err(say).and_then(|mut f| listing(&mut f)) {
                Err(e) => p.bad.push((name, e)),
                Ok(l) if l.iter().any(|e| e.locked && EXTENSIONS.contains(&ext(&e.name).as_str())) => p.bad.push((name, "it needs a password".into())),
                Ok(l) => {
                    // A Mac adds a shadow of every file.
                    let l: Vec<_> = l.into_iter().filter(|e| !e.locked && !e.name.ends_with(['/', '\\']) && !e.name.starts_with("__MACOSX") && !split(&e.name).1.starts_with("._")).collect();
                    if !l.iter().any(|e| EXTENSIONS.contains(&ext(&e.name).as_str())) { p.bad.push((name, "there’s no music in it".into())); continue }
                    for e in l { let (n, s) = (e.name.clone(), e.size); all.push((From::Zip(zips.len(), e), n, s)) }
                    zips.push(path.clone());
                }
            }
        }
        let which = |f: &From| if let From::Zip(z, _) = f { *z } else { usize::MAX };
        let (songs, rest): (Vec<_>, Vec<_>) = all.into_iter().partition(|(_, n, _)| EXTENSIONS.contains(&ext(n).as_str()));
        let (extras, left): (Vec<_>, Vec<_>) = rest.into_iter().partition(|(_, n, _)| { let x = ext(n); PICTURES.contains(&x.as_str()) || PAPERS.contains(&x.as_str()) });
        p.left = left.len();
        let of = songs.iter().map(|s| s.2).sum::<u64>();
        let done = std::cell::Cell::new(0);
        let mut go = |n: u64| -> Res<()> { done.set(done.get() + n); if tell(done.get(), of) { Ok(()) } else { Err(STOPPED.into()) } };
        // Pictures lying next to a song that was dropped by itself may have nothing to do with it.
        let art = Art::new(self);
        for (f, n, _) in &songs { if let From::File(_) = f { art.skip(Path::new(split(n).0)) } }
        art.skip(tmp);
        let mut open: Vec<Option<File>> = zips.iter().map(|z| File::open(z).ok()).collect();
        // Albums in the order they come up, and what's known of each song.
        type Song = (From, String, u64, Found);
        let (mut order, mut groups): (Vec<(usize, String)>, HashMap<(usize, String), Vec<Song>>) = (vec![], HashMap::new());
        for (from, name, size) in songs {
            let (z, short) = (which(&from), split(&name).1.to_string());
            let found = match &from {
                From::File(f) => { let r = read(f.to_str().unwrap_or(""), 0, size as i64, &art); go(size)?; r }
                From::Zip(z, e) => {
                    let at = tmp.join(format!("{}.{}", safe(stem(&short), 120, "Song"), ext(&short)));
                    let r = File::create(&at).map_err(say).and_then(|mut w| unpack(open[*z].as_mut().ok_or(BROKEN)?, e, &mut w, &mut go));
                    let r = r.map(|_| read(at.to_str().unwrap_or(""), 0, size as i64, &art));
                    let _ = fs::remove_file(&at);
                    match r { Ok(f) => f, Err(e) if e == STOPPED => return Err(e), Err(e) => { p.bad.push((short, e)); continue } }
                }
            };
            let k = (z, found.key.clone());
            if !groups.contains_key(&k) { order.push(k.clone()) }
            groups.entry(k).or_default().push((from, name, size, found));
        }
        let mut extras: Vec<_> = extras.into_iter().map(Some).collect();
        let mut plan = vec![];
        for k in order {
            let mut l = groups.remove(&k).unwrap_or_default();
            l.sort_by(|a, b| (a.3.disc, a.3.no).cmp(&(b.3.disc, b.3.no)));
            let (z, first) = (k.0, &l[0].3);
            let one = l.iter().all(|s| s.3.artist == first.artist);
            let artist = if !first.album_artist.is_empty() { first.album_artist.clone() } else if one { first.artist.clone() } else { "Various artists".into() };
            // Without an album in its tags, the zip's own name says the most.
            let untitled = k.1.starts_with("l|");
            let zip = zips.get(z).and_then(|z| z.file_stem()).and_then(|s| s.to_str()).unwrap_or("").to_string();
            let title = if untitled { if zip.is_empty() { "Loose songs".into() } else { zip.clone() } } else { first.album.clone() };
            let (names, dirs): (Vec<_>, HashSet<_>) = (l.iter().map(|s| stem(split(&s.1).1)).collect(), l.iter().map(|s| split(&s.1).0.to_string()).collect());
            let cut = shared(&names, &artist, &first.album).len();
            let mut taken = HashSet::new();
            // Names that are the same twice, from discs that aren't in folders called that, get a number.
            let mut unique = |n: String| { let mut m = n.clone(); let mut i = 2; while !taken.insert(m.to_lowercase()) { m = format!("{} ({i}).{}", stem(&n), ext(&n)); i += 1 } m };
            let disc = |dir: &str| { let d = split(dir).1; if dirs.len() > 1 && disc_folder(d) { format!("{}\\", safe(d, 40, "Disc")) } else { String::new() } };
            let calls: Vec<String> = l.iter().map(|s| { let (dir, n) = split(&s.1); unique(format!("{}{}.{}", disc(dir), safe(&stem(n)[cut..], 120, "Song"), ext(n))) }).collect();
            // Pictures and booklets go with the first album they're in the same folder as, or above.
            let mut with = vec![];
            for x in &mut extras {
                let Some((f, n, _)) = x else { continue };
                let dir = split(n).0;
                if which(f) != z || !dirs.iter().any(|d| d == dir || d.starts_with(&format!("{dir}/")) || d.starts_with(&format!("{dir}\\")) || dir.is_empty() || dir.starts_with(d.as_str())) { continue }
                let (from, n, size) = x.take().unwrap_or_else(|| unreachable!());
                let short = split(&n).1;
                let s = stem(short);
                let s = if cut > 0 && s.len() > cut && s.is_char_boundary(cut) && s[..cut] == names[0][..cut] { &s[cut..] } else { s };
                with.push((cover_like(&n), Piece { name: unique(format!("{}.{}", safe(s, 120, "Picture"), ext(short))), from, size }));
            }
            // A cover from inside a song, or else the picture that's called one.
            let mut cover = l.iter().find_map(|s| s.3.cover.clone());
            if cover.is_none() && let Some((_, c)) = with.iter().filter(|x| x.0.is_some() && x.1.size < 40 << 20).min_by_key(|x| x.0) {
                let data = match &c.from { From::File(f) => fs::read(f).ok(), From::Zip(z, e) => { let mut b = vec![]; open[*z].as_mut().and_then(|f| unpack(f, e, &mut b, &mut |_| Ok(())).ok()).map(|_| b) } };
                cover = data.and_then(|d| art.keep(&d));
            }
            // It'll be swept away with the old logos, unless the album's added.
            if let Some(c) = &cover { self.db().execute("INSERT OR REPLACE INTO logos VALUES(?,?,?)", params![format!("app:{c}"), c, now()]).map_err(say)?; }
            let look = cover.as_ref().and_then(|c| self.face(c));
            let f = &l[0].3;
            p.albums.push(Arrival {
                to: self.place(&p.folder, &artist, if untitled { "" } else { &title }, &zip), title, artist, year: l.iter().map(|s| s.3.year).max().unwrap_or(0),
                cover: look.as_ref().map(|l| l.cover.clone()).unwrap_or_default(), palette: look.map(|l| l.palette),
                format: quality(&f.format, f.bits, f.rate, f.kbps), size: l.iter().map(|s| s.2).chain(with.iter().map(|w| w.1.size)).sum(),
                songs: l.iter().map(|s| New { title: s.3.title.clone(), artist: s.3.artist.clone(), no: s.3.no, secs: s.3.duration, had: self.as_good(&s.3) }).collect(),
            });
            plan.push((l.into_iter().zip(calls).map(|(s, name)| Piece { from: s.0, name, size: s.2 }).collect(), with.into_iter().map(|w| w.1).collect()));
        }
        Ok((p, Open { zips, albums: plan }))
    }

    /// The music folder with the most in it.
    fn fullest(&self, folders: &[String]) -> String {
        let db = self.db();
        let count = |f: &str| db.query_row("SELECT COUNT(*) FROM tracks WHERE gone=0 AND substr(path,1,length(?1))=?1", [f], |r| r.get::<_, i64>(0)).unwrap_or(0);
        folders.iter().enumerate().max_by_key(|(i, f)| (count(f), std::cmp::Reverse(*i))).map(|x| x.1.clone()).unwrap_or_default()
    }
    /// Where in it an album would go: in the folder its artist already has, or else in a new one.
    fn place(&self, folder: &str, artist: &str, album: &str, zip: &str) -> String {
        let had: Vec<String> = { let db = self.db(); db.prepare("SELECT DISTINCT t.path FROM tracks t JOIN albums a ON a.id=t.album WHERE t.gone=0 AND (a.artist=?1 COLLATE NOCASE OR t.artist=?1 COLLATE NOCASE) LIMIT 200").and_then(|mut q| q.query_map([artist], |r| r.get(0)).map(|l| l.flatten().collect())).unwrap_or_default() };
        let home = had.iter().find_map(|p| { let r = Path::new(p).strip_prefix(folder).ok()?; let d = r.iter().next()?.to_str()?; (r.iter().count() > 2 && words::same(d, artist)).then(|| d.to_string()) }).unwrap_or_else(|| safe(artist, 80, "Unknown artist"));
        if !album.is_empty() { format!("{home}\\{}", safe(album, 100, "Untitled")) } else if zip.is_empty() { home } else { safe(zip, 100, "Untitled") }
    }
    /// The copy you have of a song, if it's no worse than this one.
    fn as_good(&self, f: &Found) -> String {
        let r = self.db().query_row("SELECT format,bits,rate,kbps FROM tracks WHERE gone=0 AND title=?1 COLLATE NOCASE AND artist=?2 COLLATE NOCASE AND ABS(duration-?3)<4 ORDER BY bits DESC,rate DESC,kbps DESC LIMIT 1", params![f.title, f.artist, f.duration], |r| Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?, r.get::<_, u32>(2)?, r.get::<_, u32>(3)?))).optional().ok().flatten();
        let rank = |bits: u32, rate: u32, kbps: u32| if bits > 0 { (bits, rate, 0) } else { (0, 0, kbps) };
        r.filter(|(_, b, r, k)| rank(*b, *r, *k) >= rank(f.bits, f.rate, f.kbps)).map(|(x, b, r, k)| quality(&x, b, r, k)).unwrap_or_default()
    }

    // ---- putting it away
    /// Files the songs that were picked, and what belongs with them. Nothing that's there already is written over. If it's called off or
    /// goes wrong, what had been filed so far is taken away again. Hands back where the songs are.
    pub fn file_away(&self, open: &Open, orders: &[Order], tell: &dyn Fn(u64, u64), stop: &AtomicBool) -> Res<Vec<PathBuf>> {
        let folders = self.folders()?;
        let mut todo = vec![];
        for ((songs, extras), o) in open.albums.iter().zip(orders) {
            if o.songs.is_empty() { continue }
            if !folders.contains(&o.folder) { return Err("that isn’t one of your music folders".into()) }
            // It can be typed by hand, so every part of it is made into a name Windows will take.
            let dir = o.to.split(['/', '\\']).map(|s| safe(s, 100, "")).filter(|s| !s.is_empty()).fold(PathBuf::from(&o.folder), |p, s| p.join(s));
            todo.extend(o.songs.iter().filter_map(|&i| songs.get(i)).map(|s| (s, dir.clone(), true)).chain(extras.iter().map(|x| (x, dir.clone(), false))));
        }
        let of: u64 = todo.iter().map(|t| t.0.size).sum();
        for f in orders.iter().filter(|o| !o.songs.is_empty()).map(|o| &o.folder).collect::<HashSet<_>>() {
            let mut room = 0;
            if unsafe { GetDiskFreeSpaceExW(&HSTRING::from(f.as_str()), Some(&mut room), None, None) }.is_ok() && room < of + (64 << 20) { return Err(format!("there isn’t enough room in {f}")) }
        }
        let (mut made, mut dirs, mut out) = (vec![], vec![], vec![]);
        let r = (|| {
            let mut zips: Vec<File> = open.zips.iter().map(|z| File::open(z).map_err(|_| "it isn’t where it was any more".to_string())).collect::<Res<_>>()?;
            let mut done = 0;
            for (p, dir, song) in &todo {
                let mut to = dir.join(&p.name);
                let home = to.parent().unwrap_or(dir).to_path_buf();
                for d in home.ancestors().take_while(|d| !d.exists()).map(Path::to_path_buf).collect::<Vec<_>>().into_iter().rev() { fs::create_dir(&d).map_err(say)?; dirs.push(d) }
                // The same file again, most likely. One that only has the same name gets a number.
                if to.metadata().is_ok_and(|m| m.len() == p.size) { done += p.size; tell(done, of); if *song { out.push(to) } continue }
                let short = split(&p.name).1;
                let mut i = 2;
                while to.exists() { to = home.join(format!("{} ({i}).{}", stem(short), ext(short))); i += 1 }
                // Under another name until it's all there, so nobody reads half a song.
                let part = home.join(format!("{PART}{}", to.file_name().and_then(|n| n.to_str()).unwrap_or("song")));
                made.push(part.clone());
                let mut w = File::create(&part).map_err(say)?;
                let mut go = |n: u64| { done += n; tell(done, of); if stop.load(Relaxed) { Err(STOPPED.to_string()) } else { Ok(()) } };
                match &p.from {
                    From::Zip(z, e) => unpack(&mut zips[*z], e, &mut w, &mut go)?,
                    From::File(f) => { let (mut r, mut b) = (File::open(f).map_err(say)?, vec![0; 1 << 18]); loop { let n = r.read(&mut b).map_err(say)?; if n == 0 { break } w.write_all(&b[..n]).map_err(say)?; go(n as u64)? } }
                }
                w.sync_all().map_err(say)?;
                drop(w);
                fs::rename(&part, &to).map_err(say)?;
                made.pop();
                made.push(to.clone());
                if *song { out.push(to) }
            }
            Ok(())
        })();
        if let Err(e) = r {
            for f in &made { let _ = fs::remove_file(f); }
            // Only goes if there's nothing in it.
            for d in dirs.iter().rev() { let _ = fs::remove_dir(d); }
            return Err(e)
        }
        // Read right away, without going through every folder.
        self.again(&out)?;
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{Compression, write::DeflateEncoder};

    fn data(n: &str) -> Vec<u8> { fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(n)).unwrap() }
    /// A zip with these in it, packed or as they are. `flags` is what each says about itself.
    fn zip(l: &[(&[u8], &[u8], bool, u16)]) -> Vec<u8> {
        let (mut out, mut end) = (vec![], vec![]);
        for (name, d, pack, flags) in l {
            let body = if *pack { let mut e = DeflateEncoder::new(vec![], Compression::fast()); e.write_all(d).unwrap(); e.finish().unwrap() } else { d.to_vec() };
            let mut c = Crc::new(); c.update(d);
            let same = [&20u16.to_le_bytes()[..], &flags.to_le_bytes(), &(if *pack { 8u16 } else { 0 }).to_le_bytes(), &[0; 4], &c.sum().to_le_bytes(), &(body.len() as u32).to_le_bytes(), &(d.len() as u32).to_le_bytes(), &(name.len() as u16).to_le_bytes(), &[0; 2]].concat();
            end.extend([&b"PK\x01\x02\x14\0"[..], &same, &[0; 10], &(out.len() as u32).to_le_bytes(), name].concat());
            out.extend([&b"PK\x03\x04"[..], &same, name, &body].concat());
        }
        let n = (l.len() as u16).to_le_bytes();
        let from = out.len() as u32;
        [out, end.clone(), [&b"PK\x05\x06\0\0\0\0"[..], &n, &n, &(end.len() as u32).to_le_bytes(), &from.to_le_bytes(), &[5, 0], b"hello"].concat()].concat()
    }
    fn room(n: &str) -> (PathBuf, Library, PathBuf) {
        let d = crate::tests_dir().join(format!("nocturne-parcel-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let music = d.join("music");
        fs::create_dir_all(&music).unwrap();
        let lib = Library::open(&d.join("data")).unwrap();
        lib.add_folder(music.to_str().unwrap()).unwrap();
        (d, lib, music)
    }
    fn files(d: &Path) -> Vec<String> { let mut l: Vec<_> = walkdir::WalkDir::new(d).into_iter().flatten().filter(|e| e.file_type().is_file()).map(|e| e.path().strip_prefix(d).unwrap().to_str().unwrap().to_string()).collect(); l.sort(); l }

    #[test]
    fn an_album_from_a_zip() {
        let (d, lib, music) = room("album");
        let (a, b) = (data("tagged.flac"), data("tagged.mp3"));
        let mut pic = std::io::Cursor::new(vec![]);
        image::RgbImage::from_fn(300, 300, |x, y| image::Rgb([x as u8, 90, y as u8])).write_to(&mut pic, image::ImageFormat::Png).unwrap();
        let z = d.join("Lunaris - Moonlit.zip");
        fs::write(&z, zip(&[(b"Lunaris - Moonlit - 03 Glass Rain.flac", &a, false, 0), (b"Lunaris - Moonlit - 04 Second.mp3", &b, true, 0), (b"cover.png", pic.get_ref(), true, 0), (b"__MACOSX/._cover.png", b"x", false, 0), (b"readme.exe", b"MZ", false, 0), (b"notes/", b"", false, 0)])).unwrap();
        let told = std::cell::RefCell::new((0, 0));
        let (p, open) = lib.look_through(std::slice::from_ref(&z), &|a, b| { *told.borrow_mut() = (a, b); true }).unwrap();
        println!("{p:#?}");
        let x = &p.albums[0];
        assert_eq!((p.albums.len(), p.left, p.bad.len(), x.title.as_str(), x.artist.as_str(), x.songs.len(), x.to.as_str()), (1, 1, 0, "Moonlit", "Lunaris", 2, "Lunaris\\Moonlit"));
        assert!(!x.cover.is_empty() && x.palette.is_some() && x.songs.iter().all(|s| s.had.is_empty()));
        assert_eq!(*told.borrow(), ((a.len() + b.len()) as u64, (a.len() + b.len()) as u64));
        assert!(files(&music).is_empty() && !lib.dir.join("unpacking").exists());
        let order = |to: &str, songs: &[usize]| [Order { folder: music.to_str().unwrap().into(), to: to.into(), songs: songs.into() }];
        // Called off part of the way through: nothing's left behind.
        let stop = AtomicBool::new(false);
        assert_eq!(lib.file_away(&open, &order(&x.to, &[0, 1]), &|a, _| if a > 100_000 { stop.store(true, Relaxed) }, &stop), Err("stopped".into()));
        assert!(fs::read_dir(&music).unwrap().next().is_none());
        // For real, somewhere that isn't quite allowed.
        let l = lib.file_away(&open, &order("..\\Lunaris/../Moon:lit?\\", &[0, 1]), &|_, _| {}, &AtomicBool::new(false)).unwrap();
        assert_eq!(files(&music), ["Lunaris\\Moon-lit\\03 Glass Rain.flac", "Lunaris\\Moon-lit\\04 Second.mp3", "Lunaris\\Moon-lit\\cover.png"]);
        assert_eq!((fs::read(&l[0]).unwrap(), fs::read(&l[1]).unwrap()), (a, b));
        assert!(l.iter().all(|p| lib.find(p).is_some()));
        // Once more: nothing's written twice, and it's known that you have it. The artist has a folder now.
        let (p, open) = lib.look_through(&[z], &|_, _| true).unwrap();
        assert!(p.albums[0].songs.iter().all(|s| !s.had.is_empty()), "{p:?}");
        assert_eq!(p.albums[0].to, "Lunaris\\Moonlit");
        assert_eq!(lib.file_away(&open, &order("Lunaris\\Moon-lit", &[0, 1]), &|_, _| {}, &AtomicBool::new(false)).unwrap().len(), 2);
        assert_eq!(files(&music).len(), 3);
        // Only the ones that were picked.
        assert_eq!(lib.file_away(&open, &order("One", &[1]), &|_, _| {}, &AtomicBool::new(false)).unwrap().len(), 1);
        assert_eq!(files(&music.join("One")), ["04 Second.mp3", "cover.png"]);
        assert!(lib.file_away(&open, &[Order { folder: d.to_str().unwrap().into(), to: "x".into(), songs: vec![0] }], &|_, _| {}, &AtomicBool::new(false)).is_err());
        drop(lib);
        fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn zips_that_mean_harm() {
        let (d, lib, music) = room("harm");
        let a = data("one.flac");
        let file = |n: &str, b: Vec<u8>| { let p = d.join(n); fs::write(&p, b).unwrap(); p };
        let whole = zip(&[(b"..\\..\\..\\up.flac", &a, false, 0), (b"C:/Windows/away.flac", &a, true, 0), (b"/abs/aux.flac", &a, false, 0), (b"x/song.flac:hidden.flac", &a, false, 0), (b"CD1/01.flac", &a, false, 0), (b"CD2/01.flac", &a, false, 0)]);
        let mut bent = zip(&[(b"bent.flac", &a, false, 0)]);
        bent[5000] ^= 1;
        let mut more = zip(&[(b"more.flac", &a, true, 0)]);
        // Says it's a tenth of the size it is.
        let i = more.windows(4).rposition(|w| w == b"PK\x01\x02").unwrap() + 24;
        more[i..i + 4].copy_from_slice(&(a.len() as u32 / 10).to_le_bytes());
        let l = [file("odd.zip", whole), file("bent.zip", bent), file("more.zip", more), file("half.zip", zip(&[(b"half.flac", &a, false, 0)])[..9000].to_vec()), file("locked.zip", zip(&[(b"locked.flac", &a, false, 1)])), file("dull.zip", zip(&[(b"a.txt", b"hi", false, 0)])), file("empty.zip", vec![]), file("no.zip", vec![0; 70_000])];
        let (p, open) = lib.look_through(&l, &|_, _| true).unwrap();
        println!("{:#?} {:?}", p.bad, p.albums.iter().map(|a| (&a.to, a.songs.len())).collect::<Vec<_>>());
        assert_eq!(p.bad.iter().map(|b| b.0.as_str()).collect::<HashSet<_>>(), ["bent.flac", "more.flac", "half.zip", "locked.zip", "dull.zip", "empty.zip", "no.zip"].into());
        assert_eq!((p.albums.len(), p.albums[0].songs.len()), (1, 6));
        let o = [Order { folder: p.folder.clone(), to: p.albums[0].to.clone(), songs: (0..6).collect() }];
        for f in lib.file_away(&open, &o, &|_, _| {}, &AtomicBool::new(false)).unwrap() { assert!(f.starts_with(&music), "{f:?}") }
        println!("{:?}", files(&d));
        assert_eq!(files(&music), ["odd\\CD1\\01.flac", "odd\\CD2\\01.flac", "odd\\_aux.flac", "odd\\away.flac", "odd\\song.flac-hidden.flac", "odd\\up.flac"]);
        drop(lib);
        fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn songs_by_themselves() {
        let (d, lib, music) = room("loose");
        fs::create_dir_all(d.join("dl")).unwrap();
        for (a, b) in [("tagged.flac", "dl/x.flac"), ("one.flac", "dl/Some Song.flac")] { fs::write(d.join(b), data(a)).unwrap() }
        fs::write(d.join("dl/cover.png"), b"not even a picture").unwrap();
        let (p, open) = lib.look_through(&[d.join("dl/x.flac"), d.join("dl/Some Song.flac")], &|_, _| true).unwrap();
        assert_eq!(p.albums.iter().map(|a| (a.to.as_str(), a.songs[0].title.as_str())).collect::<Vec<_>>(), [("Lunaris\\Moonlit", "Glass & <b>Rain</b>"), ("Unknown artist", "Some Song")]);
        let o: Vec<_> = p.albums.iter().map(|a| Order { folder: p.folder.clone(), to: a.to.clone(), songs: vec![0] }).collect();
        lib.file_away(&open, &o, &|_, _| {}, &AtomicBool::new(false)).unwrap();
        assert_eq!(files(&music), ["Lunaris\\Moonlit\\x.flac", "Unknown artist\\Some Song.flac"]);
        assert_eq!(files(&d.join("dl")).len(), 3);
        drop(lib);
        fs::remove_dir_all(&d).unwrap();
    }
    /// Zips other programs made: `NOCTURNE_ZIPS` is a folder of them. Each is looked through and filed, somewhere of its own.
    #[test]
    #[ignore]
    fn real_zips() {
        let from = PathBuf::from(std::env::var("NOCTURNE_ZIPS").unwrap());
        let mut l: Vec<_> = fs::read_dir(from).unwrap().flatten().map(|e| e.path()).filter(|p| ext(p.to_str().unwrap()) == "zip").collect();
        l.sort();
        for z in l {
            let (d, lib, music) = room("real");
            let (p, open) = lib.look_through(std::slice::from_ref(&z), &|_, _| true).unwrap();
            let o: Vec<_> = p.albums.iter().map(|a| Order { folder: p.folder.clone(), to: a.to.clone(), songs: (0..a.songs.len()).collect() }).collect();
            let n = lib.file_away(&open, &o, &|_, _| {}, &AtomicBool::new(false)).unwrap().len();
            println!("{:?}: {n} songs, {} left, bad {:?}, {:?}", z.file_name().unwrap(), p.left, p.bad, files(&music));
            assert!(n > 0 && p.bad.is_empty());
            drop(lib);
            fs::remove_dir_all(&d).unwrap();
        }
    }
    #[test]
    fn names() {
        assert_eq!(shared(&["A & B - Night - 01 One", "A & B - Night - 02 Two"], "A & B", "Night"), "A & B - Night - ");
        assert_eq!(shared(&["Suite - Part 1", "Suite - Part 2"], "Somebody", "Other"), "");
        assert_eq!(shared(&["A - Night - Only"], "A", "Night"), "A - Night - ");
        assert_eq!(shared(&["01 One", "02 Two"], "A", "Night"), "");
        assert_eq!(shared(&["Ä - Ö - 1", "Ä - Ö - 2"], "Ä", "Ö"), "Ä - Ö - ");
        assert_eq!(named(b"caf\x82.mp3"), "café.mp3");
        assert_eq!(named(b"Mot\x94rhead"), "Motörhead");
        assert_eq!(named(b"\x96\xe9\x82\xcc\x89\xcc.flac"), "夜の歌.flac");
        assert_eq!(named("夜.flac".as_bytes()), "夜.flac");
        assert_eq!((split("a/b\\c.x"), ext("A.FLAC"), stem("a.b.c")), (("a/b", "c.x"), "flac".into(), "a.b"));
        assert_eq!((quality("FLAC", 24, 96000, 0), quality("MP3", 0, 44100, 320), quality("FLAC", 16, 44100, 900)), ("FLAC, 24-bit, 96 kHz".into(), "MP3, 320 kbps".into(), "FLAC, 16-bit, 44.1 kHz".into()));
    }
}
