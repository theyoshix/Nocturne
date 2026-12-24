//! Nocturne's back half: the sound engine, the music library, and what the window may ask of them.
mod asf;
mod audio;
mod companion;
mod covers;
mod desk;
mod feeds;
mod library;
mod podcasts;
mod stations;
mod tags;
mod words;

use audio::{engine::{AudioSettings, Cmd, Engine, Event, Item, Repeat}, output::{self, DeviceInfo}};
use desk::{Desk, Leave, Options};
use library::{Album, Library, List, Shelf};
use podcasts::{Episode, Fetch, Found, Peek, Pods, Show};
use stations::{Directory, Look, Station};
use words::{Match, Web, Words};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, path::{Path, PathBuf}, sync::{Arc, Condvar, Mutex, atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering::Relaxed}, mpsc::channel}, time::{Duration, Instant}};
use windows::Win32::{Foundation::{COLORREF, HWND}, UI::WindowsAndMessaging::{GWL_EXSTYLE, GetForegroundWindow, GetWindowLongPtrW, LWA_ALPHA, SetLayeredWindowAttributes, SetWindowLongPtrW, WS_EX_LAYERED, WS_EX_TRANSPARENT}};
use tauri::{AppHandle, DragDropEvent, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow, WindowEvent, window::{ProgressBarState, ProgressBarStatus}};

type Res<T> = Result<T, String>;

struct App { lib: Arc<Library>, talk: Arc<companion::Talk>, web: Web, dir: Arc<Directory>, pods: Arc<Pods>, engine: Engine, shapes: Arc<(Mutex<Vec<i64>>, Condvar)>, big: Mutex<Option<Big>>, slim: Mutex<Shape>, veil: Arc<Veil>, opts: Mutex<Options>, measuring: Arc<AtomicBool>, given: Mutex<Option<Given>> }
impl App { fn opts(&self) -> Options { self.opts.lock().unwrap_or_else(|e| e.into_inner()).clone() } }

/// The full window, while a small one stands in for it.
struct Big { size: LogicalSize<f64>, at: PhysicalPosition<i32>, max: bool }
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Shape { Full, Slim, Mini }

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
            if on { let _ = SetLayeredWindowAttributes(h, COLORREF(0), self.now.load(Relaxed), LWA_ALPHA); }
            front
        }
    }
}

