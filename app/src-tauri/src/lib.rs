//! Nocturne's back half: the sound engine, the music library, and what the window may ask of them.
mod asf;
mod audio;
mod away;
mod bee;
mod brainz;
mod bright;
mod companion;
mod covers;
mod convert;
mod cue;
mod desk;
mod feeds;
mod guests;
mod hark;
mod history;
mod library;
mod mascots;
mod mixer;
mod parcels;
mod peek;
mod sitting;
mod pocket;
mod podcasts;
mod stations;
mod tags;
mod wants;
mod words;

use audio::{choir, engine::{AudioSettings, Cmd, Engine, Event, Item, Repeat}, output::{self, DeviceInfo}};
use desk::{Desk, Leave, Options};
use guests::{Guest, Guests};
use history::{Day, Ear, Listen, Past};
use library::{Album, Library, List, Shelf};
use parcels::{Order, Parcel};
use podcasts::{Episode, Fetch, Found, Peek, Pods, Show};
use stations::{Directory, Look, Station};
use wants::Want;
use words::{Match, Web, Words};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, path::{Path, PathBuf}, sync::{Arc, Condvar, Mutex, atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering::Relaxed}, mpsc::channel}, time::{Duration, Instant}};
use windows::Win32::{Foundation::{COLORREF, HWND}, UI::WindowsAndMessaging::{GWL_EXSTYLE, GetForegroundWindow, GetWindowLongPtrW, LWA_ALPHA, SetLayeredWindowAttributes, SetWindowLongPtrW, WS_EX_LAYERED, WS_EX_TRANSPARENT}};
use tauri::{AppHandle, DragDropEvent, Emitter, LogicalSize, Manager, PhysicalPosition, RunEvent, State, WebviewWindow, WindowEvent, window::{ProgressBarState, ProgressBarStatus}};

type Res<T> = Result<T, String>;

struct App { lib: Arc<Library>, pocket: pocket::Pocket, duck: mixer::Duck, hark: hark::Hark, away: away::Away, /** Where a small window was put, and where it's been moved to since by a few pixels. */ crept: Mutex<Option<[(i32, i32); 2]>>, talk: Arc<companion::Talk>, web: Web, brainz: brainz::Brainz, dir: Arc<Directory>, pods: Arc<Pods>, engine: Engine, /** The model for karaoke is on its way. */ fetching: AtomicBool, shapes: Arc<(Mutex<Vec<i64>>, Condvar)>, big: Mutex<Option<Big>>, slim: Mutex<Shape>, veil: Arc<Veil>, opts: Mutex<Options>, measuring: Arc<AtomicBool>, /** Says there may be songs to listen to. */ study: Arc<(Mutex<bool>, Condvar)>, given: Mutex<Option<Given>>, ear: Arc<Mutex<Ear>>, air: Arc<Mutex<Air>>, guests: Guests, parcel: Mutex<Option<parcels::Open>>, stop: AtomicBool }
/// The station that's on, for the history: what it's called, and its picture.
#[derive(Default, Clone)]
struct Air { name: String, cover: String }
impl App { fn opts(&self) -> Options { self.opts.lock().unwrap_or_else(|e| e.into_inner()).clone() } }

/// Where tests put their files. Whatever earlier runs left there goes once it's an hour old.
#[cfg(test)]
pub(crate) fn tests_dir() -> PathBuf {
    static ONCE: std::sync::Once = std::sync::Once::new();
    let d = std::env::temp_dir().join("nocturne-tests");
    std::fs::create_dir_all(&d).unwrap();
    ONCE.call_once(|| for e in std::fs::read_dir(&d).unwrap().flatten() {
        let p = e.path();
        if e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|t| t.as_secs() > 3600)) { let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) }; }
    });
    d
}

