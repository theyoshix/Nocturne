//! What other programs are playing: Spotify, a browser, anything that tells Windows about it, which is what shows up beside the volume too.
//! Windows says when something changes, so nothing runs in between, and nothing is asked of anyone else.
use crate::{covers::Palette, history::{Ear, What, parts}, library::Library, words};
use serde::Serialize;
use std::{collections::BTreeSet, sync::{Arc, Mutex, mpsc::{Receiver, RecvTimeoutError, Sender, channel}}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use windows::{Foundation::TypedEventHandler, Media::{Control::{GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status}, MediaPlaybackType}, Storage::Streams::DataReader, Win32::UI::Shell::{FOLDERID_AppsFolder, IShellItem, KF_FLAG_DEFAULT, SHCreateItemInKnownFolder, SIGDN_NORMALDISPLAY}, core::HSTRING};

type Res<T> = Result<T, String>;

/// Something another program is playing. `app` is Windows' name for the program and `name` the one people know. `own` is your copy of the
/// song, if you have one, and `of` the number its lyrics go by. A length of nought means the program doesn't say.
#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct Guest { pub app: String, pub name: String, pub web: bool, pub title: String, pub artist: String, pub album: String, pub cover: String, pub palette: Option<Palette>, pub length: f64, pub at: f64, pub on: bool, pub seek: bool, pub next: bool, pub prev: bool, pub own: Option<i64>, pub of: i64 }
impl Guest { fn song(&self) -> (&str, &str, &str, &str) { (&self.app, &self.title, &self.artist, &self.album) } }

/// What's wanted from all this. `skip` are the programs to leave alone, and the last two say when a song counts as played.
#[derive(Clone, Default, PartialEq)]
pub struct Rules { pub on: bool, pub videos: bool, pub skip: BTreeSet<String>, pub history: bool, pub part: f64, pub secs: f64 }

enum Word { Rules(Rules), Seats, News(u64, bool), Moved(String, i64, f64) }

pub struct Guests { tx: Mutex<Sender<Word>>, now: Arc<Mutex<(Option<Guest>, Option<Session>, Instant)>> }
impl Guests {
    /// `say` hears every change, and `busy` tells whether Nocturne is playing something itself, which is when others aren't written down.
    pub fn start(lib: Arc<Library>, busy: impl Fn() -> bool + Send + 'static, say: impl Fn(&Option<Guest>) + Send + 'static) -> Guests {
        let (tx, rx) = channel();
        let now = Arc::new(Mutex::new((None, None, Instant::now())));
        let (t2, n2) = (tx.clone(), now.clone());
        std::thread::spawn(move || {
            let _ = wasapi::initialize_mta();
            Watch { lib: lib.clone(), tx: t2, rules: Rules::default(), man: None, seats: vec![], n: 0, shown: None, since: Instant::now(), moved: None, ear: Ear::new(lib), heard: 0.0, need: f64::MAX, now: n2 }.run(rx, busy, say);
        });
        Guests { tx: Mutex::new(tx), now }
    }
    pub fn rules(&self, r: Rules) { let _ = self.tx.lock().unwrap_or_else(|e| e.into_inner()).send(Word::Rules(r)); }
    /// What's on right now, and how far along it is by now.
    pub fn now(&self) -> Option<Guest> {
        let n = self.now.lock().unwrap_or_else(|e| e.into_inner());
        n.0.clone().map(|g| Guest { at: later(&g, n.2.elapsed().as_secs_f64()), ..g })
    }
    /// The same, if it's on or was until a moment ago.
    pub fn near(&self, secs: f64) -> Option<Guest> { let long = self.now.lock().unwrap_or_else(|e| e.into_inner()).2.elapsed().as_secs_f64(); self.now().filter(|g| g.on || long < secs) }
    /// Presses one of the program's buttons for you.
    pub fn press(&self, what: &str, at: f64) -> Res<()> {
        let (Some(g), Some(s)) = ({ let n = self.now.lock().unwrap_or_else(|e| e.into_inner()); (n.0.clone(), n.1.clone()) }) else { return Err("nothing else is playing".into()) };
        let r = match what {
            "play" => s.TryPlayAsync(), "pause" => s.TryPauseAsync(), "next" => s.TrySkipNextAsync(), "prev" => s.TrySkipPreviousAsync(),
            "seek" => { let from = s.GetTimelineProperties().and_then(|t| t.StartTime()).map_or(0, |t| t.Duration); s.TryChangePlaybackPositionAsync(from + (at.max(0.0) * 1e7) as i64) }
            _ => return Err("there’s no such button".into()),
        };
        if !r.and_then(|r| r.join()).unwrap_or(false) { return Err(format!("{} didn’t take that", g.name)) }
        if what == "seek" { let _ = self.tx.lock().unwrap_or_else(|e| e.into_inner()).send(Word::Moved(g.app, windows_now(), at.max(0.0))); }
        Ok(())
    }
}
/// How far along it is so many seconds on.
fn later(g: &Guest, secs: f64) -> f64 { let t = g.at + if g.on { secs } else { 0.0 }; if g.length > 0.0 { t.min(g.length) } else { t } }

/// One program, and what it last said.
struct Seat { n: u64, s: Session, id: String, name: String, web: bool, ears: [i64; 3], on: bool, began: Instant, /** Whether there's a new name to read, and a new picture to look at. */ fresh: bool, unseen: bool, song: Option<Said>, look: (String, Option<Palette>) }
#[derive(Clone, Debug, PartialEq, Default)]
struct Said { title: String, artist: String, album: String, kind: i32, pic: String }
impl Drop for Seat { fn drop(&mut self) { let _ = self.s.RemoveMediaPropertiesChanged(self.ears[0]); let _ = self.s.RemovePlaybackInfoChanged(self.ears[1]); let _ = self.s.RemoveTimelinePropertiesChanged(self.ears[2]); } }

struct Watch { lib: Arc<Library>, tx: Sender<Word>, rules: Rules, man: Option<(Manager, i64)>, seats: Vec<Seat>, n: u64, shown: Option<Guest>, since: Instant, /** Where you sent one, and when. Some only say where they are every few seconds, so until then this is truer. */ moved: Option<(String, i64, f64)>, ear: Ear, heard: f64, need: f64, now: Arc<Mutex<(Option<Guest>, Option<Session>, Instant)>> }
impl Watch {
    fn run(mut self, rx: Receiver<Word>, busy: impl Fn() -> bool, say: impl Fn(&Option<Guest>)) {
        let mut last = Instant::now();
        loop {
            let on = self.shown.as_ref().is_some_and(|g| g.on);
            // While something's on, look up now and then to write down how much of it was heard. Otherwise sleep until there's news.
            let first = if on { rx.recv_timeout(Duration::from_secs(20)) } else { rx.recv().map_err(|_| RecvTimeoutError::Disconnected) };
            let mut news = match first { Ok(w) => vec![w], Err(RecvTimeoutError::Timeout) => vec![], Err(_) => return };
            // Programs say several things in one go: the title, then the picture, then where it is. They're taken together.
            let from = Instant::now();
            while !news.is_empty() && from.elapsed() < Duration::from_millis(500) && let Ok(w) = rx.recv_timeout(Duration::from_millis(100)) { news.push(w) }
            let secs = last.elapsed().as_secs_f64();
            last = Instant::now();
            // Longer than that, and the PC was asleep.
            if on && secs < 60.0 && !busy() { self.ear.more(secs); self.heard += secs; if self.heard >= self.need { self.need = f64::MAX; self.ear.counts() } }
            if news.is_empty() { continue }
            for w in news {
                match w {
                    Word::Rules(r) => { let was = std::mem::replace(&mut self.rules, r); if was.on != self.rules.on || self.man.is_none() { self.open() } if was.history && !self.rules.history { self.ear.start(None) } }
                    Word::Seats => self.sit(),
                    Word::Moved(app, when, at) => self.moved = Some((app, when, at)),
                    Word::News(n, song) => if song && let Some(s) = self.seats.iter_mut().find(|s| s.n == n) { s.fresh = true },
                }
            }
            self.look(&say);
        }
    }
    /// Starts listening to Windows, or stops.
    fn open(&mut self) {
        if let Some((m, t)) = self.man.take() { let _ = m.RemoveSessionsChanged(t); }
        self.seats.clear();
        if !self.rules.on { return }
        let tx = self.tx.clone();
        let go = || -> windows::core::Result<(Manager, i64)> { let m = Manager::RequestAsync()?.join()?; let t = m.SessionsChanged(&TypedEventHandler::new(move |_, _| { let _ = tx.send(Word::Seats); Ok(()) }))?; Ok((m, t)) };
        match go() { Ok(m) => { self.man = Some(m); self.sit() } Err(e) => eprintln!("other programs: {e}") }
    }
    /// Who's there. The ones that were there before keep what they said.
    fn sit(&mut self) {
        let Some((m, _)) = &self.man else { return };
        let mut had = std::mem::take(&mut self.seats);
        for s in m.GetSessions().into_iter().flatten() {
            let Ok(id) = s.SourceAppUserModelId().map(|i| i.to_string()) else { continue };
            // Not ourselves, except to try this out.
            if !cfg!(test) && id.to_lowercase().contains("nocturne") { continue }
            self.n += 1;
            let n = self.n;
            let hear = |song: bool| { let tx = self.tx.clone(); move || { let _ = tx.send(Word::News(n, song)); } };
            let (a, b, c) = (hear(true), hear(false), hear(false));
            let ears = (|| Ok::<_, windows::core::Error>([s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| { a(); Ok(()) }))?, s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| { b(); Ok(()) }))?, s.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| { c(); Ok(()) }))?]))();
            let Ok(ears) = ears else { continue };
            let old = had.iter().position(|h| h.id == id).map(|i| had.swap_remove(i));
            let (name, web) = old.as_ref().map_or_else(|| { let n = known_as(&id); let w = browser(&id, &n); (n, w) }, |o| (o.name.clone(), o.web));
            self.seats.push(Seat { n, s, id, name, web, ears, on: old.as_ref().is_some_and(|o| o.on), began: old.as_ref().map_or_else(Instant::now, |o| o.began), fresh: true, unseen: true, song: old.as_ref().and_then(|o| o.song.clone()), look: old.as_ref().map(|o| o.look.clone()).unwrap_or_default() });
        }
    }
    /// Works out what to show, and says so if it's something else than before.
    fn look(&mut self, say: &impl Fn(&Option<Guest>)) {
        for s in &mut self.seats {
            let on = s.s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|p| p == Status::Playing);
            if on && !s.on { s.began = Instant::now() }
            s.on = on;
        }
        let fits = |s: &mut Seat| { if s.fresh || s.song.is_none() { s.song = read(&s.s); s.fresh = false; s.unseen = true } s.song.as_ref().is_some_and(|x| !self.rules.skip.contains(&s.id) && music(x, s.web, self.rules.videos)) };
        // The one that's shown stays, as long as it's playing. After that, whoever started last.
        let was = self.shown.as_ref().map(|g| g.app.clone());
        let mut l: Vec<usize> = (0..self.seats.len()).filter(|&i| self.seats[i].on).collect();
        l.sort_by_key(|&i| (Some(&self.seats[i].id) != was.as_ref(), std::cmp::Reverse(self.seats[i].began)));
        let mut seats = std::mem::take(&mut self.seats);
        let i = l.into_iter().find(|&i| fits(&mut seats[i])).or_else(|| (0..seats.len()).find(|&i| Some(&seats[i].id) == was.as_ref() && fits(&mut seats[i])));
        let new = i.and_then(|i| self.guest(&mut seats[i]).map(|g| (g, seats[i].s.clone())));
        self.seats = seats;
        let went = self.since.elapsed().as_secs_f64();
        let same = match (&self.shown, &new) { (None, None) => true, (Some(a), Some((b, _))) => (b.at - later(a, went)).abs() < 1.2 && *a == Guest { at: a.at, ..b.clone() }, _ => false };
        if same { return }
        // Another song, or the same one from the top again.
        let other = match (&self.shown, &new) { (Some(a), Some((b, _))) => a.song() != b.song() || (b.at < 3.0 && a.length > 0.0 && later(a, went) > a.length - 6.0), (_, n) => n.is_some() };
        if other || new.is_none() { self.heard = 0.0; self.moved = None }
        if let Some((g, _)) = &new {
            if other { self.ear.start((self.rules.history && !advert(g)).then(|| What { track: g.own, title: g.title.clone(), artist: g.artist.clone(), album: g.album.clone(), cover: g.cover.clone(), length: g.length, source: g.name.clone() })) }
            // How long it is often comes a moment after what it's called.
            if other || self.shown.as_ref().is_some_and(|a| a.length != g.length && self.need < f64::MAX) { self.need = if g.length > 0.0 { (g.length * self.rules.part.clamp(0.05, 1.0)).min(self.rules.secs.max(5.0)).min(g.length * 0.98) } else { 60.0 } }
        } else { self.ear.start(None) }
        self.since = Instant::now();
        let (g, s) = new.unzip();
        *self.now.lock().unwrap_or_else(|e| e.into_inner()) = (g.clone(), s, self.since);
        self.shown = g;
        say(&self.shown);
    }
    fn guest(&self, s: &mut Seat) -> Option<Guest> {
        let x = s.song.clone()?;
        if std::mem::take(&mut s.unseen) {
            // The picture often comes later than the name, so an old one is only kept until there's another.
            if let Some(l) = picture(&s.s).and_then(|b| self.lib.guest_look(&b, s.id.to_lowercase().contains("spotify"))) { s.look = (l.cover, Some(l.palette)) } else if x.pic.is_empty() { s.look = Default::default() }
        }
        let (title, artist) = tidy(&x, s.web);
        let info = s.s.GetPlaybackInfo().ok()?;
        let c = info.Controls().ok();
        let can = |f: fn(&windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackControls) -> windows::core::Result<bool>| c.as_ref().is_some_and(|c| f(c).unwrap_or(false));
        let rate = info.PlaybackRate().and_then(|r| r.Value()).unwrap_or(1.0);
        let (mut at, length) = s.s.GetTimelineProperties().ok().and_then(|t| { 
            let d = |v: windows::core::Result<windows::Foundation::TimeSpan>| v.map(|v| v.Duration).unwrap_or(0);
            let (mut at, from, mut said) = (d(t.Position()), d(t.StartTime()), t.LastUpdatedTime().ok()?.UniversalTime);
            if let Some((app, when, to)) = &self.moved && *app == s.id && *when > said { (at, said) = (from + (to * 1e7) as i64, *when) }
            Some(place(at, from, d(t.EndTime()), said, windows_now(), if s.on { rate } else { 0.0 }))
        }).unwrap_or((0.0, 0.0));
        // Some never say how far along they are. Then it's counted from when the song came on.
        if length == 0.0 && at == 0.0 && let Some(g) = &self.shown && (g.app.as_str(), g.title.as_str(), g.artist.as_str()) == (s.id.as_str(), title.as_str(), artist.as_str()) { at = later(g, self.since.elapsed().as_secs_f64()) }
        let had = self.shown.as_ref().filter(|g| (g.app.as_str(), g.title.as_str(), g.artist.as_str(), g.album.as_str(), g.length) == (s.id.as_str(), title.as_str(), artist.as_str(), x.album.as_str(), length));
        let (own, of) = had.map_or_else(|| { let own = self.lib.own(&title, &artist, &x.album); (own, own.unwrap_or_else(|| self.lib.stranger(&title, &artist, &x.album, length).unwrap_or(0))) }, |g| (g.own, g.of));
        // Your own copy's cover is the better picture, unless it's only one we drew.
        let (cover, palette) = own.and_then(|id| self.lib.real_cover(id)).map_or_else(|| s.look.clone(), |l| (l.cover, Some(l.palette)));
        Some(Guest { app: s.id.clone(), name: s.name.clone(), web: s.web, title, artist, album: x.album, cover, palette, length, at, on: s.on, seek: length > 0.0 && can(|c| c.IsPlaybackPositionEnabled()), next: can(|c| c.IsNextEnabled()), prev: can(|c| c.IsPreviousEnabled()), own, of })
    }
}

