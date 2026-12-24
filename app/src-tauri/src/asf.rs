//! Tags and details from WMA files, which the tag library doesn't read. Everything is in the header, as a list of objects that each
//! start with a 16-byte name and a size.
use lofty::{file::{FileType, TaggedFile, TaggedFileExt}, picture::{MimeType, Picture, PictureType}, properties::FileProperties, tag::{ItemKey, ItemValue, Tag, TagItem, TagType}};
use std::{fs::File, io::Read, path::Path, time::Duration};

const fn id(v: u128) -> [u8; 16] {
    let b = v.to_be_bytes();
    [b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]]
}
const HEADER: [u8; 16] = id(0x75B22630_668E_11CF_A6D9_00AA0062CE6C);
const FILE: [u8; 16] = id(0x8CABDCA1_A947_11CF_8EE4_00C00C205365);
const STREAM: [u8; 16] = id(0xB7DC0791_A9B7_11CF_8EE6_00C00C205365);
const SOUND: [u8; 16] = id(0xF8699E40_5B4D_11CF_A8FD_00805F5C442B);
const ABOUT: [u8; 16] = id(0x75B22633_668E_11CF_A6D9_00AA0062CE6C);
const MORE: [u8; 16] = id(0xD2D0A440_E307_11D2_97F0_00A0C95EA850);
const EXTENSION: [u8; 16] = id(0x5FBF03B5_A92E_11CF_8EE3_00C00C205365);
const META: [u8; 16] = id(0xC5F8CBEA_5BAF_4877_8467_AA8C44FA4CCA);
const META_LIBRARY: [u8; 16] = id(0x44231C94_9498_49D1_A141_1D134E457054);

/// Bytes taken from the front, with None instead of a crash when a damaged file runs out of them.
struct Bytes<'a>(&'a [u8]);
impl<'a> Bytes<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> { let (a, b) = self.0.split_at_checked(n)?; self.0 = b; Some(a) }
    fn num(&mut self, n: usize) -> Option<u64> { self.take(n).map(|b| b.iter().rev().fold(0, |v, &x| v << 8 | x as u64)) }
    fn len16(&mut self) -> Option<usize> { self.num(2).map(|n| n as usize) }
    /// Text that ends in a nought.
    fn words(&mut self) -> Option<String> { let n = self.0.chunks_exact(2).position(|c| c == [0, 0])?; let t = text(self.take(n * 2)?); self.take(2)?; Some(t) }
}
fn text(b: &[u8]) -> String { String::from_utf16_lossy(&b.as_chunks::<2>().0.iter().map(|&c| u16::from_le_bytes(c)).collect::<Vec<_>>()).trim_end_matches('\0').to_string() }

#[derive(Default)]
struct Facts { seconds: f64, rate: Option<u32>, bits: Option<u8>, ch: Option<u8>, kbps: Option<u32>, words: Vec<(ItemKey, String)>, pics: Vec<Picture> }

impl Facts {
    fn objects(&mut self, b: &[u8]) {
        let mut b = Bytes(b);
        while let Some((name, size)) = b.take(16).zip(b.num(8)) {
            let Some(body) = (size as usize).checked_sub(24).and_then(|n| b.take(n)) else { break };
            // One broken object shouldn't cost the others.
            let _ = self.object(name, body);
        }
    }

    fn object(&mut self, name: &[u8], body: &[u8]) -> Option<()> {
        let mut b = Bytes(body);
        if name == FILE {
            b.take(40)?;
            let (play, _send, lead) = (b.num(8)?, b.num(8)?, b.num(8)?);
            self.seconds = (play as f64 / 1e7 - lead as f64 / 1e3).max(0.0);
        } else if name == STREAM && self.rate.is_none() && b.take(16)? == SOUND {
            b.take(38)?;
            let kind = b.num(2)?;
            (self.ch, self.rate) = (Some(b.num(2)? as u8), Some(b.num(4)? as u32));
            self.kbps = Some((b.num(4)? * 8 / 1000) as u32);
            b.take(2)?;
            // Only lossless WMA has a real number of bits.
            self.bits = (kind == 0x163).then_some(b.num(2)? as u8);
        } else if name == ABOUT {
            let size = [b.len16()?, b.len16()?, b.len16()?, b.len16()?, b.len16()?];
            for (n, k) in size.into_iter().zip([Some(ItemKey::TrackTitle), Some(ItemKey::TrackArtist)].into_iter().chain([None, Some(ItemKey::Comment), None])) { let t = text(b.take(n)?); if let Some(k) = k { self.word(k, t) } }
        } else if name == MORE {
            for _ in 0..b.num(2)? {
                let n = b.len16()?;
                let key = text(b.take(n)?);
                let (kind, n) = (b.num(2)?, b.len16()?);
                self.entry(&key, kind, b.take(n)?);
            }
        } else if name == META || name == META_LIBRARY {
            for _ in 0..b.num(2)? {
                b.take(4)?;
                let (n, kind, size) = (b.len16()?, b.num(2)?, b.num(4)? as usize);
                let key = text(b.take(n)?);
                self.entry(&key, kind, b.take(size)?);
            }
        } else if name == EXTENSION {
            b.take(22)?;
            self.objects(b.0);
        }
        Some(())
    }