/// The full window, while a small one stands in for it.
struct Big { size: LogicalSize<f64>, at: PhysicalPosition<i32>, max: bool }
#[derive(Deserialize, Clone, Copy, PartialEq, Default, Debug)]
#[serde(rename_all = "lowercase")]
enum Shape { #[default] Full, Slim, Mini }

/// How see-through the small window is, and whether the mouse goes through it.
#[derive(Default)]
struct Veil { through: AtomicBool, on: AtomicBool, now: AtomicU8, turn: AtomicU64 }
impl Veil {
    /// Windows takes the see-through part and the click-through part as two marks on the window. Something you've switched to can always be
    /// clicked, so a window that lets the mouse through is one Alt+Tab away from being used.
    /// Says whether the window's the one in front.
    fn put(&self, w: &WebviewWindow) -> bool {
        let Ok(h) = w.hwnd() else { return false };
        let h = HWND(h.0 as _);
        unsafe {
            let (was, on, front) = (GetWindowLongPtrW(h, GWL_EXSTYLE), self.on.load(Relaxed), GetForegroundWindow() == h);
            let through = on && self.through.load(Relaxed) && !front;
            let (glass, pass) = (WS_EX_LAYERED.0 as isize, WS_EX_TRANSPARENT.0 as isize);
            let want = (was & !(glass | pass)) | if on { glass } else { 0 } | if through { pass } else { 0 };
            if want != was { SetWindowLongPtrW(h, GWL_EXSTYLE, want); }
            if on { let _ = SetLayeredWindowAttributes(h, COLORREF(0), self.now.load(Relaxed), LWA_ALPHA); peek::fade(h, self.now.load(Relaxed)); sitting::fade(self.now.load(Relaxed)); }
            front
        }
    }
}

#[derive(Serialize)]
struct Start { shelf: Shelf, folders: Vec<String>, saved: HashMap<String, String>, covers: PathBuf, audio: AudioSettings, options: Options, lists: Vec<List>, stations: Vec<Station>, shows: Vec<Show>, waiting: Vec<Episode>, given: Option<Given>, version: &'static str, data: PathBuf, mascots: Vec<serde_json::Value>, /** Only after the window's been away. */ back: Option<away::Back> }

/// Files and folders dropped on the window, or handed over by Explorer. `parcel` is music that isn't in the library yet.
#[derive(Serialize, Clone, Default)]
struct Given { folders: usize, songs: Vec<i64>, lists: usize, lost: usize, parcel: Vec<PathBuf>, mascot: Option<String> }

#[derive(Serialize, Clone)]
struct Playing { id: i64, i: usize, at: f64 }
/// A station's song, from when it's heard.
#[derive(Serialize, Clone)]
struct Heard { id: i64, at: f64, name: String }

#[tauri::command(async)]
fn start(app: State<App>) -> Res<Start> {
    let options = app.opts();
    let on = app.engine.sh.lock().playing;
    // Whatever the last window was in the middle of, karaoke isn't on in this one.
    app.engine.sh.sing.store(1f32.to_bits(), Relaxed);
    app.engine.sh.send(Cmd::Sing(false));
    Ok(Start { back: app.away.left(on), shelf: app.lib.shelf(options.short)?, folders: app.lib.folders()?, saved: app.lib.saved()?, covers: app.lib.covers.clone(), audio: app.engine.sh.lock().settings.clone(), options, lists: app.lib.lists()?, stations: app.lib.stations()?, shows: app.lib.shows()?, waiting: app.lib.waiting()?, given: app.given.lock().unwrap_or_else(|e| e.into_inner()).take(), version: env!("CARGO_PKG_VERSION"), data: app.lib.dir.clone(), mascots: mascots::all(&app.lib.dir) })
}
/// The key for talking went down or came up, in the window.
#[tauri::command]
fn listen(app: State<App>, on: bool) { app.hark.hold(on) }
/// Saves the options and puts them to work. Hands back the shortcuts that other programs already have.
#[tauri::command]
fn options(h: AppHandle, app: State<App>, set: Options) -> Res<Vec<String>> {
    desk::boot(set.boot)?;
    app.lib.save("options", &serde_json::to_string(&set).map_err(|e| e.to_string())?)?;
    // What's on when history's switched off is left out from there.
    if !set.history { app.ear.lock().unwrap_or_else(|e| e.into_inner()).start(None) }
    app.guests.rules(set.guests());
    app.engine.sh.room.store(set.duck, Relaxed);
    app.duck.rules(set.room());
    app.pocket.rules(set.pocket());
    *app.opts.lock().unwrap_or_else(|e| e.into_inner()) = set.clone();
    if set.study { nudge(&app.study) }
    let taken = desk::apply(&h, &set);
    app.pocket.set(set.phone, set.phone_port)?;
    Ok(taken)
}
/// Phones that were paired.
#[tauri::command]
fn phones(app: State<App>) -> Res<Vec<pocket::Phone>> { app.lib.phones() }
#[tauri::command]
fn drop_phone(app: State<App>, id: i64) -> Res<()> { app.lib.drop_phone(id) }
/// A code for pairing one, for as long as it's shown.
#[tauri::command]
fn invite(app: State<App>) -> Res<pocket::Invite> { app.pocket.invite() }
#[tauri::command]
fn uninvite(app: State<App>) { app.pocket.uninvite() }
#[tauri::command(async)]
fn now(h: AppHandle, now: desk::Now) { desk::now(&h, &now) }
/// How far along the song is, on the button in the taskbar. None takes it away.
#[tauri::command]
fn progress(w: WebviewWindow, part: Option<u64>, on: bool) { let _ = w.set_progress_bar(ProgressBarState { status: Some(match (part, on) { (None, _) => ProgressBarStatus::None, (_, true) => ProgressBarStatus::Normal, _ => ProgressBarStatus::Paused }), progress: part }); }
#[tauri::command]
fn zoom(w: WebviewWindow, k: f64) -> Res<()> { w.set_zoom(k.clamp(0.7, 1.8)).map_err(|e| e.to_string()) }
#[tauri::command(async)]
fn save(app: State<App>, key: String, value: String) -> Res<()> { app.lib.save(&format!("ui.{key}"), &value) }

// ---- the library
fn scan(h: &AppHandle) {
    let h = h.clone();
    std::thread::spawn(move || {
        let lib = h.state::<App>().lib.clone();
        // A window can only take in so many covers at once.
        let last = std::cell::Cell::new(None::<Instant>);
        let r = lib.scan_showing(|done, of| { let _ = h.emit("scan", (done, of)); }, |c| if last.get().is_none_or(|t| t.elapsed().as_millis() >= 45) { last.set(Some(Instant::now())); let _ = h.emit("found", c); });
        if let Err(e) = r { let _ = h.emit("trouble", format!("Couldn't finish looking through your music: {e}")); }
        found(&h);
        let _ = h.emit("scanned", ());
        nudge(&h.state::<App>().study);
    });
}
/// Says so if something on the want list has turned up.
fn found(h: &AppHandle) { if let Ok(l) = h.state::<App>().lib.settle() && !l.is_empty() { let _ = h.emit("got", l); } }
/// Whatever was dropped on the window: folders are added, songs are played, playlists are read.
fn take(h: &AppHandle, paths: &[PathBuf]) -> Given {
    let (lib, mut g, mut loose) = (&h.state::<App>().lib, Given::default(), vec![]);
    for p in paths {
        let kind = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        if p.is_dir() { if p.to_str().is_some_and(|p| lib.add_folder(p).is_ok()) { g.folders += 1 } }
        else if kind == "m3u" || kind == "m3u8" { match lib.read_list(p) { Ok(_) => g.lists += 1, Err(_) => g.lost += 1 } }
        else if kind == "mascot" { match mascots::add(&lib.dir, p) { Ok(id) => g.mascot = Some(id), Err(e) => { eprintln!("{e}"); g.lost += 1 } } }
        else if let l = lib.all_in(p) && !l.is_empty() { g.songs.extend(l) }
        else if p.is_file() && (kind == "zip" || parcels::is_song(p)) { g.parcel.push(p.clone()) }
        else { loose.push(p.clone()) }
    }
    // A cover or a booklet goes along with the songs it was dropped with. By itself there's nothing to do with one.
    if g.parcel.iter().any(|p| parcels::is_song(p)) { g.parcel.extend(loose) } else { g.lost += loose.len() }
    if g.folders > 0 { scan(h); desk::watch(h, h.state::<App>().opts().watch) }
    g
}
#[tauri::command(async)]
fn shelf(app: State<App>) -> Res<Shelf> { app.lib.shelf(app.opts().short) }
#[tauri::command(async)]
fn folders(app: State<App>) -> Res<Vec<String>> { app.lib.folders() }
#[tauri::command(async)]
fn add_folder(h: AppHandle, app: State<App>, path: String) -> Res<Vec<String>> { app.lib.add_folder(&path)?; scan(&h); desk::watch(&h, app.opts().watch); app.lib.folders() }
#[tauri::command(async)]
fn drop_folder(h: AppHandle, app: State<App>, path: String) -> Res<Vec<String>> { app.lib.drop_folder(&path)?; desk::watch(&h, app.opts().watch); app.lib.folders() }
#[tauri::command]
fn rescan(h: AppHandle, app: State<App>, all: bool) -> Res<()> { if all { app.lib.stale()? } scan(&h); Ok(()) }
/// Measures how loud every song is that doesn't say so itself, one at a time and out of the way of everything else.
#[tauri::command]
fn measure(h: AppHandle, app: State<App>, on: bool) {
    let (go, lib) = (app.measuring.clone(), app.lib.clone());
    if go.swap(on, Relaxed) || !on { return }
    std::thread::spawn(move || {
        calm();
        let todo = lib.unmeasured().unwrap_or_default();
        for (n, id) in todo.iter().enumerate() {
            if !go.load(Relaxed) { break }
            let _ = h.emit("measured", (n, todo.len()));
            let _ = lib.listen(*id);
        }
        go.store(false, Relaxed);
        let _ = h.emit("measured", (0, 0));
        let _ = h.emit("scanned", ());
    });
}
#[tauri::command(async)]
fn rate(app: State<App>, ids: Vec<i64>, stars: u8) -> Res<()> { app.lib.rate(&ids, stars) }
#[tauri::command(async)]
fn love(app: State<App>, ids: Vec<i64>, on: bool) -> Res<()> { if on { sitting::fond() } app.lib.love(&ids, on) }
#[tauri::command(async)]
fn lists(app: State<App>) -> Res<Vec<List>> { app.lib.lists() }
#[tauri::command(async)]
fn keep_list(app: State<App>, id: Option<i64>, name: String, rules: Option<String>, ids: Vec<i64>) -> Res<List> { app.lib.keep_list(id, &name, rules.as_deref(), &ids) }
#[tauri::command(async)]
fn drop_list(app: State<App>, id: i64) -> Res<()> { app.lib.drop_list(id) }
#[tauri::command(async)]
fn read_list(app: State<App>, path: String) -> Res<(List, usize)> { app.lib.read_list(Path::new(&path)) }
#[tauri::command(async)]
fn from_bee(app: State<App>, path: String) -> Res<bee::Brought> { app.lib.from_bee(Path::new(&path)) }
/// What's going out right now, pitch by pitch, for the equalizer to draw behind its curve.
#[tauri::command(async)]
fn spectrum(app: State<App>, n: usize) -> Vec<f32> { app.engine.sh.scope.look(n.clamp(8, 512)) }
/// The same for a visualizer, with the sound itself after it. It's asked for with every picture, so it goes as plain bytes.
#[tauri::command(async)]
fn sound(app: State<App>, n: usize) -> tauri::ipc::Response { tauri::ipc::Response::new(app.engine.sh.scope.picture(n.clamp(8, 512)).iter().flat_map(|v| v.to_le_bytes()).collect::<Vec<u8>>()) }
/// An equalizer setting from Peace, Equalizer APO or AutoEq. They're small, so anything big is something else.
#[tauri::command(async)]
fn read_text(path: String) -> Res<String> {
    let b = std::fs::read(&path).map_err(|e| e.to_string())?;
    if b.len() > 1 << 20 { return Err("that file is too big to be an equalizer setting".into()) }
    Ok(match &b[..] {
        [0xff, 0xfe, rest @ ..] => String::from_utf16_lossy(&rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>()),
        _ => String::from_utf8_lossy(&b).trim_start_matches('\u{feff}').into(),
    })
}
#[tauri::command(async)]
fn write_text(path: String, text: String) -> Res<()> { std::fs::write(path, text).map_err(|e| e.to_string()) }
/// Keeps a copy of a picture to go behind the panes, no bigger than a 4K screen, and a small one to choose it by.
#[tauri::command(async)]
fn add_wall(app: State<App>, path: String) -> Res<String> {
    let b = std::fs::read(&path).map_err(|e| e.to_string())?;
    let img = image::load_from_memory(&b).map_err(|_| "that file isn’t a picture this can read")?;
    let (dir, name) = (app.lib.dir.join("walls"), covers::name(&b));
    for (most, end) in [(3840, ""), (320, "-s")] {
        let i = if img.width().max(img.height()) > most { img.resize(most, most, image::imageops::FilterType::Triangle) } else { img.clone() };
        let f = std::io::BufWriter::new(std::fs::File::create(dir.join(format!("{name}{end}.jpg"))).map_err(|e| e.to_string())?);
        image::codecs::jpeg::JpegEncoder::new_with_quality(f, 92).encode_image(&i.to_rgb8()).map_err(|e| e.to_string())?;
    }
    Ok(name)
}
/// Lets go of our copy. The picture it came from stays where it is.
#[tauri::command(async)]
fn drop_wall(app: State<App>, name: String) -> Res<()> {
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric()) { return Err("that isn’t one of the backgrounds".into()) }
    for end in ["", "-s"] { let _ = std::fs::remove_file(app.lib.dir.join("walls").join(format!("{name}{end}.jpg"))); }
    Ok(())
}
#[tauri::command(async)]
fn add_art(app: State<App>, path: String) -> Res<String> {
    if std::fs::metadata(&path).map_err(|e| e.to_string())?.len() > covers::MODEL as u64 { return Err("that file is too big".into()) }
    covers::portrait(&app.lib.dir.join("art"), &std::fs::read(&path).map_err(|e| e.to_string())?)
}
/// The names of her pictures are ours: letters and digits.
fn plain(name: &str) -> Res<&str> { if !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric()) { Ok(name) } else { Err("that isn’t one of the pictures".into()) } }
/// A model of her, as it is.
#[tauri::command(async)]
fn read_art(app: State<App>, name: String) -> Res<tauri::ipc::Response> { Ok(tauri::ipc::Response::new(std::fs::read(app.lib.dir.join("art").join(format!("{}.anima", plain(&name)?))).map_err(|_| "that model’s file is missing".to_string())?)) }
/// The picture comes as it is, and its name beside it.
#[tauri::command(async)]
fn keep_still(app: State<App>, request: tauri::ipc::Request) -> Res<()> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("there’s no picture".into()) };
    let name = request.headers().get("name").and_then(|n| n.to_str().ok()).unwrap_or("");
    covers::still(&app.lib.dir.join("art"), plain(name)?, data)
}
/// Lets go of our copy, like a background's.
#[tauri::command(async)]
fn drop_art(app: State<App>, name: String) -> Res<()> {
    for end in ["webp", "anima"] { let _ = std::fs::remove_file(app.lib.dir.join("art").join(format!("{}.{end}", plain(&name)?))); }
    Ok(())
}
#[tauri::command(async)]
fn mascots(app: State<App>) -> Vec<serde_json::Value> { mascots::all(&app.lib.dir) }
#[tauri::command(async)]
fn add_mascot(app: State<App>, path: String) -> Res<String> { mascots::add(&app.lib.dir, Path::new(&path)) }
#[tauri::command(async)]
fn drop_mascot(app: State<App>, id: String) -> Res<()> { mascots::drop(&app.lib.dir, &id) }
#[tauri::command(async)]
fn write_list(app: State<App>, path: String, ids: Vec<i64>) -> Res<()> { app.lib.write_list(Path::new(&path), &ids) }
#[tauri::command(async)]
fn back_up(app: State<App>, path: String) -> Res<()> { app.lib.back_up(Path::new(&path)) }
/// The window starts over afterwards, so it needn't be told what changed.
#[tauri::command(async)]
fn restore(h: AppHandle, app: State<App>, path: String) -> Res<()> {
    app.engine.sh.pause();
    app.lib.restore(Path::new(&path))?;
    let saved = app.lib.saved()?;
    let set = AudioSettings::read(saved.get("audio"));
    let mut opts: Options = saved.get("options").and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default();
    // That one is Windows' to say, not the copy's.
    opts.boot = desk::boots();
    *app.opts.lock().unwrap_or_else(|e| e.into_inner()) = opts;
    app.engine.sh.send(Cmd::Set(set));
    scan(&h);
    Ok(())
}
#[tauri::command(async)]
fn set_cover(app: State<App>, album: i64, path: Option<String>) -> Res<Album> { app.lib.set_cover(album, path.as_deref().map(Path::new)) }
#[tauri::command(async)]
fn read_tags(app: State<App>, ids: Vec<i64>) -> Vec<tags::Said> { app.lib.read_tags(&ids) }
#[tauri::command(async)]
fn write_tags(h: AppHandle, app: State<App>, edits: Vec<tags::Edit>) -> Res<tags::Done> {
    let r = app.lib.write_tags(&edits, |n| { let _ = h.emit("tagging", (n, edits.len())); });
    let _ = h.emit("scanned", ());
    r
}
#[tauri::command(async)]
fn undo_tags(h: AppHandle, app: State<App>) -> Res<tags::Done> { let r = app.lib.undo_tags(|_| {}); let _ = h.emit("scanned", ()); r }
#[tauri::command(async)]
fn last_edit(app: State<App>) -> Res<Option<tags::Last>> { app.lib.last_edit() }
#[tauri::command(async)]
fn find_tags(app: State<App>, ask: brainz::Ask) -> Res<Vec<brainz::Found>> { app.brainz.find(&ask) }
#[tauri::command(async)]
fn open_album(app: State<App>, id: String, recording: String, songs: Vec<brainz::Mine>) -> Res<brainz::Whole> { app.brainz.open(&id, &recording, &songs) }
#[tauri::command(async)]
fn find_cover(app: State<App>, id: String, group: String) -> Res<Option<brainz::Art>> { app.brainz.cover(&app.lib, &id, &group) }
#[tauri::command(async)]
fn peek_cover(app: State<App>, path: String) -> Res<tags::Pic> { app.lib.peek_cover(Path::new(&path)) }
#[tauri::command(async)]
fn lyrics(app: State<App>, id: i64) -> Res<Words> { app.lib.lyrics(id) }
#[tauri::command(async)]
fn find_lyrics(app: State<App>, id: i64, again: bool) -> Res<Words> { app.lib.find_lyrics(&app.web, id, again) }
#[tauri::command(async)]
fn search_lyrics(app: State<App>, q: String) -> Res<Vec<Match>> { app.lib.search_lyrics(&app.web, &q) }
#[tauri::command(async)]
fn sung(app: State<App>, q: String) -> Res<Vec<words::Sung>> { app.lib.sung(&q) }
#[tauri::command(async)]
fn pick_lyrics(app: State<App>, id: i64, pick: i64) -> Res<Words> { app.lib.pick_lyrics(&app.web, id, pick) }
#[tauri::command(async)]
fn hide_lyrics(app: State<App>, id: i64, hide: bool) -> Res<Words> { app.lib.hide_lyrics(id, hide) }
#[tauri::command(async)]
fn shift_lyrics(app: State<App>, id: i64, shift: f64) -> Res<Words> { app.lib.shift_lyrics(id, shift) }
#[tauri::command(async)]
fn reveal(app: State<App>, id: i64) -> Res<()> {
    use std::os::windows::process::CommandExt;
    let p = cue::file(&app.lib.path(id)?);
    if !p.exists() { return Err("the file isn’t there any more".into()) }
    // Explorer reads its own command line, and wants quotes around just the path. A path can't have quotes in it.
    std::process::Command::new("explorer").raw_arg(format!("/select,\"{}\"", p.display())).spawn().map(drop).map_err(|e| e.to_string())
}
#[tauri::command]
fn show_data(app: State<App>) { let _ = std::process::Command::new("explorer").arg(&app.lib.dir).spawn(); }
/// Asks for songs' shapes. Each arrives as a `shape` event. A new request replaces the last one: only what's on screen matters.
#[tauri::command]
fn shapes(app: State<App>, ids: Vec<i64>) { *app.shapes.0.lock().unwrap_or_else(|e| e.into_inner()) = ids; app.shapes.1.notify_one(); }

