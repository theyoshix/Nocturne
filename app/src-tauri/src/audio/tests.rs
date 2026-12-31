//! Checks on the sound itself, without a sound device: what goes in has to be exactly what comes out.
use super::{decode::Source, dsp::*, engine::*, format::*};
use std::{path::{Path, PathBuf}, sync::mpsc::{Receiver, channel}};

fn at(name: &str) -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(name) }
fn all(s: &mut Source) -> Vec<f32> { let mut v = vec![]; while let Some(b) = s.next().unwrap() { v.extend(b) } v }
fn read(name: &str) -> Vec<f32> { all(&mut Source::open(&at(name)).unwrap()) }
fn raw16() -> Vec<u8> { let b = std::fs::read(at("whole.wav")).unwrap(); b[b.len() - 132300 * 4..].to_vec() }
fn bytes(k: Kind, v: &[f32]) -> Vec<u8> { let mut o = vec![]; pack(k, v, &mut o, &mut 7); o }

struct Rig { f: Feeder, sh: std::sync::Arc<Shared>, ev: Receiver<Event> }
fn rig(rate: Option<u32>, set: AudioSettings) -> Rig {
    let sh = Shared::new(set);
    let (tx, ev) = channel();
    Rig { f: Feeder::new(sh.clone(), tx, Box::new(move |_, r, _| Ok(OutFormat { rate: rate.unwrap_or(r), ch: 2, kind: Kind::F32, exclusive: false }))), sh, ev }
}
fn items(l: &[&str]) -> Vec<Item> { l.iter().enumerate().map(|(i, n)| Item { id: i as i64 + 1, path: at(n), ..Default::default() }).collect() }
impl Rig {
    fn queue(&mut self, l: Vec<Item>, i: usize, at: Option<f64>) { self.f.act(Cmd::Queue { items: l, i, at, play: true }) }
    fn finish(&mut self) -> Vec<f32> { for _ in 0..100_000 { if self.sh.lock().over { break } self.f.step() } self.sh.lock().blocks.iter().flat_map(|b| b.data.clone()).collect() }
}

#[test]
fn lossless_is_exact() {
    let raw = raw16();
    for f in ["whole.wav", "whole.flac", "whole.m4a"] { assert!(bytes(Kind::I16, &read(f)) == raw, "{f}") }
    assert!(bytes(Kind::I24In32, &read("hi.flac")) == std::fs::read(at("hi.s32")).unwrap());
    assert!(bytes(Kind::I32, &read("hi.flac")) == std::fs::read(at("hi.s32")).unwrap());
}

#[test]
fn lossy_files_keep_their_length() {
    // AAC keeps up to two packets of padding: the library reading it doesn't trim them yet.
    for f in ["whole.mp3", "whole.ogg", "aac.m4a"] {
        let n = read(f).len() / 2;
        println!("{f}: {n}");
        assert!((n as i64 - 132300).abs() <= if f == "aac.m4a" { 2048 } else { 0 }, "{f} {n}");
    }
}

#[test]
fn no_gap_between_songs() {
    let mut r = rig(None, AudioSettings::default());
    r.queue(items(&["one.flac", "two.flac"]), 0, Some(0.0));
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
}

#[test]
fn no_gap_when_the_rate_changes_too() {
    let mut a = rig(Some(48000), AudioSettings::default());
    a.queue(items(&["one.flac", "two.flac"]), 0, Some(0.0));
    let mut b = rig(Some(48000), AudioSettings::default());
    b.queue(items(&["whole.flac"]), 0, Some(0.0));
    let (a, b) = (a.finish(), b.finish());
    assert_eq!(a.len(), b.len());
    assert_eq!(a.len() / 2, 144000);
    assert!(a.iter().zip(&b).all(|(x, y)| (x - y).abs() < 1e-6));
}

#[test]
fn changing_the_rate_keeps_the_tone_and_the_timing() {
    // A plain 1 kHz tone, checked against the same tone made at the new rate.
    let tone = |r: f64, n: usize| (0..n).flat_map(|i| { let v = (0.5 * (i as f64 / r * 1000.0 * std::f64::consts::TAU).sin()) as f32; [v, v] }).collect::<Vec<_>>();
    for (from, to) in [(44100, 48000), (96000, 48000), (44100, 192000), (192000, 44100)] {
        let mut c = Rate::new(from, to, 2).unwrap();
        let mut out = c.push(&tone(from as f64, from as usize)).unwrap();
        out.extend(c.finish().unwrap());
        let want = tone(to as f64, to as usize);
        assert_eq!(out.len(), want.len());
        let edge = to as usize / 10;
        let worst = out.iter().zip(&want).skip(edge).take(want.len() - edge * 2).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
        println!("{from} to {to}: off by at most {:.0} dB", 20.0 * worst.max(1e-9).log10());
        assert!(worst < 1e-4, "{from} {to} {worst}");
    }
}

#[test]
fn jumping_lands_exactly() {
    let whole = read("whole.flac");
    for t in [0.0, 0.5, 1.2345, 2.9] {
        let mut s = Source::open(&at("whole.flac")).unwrap();
        s.seek(t).unwrap();
        let got = all(&mut s);
        let from = whole.len() - got.len();
        assert!((from as f64 / 2.0 - t * 44100.0).abs() <= 1.0, "{t} {from}");
        assert!(got == whole[from..]);
    }
    for f in ["whole.mp3", "whole.ogg", "whole.m4a", "aac.m4a"] {
        let whole = read(f);
        let mut s = Source::open(&at(f)).unwrap();
        s.seek(1.5).unwrap();
        let got = all(&mut s);
        let from = 66150 * 2;
        // Lossy formats need a moment to settle after a jump, so compare a little later on.
        let near = |d: i64| (0..4000).map(|i| (got[20000 + i] - whole[(from as i64 + 20000 + i as i64 + d * 2) as usize]).abs()).sum::<f32>();
        println!("{f}: off by {}", near(0));
        // AAC fills noisy parts with noise it makes up as it goes, so only the timing can be compared.
        if f == "aac.m4a" { assert!((-300..300).all(|d| near(d) >= near(0))) } else { assert!(near(0) < 1e-3, "{f}") }
    }
}

#[test]
fn parts_of_a_file_run_on() {
    let part = |f: &str, a: u32, b: u32| Item { id: a as i64 + 1, path: format!("{}|{a}-{b}", at(f).display()).into(), ..Default::default() };
    for f in ["whole.flac", "whole.wav", "whole.ape", "whole.wv", "lossless.wma", "whole.m4a"] {
        let mut r = rig(None, AudioSettings::default());
        r.queue(vec![part(f, 0, 71), part(f, 71, 150), part(f, 150, 0)], 0, Some(0.0));
        assert!(r.finish() == read(f), "{f}");
    }
    // Sound that was squeezed has to settle after each jump, so it's only nearly the same there.
    for f in ["whole.mp3", "whole.ogg", "whole.opus"] {
        let (whole, l) = (read(f), [part(f, 0, 71), part(f, 71, 150), part(f, 150, 0)].map(|i| all(&mut Source::open(&i.path).unwrap())));
        assert_eq!(l.iter().map(Vec::len).sum::<usize>(), whole.len(), "{f}");
        let off = l.concat().iter().zip(&whole).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
        assert!(off < 0.002, "{f}: {off}");
    }
}

#[test]
fn changing_what_comes_next_keeps_this_song() {
    let mut r = rig(None, AudioSettings::default());
    r.queue(items(&["one.flac", "mono.flac"]), 0, Some(0.0));
    r.finish(); // both decoded already
    let mut l = items(&["one.flac", "two.flac"]);
    l[1].id = 9;
    r.queue(l, 0, None);
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
    let q = r.sh.lock();
    assert_eq!(q.blocks.iter().map(|b| b.data.len() / 2).sum::<usize>(), q.queued);
}

#[test]
fn bad_files_are_skipped_and_nothing_loops_forever() {
    std::fs::write(crate::tests_dir().join("nocturne-bad.flac"), b"not music").unwrap();
    let mut r = rig(None, AudioSettings::default());
    let mut l = items(&["one.flac", "missing.flac", "two.flac"]);
    l.insert(1, Item { id: 50, path: crate::tests_dir().join("nocturne-bad.flac"), ..Default::default() });
    r.queue(l, 0, Some(0.0));
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
    assert_eq!(r.ev.try_iter().filter(|e| matches!(e, Event::Unplayable(..))).count(), 2);
    r.f.act(Cmd::Repeat(Repeat::All));
    r.queue(items(&["missing.flac", "missing2.flac"]), 0, Some(0.0));
    assert!(r.finish().is_empty());
}

#[test]
fn levelling_follows_the_tags() {
    let set = AudioSettings { level: Level::Track, preamp: 0.0, ..Default::default() };
    let mut r = rig(None, set);
    let mut l = items(&["whole.flac"]);
    l[0].gain = Some(-6.0206);
    r.queue(l.clone(), 0, Some(0.0));
    let (a, b) = (r.finish(), read("whole.flac"));
    assert!(a.iter().zip(&b).all(|(x, y)| (x * 2.0 - y).abs() < 1e-5));
    // Turning it up stops where it would start to distort.
    let mut r = rig(None, AudioSettings { level: Level::Track, ..Default::default() });
    l[0].gain = Some(20.0);
    l[0].peak = Some(0.5);
    r.queue(l, 0, Some(0.0));
    let a = r.finish();
    assert!(a.iter().zip(&b).all(|(x, y)| (x - y * 2.0).abs() < 1e-5));
}

#[test]
fn channels() {
    assert_eq!(remix(vec![0.5, 0.25], 1, 2), [0.5, 0.5, 0.25, 0.25]);
    for n in 3..=8 { let v = remix(vec![1.0; n], n, 2); assert!(v.len() == 2 && v.iter().all(|s| *s > 0.5 && *s <= 1.0001), "{n} {v:?}") }
    assert_eq!(read("mono.flac").len(), 22050);
}

// ---- where songs meet, on songs made up here: 48 kHz, two channels
/// Holds one value on both sides, with a different one at either end if asked.
fn flat(name: &str, parts: &[(f64, f32)]) -> Item {
    let p = crate::tests_dir().join(format!("nocturne-{}-{name}.wav", std::process::id()));
    let v: Vec<f32> = parts.iter().flat_map(|&(secs, v)| vec![v; (secs * 48000.0) as usize * 2]).collect();
    write(&p, &v);
    Item { id: 7, path: p, secs: v.len() as f64 / 96000.0, ..Default::default() }
}
fn write(p: &Path, v: &[f32]) {
    let n = v.len() as u32 * 4;
    let mut b = [&b"RIFF"[..], &(36 + n).to_le_bytes(), b"WAVEfmt ", &16u32.to_le_bytes(), &3u16.to_le_bytes(), &2u16.to_le_bytes(), &48000u32.to_le_bytes(), &384000u32.to_le_bytes(), &8u16.to_le_bytes(), &32u16.to_le_bytes(), b"data", &n.to_le_bytes()].concat();
    b.extend(v.iter().flat_map(|s| s.to_le_bytes()));
    std::fs::write(p, b).unwrap();
}
fn two(name: &str, albums: [i64; 2]) -> Vec<Item> {
    let mut l = vec![flat(&format!("{name}a"), &[(3.0, 0.5)]), flat(&format!("{name}b"), &[(3.0, 0.25)])];
    for (i, a) in albums.into_iter().enumerate() { l[i].id = i as i64 + 1; l[i].album = a }
    l
}
fn left(v: &[f32]) -> Vec<f32> { v.iter().step_by(2).copied().collect() }

#[test]
fn crossfades_overlap_and_albums_dont() {
    let set = AudioSettings { between: Between::Cross, cross: 1.0, ..Default::default() };
    let mut r = rig(None, set.clone());
    r.queue(two("x", [1, 2]), 0, Some(0.0));
    let v = left(&r.finish());
    assert_eq!(v.len(), 5 * 48000);
    let (h, at) = (std::f32::consts::FRAC_1_SQRT_2, |s: f64| v[(s * 48000.0) as usize]);
    assert!((at(1.99) - 0.5).abs() < 1e-6 && (at(2.5) - 0.75 * h).abs() < 1e-3 && (at(3.01) - 0.25).abs() < 1e-6, "{} {} {}", at(1.99), at(2.5), at(3.01));
    // It counts as the new song from where that starts to come in, at its own nought.
    let q = r.sh.lock();
    let b = q.blocks.iter().find(|b| b.song == 2).unwrap();
    assert_eq!(b.at, 0.0);
    assert_eq!(q.blocks.iter().filter(|b| b.song == 1).map(|b| b.data.len()).sum::<usize>(), 2 * 96000);
    drop(q);
    let mut r = rig(None, set.clone());
    r.queue(two("y", [1, 1]), 0, Some(0.0));
    assert_eq!(r.finish().len(), 6 * 96000);
    let mut r = rig(None, AudioSettings { cross_album: true, ..set.clone() });
    r.queue(two("z", [1, 1]), 0, Some(0.0));
    assert_eq!(r.finish().len(), 5 * 96000);
    // A long fade between short songs takes half of the next one at most.
    let mut r = rig(None, AudioSettings { cross: 12.0, ..set });
    r.queue(two("w", [1, 2]), 0, Some(0.0));
    assert_eq!(r.finish().len(), 9 * 48000);
}

