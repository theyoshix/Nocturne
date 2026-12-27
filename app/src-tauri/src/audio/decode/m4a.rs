//! Where the music really starts and ends in an .m4a. AAC comes in blocks, with a run-up before the first sound and some padding after the
//! last, and it's up to the player to leave those out. iTunes writes down how long they are in a tag, and everyone else in an edit list.
use std::{fs::File, io::{Read, Seek, SeekFrom}, path::Path};

fn be(b: &[u8], at: usize, n: usize) -> Option<u64> { Some(b.get(at..at + n)?.iter().fold(0, |a, &x| a << 8 | x as u64)) }
/// The boxes inside a box.
fn boxes(b: &[u8]) -> Vec<(&[u8], &[u8])> {
    let (mut at, mut out) = (0, vec![]);
    while let (Some(n), Some(name)) = (be(b, at, 4), b.get(at + 4..at + 8)) {
        let (top, n) = match n { 0 => (8, b.len() - at), 1 => (16, be(b, at + 8, 8).unwrap_or(0) as usize), n => (8, n as usize) };
        let Some(inside) = at.checked_add(n).filter(|_| n >= top).and_then(|e| b.get(at + top..e)) else { break };
        out.push((name, inside));
        at += n;
    }
    out
}
fn find<'a>(b: &'a [u8], way: &[&[u8]]) -> Option<&'a [u8]> { way.iter().try_fold(b, |b, w| boxes(b).into_iter().find(|x| x.0 == *w).map(|x| x.1)) }
/// How many ticks there are in a second, and how many the whole of it lasts. `mvhd` and `mdhd` begin alike.
fn clock(b: &[u8]) -> Option<(u64, u64)> { if *b.first()? == 1 { Some((be(b, 20, 4)?, be(b, 24, 8)?)) } else { Some((be(b, 12, 4)?, be(b, 16, 4)?)) } }

/// How many frames to leave out at the start, and how many there are after that. None if it doesn't say, or counts in something else.
pub fn ends(p: &Path, rate: u32) -> Option<(u64, u64)> {
    let mut f = File::open(p).ok()?;
    let (mut at, long) = (0u64, f.metadata().ok()?.len());
    let moov = loop {
        let mut h = [0; 16];
        f.seek(SeekFrom::Start(at)).ok()?;
        f.by_ref().take(16).read(&mut h).ok().filter(|n| *n >= 8)?;
        let (top, n) = match be(&h, 0, 4)? { 0 => (8, long - at), 1 => (16, be(&h, 8, 8)?), n => (8, n) };
        if n < top { return None }
        if &h[4..8] == b"moov" {
            if n > 256 << 20 { return None }
            f.seek(SeekFrom::Start(at + top)).ok()?;
            let mut b = vec![];
            f.take(n - top).read_to_end(&mut b).ok()?;
            break b;
        }
        at = at.checked_add(n).filter(|a| *a < long)?;
    };
    let track = boxes(&moov).into_iter().filter(|b| b.0 == b"trak").find(|b| find(b.1, &[b"mdia", b"hdlr"]).is_some_and(|h| h.get(8..12) == Some(b"soun")))?.1;
    let (tick, all) = clock(find(track, &[b"mdia", b"mdhd"])?)?;
    if tick != rate as u64 { return None }
    let sane = |(a, n): (u64, u64)| (a < 20_000 && n > 0 && a + n <= all.max(1) + 4096 && a + n + 20_000 > all).then_some((a, n));
    said(&moov).and_then(sane).or_else(|| {
        let l = find(track, &[b"edts", b"elst"])?;
        let wide = *l.first()? == 1;
        let one = if wide { 20 } else { 12 };
        let list: Vec<(u64, u64)> = (0..be(l, 4, 4)?.min(16) as usize).filter_map(|i| { let at = 8 + i * one; if wide { Some((be(l, at, 8)?, be(l, at + 8, 8)?)) } else { Some((be(l, at, 4)?, be(l, at + 4, 4)?)) } }).filter(|e| e.1 != if wide { u64::MAX } else { u32::MAX as u64 }).collect();
        let [(n, from)] = list[..] else { return None };
        // The list is often only good to a thousandth of a second. If the track's own length says nearly the same, that's exact.
        let per = clock(find(&moov, &[b"mvhd"])?)?.0.max(1);
        let n = (n as f64 * tick as f64 / per as f64).round() as u64;
        let exact = all.saturating_sub(from);
        sane((from, if exact.abs_diff(n) <= tick / per + 1 { exact } else { n }))
    })
}
/// What iTunes says, in a tag that looks like ` 00000000 00000840 000001CA 00000000003F31F6`: the run-up, the padding and the music.
fn said(moov: &[u8]) -> Option<(u64, u64)> {
    let list = find(find(moov, &[b"udta", b"meta"])?.get(4..)?, &[b"ilst"])?;
    let v = boxes(list).into_iter().filter(|b| b.0 == b"----").find_map(|b| find(b.1, &[b"name"]).is_some_and(|n| n.get(4..) == Some(b"iTunSMPB")).then(|| find(b.1, &[b"data"])).flatten())?;
    let l: Vec<u64> = std::str::from_utf8(v.get(8..)?).ok()?.split_whitespace().map_while(|w| u64::from_str_radix(w, 16).ok()).collect();
    Some((*l.get(1)?, *l.get(3)?))
}
