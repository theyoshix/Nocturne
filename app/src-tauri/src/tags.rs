//! Changing what a file says about itself. This is the only part of Nocturne that writes to anyone's music, so it goes carefully: the new
//! file is made in memory, read back and compared, written beside the old one, listened to, and only then takes its place, all at once.
//! What changed is kept, so undoing puts back the very same file, byte for byte.
use crate::{cue, asf, audio::decode::Source, covers, library::{Library, now, say}, podcasts::EPISODE};
use lofty::{ape::{ApeItem, ApeTag}, config::{ParseOptions, WriteOptions}, file::{AudioFile, FileType, TaggedFile, TaggedFileExt}, mp4::{Atom, AtomData, AtomIdent, Ilst}, picture::{MimeType, Picture, PictureType}, probe::Probe, tag::{ItemKey, ItemValue, Tag, TagExt, TagType}};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, io::{Cursor, Write}, path::{Path, PathBuf}, sync::{Mutex, atomic::{AtomicUsize, Ordering::Relaxed}}};

type Res<T> = Result<T, String>;
pub type Words = BTreeMap<String, String>;

/// What can be changed, and what the tag library calls it. A few have two names, and either will do.
const FIELDS: [(&str, &[ItemKey]); 13] = [
    ("title", &[ItemKey::TrackTitle]), ("artist", &[ItemKey::TrackArtist]), ("album", &[ItemKey::AlbumTitle]), ("albumArtist", &[ItemKey::AlbumArtist]),
    ("genre", &[ItemKey::Genre]), ("year", &[ItemKey::RecordingDate, ItemKey::Year, ItemKey::ReleaseDate]), ("no", &[ItemKey::TrackNumber]), ("of", &[ItemKey::TrackTotal]),
    ("disc", &[ItemKey::DiscNumber]), ("discs", &[ItemKey::DiscTotal]), ("bpm", &[ItemKey::IntegerBpm, ItemKey::Bpm]), ("composer", &[ItemKey::Composer]), ("comment", &[ItemKey::Comment]),
];
/// Files being written have this in front of their name, so nothing takes them for songs.
pub const PART: &str = ".nocturne-saving-";

#[derive(Deserialize)]
pub struct Edit { pub id: i64, pub set: Words, /** A picture to put in it, or an empty path to take its own out. */ #[serde(default)] pub cover: Option<String> }
/// What a file says now. `stuck` is why it can't be changed, if it can't.
#[derive(Serialize)]
pub struct Said { id: i64, file: String, words: Words, pic: Option<Pic>, stuck: Option<String> }
#[derive(Serialize)]
pub struct Pic { name: String, w: u32, h: u32, size: usize }
#[derive(Serialize)]
pub struct Done { pub saved: usize, /** Which song, its file, and why. */ pub lost: Vec<(i64, String, String)> }
/// The last change there is to undo.
#[derive(Serialize)]
pub struct Last { at: i64, songs: i64 }

fn kind(p: &Path) -> String { p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase() }
fn careful<T>(f: impl FnOnce() -> Res<T>) -> Res<T> { std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)).unwrap_or_else(|_| Err("its tags are damaged".into())) }

fn parse(b: &[u8], kind: &str) -> Res<TaggedFile> {
    if kind == "wma" { return asf::parse(b, b.len() as u64).ok_or_else(|| "its tags are damaged".into()) }
    let ty = FileType::from_ext(kind).ok_or("this kind of file can’t be changed")?;
    Probe::with_file_type(Cursor::new(b), ty).options(ParseOptions::new()).guess_file_type().map_err(say)?.read().map_err(say)
}