#[test]
fn pauses_and_silence_between_songs() {
    let mut r = rig(None, AudioSettings { between: Between::Gap, gap: 1.5, ..Default::default() });
    r.queue(two("g", [1, 2]), 0, Some(0.0));
    let v = left(&r.finish());
    assert_eq!(v.len(), (7.5 * 48000.0) as usize);
    assert!(v[144000..216000].iter().all(|s| *s == 0.0) && v[143999] == 0.5 && v[216000] == 0.25);
    // Silence at either end goes, and the times still match the file.
    let quiet = || { let mut l = vec![flat("qa", &[(1.0, 0.0), (2.0, 0.5), (1.0, 0.0)]), flat("qb", &[(0.5, 0.0005), (2.0, 0.25)])]; (l[0].id, l[0].album, l[1].id, l[1].album) = (1, 1, 2, 2); l };
    let mut r = rig(None, AudioSettings { trim: true, ..Default::default() });
    r.queue(quiet(), 0, Some(0.0));
    let v = left(&r.finish());
    assert_eq!(v.len(), 4 * 48000);
    assert!(v[0] == 0.5 && v[95999] == 0.5 && v[96000] == 0.25);
    let q = r.sh.lock();
    assert!((q.blocks[0].at - 1.0).abs() < 1e-9 && (q.blocks.iter().find(|b| b.song == 2).unwrap().at - 0.5).abs() < 1e-9);
    drop(q);
    // Inside an album it's part of the music.
    let mut l = quiet();
    l[1].album = 1;
    let mut r = rig(None, AudioSettings { trim: true, ..Default::default() });
    r.queue(l, 0, Some(0.0));
    assert_eq!(left(&r.finish()).len(), (5.5 * 48000.0) as usize);
}

#[test]
fn stopping_after_this_song() {
    let mut r = rig(Some(48000), AudioSettings::default());
    r.queue(items(&["one.flac", "two.flac"]), 0, Some(0.0));
    let one = { let mut a = rig(Some(48000), AudioSettings::default()); a.queue(items(&["one.flac"]), 0, Some(0.0)); a.finish() };
    let both = r.finish();
    // The next song is decoded by now, and has to go again.
    r.f.act(Cmd::Last(true));
    let v = r.finish();
    assert_eq!(v.len(), one.len());
    assert!(v.iter().zip(&one).skip(2000).take(one.len() - 4000).all(|(a, b)| (a - b).abs() < 1e-3));
    // Changing your mind brings it back.
    r.f.act(Cmd::Last(false));
    let v = r.finish();
    assert_eq!(v.len(), both.len());
    let worst = v.iter().zip(&both).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
    println!("picked up again: off by at most {:.0} dB", 20.0 * worst.max(1e-9).log10());
    assert!(worst < 1e-3, "{worst}");
}

/// Picking a song up again in the middle can't be heard: it's the same samples as if nothing had happened.
#[test]
fn carrying_on_has_no_seam() {
    for (rate, set) in [(None, AudioSettings::default()), (Some(48000), AudioSettings::default()), (None, AudioSettings { between: Between::Cross, cross: 0.5, ..Default::default() })] {
        let mut l = items(&["one.flac", "two.flac"]);
        (l[0].album, l[1].album) = (1, 2);
        let mut r = rig(rate, set);
        r.queue(l.clone(), 0, Some(0.0));
        let whole = r.finish();
        let mut l2 = l.clone();
        l2[1] = Item { id: 3, ..items(&["mono.flac"])[0].clone() };
        r.queue(l2, 0, None);
        r.finish();
        r.queue(l, 0, None);
        let v = r.finish();
        assert_eq!(v.len(), whole.len());
        let worst = v.iter().zip(&whole).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
        assert!(worst < 1e-3, "{worst}");
    }
}

#[test]
fn skipping_can_crossfade_too() {
    let mut r = rig(None, AudioSettings { between: Between::Cross, cross: 1.0, cross_skip: true, ..Default::default() });
    r.queue(two("s", [1, 2]), 0, Some(0.0));
    for _ in 0..100 { r.f.step() }
    r.f.act(Cmd::Jump(1));
    let v = left(&r.finish());
    // A moment of the old one, then a second of both, then the new one alone: 0.15 s and 3 s.
    assert_eq!(v.len(), (3.15 * 48000.0) as usize);
    assert!(v[7199] == 0.5 && (v[7200 + 24000] - 0.75 * std::f32::consts::FRAC_1_SQRT_2).abs() < 1e-3 && (v[7200 + 48100] - 0.25).abs() < 1e-6);
    // Paused, the old one isn't brought back.
    r.queue(two("s", [1, 2]), 0, Some(0.0));
    for _ in 0..100 { r.f.step() }
    r.sh.pause();
    r.f.act(Cmd::Jump(1));
    assert_eq!(left(&r.finish()).len(), 3 * 48000);
}

#[test]
fn a_list_where_nothing_opens_comes_to_an_end() {
    let (sh, (tx, rx)) = (Shared::new(AudioSettings::default()), channel());
    let out = { let sh = sh.clone(); std::thread::spawn(move || super::output::run(sh, tx)) };
    let said = |ms| rx.recv_timeout(std::time::Duration::from_millis(ms)).ok().map(|e| matches!(e, Event::Ended));
    // While the engine's still at it, there may be something to play after all.
    { let mut q = sh.lock(); (q.playing, q.over, q.busy) = (true, true, true); }
    sh.out.notify_one();
    assert_eq!(said(150), None);
    sh.lock().playing = false;
    // The real thing: a file that's gone, asked for playing and paused. No device is opened for either.
    let (tell, ev) = channel();
    let feed = { let sh = sh.clone(); std::thread::spawn(move || Feeder::new(sh, tell, Box::new(|_, r, _| Ok(OutFormat { rate: r, ch: 2, kind: Kind::F32, exclusive: false }))).run()) };
    for play in [true, false, true] {
        sh.send(Cmd::Queue { items: items(&["missing.flac"]), i: 0, at: Some(0.0), play });
        assert!(matches!(ev.recv_timeout(std::time::Duration::from_secs(5)), Ok(Event::Unplayable(1, _))));
        assert_eq!(said(if play { 5000 } else { 150 }), play.then_some(true));
        assert!(!sh.lock().playing);
    }
    // Asked for paused, and then played.
    sh.play(true);
    assert_eq!(said(5000), Some(true));
    sh.lock().quit = true;
    sh.out.notify_one(); sh.feed.notify_one();
    out.join().unwrap(); feed.join().unwrap();
    assert_eq!(Source::open(Path::new("Q:/nowhere/at all.flac")).err().unwrap(), "its file can’t be found");
}

#[test]
fn a_pause_right_after_picking_a_song_counts() {
    let mut r = rig(None, AudioSettings::default());
    let pick = |r: &Rig, i| r.sh.send(Cmd::Queue { items: two("s", [1, 2]), i, at: Some(0.0), play: true });
    let turn = |r: &mut Rig| { let c = r.sh.lock().cmds.pop_front().unwrap(); r.f.told(c); r.sh.lock().playing };
    // The engine's still busy with something else when both come in.
    pick(&r, 0); r.sh.play(false);
    assert!(!turn(&mut r) && r.sh.lock().songs.len() == 1);
    // What's picked after that plays, and so does what was paused.
    pick(&r, 1);
    assert!(turn(&mut r));
    pick(&r, 0); r.sh.play(false); r.sh.play(true);
    assert!(turn(&mut r));
    r.sh.send(Cmd::Jump(1)); r.sh.play(false);
    assert!(!turn(&mut r));
}

#[test]
fn smart_levelling_keeps_albums() {
    let l = |a: [i64; 2]| { let mut l = two("v", a); for i in &mut l { (i.gain, i.album_gain, i.peak) = (Some(-20.0), Some(-6.0206), Some(1.0)) } l };
    for (a, want) in [([1, 1], 0.25), ([1, 2], 0.05)] {
        let mut r = rig(None, AudioSettings { level: Level::Smart, ..Default::default() });
        r.queue(l(a), 0, Some(0.0));
        assert!((r.finish()[0] - want).abs() < 1e-5);
    }
    // One that doesn't say gets turned down by what you chose.
    let mut r = rig(None, AudioSettings { level: Level::Track, unknown: -6.0206, ..Default::default() });
    r.queue(two("u", [1, 2]), 0, Some(0.0));
    assert!((r.finish()[0] - 0.25).abs() < 1e-5);
}

#[test]
fn a_missing_drive_stops_instead_of_racing_through() {
    let mut r = rig(None, AudioSettings::default());
    r.queue((0..20000).map(|i| Item { id: i, path: "Z:/nowhere/x.flac".into(), ..Default::default() }).collect(), 0, Some(0.0));
    let l: Vec<_> = r.ev.try_iter().collect();
    assert_eq!(l.iter().filter(|e| matches!(e, Event::Unplayable(..))).count(), 25);
    assert!(matches!(l.last(), Some(Event::Trouble(_))) && !r.sh.lock().playing);
}

// ---- shaping
fn wave(hz: f64, rate: u32, secs: f64, loud: f64) -> Vec<f32> { (0..(secs * rate as f64) as usize).flat_map(|i| [(loud * (i as f64 / rate as f64 * hz * std::f64::consts::TAU).sin()) as f32; 2]).collect() }
fn size(v: &[f32]) -> f64 { (v.iter().map(|s| (*s as f64).powi(2)).sum::<f64>() / v.len() as f64).sqrt() }
fn db(k: f64) -> f64 { 20.0 * k.log10() }

#[test]
fn the_equalizer_does_what_it_says() {
    let set = |i: usize, v: f32| { let mut s = AudioSettings { eq_on: true, eq_room: false, ..Default::default() }; let mut eq = [0.0; 10]; eq[i] = v; s.bands = ten(eq); s };
    for rate in [44100, 48000, 96000, 192000] {
        for (i, hz) in TEN.into_iter().enumerate() {
            for lift in [6.0, -12.0] {
                let t = Tone::new(&set(i, lift), rate);
                let mut s = Shaper::new(rate, 2, t);
                let (a, mut b) = (wave(hz, rate, 0.6, 0.1), wave(hz, rate, 0.6, 0.1));
                s.run(&mut b, &t);
                let half = a.len() / 2;
                let got = db(size(&b[half..]) / size(&a[half..]));
                assert!((got - lift as f64).abs() < 0.1, "{hz} at {rate}: {got}");
            }
        }
    }
    // Room for the boost: at its highest point the sound comes out just as loud as it went in.
    let t = Tone::new(&AudioSettings { eq_room: true, ..set(5, 9.0) }, 48000);
    let mut b = wave(1000.0, 48000, 0.6, 0.5);
    Shaper::new(48000, 2, t).run(&mut b, &t);
    assert!(db(size(&b[24000..]) / size(&wave(1000.0, 48000, 0.6, 0.5)[24000..])).abs() < 0.1);
}

#[test]
fn off_means_untouched_and_changes_dont_click() {
    let a = read("whole.flac");
    let mut b = a.clone();
    let off = Tone::new(&AudioSettings { bands: ten([9.0; 10]), eq_pre: 3.0, ..Default::default() }, 44100);
    let mut s = Shaper::new(44100, 2, off);
    s.run(&mut b, &off);
    Limit::new().run(&mut b, 2, 44100);
    assert!(a == b);
    // Everything thrown over at once, in the middle of a low note: no step bigger than the note's own.
    let on = Tone::new(&AudioSettings { eq_on: true, bands: ten([12.0; 10]), eq_room: false, eq_pre: -12.0, balance: 0.7, mono: true, ..Default::default() }, 48000);
    let mut v = wave(50.0, 48000, 1.0, 0.3);
    let mut s = Shaper::new(48000, 2, off);
    s.run(&mut v[..48000], &off);
    s.run(&mut v[48000..], &on);
    let steps = |v: &[f32]| v.chunks_exact(2).collect::<Vec<_>>().windows(2).map(|w| (w[1][0] - w[0][0]).abs().max((w[1][1] - w[0][1]).abs())).fold(0.0, f32::max);
    let settled = steps(&v[72000..]);
    println!("biggest step {} against {settled}", steps(&v));
    assert!(steps(&v) < settled * 2.0);
    // And back to exactly untouched once it's off again.
    let quiet = vec![0.25; 48000];
    let mut v = quiet.clone();
    s.run(&mut v, &off);
    let mut v = quiet.clone();
    s.run(&mut v, &off);
    assert!(v == quiet);
}

const TYPES: [Type; 7] = [Type::Bell, Type::Lowshelf, Type::Highshelf, Type::Highpass, Type::Lowpass, Type::Notch, Type::Bandpass];
fn made(kind: Type, hz: f32, db: f32, q: f32) -> Band { Band { kind, hz, db, q, ..Default::default() } }

