//! CUE sheets, which say where each song starts in a file that holds a whole album. Each of those songs is a song of its own in the library.
//! It's written down there as `album.flac|3`, since no file in Windows can have a `|` in its name, and it's opened as `album.flac|300-9000`:
//! from one moment to another, in the 75ths of a second that CDs count in. With a nought at the end, it goes on to the end of the file.
use crate::{audio::decode::EXTENSIONS, library::{Found, number}};
use std::{collections::HashMap, path::{Path, PathBuf}, time::UNIX_EPOCH};
use windows::Win32::Globalization::{MB_ERR_INVALID_CHARS, MULTI_BYTE_TO_WIDE_CHAR_FLAGS, MultiByteToWideChar};

#[derive(Default, Debug, Clone, PartialEq)]
pub struct Song { no: u32, title: String, artist: String, from: u64, to: u64, gain: Option<f32>, peak: Option<f32> }
#[derive(Default, Debug, Clone)]
pub struct Sheet { title: String, artist: String, genre: String, year: u32, disc: u32, gain: Option<f32>, peak: Option<f32>, /** Each file it speaks of, and the songs in it. */ files: Vec<(String, Vec<Song>)> }

/// The file itself, and which part of it is meant.
pub fn split(p: &Path) -> (PathBuf, Option<(u64, u64)>) {
    let Some((file, part)) = p.to_str().and_then(|s| s.rsplit_once('|')) else { return (p.into(), None) };
    (file.into(), part.split_once('-').and_then(|(a, b)| Some((a.parse().ok()?, b.parse().ok()?))))
}
pub fn file(p: &Path) -> PathBuf { split(p).0 }
/// How the library's path for a song is opened.
pub fn place(path: String, from: i64, to: i64) -> PathBuf { match path.rsplit_once('|') { Some((f, _)) => format!("{f}|{from}-{to}").into(), None => path.into() } }

/// Old sheets don't say how their letters are written. Japanese ones are nearly always Shift JIS, and the rest what Windows used in the West.
fn words(b: &[u8]) -> String {
    if let Some(b) = b.strip_prefix(&[0xff, 0xfe]) { return String::from_utf16_lossy(&b.as_chunks::<2>().0.iter().map(|&c| u16::from_le_bytes(c)).collect::<Vec<_>>()) }
    if let Some(b) = b.strip_prefix(&[0xfe, 0xff]) { return String::from_utf16_lossy(&b.as_chunks::<2>().0.iter().map(|&c| u16::from_be_bytes(c)).collect::<Vec<_>>()) }
    if let Ok(s) = std::str::from_utf8(b) { return s.into() }
    let from = |page, strict| {
        let mut out = vec![0u16; b.len()];
        let n = unsafe { MultiByteToWideChar(page, if strict { MB_ERR_INVALID_CHARS } else { MULTI_BYTE_TO_WIDE_CHAR_FLAGS(0) }, b, Some(&mut out)) };
        (n > 0).then(|| String::from_utf16_lossy(&out[..n as usize]))
    };
    // An accent and the letter after it can look like one Japanese letter, but hardly like two in a row, or like kana.
    let kana = |c: char| ('\u{3041}'..='\u{30ff}').contains(&c);
    let wide = |c: char| kana(c) || ('\u{4e00}'..='\u{9fff}').contains(&c);
    from(932, true).filter(|s| s.contains(kana) || s.chars().zip(s.chars().skip(1)).any(|(a, b)| wide(a) && wide(b))).or_else(|| from(1252, false)).unwrap_or_default()
}

