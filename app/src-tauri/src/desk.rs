//! Nocturne's place in Windows: the icon by the clock, media keys and the panel that comes with them, shortcuts that work in any program,
//! starting with the PC, and noticing when music is added. Whatever is pressed out there goes to the window as a `press`, or to `away.rs` while
//! there isn't one.
use crate::{App, away, guests::Rules, scan};
use notify::{EventKind, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, path::Path, sync::{Mutex, OnceLock, atomic::Ordering::Relaxed, mpsc::channel}, time::Duration};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, include_image, menu::{MenuBuilder, MenuItemBuilder}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use windows::{Foundation::{TimeSpan, TypedEventHandler}, Media::*, Storage::{StorageFile, Streams::RandomAccessStreamReference}, Win32::{Foundation::{HINSTANCE, HWND, LPARAM, WPARAM}, System::WinRT::ISystemMediaTransportControlsInterop, UI::WindowsAndMessaging::{CreateWindowExW, GWLP_HINSTANCE, GetSystemMetrics, GetWindowLongPtrW, ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_DEFAULTCOLOR, LoadImageW, SM_CXICON, SM_CXSMICON, SendMessageW, WINDOW_EX_STYLE, WM_SETICON, WS_POPUP}}, core::{HSTRING, PCWSTR, factory, w}};

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)] #[serde(rename_all = "lowercase")]
pub enum Leave { Go, Hide }

/// The settings this side has to know about. Everything else belongs to the window.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Options {
    /// A song counts as played after this much of it (nought to one), or this many seconds, whichever comes first.
    pub count_part: f64,
    pub count_secs: f64,
    /// Look for new music when starting, and whenever something in the folders changes.
    pub look: bool,
    pub watch: bool,
    /// Work out tempo, key and energy from the sound, in the background.
    pub study: bool,
    /// Songs shorter than this many seconds are left out.
    pub short: f64,
    /// A copy of the library every week.
    pub copies: bool,
    pub tray: bool,
    /// Let go of the window after a while in the tray, to give back its memory.
    pub rest: bool,
    pub close: Leave,
    pub min: Leave,
    /// Start with Windows, and do so without opening the window.
    pub boot: bool,
    pub quiet: bool,
    pub media: bool,
    /// Write down what's heard, and when.
    pub history: bool,
    /// Let paired phones play from here, and on which port.
    pub phone: bool,
    pub phone_port: u16,
    /// Show what other programs are playing, and videos in browsers as well as music. `skip` are the ones to leave alone, and their names.
    pub follow: bool,
    pub videos: bool,
    pub skip: BTreeMap<String, String>,
    /// Turn the music down to this much (nought to one) while someone talks on Discord or the like, and the programs added or taken out.
    pub duck: bool,
    pub duck_to: f64,
    pub talk: BTreeMap<String, bool>,
    /// Tell the station directory when a station's played, so it knows what's popular.
    pub tell: bool,
    /// What each shortcut that works everywhere does.
    pub keys: BTreeMap<String, String>,
}
impl Default for Options {
    fn default() -> Self { Options { count_part: 0.5, count_secs: 240.0, look: true, watch: true, study: true, short: 0.0, copies: true, tray: false, rest: true, close: Leave::Go, min: Leave::Go, boot: false, quiet: false, media: true, history: true, phone: false, phone_port: 4774, follow: true, videos: false, skip: BTreeMap::new(), duck: true, duck_to: 0.35, talk: BTreeMap::new(), tell: false, keys: BTreeMap::new() } }
}
impl Options {
    pub fn icon(&self) -> bool { self.tray || self.close == Leave::Hide || self.min == Leave::Hide }
    pub fn pocket(&self) -> crate::pocket::Rules { crate::pocket::Rules { part: self.count_part, secs: self.count_secs, history: self.history, short: self.short } }
    pub fn room(&self) -> crate::mixer::Rules { crate::mixer::Rules { on: self.duck, to: self.duck_to.clamp(0.0, 1.0) as f32, talk: self.talk.clone() } }
    pub fn guests(&self) -> Rules { Rules { on: self.follow, videos: self.videos, skip: self.skip.keys().cloned().collect(), history: self.history, part: self.count_part, secs: self.count_secs } }
}