#[test]
fn every_kind_of_band() {
    let at = |b: Band, hz: f64| lift(&[b], Side::Left, hz, 48000.0);
    let near = |a: f64, b: f64, by: f64| assert!((a - b).abs() < by, "{a} should be {b}");
    // Shelves: all of it on one side, half of it at the pitch itself, none on the other side.
    let (l, h) = (made(Type::Lowshelf, 200.0, 8.0, 0.7071), made(Type::Highshelf, 2000.0, -6.0, 0.7071));
    near(at(l, 10.0), 8.0, 0.05); near(at(l, 200.0), 4.0, 0.05); near(at(l, 6000.0), 0.0, 0.05);
    near(at(h, 20000.0), -6.0, 0.05); near(at(h, 2000.0), -3.0, 0.05); near(at(h, 50.0), 0.0, 0.05);
    // Passes: 3 dB down at the pitch however steep, then 12 dB an octave for each step.
    for steep in 1..=4u8 {
        let (hp, lp) = (Band { steep, ..made(Type::Highpass, 400.0, 0.0, std::f32::consts::FRAC_1_SQRT_2) }, Band { steep, ..made(Type::Lowpass, 400.0, 0.0, std::f32::consts::FRAC_1_SQRT_2) });
        near(at(hp, 400.0), -3.01, 0.05); near(at(lp, 400.0), -3.01, 0.05);
        near(at(hp, 50.0) - at(hp, 25.0), 12.04 * steep as f64, 0.2); near(at(hp, 8000.0), 0.0, 0.05); near(at(lp, 20.0), 0.0, 0.05);
        near(at(lp, 1600.0) - at(lp, 3200.0), 12.04 * steep as f64, 0.9);
    }
    assert!(at(made(Type::Notch, 1000.0, 0.0, 4.0), 1000.0) < -60.0);
    near(at(made(Type::Bandpass, 1000.0, 0.0, 2.0), 1000.0), 0.0, 0.01);
    // The sound does what the sums say, at every rate, on the side it's meant for and only there.
    for rate in [44100, 96000] {
        for kind in TYPES {
            for side in [Side::Both, Side::Left, Side::Right] {
                let bands = vec![Band { side, steep: 2, ..made(kind, 900.0, 7.0, 1.2) }];
                let t = Tone::new(&AudioSettings { eq_on: true, eq_room: false, bands: bands.clone(), ..Default::default() }, rate);
                for hz in [300.0, 900.0, 2500.0] {
                    let (a, mut b) = (wave(hz, rate, 0.4, 0.05), wave(hz, rate, 0.4, 0.05));
                    Shaper::new(rate, 2, t).run(&mut b, &t);
                    for (c, s) in [(0, Side::Left), (1, Side::Right)] {
                        let one = |v: &[f32]| size(&v[v.len() / 2..].iter().skip(c).step_by(2).copied().collect::<Vec<_>>());
                        let (got, want) = (db(one(&b) / one(&a)), lift(&bands, s, hz, rate as f64));
                        assert!((got - want).abs() < 0.1 || (got < -50.0 && want < -50.0), "{kind:?} {side:?} {hz} at {rate}: {got} not {want}");
                    }
                }
            }
        }
    }
    // Headroom finds the tip of a very narrow band, and the louder side.
    let l = [Band { side: Side::Right, ..made(Type::Bell, 777.0, 12.0, 25.0) }];
    assert!((highest(&l, 48000.0) - 12.0).abs() < 0.05);
    assert_eq!(highest(&[made(Type::Bell, 777.0, -12.0, 1.0)], 48000.0), 0.0);
}

#[test]
fn the_window_draws_what_is_heard() {
    // These numbers came from src/eq.ts: 7 dB at 1 kHz, Q 1.2, slope 3, looked at in four places.
    let drawn: [(Type, [f64; 4]); 7] = [
        (Type::Bell, [0.019, 3.937, 7.0, 0.21]), (Type::Lowshelf, [7.017, 7.69, 3.5, -0.173]), (Type::Highshelf, [-0.017, -0.69, 3.5, 7.173]),
        (Type::Lowpass, [0.003, 1.011, 1.584, -85.68]), (Type::Highpass, [-146.693, -17.616, 1.584, 0.03]), (Type::Notch, [-0.011, -3.622, -83.044, -0.12]), (Type::Bandpass, [-26.013, -2.474, 0.0, -15.658]),
    ];
    for (kind, want) in drawn {
        for (hz, w) in [60.0, 700.0, 1000.0, 5000.0].into_iter().zip(want) {
            let got = lift(&[Band { steep: 3, ..made(kind, 1000.0, 7.0, 1.2) }], Side::Both, hz, 48000.0);
            // How deep a notch goes at its very bottom is down to rounding.
            assert!((got - w).abs() < 0.01 || (got < -60.0 && w < -60.0), "{kind:?} at {hz}: {got} not {w}");
        }
    }
}

#[test]
fn bands_can_change_into_anything_without_a_click() {
    let set = |l: Vec<Band>| Tone::new(&AudioSettings { eq_on: true, eq_room: false, bands: l, ..Default::default() }, 48000);
    let mut s = Shaper::new(48000, 2, set(vec![]));
    let mut all = vec![];
    // Every kind turns into every other, moves, narrows, changes sides, and there are more and fewer of them.
    for (n, kind) in TYPES.into_iter().chain(TYPES.into_iter().rev()).enumerate() {
        let side = [Side::Both, Side::Left, Side::Right][n % 3];
        let t = set((0..1 + n % 3).map(|k| Band { side, steep: 1 + (n % 4) as u8, ..made(kind, [60.0, 900.0, 7000.0][(n + k) % 3], [6.0, -9.0][n % 2], [0.7, 3.0][n % 2]) }).collect());
        let mut v = wave(50.0, 48000, 0.3, 0.05);
        s.run(&mut v, &t);
        all.extend(v);
    }
    assert!(all.iter().all(|v| v.is_finite() && v.abs() < 1.0));
    let steps = all.chunks_exact(2).collect::<Vec<_>>().windows(2).map(|w| (w[1][0] - w[0][0]).abs().max((w[1][1] - w[0][1]).abs())).fold(0.0, f32::max);
    // A click is a sudden bend. A 50 Hz note bends very little however loud it is, and half a percent of full scale can't be heard as one.
    let bend = (0..2).map(|c| all[c..].iter().step_by(2).copied().collect::<Vec<_>>().windows(3).map(|w| (w[0] - 2.0 * w[1] + w[2]).abs()).fold(0.0, f32::max)).fold(0.0, f32::max);
    println!("biggest step {steps}, sharpest bend {bend}");
    assert!(steps < 0.01 && bend < 0.0015, "{steps} {bend}");
    // With nothing left on, it's exactly untouched again.
    let quiet = vec![0.25; 48000];
    let mut v = quiet.clone();
    s.run(&mut v, &Tone::default());
    let mut v = quiet.clone();
    s.run(&mut v, &Tone::default());
    assert!(v == quiet);
}