// ---- Lunaris. What she may do to the library goes through the page like anything you click; only talking to a model is done here
#[tauri::command(async)]
fn ai_place(url: String) -> Res<companion::Place> { companion::place(&url) }
#[tauri::command(async)]
fn ai_key(url: String, key: Option<String>) -> Res<()> { companion::set_key(&url, key.as_deref()) }
#[tauri::command(async)]
fn ai_around(app: State<App>) -> Vec<companion::Server> { app.talk.around() }
#[tauri::command(async)]
fn ai_models(app: State<App>, kind: companion::Kind, url: String) -> Res<Vec<companion::Model>> { app.talk.models(&app.lib, kind, &url) }
#[tauri::command(async)]
fn ai_room(app: State<App>, url: String, model: String) -> Option<u64> { app.talk.room(&url, &model) }
/// Some answers take minutes, so they get a thread meant for waiting.
#[tauri::command]
async fn ai_ask(app: State<'_, App>, id: u64, kind: companion::Kind, url: String, body: String, on: tauri::ipc::Channel<String>) -> Res<()> {
    let (talk, lib) = (app.talk.clone(), app.lib.clone());
    tauri::async_runtime::spawn_blocking(move || { talk.ask(&lib, id, kind, &url, &body, |d| on.send(d.into()).is_ok())?; on.send("[END]".into()).map_err(|e| e.to_string()) }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn ai_stop(app: State<App>, id: u64) { app.talk.stop(id) }

// ---- what's been heard. Days are said like 2026-12-24, and the last one in a stretch isn't part of it
/// What another program is playing, up to this moment.
#[tauri::command]
fn guest(app: State<App>) -> Option<Guest> { app.guests.now() }
#[tauri::command(async)]
fn guest_do(app: State<App>, what: String, at: Option<f64>) -> Res<()> { app.guests.press(&what, at.unwrap_or(0.0)) }
#[tauri::command(async)]
fn guest_open(id: String) -> Res<()> { guests::open(&id) }
/// How loud another program is in Windows' mixer, and turning it up or down.
#[tauri::command(async)]
fn guest_volume(id: String, v: Option<f32>) -> Option<f32> { mixer::volume(&id, v) }
/// The programs in the mixer: their file, their name, and whether people talk on them.
#[tauri::command(async)]
fn talkers() -> Vec<(String, String, bool)> { mixer::programs() }

#[tauri::command(async)]
fn days(app: State<App>) -> Res<Vec<Day>> { app.lib.days() }
#[tauri::command(async)]
fn past(app: State<App>, from: String, to: String) -> Res<Past> { app.lib.past(&from, &to) }
#[tauri::command(async)]
fn listens(app: State<App>, from: String, to: String, skip: u32) -> Res<Vec<Listen>> { app.lib.listens(&from, &to, skip) }
#[tauri::command(async)]
fn forget(app: State<App>, id: Option<i64>) -> Res<()> { app.lib.forget(id) }

// ---- the want list, and music that arrives as a download
#[tauri::command(async)]
fn wants(app: State<App>) -> Res<Vec<Want>> { app.lib.wants() }
#[tauri::command(async)]
fn want(app: State<App>, song: Want) -> Res<Vec<Want>> { app.lib.want(&song) }
#[tauri::command(async)]
fn unwant(app: State<App>, ids: Vec<i64>) -> Res<Vec<Want>> { app.lib.unwant(&ids) }
/// How much of a parcel's been read or written, a few times a second.
fn unpacking(h: AppHandle) -> impl Fn(u64, u64) { let last = Mutex::new(Instant::now()); move |n, of| { let mut l = last.lock().unwrap_or_else(|e| e.into_inner()); if n >= of || l.elapsed().as_millis() > 80 { *l = Instant::now(); let _ = h.emit("unpacking", (n, of)); } } }
#[tauri::command(async)]
fn look_through(h: AppHandle, app: State<App>, paths: Vec<PathBuf>) -> Res<Parcel> {
    app.stop.store(false, Relaxed);
    let tell = unpacking(h.clone());
    let (p, open) = app.lib.look_through(&paths, &|n, of| { tell(n, of); !app.stop.load(Relaxed) })?;
    *app.parcel.lock().unwrap_or_else(|e| e.into_inner()) = Some(open);
    Ok(p)
}
/// Files what was picked, and says which songs they are now.
#[tauri::command(async)]
fn file_away(h: AppHandle, app: State<App>, orders: Vec<Order>) -> Res<Vec<i64>> {
    app.stop.store(false, Relaxed);
    let had = app.parcel.lock().unwrap_or_else(|e| e.into_inner());
    let l = app.lib.file_away(had.as_ref().ok_or("there’s nothing to add any more")?, &orders, &unpacking(h.clone()), &app.stop)?;
    drop(had);
    found(&h);
    nudge(&app.study);
    Ok(l.iter().flat_map(|p| app.lib.all_in(p)).collect())
}
/// Opens the folder that copies went to.
#[tauri::command(async)]
fn show_out(folder: PathBuf) -> Res<()> {
    if !folder.is_absolute() || !folder.is_dir() { return Err("that folder isn’t there anymore".into()) }
    std::process::Command::new("explorer").arg(folder).spawn().map(|_| ()).map_err(|e| e.to_string())
}
/// Makes copies of songs in another format. `unpacking` says how far it is, as only one of the two is ever open.
#[tauri::command(async)]
fn convert(h: AppHandle, app: State<App>, order: convert::Order) -> Res<convert::Made> {
    app.stop.store(false, Relaxed);
    let last = Mutex::new(Instant::now());
    app.lib.convert(&order, &|n, of| { let mut l = last.lock().unwrap_or_else(|e| e.into_inner()); if n >= of || l.elapsed().as_millis() > 80 { *l = Instant::now(); let _ = h.emit("unpacking", (n, of)); } }, &app.stop)
}
/// How a song goes from moment to moment, for pictures that move with it.
#[tauri::command(async)]
fn score(app: State<App>, id: i64) -> Res<audio::ears::Score> { app.lib.score(id) }
/// How the station that's on goes around now, from what's already here of the next few seconds.
#[tauri::command(async)]
fn pulse(app: State<App>) -> Option<audio::pulse::Beat> { app.engine.sh.beat() }
/// Calls off whatever's being read or written.
#[tauri::command]
fn stop_filing(app: State<App>) { app.stop.store(true, Relaxed) }

// ---- radio
#[tauri::command(async)]
fn find_stations(app: State<App>, q: String, tag: String, country: String, from: usize) -> Res<(Vec<Station>, bool)> { app.dir.find(&q, &tag, &country, from) }
#[tauri::command(async)]
fn keep_station(app: State<App>, station: Station) -> Res<Station> { app.lib.keep_station(&station) }
#[tauri::command(async)]
fn drop_station(app: State<App>, id: i64) -> Res<()> { app.lib.drop_station(id) }
#[tauri::command(async)]
fn order_stations(app: State<App>, ids: Vec<i64>) -> Res<()> { app.lib.order_stations(&ids) }
/// `or` is a name to draw a picture for, if there's no logo that works.
#[tauri::command(async)]
fn logo(app: State<App>, url: String, or: Option<String>) -> Res<Option<Look>> { app.lib.logo(&app.dir, &url, or.as_deref()) }
/// Plays a station. The window makes up the id, below nought so it can't be mistaken for a song's.
#[tauri::command]
fn tune(app: State<App>, id: i64, url: String, uuid: String, play: bool, name: String, cover: String) {
    *app.air.lock().unwrap_or_else(|e| e.into_inner()) = Air { name, cover };
    app.away.tuned(id.min(-1));
    app.engine.sh.send(Cmd::Queue { items: vec![Item { id: id.min(-1), live: Some(url.into()), ..Default::default() }], i: 0, at: Some(0.0), play });
    if play && app.opts().tell { let d = app.dir.clone(); std::thread::spawn(move || d.count(&uuid)); }
}

// ---- podcasts
#[tauri::command(async)]
fn find_shows(app: State<App>, q: String, kind: String, country: String) -> Res<Vec<Found>> { app.pods.find(&q, &kind, &country) }
/// A look at a show before following it, by its feed's address or a page that has one.
#[tauri::command(async)]
fn peek_show(app: State<App>, url: String) -> Res<Peek> { app.pods.peek(&app.lib, &url) }
#[tauri::command(async)]
fn follow_show(app: State<App>, url: String) -> Res<Show> { app.pods.follow(&app.lib, &app.dir, &url) }
#[tauri::command(async)]
fn drop_show(h: AppHandle, app: State<App>, id: i64) -> Res<()> { for e in app.lib.episodes(id)? { app.pods.stop_fetch(e.id, &teller(&h)) } app.lib.drop_show(id) }
#[tauri::command(async)]
fn shows(app: State<App>) -> Res<Vec<Show>> { app.lib.shows() }
/// Looks for new episodes, of one show or of them all. `looked` says how far it's got. None means it was looking already.
#[tauri::command(async)]
fn look_shows(h: AppHandle, app: State<App>, id: Option<i64>) -> Res<Option<usize>> { app.pods.look(&app.lib, &app.dir, id, |done, of| { let _ = h.emit("looked", (done, of)); }) }
#[tauri::command(async)]
fn episodes(app: State<App>, show: i64) -> Res<Vec<Episode>> { app.lib.episodes(show) }
#[tauri::command(async)]
fn waiting(app: State<App>) -> Res<Vec<Episode>> { app.lib.waiting() }
#[tauri::command(async)]
fn notes(app: State<App>, id: i64) -> Res<String> { app.lib.notes(id) }
#[tauri::command(async)]
fn mark_episodes(app: State<App>, ids: Vec<i64>, heard: bool) -> Res<()> { app.lib.mark_episodes(&ids, heard) }
#[tauri::command(async)]
fn spot(app: State<App>, id: i64, at: f64) -> Res<()> { app.lib.spot(id, at) }
fn teller(h: &AppHandle) -> Arc<dyn Fn(Fetch) + Send + Sync> { let h = h.clone(); Arc::new(move |f| { let _ = h.emit("fetch", f); }) }
/// Downloads an episode. How it's going arrives as `fetch` events.
#[tauri::command(async)]
fn fetch_episode(h: AppHandle, app: State<App>, id: i64, first: bool) { app.pods.fetch(&app.lib, id, first, teller(&h)) }
#[tauri::command(async)]
fn stop_fetch(h: AppHandle, app: State<App>, id: i64) { app.pods.stop_fetch(id, &teller(&h)) }
#[tauri::command(async)]
fn drop_episode(app: State<App>, id: i64) -> Res<Episode> { app.lib.drop_episode(id) }
/// Plays an episode, by itself. It isn't on the list of songs, so nothing comes after it.
#[tauri::command(async)]
fn episode(app: State<App>, id: i64, at: f64, play: bool, speed: f64) -> Res<()> { let i = app.lib.episode_item(id, speed)?; app.engine.sh.send(Cmd::Queue { items: vec![i], i: 0, at: Some(at.max(0.0)), play }); Ok(()) }
#[tauri::command]
fn speed(app: State<App>, v: f32) { app.engine.sh.send(Cmd::Speed(v.clamp(0.5, 3.0))) }
#[tauri::command(async)]
fn show_speed(app: State<App>, id: i64, speed: Option<f64>) -> Res<()> { app.lib.show_speed(id, speed) }
#[tauri::command(async)]
fn read_shows(h: AppHandle, app: State<App>, path: String) -> Res<(usize, usize, usize)> { app.pods.read_shows(&app.lib, &app.dir, Path::new(&path), |done, of| { let _ = h.emit("looked", (done, of)); }) }
#[tauri::command(async)]
fn write_shows(app: State<App>, path: String) -> Res<usize> { app.lib.write_shows(Path::new(&path)) }
#[tauri::command(async)]
fn pods_folder(app: State<App>) -> PathBuf { app.lib.pods_folder() }
#[tauri::command(async)]
fn set_pods_folder(app: State<App>, path: Option<String>) -> Res<PathBuf> { app.lib.set_pods_folder(path.as_deref()) }
/// Opens a link from a show's notes in the browser. Only ever a web address: they're written by strangers.
#[tauri::command(async)]
fn open_link(url: String) -> Res<()> {
    let u = url::Url::parse(&url).ok().filter(|u| matches!(u.scheme(), "http" | "https") && u.host_str().is_some()).ok_or("that isn’t a web address")?;
    std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", u.as_str()]).spawn().map(drop).map_err(|e| e.to_string())
}

// ---- playing
#[tauri::command(async)]
fn queue(app: State<App>, ids: Vec<i64>, i: usize, at: Option<f64>, play: bool) -> Res<()> { let items = app.lib.items(&ids)?; app.engine.sh.send(Cmd::Queue { items, i, at, play }); Ok(()) }
#[tauri::command]
fn jump(app: State<App>, i: usize) { app.engine.sh.send(Cmd::Jump(i)) }
/// Whether to stop after this song.
#[tauri::command]
fn last(app: State<App>, on: bool) { app.engine.sh.send(Cmd::Last(on)) }
#[tauri::command]
fn seek(app: State<App>, at: f64) { app.engine.sh.send(Cmd::Seek(at)) }
#[tauri::command]
fn play(app: State<App>, on: bool) { app.engine.sh.play(on) }
#[tauri::command]
fn repeat(app: State<App>, how: Repeat) { app.engine.sh.send(Cmd::Repeat(how)) }
/// 0 to 1, as the sound is multiplied. At 1 it isn't touched at all.
#[tauri::command]
fn volume(app: State<App>, v: f32) { app.engine.sh.volume.store(v.clamp(0.0, 1.0).to_bits(), Relaxed) }
/// Karaoke: whether to look for the singing, and how much of it to leave in, 0 to 1.
#[tauri::command]
fn sing(app: State<App>, on: bool, left: f32) {
    app.engine.sh.sing.store(if on { left.clamp(0.0, 1.0) } else { 1.0 }.to_bits(), Relaxed);
    app.engine.sh.send(Cmd::Sing(on));
}
/// Whether the model that finds the singing properly is here, how big it is, and how many bytes finished songs take up.
#[tauri::command(async)]
fn singer(app: State<App>) -> (bool, u64, u64) { app.engine.sh.choir.get().map_or((false, 0, 0), |c| (c.able(), choir::SIZE, c.size())) }
/// How the singer's mouth goes in a song: whether that's all of it, and then a byte for every 1760th of 44100 Hz. `choir` says what's in them.
#[tauri::command(async)]
fn lips(app: State<App>, id: i64, at: f64) -> Res<tauri::ipc::Response> {
    let (l, all) = app.engine.sh.choir.get().ok_or("Karaoke isn’t ready.")?.lips(&app.lib.path(id)?, at);
    Ok(tauri::ipc::Response::new([vec![all as u8], l].concat()))
}
#[tauri::command(async)]
fn hush_lips(app: State<App>) { if let Some(c) = app.engine.sh.choir.get() { c.hush() } }
/// Downloads it. Only one at a time, and `drop_singer` stops it.
#[tauri::command(async)]
fn get_singer(h: AppHandle, app: State<App>) -> Res<()> {
    let c = app.engine.sh.choir.get().ok_or("Karaoke isn’t ready.")?;
    if app.fetching.swap(true, Relaxed) { return Err(String::new()) }
    let last = std::cell::Cell::new(Instant::now());
    let r = c.fetch(&choir::agent(), &|n| { if last.get().elapsed().as_millis() > 100 { last.set(Instant::now()); let _ = h.emit("singer", (n, choir::SIZE)); } app.fetching.load(Relaxed) });
    app.fetching.store(false, Relaxed);
    let _ = h.emit("singer", (0, 0));
    r
}
/// Forgets the finished songs, or the model as well.
#[tauri::command(async)]
fn drop_singer(app: State<App>, model: bool) { if app.fetching.swap(false, Relaxed) { return } if let Some(c) = app.engine.sh.choir.get() { c.clear(model) } }
#[tauri::command(async)]
fn devices() -> Res<Vec<DeviceInfo>> { output::devices() }
/// While something's being dragged there's no need to write down every step of the way.
#[tauri::command(async)]
fn audio(app: State<App>, set: AudioSettings, keep: bool) -> Res<()> { if keep { app.lib.save("audio", &serde_json::to_string(&set).map_err(|e| e.to_string())?)? } app.engine.sh.send(Cmd::Set(set)); Ok(()) }

const SLIM: f64 = 64.0;
/// As small as the mini window gets.
const MINI: (f64, f64) = (330.0, 214.0);

/// Remembers where a small window was left, and how big.
fn keep_spot(w: &WebviewWindow) {
    let app = w.state::<App>();
    let name = match *app.slim.lock().unwrap_or_else(|e| e.into_inner()) { Shape::Full => return, Shape::Slim => "slim", Shape::Mini => "mini" };
    if w.is_minimized().unwrap_or(true) { return }
    if let (Ok(p), Ok(s), Ok(k)) = (w.outer_position(), w.inner_size(), w.scale_factor()) { let ((x, y), s) = (home(&app, p), s.to_logical::<f64>(k)); let _ = app.lib.save(name, &format!("[{x},{y},{},{}]", s.width.round(), s.height.round())); }
}
/// Where a small window belongs: where you put it, even if it's been moved a few pixels since.
fn home(app: &App, at: PhysicalPosition<i32>) -> (i32, i32) { let at = (at.x, at.y); match *app.crept.lock().unwrap_or_else(|e| e.into_inner()) { Some([home, now]) if now == at => home, _ => at } }
/// Moves a small window by a pixel, so nothing sits on the same spot of an OLED screen for hours. It wanders over a few pixels and back,
/// away from the edge of the screen.
#[tauri::command]
fn creep(app: State<App>, w: WebviewWindow, step: i32) {
    if *app.slim.lock().unwrap_or_else(|e| e.into_inner()) == Shape::Full || w.is_minimized().unwrap_or(true) || !w.is_visible().unwrap_or(false) { return }
    let (Ok(at), Ok(s), Ok(Some(m))) = (w.outer_position(), w.outer_size(), w.current_monitor()) else { return };
    let home = home(&app, at);
    let to = wander(step, home, (s.width as i32, s.height as i32), (m.position().x, m.position().y), (m.size().width as i32, m.size().height as i32));
    *app.crept.lock().unwrap_or_else(|e| e.into_inner()) = (to != home).then_some([home, to]);
    let _ = w.set_position(PhysicalPosition::new(to.0, to.1));
}
/// Seven places across, five down, never more than a pixel at a time.
fn wander(step: i32, home: (i32, i32), size: (i32, i32), at: (i32, i32), room: (i32, i32)) -> (i32, i32) {
    let there_and_back = |n: i32, far: i32| far - (n.rem_euclid(far * 2) - far).abs();
    let inwards = |home: i32, size: i32, at: i32, room: i32| if home + size / 2 > at + room / 2 { -1 } else { 1 };
    (home.0 + there_and_back(step, 6) * inwards(home.0, size.0, at.0, room.0), home.1 + there_and_back(step / 7, 4) * inwards(home.1, size.1, at.1, room.1))
}

#[cfg(test)]
#[test]
fn small_windows_move_a_pixel_at_a_time() {
    // In the bottom right corner of a 4K screen, and at the top left of a second one beside it.
    for (home, at, sign) in [((3476, 2072), (0, 0), -1), ((3850, 10), (3840, 0), 1)] {
        let (mut was, mut seen) = (home, std::collections::HashSet::new());
        for step in 0..200 {
            let to = wander(step, home, (340, 64), at, (3840, 2160));
            assert!((to.0 - was.0).abs() <= 1 && (to.1 - was.1).abs() <= 1, "step {step}: {was:?} to {to:?}");
            assert!((0..=6).contains(&((to.0 - home.0) * sign)) && (0..=4).contains(&((to.1 - home.1) * sign)));
            was = to; seen.insert(to);
        }
        assert!(seen.len() > 30, "it only goes to {} places", seen.len());
    }
}

/// The words on the clipboard. Asking the page for them would have the browser put up a question of its own.
#[tauri::command(async)]
fn clipboard() -> String {
    use windows::Win32::{Foundation::HGLOBAL, System::{DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard}, Memory::{GlobalLock, GlobalSize, GlobalUnlock}}};
    const WORDS: u32 = 13; // CF_UNICODETEXT
    unsafe {
        // Something else may be holding it for a moment.
        if !(0..5).any(|n| { if n > 0 { std::thread::sleep(Duration::from_millis(20)) } OpenClipboard(None).is_ok() }) { return String::new() }
        let mut said = String::new();
        if let Ok(h) = GetClipboardData(WORDS) {
            let h = HGLOBAL(h.0);
            let p = GlobalLock(h) as *const u16;
            if !p.is_null() {
                let all = std::slice::from_raw_parts(p, GlobalSize(h) / 2);
                said = String::from_utf16_lossy(all.split(|c| *c == 0).next().unwrap_or_default());
                let _ = GlobalUnlock(h);
            }
        }
        let _ = CloseClipboard();
        said
    }
}

/// How solid the small window is, from nought to one. Coming back is quick, going away is slow. Says whether it's the window in front.
#[tauri::command(async)]
fn veil(app: State<App>, w: WebviewWindow, solid: f64, through: bool, glide: bool) -> bool {
    let v = app.veil.clone();
    let on = *app.slim.lock().unwrap_or_else(|e| e.into_inner()) != Shape::Full;
    let (to, me) = ((solid.clamp(0.1, 1.0) * 255.0).round() as i32, v.turn.fetch_add(1, Relaxed) + 1);
    if !v.on.swap(on, Relaxed) { v.now.store(255, Relaxed) }
    v.through.store(through, Relaxed);
    let front = v.put(&w);
    let from = v.now.load(Relaxed) as i32;
    if !on || from == to { return front }
    std::thread::spawn(move || {
        let (t, long) = (Instant::now(), if !glide { 0.0 } else if to > from { 0.12 } else { 0.7 });
        loop {
            // Something newer has been asked for.
            if v.turn.load(Relaxed) != me { return }
            let k = if long > 0.0 { (t.elapsed().as_secs_f64() / long).min(1.0) } else { 1.0 };
            v.now.store((from as f64 + (to - from) as f64 * (k * k * (3.0 - 2.0 * k))).round() as u8, Relaxed);
            v.put(&w);
            if k >= 1.0 { return }
            std::thread::sleep(Duration::from_millis(16));
        }
    });
    front
}

/// Lunaris on top of the slim window, or a mascot in one of their poses.
#[tauri::command]
fn peek(app: State<App>, w: WebviewWindow, on: bool, glide: bool, id: String, file: String) -> Res<()> {
    let art = if on && !id.is_empty() { Some(mascots::picture(&app.lib.dir, &id, &file)?) } else { None };
    if let Ok(h) = w.hwnd() { peek::set(HWND(h.0 as _), on, glide, art, if app.veil.on.load(Relaxed) { app.veil.now.load(Relaxed) } else { 255 }) }
    Ok(())
}

/// How many times as bright as white the screen can go, which is 1 without HDR.
#[tauri::command(async)]
fn room(w: WebviewWindow) -> f32 { w.hwnd().map_or(1.0, |h| bright::room(HWND(h.0 as _))) }

/// The small ones who sit on windows, of whom there can be two: `slim` on the slim one, `free` wherever she's put, and anything else is nowhere.
/// `night` is what's worn at night instead, if that goes by the time.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn sit(app: State<App>, w: WebviewWindow, n: usize, place: String, size: u8, id: String, file: String, night: Option<String>, dry: bool, glide: bool) -> Res<()> {
    let place = match &*place { "slim" => Some(sitting::Place::Slim), "free" => Some(sitting::Place::Free), _ => None };
    let art = |file: &str| -> Res<Option<Vec<u8>>> { Ok(if place.is_none() { None } else if id.is_empty() { Some(sitting::outfit(file)) } else { Some(mascots::picture(&app.lib.dir, &id, file)?) }) };
    let (art, night) = (art(&file)?, match &night { Some(f) => art(f)?, None => None });
    if let Ok(h) = w.hwnd() { sitting::set(n.min(1), HWND(h.0 as _), place, size, art, night, dry, glide, if app.veil.on.load(Relaxed) { app.veil.now.load(Relaxed) } else { 255 }, &app.lib, &app.engine.sh) }
    Ok(())
}

