//! Radio, against a pretend station on this computer. Set NOCTURNE_LISTEN to a file of real addresses to try those too.
use super::{frames::{Found, Frames}, *};
use std::{io::Write, net::{TcpListener, TcpStream}, path::Path, sync::atomic::{AtomicUsize, Ordering::Relaxed}, time::Instant};

fn at(n: &str) -> Vec<u8> { std::fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(n)).unwrap() }
/// A station: answers every call with what `f` writes. Hands back its address, and how often it's been called.
fn station(f: impl Fn(usize, &str, &mut TcpStream) + Send + Sync + 'static) -> (String, Arc<AtomicUsize>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let (url, n, f) = (format!("http://{}", l.local_addr().unwrap()), Arc::new(AtomicUsize::new(0)), Arc::new(f));
    let m = n.clone();
    std::thread::spawn(move || for c in l.incoming() {
        let (Ok(mut c), k, f) = (c, m.fetch_add(1, Relaxed), f.clone()) else { continue };
        std::thread::spawn(move || { let mut ask = vec![]; let mut b = [0]; while !ask.ends_with(b"\r\n\r\n") { if c.read(&mut b).unwrap_or(0) == 0 { return } ask.push(b[0]) } f(k, &String::from_utf8_lossy(&ask), &mut c); });
    });
    (url, n)
}
#[derive(Default, Debug)]
struct Heard { secs: f64, rate: u32, ch: usize, names: Vec<(f64, String)>, about: Vec<About>, over: Option<Result<(), String>>, first: f64, loud: f32, sound: Vec<f32> }
/// Listens until there's this much, or it's over, or it's taken too long.
fn listen(url: &str, secs: f64, most: f64) -> Heard {
    let (a, mut h, t) = (Air::tune(url, || {}), Heard::default(), Instant::now());
    while h.secs < secs && h.over.is_none() && t.elapsed().as_secs_f64() < most {
        match a.take() {
            Some(Piece::Sound { rate, ch, data }) => { if h.secs == 0.0 { h.first = t.elapsed().as_secs_f64() } h.secs += data.len() as f64 / ch as f64 / rate as f64; (h.rate, h.ch) = (rate, ch); h.loud = data.iter().fold(h.loud, |m, s| m.max(s.abs())); h.sound.extend(data) }
            Some(Piece::Name(s)) => h.names.push((h.secs, s)),
            Some(Piece::About(b)) => h.about.push(b),
            Some(Piece::Over(r)) => h.over = Some(r),
            None => std::thread::sleep(Duration::from_millis(5)),
        }
    }
    h
}
/// Mixes song names in, the way stations do.
fn icy(sound: &[u8], every: usize, names: &[&str]) -> Vec<u8> {
    let mut v = vec![];
    for (i, c) in sound.chunks(every).enumerate() {
        v.extend_from_slice(c);
        if c.len() < every { break }
        let m = names.get(i).filter(|n| !n.is_empty()).map_or(vec![], |n| format!("StreamTitle='{n}';StreamUrl='';").into_bytes());
        v.push(m.len().div_ceil(16) as u8);
        v.extend(&m); v.resize(v.len() + m.len().div_ceil(16) * 16 - m.len(), 0);
    }
    v
}

#[test]
fn mp3_with_names_from_an_old_station() {
    let (url, _) = station(|_, ask, c| {
        assert!(ask.contains("Icy-MetaData: 1") && !ask.to_lowercase().contains("cecil"));
        // Joined in the middle of a frame, by a server that doesn't quite speak HTTP.
        let _ = c.write_all(b"ICY 200 OK\r\nicy-name: Night Drive\r\nicy-br: 192\r\nicy-genre: Synthwave\r\nicy-metaint: 8000\r\ncontent-type: audio/mpeg\r\n\r\n");
        let _ = c.write_all(&icy(&at("whole.mp3")[2500..], 8000, &["Ada Volt - It's Late; Again", "", "Ada Volt - It's Late; Again", "Hex Parade - Exit"]));
        std::thread::sleep(Duration::from_secs(3));
    });
    let h = listen(&url, 2.7, 4.0);
    assert!(h.secs > 2.5 && (h.rate, h.ch) == (44100, 2), "{h:?}", h = h.secs);
    assert_eq!(h.names.iter().map(|n| n.1.as_str()).collect::<Vec<_>>(), ["Ada Volt - It's Late; Again", "Hex Parade - Exit"]);
    assert_eq!(h.about[0], About { codec: "MP3", kbps: 192, name: "Night Drive".into(), home: "".into(), genre: "Synthwave".into() });
}