/// Hundreds of nanoseconds since 1601, which is how Windows tells the time.
fn windows_now() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| (d.as_secs_f64() * 1e7) as i64) + 116_444_736_000_000_000 }
/// How far into a song it is, and how long that is. Programs say where they were at some moment, so what's gone by since is added.
fn place(at: i64, from: i64, to: i64, said: i64, now: i64, rate: f64) -> (f64, f64) {
    let (at, length, ago) = ((at - from) as f64 / 1e7, ((to - from) as f64 / 1e7).max(0.0), (now - said) as f64 / 1e7);
    let t = at + if (0.0..=86400.0).contains(&ago) { ago * rate } else { 0.0 };
    (if length > 0.0 { t.clamp(0.0, length) } else { t.max(0.0) }, length)
}
fn read(s: &Session) -> Option<Said> {
    let p = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
    let t = |v: windows::core::Result<HSTRING>| v.map(|s| s.to_string().trim().to_string()).unwrap_or_default();
    let (artist, by) = (t(p.Artist()), t(p.AlbumArtist()));
    Some(Said { title: t(p.Title()), artist: if artist.is_empty() { by } else { artist }, album: t(p.AlbumTitle()), kind: p.PlaybackType().and_then(|k| k.Value()).unwrap_or(MediaPlaybackType::Unknown).0, pic: if p.Thumbnail().is_ok() { "some".into() } else { String::new() } })
}
fn picture(s: &Session) -> Option<Vec<u8>> {
    let r = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?.Thumbnail().ok()?.OpenReadAsync().ok()?.join().ok()?;
    let n = r.Size().ok().filter(|n| (1..=16 << 20).contains(n))? as u32;
    let d = DataReader::CreateDataReader(&r).ok()?;
    d.LoadAsync(n).ok()?.join().ok()?;
    let mut b = vec![0; d.UnconsumedBufferLength().ok()? as usize];
    d.ReadBytes(&mut b).ok()?;
    Some(b)
}