#[test]
fn settings_from_before_still_work() {
    let old = AudioSettings::read(Some(&r#"{"eq_on":true,"eq":[1,2,3,4,5,6,7,8,9,10],"eq_pre":-2}"#.to_string()));
    assert!(old.eq_on && old.eq_pre == -2.0 && old.eq.is_none() && old.bands == ten([1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0]));
    let new = serde_json::to_string(&AudioSettings { bands: vec![made(Type::Highshelf, 9000.0, 3.0, 0.7)], feed: 0.4, ..old }).unwrap();
    let back = AudioSettings::read(Some(&new));
    assert!(back.bands.len() == 1 && back.bands[0].kind == Type::Highshelf && back.feed == 0.4 && !new.contains("\"eq\":"));
    // Nonsense can't get through to the sound.
    let t = Tone::new(&AudioSettings { eq_on: true, bands: vec![made(Type::Bell, f32::NAN, 900.0, 0.0); 50], ..Default::default() }, 44100);
    let mut v = wave(500.0, 44100, 0.2, 0.01);
    Shaper::new(44100, 2, t).run(&mut v, &t);
    assert!(v.iter().all(|s| s.is_finite()));
}

#[test]
fn crossfeed_shares_the_bass_and_leaves_the_middle() {
    let t = Tone::new(&AudioSettings { feed: 0.6, ..Default::default() }, 48000);
    let run = |v: &[f32]| { let mut v = v.to_vec(); Shaper::new(48000, 2, t).run(&mut v, &t); v };
    let both = wave(200.0, 48000, 0.3, 0.3);
    assert!(run(&both) == both);
    let one: Vec<f32> = both.chunks_exact(2).flat_map(|f| [f[0], 0.0]).collect();
    let heard = |v: Vec<f32>| size(&v[v.len() / 2..].iter().skip(1).step_by(2).copied().collect::<Vec<_>>());
    let high: Vec<f32> = wave(9000.0, 48000, 0.3, 0.3).chunks_exact(2).flat_map(|f| [f[0], 0.0]).collect();
    assert!(heard(run(&one)) > 0.05 && heard(run(&high)) < 0.01);
}

#[test]
fn the_picture_of_the_sound() {
    for rate in [44100, 48000, 96000] {
        for hz in [50.0, 1000.0, 12000.0] {
            let mono: Vec<f32> = wave(hz, rate, 1.0, 0.5).chunks_exact(2).take(8192).map(|f| f[0]).collect();
            let v = spectrum_of(&mono, rate, 120);
            let at = v.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).unwrap().0;
            let there = 20.0 * 1000f64.powf(at as f64 / 119.0);
            let all: f32 = v.iter().map(|d| 10f32.powf(d / 10.0)).sum();
            // Half as loud as can be is 6 dB under, wherever it is.
            assert!((there / hz).log2().abs() < 0.2 && (10.0 * all.log10() + 6.02).abs() < 0.4, "{hz} at {rate}: {there}, {}", 10.0 * all.log10());
        }
    }
    let s = Scope::default();
    s.hear(&[1.0; 64], 2, 48000);
    assert!(s.look(20).iter().all(|v| *v == -120.0) && s.ring.lock().unwrap().0.is_empty());
    s.hear(&wave(1000.0, 48000, 0.3, 0.5), 2, 48000);
    assert!(s.look(120).iter().any(|v| *v > -12.0));
    // A visualizer gets the pitches, and left and right after them: a tone on the left only stays there, whatever the rate.
    for rate in [48000, 96000, 192000] {
        let s = Scope::default();
        s.picture(40);
        let left: Vec<f32> = wave(1000.0, rate, 0.5, 0.5).chunks_exact(2).flat_map(|f| [f[0], 0.0]).collect();
        s.hear(&left, 2, rate);
        let v = s.picture(40);
        assert_eq!(v.len(), 40 + WAVE * 2);
        let high = v[40..].chunks_exact(2).fold([0f32; 2], |m, f| [m[0].max(f[0].abs()), m[1].max(f[1].abs())]);
        // The same stretch of time, so as many waves: a thousand a second, for 2048 moments at 48 kHz.
        let ups = v[40..].chunks_exact(2).map(|f| f[0]).collect::<Vec<_>>().windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count();
        assert!((high[0] - 0.5).abs() < 0.02 && high[1] < 1e-6 && (41..=44).contains(&ups), "{rate}: {high:?} {ups}");
    }
}

#[test]
fn balance_mono_and_peaks() {
    let t = |balance, mono| Tone::new(&AudioSettings { balance, mono, ..Default::default() }, 48000);
    let go = |t: Tone| { let mut v = vec![0.5, 0.25]; Shaper::new(48000, 2, t).run(&mut v, &t); v };
    assert_eq!(go(t(1.0, false)), [0.0, 0.25]);
    assert_eq!(go(t(-0.5, false)), [0.5, 0.125]);
    assert_eq!(go(t(0.0, true)), [0.375, 0.375]);
    let mut v = wave(440.0, 48000, 1.0, 1.8);
    Limit::new().run(&mut v, 2, 48000);
    assert!(v.iter().all(|s| s.abs() <= 1.0) && size(&v[48000..]) > 0.66);
    // Once the loud part's over, it lets go completely.
    let mut v = [wave(440.0, 48000, 0.2, 1.8), vec![0.5; 200000]].concat();
    Limit::new().run(&mut v, 2, 48000);
    assert_eq!(v.last(), Some(&0.5));
}

#[test]
fn loudness_matches_the_standard() {
    // From EBU Tech 3341: a 1 kHz tone at -23 dBFS on both sides is -23 LUFS, whatever quiet stretches surround it.
    let tone = |db: f64, secs, rate| wave(1000.0, rate, secs, 10f64.powf(db / 20.0));
    for rate in [44100, 48000, 96000] {
        let mut m = Meter::new(rate, 2);
        for v in [tone(-23.0, 5.0, rate)] { m.push(&v) }
        let l = m.loudness().unwrap();
        assert!((l + 23.0).abs() < 0.1, "{l}");
        let mut m = Meter::new(rate, 2);
        for v in [tone(-36.0, 10.0, rate), tone(-23.0, 60.0, rate), tone(-36.0, 10.0, rate)] { m.push(&v) }
        let l = m.loudness().unwrap();
        assert!((l + 23.0).abs() < 0.1, "{l}");
    }
    let mut m = Meter::new(48000, 1);
    m.push(&wave(1000.0, 48000, 5.0, 10f64.powf(-23.0 / 20.0)).into_iter().step_by(2).collect::<Vec<_>>());
    assert!((m.loudness().unwrap() + 23.0).abs() < 0.1);
    let mut m = Meter::new(48000, 2);
    m.push(&vec![0.0; 480000]);
    assert!(m.loudness().is_none());
}

/// A jump past the end isn't an error: the next song starts.
#[test]
fn jumping_past_the_end_moves_on() {
    for n in ["whole.flac", "whole.wav", "whole.mp3", "whole.ogg", "whole.m4a"] {
        let mut s = Source::open(&at(n)).unwrap();
        s.seek(900.0).unwrap();
        assert!(s.next().unwrap().is_none(), "{n}");
        s.seek(0.0).unwrap();
        assert!(s.next().unwrap().is_some(), "{n}");
    }
}
/// Every way of storing it whole gives back exactly what went in.
#[test]
fn lossless_ones_are_lossless() {
    let (whole, hi) = (read("whole.wav"), read("hi.flac"));
    // `hybrid` is a lossy file, made whole by the .wvc beside it.
    for n in ["whole.wv", "hybrid.wv", "float.wv", "whole.ape", "lossless.wma"] { assert!(read(n) == whole, "{n}") }
    for n in ["hi.wv", "hi.ape", "hi.wma"] { assert!(read(n) == hi, "{n}"); assert_eq!(Source::open(&at(n)).unwrap().bits, Some(24)); }
    // Long folders, and names in any alphabet.
    let dir = crate::tests_dir().join(format!("nocturne-names-{}", std::process::id()));
    let deep = (0..6).fold(dir.clone(), |d, _| d.join("Säg 雨 ".repeat(6).trim()));
    let long = std::path::PathBuf::from(format!(r"\\?\{}", deep.display()));
    std::fs::create_dir_all(&long).unwrap();
    for n in ["whole.wv", "whole.ape", "lossless.wma"] { std::fs::copy(at(n), long.join(n)).unwrap(); assert!(all(&mut Source::open(&deep.join(n)).unwrap()) == whole, "{n}") }
    std::fs::remove_dir_all(format!(r"\\?\{}", dir.display())).unwrap();
}
#[test]
fn jumps_land_exactly_in_the_new_formats() {
    for n in ["whole.wv", "hybrid.wv", "float.wv", "dsd.wv", "whole.ape", "std.wma", "pro.wma", "lossless.wma", "hi.wma", "whole.opus", "dsd64.dsf", "dsd64.dff", "dst.dff"] {
        let mut s = Source::open(&at(n)).unwrap();
        let v = all(&mut s);
        let long = v.len() as f64 / s.ch as f64 / s.rate as f64;
        for part in [0.83, 0.61, 0.123, 0.0] {
            let to = long * part;
            s.seek(to).unwrap();
            let (b, w) = (all(&mut s), &v[(to * s.rate as f64).round() as usize * s.ch..]);
            assert_eq!(b.len(), w.len(), "{n} at {to}");
            // Opus is always a hair different after a jump: each moment leans on the ones before it.
            let most = if n.ends_with("opus") { 2e-3 } else { 0.0 };
            assert!(b.iter().zip(w).all(|(a, b)| (a - b).abs() <= most), "{n} at {to}");
        }
        s.seek(999.0).unwrap();
        assert!(s.next().unwrap().is_none(), "{n}");
        s.seek(0.0).unwrap();
        assert!(s.next().unwrap().is_some(), "{n}");
    }
}
/// The lossy ones are the right length, in the right place, and sound like the original.
#[test]
fn lossy_ones_line_up() {
    let whole = read("whole.wav");
    for (n, len) in [("std.wma", 262144), ("pro.wma", 264600)] {
        let v = read(n);
        assert_eq!(v.len(), len, "{n}");
        let (mut e, mut p) = (0f64, 0f64);
        for (a, b) in v.iter().zip(&whole) { e += ((a - b) as f64).powi(2); p += (*b as f64).powi(2) }
        assert!(e / p < 0.1, "{n}: {}", e / p);
    }
    let s = Source::open(&at("whole.opus")).unwrap();
    assert_eq!((s.rate, s.ch), (48000, 2));
    assert_eq!(read("whole.opus").len(), 288000);
}
/// 1 kHz on the left and 3 kHz on the right, each 0.4 loud.
#[test]
fn dsd_sounds_right() {
    for n in ["dsd64.dsf", "dsd64.dff", "dst.dff", "dsd.wv"] {
        let s = Source::open(&at(n)).unwrap();
        assert_eq!((s.rate, s.ch, s.bits), (88200, 2, Some(1)), "{n}");
        let v = read(n);
        for (c, hz) in [(0, 1000.0), (1, 3000.0)] {
            let part: Vec<f64> = v.iter().skip(c).step_by(2).skip(8820).take(26460).map(|&x| x as f64).collect();
            let turn = |i: usize| (i + 8820) as f64 / 88200.0 * hz * std::f64::consts::TAU;
            let (a, b) = part.iter().enumerate().fold((0.0, 0.0), |(a, b), (i, x)| (a + x * turn(i).sin(), b + x * turn(i).cos()));
            let k = 2.0 / part.len() as f64;
            // All of it in step with the tone, none of it early or late.
            assert!((a * k - 0.4).abs() < 1e-3 && (b * k).abs() < 6e-3, "{n}: {} {}", a * k, b * k);
        }
    }
}
/// Damaged and cut-off files end, or say so. They never take the player down.
#[test]
fn damage_is_survived() {
    let dir = crate::tests_dir().join(format!("nocturne-damage-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    for n in ["whole.wv", "whole.ape", "lossless.wma", "std.wma", "whole.opus", "dsd64.dsf", "dst.dff"] {
        let good = std::fs::read(at(n)).unwrap();
        let mut bad = good.clone();
        for i in (good.len() / 3..good.len()).step_by(997) { bad[i] ^= 0x5a }
        for (k, b) in [&good[..good.len() / 2], &bad, &good[..40], b"nothing here"].into_iter().enumerate() {
            let p = dir.join(format!("{k}{n}"));
            std::fs::write(&p, b).unwrap();
            let Ok(mut s) = Source::open(&p) else { continue };
            let mut got = 0;
            while let Ok(Some(b)) = s.next() { got += b.len(); assert!(got < 10_000_000, "{n} never ends") }
            let _ = s.seek(0.2);
            let _ = s.next();
        }
    }
    std::fs::remove_dir_all(&dir).unwrap();
}

/// A voice, near enough: a low note with overtones that comes and goes in syllables.
fn voice(rate: u32, secs: f64) -> Vec<f32> {
    (0..(rate as f64 * secs) as usize).flat_map(|i| {
        let t = i as f64 / rate as f64;
        let v = (1..12).map(|k| (t * 130.0 * k as f64 * std::f64::consts::TAU).sin() / k as f64).sum::<f64>() * (0.6 + 0.4 * (t * 3.0 * std::f64::consts::TAU).sin()) * 0.25;
        [v as f32, v as f32 * 0.5]
    }).collect()
}
/// How strong one note is, a third of a second at a time.
fn note(v: &[f32], rate: u32, hz: f64) -> f64 {
    let l: Vec<f64> = v.chunks_exact(rate as usize / 3 * 2).map(|v| {
        let (mut a, mut b) = (0.0, 0.0);
        for (i, f) in v.chunks_exact(2).enumerate() { let (s, c) = (i as f64 / rate as f64 * hz * std::f64::consts::TAU).sin_cos(); a += f[0] as f64 * s; b += f[0] as f64 * c }
        2.0 * a.hypot(b) / (v.len() / 2) as f64
    }).collect();
    l.iter().sum::<f64>() / l.len() as f64
}

#[test]
fn speed_keeps_the_pitch() {
    use super::stretch::Stretch;
    for rate in [22050, 44100, 48000] {
        let v = voice(rate, 6.0);
        for speed in [0.5, 0.8, 1.1, 1.25, 1.5, 2.0, 3.0] {
            // In uneven pieces, the way a file comes.
            let (mut s, mut out, mut at, mut n) = (Stretch::new(rate, 2, speed), vec![], 0, 700);
            while at < v.len() { let to = (at + n * 2).min(v.len()); out.extend(s.push(&v[at..to])); at = to; n = n * 7 % 2311 + 1 }
            out.extend(s.finish());
            assert_eq!(out.len() / 2, ((v.len() / 2) as f64 / speed as f64).round() as usize, "{rate} {speed}");
                        // Played like a fast tape, the note would have moved. At twice the speed an overtone's already there.
            let (was, is, off) = (note(&v, rate, 130.0), note(&out, rate, 130.0), if speed.fract() == 0.0 { 0.0 } else { note(&out, rate, 130.0 * speed as f64) });
            println!("{rate} at {speed}: {was:.3} became {is:.3}, elsewhere {off:.3}");
            assert!(is > was * 0.9 && off < was * 0.12, "{rate} {speed} {is} {off}");
            // No clicks, both sides kept as they were, and it starts with the very first sound.
            let step = |v: &[f32]| v.chunks_exact(2).map(|f| f[0]).collect::<Vec<_>>().windows(2).map(|w| (w[0] - w[1]).abs()).fold(0.0, f32::max);
            assert!(step(&out) < step(&v) * 1.1, "{rate} {speed} {} {}", step(&out), step(&v));
            assert!(out.chunks_exact(2).all(|f| (f[0] * 0.5 - f[1]).abs() < 1e-4));
            assert!(out[..400] == v[..400]);
        }
    }
}

fn wav(name: &str, rate: u32, v: &[f32]) -> PathBuf {
    let p = crate::tests_dir().join(name);
    let mut b = [b"RIFF".as_slice(), &(36 + v.len() as u32 * 2).to_le_bytes(), b"WAVEfmt ", &16u32.to_le_bytes(), &1u16.to_le_bytes(), &2u16.to_le_bytes(), &rate.to_le_bytes(), &(rate * 4).to_le_bytes(), &4u16.to_le_bytes(), &16u16.to_le_bytes(), b"data", &(v.len() as u32 * 2).to_le_bytes()].concat();
    b.extend(v.iter().flat_map(|s| ((s * 32767.0) as i16).to_le_bytes()));
    std::fs::write(&p, b).unwrap();
    p
}

#[test]
fn an_episode_plays_at_its_speed_and_knows_where_it_is() {
    let p = wav("nocturne-speed.wav", 44100, &voice(44100, 20.0));
    let it = |talk| Item { id: 1 << 40, talk, path: p.clone(), ..Default::default() };
    // Repeat and a crossfade are for songs. An episode ends once, when it's over.
    let mut r = rig(Some(48000), AudioSettings { between: Between::Cross, trim: true, ..Default::default() });
    r.f.act(Cmd::Repeat(Repeat::All));
    r.queue(vec![it(Some(2.0)), it(Some(2.0))], 0, Some(4.0));
    let n = r.finish().len() / 2;
    assert!((n as i64 - 48000 * 8).abs() < 480, "{n}");
    for b in &r.sh.lock().blocks { assert_eq!((b.speed, b.fmt.rate), (2.0, 48000)) }
    // Every block says where in the recording it's from.
    let (mut at, l) = (4.0, r.sh.lock().blocks.iter().map(|b| (b.at, b.data.len() / 2)).collect::<Vec<_>>());
    for (b, n) in l { assert!((b - at).abs() < 0.01, "{b} {at}"); at += n as f64 / 48000.0 * 2.0 }
    // Another speed carries on from what's been heard, not from what's ready, and stays paused if it was.
    let mut r = rig(None, AudioSettings::default());
    r.queue(vec![it(Some(1.0))], 0, Some(0.0));
    for _ in 0..200 { r.f.step() }
    { let mut q = r.sh.lock(); let b = q.blocks.pop_front().unwrap(); q.taken = (b.song, 3.0); q.playing = false; }
    r.f.act(Cmd::Speed(1.5));
    r.queue(vec![], 0, None);
    let n = r.finish().len() / 2;
    assert!((n as f64 / 44100.0 - 17.0 / 1.5).abs() < 0.01, "{n}");
    assert!(!r.sh.lock().playing);
    // At its own speed nothing's touched, and songs don't have one.
    let mut r = rig(None, AudioSettings::default());
    r.queue(vec![it(Some(1.0))], 0, Some(0.0));
    assert!(r.finish() == all(&mut Source::open(&p).unwrap()));
    r.queue(items(&["whole.wav"]), 0, Some(0.0));
    r.f.act(Cmd::Speed(2.0));
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
}

#[test]
fn mp3s_stuck_together_play_to_the_end() {
    // The first says how long it is and nothing about the others. The third is mono, and the fourth at another rate as well.
    let p = crate::tests_dir().join("nocturne-stuck.mp3");
    std::fs::write(&p, ["whole.mp3", "whole.mp3", "mono.mp3", "slow.mp3"].map(|f| std::fs::read(at(f)).unwrap()).concat()).unwrap();
    let mut s = Source::open(&p).unwrap();
    assert_eq!((s.rate, s.ch), (44100, 2));
    let whole = all(&mut s);
    let secs = whole.len() as f64 / 88200.0;
    assert!((secs - 12.0).abs() < 0.5, "{secs}");
    let loud = |v: &[f32]| (v.iter().map(|s| s * s).sum::<f32>() / v.len() as f32).sqrt();
    for t in [1.0, 4.0, 7.5, 10.5] { let i = (t * 44100.0) as usize * 2; assert!(loud(&whole[i..i + 20000]) > 0.02, "{t}") }
    for t in [1.0, 4.5, 7.0] {
        s.seek(t).unwrap();
        let got = all(&mut s);
        assert!(((whole.len() - got.len()) as f64 / 88200.0 - t).abs() < 0.1, "{t} {}", (whole.len() - got.len()) as f64 / 88200.0);
    }
    s.seek(500.0).unwrap();
    assert!(s.next().unwrap().is_none());
}

#[test]
fn a_huge_cover_doesnt_hide_the_sound() {
    // Two tags in front, one of them three megabytes, as podcasts' own covers can be.
    let tag = |n: usize| [b"ID3\x04\0\0".to_vec(), [21, 14, 7, 0].map(|b| (n >> b & 0x7f) as u8).to_vec(), vec![0x55; n]].concat();
    let p = crate::tests_dir().join("nocturne-cover.mp3");
    std::fs::write(&p, [tag(3 << 20), tag(300), std::fs::read(at("whole.mp3")).unwrap()].concat()).unwrap();
    let (mut s, mut plain) = (Source::open(&p).unwrap(), Source::open(&at("whole.mp3")).unwrap());
    assert!(all(&mut s) == all(&mut plain));
    s.seek(1.0).unwrap();
    plain.seek(1.0).unwrap();
    assert!(all(&mut s) == all(&mut plain));
}

/// cargo test --release --lib long_files -- --ignored --nocapture, with NOCTURNE_LONG set to a long file.
#[test]
#[ignore]
fn long_files_are_quick_to_jump_in() {
    let p = PathBuf::from(std::env::var("NOCTURNE_LONG").unwrap());
    let mut s = Source::open(&p).unwrap();
    for t in [10000.0, 5000.0, 60.0] { let b = std::time::Instant::now(); s.seek(t).unwrap(); s.next().unwrap(); println!("jump to {t}: {:?}", b.elapsed()) }
    s.seek(0.0).unwrap();
    let (b, mut n, mut st, mut out) = (std::time::Instant::now(), 0, super::stretch::Stretch::new(s.rate, s.ch, 1.5), 0);
    while n < 600 * s.rate as usize * s.ch { let v = s.next().unwrap().unwrap(); n += v.len(); out += v.len() }
    let plain = b.elapsed();
    let v = voice(44100, 60.0);
    let b = std::time::Instant::now();
    for c in v.chunks(2304) { out += st.push(c).len() }
    println!("ten minutes to decode: {plain:?}; a minute to speed up: {:?} ({out})", b.elapsed());
}

#[test]
fn looking_for_the_singing_leaves_the_song_as_it_is() {
    let whole = |r: &Rig| { let q = r.sh.lock(); for b in &q.blocks { assert!(b.voice.is_empty() || b.voice.len() == b.data.len(), "{} for {}", b.voice.len(), b.data.len()) } assert_eq!(q.blocks.iter().map(|b| b.data.len() / 2).sum::<usize>(), q.queued); q.blocks.iter().filter(|b| !b.voice.is_empty()).map(|b| b.voice.len() / 2).sum::<usize>() };
    // From the start, across two songs.
    let mut r = rig(None, AudioSettings::default());
    r.f.act(Cmd::Sing(true));
    r.queue(items(&["one.flac", "two.flac"]), 0, Some(0.0));
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
    assert_eq!(whole(&r), 132300);
    // Switched on once it's all ready: what's about to be heard stays, and the rest is made again.
    let mut r = rig(None, AudioSettings::default());
    r.queue(items(&["one.flac", "two.flac"]), 0, Some(0.0));
    r.finish();
    r.f.act(Cmd::Sing(true));
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
    assert_eq!(whole(&r), 132300 - (0.15 * 44100.0) as usize);
    // Leaving off lets everything go on as it was, and so does a jump.
    r.f.act(Cmd::Sing(false));
    r.f.act(Cmd::Jump(0));
    assert!(bytes(Kind::I16, &r.finish()) == raw16());
    assert_eq!(whole(&r), 0);
}

/// Songs whose singing is said to be the whole song, so taking it out has to leave nothing, if it's all in the right place.
fn choir(name: &str, songs: &[&str]) -> std::sync::Arc<super::choir::Choir> {
    let d = std::env::temp_dir().join(format!("nocturne-choir-{}-{name}", std::process::id()));
    let c = super::choir::Choir::new(d, "nowhere.exe".into());
    for s in songs { c.pretend(&at(s), &read(s)) }
    c.into()
}
fn unsung(r: &Rig) -> f32 {
    let q = r.sh.lock();
    let (mut all, mut rest) = (vec![], vec![]);
    for b in &q.blocks { assert_eq!(b.voice.len(), b.data.len()); for (d, v) in b.data.chunks(2).zip(b.voice.chunks(2)) { all.push(d[0]); rest.push(d[0] - v[0]) } }
    // Up to 16 kHz: the model never finds singing above 17.6, and the two converters differ right at the top.
    let cut = 16000.0 / q.blocks[0].fmt.rate as f64;
    let k: Vec<f32> = (-100..=100).map(|i| { let x = i as f64; (if i == 0 { 2.0 * cut } else { (std::f64::consts::TAU * cut * x).sin() / (std::f64::consts::PI * x) } * (0.5 + 0.5 * (std::f64::consts::PI * x / 101.0).cos())) as f32 }).collect();
    let power = |v: &[f32]| v.windows(k.len()).step_by(3).map(|w| w.iter().zip(&k).map(|(a, b)| a * b).sum::<f32>() as f64).map(|x| x * x).sum::<f64>();
    (10.0 * (power(&rest) / power(&all)).log10()) as f32
}

#[test]
fn known_singing_lines_up() {
    let songs = ["one.flac", "two.flac", "whole.flac", "hi.flac"];
    let c = choir("lines", &songs[..3]);
    let go = |rate: Option<u32>, set: AudioSettings, l: &[&str], from: f64, slip: bool| {
        let mut r = rig(rate, set);
        let _ = r.sh.choir.set(c.clone());
        r.f.act(Cmd::Sing(true));
        r.queue(items(l), 0, Some(from));
        if slip { for _ in 0..3 { r.f.step() } r.f.act(Cmd::Jump(1)); }
        r.finish();
        unsung(&r)
    };
    let (plain, mix) = (AudioSettings::default(), AudioSettings { between: Between::Cross, cross: 0.4, cross_album: true, cross_skip: true, ..Default::default() });
    let loud = AudioSettings { level: Level::Track, unknown: -7.0, no_clip: false, ..Default::default() };
    for (what, v) in [
        ("from the start", go(None, plain.clone(), &["whole.flac"], 0.0, false)),
        ("from between two samples", go(None, plain.clone(), &["whole.flac"], 1.2345678, false)),
        ("at 48 kHz", go(Some(48000), plain.clone(), &["whole.flac"], 0.0, false)),
        ("at 48 kHz, from the middle", go(Some(48000), plain.clone(), &["whole.flac"], 1.2345678, false)),
        ("at 96 kHz", go(Some(96000), plain.clone(), &["whole.flac"], 0.7, false)),
        ("one song into the next", go(None, plain.clone(), &["one.flac", "two.flac"], 0.0, false)),
        ("one into the next at 48 kHz", go(Some(48000), plain.clone(), &["one.flac", "two.flac"], 0.0, false)),
        ("evened out", go(Some(48000), loud, &["whole.flac"], 0.3, false)),
        ("crossfaded", go(None, mix.clone(), &["one.flac", "two.flac"], 0.0, false)),
        ("crossfaded at 48 kHz", go(Some(48000), mix.clone(), &["one.flac", "two.flac"], 0.0, false)),
        ("skipped into", go(None, mix, &["one.flac", "two.flac"], 0.0, true)),
    ] { println!("{what}: {v:.0} dB"); assert!(v < -55.0, "{what}: {v}") }
    assert!(c.helping().is_none(), "finished songs don't need any help");
}

#[test]
fn nothing_is_touched_while_karaoke_is_off() {
    let c = choir("off", &["one.flac", "two.flac"]);
    for rate in [None, Some(48000)] {
        let play = |with: bool, before: bool| {
            let mut r = rig(rate, AudioSettings::default());
            if with { let _ = r.sh.choir.set(c.clone()); }
            if before { r.f.act(Cmd::Sing(true)); r.f.act(Cmd::Sing(false)); }
            r.queue(items(&["one.flac", "two.flac"]), 0, Some(0.0));
            let v = r.finish();
            assert!(r.sh.lock().blocks.iter().all(|b| b.voice.is_empty()));
            assert!(c.helping().is_none());
            v
        };
        let was = play(false, false);
        assert!(play(true, false) == was && play(true, true) == was);
        if rate.is_none() { assert!(bytes(Kind::I16, &was) == raw16()) }
    }
}

// ---- mixing one song into the next
/// A made-up song: kick, snare, hat, a bass line and chords, with a thin first and last few bars. The drums are only on one side, so two songs
/// can be told apart when they're heard together.
struct Tune { bpm: f64, bars: usize, thin: usize, root: f64, side: usize, /** Seconds before the first beat. */ from: f64, /** How far beats land from where they should. */ sloppy: f64 }
impl Tune {
    fn beat(&self, i: usize) -> f64 { let wobble = ((i * 7919 % 13) as f64 / 6.0 - 1.0) * self.sloppy; self.from + i as f64 * 60.0 / self.bpm + wobble }
    fn secs(&self) -> f64 { self.beat(self.bars * 4) + 1.0 }
    fn save(&self, name: &str, rate: f64) -> Item {
        let n = (self.secs() * rate) as usize;
        let mut v = vec![0f32; n * 2];
        let tau = std::f64::consts::TAU;
        let mut add = |at: f64, long: f64, side: Option<usize>, f: &dyn Fn(f64) -> f64| {
            let k = (at * rate).ceil().max(0.0) as usize;
            for i in k..(k + (long * rate) as usize).min(n) { let x = f(i as f64 / rate - at) as f32; for c in 0..2 { if side.is_none_or(|s| s == c) { v[i * 2 + c] += x } } }
        };
        let gap = 60.0 / self.bpm;
        for i in 0..self.bars * 4 {
            let (t, bar) = (self.beat(i), i / 4);
            let full = bar >= self.thin && bar + self.thin < self.bars;
            let noise = |t: f64| ((t * 91234.5).sin() * 43758.5453).fract();
            if i % 2 == 0 { add(t, 0.18, Some(self.side), &|t| 0.5 * (tau * (50.0 * t + 2.2 * (1.0 - (-t * 45.0).exp()))).sin() * (-t * 16.0).exp()) }
            else if full { add(t, 0.12, Some(self.side), &|t| 0.22 * noise(t) * (-t * 32.0).exp()) }
            if full { for h in 0..2 { add(t + h as f64 * gap / 2.0, 0.03, Some(self.side), &|t| 0.05 * noise(t) * (-t * 160.0).exp()) } }
            let step = [0.0, 5.0, 7.0, 3.0][bar / 2 % 4];
            let hz = self.root * 2f64.powf(step / 12.0);
            if self.root == 0.0 { continue }
            if full && i % 2 == 1 { add(t, gap * 0.8, None, &|t| 0.12 * (tau * hz / 2.0 * t).sin() * (t * 200.0).min(1.0) * (-t * 3.0).exp()) }
            if i % 4 == 0 { for x in [0.0, 4.0, 7.0] { add(t, gap * 4.0, None, &|t| 0.03 * (tau * hz * 2.0 * 2f64.powf(x / 12.0) * t).sin() * (t * 20.0).min(1.0) * ((gap * 4.0 - t) * 20.0).clamp(0.0, 1.0)) } }
        }
        let p = crate::tests_dir().join(format!("nocturne-{}-{name}.wav", std::process::id()));
        write(&p, &v);
        if rate != 48000.0 { let mut b = std::fs::read(&p).unwrap(); b[24..28].copy_from_slice(&(rate as u32).to_le_bytes()); b[28..32].copy_from_slice(&(rate as u32 * 8).to_le_bytes()); std::fs::write(&p, b).unwrap() }
        Item { path: p, secs: self.secs(), ..Default::default() }
    }
}
fn tune(bpm: f64, side: usize) -> Tune { Tune { bpm, bars: 32, thin: 8, root: 220.0, side, from: 0.35, sloppy: 0.0 } }
fn heard(p: &Path) -> super::blend::Heard {
    let mut s = Source::open(p).unwrap();
    let mut e = super::ears::Ears::new(s.rate, s.ch);
    while let Some(b) = s.next().unwrap() { e.push(&b) }
    let r = e.finish(Some(-14.0), false, None, "");
    super::blend::Heard { score: r.score, key: r.key }
}
/// Two songs one after the other, with everything there to mix them, and how often a song was listened to for it.
fn pair(rate: Option<u32>, set: AudioSettings, l: &[Item]) -> (Rig, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
    let mut l = l.to_vec();
    for (i, x) in l.iter_mut().enumerate() { (x.id, x.album) = (i as i64 + 1, i as i64 + 1) }
    let (paths, n): (Vec<_>, std::sync::Arc<std::sync::atomic::AtomicUsize>) = (l.iter().map(|x| x.path.clone()).collect(), Default::default());
    let n2 = n.clone();
    let mut r = rig(rate, set);
    let _ = r.sh.blend.set(super::blend::Blend::new(move |id| { n2.fetch_add(1, std::sync::atomic::Ordering::SeqCst); Some(heard(&paths[id as usize - 1])) }, |_, _, _, _| None).into());
    r.queue(l, 0, Some(0.0));
    (r, n)
}
fn settle(r: &mut Rig) { r.f.step(); while !r.sh.blend.get().unwrap().settled() { std::thread::sleep(std::time::Duration::from_millis(5)) } }
fn mixing() -> AudioSettings { AudioSettings { between: Between::Mix, ..Default::default() } }
/// When each kick on one side starts, in seconds. Only for songs of nothing but drums, so there's only one of them on each side.
fn hits(v: &[f32], side: usize, rate: f64) -> Vec<f64> {
    let (mut l, mut last) = (vec![], -1.0);
    for (i, f) in v.chunks_exact(2).enumerate() { let t = i as f64 / rate; if f[side].abs() > 0.03 { if t - last > 0.1 { l.push(t) } last = t } }
    l
}

#[test]
fn mixed_songs_are_on_the_beat() {
    for (x, y, sloppy, rate, len) in [(120.0, 124.0, 0.0, None, Length::Auto), (124.0, 118.0, 0.0, Some(44100), Length::Long), (92.0, 90.0, 0.008, None, Length::Short), (87.0, 174.0, 0.0, None, Length::Auto)] {
        let (a, b) = (Tune { sloppy, root: 0.0, ..tune(x, 0) }, Tune { sloppy, root: 0.0, from: 0.61, ..tune(y, 1) });
        let l = [a.save(&format!("beat{x}a"), 48000.0), b.save(&format!("beat{y}b"), 48000.0)];
        let (ha, hb) = (heard(&l[0].path), heard(&l[1].path));
        let p = super::blend::plan(&ha, l[0].secs, &hb, l[1].secs, len).expect("they fit");
        let (mut r, _) = pair(rate, AudioSettings { mix: len, ..mixing() }, &l);
        settle(&mut r);
        let m = r.sh.blend.get().unwrap().ready().expect("mixed");
        // Each song alone, warped the same way, tells when its own hits come.
        let hz = m.want.out.rate as f64;
        let over = &m.data[m.lead * 2..];
        let secs = m.marks.last().unwrap().0 as f64 / hz - m.lead as f64 / hz;
        println!("{x} into {y}: {} beats over {secs:.1} s, from {:.2} to {:.2}, out at {:.2} of {:.2}, in at {:.2}, keys {:?} {:?}", p.beats, m.from, m.to, p.a, l[0].secs, p.b, ha.key, hb.key);
        let both = [hits(over, 0, hz), hits(over, 1, hz)];
        // Every kick of the first that has one of the second near it. Near is a fifth of a beat, so a miss would show.
        let gaps: Vec<f64> = both[0].iter().filter(|t| **t < secs * 0.8).filter_map(|t| both[1].iter().map(|u| u - t).min_by(|p, q| p.abs().total_cmp(&q.abs()))).filter(|g| g.abs() < 0.12).collect();
        let worst = gaps.iter().map(|g| g.abs()).fold(0.0, f64::max);
        let heard: Vec<_> = both.iter().map(|l| l.iter().map(|t| format!("{t:.3}")).collect::<Vec<_>>().join(" ")).collect();
        println!("  {}\n  {}", heard[0], heard[1]);
        println!("  {} pairs, at most {:.1} ms apart, {:.1} on average", gaps.len(), worst * 1000.0, gaps.iter().sum::<f64>() / gaps.len().max(1) as f64 * 1000.0);
        assert!(gaps.len() >= 2 && worst < 0.006 + sloppy * 2.0, "{gaps:?} {both:?}");
    }
}

#[test]
fn nothing_outside_a_mix_is_touched() {
    let l = [tune(120.0, 0).save("edgea", 48000.0), Tune { root: 246.9, ..tune(123.0, 1) }.save("edgeb", 48000.0)];
    let raw: Vec<Vec<f32>> = l.iter().map(|x| all(&mut Source::open(&x.path).unwrap())).collect();
    let (mut r, n) = pair(None, mixing(), &l);
    settle(&mut r);
    let m = r.sh.blend.get().unwrap().ready().unwrap();
    let v = r.finish();
    let (from, to) = ((m.from * 48000.0).round() as usize * 2, (m.to * 48000.0).round() as usize * 2);
    assert_eq!(v.len(), from + m.data.len() + raw[1].len() - to);
    // The same numbers, not just close. In front of the overlap as well, and from its last beat on.
    assert!(v[..from + m.lead * 2] == raw[0][..from + m.lead * 2]);
    assert!(v[from + m.data.len()..] == raw[1][to..]);
    let done = m.marks.last().unwrap();
    let (i, at) = (from + done.0 * 2, (done.1 * 48000.0).round() as usize * 2);
    assert!(v[i..i + 200] == raw[1][at..at + 200]);
    // No click anywhere: nothing jumps by more than it does in the songs themselves.
    let jump = |v: &[f32]| v.windows(3).step_by(2).map(|w| (w[2] - w[0]).abs()).fold(0.0, f32::max);
    assert!(jump(&v) <= jump(&raw[0]).max(jump(&raw[1])) * 1.3);
    assert!(v.iter().all(|s| s.abs() <= 1.0));
    // The second song's said to be on from the overlap, and its time runs on into the rest without a step.
    let q = r.sh.lock();
    let mine: Vec<_> = q.blocks.iter().filter(|b| b.song == 2).collect();
    assert!((mine[0].at - m.marks[0].1).abs() < 1e-9);
    for w in mine.windows(2) { let end = w[0].at + (w[0].data.len() / 2) as f64 / 48000.0 * w[0].speed; assert!((end - w[1].at).abs() < 5e-4, "{end} {}", w[1].at) }
    assert_eq!(n.load(std::sync::atomic::Ordering::SeqCst), 2);
}

#[test]
fn mixing_at_another_rate_has_no_seam() {
    let l = [tune(120.0, 0).save("ratea", 44100.0), tune(122.0, 1).save("rateb", 44100.0)];
    let alone = |i: usize| { let mut r = rig(Some(48000), AudioSettings::default()); r.queue(vec![l[i].clone()], 0, Some(0.0)); r.finish() };
    let (a, b) = (alone(0), alone(1));
    let (mut r, _) = pair(Some(48000), mixing(), &l);
    settle(&mut r);
    let m = r.sh.blend.get().unwrap().ready().unwrap();
    let v = r.finish();
    let (from, to) = ((m.from * 48000.0).round() as usize * 2, (m.to * 48000.0).round() as usize * 2);
    let off = |x: &[f32], y: &[f32]| x.iter().zip(y).map(|(x, y)| (x - y).abs()).fold(0.0, f32::max);
    assert!(v[..from] == a[..from]);
    let (x, y) = (off(&v[from..from + m.lead * 2], &a[from..]), off(&v[from + m.data.len() - 400..], &b[to - 400..]));
    println!("off by at most {x} and {y}");
    assert!(x < 1e-3 && y < 1e-3);
}

#[test]
fn with_mixing_off_not_a_sample_changes() {
    let l = [tune(120.0, 0).save("offa", 48000.0), tune(124.0, 1).save("offb", 48000.0)];
    for between in [Between::Straight, Between::Cross, Between::Gap] {
        let set = AudioSettings { between, ..Default::default() };
        let (mut r, n) = pair(None, set.clone(), &l);
        let with = r.finish();
        let mut r = rig(None, set);
        let mut l = l.to_vec();
        for (i, x) in l.iter_mut().enumerate() { (x.id, x.album) = (i as i64 + 1, i as i64 + 1) }
        r.queue(l, 0, Some(0.0));
        assert!(r.finish() == with);
        assert_eq!(n.load(std::sync::atomic::Ordering::SeqCst), 0, "nobody listens for it either");
    }
}

#[test]
fn songs_that_dont_fit_are_crossfaded() {
    let cross = AudioSettings { between: Between::Cross, cross: 3.0, ..Default::default() };
    let slow = tune(100.0, 1).save("fitb", 48000.0);
    let hum = Item { secs: 40.0, ..flat("fitc", &[(40.0, 0.2)]) };
    let one = tune(120.0, 0).save("fita", 48000.0);
    for l in [[one.clone(), slow], [one.clone(), hum.clone()], [hum, one]] {
        let (mut r, _) = pair(None, AudioSettings { between: Between::Mix, ..cross.clone() }, &l);
        settle(&mut r);
        assert!(r.sh.blend.get().unwrap().ready().is_none());
        let v = r.finish();
        let (mut r, _) = pair(None, cross.clone(), &l);
        assert!(r.finish() == v);
    }
}

#[test]
fn changing_your_mind_about_a_mix() {
    let l = [tune(120.0, 0).save("minda", 48000.0), tune(124.0, 1).save("mindb", 48000.0), tune(122.0, 1).save("mindc", 48000.0)];
    let one = all(&mut Source::open(&l[0].path).unwrap());
    // Told to stop after this song, it plays to its very end.
    let (mut r, _) = pair(None, mixing(), &l[..2]);
    settle(&mut r);
    r.f.act(Cmd::Last(true));
    assert!(r.finish() == one);
    // Another song comes next now, so that's the one that's mixed in.
    let (mut r, _) = pair(None, mixing(), &l);
    settle(&mut r);
    assert_eq!(r.sh.blend.get().unwrap().ready().unwrap().want.b.id, 2);
    let mut other: Vec<Item> = [0, 2].map(|i| l[i].clone()).to_vec();
    (other[0].id, other[0].album, other[1].id, other[1].album) = (1, 1, 3, 3);
    r.f.act(Cmd::Queue { items: other, i: 0, at: None, play: true });
    settle(&mut r);
    assert_eq!(r.sh.blend.get().unwrap().ready().unwrap().want.b.id, 3);
    // Past the place where they'd meet, this song goes on to its end and is faded out there.
    r.f.act(Cmd::Seek(l[0].secs - 7.0));
    let n = r.finish().len() / 2;
    assert!((n as f64 / 48000.0 - (7.0 + l[2].secs - 5.0)).abs() < 0.02, "{n}");
    // Songs of one album are left as they were made.
    let mut same = l[..2].to_vec();
    for x in &mut same { x.album = 4 }
    (same[0].id, same[1].id) = (1, 2);
    r.queue(same, 0, Some(0.0));
    let both = r.finish();
    assert!(both[..one.len()] == one[..]);
    assert_eq!(both.len(), one.len() + all(&mut Source::open(&l[1].path).unwrap()).len());
}

/// Somebody holding a note: between these seconds, on one side only.
fn singer(name: &str, side: usize, secs: f64, l: &[(f64, f64)]) -> (Item, Vec<f32>) {
    let v: Vec<f32> = (0..(secs * 44100.0) as usize * 2).map(|i| { let t = (i / 2) as f64 / 44100.0; if i % 2 == side && l.iter().any(|p| t >= p.0 && t < p.1) { 0.3 * (t * 2000.0).sin() as f32 } else { 0.0 } }).collect();
    let p = crate::tests_dir().join(format!("nocturne-{}-{name}.wav", std::process::id()));
    write(&p, &v);
    let mut b = std::fs::read(&p).unwrap();
    b[24..28].copy_from_slice(&44100u32.to_le_bytes()); b[28..32].copy_from_slice(&352800u32.to_le_bytes());
    std::fs::write(&p, b).unwrap();
    (Item { path: p, secs, ..Default::default() }, v)
}
fn want(a: &Item, b: &Item, rate: u32) -> super::blend::Want { super::blend::Want { a: super::blend::Side::of(a, 0.8), b: super::blend::Side::of(b, 1.2), out: OutFormat { rate, ch: 2, kind: Kind::F32, exclusive: false }, length: Length::Auto, hand: true, sing: false } }

#[test]
fn one_singer_stops_before_the_next_begins() {
    use super::blend::{Plan, mix};
    // They meet for 8 seconds, from 20 in the first song and from 4 in the second. The first has a breath at 23.6.
    let p = Plan { a: 20.0, b: 4.0, ga: 0.5, gb: 0.5, beats: 16 };
    let (a, va) = singer("singa", 0, 40.0, &[(10.0, 23.6), (24.0, 35.0)]);
    let (b, vb) = singer("singb", 1, 40.0, &[(3.0, 30.0)]);
    let part = |v: &[f32], from: f64| v[(from * 44100.0).round() as usize * 2..((from + 10.0) * 44100.0).round() as usize * 2].to_vec();
    for rate in [44100, 48000, 96000] {
        let w = want(&a, &b, rate);
        let m = mix(&w, p, Some([&part(&va, 19.0), &part(&vb, 3.0)])).unwrap();
        let t = m.hand.expect("handed over");
        assert!((t - 3.7).abs() < 0.3, "{t}");
        let at = |s: f64| (m.lead + (s * rate as f64) as usize) * 2;
        let loud = |from: f64, to: f64, side: usize| m.data[at(from)..at(to)].iter().skip(side).step_by(2).fold(0f32, |m, s| m.max(s.abs()));
        // Both of them there, but never at once.
        println!("{rate}: at {t:.2}, first {:.4} then {:.5}, second {:.5} then {:.4}", loud(0.0, t - 0.2, 0), loud(t + 0.02, 7.9, 0), loud(0.0, t - 0.02, 1), loud(t + 0.2, 7.9, 1));
        assert!(loud(0.0, t - 0.2, 0) > 0.15 && loud(t + 0.2, 7.9, 1) > 0.2);
        assert!(loud(t + 0.02, 7.9, 0) < 0.002 && loud(0.0, t - 0.02, 1) < 0.002);
        // Both ends are the same as ever.
        let plain = mix(&w, p, None).unwrap();
        assert_eq!((m.from, m.to, m.lead, m.data.len()), (plain.from, plain.to, plain.lead, plain.data.len()));
        let end = m.marks.last().unwrap().0 * 2;
        assert!(m.data[..m.lead * 2] == plain.data[..m.lead * 2] && m.data[end..] == plain.data[end..]);
    }
}

#[test]
fn singers_who_take_turns_are_left_alone() {
    use super::blend::{Plan, mix};
    let p = Plan { a: 20.0, b: 4.0, ga: 0.5, gb: 0.5, beats: 16 };
    for (k, (x, y)) in [((10.0, 23.0), (9.0, 30.0)), ((10.0, 35.0), (20.0, 30.0)), ((1.0, 5.0), (3.0, 30.0))].into_iter().enumerate() {
        let ((a, va), (b, vb)) = (singer(&format!("turn{k}a"), 0, 40.0, &[x]), singer(&format!("turn{k}b"), 1, 40.0, &[y]));
        let w = want(&a, &b, 44100);
        let part = |v: &[f32], from: usize| v[from * 88200..(from + 10) * 88200].to_vec();
        let m = mix(&w, p, Some([&part(&va, 19), &part(&vb, 3)])).unwrap();
        assert!(m.hand.is_none() && m.data == mix(&w, p, None).unwrap().data, "{k}");
    }
}

#[test]
fn a_late_or_missing_handoff_is_a_plain_mix() {
    use super::blend::{Blend, Side};
    use std::sync::{Arc, atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst}};
    let l = [tune(120.0, 0).save("latea", 48000.0), tune(124.0, 1).save("lateb", 48000.0)];
    let (hang, asked, paths) = (Arc::new(AtomicBool::new(true)), Arc::new(AtomicUsize::new(0)), [l[0].path.clone(), l[1].path.clone()]);
    let (h, n) = (hang.clone(), asked.clone());
    let b = Arc::new(Blend::new(move |id| Some(heard(&paths[id as usize])), move |_, from, to, go| {
        n.fetch_add(1, SeqCst);
        // As long as it takes, until nobody wants it anymore.
        while h.load(SeqCst) { if !go() { return None } std::thread::sleep(std::time::Duration::from_millis(2)) }
        // Both sing all the time.
        Some((0..((to - from) * 44100.0).round() as usize * 2).map(|i| 0.1 * ((i / 2) as f32 * 0.1).sin()).collect())
    }));
    let until = |f: &dyn Fn() -> bool| { let t = std::time::Instant::now(); while !f() { assert!(t.elapsed().as_secs() < 30); std::thread::sleep(std::time::Duration::from_millis(2)) } };
    let mut w = want(&l[0], &l[1], 48000);
    (w.a, w.b) = (Side { id: 0, ..w.a }, Side { id: 1, ..w.b });
    b.want(Some(w.clone()));
    // The plain one's there while the singing's still being looked for.
    until(&|| b.ready().is_some() && asked.load(SeqCst) == 1);
    assert!(b.ready().unwrap().hand.is_none());
    // Something else comes next after all.
    b.want(None);
    until(&|| b.settled());
    assert!(b.ready().is_none());
    hang.store(false, SeqCst);
    b.want(Some(w.clone()));
    until(&|| b.settled());
    assert!(b.ready().unwrap().hand.is_some());
    // Switched off, nobody's asked.
    let n = asked.load(SeqCst);
    b.want(Some(super::blend::Want { hand: false, ..w }));
    until(&|| b.settled());
    assert!(b.ready().unwrap().hand.is_none() && asked.load(SeqCst) == n);
}

/// Two songs that are mixed while karaoke's on, or not.
fn karaoke(rate: Option<u32>, set: AudioSettings, l: &[Item], c: Option<std::sync::Arc<super::choir::Choir>>, on: bool) -> Rig {
    let mut l = l.to_vec();
    for (i, x) in l.iter_mut().enumerate() { (x.id, x.album) = (i as i64 + 1, i as i64 + 1) }
    let paths: Vec<_> = l.iter().map(|x| x.path.clone()).collect();
    let mut r = rig(rate, set);
    if let Some(c) = &c { let _ = r.sh.choir.set(c.clone()); }
    let _ = r.sh.blend.set(super::blend::Blend::new(move |id| Some(heard(&paths[id as usize - 1])), move |p, from, to, go| c.as_ref()?.part(p, from, to, go)).into());
    if on { r.f.act(Cmd::Sing(true)) }
    r.queue(l, 0, Some(0.0));
    settle(&mut r);
    r
}
#[test]
fn karaoke_goes_on_through_a_mix() {
    let l = [tune(120.0, 0).save("kara", 44100.0), tune(124.0, 1).save("karb", 44100.0)];
    let names: Vec<_> = l.iter().map(|x| x.path.to_str().unwrap()).collect();
    let c = choir("mix", &names);
    let loud = AudioSettings { level: Level::Track, unknown: -7.0, no_clip: false, ..mixing() };
    for (what, rate, set) in [("plain", None, mixing()), ("at 48 kHz", Some(48000), mixing()), ("at 96 kHz", Some(96000), mixing()), ("evened out", Some(48000), loud), ("handed over", None, AudioSettings { hand: true, ..mixing() })] {
        let mut r = karaoke(rate, set.clone(), &l, Some(c.clone()), true);
        let m = r.sh.blend.get().unwrap().ready().expect("mixed");
        assert_eq!(m.voice.len(), m.data.len() - m.lead * 2);
        assert_eq!(m.hand.is_some(), set.hand);
        let v = r.finish();
        // All of it's sung, so there's nothing left without the singing. In the overlap alone as well.
        let left = unsung(&r);
        let over: Vec<(f32, f32)> = m.data[m.lead * 2..].iter().zip(&m.voice).map(|(d, v)| (*d, d - v)).collect();
        let power = |f: fn(&(f32, f32)) -> f32| over.iter().map(|x| (f(x) as f64).powi(2)).sum::<f64>();
        println!("{what}: {left:.0} dB, {:.0} in the overlap", 10.0 * (power(|x| x.1) / power(|x| x.0)).log10());
        assert!(left < -55.0, "{what}: {left}");
        // The music's the same as without karaoke, to the sample.
        let mut r = karaoke(rate, set, &l, Some(c.clone()), false);
        assert!(r.finish() == v, "{what}");
        assert!(r.sh.lock().blocks.iter().all(|b| b.voice.is_empty()));
    }
    // Switched off again before they meet, it's still the same mix, and nothing's looked for in it.
    let mut r = karaoke(None, mixing(), &l, Some(c.clone()), true);
    let m = r.sh.blend.get().unwrap().ready().unwrap();
    r.f.act(Cmd::Sing(false));
    r.f.step();
    assert!(std::sync::Arc::ptr_eq(&m, &r.sh.blend.get().unwrap().ready().unwrap()));
    r.finish();
    assert!(r.sh.lock().blocks.iter().filter(|b| b.song == 2).all(|b| b.voice.is_empty()));
}
/// With the real model and its helper: NOCTURNE_CHOIR is a folder with a copy of the model, and NOCTURNE_EXE the app.
#[test]
#[ignore]
fn karaoke_hears_a_mix_for_real() {
    let get = |k: &str| PathBuf::from(std::env::var(k).unwrap());
    let l = [tune(120.0, 0).save("reala", 44100.0), tune(124.0, 1).save("realb", 44100.0)];
    let c = std::sync::Arc::new(super::choir::Choir::new(get("NOCTURNE_CHOIR"), get("NOCTURNE_EXE")));
    let t = std::time::Instant::now();
    let r = karaoke(None, mixing(), &l, Some(c.clone()), true);
    let m = r.sh.blend.get().unwrap().ready().expect("the singing came");
    println!("mixed {:.1} s after it started, {} of voice for {} of sound", t.elapsed().as_secs_f64(), m.voice.len(), m.data.len());
    assert_eq!(m.voice.len(), m.data.len() - m.lead * 2);
    // It came from karaoke's own helper, which has been through that part of both.
    let (a, b) = ((m.from * 44100.0) as i64, (m.to * 44100.0) as i64);
    assert!(c.ready(&l[0].path).iter().any(|r| r.0 <= a && a < r.1) && c.ready(&l[1].path).iter().any(|r| r.0 < b && b <= r.1));
}
#[test]
fn karaoke_without_the_model_still_mixes() {
    let l = [tune(120.0, 0).save("nomoda", 48000.0), tune(124.0, 1).save("nomodb", 48000.0)];
    let mut r = karaoke(None, mixing(), &l, None, true);
    assert!(r.sh.blend.get().unwrap().ready().is_some());
    let v = r.finish();
    // Guessed all the way through, in the right order.
    assert!(r.sh.lock().blocks.iter().all(|b| b.voice.len() == b.data.len()));
    assert!(karaoke(None, mixing(), &l, None, false).finish() == v);
}
#[test]
fn a_mix_nobody_knows_the_singing_of_is_a_crossfade() {
    let l = [tune(120.0, 0).save("nosheeta", 48000.0), tune(124.0, 1).save("nosheetb", 48000.0)];
    // The model's there, but the helper won't start.
    let c = choir("nosheet", &["one.flac"]);
    let mut r = karaoke(None, mixing(), &l, Some(c.clone()), true);
    assert!(r.sh.blend.get().unwrap().ready().is_none());
    let v = r.finish();
    assert!(karaoke(None, AudioSettings { between: Between::Cross, ..Default::default() }, &l, Some(c), false).finish() == v);
}

/// How strong one pitch is in a sound, and which pitch near another is strongest.
fn tone_at(v: &[f32], side: usize, rate: f64, hz: f64) -> f64 {
    let n = v.len() / 2;
    let (mut re, mut im) = (0.0, 0.0);
    for i in 0..n { let w = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / n as f64).cos(); let p = std::f64::consts::TAU * hz * i as f64 / rate; re += v[i * 2 + side] as f64 * w * p.cos(); im += v[i * 2 + side] as f64 * w * p.sin() }
    (re * re + im * im).sqrt() * 4.0 / n as f64
}
fn pitch_near(v: &[f32], side: usize, rate: f64, hz: f64) -> f64 { (-60..=60).map(|k| hz * 2f64.powf(k as f64 / 360.0)).max_by(|a, b| tone_at(v, side, rate, *a).total_cmp(&tone_at(v, side, rate, *b))).unwrap() }