/// The slim window's buttons, which go in front of whoever's sitting on it.
#[tauri::command]
fn behind(front: Vec<[i32; 4]>) { sitting::behind(front) }
#[tauri::command]
fn feel(face: u8, ms: u64) { sitting::feel(face, ms) }

/// Over the whole screen, taskbar and all, for the Theater. While the window's hidden that has to wait: going back would bring it up.
#[tauri::command]
fn full(app: State<App>, w: WebviewWindow, on: bool) -> Res<()> {
    if !w.is_visible().unwrap_or(true) { app.away.filled.store(on, Relaxed); return Ok(()) }
    if w.is_fullscreen().unwrap_or(false) == on { Ok(()) } else { w.set_fullscreen(on).map_err(|e| e.to_string()) }
}
/// Keeps the screen from going to sleep. Windows holds whoever asked to it, so that has to be a thread that stays: the main one.
#[tauri::command]
fn awake(on: bool) {
    use windows::Win32::System::Power::{ES_CONTINUOUS, ES_DISPLAY_REQUIRED, SetThreadExecutionState};
    unsafe { SetThreadExecutionState(if on { ES_CONTINUOUS | ES_DISPLAY_REQUIRED } else { ES_CONTINUOUS }) };
}

/// The full window, or one of the small ones that stay on top: slim, only what's playing, or mini, the whole player.
#[tauri::command]
fn small(app: State<App>, w: WebviewWindow, to: Shape) -> Res<()> {
    if w.is_fullscreen().unwrap_or(false) { let _ = w.set_fullscreen(false); }
    keep_spot(&w);
    let go = || -> tauri::Result<()> {
        let from = std::mem::replace(&mut *app.slim.lock().unwrap_or_else(|e| e.into_inner()), to);
        let mut big = app.big.lock().unwrap_or_else(|e| e.into_inner());
        if to != Shape::Full && big.is_none() {
            let max = w.is_maximized()?;
            if max { w.unmaximize()? }
            *big = Some(Big { size: w.inner_size()?.to_logical(w.scale_factor()?), at: w.outer_position()?, max });
        }
        let ((x, y), s) = (home(&app, w.outer_position()?), w.outer_size()?);
        *app.crept.lock().unwrap_or_else(|e| e.into_inner()) = None;
        w.set_always_on_top(to != Shape::Full)?;
        w.set_shadow(to == Shape::Full)?;
        w.set_max_size(None::<LogicalSize<f64>>)?;
        if to == Shape::Full {
            if let Some(Big { size, at, max }) = big.take() {
                w.set_min_size(Some(LogicalSize::new(420.0, 560.0)))?;
                w.set_size(size)?;
                w.set_position(at)?;
                if max { w.maximize()? }
            }
            return Ok(());
        }
        let was: Vec<f64> = app.lib.saved().ok().and_then(|s| serde_json::from_str(s.get(if to == Shape::Slim { "slim" } else { "mini" })?).ok()).unwrap_or_default();
        let size = if to == Shape::Slim {
            w.set_min_size(Some(LogicalSize::new(240.0, SLIM)))?;
            w.set_max_size(Some(LogicalSize::new(900.0, SLIM)))?;
            LogicalSize::new(was.get(2).map_or(340.0, |s| s.clamp(240.0, 900.0)), SLIM)
        } else {
            w.set_min_size(Some(LogicalSize::new(MINI.0, MINI.1)))?;
            LogicalSize::new(was.get(2).map_or(400.0, |s| s.clamp(MINI.0, 1200.0)), was.get(3).map_or(400.0, |s| s.clamp(MINI.1, 1400.0)))
        };
        let k = w.scale_factor()?;
        let (wide, tall) = ((size.width * k).round() as i32, (size.height * k).round() as i32);
        // Where it was left, if there's still a screen there. Otherwise the bottom right corner.
        let there = (was.len() > 2).then(|| (was[0] as i32, was[1] as i32)).filter(|s| w.available_monitors().is_ok_and(|l| l.iter().any(|m| { let a = m.work_area(); s.0 + 60 > a.position.x && s.1 + 20 > a.position.y && s.0 + 60 < a.position.x + a.size.width as i32 && s.1 + 20 < a.position.y + a.size.height as i32 })));
        let area = w.current_monitor()?.map(|m| *m.work_area());
        w.set_size(size)?;
        if from != Shape::Full && let Some(a) = area {
            // Swapped for the other small one: it stays put, held by the corner nearest a corner of the screen.
            let near = |at: i32, len: i32, new: i32, lo: i32, room: i32| (if at + len / 2 > lo + room / 2 { at + len - new } else { at }).clamp(lo, (lo + room - new).max(lo));
            w.set_position(PhysicalPosition::new(near(x, s.width as i32, wide, a.position.x, a.size.width as i32), near(y, s.height as i32, tall, a.position.y, a.size.height as i32)))?;
        } else if let Some((x, y)) = there { w.set_position(PhysicalPosition::new(x, y))? } else if let Some(a) = area {
            let gap = (24.0 * k) as i32;
            w.set_position(PhysicalPosition::new(a.position.x + a.size.width as i32 - wide - gap, a.position.y + a.size.height as i32 - tall - gap))?;
        }
        Ok(())
    };
    go().map_err(|e| e.to_string())
}