/// What the Start menu calls a program, or the best that can be made of Windows' own name for it.
fn known_as(id: &str) -> String {
    let start = || unsafe { let i: IShellItem = SHCreateItemInKnownFolder(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, &HSTRING::from(id)).ok()?; let p = i.GetDisplayName(SIGDN_NORMALDISPLAY).ok()?; let s = p.to_string().ok(); windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _)); s };
    start().filter(|s| !s.trim().is_empty()).unwrap_or_else(|| guess(id))
}
fn guess(id: &str) -> String {
    if id == "308046B0AF4A39CB" { return "Firefox".into() }
    // "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "com.squirrel.TIDAL.TIDAL", "foobar2000.exe"
    let s = id.rsplit('!').next().unwrap_or(id);
    let s = s.strip_suffix(".exe").or_else(|| s.strip_suffix(".EXE")).unwrap_or(s);
    let s = s.rsplit(['.', '\\']).next().unwrap_or(s);
    let mut c = s.chars();
    c.next().map_or_else(|| "Another app".into(), |f| f.to_uppercase().chain(c).collect())
}
fn browser(id: &str, name: &str) -> bool {
    let s = format!("{id} {name}").to_lowercase();
    ["chrome", "chromium", "msedge", "microsoft edge", "firefox", "308046b0af4a39cb", "brave", "opera", "vivaldi", "librewolf", "waterfox", "floorp", "zen browser", "thorium", "duckduckgo", "browser"].iter().any(|b| s.contains(b)) || name == "Arc"
}
const SHOWN: [&str; 9] = ["official video", "official music video", "official audio", "official lyric video", "official visualizer", "official visualiser", "lyric video", "music video", "(audio)"];
/// Whether it's music, going by what little there is to go by. Browsers call everything a video, but only music sites name an album, and
/// record labels' channels have names of their own.
fn music(s: &Said, web: bool, videos: bool) -> bool {
    if s.title.is_empty() { return false }
    if !web { return s.kind == MediaPlaybackType::Music.0 || (s.kind != MediaPlaybackType::Video.0 && !s.artist.is_empty()) || (videos && s.kind == MediaPlaybackType::Video.0) }
    // With nothing to say, a page's address stands in for who it's by.
    if s.artist.is_empty() || (s.artist.contains('.') && !s.artist.contains(' ') && s.album.is_empty()) { return false }
    let t = s.title.to_lowercase();
    videos || !s.album.is_empty() || s.artist.ends_with(" - Topic") || s.artist.ends_with("VEVO") || SHOWN.iter().any(|w| t.contains(w))
}
fn advert(g: &Guest) -> bool { g.artist.is_empty() || g.title.eq_ignore_ascii_case("advertisement") }
/// A video's name, made into a song's: "Mono Ghost - Glass Rain (Official Video)" by "MonoGhostVEVO" is Glass Rain, by Mono Ghost.
fn tidy(s: &Said, web: bool) -> (String, String) {
    let artist = s.artist.strip_suffix(" - Topic").unwrap_or(&s.artist).trim().to_string();
    if !web || !s.album.is_empty() { return (s.title.clone(), artist) }
    let mut t = s.title.clone();
    for (a, b) in [('(', ')'), ('[', ']')] {
        let mut from = 0;
        while let Some(i) = t[from..].find(a).map(|i| i + from) {
            let Some(j) = t[i..].find(b).map(|j| j + i) else { break };
            let w = t[i + 1..j].to_lowercase();
            let noise = ["official", "lyric", "video", "audio", "visuali", "hd", "hq", "4k"].iter().any(|x| w.split(|c: char| !c.is_alphanumeric()).any(|p| p.starts_with(x)));
            if noise { t.replace_range(i..=j, "") } else { from = j }
        }
    }
    let t = t.split(" | ").next().unwrap_or(&t).split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() { return (s.title.clone(), artist) }
    let (title, by) = parts(&t);
    let channel = words::key(artist.strip_suffix("VEVO").unwrap_or(&artist));
    let who = words::key(&by);
    // The channel's the artist, or it's a label's and the title says who it is.
    if !who.is_empty() && (channel.contains(&who) || who.contains(&channel) || SHOWN.iter().any(|w| s.title.to_lowercase().contains(w))) { return (title, by) }
    (t, artist.strip_suffix("VEVO").unwrap_or(&artist).to_string())
}