/// Everything a file says, in the shape it's compared in.
struct Seen { words: Words, pics: Vec<Vec<u8>>, seconds: f64, rate: u32, ch: u8 }
fn see(b: &[u8], kind: &str) -> Res<Seen> { Ok(told(parse(b, kind)?, ape(&mut Cursor::new(b), kind))) }
/// The same from the file itself, which only reads as much of it as it has to.
fn glance(p: &Path, kind: &str) -> Res<Seen> {
    let mut f = std::io::BufReader::new(fs::File::open(p).map_err(gone)?);
    let file = if kind == "wma" { asf::read(p).ok_or("its tags are damaged")? } else {
        let ty = FileType::from_ext(kind).ok_or("this kind of file can’t be changed")?;
        Probe::with_file_type(&mut f, ty).options(ParseOptions::new()).guess_file_type().map_err(say)?.read().map_err(say)?
    };
    Ok(told(file, ape(&mut f, kind)))
}
fn told(file: TaggedFile, more: Option<ApeTag>) -> Seen {
    let tags: Vec<_> = file.primary_tag().into_iter().chain(file.tags()).collect();
    let mut words = Words::new();
    for (name, keys) in FIELDS {
        let Some(l) = keys.iter().find_map(|k| tags.iter().map(|t| t.get_strings(*k).map(str::trim).filter(|s| !s.is_empty()).collect::<Vec<_>>()).find(|l| !l.is_empty())) else { continue };
        words.insert(name.into(), if ["artist", "genre", "composer"].contains(&name) { l.join("; ") } else { l[0].into() });
    }
    // "3/12" is the third of twelve.
    for (n, of) in [("no", "of"), ("disc", "discs")] {
        if let Some((a, b)) = words.get(n).and_then(|s| s.split_once('/')).map(|(a, b)| (a.trim().to_string(), b.trim().to_string())) { words.insert(n.into(), a); if !b.is_empty() { words.entry(of.into()).or_insert(b); } }
    }
    let mut pics: Vec<Vec<u8>> = tags.iter().find(|t| t.picture_count() > 0).map(|t| { let mut l: Vec<_> = t.pictures().iter().collect(); l.sort_by_key(|p| p.pic_type() != PictureType::CoverFront); l.iter().map(|p| p.data().to_vec()).collect() }).unwrap_or_default();
    // The tag library reads these from an APE tag, but doesn't pass them on.
    if let Some(t) = more {
        if let Some(ItemValue::Text(s)) = t.get("BPM").map(|i| i.value()) { words.entry("bpm".into()).or_insert(s.trim().into()); }
        if pics.is_empty() { pics = ART.iter().filter_map(|k| match t.get(k)?.value() { ItemValue::Binary(b) => Some(b[b.iter().position(|&c| c == 0)? + 1..].to_vec()), _ => None }).collect() }
    }
    let q = file.properties();
    Seen { words, pics, seconds: q.duration().as_secs_f64(), rate: q.sample_rate().unwrap_or(0), ch: q.channels().unwrap_or(0) }
}
const ART: [&str; 3] = ["Cover Art (Front)", "Cover Art (Other)", "Cover Art (Back)"];
fn ape<R: std::io::Read + std::io::Seek>(c: &mut R, kind: &str) -> Option<ApeTag> {
    c.rewind().ok()?;
    match kind {
        "ape" => lofty::ape::ApeFile::read_from(c, ParseOptions::new()).ok()?.ape().cloned(),
        "wv" => lofty::wavpack::WavPackFile::read_from(c, ParseOptions::new()).ok()?.ape().cloned(),
        _ => None,
    }
}

fn put(t: &mut Tag, name: &str, keys: &[ItemKey], v: &str) {
    // Several artists or genres stay several if they already were.
    let many = ["artist", "genre", "composer"].contains(&name) && t.get_strings(keys[0]).count() > 1;
    // "3/12" in one field: changing the 3 shouldn't lose the 12.
    if (name == "no" || name == "disc") && let Some(all) = t.get_string(keys[0]).and_then(|s| s.split_once('/')).map(|(_, n)| n.trim().to_string()) {
        let of = if name == "no" { ItemKey::TrackTotal } else { ItemKey::DiscTotal };
        if t.get_string(of).is_none() && !all.is_empty() { t.insert_text(of, all); }
    }
    for k in keys { t.remove_key(*k) }
    if v.is_empty() { return }
    if many { for part in v.split(';').map(str::trim).filter(|s| !s.is_empty()) { t.push(lofty::tag::TagItem::new(keys[0], ItemValue::Text(part.into()))); } return }
    // Some formats only know one of the names.
    for k in keys { if t.insert_text(*k, v.into()) { return } }
}