    fn entry(&mut self, key: &str, kind: u64, v: &[u8]) {
        let t = match kind { 0 => text(v), 1 => String::new(), _ => Bytes(v).num(v.len().min(8)).unwrap_or(0).to_string() };
        let key = key.to_lowercase();
        let k = match key.as_str() {
            "title" => ItemKey::TrackTitle,
            "author" => ItemKey::TrackArtist,
            "wm/albumtitle" => ItemKey::AlbumTitle,
            "wm/albumartist" => ItemKey::AlbumArtist,
            "wm/genre" => ItemKey::Genre,
            "wm/year" => ItemKey::RecordingDate,
            "wm/tracknumber" => ItemKey::TrackNumber,
            // The old way, which counts from nought.
            "wm/track" => { if let Ok(n) = t.parse::<u32>() && !self.has(ItemKey::TrackNumber) { self.word(ItemKey::TrackNumber, (n + 1).to_string()) } return }
            "wm/partofset" => ItemKey::DiscNumber,
            "wm/beatsperminute" => ItemKey::IntegerBpm,
            "wm/lyrics" => ItemKey::Lyrics,
            "wm/composer" => ItemKey::Composer,
            "tracktotal" => ItemKey::TrackTotal,
            "replaygain_track_gain" => ItemKey::ReplayGainTrackGain,
            "replaygain_track_peak" => ItemKey::ReplayGainTrackPeak,
            "replaygain_album_gain" => ItemKey::ReplayGainAlbumGain,
            "replaygain_album_peak" => ItemKey::ReplayGainAlbumPeak,
            "wm/picture" => { self.pics.extend(picture(v)); return }
            _ => return,
        };
        // "3/12" is the third of twelve.
        if let Some((_, of)) = t.split_once('/') { match k { ItemKey::TrackNumber => self.word(ItemKey::TrackTotal, of.trim().into()), ItemKey::DiscNumber => self.word(ItemKey::DiscTotal, of.trim().into()), _ => {} } }
        let t = if matches!(k, ItemKey::TrackNumber | ItemKey::DiscNumber) { t.split('/').next().unwrap_or("").trim().to_string() } else { t };
        if k == ItemKey::TrackNumber { self.words.retain(|w| w.0 != k) }
        self.word(k, t);
    }
    fn has(&self, k: ItemKey) -> bool { self.words.iter().any(|w| w.0 == k) }
    fn word(&mut self, k: ItemKey, t: String) { if !t.trim().is_empty() && !self.has(k) { self.words.push((k, t)) } }
}

fn picture(v: &[u8]) -> Option<Picture> {
    let mut b = Bytes(v);
    let (kind, n) = (b.num(1)? as u8, b.num(4)? as usize);
    let (mime, _) = (b.words()?, b.words()?);
    Some(Picture::unchecked(b.take(n)?.to_vec()).pic_type(PictureType::from_u8(kind)).mime_type(MimeType::from_str(&mime)).build())
}

pub fn read(path: &Path) -> Option<TaggedFile> {
    let mut f = File::open(path).ok()?;
    let size = f.metadata().ok()?.len();
    let mut top = [0; 30];
    f.read_exact(&mut top).ok()?;
    let mut b = Bytes(&top);
    if b.take(16)? != HEADER { return None }
    let mut head = top.to_vec();
    f.take(b.num(8)?.saturating_sub(30).min(size)).read_to_end(&mut head).ok()?;
    parse(&head, size)
}
/// The same from a file that's already in memory, or just its header. `size` is how big the whole file is.
pub fn parse(b: &[u8], size: u64) -> Option<TaggedFile> {
    let mut h = Bytes(b);
    if h.take(16)? != HEADER { return None }
    let end = (h.num(8)? as usize).min(b.len());
    let mut q = Facts::default();
    q.objects(b.get(30..end)?);
    let whole = (q.seconds > 0.0).then(|| (size as f64 * 8.0 / 1000.0 / q.seconds) as u32);
    let mut t = Tag::new(TagType::Ape);
    for (k, w) in q.words { t.insert_unchecked(TagItem::new(k, ItemValue::Text(w))) }
    for p in q.pics { t.push_picture(p) }
    // The library has no name for this kind of file. An APE file's tag is the closest fit. Writing is `rewrite`'s job.
    Some(TaggedFile::new(FileType::Ape, FileProperties::new(Duration::from_secs_f64(q.seconds), whole, q.kbps, q.rate, q.bits, q.ch, None), vec![t]))
}