/// Passes on what the engine says, and counts a play once enough of a song has been heard. Leaving it before 20 seconds counts as a skip.
fn herald(h: AppHandle, rx: std::sync::mpsc::Receiver<Event>, items: Arc<Library>, sh: Arc<audio::engine::Shared>, ear: Arc<Mutex<Ear>>, air: Arc<Mutex<Air>>) {
    let (mut id, mut heard, mut last, mut need, mut said) = (0i64, 0.0, 0.0, f64::MAX, None);
    let ear = || ear.lock().unwrap_or_else(|e| e.into_inner());
    let keeps = || h.state::<App>().opts().history;
    let enough = |d: f64| { let o = h.state::<App>().opts(); (d * o.count_part.clamp(0.05, 1.0)).min(o.count_secs.max(5.0)).min(d * 0.98) };
    for e in rx {
        match &e { Event::Signal(id, s) => away::signal(&h, *id, *s), Event::About(id, a) => away::about(&h, *id, a), Event::Route(r) => away::route(&h, r), Event::Trouble(_) => away::stopped(&h, false), _ => {} }
        match e {
            Event::Song(song, at) => {
                let (Some((i, new)), name) = ({ let q = sh.lock(); (q.songs.get(&song).copied(), q.names.get(&song).cloned()) }) else { continue };
                // A jump inside a song starts it afresh in the engine. It's still the same listen, unless it went back to the start.
                // On a station, every name is another song.
                if new != id || at < 1.0 || (id < 0 && name != said) {
                    if new != id && id > 0 && need < f64::MAX && last < 20.0 { let _ = items.skipped(id); }
                    id = new; heard = 0.0; need = items.length(id).map_or(f64::MAX, enough);
                    // A station's song is one it named. Nobody knows how long those are, so a minute of one counts.
                    let what = if !keeps() { None } else if id < 0 { items.aired(name.as_deref().unwrap_or(""), &air.lock().unwrap_or_else(|e| e.into_inner())) } else { items.what(id) };
                    if id < 0 && what.is_some() { need = 60.0 }
                    ear().start(what);
                    said = name.clone();
                }
                last = at;
                away::song(&h, id, i, at, name.as_deref().unwrap_or(""));
                if id < 0 { let _ = h.emit("heard", Heard { id, at, name: name.unwrap_or_default() }); continue }
                let _ = h.emit("song", Playing { id, i, at });
            }
            Event::At(at) => {
                if at > last && at - last < 2.0 { heard += at - last; ear().more(at - last) }
                last = at;
                h.state::<App>().duck.playing();
                away::at(&h, at);
                if heard >= need { need = f64::MAX; ear().counts(); if id > 0 && items.played(id).is_ok() { let _ = h.emit("played", id); } }
                let _ = h.emit("at", at);
            }
            Event::Ended => { id = 0; ear().start(None); away::stopped(&h, true); let _ = h.emit("ended", ()); }
            Event::Trouble(e) => { let _ = h.emit("stopped", e); }
            Event::Unplayable(id, e) => { let _ = h.emit("unplayable", (id, e)); }
            Event::Route(r) => { let _ = h.emit("route", r); }
            Event::Flat(on) => { let _ = h.emit("flat", on); }
            Event::Signal(id, s) => { let _ = h.emit("signal", (id, s)); }
            Event::About(id, a) => { let _ = h.emit("about", (id, a)); }
        }
    }
}