impl Sheet {
    pub fn open(p: &Path) -> Option<Sheet> { (p.metadata().ok()?.len() < 1 << 20).then(|| std::fs::read(p).ok()).flatten().map(|b| Sheet::read(&words(&b))) }
    pub fn read(text: &str) -> Sheet {
        let mut s = Sheet { disc: 0, ..Default::default() };
        // Which file each song starts in, and whether it's music at all: some CDs have a part for computers.
        let (mut all, mut file): (Vec<(Song, Option<usize>, bool)>, usize) = (vec![], 0);
        let bare = |v: &str| { let v = v.trim(); v.strip_prefix('"').map_or(v, |v| v.strip_suffix('"').unwrap_or(v)).trim().to_string() };
        for l in text.trim_start_matches('\u{feff}').lines() {
            let (word, rest) = l.trim().split_once(char::is_whitespace).unwrap_or((l.trim(), ""));
            let rest = rest.trim();
            let song = all.last_mut().map(|a| &mut a.0);
            match word.to_ascii_uppercase().as_str() {
                "FILE" => {
                    let name = if let Some(r) = rest.strip_prefix('"') { r.rsplit_once('"').map_or(r, |x| x.0) } else { rest.rsplit_once(char::is_whitespace).map_or(rest, |x| x.0) };
                    s.files.push((name.trim().into(), vec![]));
                    file = s.files.len() - 1;
                }
                "TRACK" => { let mut w = rest.split_whitespace(); all.push((Song { no: w.next().and_then(|n| n.parse().ok()).unwrap_or(all.len() as u32 + 1), ..Default::default() }, None, w.next().is_none_or(|k| k.eq_ignore_ascii_case("AUDIO")))) }
                "TITLE" => if let Some(t) = song { t.title = bare(rest) } else { s.title = bare(rest) },
                "PERFORMER" => if let Some(t) = song { t.artist = bare(rest) } else { s.artist = bare(rest) },
                "INDEX" => if let (Some(a), Some(("01" | "1", at)), false) = (all.last_mut(), rest.split_once(char::is_whitespace), s.files.is_empty()) {
                    let l: Vec<u64> = at.trim().split(':').map_while(|n| n.parse().ok()).collect();
                    if let [m, s, f] = l[..] && m < 100_000 && s < 60 && f < 75 { (a.0.from, a.1) = ((m * 60 + s) * 75 + f, Some(file)) }
                },
                "REM" => {
                    let (k, v) = rest.split_once(char::is_whitespace).unwrap_or((rest, ""));
                    let v = bare(v);
                    match (k.to_ascii_uppercase().as_str(), song) {
                        ("DATE", None) => s.year = v.split(|c: char| !c.is_ascii_digit()).find(|w| w.len() == 4).and_then(|y| y.parse().ok()).unwrap_or(0),
                        ("GENRE", None) => s.genre = v,
                        ("DISCNUMBER", None) => s.disc = v.split('/').next().and_then(|n| n.trim().parse().ok()).unwrap_or(0),
                        ("REPLAYGAIN_ALBUM_GAIN", _) => s.gain = number(&v),
                        ("REPLAYGAIN_ALBUM_PEAK", _) => s.peak = number(&v),
                        ("REPLAYGAIN_TRACK_GAIN", Some(t)) => t.gain = number(&v),
                        ("REPLAYGAIN_TRACK_PEAK", Some(t)) => t.peak = number(&v),
                        _ => {}
                    }
                }
                _ => {}
            }
        }
        all.retain(|a| a.1.is_some());
        // Each goes on until the next one in the same file. What's before that, if anything, is the quiet between them.
        for i in 0..all.len() { if let Some(n) = all.get(i + 1) && n.1 == all[i].1 { all[i].0.to = n.0.from } }
        for (t, f, music) in all { if let Some(f) = f && music && (t.to == 0 || t.to > t.from) { s.files[f].1.push(t) } }
        s
    }
    /// The songs in this file, if there's more than one.
    fn of(&self, file: usize) -> Option<&[Song]> { self.files.get(file).map(|f| &f.1[..]).filter(|l| l.len() > 1) }

