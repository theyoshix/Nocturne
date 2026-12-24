//! Finding where each little piece of MP3 or AAC begins. You always join a station in the middle of something, so it looks for a run of
//! pieces that follow on from each other, and does the same again after anything's gone missing.

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind { Mp1, Mp2, Mp3, Aac }
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Head { pub kind: Kind, pub rate: u32, pub ch: usize, pub len: usize, pub samples: usize }

pub fn aac(h: &[u8]) -> Option<Head> {
    if h.len() < 7 || h[0] != 0xff || h[1] & 0xf6 != 0xf0 { return None }
    const RATES: [u32; 13] = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    let rate = *RATES.get((h[2] >> 2 & 15) as usize)?;
    let ch = ((h[2] & 1) << 2 | h[3] >> 6) as usize;
    let len = (h[3] as usize & 3) << 11 | (h[4] as usize) << 3 | h[5] as usize >> 5;
    (len > 7).then_some(Head { kind: Kind::Aac, rate, ch: if ch == 7 { 8 } else { ch }, len, samples: 1024 * (h[6] as usize & 3) + 1024 })
}

pub fn mpeg(h: &[u8]) -> Option<Head> {
    if h.len() < 4 || h[0] != 0xff || h[1] & 0xe0 != 0xe0 { return None }
    let (ver, layer, rate, pad) = (h[1] >> 3 & 3, h[1] >> 1 & 3, h[2] >> 2 & 3, (h[2] >> 1 & 1) as usize);
    if ver == 1 || layer == 0 || rate == 3 { return None }
    let old = ver == 3;
    let kbps = match (old, layer) {
        (true, 3) => [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0],
        (true, 2) => [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0],
        (true, _) => [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
        (false, 3) => [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0],
        (false, _) => [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
    }[(h[2] >> 4) as usize] * 1000usize;
    if kbps == 0 { return None }
    let hz = [44100, 48000, 32000][rate as usize] >> match ver { 3 => 0, 2 => 1, _ => 2 };
    let (kind, samples, len) = match layer {
        3 => (Kind::Mp1, 384, (12 * kbps / hz + pad) * 4),
        2 => (Kind::Mp2, 1152, 144 * kbps / hz + pad),
        _ if old => (Kind::Mp3, 1152, 144 * kbps / hz + pad),
        _ => (Kind::Mp3, 576, 72 * kbps / hz + pad),
    };
    Some(Head { kind, rate: hz as u32, ch: if h[3] >> 6 == 3 { 1 } else { 2 }, len, samples })
}
fn head(b: &[u8]) -> Option<Head> { aac(b).or_else(|| mpeg(b)) }

pub enum Found { Frame(Head, Vec<u8>), /** A tag between frames, which is how some stations send the song's name. */ Tag(Vec<u8>) }

/// Bytes go in, whole frames come out.
#[derive(Default)]
pub struct Frames { b: Vec<u8>, at: usize, on: Option<(Kind, u32)>, /** Bytes thrown away since the last good frame. */ pub lost: usize }
impl Frames {
    pub fn push(&mut self, more: &[u8]) { self.b.drain(..self.at); self.at = 0; self.b.extend_from_slice(more) }
    /// None when it needs more to go on.
    pub fn next(&mut self) -> Option<Found> {
        loop {
            let b = &self.b[self.at..];
            if b.len() < 10 { return None }
            if b.starts_with(b"ID3") && b[6..10].iter().all(|v| v & 0x80 == 0) {
                let n = 10 + b[6..10].iter().fold(0, |n, &v| n << 7 | v as usize);
                if b.len() < n && n < 1 << 20 { return None }
                if n <= b.len() { let t = b[..n].to_vec(); self.at += n; return Some(Found::Tag(t)) }
            }
            if let Some(h) = head(b) && self.on == Some((h.kind, h.rate)) {
                if b.len() < h.len { return None }
                let f = b[..h.len].to_vec();
                self.at += h.len; self.lost = 0;
                return Some(Found::Frame(h, f));
            }
            // Not where it should be. Look for three in a row that agree with each other.
            let mut found = None;
            for i in 0..b.len() {
                if b[i] != 0xff { continue }
                match run(&b[i..]) { Run::Yes(h) => { found = Some((i, h)); break } Run::More => { found = Some((i, None)); break } Run::No => {} }
            }
            let (skip, h) = found.map_or((b.len(), None), |(i, h)| (i, h));
            self.at += skip; self.lost += skip;
            match h { Some(h) => self.on = Some((h.kind, h.rate)), None => return None }
        }
    }
}
enum Run { Yes(Option<Head>), No, More }
fn run(b: &[u8]) -> Run {
    let Some(first) = head(b) else { return if b.len() < 7 { Run::More } else { Run::No } };
    let mut at = first.len;
    for _ in 0..2 {
        if b.len() < at + 7 { return Run::More }
        match head(&b[at..]) { Some(h) if (h.kind, h.rate) == (first.kind, first.rate) => at += h.len, _ if b[at..].starts_with(b"ID3") => break, _ => return Run::No }
    }
    Run::Yes(Some(first))
}

/// The song's name out of an ID3 tag, if there's one in it.
pub fn tag(t: &[u8]) -> Option<String> {
    let new = *t.get(3)? == 4;
    let (mut at, mut title, mut who) = (10, None, None);
    while let Some(h) = t.get(at..at + 10) {
        let long = |b: &[u8], by: u32| b.iter().fold(0usize, |n, &v| n << by | v as usize);
        let n = long(&h[4..8], if new { 7 } else { 8 });
        let Some(v) = t.get(at + 10..at + 10 + n) else { break };
        if n == 0 { break }
        let text = || {
            let wide = |b: &[u8], big: bool| String::from_utf16_lossy(&b.as_chunks::<2>().0.iter().map(|&c| if big { u16::from_be_bytes(c) } else { u16::from_le_bytes(c) }).collect::<Vec<_>>());
            let s = match (v[0], &v[1..]) { (1, [0xff, 0xfe, r @ ..]) => wide(r, false), (1, [0xfe, 0xff, r @ ..]) | (2, r) => wide(r, true), (_, r) => super::net::letters(r) };
            super::net::tidy(s.trim_matches('\0'))
        };
        match &h[..4] { b"TIT2" => title = Some(text()), b"TPE1" => who = Some(text()), _ => {} }
        at += 10 + n;
    }
    let title = title?;
    Some(match who { Some(w) if !w.is_empty() && !title.is_empty() => format!("{w} - {title}"), _ => title })
}