/// The whole file again, saying something else. `art` is the new cover: None leaves it alone, and an empty one takes it out.
fn rewrite(old: &[u8], kind: &str, set: &Words, art: Option<&[u8]>) -> Res<Vec<u8>> {
    if kind == "wma" { return asf::rewrite(old, set, art) }
    let mut file = parse(old, kind)?;
    let (ty, main) = (file.file_type(), file.primary_tag_type());
    if !file.tag_support(main).is_writable() { return Err("this kind of file can’t be changed".into()) }
    if file.tag(main).is_none() {
        // Start from what its other tag says, so the new one doesn't hide it.
        let t = file.tags().iter().find(|t| t.item_count() > 0).cloned().map(|mut t| { t.re_map(main); t }).unwrap_or_else(|| Tag::new(main));
        file.insert_tag(t);
    }
    // Keep to the older kind of ID3 where that's what's there: some players and car stereos only know that one.
    let old3 = old.starts_with(b"ID3\x03") || ["wav", "aif", "aiff", "aifc", "dsf", "dff"].contains(&kind) && old.windows(5).any(|w| w == b"ID3\x03\0");
    let mut out = Cursor::new(old.to_vec());
    let kinds: Vec<TagType> = file.tags().iter().map(|t| t.tag_type()).filter(|t| ty.tag_support(*t).is_writable()).collect();
    for k in kinds {
        let Some(mut t) = file.remove(k) else { continue };
        for (name, keys) in FIELDS { if let Some(v) = set.get(name) { put(&mut t, name, keys, v) } }
        if let Some(a) = art && k != TagType::Id3v1 {
            while t.picture_count() > 0 { t.remove_picture(0); }
            if !a.is_empty() && (k == main || k == TagType::Id3v2) { t.push_picture(Picture::unchecked(a.to_vec()).pic_type(PictureType::CoverFront).mime_type(mime(a)).build()) }
        }
        let mut o = WriteOptions::new();
        o.use_id3v23(old3);
        // The oldest tag only has room for 30 plain letters. It gets as much as fits.
        if k == TagType::Id3v1 { o.lossy_text_encoding(true); o.implicit_truncation(true); }
        out.set_position(0);
        if k == TagType::Ape {
            let pics = t.pictures().iter().map(|p| p.data().to_vec()).next();
            let mut a: ApeTag = t.into();
            if art.is_some() {
                for k in ART { a.remove(k) }
                if let Some(p) = pics { let mut b = format!("cover.{}", if p.starts_with(b"\x89PNG") { "png" } else { "jpg" }).into_bytes(); b.push(0); b.extend(p); a.insert(ApeItem::new(ART[0].into(), ItemValue::Binary(b)).map_err(say)?) }
            }
            if let Some(v) = set.get("bpm") { a.remove("BPM"); if !v.is_empty() { a.insert(ApeItem::new("BPM".into(), ItemValue::Text(v.clone())).map_err(say)?) } }
            a.save_to(&mut out, o).map_err(say)?;
        } else { t.save_to(&mut out, o).map_err(say)? }
    }
    Ok(out.into_inner())
}
fn mime(a: &[u8]) -> MimeType { if a.starts_with(b"\x89PNG") { MimeType::Png } else { MimeType::Jpeg } }

/// Whether the new file says what it should, still says everything else it did, and is as long as it was.
fn check(old: &Seen, new: &Seen, set: &Words, art: Option<&[u8]>) -> Res<()> {
    for (name, _) in FIELDS {
        let want = set.get(name).or(old.words.get(name)).map_or("", |s| s.trim());
        let got = new.words.get(name).map_or("", |s| s.as_str());
        let same = |a: &str, b: &str| a == b || a.parse::<f64>().is_ok_and(|a| b.parse::<f64>().is_ok_and(|b| if name == "bpm" { a.round() == b.round() } else { a == b })) || a.split(';').map(str::trim).eq(b.split(';').map(str::trim));
        // A date can be kept as just its year.
        if !same(want, got) && !(name == "year" && !set.contains_key("year") && want.get(..4) == got.get(..4)) { return Err(format!("its {name} wouldn’t have been kept right")) }
    }
    let right = match art { None => old.pics == new.pics, Some([]) => new.pics.is_empty(), Some(a) => new.pics.len() == 1 && new.pics[0] == a };
    if !right { return Err("its cover wouldn’t have been kept right".into()) }
    if (old.seconds - new.seconds).abs() > 0.1 || old.rate != new.rate || old.ch != new.ch { return Err("its sound wouldn’t have been kept right".into()) }
    Ok(())
}