/// What's playing, for Windows to show.
#[derive(Deserialize, Default)]
pub struct Now { pub title: String, pub artist: String, pub album: String, pub cover: String, pub on: bool, pub at: f64, pub length: f64 }

#[derive(Default)]
pub struct Desk { media: Mutex<Option<SystemMediaTransportControls>>, watcher: Mutex<Option<notify::RecommendedWatcher>>, shown: Mutex<String> }

pub fn press(h: &AppHandle, what: &str) { if !away::press(h, what) { let _ = h.emit("press", what); } }
pub fn show(h: &AppHandle) { away::back(h, true) }
/// Puts the window away, by the clock. Going back from full screen brings a hidden window up again, so that comes first.
pub fn hide(h: &AppHandle) {
    let (app, Some(w)) = (h.state::<App>(), h.get_webview_window("main")) else { return };
    if w.is_fullscreen().unwrap_or(false) { app.away.filled.store(true, Relaxed); let _ = w.set_fullscreen(false); }
    let _ = w.hide();
    away::lean(&app, &w, true);
    away::hid(h);
}

/// Puts the options into effect. Hands back the shortcuts Windows wouldn't give us, which other programs already have.
pub fn apply(h: &AppHandle, o: &Options) -> Vec<String> {
    tray(h, o.icon());
    let keys = h.global_shortcut();
    let _ = keys.unregister_all();
    let taken = o.keys.iter().filter(|(what, k)| { let w = what.to_string(); keys.on_shortcut(k.as_str(), move |h, _, e| if w == "talk" { h.state::<App>().hark.hold(e.state() == ShortcutState::Pressed) } else if e.state() == ShortcutState::Pressed { press(h, &w) }).is_err() }).map(|(w, _)| w.clone()).collect();
    if let Err(e) = media(h, o.media) { eprintln!("media keys: {e}") }
    watch(h, o.watch);
    taken
}

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Whether Windows starts Nocturne, straight from where Windows looks.
pub fn boots() -> bool { windows_registry::CURRENT_USER.open(RUN).and_then(|k| k.get_string("Nocturne")).is_ok() }
/// The installed copy takes over from one that was only built.
pub fn boot(on: bool) -> Result<(), String> {
    let exe = std::env::current_exe().unwrap_or_default();
    let ours = || windows_registry::CURRENT_USER.open(RUN).and_then(|k| k.get_string("Nocturne")).is_ok_and(|v| v.contains(&*exe.to_string_lossy()));
    if on == boots() && (!on || ours() || !exe.with_file_name("uninstall.exe").exists()) { return Ok(()) }
    let go = || {
        let k = windows_registry::CURRENT_USER.create(RUN)?;
        if !on { return k.remove_value("Nocturne") }
        k.set_string("Nocturne", format!("\"{}\" --boot", exe.display()))
    };
    go().map_err(|e| e.message().to_string())
}

/// How big Windows draws its small and large icons on this screen.
fn icon_sizes() -> (i32, i32) { unsafe { (GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CXICON)) } }
/// Gives the window its icon in the sizes that Windows asks for. Tauri only hands over one, which the taskbar would stretch.
pub fn face(w: &WebviewWindow) {
    static MADE: OnceLock<[isize; 2]> = OnceLock::new();
    let Ok(h) = w.hwnd() else { return };
    let h = HWND(h.0 as _);
    // They're in the program itself, where Tauri puts them under this number.
    let load = |n: i32| unsafe { LoadImageW(Some(HINSTANCE(GetWindowLongPtrW(h, GWLP_HINSTANCE) as _)), PCWSTR(32512 as _), IMAGE_ICON, n, n, LR_DEFAULTCOLOR) }.map_or(0, |i| i.0 as isize);
    let made = MADE.get_or_init(|| { let (small, large) = icon_sizes(); [load(small), load(large)] });
    for (kind, i) in [ICON_SMALL, ICON_BIG].into_iter().zip(made) { if *i != 0 { unsafe { SendMessageW(h, WM_SETICON, Some(WPARAM(kind as usize)), Some(LPARAM(*i))); } } }
}