#[test]
fn a_man_still_sounds_like_one_after_a_handoff() {
    use super::blend::{Plan, mix};
    // Low voices, one on each side: 110 and 120 Hz with everything above. The first stops early, so the second's on long before the middle.
    let song = |name: &str, side: usize, hz: f64, from: f64, to: f64, wave: f64| {
        let v: Vec<f32> = (0..40 * 88200).map(|i| { let t = (i / 2) as f64 / 44100.0; if i % 2 == side && t >= from && t < to { (1..20).map(|k| 0.12 / k as f64 * (std::f64::consts::TAU * hz * k as f64 * (t + wave * (t * 34.0).sin()) + (k * k) as f64).sin()).sum::<f64>() as f32 } else { 0.0 } }).collect();
        let (i, _) = singer(name, side, 40.0, &[]);
        let mut b = std::fs::read(&i.path).unwrap();
        let head = b.len() - v.len() * 4;
        b.truncate(head);
        b.extend(v.iter().flat_map(|s| s.to_le_bytes()));
        std::fs::write(&i.path, b).unwrap();
        i
    };
    let (a, b) = (song("mana", 0, 110.0, 10.0, 22.5, 0.0), song("manb", 1, 120.0, 1.0, 35.0, 0.0));
    // As far apart as they may be, both ways.
    for (ga, gb) in [(0.5, 0.529), (0.529, 0.5)] {
        let p = Plan { a: 20.0, b: 4.0, ga, gb, beats: 16 };
        let w = want(&a, &b, 48000);
        let [x, y] = p.reads();
        let m = mix(&w, p, Some([&super::choir::everything(&a.path, x.0, x.1), &super::choir::everything(&b.path, y.0, y.1)])).unwrap();
        let t = m.hand.unwrap();
        let cut = |from: f64, to: f64| &m.data[(m.lead + (from * 48000.0) as usize) * 2..(m.lead + (to * 48000.0) as usize) * 2];
        for (name, side, hz, from) in [("first", 0, 110.0, t - 0.7), ("second", 1, 120.0, t + 0.2)] {
            let c = cut(from, from + 0.5);
            let at = pitch_near(c, side, 48000.0, hz * 4.0) / 4.0;
            // Against the tone two octaves up, which the bass has nothing to do with. It's a quarter as strong.
            let low = 20.0 * (tone_at(c, side, 48000.0, at) / tone_at(c, side, 48000.0, at * 4.0) / 4.0).log10();
            println!("{ga} into {gb}, at {t:.2} s: the {name} voice is {:+.2} semitones off, and its lowest tone {low:+.1} dB", 12.0 * (at / hz).log2());
            assert!((12.0 * (at / hz).log2()).abs() < 0.1 && low.abs() < 1.5);
        }
    }
    // With a waver in it there's nothing to go over to that's quite the same. It still doesn't click, there or where the song goes on by itself.
    let b = song("manc", 1, 120.0, 1.0, 35.0, 0.0006);
    let raw = all(&mut Source::open(&b.path).unwrap());
    let jump = |v: &[f32]| v.chunks_exact(2).map(|f| f[1]).collect::<Vec<_>>().windows(3).map(|w| (w[2] - 2.0 * w[1] + w[0]).abs()).fold(0.0, f32::max);
    for (ga, gb) in [(0.5, 0.529), (0.529, 0.5)] {
        let p = Plan { a: 20.0, b: 4.0, ga, gb, beats: 16 };
        let w = want(&a, &b, 44100);
        let [x, y] = p.reads();
        let m = mix(&w, p, Some([&super::choir::everything(&a.path, x.0, x.1), &super::choir::everything(&b.path, y.0, y.1)])).unwrap();
        let after = (m.to * 44100.0).round() as usize * 2;
        let long = [m.data.clone(), raw[after..after + 2000].iter().map(|s| s * 1.2).collect()].concat();
        let (now, was) = (jump(&long), jump(&raw[4 * 88200..12 * 88200]) * 1.2);
        println!("sharpest corner {now:.4}, in the song itself {was:.4}");
        assert!(now < was * 1.15);
    }
}