/// A second of sound from somewhere in a file.
fn hear(p: &Path, at: f64) -> Res<Vec<f32>> {
    let mut s = Source::open(p)?;
    if at > 0.0 { s.seek(at)? }
    let (want, mut out) = (s.rate as usize * s.ch, vec![]);
    while out.len() < want { match s.next()? { Some(b) => out.extend(b), None => break } }
    out.truncate(want);
    Ok(out)
}
fn sounds(old: &Path, new: &Path, seconds: f64) -> Res<()> {
    for at in [0.0, seconds / 2.0] {
        // One that couldn't be played before has nothing to compare.
        let Ok(a) = hear(old, at) else { continue };
        if hear(new, at)? != a { return Err("its sound wouldn’t have been kept right".into()) }
    }
    Ok(())
}

// ---- what it takes to get the old file back from the new one
/// Finds the long stretches both have, which is nearly all of any song, and keeps only the rest.
fn differ(old: &[u8], new: &[u8]) -> Vec<u8> {
    let mut out = vec![];
    piece(old, new, 0, 4, &mut out);
    out
}
fn piece(old: &[u8], new: &[u8], at: u64, deep: u8, out: &mut Vec<u8>) {
    if old.is_empty() { return }
    let head = old.iter().zip(new).take_while(|(a, b)| a == b).count();
    let tail = old[head..].iter().rev().zip(new[head..].iter().rev()).take_while(|(a, b)| a == b).count();
    let (o, n) = (&old[head..old.len() - tail], &new[head..new.len() - tail]);
    copy(out, at, head);
    // The sound may have moved along between two parts that both changed.
    let mid = o.len() / 2;
    // Silence and repeats look alike, so of the first few places it could be, the one that goes on longest is it.
    let (mut found, mut from): (Option<(usize, usize, usize)>, usize) = (None, 0);
    for _ in 0..if deep > 0 && o.len() > 65536 { 12 } else { 0 } {
        let Some(f) = find(&n[from..], &o[mid..mid + 48]).map(|f| f + from) else { break };
        let back = o[..mid].iter().rev().zip(n[..f].iter().rev()).take_while(|(a, b)| a == b).count();
        let on = o[mid..].iter().zip(&n[f..]).take_while(|(a, b)| a == b).count();
        if found.is_none_or(|b| back + on > b.1 + b.2) { found = Some((f, back, on)) }
        from = f + on;
    }
    match found {
        Some((f, back, on)) => {
            let at = at + head as u64;
            piece(&o[..mid - back], &n[..f - back], at, deep - 1, out);
            copy(out, at + (f - back) as u64, back + on);
            piece(&o[mid + on..], &n[f + on..], at + (f + on) as u64, deep - 1, out);
        }
        None if !o.is_empty() => { out.push(1); out.extend((o.len() as u64).to_le_bytes()); out.extend(o) }
        None => {}
    }
    copy(out, at + (new.len() - tail) as u64, tail);
}
fn copy(out: &mut Vec<u8>, at: u64, n: usize) { if n > 0 { out.push(0); out.extend(at.to_le_bytes()); out.extend((n as u64).to_le_bytes()) } }
fn find(b: &[u8], what: &[u8]) -> Option<usize> { let first = *what.first()?; let mut i = 0; while i + what.len() <= b.len() { i += b[i..].iter().position(|&c| c == first)?; if b[i..].starts_with(what) { return Some(i) } i += 1 } None }
fn rebuild(diff: &[u8], new: &[u8]) -> Option<Vec<u8>> {
    let (mut b, mut out) = (diff, vec![]);
    fn num(b: &mut &[u8]) -> Option<usize> { let (a, rest) = b.split_at_checked(8)?; *b = rest; Some(u64::from_le_bytes(a.try_into().ok()?) as usize) }
    while let Some((&k, rest)) = b.split_first() {
        b = rest;
        if k == 0 { let (at, n) = (num(&mut b)?, num(&mut b)?); out.extend(new.get(at..at.checked_add(n)?)?) } else { let n = num(&mut b)?; let (a, rest) = b.split_at_checked(n)?; out.extend(a); b = rest }
    }
    Some(out)
}