fn tray(h: &AppHandle, on: bool) {
    if h.tray_by_id("main").is_some() == on { return }
    if !on { h.remove_tray_by_id("main"); return }
    let make = || -> tauri::Result<()> {
        let item = |id: &str, say: &str| MenuItemBuilder::with_id(id, say).build(h);
        let menu = MenuBuilder::new(h).items(&[&item("toggle", "Play or pause")?, &item("next", "Next song")?, &item("prev", "Previous song")?]).separator().items(&[&item("show", "Show Nocturne")?, &item("quit", "Close Nocturne")?]).build()?;
        let mut t = TrayIconBuilder::with_id("main").tooltip("Nocturne").menu(&menu).show_menu_on_left_click(false)
            .on_menu_event(|h, e| match e.id().as_ref() { "show" => show(h), "quit" => h.exit(0), k => press(h, k) })
            .on_tray_icon_event(|t, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                let h = t.app_handle();
                // Click it again to put the window away.
                match h.get_webview_window("main") { Some(w) if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) => hide(h), _ => show(h) }
            });
        t = t.icon(match icon_sizes().0 { ..=16 => include_image!("icons/tray-16.png"), ..=20 => include_image!("icons/tray-20.png"), ..=24 => include_image!("icons/tray-24.png"), _ => include_image!("icons/32x32.png") });
        t.build(h).map(drop)
    };
    if let Err(e) = make() { eprintln!("tray: {e}") }
}