/// Puts this thread behind everything else the PC is doing.
fn calm() { use windows::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_LOWEST}; let _ = unsafe { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_LOWEST) }; }

fn nudge(s: &(Mutex<bool>, Condvar)) { *s.0.lock().unwrap_or_else(|e| e.into_inner()) = true; s.1.notify_one(); }
/// Whether something fills the whole screen, such as a game.
fn filled() -> bool { use windows::Win32::UI::Shell::{QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN, SHQueryUserNotificationState}; unsafe { SHQueryUserNotificationState() }.is_ok_and(|s| [QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN].contains(&s)) }
/// Listens to new songs in the background, one at a time, with a rest as long after each. It never gets in the way: Windows gives it the
/// processor and the disk only when nothing else wants them, and it stops while a game's on.
fn student(h: AppHandle, lib: Arc<Library>, more: Arc<(Mutex<bool>, Condvar)>) {
    use windows::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_MODE_BACKGROUND_BEGIN, THREAD_MODE_BACKGROUND_END};
    loop {
        { let mut m = more.0.lock().unwrap_or_else(|e| e.into_inner()); while !*m { m = more.1.wait(m).unwrap_or_else(|e| e.into_inner()) } *m = false }
        let todo = if h.state::<App>().opts().study { lib.unheard().unwrap_or_default() } else { continue };
        for (n, id) in todo.iter().enumerate() {
            while filled() && h.state::<App>().opts().study { std::thread::sleep(Duration::from_secs(15)) }
            if !h.state::<App>().opts().study { break }
            let _ = h.emit("studied", (n, todo.len()));
            let at = std::time::Instant::now();
            let l = lib.study(*id, &mut |f| { unsafe { let _ = SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN); } f(); unsafe { let _ = SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_END); } });
            if let Ok(l) = l { let _ = h.emit("learned", l); }
            std::thread::sleep(at.elapsed().clamp(Duration::from_millis(100), Duration::from_secs(20)));
        }
        if !todo.is_empty() { let _ = h.emit("studied", (0, 0)); }
    }
}