/// How much of a song is left, against how loud it was, once everything in it is taken out as if it were sung. The first is gone after the
/// handoff and the second isn't there before it, so all that's left is what didn't line up.
fn left_over(a: &Item, b: &Item, rate: u32, at: [f64; 2], gaps: [f64; 2]) -> [f64; 2] {
    use super::blend::{Plan, mix};
    let p = Plan { a: at[0], b: at[1], ga: gaps[0], gb: gaps[1], beats: 16 };
    let w = want(a, b, rate);
    let [x, y] = p.reads();
    let m = mix(&w, p, Some([&super::choir::everything(&a.path, x.0, x.1), &super::choir::everything(&b.path, y.0, y.1)])).unwrap();
    let plain = mix(&w, p, None).unwrap();
    let t = m.hand.expect("handed over");
    let power = |v: &[f32], from: f64, to: f64, side: usize| v[(m.lead + (from * rate as f64) as usize) * 2..(m.lead + (to * rate as f64) as usize) * 2].iter().skip(side).step_by(2).map(|s| (s * s) as f64).sum::<f64>() + 1e-9;
    [(t + 0.05, t + 1.5, 0), (t - 1.5, t - 0.05, 1)].map(|(from, to, side)| 10.0 * (power(&m.data, from, to, side) / power(&plain.data, from, to, side)).log10())
}