fn media(h: &AppHandle, on: bool) -> Result<(), Box<dyn std::error::Error>> {
    let desk = h.state::<Desk>();
    let mut had = desk.media.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(c) = &*had { c.SetIsEnabled(on)?; return Ok(()) }
    if !on { return Ok(()) }
    // It belongs to a window. One of its own that's never seen, because the real one comes and goes.
    let w = unsafe { CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), w!("Nocturne"), WS_POPUP, 0, 0, 0, 0, None, None, None, None)? };
    let c: SystemMediaTransportControls = unsafe { factory::<SystemMediaTransportControls, ISystemMediaTransportControlsInterop>()?.GetForWindow(w)? };
    for f in [SystemMediaTransportControls::SetIsPlayEnabled, SystemMediaTransportControls::SetIsPauseEnabled, SystemMediaTransportControls::SetIsNextEnabled, SystemMediaTransportControls::SetIsPreviousEnabled, SystemMediaTransportControls::SetIsStopEnabled] { f(&c, true)? }
    let h2 = h.clone();
    c.ButtonPressed(&TypedEventHandler::new(move |_, e: windows::core::Ref<'_, SystemMediaTransportControlsButtonPressedEventArgs>| {
        let Some(e) = &*e else { return Ok(()) };
        type B = SystemMediaTransportControlsButton;
        match e.Button()? { B::Play => press(&h2, "play"), B::Pause => press(&h2, "pause"), B::Stop => press(&h2, "pause"), B::Next => press(&h2, "next"), B::Previous => press(&h2, "prev"), _ => {} }
        Ok(())
    }))?;
    let h2 = h.clone();
    c.PlaybackPositionChangeRequested(&TypedEventHandler::new(move |_, e: windows::core::Ref<'_, PlaybackPositionChangeRequestedEventArgs>| { if let Some(e) = &*e { let at = e.RequestedPlaybackPosition()?.Duration as f64 / 1e7; if !away::seek(&h2, at) { let _ = h2.emit("place", at); } } Ok(()) }))?;
    *had = Some(c);
    Ok(())
}

/// Tells Windows what's playing.
pub fn now(h: &AppHandle, n: &Now) {
    if let Some(t) = h.tray_by_id("main") {
        // Windows cuts these off at 127 letters, and refuses longer ones.
        let s: String = if n.title.is_empty() { "Nocturne".into() } else { format!("{} – {}", n.title, n.artist).chars().take(110).collect() };
        let _ = t.set_tooltip(Some(s));
    }
    let desk = h.state::<Desk>();
    let Some(c) = desk.media.lock().unwrap_or_else(|e| e.into_inner()).clone() else { return };
    let go = || -> windows::core::Result<()> {
        c.SetPlaybackStatus(if n.title.is_empty() { MediaPlaybackStatus::Stopped } else if n.on { MediaPlaybackStatus::Playing } else { MediaPlaybackStatus::Paused })?;
        let span = |s: f64| TimeSpan { Duration: (s.max(0.0) * 1e7) as i64 };
        let t = SystemMediaTransportControlsTimelineProperties::new()?;
        t.SetStartTime(span(0.0))?; t.SetMinSeekTime(span(0.0))?; t.SetEndTime(span(n.length))?; t.SetMaxSeekTime(span(n.length))?; t.SetPosition(span(n.at))?;
        c.UpdateTimelineProperties(&t)?;
        let key = format!("{}|{}|{}|{}", n.title, n.artist, n.album, n.cover);
        let mut shown = desk.shown.lock().unwrap_or_else(|e| e.into_inner());
        if *shown == key { return Ok(()) }
        let d = c.DisplayUpdater()?;
        d.ClearAll()?;
        d.SetType(MediaPlaybackType::Music)?;
        let m = d.MusicProperties()?;
        m.SetTitle(&HSTRING::from(&n.title))?; m.SetArtist(&HSTRING::from(&n.artist))?; m.SetAlbumTitle(&HSTRING::from(&n.album))?;
        let art = h.state::<App>().lib.covers.join(format!("{}-640.jpg", n.cover));
        if let Ok(f) = StorageFile::GetFileFromPathAsync(&HSTRING::from(art.as_os_str())).and_then(|f| f.join()) { d.SetThumbnail(&RandomAccessStreamReference::CreateFromFile(&f)?)? }
        d.Update()?;
        *shown = key;
        Ok(())
    };
    if let Err(e) = go() { eprintln!("what's playing: {e}") }
}

/// Looks through the music again a few seconds after something in its folders has changed. Windows does the noticing, so this costs nothing.
pub fn watch(h: &AppHandle, on: bool) {
    let desk = h.state::<Desk>();
    let mut had = desk.watcher.lock().unwrap_or_else(|e| e.into_inner());
    *had = None;
    if !on { return }
    let (tx, rx) = channel();
    let ours = |p: &Path| p.extension().and_then(|x| x.to_str()).is_none_or(|x| { let x = x.to_lowercase(); crate::audio::decode::EXTENSIONS.contains(&x.as_str()) || ["jpg", "jpeg", "png", "cue"].contains(&x.as_str()) });
    let w = notify::recommended_watcher(move |e: notify::Result<notify::Event>| if let Ok(e) = e && !matches!(e.kind, EventKind::Access(_)) && e.paths.iter().any(|p| ours(p)) { let _ = tx.send(()); });
    let Ok(mut w) = w else { return };
    for f in h.state::<App>().lib.folders().unwrap_or_default() { let _ = w.watch(Path::new(&f), RecursiveMode::Recursive); }
    let h = h.clone();
    // Ends by itself when the watcher it listens to is let go.
    std::thread::spawn(move || while rx.recv().is_ok() {
        let mut waits = 0;
        // Copying an album takes a while: wait for a quiet moment, but not for ever.
        while waits < 20 && rx.recv_timeout(Duration::from_secs(3)).is_ok() { waits += 1; std::thread::sleep(Duration::from_secs(1)); while rx.try_recv().is_ok() {} }
        scan(&h);
    });
    *had = Some(w);
}