// ---- writing
fn wide(s: &str) -> Vec<u8> { s.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect() }
fn object(name: &[u8], body: &[u8]) -> Vec<u8> { let mut o = name.to_vec(); o.extend((body.len() as u64 + 24).to_le_bytes()); o.extend(body); o }
/// The objects in a stretch of bytes, or None if they don't fit it exactly. A header that isn't understood is left alone.
fn split(b: &[u8]) -> Option<Vec<([u8; 16], Vec<u8>)>> {
    let (mut b, mut out) = (Bytes(b), vec![]);
    while !b.0.is_empty() { let (name, size) = (b.take(16)?.try_into().ok()?, b.num(8)? as usize); out.push((name, b.take(size.checked_sub(24)?)?.to_vec())) }
    Some(out)
}
/// The entries of either kind of list: the name, and all of its bytes as they are.
fn entries(b: &[u8], library: bool) -> Option<Vec<(String, Vec<u8>)>> {
    let (mut b, mut out) = (Bytes(b), vec![]);
    for _ in 0..b.num(2)? {
        let from = b.0;
        let name = if library { b.take(4)?; let (n, _, size) = (b.len16()?, b.num(2)?, b.num(4)? as usize); let t = text(b.take(n)?); b.take(size)?; t } else { let n = b.len16()?; let t = text(b.take(n)?); b.take(2)?; let n = b.len16()?; b.take(n)?; t };
        out.push((name.to_lowercase(), from[..from.len() - b.0.len()].to_vec()));
    }
    Some(out)
}
fn list(l: &[(String, Vec<u8>)]) -> Vec<u8> { let mut o = (l.len() as u16).to_le_bytes().to_vec(); for (_, b) in l { o.extend(b) } o }