/// Works through the songs whose shape was asked for, out of the way of everything else.
fn shaper(h: AppHandle, lib: Arc<Library>, want: Arc<(Mutex<Vec<i64>>, Condvar)>) {
    calm();
    loop {
        let id = { let mut q = want.0.lock().unwrap_or_else(|e| e.into_inner()); while q.is_empty() { q = want.1.wait(q).unwrap_or_else(|e| e.into_inner()) } q.remove(0) };
        let _ = h.emit("shape", (id, lib.shape(id).unwrap_or_default()));
    }
}

/// Follows Windows to a different default device, if that's what was chosen.
fn follow_default(sh: Arc<audio::engine::Shared>) {
    std::thread::spawn(move || {
        let _ = wasapi::initialize_mta();
        let mut c = wasapi::DeviceEventCallbacks::new();
        let s2 = sh.clone();
        c.set_default_device_callback(move |d, role, _| if d == wasapi::Direction::Render && role == wasapi::Role::Console { s2.default_changed() });
        let Ok(e) = wasapi::DeviceEnumerator::new() else { return };
        let _keep = e.register_notification_callback(c);
        loop { std::thread::sleep(Duration::from_secs(86400)) }
    });
}

/// Whether this was a second copy, started to help the first with karaoke, and now done.
pub fn helped() -> bool { audio::choir::helper() }

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|h, args, _| {
            let l: Vec<PathBuf> = args.iter().skip(1).filter(|a| !a.starts_with("--")).map(PathBuf::from).collect();
            if !l.is_empty() {
                // Without a window there's nobody to give it to yet.
                let g = take(h, &l);
                if h.state::<App>().away.alone() { *h.state::<App>().given.lock().unwrap_or_else(|e| e.into_inner()) = Some(g) } else { let _ = h.emit("given", g); }
            }
            desk::show(h)
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|a| {
            // NOCTURNE_DATA keeps a test run's library away from the real one.
            let dir = std::env::var_os("NOCTURNE_DATA").map_or_else(|| a.path().app_data_dir(), |d| Ok(d.into()))?;
            std::fs::create_dir_all(&dir)?;
            let lib = Arc::new(Library::open(&dir)?);
            // Covers from last time that were found online. The ones that were wanted are in their songs.
            let _ = std::fs::remove_dir_all(dir.join("finds"));
            a.asset_protocol_scope().allow_directory(&lib.covers, false)?;
            for pictures in ["walls", "art"] {
                std::fs::create_dir_all(dir.join(pictures))?;
                a.asset_protocol_scope().allow_directory(dir.join(pictures), false)?;
            }
            std::fs::create_dir_all(dir.join("mascots"))?;
            a.asset_protocol_scope().allow_directory(dir.join("mascots"), true)?;
            let set = AudioSettings::read(lib.saved()?.get("audio"));
            let (tx, rx) = channel();
            let engine = Engine::start(set, tx);
            if let Ok(exe) = std::env::current_exe() { let _ = engine.sh.choir.set(Arc::new(choir::Choir::new(lib.dir.join("karaoke"), exe))); }
            let (l, c) = (lib.clone(), engine.sh.choir.get().cloned());
            let _ = engine.sh.blend.set(Arc::new(audio::blend::Blend::new(move |id| l.going(id).ok().map(|(score, key)| audio::blend::Heard { score, key }), move |p, from, to, go| c.as_ref()?.part(p, from, to, go))));
            let (ear, air) = (Arc::new(Mutex::new(Ear::new(lib.clone()))), Arc::new(Mutex::new(Air::default())));
            let (h, l, sh, e2, a2) = (a.handle().clone(), lib.clone(), engine.sh.clone(), ear.clone(), air.clone());
            let shapes = Arc::new((Mutex::new(vec![]), Condvar::new()));
            std::thread::spawn(move || herald(h, rx, l, sh, e2, a2));
            let (h, l, s) = (a.handle().clone(), lib.clone(), shapes.clone());
            std::thread::spawn(move || shaper(h, l, s));
            follow_default(engine.sh.clone());
            let any = !lib.folders()?.is_empty();
            let (h, sh) = (a.handle().clone(), engine.sh.clone());
            let guests = Guests::start(lib.clone(), move || { let q = sh.lock(); q.playing && !q.over }, move |g| { let _ = h.emit("guest", g); });
            let h = a.handle().clone();
            let duck = mixer::Duck::start(engine.sh.clone(), move |who| { let _ = h.emit("ducked", who); });
            let (h, h2) = (a.handle().clone(), a.handle().clone());
            let hark = hark::Hark::start(lib.clone(), engine.sh.clone(), move |s| { let _ = h.emit("hark", s); }, move |what| desk::press(&h2, what));
            let mut opts: Options = lib.saved()?.get("options").and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default();
            opts.boot = desk::boots();
            a.manage(Desk::default());
            let study = Arc::new((Mutex::new(true), Condvar::new()));
            let (h, h2) = (a.handle().clone(), a.handle().clone());
            // Asked for a page it doesn't have, Tauri hands over the window's own.
            let site = move |n: &str| h.asset_resolver().get(n.into()).filter(|x| n == "phone.html" || !x.bytes.starts_with(b"<!doctype")).map(|x| (x.bytes, x.mime_type));
            let pocket = pocket::Pocket::new(lib.clone(), opts.pocket(), Box::new(site), Box::new(move |n| { let _ = match n { pocket::News::Paired => h2.emit("paired", ()), pocket::News::Played(id) => h2.emit("played", id), pocket::News::Loved(id, on) => h2.emit("loved", (id, on)) }; }));
            if let Err(e) = pocket.set(opts.phone, opts.phone_port) { eprintln!("phone: {e}") }
            a.manage(App { lib: lib.clone(), pocket, duck, hark, away: away::Away::default(), crept: Mutex::new(None), talk: Arc::new(companion::Talk::new()), web: Web::new(), brainz: brainz::Brainz::new(), dir: Arc::new(Directory::new()), pods: Arc::new(Pods::new()), engine, fetching: AtomicBool::new(false), shapes, big: Mutex::new(None), slim: Mutex::new(Shape::Full), veil: Arc::default(), opts: Mutex::new(opts.clone()), measuring: Arc::default(), study: study.clone(), given: Mutex::new(None), ear, air, guests, parcel: Mutex::new(None), stop: AtomicBool::new(false) });
            let h = a.handle();
            let h2 = h.clone();
            let _ = sitting::OPEN.set(Box::new(move || { let h = h2.clone(); std::thread::spawn(move || { let h2 = h.clone(); let _ = h.run_on_main_thread(move || away::back(&h2, true)); }); }));
            desk::apply(h, &opts);
            h.state::<App>().guests.rules(opts.guests());
            h.state::<App>().engine.sh.room.store(opts.duck, Relaxed);
            h.state::<App>().duck.rules(opts.room());
            let l: Vec<PathBuf> = std::env::args_os().skip(1).filter(|a| !a.to_string_lossy().starts_with("--")).map(PathBuf::from).collect();
            if !l.is_empty() { *h.state::<App>().given.lock().unwrap_or_else(|e| e.into_inner()) = Some(take(h, &l)) }
            if any && opts.look { scan(h) }
            if let Some(w) = a.get_webview_window("main") { away::watch(h, &w); desk::face(&w) }
            let (h2, l) = (h.clone(), lib.clone());
            std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(20)); student(h2, l, study) });
            let (l, h2) = (lib.clone(), h.clone());
            std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(90)); let _ = l.sweep_logos(); let _ = l.sweep_strangers(); h2.state::<App>().pods.sweep(&l); });
            if opts.copies { std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(60)); if let Err(e) = lib.weekly() { eprintln!("weekly copy: {e}") } }); }
            if !(opts.quiet && opts.icon() && std::env::args().any(|a| a == "--boot")) { if let Some(w) = a.get_webview_window("main") { w.show()? } } else { away::hid(a.handle()) }
            Ok(())
        })
        .on_window_event(|w, e| {
            let (h, Some(v)) = (w.app_handle(), w.get_webview_window("main")) else { return };
            let Some(app) = h.try_state::<App>() else { return };
            match e {
                WindowEvent::CloseRequested { api, .. } => { keep_spot(&v); if app.opts().close == Leave::Hide { api.prevent_close(); desk::hide(h); } }
                WindowEvent::Resized(_) => { let low = v.is_minimized().unwrap_or(false); if low && app.opts().min == Leave::Hide { desk::hide(h) } else if v.is_visible().unwrap_or(false) { away::lean(&app, &v, low) } }
                // Which window's in front is only settled a moment after this.
                WindowEvent::Focused(_) if app.veil.on.load(Relaxed) => { let (veil, h) = (app.veil.clone(), h.clone()); std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(60)); let _ = h.emit("front", veil.put(&v)); }); }
                WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => { let (h, l) = (h.clone(), paths.clone()); std::thread::spawn(move || { let g = take(&h, &l); let _ = h.emit("given", g); }); }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![convert, show_out, lips, hush_lips, room, sit, feel, behind, sound, pulse, phones, drop_phone, invite, uninvite, from_bee, find_tags, open_album, find_cover, listen, away::leave, away::here, sing, singer, get_singer, drop_singer, full, awake, guest_volume, talkers, creep, score, wants, want, unwant, look_through, file_away, stop_filing, start, save, options, now, progress, zoom, veil, peek, mascots, add_mascot, drop_mascot, away::swap, clipboard, shelf, folders, add_folder, drop_folder, rescan, measure, rate, love, lists, keep_list, drop_list, read_list, write_list, spectrum, read_text, write_text, ai_place, ai_key, ai_around, ai_room, ai_models, ai_ask, ai_stop, add_wall, drop_wall, add_art, read_art, keep_still, drop_art, back_up, restore, set_cover, read_tags, write_tags, undo_tags, last_edit, peek_cover, lyrics, find_lyrics, sung, search_lyrics, pick_lyrics, hide_lyrics, shift_lyrics, reveal, show_data, shapes, guest, guest_do, guest_open, days, past, listens, forget, find_stations, keep_station, drop_station, order_stations, logo, tune, find_shows, peek_show, follow_show, drop_show, shows, look_shows, episodes, waiting, notes, mark_episodes, spot, fetch_episode, stop_fetch, drop_episode, episode, speed, show_speed, read_shows, write_shows, pods_folder, set_pods_folder, open_link, queue, jump, last, seek, play, repeat, volume, devices, audio, small])
        .build(tauri::generate_context!())
        .expect("Nocturne couldn't start")
        .run(|h, e| match e {
            // The last window going isn't the end, if it's only making room.
            RunEvent::ExitRequested { api, code: None, .. } if h.state::<App>().away.alone() => api.prevent_exit(),
            RunEvent::Exit => away::last(h),
            _ => {}
        });
}