#[derive(Serialize)]
struct Start { shelf: Shelf, folders: Vec<String>, saved: HashMap<String, String>, covers: PathBuf, audio: AudioSettings, options: Options, lists: Vec<List>, stations: Vec<Station>, shows: Vec<Show>, waiting: Vec<Episode>, given: Option<Given>, version: &'static str, data: PathBuf }

/// Files and folders dropped on the window, or handed over by Explorer.
#[derive(Serialize, Clone, Default)]
struct Given { folders: usize, songs: Vec<i64>, lists: usize, lost: usize }

#[derive(Serialize, Clone)]
struct Playing { id: i64, i: usize, at: f64 }
/// A station's song, from when it's heard.
#[derive(Serialize, Clone)]
struct Heard { id: i64, at: f64, name: String }

#[tauri::command(async)]
fn start(app: State<App>) -> Res<Start> {
    let options = app.opts();
    Ok(Start { shelf: app.lib.shelf(options.short)?, folders: app.lib.folders()?, saved: app.lib.saved()?, covers: app.lib.covers.clone(), audio: app.engine.sh.lock().settings.clone(), options, lists: app.lib.lists()?, stations: app.lib.stations()?, shows: app.lib.shows()?, waiting: app.lib.waiting()?, given: app.given.lock().unwrap_or_else(|e| e.into_inner()).take(), version: env!("CARGO_PKG_VERSION"), data: app.lib.dir.clone() })
}
/// Saves the options and puts them to work. Hands back the shortcuts that other programs already have.
#[tauri::command]
fn options(h: AppHandle, app: State<App>, set: Options) -> Res<Vec<String>> {
    desk::boot(set.boot)?;
    app.lib.save("options", &serde_json::to_string(&set).map_err(|e| e.to_string())?)?;
    *app.opts.lock().unwrap_or_else(|e| e.into_inner()) = set.clone();
    Ok(desk::apply(&h, &set))
}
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
        let r = lib.scan(|done, of| { let _ = h.emit("scan", (done, of)); });
        if let Err(e) = r { let _ = h.emit("trouble", format!("Couldn't finish looking through your music: {e}")); }
        let _ = h.emit("scanned", ());
    });
}
/// Whatever was dropped on the window: folders are added, songs are played, playlists are read.
fn take(h: &AppHandle, paths: &[PathBuf]) -> Given {
    let (lib, mut g) = (&h.state::<App>().lib, Given::default());
    for p in paths {
        let kind = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        if p.is_dir() { if p.to_str().is_some_and(|p| lib.add_folder(p).is_ok()) { g.folders += 1 } }
        else if kind == "m3u" || kind == "m3u8" { match lib.read_list(p) { Ok(_) => g.lists += 1, Err(_) => g.lost += 1 } }
        else { match lib.find(p) { Some(id) => g.songs.push(id), None => g.lost += 1 } }
    }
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
fn love(app: State<App>, ids: Vec<i64>, on: bool) -> Res<()> { app.lib.love(&ids, on) }
#[tauri::command(async)]
fn lists(app: State<App>) -> Res<Vec<List>> { app.lib.lists() }
#[tauri::command(async)]
fn keep_list(app: State<App>, id: Option<i64>, name: String, rules: Option<String>, ids: Vec<i64>) -> Res<List> { app.lib.keep_list(id, &name, rules.as_deref(), &ids) }
#[tauri::command(async)]
fn drop_list(app: State<App>, id: i64) -> Res<()> { app.lib.drop_list(id) }
#[tauri::command(async)]
fn read_list(app: State<App>, path: String) -> Res<(List, usize)> { app.lib.read_list(Path::new(&path)) }
/// What's going out right now, pitch by pitch, for the equalizer to draw behind its curve.
#[tauri::command(async)]
fn spectrum(app: State<App>, n: usize) -> Vec<f32> { app.engine.sh.scope.look(n.clamp(8, 512)) }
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
fn add_art(app: State<App>, path: String) -> Res<String> { covers::portrait(&app.lib.dir.join("art"), &std::fs::read(&path).map_err(|e| e.to_string())?) }
/// Lets go of our copy, like a background's.
#[tauri::command(async)]
fn drop_art(app: State<App>, name: String) -> Res<()> {
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric()) { return Err("that isn’t one of the pictures".into()) }
    let _ = std::fs::remove_file(app.lib.dir.join("art").join(format!("{name}.webp")));
    Ok(())
}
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
fn peek_cover(app: State<App>, path: String) -> Res<tags::Pic> { app.lib.peek_cover(Path::new(&path)) }
#[tauri::command(async)]
fn lyrics(app: State<App>, id: i64) -> Res<Words> { app.lib.lyrics(id) }
#[tauri::command(async)]
fn find_lyrics(app: State<App>, id: i64, again: bool) -> Res<Words> { app.lib.find_lyrics(&app.web, id, again) }
#[tauri::command(async)]
fn search_lyrics(app: State<App>, q: String) -> Res<Vec<Match>> { app.lib.search_lyrics(&app.web, &q) }
#[tauri::command(async)]
fn pick_lyrics(app: State<App>, id: i64, pick: i64) -> Res<Words> { app.lib.pick_lyrics(&app.web, id, pick) }
#[tauri::command(async)]
fn hide_lyrics(app: State<App>, id: i64, hide: bool) -> Res<Words> { app.lib.hide_lyrics(id, hide) }
#[tauri::command(async)]
fn shift_lyrics(app: State<App>, id: i64, shift: f64) -> Res<Words> { app.lib.shift_lyrics(id, shift) }
#[tauri::command(async)]
fn reveal(app: State<App>, id: i64) -> Res<()> {
    use std::os::windows::process::CommandExt;
    let p = app.lib.path(id)?;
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
/// Some answers take minutes, so they get a thread meant for waiting.
#[tauri::command]
async fn ai_ask(app: State<'_, App>, id: u64, kind: companion::Kind, url: String, body: String, on: tauri::ipc::Channel<String>) -> Res<()> {
    let (talk, lib) = (app.talk.clone(), app.lib.clone());
    tauri::async_runtime::spawn_blocking(move || { talk.ask(&lib, id, kind, &url, &body, |d| on.send(d.into()).is_ok())?; on.send("[END]".into()).map_err(|e| e.to_string()) }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn ai_stop(app: State<App>, id: u64) { app.talk.stop(id) }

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
fn tune(app: State<App>, id: i64, url: String, uuid: String, play: bool) {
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
    if let (Ok(p), Ok(s), Ok(k)) = (w.outer_position(), w.inner_size(), w.scale_factor()) { let s = s.to_logical::<f64>(k); let _ = app.lib.save(name, &format!("[{},{},{},{}]", p.x, p.y, s.width.round(), s.height.round())); }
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

/// The full window, or one of the small ones that stay on top: slim, only what's playing, or mini, the whole player.
#[tauri::command]
fn small(app: State<App>, w: WebviewWindow, to: Shape) -> Res<()> {
    keep_spot(&w);
    let go = || -> tauri::Result<()> {
        let from = std::mem::replace(&mut *app.slim.lock().unwrap_or_else(|e| e.into_inner()), to);
        let mut big = app.big.lock().unwrap_or_else(|e| e.into_inner());
        if to != Shape::Full && big.is_none() {
            let max = w.is_maximized()?;
            if max { w.unmaximize()? }
            *big = Some(Big { size: w.inner_size()?.to_logical(w.scale_factor()?), at: w.outer_position()?, max });
        }
        let (p, s) = (w.outer_position()?, w.outer_size()?);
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
            w.set_position(PhysicalPosition::new(near(p.x, s.width as i32, wide, a.position.x, a.size.width as i32), near(p.y, s.height as i32, tall, a.position.y, a.size.height as i32)))?;
        } else if let Some((x, y)) = there { w.set_position(PhysicalPosition::new(x, y))? } else if let Some(a) = area {
            let gap = (24.0 * k) as i32;
            w.set_position(PhysicalPosition::new(a.position.x + a.size.width as i32 - wide - gap, a.position.y + a.size.height as i32 - tall - gap))?;
        }
        Ok(())
    };
    go().map_err(|e| e.to_string())
}

/// Passes on what the engine says, and counts a play once enough of a song has been heard. Leaving it before 20 seconds counts as a skip.
fn herald(h: AppHandle, rx: std::sync::mpsc::Receiver<Event>, items: Arc<Library>, sh: Arc<audio::engine::Shared>) {
    let (mut id, mut heard, mut last, mut need) = (0i64, 0.0, 0.0, f64::MAX);
    let enough = |d: f64| { let o = h.state::<App>().opts(); (d * o.count_part.clamp(0.05, 1.0)).min(o.count_secs.max(5.0)).min(d * 0.98) };
    for e in rx {
        match e {
            Event::Song(song, at) => {
                let (Some((i, new)), name) = ({ let q = sh.lock(); (q.songs.get(&song).copied(), q.names.get(&song).cloned()) }) else { continue };
                // A jump inside a song starts it afresh in the engine. It's still the same listen, unless it went back to the start.
                if new != id || at < 1.0 {
                    if new != id && id != 0 && need < f64::MAX && last < 20.0 { let _ = items.skipped(id); }
                    id = new; heard = 0.0; need = items.length(id).map_or(f64::MAX, enough);
                }
                last = at;
                if id < 0 { let _ = h.emit("heard", Heard { id, at, name: name.unwrap_or_default() }); continue }
                let _ = h.emit("song", Playing { id, i, at });
            }
            Event::At(at) => {
                if at > last && at - last < 2.0 { heard += at - last }
                last = at;
                if heard >= need { need = f64::MAX; if items.played(id).is_ok() { let _ = h.emit("played", id); } }
                let _ = h.emit("at", at);
            }
            Event::Ended => { id = 0; let _ = h.emit("ended", ()); }
            Event::Trouble(e) => { let _ = h.emit("stopped", e); }
            Event::Unplayable(id, e) => { let _ = h.emit("unplayable", (id, e)); }
            Event::Route(r) => { let _ = h.emit("route", r); }
            Event::Signal(id, s) => { let _ = h.emit("signal", (id, s)); }
            Event::About(id, a) => { let _ = h.emit("about", (id, a)); }
        }
    }
}

/// Puts this thread behind everything else the PC is doing.
fn calm() { use windows::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_LOWEST}; let _ = unsafe { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_LOWEST) }; }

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

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|h, args, _| {
            let l: Vec<PathBuf> = args.iter().skip(1).filter(|a| !a.starts_with("--")).map(PathBuf::from).collect();
            if l.is_empty() { return desk::show(h) }
            let _ = h.emit("given", take(h, &l));
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|a| {
            // NOCTURNE_DATA keeps a test run's library away from the real one.
            let dir = std::env::var_os("NOCTURNE_DATA").map_or_else(|| a.path().app_data_dir(), |d| Ok(d.into()))?;
            std::fs::create_dir_all(&dir)?;
            let lib = Arc::new(Library::open(&dir)?);
            a.asset_protocol_scope().allow_directory(&lib.covers, false)?;
            for pictures in ["walls", "art"] {
                std::fs::create_dir_all(dir.join(pictures))?;
                a.asset_protocol_scope().allow_directory(dir.join(pictures), false)?;
            }
            let set = AudioSettings::read(lib.saved()?.get("audio"));
            let (tx, rx) = channel();
            let engine = Engine::start(set, tx);
            let (h, l, sh) = (a.handle().clone(), lib.clone(), engine.sh.clone());
            let shapes = Arc::new((Mutex::new(vec![]), Condvar::new()));
            std::thread::spawn(move || herald(h, rx, l, sh));
            let (h, l, s) = (a.handle().clone(), lib.clone(), shapes.clone());
            std::thread::spawn(move || shaper(h, l, s));
            follow_default(engine.sh.clone());
            let any = !lib.folders()?.is_empty();
            let mut opts: Options = lib.saved()?.get("options").and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default();
            opts.boot = desk::boots();
            a.manage(Desk::default());
            a.manage(App { lib: lib.clone(), talk: Arc::new(companion::Talk::new()), web: Web::new(), dir: Arc::new(Directory::new()), pods: Arc::new(Pods::new()), engine, shapes, big: Mutex::new(None), slim: Mutex::new(Shape::Full), veil: Arc::default(), opts: Mutex::new(opts.clone()), measuring: Arc::default(), given: Mutex::new(None) });
            let h = a.handle();
            desk::apply(h, &opts);
            let l: Vec<PathBuf> = std::env::args_os().skip(1).filter(|a| !a.to_string_lossy().starts_with("--")).map(PathBuf::from).collect();
            if !l.is_empty() { *h.state::<App>().given.lock().unwrap_or_else(|e| e.into_inner()) = Some(take(h, &l)) }
            if any && opts.look { scan(h) }
            let (l, h2) = (lib.clone(), h.clone());
            std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(90)); let _ = l.sweep_logos(); h2.state::<App>().pods.sweep(&l); });
            if opts.copies { std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(60)); if let Err(e) = lib.weekly() { eprintln!("weekly copy: {e}") } }); }
            if !(opts.quiet && opts.icon() && std::env::args().any(|a| a == "--boot")) && let Some(w) = a.get_webview_window("main") { w.show()? }
            Ok(())
        })
        .on_window_event(|w, e| {
            let (h, Some(v)) = (w.app_handle(), w.get_webview_window("main")) else { return };
            let Some(app) = h.try_state::<App>() else { return };
            match e {
                WindowEvent::CloseRequested { api, .. } => { keep_spot(&v); if app.opts().close == Leave::Hide { api.prevent_close(); let _ = v.hide(); } }
                WindowEvent::Resized(_) if app.opts().min == Leave::Hide && v.is_minimized().unwrap_or(false) => { let _ = v.hide(); }
                // Which window's in front is only settled a moment after this.
                WindowEvent::Focused(_) if app.veil.on.load(Relaxed) => { let (veil, h) = (app.veil.clone(), h.clone()); std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(60)); let _ = h.emit("front", veil.put(&v)); }); }
                WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => { let (h, l) = (h.clone(), paths.clone()); std::thread::spawn(move || { let g = take(&h, &l); let _ = h.emit("given", g); }); }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![start, save, options, now, progress, zoom, veil, clipboard, shelf, folders, add_folder, drop_folder, rescan, measure, rate, love, lists, keep_list, drop_list, read_list, write_list, spectrum, read_text, write_text, ai_place, ai_key, ai_around, ai_models, ai_ask, ai_stop, add_wall, drop_wall, add_art, drop_art, back_up, restore, set_cover, read_tags, write_tags, undo_tags, last_edit, peek_cover, lyrics, find_lyrics, search_lyrics, pick_lyrics, hide_lyrics, shift_lyrics, reveal, show_data, shapes, find_stations, keep_station, drop_station, order_stations, logo, tune, find_shows, peek_show, follow_show, drop_show, shows, look_shows, episodes, waiting, notes, mark_episodes, spot, fetch_episode, stop_fetch, drop_episode, episode, speed, show_speed, read_shows, write_shows, pods_folder, set_pods_folder, open_link, queue, jump, last, seek, play, repeat, volume, devices, audio, small])
        .run(tauri::generate_context!())
        .expect("Nocturne couldn't start");
}