/// The songs are NOCTURNE_FILES, any kinds. Each one has its first song on the left, and x-b.* its second on the right.
#[test]
#[ignore]
fn left_over_in_files() {
    let dir = PathBuf::from(std::env::var("NOCTURNE_FILES").unwrap());
    let mut l: Vec<PathBuf> = std::fs::read_dir(dir).unwrap().flatten().map(|e| e.path()).filter(|p| p.file_stem().unwrap().to_str().unwrap().ends_with("-a")).collect();
    l.sort();
    for p in l {
        let q = p.with_file_name(p.file_name().unwrap().to_str().unwrap().replace("-a.", "-b."));
        let [a, b] = [&p, &q].map(|p| Item { path: p.clone(), secs: 40.0, ..Default::default() });
        for rate in [44100, 48000, 96000] {
            for (at, gaps) in [([20.0, 4.0], [0.5, 0.5]), ([20.13, 4.27], [0.5, 0.52]), ([20.0, 0.4], [0.5, 0.5])] {
                let [x, y] = left_over(&a, &b, rate, at, gaps);
                println!("{:<16} out {rate} {at:?} {gaps:?}: {x:6.1} dB, {y:6.1} dB{}", p.file_name().unwrap().to_str().unwrap(), if x.max(y) > -30.0 { "   <<<" } else { "" });
            }
        }
    }
}