/// Brings a program to the front: its window if it has one, or else by starting it, which does the same for most.
pub fn open(id: &str) -> Res<()> {
    use windows::Win32::{Foundation::{CloseHandle, HWND, LPARAM}, System::Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW}, UI::WindowsAndMessaging::{EnumWindows, GetWindowTextLengthW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SW_RESTORE, SetForegroundWindow, ShowWindow}};
    struct Hunt { exe: String, found: HWND }
    unsafe extern "system" fn each(w: HWND, p: LPARAM) -> windows::core::BOOL {
        let hunt = unsafe { &mut *(p.0 as *mut Hunt) };
        let ours = || unsafe {
            if !IsWindowVisible(w).as_bool() || GetWindowTextLengthW(w) == 0 { return None }
            let mut pid = 0;
            GetWindowThreadProcessId(w, Some(&mut pid));
            let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let (mut b, mut n) = ([0u16; 1024], 1024);
            let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, windows::core::PWSTR(b.as_mut_ptr()), &mut n);
            let _ = CloseHandle(p);
            r.ok()?;
            String::from_utf16_lossy(&b[..n as usize]).rsplit('\\').next().map(str::to_lowercase)
        };
        if ours().as_deref() == Some(&hunt.exe) { hunt.found = w; return false.into() }
        true.into()
    }
    if id.to_lowercase().ends_with(".exe") {
        let mut h = Hunt { exe: id.rsplit('\\').next().unwrap_or(id).to_lowercase(), found: HWND::default() };
        let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut h as *mut _ as isize)) };
        if !h.found.is_invalid() { unsafe { if IsIconic(h.found).as_bool() { let _ = ShowWindow(h.found, SW_RESTORE); } let _ = SetForegroundWindow(h.found); } return Ok(()) }
    }
    // The name comes from Windows, but nothing but a name should ever get this far.
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || "._-!{}\\ ()".contains(c)) { return Err("Windows doesn’t know that program".into()) }
    std::process::Command::new("explorer").arg(format!("shell:AppsFolder\\{id}")).spawn().map(drop).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn said(title: &str, artist: &str, album: &str) -> Said { Said { title: title.into(), artist: artist.into(), album: album.into(), kind: 1, pic: String::new() } }

    #[test]
    fn telling_music_from_the_rest() {
        let web = |t: &str, a: &str, l: &str| music(&Said { kind: 0, ..said(t, a, l) }, true, false);
        // Music sites, and what labels put on YouTube.
        assert!(web("Glass Rain", "Mono Ghost", "Violet Runners") && web("Glass Rain", "Mono Ghost - Topic", "") && web("Glass Rain", "MonoGhostVEVO", "") && web("Mono Ghost - Glass Rain (Official Video)", "Night Label", ""));
        // Everything else a browser plays.
        assert!(!web("How to fix a sink", "Handy Harold", "") && !web("Film", "", "") && !web("Inbox (3)", "mail.example.com", "") && !web("", "Mono Ghost", "Album"));
        assert!(music(&said("How to fix a sink", "Handy Harold", ""), true, true) && !music(&said("Inbox (3)", "mail.example.com", ""), true, true));
        // Players say what kind of thing it is.
        assert!(music(&said("Glass Rain", "", ""), false, false) && music(&Said { kind: 0, ..said("Glass Rain", "Mono Ghost", "") }, false, false));
        assert!(!music(&Said { kind: 2, ..said("Holiday.mkv", "", "") }, false, false) && !music(&Said { kind: 0, ..said("Something", "", "") }, false, false));
    }
    #[test]
    fn video_names_become_song_names() {
        for (t, a, title, artist) in [
            ("Mono Ghost - Glass Rain (Official Video)", "MonoGhostVEVO", "Glass Rain", "Mono Ghost"), ("Mono Ghost – Glass Rain [Official Audio] [HD]", "Night Label", "Glass Rain", "Mono Ghost"), ("Glass Rain", "Mono Ghost - Topic", "Glass Rain", "Mono Ghost"),
            ("Glass Rain (Live at Home)", "Mono Ghost", "Glass Rain (Live at Home)", "Mono Ghost"), ("Glass Rain (Lyrics) | New single", "MonoGhostVEVO", "Glass Rain", "MonoGhost"), ("(Official Video)", "Mono Ghost", "(Official Video)", "Mono Ghost"), ("Chapter 2 - The sink", "Handy Harold", "Chapter 2 - The sink", "Handy Harold"),
        ] { assert_eq!(tidy(&said(t, a, ""), true), (title.into(), artist.into()), "{t}") }
        // With an album, or from a player, it's already right.
        assert_eq!(tidy(&said("A - B (Video Edit)", "C", "D"), true), ("A - B (Video Edit)".into(), "C".into()));
        assert_eq!(tidy(&said("A - B (Video Edit)", "C", ""), false), ("A - B (Video Edit)".into(), "C".into()));
    }
    /// Plays something silent the way other programs do, and watches it come by. It needs a desktop to do it on, so it's only run by hand.
    #[test] #[ignore]
    fn device_hears_another_program() {
        use std::path::Path;
        use windows::{Media::{Core::MediaSource, Playback::{MediaPlaybackItem, MediaPlayer}}, Storage::{StorageFile, Streams::RandomAccessStreamReference}};
        let _ = wasapi::initialize_mta();
        let dir = crate::tests_dir().join(format!("nocturne-guests-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // Twenty seconds of nothing at all.
        let (wav, pic) = (dir.join("quiet.wav"), dir.join("pic.png"));
        let n = 44100u32 * 20 * 2;
        let mut b = [b"RIFF".as_slice(), &(36 + n).to_le_bytes(), b"WAVEfmt ", &16u32.to_le_bytes(), &1u16.to_le_bytes(), &1u16.to_le_bytes(), &44100u32.to_le_bytes(), &88200u32.to_le_bytes(), &2u16.to_le_bytes(), &16u16.to_le_bytes(), b"data", &n.to_le_bytes()].concat();
        b.resize(44 + n as usize, 0);
        std::fs::write(&wav, b).unwrap();
        image::RgbImage::from_fn(200, 200, |x, y| image::Rgb([x as u8, y as u8, 200])).save(&pic).unwrap();
        let file = |p: &Path| StorageFile::GetFileFromPathAsync(&HSTRING::from(p.as_os_str())).unwrap().join().unwrap();
        let lib = Arc::new(Library::open(&dir.join("data")).unwrap());
        let heard = Arc::new(Mutex::new(vec![]));
        let h2 = heard.clone();
        let g = Guests::start(lib.clone(), || false, move |g| h2.lock().unwrap().push(g.clone()));
        g.rules(Rules { on: true, history: true, part: 0.2, secs: 240.0, ..Default::default() });
        let p = MediaPlayer::new().unwrap();
        p.SetVolume(0.0).unwrap();
        let item = MediaPlaybackItem::Create(&MediaSource::CreateFromStorageFile(&file(&wav)).unwrap()).unwrap();
        let d = item.GetDisplayProperties().unwrap();
        d.SetType(MediaPlaybackType::Music).unwrap();
        d.MusicProperties().unwrap().SetTitle(&"Glass Rain".into()).unwrap();
        d.MusicProperties().unwrap().SetArtist(&"Mono Ghost".into()).unwrap();
        d.SetThumbnail(&RandomAccessStreamReference::CreateFromFile(&file(&pic)).unwrap()).unwrap();
        item.ApplyDisplayProperties(&d).unwrap();
        p.SetSource(&item).unwrap();
        p.Play().unwrap();
        let until = |say: &str, f: &dyn Fn(&Guest) -> bool| { for _ in 0..60 { if g.now().is_some_and(|x| x.title == "Glass Rain" && f(&x)) { return g.now().unwrap() } std::thread::sleep(Duration::from_millis(100)) } panic!("{say}: {:?}", heard.lock().unwrap()) };
        let x = until("came by", &|x| x.on && x.length > 19.0 && !x.cover.is_empty());
        println!("{x:?}");
        assert_eq!((x.artist.as_str(), x.own, x.of < 0, x.web), ("Mono Ghost", None, true, false));
        assert!(lib.covers.join(format!("{}-128.jpg", x.cover)).exists());
        if x.seek { g.press("seek", 6.0).unwrap(); until("went on", &|x| (6.0..6.6).contains(&x.at)); }
        std::thread::sleep(Duration::from_millis(5600));
        let was = g.now().unwrap().at;
        g.press("pause", 0.0).unwrap();
        let x = until("paused", &|x| !x.on);
        for h in heard.lock().unwrap().iter().flatten() { println!("on {} at {:.2} of {}", h.on, h.at, h.length) }
        assert!((x.at - was).abs() < 1.0 && (11.0..12.6).contains(&x.at), "{was} then {}", x.at);
        std::thread::sleep(Duration::from_millis(400));
        assert_eq!(g.now().unwrap().at, x.at);
        // Enough of it to be written down, and to count.
        assert_eq!(lib.days().unwrap().first().map(|d| (d.plays, d.secs > 5.0 && d.secs < 9.0)), Some((1, true)), "{:?}", lib.days());
        g.press("play", 0.0).unwrap();
        until("on again", &|x| x.on);
        // Left alone, once that's what you want.
        g.rules(Rules { on: true, skip: [x.app.clone()].into(), ..Default::default() });
        for _ in 0..30 { if g.now().is_none() { break } std::thread::sleep(Duration::from_millis(100)) }
        assert!(g.now().is_none());
        p.Close().unwrap();
        println!("{} pieces of news, {:?}, {}", heard.lock().unwrap().len(), lib.days().unwrap(), known_as(&x.app));
        drop(g); drop(lib);
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn names_and_places() {
        for (id, n) in [("Spotify.exe", "Spotify"), ("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify"), ("com.squirrel.TIDAL.TIDAL", "TIDAL"), ("308046B0AF4A39CB", "Firefox"), ("foobar2000.exe", "Foobar2000"), ("", "Another app")] { assert_eq!(guess(id), n) }
        assert!(browser("Chrome", "Google Chrome") && browser("MSEdge", "Microsoft Edge") && browser("308046B0AF4A39CB", "Firefox") && !browser("Spotify.exe", "Spotify"));
        let s = 10_000_000;
        // Told a minute in, twelve seconds ago.
        assert_eq!(place(60 * s, 0, 200 * s, 1000 * s, 1012 * s, 1.0), (72.0, 200.0));
        assert_eq!(place(60 * s, 0, 200 * s, 1000 * s, 1012 * s, 0.0), (60.0, 200.0));
        assert_eq!((place(190 * s, 0, 200 * s, 1000 * s, 1090 * s, 1.0), place(70 * s, 10 * s, 210 * s, 1000 * s, 1000 * s, 1.0)), ((200.0, 200.0), (60.0, 200.0)));
        // Nothing to go by, or a clock that makes no sense.
        assert_eq!((place(0, 0, 0, 0, 1000 * s, 0.0), place(5 * s, 0, 200 * s, 2000 * s, 1000 * s, 1.0)), ((0.0, 0.0), (5.0, 200.0)));
        assert!((windows_now() - 134_000_000_000_000_000).abs() < 10i64.pow(16));
    }
}