    /// Makes songs out of a file. If they don't fit in it, it isn't the file that was meant, and it stays whole.
    pub fn cut(&self, file: usize, f: Found, key: impl Fn(&mut Found)) -> Vec<Found> {
        let secs = |n: u64| n as f64 / 75.0;
        let Some(l) = self.of(file).filter(|l| f.duration <= 0.0 || l.iter().all(|s| secs(s.from) < f.duration)) else { return vec![f] };
        let or = |a: &str, b: &str| if a.is_empty() { b.to_string() } else { a.to_string() };
        let loose = f.key.starts_with("l|");
        let nobody = |s: &str| if s == "Unknown artist" { String::new() } else { s.to_string() };
        l.iter().map(|s| {
            let to = if f.duration > 0.0 && secs(s.to) >= f.duration { 0 } else { s.to };
            let mut t = f.clone();
            t.path = format!("{}|{}", f.path, s.no);
            (t.start, t.stop) = (s.from as i64, to as i64);
            t.duration = if to > 0 { secs(to - s.from) } else { (f.duration - secs(s.from)).max(0.0) };
            t.title = or(&s.title, &format!("Track {}", s.no));
            t.album = or(&self.title, if loose { Path::new(&f.path).file_stem().and_then(|s| s.to_str()).unwrap_or("Untitled") } else { &f.album });
            t.album_artist = or(&self.artist, if loose { "" } else { &f.album_artist });
            t.artist = or(&or(&s.artist, &self.artist), &or(&nobody(&f.artist), "Unknown artist"));
            t.genre = or(&self.genre, &f.genre);
            if self.year > 0 { t.year = self.year }
            if self.disc > 0 { t.disc = self.disc }
            (t.no, t.bpm, t.rating) = (s.no, 0, 0);
            // What a whole album's file says about itself goes for the album.
            t.gain = [s.gain, s.peak, self.gain.or(f.gain[2]).or(f.gain[0]), self.peak.or(f.gain[3]).or(f.gain[1])];
            key(&mut t);
            t
        }).collect()
    }
}