/// Puts a file in the place of another in one go, so there's never half a song. It keeps the day it was made.
fn swap(p: &Path, new: &[u8], ok: impl FnOnce(&Path) -> Res<()>) -> Res<()> {
    use std::os::windows::fs::FileTimesExt;
    let m = fs::metadata(p).map_err(gone)?;
    if m.permissions().readonly() { return Err("it’s marked read-only".into()) }
    let part = p.with_file_name(format!("{PART}{}", p.file_name().and_then(|n| n.to_str()).unwrap_or("song")));
    let go = || -> Res<()> {
        {
            let mut f = fs::File::create(&part).map_err(gone)?;
            f.write_all(new).map_err(gone)?;
            if let Ok(t) = m.created() { let _ = f.set_times(fs::FileTimes::new().set_created(t)); }
            f.sync_all().map_err(gone)?;
        }
        ok(&part)?;
        fs::rename(&part, p).map_err(gone)
    };
    go().inspect_err(|_| { let _ = fs::remove_file(&part); })
}
fn gone(e: std::io::Error) -> String {
    match (e.kind(), e.raw_os_error()) {
        (std::io::ErrorKind::NotFound, _) => "it isn’t there any more".into(),
        (_, Some(32 | 33 | 1175 | 1224)) => "something else is using it".into(),
        (std::io::ErrorKind::PermissionDenied, _) => "Windows won’t let it be changed, or something else is using it".into(),
        (_, Some(112)) => "the disk is full".into(),
        _ => e.to_string(),
    }
}

/// A picture that goes in a file: as it is if it's a kind every player knows, otherwise turned into one.
pub fn picture(p: &Path) -> Res<Vec<u8>> {
    let b = fs::read(p).map_err(gone)?;
    if b.starts_with(b"\x89PNG") || b.starts_with(&[0xff, 0xd8, 0xff]) { image::load_from_memory(&b).map_err(|_| "that file isn’t a picture this can read")?; return Ok(b) }
    let img = image::load_from_memory(&b).map_err(|_| "that file isn’t a picture this can read")?;
    let mut out = vec![];
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 92).encode_image(&img.to_rgb8()).map_err(say)?;
    Ok(out)
}

/// Why a song from a CUE sheet can't be changed.
const PARTLY: &str = "it’s part of a longer file";

pub fn prepare(db: &rusqlite::Connection) -> Res<()> {
    // `was` and `now` are what the whole file added up to before and after. `own` is the cover you'd picked for its album.
    db.execute_batch("CREATE TABLE IF NOT EXISTS edits(id INTEGER PRIMARY KEY, batch INT NOT NULL, track INT NOT NULL, path TEXT NOT NULL, was TEXT NOT NULL, now TEXT NOT NULL, own TEXT);").map_err(say)
}

impl Library {
    pub fn read_tags(&self, ids: &[i64]) -> Vec<Said> {
        ids.iter().map(|&id| {
            let (mut s, p) = (Said { id, file: String::new(), words: Words::new(), pic: None, stuck: None }, self.path(id));
            let Ok(p) = p.as_ref().filter_ok(|_| id < EPISODE) else { s.stuck = Some("only songs have tags to change".into()); return s };
            s.file = cue::file(p).file_name().and_then(|n| n.to_str()).unwrap_or("").into();
            if cue::split(p).1.is_some() {
                s.words = self.about_song(id).unwrap_or_default();
                s.stuck = Some(PARTLY.into());
                return s
            }
            let k = kind(p);
            match careful(|| glance(p, &k)) {
                Ok(q) => { s.words = q.words; s.pic = q.pics.first().map(|b| self.about(b)) }
                Err(e) => s.stuck = Some(e),
            }
            if k == "mka" { s.stuck = Some("this kind of file can’t be changed".into()) }
            if fs::metadata(p).is_ok_and(|m| m.permissions().readonly()) { s.stuck = Some("it’s marked read-only".into()) }
            s
        }).collect()
    }
    fn about(&self, b: &[u8]) -> Pic { let (w, h) = image::ImageReader::new(Cursor::new(b)).with_guessed_format().ok().and_then(|r| r.into_dimensions().ok()).unwrap_or((0, 0)); Pic { name: covers::name(b), w, h, size: b.len() } }
    /// Has a look at a picture before it's put in anything, and keeps small ones to show.
    pub fn peek_cover(&self, p: &Path) -> Res<Pic> {
        let b = picture(p)?;
        let pic = self.about(&b);
        let pal = covers::keep(&self.covers, &pic.name, &b)?;
        self.keep_palette(&pic.name, &pal)?;
        Ok(pic)
    }