/// The whole file again, with other words in its header. Everything after the header is copied as it is.
pub fn rewrite(old: &[u8], set: &std::collections::BTreeMap<String, String>, art: Option<&[u8]>) -> Result<Vec<u8>, String> {
    rewritten(old, set, art).ok_or_else(|| "its tags are damaged".into())
}
fn rewritten(old: &[u8], set: &std::collections::BTreeMap<String, String>, art: Option<&[u8]>) -> Option<Vec<u8>> {
    let mut h = Bytes(old);
    if h.take(16)? != HEADER { return None }
    let end = h.num(8)? as usize;
    let mut l = split(old.get(30..end)?)?;
    if !l.iter().any(|o| o.0 == ABOUT) { l.push((ABOUT, vec![0; 10])) }
    if !l.iter().any(|o| o.0 == MORE) { l.push((MORE, vec![0; 2])) }
    // What goes, and what comes in its place.
    let (mut out, mut add): (Vec<&str>, Vec<(&str, String)>) = (vec![], vec![]);
    let now = parse(old, old.len() as u64)?;
    let was = |k: ItemKey| now.tags()[0].get_string(k).unwrap_or("").to_string();
    for (k, v) in set {
        let names: &[&str] = match k.as_str() { "title" => &["title"], "artist" => &["author"], "album" => &["wm/albumtitle"], "albumArtist" => &["wm/albumartist"], "genre" => &["wm/genre", "wm/genreid"], "year" => &["wm/year"], "no" => &["wm/tracknumber", "wm/track"], "of" => &["tracktotal"], "bpm" => &["wm/beatsperminute"], "composer" => &["wm/composer"], _ => &[] };
        out.extend(names);
        let name = match k.as_str() { "album" => "WM/AlbumTitle", "albumArtist" => "WM/AlbumArtist", "genre" => "WM/Genre", "year" => "WM/Year", "no" => "WM/TrackNumber", "of" => "TrackTotal", "bpm" => "WM/BeatsPerMinute", "composer" => "WM/Composer", _ => continue };
        if !v.is_empty() { add.push((name, v.clone())) }
        // "3/12" in one entry: whichever half isn't being changed has to be written down on its own.
        if k == "no" && !set.contains_key("of") && !was(ItemKey::TrackTotal).is_empty() { out.push("tracktotal"); add.push(("TrackTotal", was(ItemKey::TrackTotal))) }
        if k == "of" && !set.contains_key("no") && !was(ItemKey::TrackNumber).is_empty() { out.extend(["wm/tracknumber", "wm/track"]); add.push(("WM/TrackNumber", was(ItemKey::TrackNumber))) }
    }
    if set.contains_key("disc") || set.contains_key("discs") {
        out.push("wm/partofset");
        let of = |k: &str, i| set.get(k).cloned().unwrap_or_else(|| was(i));
        let (a, b) = (of("disc", ItemKey::DiscNumber), of("discs", ItemKey::DiscTotal));
        if !b.is_empty() { add.push(("WM/PartOfSet", format!("{a}/{b}"))) } else if !a.is_empty() { add.push(("WM/PartOfSet", a)) }
    }
    if art.is_some() { out.push("wm/picture") }
    let pic = art.filter(|a| !a.is_empty()).map(|a| { let mut b = vec![3]; b.extend((a.len() as u32).to_le_bytes()); b.extend(wide(if a.starts_with(b"\x89PNG") { "image/png" } else { "image/jpeg" })); b.extend(wide("")); b.extend(a); b });
    // The simple list can't hold anything over 64 KB, so a cover goes in the other one.
    if pic.is_some() && !l.iter().any(|o| o.0 == EXTENSION) { let mut b = id(0xABD3D211_A9BA_11CF_8EE6_00C00C205365).to_vec(); b.extend([6, 0, 0, 0, 0, 0]); l.push((EXTENSION, b)) }
    for (name, body) in &mut l {
        if *name == FILE { body.get(16..24)?; }
        else if *name == ABOUT {
            let mut b = Bytes(body);
            let size = [b.len16()?, b.len16()?, b.len16()?, b.len16()?, b.len16()?];
            let mut parts = vec![];
            for n in size { parts.push(b.take(n)?.to_vec()) }
            for (i, k) in [(0, "title"), (1, "artist"), (3, "comment")] { if let Some(v) = set.get(k) { parts[i] = if v.is_empty() { vec![] } else { wide(v) }; if parts[i].len() > 65535 { return None } } }
            *body = parts.iter().flat_map(|p| (p.len() as u16).to_le_bytes()).chain(parts.iter().flatten().copied()).collect();
        } else if *name == MORE {
            let mut e = entries(body, false)?;
            e.retain(|e| !out.contains(&e.0.as_str()));
            for (k, v) in &add { let (k, v) = (wide(k), wide(v)); let mut b = (k.len() as u16).to_le_bytes().to_vec(); b.extend(&k); b.extend([0, 0]); b.extend(u16::try_from(v.len()).ok()?.to_le_bytes()); b.extend(&v); e.push((String::new(), b)) }
            *body = list(&e);
        } else if *name == EXTENSION {
            let mut inner = split(body.get(22..)?)?;
            if pic.is_some() && !inner.iter().any(|o| o.0 == META_LIBRARY) { inner.push((META_LIBRARY, vec![0; 2])) }
            for (name, body) in &mut inner {
                if *name != META && *name != META_LIBRARY { continue }
                let mut e = entries(body, true)?;
                e.retain(|e| !out.contains(&e.0.as_str()));
                if *name == META_LIBRARY && let Some(p) = &pic { let k = wide("WM/Picture"); let mut b = vec![0; 4]; b.extend((k.len() as u16).to_le_bytes()); b.extend([1, 0]); b.extend((p.len() as u32).to_le_bytes()); b.extend(&k); b.extend(p); e.push((String::new(), b)) }
                *body = list(&e);
            }
            let all: Vec<u8> = inner.iter().flat_map(|(n, b)| object(n, b)).collect();
            body.truncate(18);
            body.extend((all.len() as u32).to_le_bytes());
            body.extend(all);
        }
    }
    let size = 30 + l.iter().map(|o| o.1.len() + 24).sum::<usize>();
    let whole = (size + old.len() - end) as u64;
    for o in &mut l { if o.0 == FILE { o.1[16..24].copy_from_slice(&whole.to_le_bytes()) } }
    let mut new = HEADER.to_vec();
    new.extend((size as u64).to_le_bytes());
    new.extend((l.len() as u32).to_le_bytes());
    new.extend(&old[28..30]);
    for (n, b) in &l { new.extend(object(n, b)) }
    new.extend(&old[end..]);
    Some(new)
}