/// A sheet beside a file: which of the files in it that is, and when the sheet last changed and how big it is.
pub struct Beside { pub from: PathBuf, pub sheet: std::sync::Arc<Sheet>, pub file: usize, pub mtime: i64, pub size: i64 }
fn low(p: &Path) -> String { p.to_string_lossy().replace('/', "\\").to_lowercase() }
/// Finds the files that these sheets are about. Sheets often still have the name of what the music was before it was packed, so if that isn't
/// there, one that only differs in its ending will do, then one that's called what the sheet is, then the only one there is.
pub fn pair(sheets: &[PathBuf], songs: &[String]) -> HashMap<String, Beside> {
    if sheets.is_empty() { return HashMap::new() }
    let by: HashMap<String, &String> = songs.iter().map(|s| (low(Path::new(s)), s)).collect();
    let mut dirs: HashMap<String, Vec<&String>> = HashMap::new();
    for s in songs { dirs.entry(Path::new(s).parent().map(low).unwrap_or_default()).or_default().push(s) }
    let mut l = vec![];
    for p in sheets {
        let (Some(sheet), Ok(m), Some(dir)) = (Sheet::open(p), p.metadata(), p.parent()) else { continue };
        let sheet = std::sync::Arc::new(sheet);
        let near = dirs.get(&low(dir)).map_or(&[][..], |d| d);
        let named = |n: &Path| { let s = n.file_stem().map(|s| s.to_string_lossy().to_lowercase())?; near.iter().find(|p| Path::new(p).file_stem().is_some_and(|x| x.to_string_lossy().to_lowercase() == s)).copied() };
        for i in 0..sheet.files.len() {
            if sheet.of(i).is_none() { continue }
            let name = Path::new(&sheet.files[i].0);
            // Its name may be a whole path on somebody else's computer.
            let here = name.file_name().map(|n| dir.join(n)).unwrap_or_default();
            let one = sheet.files.len() == 1;
            // `album.flac.cue` goes with `album.flac`.
            let own = p.file_stem().map(PathBuf::from).unwrap_or_default();
            let found = [&dir.join(name), &here].iter().find_map(|p| by.get(&low(p)).copied()).map(|s| (0, s))
                .or_else(|| named(name).map(|s| (1, s)))
                .or_else(|| one.then(|| by.get(&low(&dir.join(&own))).copied().or_else(|| named(p))).flatten().map(|s| (2, s)))
                .or_else(|| (one && near.len() == 1).then(|| (3, near[0])));
            let t = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs() as i64);
            if let Some((rank, s)) = found { l.push((rank, p, s, Beside { from: p.clone(), sheet: sheet.clone(), file: i, mtime: t, size: m.len() as i64 })) }
        }
    }
    l.sort_by(|a, b| (a.0, a.1).cmp(&(b.0, b.1)));
    let mut out = HashMap::new();
    for (_, _, s, b) in l { out.entry(s.clone()).or_insert(b); }
    out
}
/// The same for one folder, going by what's in it now.
pub fn around(dir: &Path) -> HashMap<String, Beside> {
    let (mut sheets, mut songs) = (vec![], vec![]);
    for p in std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()) {
        let x = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        if x == "cue" { sheets.push(p) } else if EXTENSIONS.contains(&x.as_str()) && let Some(p) = p.to_str() { songs.push(p.to_string()) }
    }
    sheets.sort();
    songs.sort();
    pair(&sheets, &songs)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_sheets() {
        let s = Sheet::read("\u{feff}REM GENRE \"Trip Hop\"\r\nREM DATE 1998\r\nREM DISCNUMBER 2\r\nPERFORMER \"The \"Quiet\" Ones\"\r\nTITLE \"Night Bus\"\r\nREM REPLAYGAIN_ALBUM_GAIN -7.10 dB\r\nFILE \"Night \"Bus\".wav\" WAVE\r\n  TRACK 01 AUDIO\r\n    TITLE \"Doors\"\r\n    INDEX 01 00:00:00\r\n  TRACK 02 AUDIO\r\n    TITLE Rain\r\n    PERFORMER \"Guest\"\r\n    REM REPLAYGAIN_TRACK_GAIN +1.5 dB\r\n    INDEX 00 00:59:00\r\n    INDEX 01 01:00:10\r\n  TRACK 03 MODE1/2352\r\n    INDEX 01 100:00:00\r\n");
        assert_eq!((s.title.as_str(), s.artist.as_str(), s.genre.as_str(), s.year, s.disc, s.gain), ("Night Bus", "The \"Quiet\" Ones", "Trip Hop", 1998, 2, Some(-7.1)));
        assert_eq!((s.files.len(), s.files[0].0.as_str(), s.files[0].1.len()), (1, "Night \"Bus\".wav", 2));
        let l = &s.files[0].1;
        assert_eq!((l[0].from, l[0].to, l[1].from, l[1].to), (0, 4510, 4510, 450_000));
        assert_eq!((l[1].title.as_str(), l[1].artist.as_str(), l[1].gain), ("Rain", "Guest", Some(1.5)));
        // One file to a song, with the quiet before each at the end of the last file: nothing to split.
        let s = Sheet::read("FILE a.wav WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nINDEX 00 03:00:00\nFILE b.wav WAVE\nINDEX 01 00:00:00\n");
        assert!((0..2).all(|i| s.files[i].1.len() == 1 && s.of(i).is_none()));
        // Nonsense isn't anything.
        for t in ["", "INDEX 01 00:00:00", "TRACK\nFILE\nINDEX 01\nINDEX 01 a:b:c", "FILE \"", "FILE x WAVE\nTRACK 01 AUDIO\nINDEX 01 5:00:00\nTRACK 02 AUDIO\nINDEX 01 1:00:00"] { assert!(Sheet::read(t).of(0).is_none(), "{t}") }
    }
    #[test]
    fn reads_old_letters() {
        assert_eq!(words(b"TITLE \"\x89\x4a\x82\xcc\x96\xe9\""), "TITLE \"雨の夜\"");
        assert_eq!(words(b"PERFORMER \"\x93\xc7\x8b\x43\""), "PERFORMER \"読気\"");
        assert_eq!(words(b"TITLE \"D\xe9j\xe0 vu, na\xefve caf\xe9\""), "TITLE \"Déjà vu, naïve café\"");
        assert_eq!((words("雨".as_bytes()).as_str(), words(&[0xff, 0xfe, b'a', 0]).as_str()), ("雨", "a"));
    }
    #[test]
    fn parts_of_paths() {
        assert_eq!(split(Path::new(r"C:\a.flac|300-0")), (r"C:\a.flac".into(), Some((300, 0))));
        assert_eq!(split(Path::new(r"C:\a.flac|3")), (r"C:\a.flac".into(), None));
        assert_eq!((split(Path::new(r"C:\a.flac")).0, place(r"C:\a.flac|3".into(), 5, 9), place(r"C:\a.flac".into(), 0, 0)), (r"C:\a.flac".into(), r"C:\a.flac|5-9".into(), r"C:\a.flac".into()));
    }
}