    /// Changes files, a few at a time. `tell` hears how many are done.
    pub fn write_tags(&self, edits: &[Edit], tell: impl Fn(usize) + Sync) -> Res<Done> {
        // Each picture is read once, before anything's changed.
        let mut arts = BTreeMap::new();
        for p in edits.iter().filter_map(|e| e.cover.as_ref()) { if !arts.contains_key(p) { arts.insert(p.clone(), if p.is_empty() { vec![] } else { picture(Path::new(p))? }); } }
        let undo = self.dir.join("undo");
        fs::create_dir_all(&undo).map_err(say)?;
        let batch: i64 = self.db().query_row("SELECT IFNULL(MAX(batch),0)+1 FROM edits", [], |r| r.get(0)).map_err(say)?;
        let done = self.over(edits, tell, |e| {
            if e.id >= EPISODE { return Err("only songs have tags to change".into()) }
            let art = e.cover.as_ref().and_then(|p| arts.get(p)).map(|a| &a[..]);
            let p = self.path(e.id)?;
            if cue::split(&p).1.is_some() { return Err(PARTLY.into()) }
            let (k, old) = (kind(&p), fs::read(&p).map_err(gone)?);
            let set: Words = e.set.iter().map(|(k, v)| (k.clone(), v.trim().to_string())).collect();
            let (new, seen) = careful(|| { let a = see(&old, &k)?; let new = rewrite(&old, &k, &set, art)?; check(&a, &see(&new, &k)?, &set, art)?; Ok((new, a)) })?;
            let diff = differ(&old, &new);
            if rebuild(&diff, &new).as_deref() != Some(&old[..]) { return Err("it couldn’t have been undone".into()) }
            // Kept before the file changes: if anything stops halfway, there's still a way back.
            let kept = undo.join(format!("{batch}-{}", e.id));
            fs::write(&kept, &diff).map_err(gone)?;
            // The other half of a hybrid WavPack file goes by its name, so a copy under another name can't be compared by ear.
            let half = k == "wv" && p.with_extension("wvc").exists();
            let out = swap(&p, &new, |part| if half { if new.iter().zip(&old).take_while(|(a, b)| a == b).count() >= find(&old, b"APETAGEX").unwrap_or(old.len()) { Ok(()) } else { Err("its sound wouldn’t have been kept right".into()) } } else { sounds(&p, part, seen.seconds) });
            if let Err(e) = out { let _ = fs::remove_file(&kept); return Err(e) }
            let db = self.db();
            let own: Option<String> = db.query_row("SELECT a.own FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [e.id], |r| r.get(0)).map_err(say)?;
            db.execute("INSERT INTO edits(batch,track,path,was,now,own) VALUES(?,?,?,?,?,?)", params![batch, e.id, p.to_str(), covers::name(&old), covers::name(&new), own]).map_err(say)?;
            Ok(p)
        })?;
        // A cover put in the files takes over from one that was only picked here.
        for e in edits.iter().filter(|e| e.cover.is_some()) { self.db().execute("UPDATE albums SET own=NULL WHERE id IN (SELECT t.album FROM tracks t JOIN edits e ON e.track=t.id WHERE e.batch=? AND e.track=?)", [batch, e.id]).map_err(say)?; }
        self.tidy(&undo)?;
        Ok(done)
    }

    /// Does something to every file, a few at a time, then reads the changed ones into the library again.
    fn over(&self, l: &[Edit], tell: impl Fn(usize) + Sync, f: impl Fn(&Edit) -> Res<PathBuf> + Sync) -> Res<Done> {
        let (at, n, out) = (AtomicUsize::new(0), AtomicUsize::new(0), Mutex::new((vec![], vec![])));
        std::thread::scope(|s| for _ in 0..3.min(l.len()) {
            s.spawn(|| while let Some(e) = l.get(at.fetch_add(1, Relaxed)) {
                let r = f(e);
                let mut o = out.lock().unwrap_or_else(|e| e.into_inner());
                match r { Ok(p) => o.0.push(p), Err(why) => o.1.push((e.id, self.path(e.id).ok().and_then(|p| cue::file(&p).file_name()?.to_str().map(String::from)).unwrap_or_default(), why)) }
                drop(o);
                tell(n.fetch_add(1, Relaxed) + 1);
            });
        });
        let (ok, mut lost) = out.into_inner().unwrap_or_else(|e| e.into_inner());
        lost.sort();
        self.again(&ok)?;
        Ok(Done { saved: ok.len(), lost })
    }

    /// Gives a copy of a song in another format what the song itself says, and its cover. The song's file is only read.
    /// `ends` is how much silence an .m4a has at either end, the way iTunes says it.
    pub(crate) fn carry(&self, id: i64, from: &Path, to: &Path, ends: Option<String>) -> Res<()> {
        let (file, part) = cue::split(from);
        let (k, ty) = (kind(&file), kind(to));
        // A song without readable tags still has what the library knows of it.
        let seen = careful(|| glance(&file, &k)).ok();
        let mut words = seen.as_ref().filter(|_| part.is_none()).map(|s| s.words.clone()).unwrap_or_default();
        for (n, v) in self.about_song(id)? { if part.is_some() || matches!(n.as_str(), "title" | "artist" | "album") { words.entry(n).or_insert(v); } }
        // The cover you picked comes first, then the one inside, then the one in its folder.
        let own: Option<String> = self.db().query_row("SELECT a.own FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [id], |r| r.get(0)).map_err(say)?;
        let inside = if own.is_some() { None } else { seen.and_then(|s| s.pics.into_iter().next()) };
        let art = inside.or_else(|| fs::read(self.covers.join(format!("{}-{}.jpg", self.real_cover(id)?.cover, covers::SIZES[1]))).ok()).unwrap_or_default();
        let old = fs::read(to).map_err(gone)?;
        // Loudness, lyrics and whatever else has a name in both formats goes along.
        let rest = if part.is_some() || k == "wma" { None } else { careful(|| { let mut f = std::io::BufReader::new(fs::File::open(&file).map_err(gone)?); let t = Probe::with_file_type(&mut f, FileType::from_ext(&k).ok_or("")?).options(ParseOptions::new()).read().map_err(say)?; Ok(t.primary_tag().or(t.first_tag()).cloned()) }).ok().flatten() };
        let new = careful(|| {
            let mut f = parse(&old, &ty)?;
            let main = f.primary_tag_type();
            let mut t = rest.unwrap_or_else(|| Tag::new(main));
            t.re_map(main);
            for k in [ItemKey::EncoderSoftware, ItemKey::EncoderSettings, ItemKey::EncodedBy] { t.remove_key(k) }
            while t.picture_count() > 0 { t.remove_picture(0); }
            for (name, keys) in FIELDS { put(&mut t, name, keys, words.get(name).map_or("", |s| s.as_str())) }
            if !art.is_empty() { t.push_picture(Picture::unchecked(art.clone()).pic_type(PictureType::CoverFront).mime_type(mime(&art)).build()) }
            f.clear();
            let mut out = Cursor::new(old.clone());
            if ty == "m4a" {
                let mut t: Ilst = t.into();
                if let Some(e) = &ends { t.insert(Atom::new(AtomIdent::Freeform { mean: "com.apple.iTunes".into(), name: "iTunSMPB".into() }, AtomData::UTF8(e.clone()))) }
                t.save_to(&mut out, WriteOptions::new()).map_err(say)?;
            } else { t.save_to(&mut out, WriteOptions::new()).map_err(say)? }
            Ok(out.into_inner())
        })?;
        let (was, is) = (see(&old, &ty)?, see(&new, &ty)?);
        if (was.seconds - is.seconds).abs() > 0.1 || was.rate != is.rate { return Err("its tags couldn’t be written".into()) }
        fs::write(to, new).map_err(gone)
    }
    /// What the library knows of a song, by the same names.
    fn about_song(&self, id: i64) -> Res<Words> {
        let l = self.db().query_row("SELECT t.title,t.artist,a.title,a.artist,t.genre,t.year,t.no,t.disc FROM tracks t JOIN albums a ON a.id=t.album WHERE t.id=?", [id], |r| Ok([r.get::<_, String>(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get::<_, i64>(5)?.to_string(), r.get::<_, i64>(6)?.to_string(), r.get::<_, i64>(7)?.to_string()])).map_err(say)?;
        Ok(["title", "artist", "album", "albumArtist", "genre", "year", "no", "disc"].iter().zip(l).filter(|x| !x.1.is_empty() && x.1 != "0").map(|(k, v)| (k.to_string(), v)).collect())
    }

    pub fn last_edit(&self) -> Res<Option<Last>> {
        let db = self.db();
        let Some((batch, songs)): Option<(i64, i64)> = db.query_row("SELECT batch,COUNT(*) FROM edits GROUP BY batch ORDER BY batch DESC LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?))).optional().map_err(say)? else { return Ok(None) };
        let track: i64 = db.query_row("SELECT track FROM edits WHERE batch=? LIMIT 1", [batch], |r| r.get(0)).map_err(say)?;
        let at = fs::metadata(self.dir.join("undo").join(format!("{batch}-{track}"))).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(now(), |d| d.as_secs() as i64);
        Ok(Some(Last { at, songs }))
    }

    /// Puts back the files of the last change exactly as they were. One that something else has changed since is left alone.
    pub fn undo_tags(&self, tell: impl Fn(usize) + Sync) -> Res<Done> {
        type Row = (i64, String, String, String, Option<String>);
        let (batch, rows): (i64, Vec<Row>) = {
            let db = self.db();
            let batch = db.query_row("SELECT MAX(batch) FROM edits", [], |r| r.get::<_, Option<i64>>(0)).map_err(say)?.ok_or("there’s nothing to undo")?;
            let mut q = db.prepare("SELECT track,path,was,now,own FROM edits WHERE batch=?").map_err(say)?;
            let l = q.query_map([batch], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
            (batch, l)
        };
        let l: Vec<_> = rows.iter().map(|r| Edit { id: r.0, set: Words::new(), cover: None }).collect();
        let undo = self.dir.join("undo");
        let done = self.over(&l, tell, |e| {
            let r = rows.iter().find(|r| r.0 == e.id).ok_or("it isn’t there any more")?;
            // Wherever the library has it now, in case it moved.
            let p = self.path(e.id).unwrap_or_else(|_| r.1.clone().into());
            if cue::split(&p).1.is_some() { return Err(PARTLY.into()) }
            let new = fs::read(&p).map_err(gone)?;
            if covers::name(&new) != r.3 { return Err("something else has changed it since".into()) }
            let kept = undo.join(format!("{batch}-{}", e.id));
            let old = rebuild(&fs::read(&kept).map_err(gone)?, &new).filter(|o| covers::name(o) == r.2).ok_or("what was kept of it is damaged")?;
            swap(&p, &old, |_| Ok(()))?;
            self.db().execute("DELETE FROM edits WHERE batch=? AND track=?", [batch, e.id]).map_err(say)?;
            let _ = fs::remove_file(kept);
            Ok(p)
        })?;
        let db = self.db();
        for r in &rows { if let Some(own) = &r.4 { db.execute("UPDATE albums SET own=?2 WHERE own IS NULL AND id=(SELECT album FROM tracks WHERE id=?1)", params![r.0, own]).map_err(say)?; } }
        // Those that couldn't be put back never will be, and mustn't stand in the way of the change before.
        if done.saved > 0 || done.lost.iter().all(|l| ["since", "damaged", "any more"].iter().any(|w| l.2.contains(w))) { db.execute("DELETE FROM edits WHERE batch=?", [batch]).map_err(say)?; }
        Ok(done)
    }

    /// Keeps the last 30 changes, and no more than about 2 GB of them. The newest always stays.
    fn tidy(&self, undo: &Path) -> Res<()> {
        let db = self.db();
        let mut q = db.prepare("SELECT batch,track FROM edits ORDER BY batch DESC").map_err(say)?;
        let l: Vec<(i64, i64)> = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(say)?.collect::<Result<_, _>>().map_err(say)?;
        let (mut size, mut seen, mut from) = (0, vec![], 0);
        for (b, t) in &l {
            if !seen.contains(b) { seen.push(*b) }
            size += fs::metadata(undo.join(format!("{b}-{t}"))).map_or(0, |m| m.len());
            if seen.len() > 1 && (seen.len() > 30 || size > 2 << 30) { from = *b; break }
        }
        for (b, t) in l.iter().filter(|l| l.0 <= from) { let _ = fs::remove_file(undo.join(format!("{b}-{t}"))); }
        db.execute("DELETE FROM edits WHERE batch<=?", [from]).map(drop).map_err(say)
    }
}

/// A path that's there and that something's true of.
trait FilterOk<T> { fn filter_ok(self, f: impl FnOnce(&T) -> bool) -> Result<T, ()>; }
impl<T, E> FilterOk<T> for Result<T, E> { fn filter_ok(self, f: impl FnOnce(&T) -> bool) -> Result<T, ()> { match self { Ok(t) if f(&t) => Ok(t), _ => Err(()) } } }

#[cfg(test)]
#[path = "tags_tests.rs"]
mod tests;