/// The same sound from a station as from the file.
#[test]
fn nothing_is_lost_on_the_way() {
    let b = at("whole.flac");
    let (url, _) = station(move |_, _, c| { let _ = write!(c, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", b.len()); let _ = c.write_all(&b); });
    let h = listen(&url, 99.0, 4.0);
    assert!(h.over == Some(Ok(())) && h.about[0].codec == "FLAC");
    let raw = at("whole.wav"); let raw = &raw[raw.len() - 132300 * 4..];
    assert!(h.sound.iter().flat_map(|s| ((s * 32768.0) as i16).to_le_bytes()).eq(raw.iter().copied()));
}

#[test]
fn calls_back_when_it_drops_out() {
    let (url, n) = station(|k, _, c| {
        let b = at("whole.mp3");
        let _ = c.write_all(b"HTTP/1.0 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n");
        let _ = c.write_all(&b[..if k < 2 { 30000 } else { b.len() }]);
        if k >= 2 { std::thread::sleep(Duration::from_secs(3)) }
    });
    let h = listen(&url, 4.0, 6.0);
    assert!(h.secs >= 4.0 && h.over.is_none() && n.load(Relaxed) == 3, "{} {:?} {}", h.secs, h.over, n.load(Relaxed));
}

#[test]
fn says_what_is_wrong() {
    for (reply, say) in [("HTTP/1.1 404 Not Found\r\n\r\n", "no station"), ("HTTP/1.1 403 No\r\n\r\n", "turned Nocturne away"), ("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n<!DOCTYPE html><html><p>hello, this is a page</p></html>", "web page")] {
        let (url, n) = station(move |_, _, c| { let _ = c.write_all(reply.as_bytes()); });
        let h = listen(&url, 1.0, 3.0);
        assert!(h.over.as_ref().is_some_and(|r| r.as_ref().is_err_and(|e| e.contains(say))) && n.load(Relaxed) == 1, "{say}: {:?}", h.over);
    }
    for (a, say) in [("ftp://x.y/z", "http"), ("not an address at all", "isn’t an address")] { assert!(listen(a, 1.0, 1.0).over.unwrap().unwrap_err().contains(say)) }
}

#[test]
fn follows_playlists_and_moves() {
    let (url, _) = station(|_, ask, c| {
        let _ = match ask.split_whitespace().nth(1).unwrap() {
            "/a.pls" => c.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: audio/x-scpls\r\n\r\n[playlist]\nNumberOfEntries=2\nFile1=/gone\nTitle1=No\nFile2=/moved\n"),
            "/a.m3u" => c.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: audio/x-mpegurl\r\n\r\n#EXTM3U\r\n#EXTINF:-1,x\r\n/moved\r\n"),
            "/moved" => c.write_all(b"HTTP/1.1 302 Found\r\nLocation: /real\r\n\r\n"),
            "/real" => {
                // In pieces of an awkward size.
                let _ = c.write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Type: audio/mpeg\r\n\r\n");
                for p in at("whole.mp3").chunks(777) { let _ = write!(c, "{:x}\r\n", p.len()); let _ = c.write_all(p); let _ = c.write_all(b"\r\n"); }
                Ok(())
            }
            _ => c.write_all(b"HTTP/1.1 404 Not Found\r\n\r\n"),
        };
    });
    for p in ["/a.pls", "/a.m3u"] { let h = listen(&format!("{url}{p}"), 2.5, 4.0); assert!(h.secs >= 2.5, "{p} {} {:?}", h.secs, h.over) }
}

/// Hanging up has to work at once, even while the station's saying nothing.
#[test]
fn hangs_up_at_once() {
    let gone = Arc::new(Mutex::new(None));
    let g = gone.clone();
    let (url, _) = station(move |_, _, c| { let _ = c.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n"); let _ = c.read(&mut [0]); *g.lock().unwrap() = Some(Instant::now()); });
    let a = Air::tune(&url, || {});
    std::thread::sleep(Duration::from_millis(300));
    let t = Instant::now();
    drop(a);
    std::thread::sleep(Duration::from_millis(300));
    let took = gone.lock().unwrap().map(|g: Instant| g.saturating_duration_since(t));
    assert!(took.is_some_and(|d| d < Duration::from_millis(100)), "{took:?}");
}

/// A station that sends faster than it plays is held back.
#[test]
fn doesnt_pile_up() {
    let sent = Arc::new(AtomicUsize::new(0));
    let s = sent.clone();
    let (url, _) = station(move |_, _, c| { let _ = c.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n"); let b = at("whole.mp3"); while c.write_all(&b).is_ok() { s.fetch_add(3, Relaxed); } });
    let a = Air::tune(&url, || {});
    std::thread::sleep(Duration::from_secs(2));
    let q = a.0.lock().secs;
    assert!((MOST..MOST + 0.1).contains(&q), "{q}");
}

#[test]
fn names_are_tidied() {
    for (m, want) in [
        ("StreamTitle='Björk - Jóga';", Some("Björk - Jóga")), ("StreamTitle='';", Some("")), ("StreamTitle=' - ';StreamUrl='http://x';", Some("")), ("StreamUrl='x';", None), ("StreamTitle='before you hit the water; von S. Schub';json='{}';", Some("before you hit the water; von S. Schub")), ("StreamTitle='';json='{}';", Some("")), ("StreamTitle='{\"status\":1}';", Some("")),
        ("StreamTitle='Don't - Stop';StreamUrl='';\0\0", Some("Don't - Stop")), ("StreamTitle='Tom &amp; Co - A';", Some("Tom & Co - A")),
        ("StreamTitle='Mono Ghost - text=\"Exit\" song_spot=\"M\" MediaBaseId=\"0\"';", Some("Mono Ghost - Exit")),
    ] { assert_eq!(net::title(m).as_deref(), want, "{m}") }
    assert_eq!(letters(b"Caf\xe9 \x96 Ol\xe9"), "Café – Olé");
}

#[test]
fn lists_are_understood() {
    let at = url::Url::parse("https://a.b/c/d.m3u8?x=1").unwrap();
    let l = hls::read("#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"a\",NAME=\"x, y\",DEFAULT=YES,URI=\"snd/a.m3u8\"\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS=\"avc1.4d,mp4a.40.2\",AUDIO=\"a\"\nv.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS=\"mp4a.40.5\"\nlo.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS=\"mp4a.40.2\"\n/hi.m3u8\n", &at);
    assert_eq!(hls::best(&l).unwrap().url.as_str(), "https://a.b/hi.m3u8");
    assert_eq!(l.ways[0].url.as_str(), "https://a.b/c/snd/a.m3u8");
    let l = hls::read("#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:41\n#EXTINF:6.0,title=\"Exit\",artist=\"Hex Parade\"\n1.aac\n#EXTINF:6,\n2.aac\n", &at);
    assert!(l.files.len() == 2 && !l.over && l.ways.is_empty());
}

/// Damage, and joining anywhere, never upset the search for frames.
#[test]
fn finds_its_feet() {
    let mut b = at("whole.mp3");
    for i in 0..40 { let k = (i * 1777 + 900) % b.len(); b[k] ^= 0x5a; }
    for from in [1, 333, 4000] {
        let (mut f, mut n) = (Frames::default(), 0);
        for c in b[from..].chunks(501) { f.push(c); while let Some(x) = f.next() { if matches!(x, Found::Frame(..)) { n += 1 } } }
        assert!(n > 90, "{from}: {n}");
    }
    let mut f = Frames::default();
    f.push(&(0..200_000u32).map(|i| (i.wrapping_mul(2654435761) >> 13) as u8).collect::<Vec<_>>());
    while f.next().is_some() {}
    assert!(f.lost > 190_000);
}

// ---- the whole engine, with something in place of the sound card
use crate::audio::{engine::*, format::{Kind as Form, OutFormat}};
use std::sync::mpsc::{Receiver, channel};
struct Rig { sh: Arc<Shared>, ev: Receiver<Event>, all: Vec<Event> }
fn rig(set: AudioSettings) -> Rig {
    let sh = Shared::new(set);
    let (tx, ev) = channel();
    let s = sh.clone();
    std::thread::spawn(move || Feeder::new(s, tx, Box::new(|_, _, _| Ok(OutFormat { rate: 48000, ch: 2, kind: Form::F32, exclusive: false }))).run());
    Rig { sh, ev, all: vec![] }
}
impl Drop for Rig { fn drop(&mut self) { self.sh.lock().quit = true; self.sh.feed.notify_all() } }
impl Rig {
    fn tune(&self, url: &str) { self.sh.send(Cmd::Queue { items: vec![Item { id: -7, live: Some(url.into()), ..Default::default() }], i: 0, at: Some(0.0), play: true }) }
    /// Plays for so many seconds of sound, as fast as it comes. Hands back what was heard, and the names that went with it.
    fn hear(&mut self, secs: f64, most: f64) -> (f64, Vec<String>) {
        let (t, mut got, mut names) = (Instant::now(), 0.0, vec![]);
        while got < secs && t.elapsed().as_secs_f64() < most {
            let mut q = self.sh.lock();
            if !q.playing && t.elapsed().as_secs_f64() > 0.2 { break }
            while q.blocks.front().is_some_and(|b| b.age != q.age) { q.take() }
            if let Some(b) = q.blocks.front() { got += b.data.len() as f64 / 2.0 / 48000.0; let (s, a) = (b.song, b.at); q.taken = (s, a); let n = q.names.get(&s).cloned().unwrap_or("(none)".into()); if names.last() != Some(&n) { names.push(n) } q.take(); }
            let dry = q.blocks.is_empty();
            drop(q);
            self.sh.feed.notify_one();
            if dry { std::thread::sleep(Duration::from_millis(3)) }
        }
        (got, names)
    }
    fn events(&mut self) -> Vec<String> { self.all.extend(self.ev.try_iter()); self.all.drain(..).filter_map(|e| match e { Event::Signal(-7, s) => Some(format!("{s:?}")), Event::Trouble(e) => Some(e), Event::About(-7, a) => Some(a.codec.into()), Event::Unplayable(..) => Some("unplayable".into()), _ => None }).collect() }
    fn until(&mut self, what: &str, most: f64) -> Vec<String> { let (t, mut l) = (Instant::now(), vec![]); while !l.iter().any(|x: &String| x.contains(what)) { assert!(t.elapsed().as_secs_f64() < most, "no {what} in {l:?}"); l.extend(self.events()); std::thread::sleep(Duration::from_millis(5)) } l }
}
const OK: &[u8] = b"HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\nicy-metaint: 8000\r\n\r\n";

#[test]
fn a_station_plays_pauses_and_carries_on() {
    let hung = Arc::new(AtomicUsize::new(0));
    let g = hung.clone();
    let (url, calls) = station(move |k, _, c| { let _ = c.write_all(OK); let _ = c.write_all(&icy(&at("whole.mp3").repeat(3), 8000, &["", if k == 0 { "One - Two" } else { "Three - Four" }])); let _ = c.read(&mut [0]); g.fetch_add(1, Relaxed); });
    let mut r = rig(AudioSettings { between: Between::Cross, trim: true, ..Default::default() });
    r.tune(&url);
    assert_eq!(r.until("On", 2.0), ["Tuning", "MP3", "On"]);
    let (got, names) = r.hear(2.0, 3.0);
    assert!(got >= 2.0 && names == ["", "One - Two"], "{got} {names:?}");
    // Changing the device or the loudness doesn't mean calling again.
    r.sh.send(Cmd::Set(AudioSettings { rate: Some(48000), level: Level::Track, radio: 0.5, ..Default::default() }));
    std::thread::sleep(Duration::from_millis(100));
    assert!(calls.load(Relaxed) == 1 && hung.load(Relaxed) == 0 && r.hear(0.3, 1.0).0 >= 0.3);
    r.sh.pause();
    r.until("Off", 1.0);
    std::thread::sleep(Duration::from_millis(50));
    assert_eq!((calls.load(Relaxed), hung.load(Relaxed)), (1, 1));
    // Nothing from before the pause is left to hear.
    r.sh.play(true);
    assert!(r.sh.lock().blocks.is_empty());
    r.until("On", 2.0);
    let (got, names) = r.hear(1.5, 2.0);
    assert!(got >= 1.5 && names == ["", "Three - Four"], "{got} {names:?}");
    // Pausing and carrying on faster than anything can react.
    for _ in 0..5 { r.sh.pause(); r.sh.play(true) }
    assert!(r.hear(1.0, 2.0).0 >= 1.0);
}

#[test]
fn running_dry_and_coming_back() {
    let (url, _) = station(|k, _, c| { let b = at("whole.mp3"); let _ = c.write_all(&OK[..OK.len() - 23]); let _ = c.write_all(b"\r\n"); if k == 0 { let _ = c.write_all(&b[..45000]); std::thread::sleep(Duration::from_millis(600)); } else { let _ = c.write_all(&b); let _ = c.write_all(&b); std::thread::sleep(Duration::from_secs(2)) } });
    let mut r = rig(AudioSettings { radio: 0.5, ..Default::default() });
    r.tune(&url);
    let (got, _) = r.hear(5.0, 5.0);
    assert!(got >= 5.0, "{got}");
    // Once more at the end: it's worked out how much the station sends.
    assert_eq!(r.events(), ["Tuning", "MP3", "On", "Waiting", "MP3", "On", "MP3"]);
}

#[test]
fn stations_and_songs_take_turns() {
    let (url, calls) = station(|_, _, c| { let _ = c.write_all(OK); let _ = c.write_all(&icy(&at("whole.mp3"), 8000, &["A - B"])); let _ = c.read(&mut [0]); });
    let mut r = rig(AudioSettings { between: Between::Cross, cross_skip: true, ..Default::default() });
    let song = |at| Cmd::Queue { items: vec![Item { id: 3, path: Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data/whole.flac"), ..Default::default() }], i: 0, at: Some(at), play: true };
    r.sh.send(song(0.0));
    assert!(r.hear(1.0, 1.0).0 >= 1.0);
    r.tune(&url);
    r.until("On", 2.0);
    assert_eq!(r.hear(1.0, 1.0).1.last().unwrap(), "A - B");
    // Things that are about lists of songs leave it alone.
    r.sh.send(Cmd::Seek(1.0)); r.sh.send(Cmd::Repeat(Repeat::All)); r.sh.send(Cmd::Queue { items: vec![], i: 0, at: None, play: true });
    std::thread::sleep(Duration::from_millis(50));
    assert!(r.hear(0.5, 1.0).0 >= 0.5 && calls.load(Relaxed) == 1);
    r.sh.send(Cmd::Repeat(Repeat::Off)); r.sh.send(song(0.0));
    std::thread::sleep(Duration::from_millis(100));
    let (got, _) = r.hear(9.0, 1.5);
    let q = r.sh.lock();
    assert!(got > 2.0 && got < 4.0 && q.over && !q.live && q.songs[&q.taken.0].1 == 3, "{got}");
}

#[test]
fn a_dead_station_says_so_and_a_recording_ends() {
    let (url, _) = station(|_, _, c| { let _ = c.write_all(b"HTTP/1.1 404 No\r\n\r\n"); });
    let mut r = rig(AudioSettings::default());
    r.tune(&url);
    assert!(r.until("no station", 1.0).starts_with(&["Tuning".into(), "Off".into()]) && !r.sh.lock().playing);
    let b = at("whole.mp3");
    let (url, calls) = station(move |_, _, c| { let _ = write!(c, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", b.len()); let _ = c.write_all(&b); });
    r.tune(&url);
    let (got, _) = r.hear(9.0, 1.0);
    assert!((2.9..3.2).contains(&got) && r.sh.lock().over && calls.load(Relaxed) == 1, "{got}");
}

/// Stopping after this song, when the station says where one ends.
#[test]
fn stops_when_the_name_changes() {
    let (url, _) = station(|_, _, c| { let _ = c.write_all(OK); let _ = c.write_all(&icy(&at("whole.mp3"), 8000, &["", "A - B", "", "", "C - D"])); let _ = c.read(&mut [0]); });
    let mut r = rig(AudioSettings::default());
    r.sh.send(Cmd::Last(true));
    r.tune(&url);
    let (got, names) = r.hear(9.0, 1.0);
    assert!(names == ["", "A - B"] && r.sh.lock().over && got < 2.5, "{got} {names:?}");
}

#[test]
#[ignore = "needs real stations"]
fn real_ones() {
    let Ok(p) = std::env::var("NOCTURNE_LISTEN") else { return };
    let l: Vec<String> = std::fs::read_to_string(p).unwrap().lines().filter(|l| !l.trim().is_empty()).map(String::from).collect();
    let next = Arc::new(AtomicUsize::new(0));
    let l = Arc::new(l);
    let jobs: Vec<_> = (0..12).map(|_| { let (l, next) = (l.clone(), next.clone()); std::thread::spawn(move || loop {
        let Some(line) = l.get(next.fetch_add(1, Relaxed)) else { break };
        let (what, url) = line.split_once('\t').unwrap_or(("", line));
        let h = listen(url, 6.0, 20.0);
        println!("{}\t{what}\tfirst {:.1}s\tgot {:.1}s\t{} Hz x{}\tpeak {:.2}\t{:?}\t{:?}\t{url}", if h.secs >= 6.0 { "OK " } else { "BAD" }, h.first, h.secs, h.rate, h.ch, h.loud, h.about.last().map(|a| (a.codec, a.kbps)), h.over.map(|o| o.err()).or(h.names.last().map(|n| Some(n.1.chars().take(50).collect()))));
    }) }).collect();
    for j in jobs { j.join().unwrap() }
}

/// NOCTURNE_AGAINST is a folder with captured stations (x.bin) and what another decoder made of them (x.f32).
#[test]
#[ignore = "needs captured stations"]
fn same_as_another_decoder() {
    let Ok(dir) = std::env::var("NOCTURNE_AGAINST") else { return };
    for f in std::fs::read_dir(dir).unwrap().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|x| x == "bin")) {
        let b = std::fs::read(&f).unwrap();
        let want: Vec<f32> = std::fs::read(f.with_extension("f32")).unwrap().as_chunks::<4>().0.iter().map(|&v| f32::from_le_bytes(v)).collect();
        let (url, _) = station(move |_, _, c| { let _ = write!(c, "HTTP/1.1 200 OK\r\nContent-Type: audio/aac\r\nContent-Length: {}\r\n\r\n", b.len()); let _ = c.write_all(&b); });
        let h = listen(&url, 99.0, 8.0);
        // Line the two up by a stretch in the middle, then see how alike the rest is.
        let (a, b): (Vec<f32>, Vec<f32>) = (h.sound.iter().step_by(h.ch).copied().collect(), want.iter().step_by(2).copied().collect());
        let part = &a[200_000..208_000];
        let like = |x: &[f32], y: &[f32]| { let (mut xy, mut xx, mut yy) = (0f64, 1e-12, 1e-12); for (p, q) in x.iter().zip(y) { let (p, q) = (*p as f64, *q as f64); xy += p * q; xx += p * p; yy += q * q } (xy / (xx * yy as f64).sqrt(), (xx / yy).sqrt()) };
        let k = (190_000..210_000).max_by(|&i, &j| like(part, &b[i..i + 8000]).0.total_cmp(&like(part, &b[j..j + 8000]).0)).unwrap() as i64 - 200_000;
        let n = 100_000..(a.len().min(b.len()) - 12_000);
        let (c, g) = like(&a[n.clone()], &b[(n.start as i64 + k) as usize..(n.end as i64 + k) as usize]);
        println!("{:?} {:?} {} Hz x{}: {:.1}s and {:.1}s, off by {k}, alike {c:.5}, level {g:.4}", f.file_name().unwrap(), h.about.last(), h.rate, h.ch, h.secs, b.len() as f64 / h.rate as f64);
    }
}