/// With the real model and helper: NOCTURNE_SONG and NOCTURNE_NEXT are two songs, with singing over music. Says how long it takes, and writes
/// the overlap to NOCTURNE_OUT plainly and handed over, with every second of what's found.
#[test]
#[ignore]
fn a_real_handoff() {
    use super::blend::{Plan, mix};
    let get = |k: &str| PathBuf::from(std::env::var(k).unwrap());
    let c = super::choir::Choir::new(get("NOCTURNE_CHOIR"), get("NOCTURNE_EXE"));
    let l = ["NOCTURNE_SONG", "NOCTURNE_NEXT"].map(|k| { let path = get(k); let mut s = Source::open(&path).unwrap(); let n = all(&mut s).len() as f64 / s.ch as f64 / s.rate as f64; Item { path, secs: n, ..Default::default() } });
    let p = Plan { a: 11.0, b: 4.0, ga: 0.5, gb: 0.5, beats: 16 };
    let t = std::time::Instant::now();
    let [one, two] = [(&l[0], 10.0, 20.0), (&l[1], 3.0, 13.0)].map(|(i, from, to)| c.part(&i.path, from, to, &|| true).expect("found"));
    println!("found in {:.1} s", t.elapsed().as_secs_f64());
    for v in [&one, &two] { println!("{:?}", v.chunks(88200).map(|c| (c.iter().map(|s| s * s).sum::<f32>() / c.len() as f32).sqrt()).collect::<Vec<_>>()) }
    let t = std::time::Instant::now();
    assert!(c.part(&l[0].path, 0.0, 20.0, &|| t.elapsed().as_millis() < 300).is_none());
    let w = super::blend::Want { a: super::blend::Side::of(&l[0], 1.0), b: super::blend::Side::of(&l[1], 1.0), ..want(&l[0], &l[1], 44100) };
    for (m, name) in [(mix(&w, p, None).unwrap(), "plain"), (mix(&w, p, Some([&one, &two])).unwrap(), "hand")] { println!("{name}: {:?}, lead {}", m.hand, m.lead); write(&get("NOCTURNE_OUT").join(format!("{name}.wav")), &m.data) }
}

/// Downloads the real model, and stops halfway another time.
#[test]
#[ignore]
fn the_model_comes_down() {
    let d = std::env::temp_dir().join(format!("nocturne-fetch-{}", std::process::id()));
    let c = super::choir::Choir::new(d.clone(), "nowhere.exe".into());
    assert_eq!(c.fetch(&super::choir::agent(), &|n| n < 1_000_000), Err(String::new()));
    assert!(!c.able() && std::fs::read_dir(&d).unwrap().next().is_none());
    c.fetch(&super::choir::agent(), &|_| true).unwrap();
    assert!(c.able());
    std::fs::remove_dir_all(d).unwrap();
}

/// With the real model and the real helper: how it sounds, how long it takes and what's left once it's off.
#[test]
#[ignore]
fn a_real_song_with_the_model() {
    let get = |k: &str| PathBuf::from(std::env::var(k).unwrap());
    let (song, dir, out) = (get("NOCTURNE_SONG"), get("NOCTURNE_CHOIR"), get("NOCTURNE_OUT"));
    let c = std::sync::Arc::new(super::choir::Choir::new(dir, get("NOCTURNE_EXE")));
    assert!(c.able());
    c.on(true);
    let from = std::env::var("NOCTURNE_FROM").map_or(0.0, |s| s.parse().unwrap());
    let b = std::time::Instant::now();
    c.ask(&[(song.clone(), from)]);
    let id = c.helping().unwrap();
    println!("helper {id}");
    let mut first = false;
    loop {
        std::thread::sleep(std::time::Duration::from_millis(50));
        let r = c.ready(&song);
        if !first && !r.is_empty() { first = true; println!("first piece after {:.1} s: {r:?}", b.elapsed().as_secs_f32()) }
        if r == [(0, i64::MAX)] { break }
        assert!(b.elapsed().as_secs() < 90 && c.helping().is_some());
    }
    println!("all of it after {:.1} s", b.elapsed().as_secs_f32());
    let v = { let mut s = Source::open(&song).unwrap(); remix(all(&mut s), s.ch, 2) };
    let sung = c.sung(&c.file(&song).unwrap(), 0.0, v.len() / 2, 44100).unwrap();
    std::fs::write(out, v.iter().zip(&sung).flat_map(|(a, b)| (a - b).to_le_bytes()).collect::<Vec<u8>>()).unwrap();
    c.on(false);
    assert!(c.helping().is_none());
}

/// How her mouth goes in a real song, from the middle on and interrupted once, and that the helper leaves by itself.
#[test]
#[ignore]
fn lips_of_a_real_song() {
    let get = |k: &str| PathBuf::from(std::env::var(k).unwrap());
    let (song, c) = (get("NOCTURNE_SONG"), super::choir::Choir::new(get("NOCTURNE_CHOIR"), get("NOCTURNE_EXE")));
    let b = std::time::Instant::now();
    let (mut first, mut cut, mut had) = (false, false, 0);
    let l = loop {
        let (l, all) = c.lips(&song, 30.0);
        if all { break l }
        if !first && !l.is_empty() { first = true; println!("helper {:?}, first piece after {:.1} s", c.helping(), b.elapsed().as_secs_f32()) }
        let n = l.iter().filter(|x| **x != 0xff).count();
        if n > had + 1000 { had = n; println!("{n} after {:.1} s", b.elapsed().as_secs_f32()) }
        if !cut && l.iter().filter(|x| **x != 0xff).count() > 1000 { cut = true; c.hush(); assert!(c.helping().is_none()) }
        assert!(b.elapsed().as_secs() < 240);
        std::thread::sleep(std::time::Duration::from_millis(50));
    };
    println!("all of it after {:.1} s, {} bytes for {:.1} s", b.elapsed().as_secs_f32(), l.len(), l.len() as f32 * 1760.0 / 44100.0);
    assert!(c.helping().is_none() && c.lips(&song, 0.0) == (l.clone(), true));
    std::fs::write(get("NOCTURNE_OUT"), l).unwrap();
}

/// The player and the real helper together: on, a jump, and off.
#[test]
#[ignore]
fn the_player_and_the_helper() {
    let get = |k: &str| PathBuf::from(std::env::var(k).unwrap());
    let (song, c) = (get("NOCTURNE_SONG"), std::sync::Arc::new(super::choir::Choir::new(get("NOCTURNE_CHOIR"), get("NOCTURNE_EXE"))));
    let mut r = rig(Some(48000), AudioSettings::default());
    let _ = r.sh.choir.set(c.clone());
    r.queue(vec![Item { id: 1, path: song.clone(), ..Default::default() }], 0, Some(0.0));
    assert!(c.helping().is_none(), "nothing runs while it's off");
    r.f.act(Cmd::Sing(true));
    r.f.act(Cmd::Seek(12.3));
    assert!(c.helping().is_some());
    let b = std::time::Instant::now();
    while !c.ready(&song).iter().any(|x| x.1 > 44100 * 16) { assert!(b.elapsed().as_secs() < 40); std::thread::sleep(std::time::Duration::from_millis(50)) }
    r.f.act(Cmd::Seek(12.3));
    for _ in 0..12 { r.f.step() }
    let f = c.file(&song).unwrap();
    { let q = r.sh.lock(); assert!(!q.blocks.is_empty()); for b in &q.blocks { let v = c.sung(&f, b.at, b.data.len() / 2, 48000).unwrap(); assert!(v.iter().any(|x| *x != 0.0) && v.iter().zip(&b.voice).all(|(a, b)| (a - b).abs() < 0.01)) } }
    println!("the player uses it {:.1} s after a jump", b.elapsed().as_secs_f32());
    r.f.act(Cmd::Sing(false));
    assert!(c.helping().is_none() && c.size() == 0, "gone, and nothing half done left behind");
}

#[test]
fn turning_the_singing_down_slides() {
    let (mut less, mut sung) = (0f32, vec![0.5f32; 8000]);
    let mut v: Vec<f32> = (0..4000).flat_map(|_| [0.5, 0.75]).collect();
    super::output::hush(&mut v, 2, &mut sung, &mut less, 1.0, 1.0 / 1000.0);
    assert!(sung.is_empty() && less == 1.0);
    assert!(v.chunks(2).zip(v[2..].chunks(2)).all(|(a, b)| (a[0] - b[0]).abs() < 0.001 && (a[1] - b[1]).abs() < 0.001), "no jumps");
    assert!(v[7998].abs() < 1e-6 && (v[7999] - 0.25).abs() < 1e-6);
    // Nobody's looking: nothing changes, and the next time slides in again.
    let was = v.clone();
    super::output::hush(&mut v, 2, &mut sung, &mut less, 1.0, 1.0 / 1000.0);
    assert!(v == was && less == 0.0);
}
