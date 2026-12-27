//! Somebody small, sitting on the edge of a window: on the slim one, or on top of any other you put her on. She's pixel art in a window of
//! her own, cut into parts by scripts/sitting.py, and nods along with what's playing. That's worked out here and not by the page, so she
//! goes on while Nocturne's in the tray. All she ever knows about another window is where it is: she never touches it.
//! `Mind` decides on a thread of its own how she sits, and only says so when that changes. The rest happens on the main thread.
use crate::{audio::{ears::Score, engine::Shared}, library::Library, peek::sheet, podcasts::EPISODE};
use std::{cell::RefCell, sync::{Arc, Mutex, OnceLock, atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering::Relaxed}}, time::{Duration, Instant}};
use windows::{Win32::{Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM},
    Graphics::{Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute}, Gdi::{AC_SRC_ALPHA, AC_SRC_OVER, BLENDFUNCTION, DeleteDC, DeleteObject, GetMonitorInfoW, HBITMAP, HDC, HGDIOBJ, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTONULL, MONITORINFO, MonitorFromPoint, MonitorFromWindow, SelectObject}},
    System::SystemInformation::GetLocalTime, UI::{Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent}, HiDpi::GetDpiForWindow, Input::KeyboardAndMouse::{ReleaseCapture, SetCapture}, WindowsAndMessaging::*}}, core::w};

/// Made by scripts/sitting.py.
const ART: &[u8] = include_bytes!("../../src/luna/lunaris-sitting.webp");
/// Lunaris without her boots, by what src/luna/who.ts calls it, or as usual.
pub fn outfit(name: &str) -> Vec<u8> { match name { "socks" => include_bytes!("../../src/luna/lunaris-socks.webp") as &[u8], "bare" => include_bytes!("../../src/luna/lunaris-bare.webp"), _ => ART }.to_vec() }
/// How many parts a picture has, the row she sits on, and where her hand and her legs end. Everybody's are the same.
const PARTS: usize = 14;
/// There can be more: with the toes up, all of her but the head, hugging her knees and kneeling, three on the way to each of those, and an
/// umbrella put down next to her.
const TOES: usize = 14;
const POSE: usize = 15;
const MOVES: usize = 17;
const BESIDE: usize = 23;
const WIDE: usize = 144;
const HIGH: usize = 194;
const SEAT: i32 = 143;
const HAND: i32 = 112;
/// How many rows are free above her once the umbrella's down, and how far apart two of them sit.
const FOLD: i32 = 36;
const SIDE: i32 = 126;
/// How long she takes from one window to another.
const HOP: f32 = 0.3;
const LOOK: u32 = WM_APP + 1;
const SOLID: u32 = WM_APP + 2;
#[cfg(debug_assertions)]
const DROP: u32 = WM_APP + 9;
#[cfg(debug_assertions)]
const PRETEND: u32 = WM_APP + 10;
const TIMER: usize = 1;
const CALM: usize = 2;
const MOVE: usize = 3;
const DRESS: usize = 4;
/// How often she looks at the clock, for what she wears by the time of day.
const CLOCK: u32 = if cfg!(debug_assertions) { 1000 } else { 60_000 };
/// For tests: the hour it's meant to be, or -1 for what it really is.
static HOUR: AtomicIsize = AtomicIsize::new(-1);
/// Whether it's late enough for what's worn at night, by the PC's clock. The page goes by the same hours: see `late` in src/luna/who.ts.
fn late() -> bool { let h = HOUR.load(Relaxed); night(if h < 0 { unsafe { GetLocalTime() }.wHour as isize } else { h }) }
fn night(h: isize) -> bool { !(7..21).contains(&h) }

// ---- how she sits
/// Which of the parts are showing, and how many dots her head's down. `legs` are still, or one of them kicks. 3 and 4 are the same kicks where
/// it's quiet, which are only her toes if she has any to show. At 5 she hugs her knees, at 6 she kneels, and at 7 she's asleep. Without those pictures she
/// sits as usual, except that 5 is her toes. From 8 on she's on her way to hugging her knees, and from 11 on to kneeling: see `Way`.
/// At 14 she taps her boots, if she has them on.
#[derive(Clone, Copy, PartialEq, Debug)]
struct Look { sway: u8, legs: u8, down: bool, head: u8, nod: u8 }
const AWAKE: u8 = 0;
const ASLEEP: u8 = 1;
const HAPPY: u8 = 2;
const FLICK: u8 = 3;
impl Look {
    fn pack(self) -> usize { self.sway as usize | (self.legs as usize) << 4 | (self.down as usize) << 8 | (self.head as usize) << 12 | (self.nod as usize) << 16 }
    fn unpack(v: usize) -> Look { let f = |k: usize| (v >> k & 15) as u8; Look { sway: f(0).min(4), legs: f(4).min(14), down: f(8) > 0, head: f(12).min(3), nod: f(16).min(2) } }
}
/// A beat: which one it is, how long ago, and how long until the next.
#[derive(Clone, Copy, Debug)]
struct Tick { k: i64, ago: f64, gap: f64, /** It's a quiet part of the song. */ soft: bool }
fn dice(n: i64) -> f64 { let v = (n as u64 ^ 0x9E37).wrapping_mul(0x9E37_79B9_7F4A_7C15); ((v ^ (v >> 31)).wrapping_mul(0xBF58_476D_1CE4_E5B9) >> 40) as f64 / (1u64 << 24) as f64 }

/// `t` is a clock in seconds, `drop` how long ago the last one was, and `still` for how long nothing's been playing. src/luna/sitting.ts does the same.
fn look(t: f64, tick: Option<Tick>, drop: f64, still: Option<f64>) -> Look {
    if let Some(s) = still { return Look { sway: 2, legs: if s > 8.0 { 7 } else { 0 }, down: s > 8.0, head: if s > 8.0 { ASLEEP } else { AWAKE }, nod: 0 } }
    // Every few seconds something small, at no set time.
    let now = |every: f64, long: f64, salt: i64| { let n = (t / every).floor(); (t - n * every - dice(n as i64 * 7 + salt) * (every - long)).abs() * 2.0 < long };
    let head = if drop < 3.0 { HAPPY } else if now(3.7, 0.28, 1) { ASLEEP } else if now(6.1, 0.3, 2) { FLICK } else { AWAKE };
    let swing = |turn: f64| (2.0 + 2.0 * (turn * std::f64::consts::TAU).sin()).round() as u8;
    let Some(Tick { mut k, mut ago, mut gap, soft }) = tick else { return Look { sway: swing(t / 3.4), legs: 0, down: false, head, nod: 0 } };
    // Nobody nods three times a second.
    if gap < 0.36 { if k.rem_euclid(2) == 1 { ago += gap } k = k.div_euclid(2); gap *= 2.0 }
    let deep = if drop < gap * 4.0 { 2 } else { 1 };
    let nod = if ago < (gap * 0.3).min(0.15) { deep } else if ago < (gap * 0.45).min(0.24) { deep - 1 } else { 0 };
    let kick = if ago < gap * 0.5 { match k.rem_euclid(8) { 2 => 1 + soft as u8 * 2, 6 => 2 + soft as u8 * 2, 0 | 4 if soft => 14, _ => 0 } } else { 0 };
    Look { sway: swing((k.rem_euclid(4) as f64 + (ago / gap).min(1.0)) / 4.0), legs: kick, down: false, head, nod }
}

/// What she's listening to.
#[derive(Default)]
struct Mind { song: u64, id: i64, beats: Vec<f64>, soft: Vec<bool>, drops: Vec<f64>, gap: f64, asked: Option<Instant>, still: Option<Instant> }
/// What's found out about a song, which takes a moment, and what song that is.
type Found = Arc<Mutex<Option<(i64, Vec<f64>, Vec<f64>, f64, Vec<bool>)>>>;
/// For every beat, whether the two seconds around it are a good deal quieter than the song is.
fn quiet(s: &Score) -> Vec<bool> {
    let mean = |r: &[u8]| r.iter().map(|v| *v as f32).sum::<f32>() / r.len().max(1) as f32;
    let (all, n) = (mean(&s.rows), s.rows.len() / 8);
    s.beats.iter().map(|b| { let at = |t: f32| ((t * s.fps).max(0.0) as usize).min(n) * 8; mean(&s.rows[at(b - 1.0)..at(b + 1.0)]) < all * 0.75 }).collect()
}
impl Mind {
    fn think(&mut self, t: f64, sh: &Shared, lib: &Arc<Library>, found: &Found) -> Look {
        let (on, live, song, at, id, base) = { let q = sh.lock(); let (n, at) = q.heard; (q.playing, q.live, n, at, q.songs.get(&n).map_or(0, |s| s.1), q.bases.get(&n).copied()) };
        if !on { let s = self.still.get_or_insert_with(Instant::now).elapsed().as_secs_f64(); return look(t, None, 99.0, Some(s)) }
        self.still = None;
        let mut at = at;
        if live {
            // A station's beats are found a few seconds ahead, over and over. What's just been or is about to be stays put, so none lands twice.
            at += base.unwrap_or(0.0);
            if self.id != id { *self = Mind { id, ..Mind::default() } }
            if self.asked.is_none_or(|a| a.elapsed().as_secs_f32() > 0.8) {
                self.asked = Some(Instant::now());
                if let Some(b) = sh.beat() {
                    self.gap = if b.score.tempo > 0.0 { 60.0 / b.score.tempo as f64 } else { 0.5 };
                    self.beats.retain(|x| *x < at + 0.12);
                    let last = self.beats.last().copied().unwrap_or(-1.0);
                    self.beats.extend(b.score.beats.iter().map(|x| *x as f64 + b.from).filter(|x| *x > last + self.gap * 0.5 && *x > at - 1.0));
                    // Eight at a time, so what she does over several beats doesn't trip.
                    if self.beats.len() > 64 { let n = self.beats.partition_point(|x| *x < at - 8.0) / 8 * 8; self.beats.drain(..n); }
                    self.drops = b.score.drops.iter().map(|d| d.0 as f64 + b.from).collect();
                }
            }
        } else if self.id != id || (self.song != song && self.beats.is_empty()) {
            *self = Mind { song, id, ..Mind::default() };
            if (1..EPISODE).contains(&id) {
                let (lib, found) = (lib.clone(), found.clone());
                std::thread::spawn(move || if let Ok(s) = lib.score(id) {
                    let l = |v: Vec<f32>| v.into_iter().map(f64::from).collect();
                    *found.lock().unwrap_or_else(|e| e.into_inner()) = Some((id, l(s.beats.clone()), l(s.drops.iter().map(|d| d.0).collect()), if s.tempo > 0.0 { 60.0 / s.tempo as f64 } else { 0.5 }, quiet(&s)));
                });
            }
        }
        if !live && self.beats.is_empty() && let Some(f) = found.lock().unwrap_or_else(|e| e.into_inner()).take_if(|f| f.0 == id) { (self.beats, self.drops, self.gap, self.soft) = (f.1, f.2, f.3, f.4) }
        let n = self.beats.partition_point(|b| *b <= at);
        let tick = n.checked_sub(1).map(|k| Tick { k: k as i64, ago: at - self.beats[k], gap: self.beats.get(n).map_or(self.gap, |b| b - self.beats[k]).clamp(0.2, 2.0), soft: self.soft.get(k).copied().unwrap_or(false) }).filter(|b| b.ago < b.gap * 4.0);
        let drop = self.drops.iter().filter(|d| **d <= at + 0.03).map(|d| at - d).fold(99.0, f64::min);
        look(t, tick, drop, None)
    }
}

/// Goes up whenever another thread is to think for her, or none.
static TURN: [AtomicU64; 2] = [const { AtomicU64::new(0) }; 2];
/// There can be two of them, each in a place of their own here. Her window, whether there's anything of her to see, and whether she fades along with the slim window.
static ME: [AtomicIsize; 2] = [const { AtomicIsize::new(0) }; 2];
static SEEN: [AtomicBool; 2] = [const { AtomicBool::new(false) }; 2];
static FADES: [AtomicBool; 2] = [const { AtomicBool::new(false) }; 2];
fn think(n: usize, me: isize, lib: Arc<Library>, sh: Arc<Shared>) {
    let turn = TURN[n].fetch_add(1, Relaxed) + 1;
    let _ = std::thread::Builder::new().name("sitting".into()).spawn(move || {
        let (mut mind, found, start, mut was) = (Mind::default(), Found::default(), Instant::now(), None);
        while TURN[n].load(Relaxed) == turn {
            if !SEEN[n].load(Relaxed) { was = None; std::thread::sleep(Duration::from_millis(250)); continue }
            // The second one blinks at other times, and leans the other way.
            let mut l = mind.think(start.elapsed().as_secs_f64() + n as f64 * 17.3, &sh, &lib, &found);
            if n == 1 { l.sway = 4 - l.sway; l.legs = match l.legs { 1 => 2, 2 => 1, 3 => 4, 4 => 3, k => k } }
            if was != Some(l) { was = Some(l); let _ = unsafe { PostMessageW(Some(HWND(me as _)), LOOK, WPARAM(l.pack()), LPARAM(0)) }; }
            std::thread::sleep(Duration::from_millis(if mind.still.is_some() { 150 } else { 16 }));
        }
    });
}

// ---- the picture
/// Blue, green, red and how solid, for every dot of every part.
struct Art { px: Vec<[u8; 4]>, w: usize, h: usize, toes: bool, /** There's something on the way to those poses. */ moves: bool, beside: bool,
    /** How many rows higher she is when she kneels, so that's on the edge she sits on. Hugging her knees she still sits on it, with her feet a bit in front. */ rise: Option<[usize; 8]> }
impl Art {
    fn new(art: &[u8]) -> Option<Art> {
        let i = image::load_from_memory(art).ok()?.into_rgba8();
        let (w, h, n) = (i.width() as usize, HIGH, i.height() as usize / HIGH);
        // A mascot's is somebody else's, so it can be anything.
        if !(WIDE..=400).contains(&w) || i.height() as usize != h * n || ![PARTS, TOES + 1, MOVES, BESIDE, BESIDE + 1].contains(&n) { return None }
        // Only what's below her middle counts.
        let low = |part: usize| (0..h).rev().find(|y| (w - WIDE..w - WIDE + 88).any(|x| i.get_pixel(x as u32, (part * h + y) as u32)[3] > 127)).map_or(0, |y| y.saturating_sub(SEAT as usize + 1));
        let rise = (n > POSE).then(|| { let b = low(POSE + 1); if n < BESIDE { [0, b, 0, 0, 0, 0, 0, 0] } else { [0, b, 0, 0, 0, 0, low(MOVES + 4), low(MOVES + 5)] } });
        Some(Art { px: i.pixels().map(|p| if p[3] > 127 { [p[2], p[1], p[0], 255] } else { [0; 4] }).collect(), w, h, toes: n > PARTS, moves: n >= BESIDE, beside: n > BESIDE, rise })
    }
    /// Puts her together, every dot `dot` pixels wide and high.
    fn draw(&self, l: Look, dot: usize, to: &mut [u8]) {
        let (size, mut all) = (self.w * self.h, vec![[0u8; 4]; self.w * self.h]);
        let (pose, up) = match (l.legs, self.rise) { (5 | 7, Some(r)) => (Some(POSE), r[0]), (6, Some(r)) => (Some(POSE + 1), r[1]), (k @ 8..14, Some(r)) => (Some(MOVES + k as usize - 8), r[k as usize - 6]), _ => (None, 0) };
        let legs = match l.legs { k @ 0..3 => 5 + k as usize, 3..6 if self.toes => TOES, 14 if self.beside => TOES, k @ 3..5 => 3 + k as usize, _ => 5 };
        let third = match pose { Some(_) if self.beside => (BESIDE, up), Some(p) => (p, 0), _ => (8 + l.down as usize, 0) };
        for (part, low) in [(l.sway as usize, 0), (pose.unwrap_or(legs), 0), third, (10 + l.head as usize, l.nod as usize)] {
            let from = &self.px[part * size..][up.saturating_sub(low) * self.w..size];
            for (a, b) in all[low.saturating_sub(up) * self.w..].iter_mut().zip(from) { if b[3] > 0 { *a = *b } }
        }
        let row = self.w * dot * 4;
        for (line, block) in all.chunks_exact(self.w).zip(to.chunks_exact_mut(row * dot)) {
            let (first, rest) = block.split_at_mut(row);
            for (p, d) in line.iter().zip(first.chunks_exact_mut(dot * 4)) { for q in d.chunks_exact_mut(4) { q.copy_from_slice(p) } }
            for r in rest.chunks_exact_mut(row) { r.copy_from_slice(first) }
        }
    }
}
/// How far she is on the way to another pose: 4 is hugging her knees, -4 is kneeling, and 0 is sitting as usual. src/luna/sitting.ts does the same.
#[derive(Default)]
struct Way { at: i8, due: f64, there: f64 }
impl Way {
    /// Changes how she should sit to how far she is, at `t` milliseconds, and says in how many to ask again, or 0 once she's there.
    fn go(&mut self, l: &mut Look, t: f64) -> f64 {
        let to = match l.legs { 5 | 7 => 4, 6 => -4, _ => 0i8 };
        if self.at != to && t >= self.due {
            self.at += (to - self.at).signum();
            // From one pose to the other she doesn't sit down in between.
            if self.at == 0 { self.at = to.signum() }
            // Quick out of the mouse's way, and slow when she's sleepy.
            self.due = t + if l.legs == 7 { 130.0 } else if to < 0 { 50.0 } else { 70.0 };
            if self.at == to { self.there = t + 110.0 }
        }
        let far = self.at.unsigned_abs();
        let lands = self.at == to && to != 0 && t < self.there;
        if lands { l.nod = 1 } else if self.at != to { l.nod = [0, 2, 1, 0, 0][far as usize] }
        if self.at != to || far == 4 { l.legs = match self.at { 0 => 0, 4 => if l.legs == 7 { 7 } else { 5 }, -4 => 6, a => 7 + far + if a < 0 { 3 } else { 0 } } }
        if self.at != to { (self.due - t).max(1.0) } else if lands { self.there - t } else { 0.0 }
    }
}
/// Leaves boxes out of a picture that's `w` by `h`. They're counted from `at`.
fn cut(bits: &mut [u8], w: usize, h: usize, boxes: &[[i32; 4]], at: (i32, i32)) {
    for b in boxes {
        let on = |v: i32, by: i32, most: usize| v.saturating_add(by).clamp(0, most as i32) as usize;
        let (x0, y0, x1, y1) = (on(b[0], at.0, w), on(b[1], at.1, h), on(b[2], at.0, w), on(b[3], at.1, h));
        if x0 < x1 { for y in y0..y1 { bits[(y * w + x0) * 4..(y * w + x1) * 4].fill(0) } }
    }
}
/// How large a dot is, for each of the three sizes. Always whole pixels, or she'd be a mess.
fn dots(dpi: u32, size: u8) -> usize { let k = dpi as f64 / 96.0; (match size { 0 => k.floor(), 1 => (k * 1.34).round(), _ => (k * 2.0).round() } as usize).clamp(1, 12) }

// ---- where she sits
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Place { /** On the slim window, and clicks go through her. */ Slim, /** Wherever she's put. */ Free }
/// Where along the top edge of her window she is: how far her middle is from one of its ends, at 100%.
#[derive(Clone, Copy)]
struct Along { right: bool, by: f64 }
struct Sit {
    n: usize, /** There's no room for the umbrella. */ low: bool, /** Dressed for indoors, so it's put away. */ dry: bool, /** Somebody touched her feet. */ shy: Option<Instant>, /** Whether her knees are up because of a click, or down though she's asleep. None is as it comes. */ tucked: Option<bool>, way: Way, since: Instant, me: HWND, /** What she wears by day and at night, if that goes by the time. */ wardrobe: Option<[Vec<u8>; 2]>, art_is: Option<Vec<u8>>, art: Art, dot: usize, size: u8, dc: HDC, bmp: HBITMAP, old: HGDIOBJ, bits: *mut u8,
    place: Place, /** Nocturne's own window, the one she's been put on, and the one she's on for now. */ home: HWND, seat: HWND, on: HWND, along: Along,
    look: Look, solid: u8, shown: bool, at: (i32, i32), hop: Option<((i32, i32), Instant)>, held: Option<(POINT, (i32, i32), bool)>, glad: Option<Instant>,
    hooks: Vec<HWINEVENTHOOK>, hooked: HWND, /** What's in front of her on the slim window, from its top left corner: left, top, right and bottom. */ front: Vec<[i32; 4]>,
}
thread_local! { static HER: RefCell<[Option<Sit>; 2]> = const { RefCell::new([None, None]) }; }
/// What a double click does.
pub static OPEN: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

/// Has her sit down somewhere, or leave. `n` is which of the two it is. Only on the main thread.
#[allow(clippy::too_many_arguments)]
pub fn set(n: usize, home: HWND, place: Option<Place>, size: u8, art: Option<Vec<u8>>, at_night: Option<Vec<u8>>, dry: bool, solid: u8, lib: &Arc<Library>, sh: &Arc<Shared>) {
    let Some(place) = place else { TURN[n].fetch_add(1, Relaxed); drop(HER.with_borrow_mut(|h| h[n].take())); return };
    let wardrobe = art.clone().zip(at_night).map(|(day, night)| [day, night]);
    let art = match &wardrobe { Some([_, night]) if late() => Some(night.clone()), _ => art };
    if HER.with_borrow(|h| h[n].as_ref().is_some_and(|h| h.place != place)) { drop(HER.with_borrow_mut(|h| h[n].take())) }
    // Other clothes, or somebody else: they stay where they are.
    if HER.with_borrow_mut(|h| h[n].as_mut().is_some_and(|h| h.art_is != art && !h.wear(art.clone()))) { drop(HER.with_borrow_mut(|h| h[n].take())) }
    if HER.with_borrow(|h| h[n].is_none()) {
        let Some(s) = Sit::new(n, home, place, size, art, solid) else { eprintln!("she couldn't sit down"); return };
        think(n, s.me.0 as isize, lib.clone(), sh.clone());
        HER.with_borrow_mut(|h| h[n] = Some(s));
    }
    with(|s| if s.n == n {
        s.home = home; s.size = size; s.wardrobe = wardrobe.clone();
        if s.dry != dry { s.dry = dry; s.paint() }
        if place == Place::Slim || !real(s.seat) { s.seat = home }
        s.settle();
    });
}
/// The slim window fades: so does she, if she's on it. This one may come from any thread.
pub fn fade(solid: u8) { for n in 0..2 { let me = ME[n].load(Relaxed); if me != 0 && FADES[n].load(Relaxed) { let _ = unsafe { PostMessageW(Some(HWND(me as _)), SOLID, WPARAM(solid as usize), LPARAM(0)) }; } } }
/// The slim window's buttons are out, or away again. She's a window on top of it, so what they'd cover of her is left out.
pub fn behind(front: Vec<[i32; 4]>) { with(|s| if s.place == Place::Slim && s.front != front { s.front = front.clone(); s.paint() }) }
/// Does it for everybody who's out.
fn with(mut f: impl FnMut(&mut Sit)) { HER.with(|h| if let Ok(mut h) = h.try_borrow_mut() { for s in h.iter_mut().flatten() { f(s) } }) }
/// Is it one of theirs?
fn ours(h: HWND) -> bool { !h.is_invalid() && ME.iter().any(|m| m.load(Relaxed) == h.0 as isize) }

fn real(h: HWND) -> bool { !h.is_invalid() && unsafe { IsWindow(Some(h)) }.as_bool() }
/// Can it be seen? Windows keeps some around that only look as if they could, such as those on another desktop.
fn open(h: HWND) -> bool {
    let mut cloaked = 0u32;
    unsafe { let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as _, 4); IsWindowVisible(h).as_bool() && !IsIconic(h).as_bool() && cloaked == 0 }
}
/// Where it is, without the invisible border around it.
fn frame(h: HWND) -> RECT { let mut r = RECT::default(); unsafe { if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut RECT as _, size_of::<RECT>() as u32).is_err() { let _ = GetWindowRect(h, &mut r); } } r }
fn screen(h: HWND) -> RECT { let mut i = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() }; unsafe { let _ = GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut i); } i.rcMonitor }
fn class(h: HWND) -> String { let mut b = [0u16; 64]; let n = unsafe { GetClassNameW(h, &mut b) }; String::from_utf16_lossy(&b[..n.max(0) as usize]) }
fn taskbar() -> HWND { unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }.unwrap_or_default() }
fn above_all(h: HWND) -> bool { (unsafe { GetWindowLongPtrW(h, GWL_EXSTYLE) }) as u32 & WS_EX_TOPMOST.0 != 0 }
/// A game or a film has the whole screen, and nobody sits on that.
fn filled() -> bool { let f = unsafe { GetForegroundWindow() }; real(f) && !matches!(class(f).as_str(), "Progman" | "WorkerW") && frame(f) == screen(f) }

impl Sit {
    fn new(n: usize, home: HWND, place: Place, size: u8, art_is: Option<Vec<u8>>, solid: u8) -> Option<Sit> {
        let art = Art::new(art_is.as_deref().unwrap_or(ART))?;
        let dot = dots(unsafe { GetDpiForWindow(home) }.max(96), size);
        let (dc, bmp, old, bits) = sheet(art.w * dot, art.h * dot)?;
        static CLASS: OnceLock<u16> = OnceLock::new();
        CLASS.get_or_init(|| unsafe { RegisterClassW(&WNDCLASSW { style: CS_DBLCLKS, lpfnWndProc: Some(hears), hCursor: LoadCursorW(None, IDC_HAND).unwrap_or_default(), lpszClassName: w!("NocturneSitting"), ..Default::default() }) });
        let through = if place == Place::Slim { WS_EX_TRANSPARENT } else { WINDOW_EX_STYLE(0) };
        let me = unsafe { CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | through, w!("NocturneSitting"), w!("Nocturne"), WS_POPUP, 0, 0, 1, 1, None, None, None, None) }.unwrap_or_default();
        let s = Sit { n, low: false, dry: false, shy: None, tucked: None, way: Way::default(), since: Instant::now(), me, wardrobe: None, art_is, art, dot, size, dc, bmp, old, bits, place, home, seat: home, on: HWND::default(), along: Along { right: false, by: 0.0 }, look: Look { sway: 2, legs: 0, down: false, head: AWAKE, nod: 0 },
            solid: if place == Place::Slim { solid } else { 255 }, shown: false, at: (0, 0), hop: None, held: None, glad: None, hooks: vec![], hooked: HWND::default(), front: vec![] };
        if me.is_invalid() { return None }
        unsafe { SetTimer(Some(me), DRESS, CLOCK, None) };
        ME[n].store(me.0 as isize, Relaxed); FADES[n].store(place == Place::Slim, Relaxed);
        Some(s)
    }
    /// Listens for where the window she's on goes, and for what comes to the front.
    fn hook(&mut self) {
        if self.hooked == self.on && !self.hooks.is_empty() { return }
        self.unhook();
        self.hooked = self.on;
        unsafe {
            let thread = GetWindowThreadProcessId(self.on, None);
            let mut listen = |from, to, thread| { let h = SetWinEventHook(from, to, None, Some(news), 0, thread, WINEVENT_OUTOFCONTEXT); if !h.is_invalid() { self.hooks.push(h) } };
            listen(EVENT_OBJECT_DESTROY, EVENT_OBJECT_LOCATIONCHANGE, thread);
            listen(EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED, thread);
            // The one she was put on, while there's no room on it.
            if self.seat != self.on { let t = GetWindowThreadProcessId(self.seat, None); if t != 0 && t != thread { listen(EVENT_OBJECT_DESTROY, EVENT_OBJECT_LOCATIONCHANGE, t) } }
            listen(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, 0);
        }
    }
    fn unhook(&mut self) { for h in self.hooks.drain(..) { let _ = unsafe { UnhookWinEvent(h) }; } }

    /// Finds out where she's to be, and puts her there.
    fn settle(&mut self) {
        if self.held.is_some() { return }
        if !real(self.seat) { self.seat = self.home }
        let (mut on, mut to) = (self.seat, None);
        if real(on) {
            // She goes out of sight with somebody else's window. Without Nocturne's she has the taskbar.
            if open(on) { to = self.fits(on) } else if self.place == Place::Slim || on != self.home { self.on = on; self.hook(); return self.show(false) }
        }
        // There's no room above a window that fills the screen, so meanwhile it's the taskbar.
        if to.is_none() && self.place == Place::Free { on = taskbar(); if real(on) && !filled() && open(on) { to = self.fits(on) } }
        let hopped = self.on != on && self.shown;
        self.on = on;
        self.hook();
        let Some(to) = to else { return self.show(false) };
        let (to, dot, low) = to;
        let folds = self.low != low;
        self.low = low;
        if !self.scale(dot) && folds { self.paint() }
        self.stack();
        if hopped { self.hop = Some((self.at, Instant::now())); self.at = to; unsafe { SetTimer(Some(self.me), TIMER, 10, None) }; } else if self.hop.is_none() || self.at != to { self.hop = None; self.at = to; self.go(to) }
        self.show(true);
    }
    /// Where she'd be on that window, how large, and whether the umbrella has to go down, if there's room above it. If it's tight she's smaller.
    fn fits(&self, on: HWND) -> Option<((i32, i32), usize, bool)> { (1..=dots(unsafe { GetDpiForWindow(on) }.max(96), self.size)).rev().flat_map(|d| [(d, false), (d, true)]).find_map(|(d, low)| self.fit(on, d, low).map(|at| (at, d, low))) }
    fn fit(&self, on: HWND, dot: usize, low: bool) -> Option<(i32, i32)> {
        let (r, dpi) = (frame(on), unsafe { GetDpiForWindow(on) }.max(96));
        let (dot, k) = (dot as i32, dpi as f64 / 96.0);
        // Next to each other, until they're put somewhere else.
        let aside = self.n as i32 * SIDE * dot;
        let (wide, half) = (r.right - r.left, HAND * dot / 2);
        let x = if self.place == Place::Slim { r.right - HAND * dot - (4.0 * k) as i32 - aside }
            // On a taskbar she stays above where she was.
            else if on != self.seat { (self.at.0 + half).clamp(r.left + half, (r.right - half).max(r.left + half)) - half }
            else if self.along.by == 0.0 { (r.left + wide / 2 - half + aside).min((r.right - half * 2).max(r.left)) }
            else { let by = (self.along.by * k) as i32; (if self.along.right { r.right - by } else { r.left + by }).clamp(r.left + half.min(wide / 2), r.right - half.min(wide / 2)) - half };
        let y = r.top - SEAT * dot;
        (!unsafe { MonitorFromPoint(POINT { x: x + half, y: y + if low { FOLD * dot } else { 0 } }, MONITOR_DEFAULTTONULL) }.is_invalid()).then_some((x, y))
    }
    /// Right above the window she's on, so whatever covers that covers her.
    fn stack(&self) {
        const STAY: SET_WINDOW_POS_FLAGS = SET_WINDOW_POS_FLAGS(SWP_NOMOVE.0 | SWP_NOSIZE.0 | SWP_NOACTIVATE.0 | SWP_NOOWNERZORDER.0);
        unsafe {
            let top = above_all(self.on);
            if top != above_all(self.me) { let _ = SetWindowPos(self.me, Some(if top { HWND_TOPMOST } else { HWND_NOTOPMOST }), 0, 0, 0, 0, STAY); }
            // Somebody else on the same one is fine there too.
            let mut over = GetWindow(self.on, GW_HWNDPREV).unwrap_or_default();
            while ours(over) { if over == self.me { return } over = GetWindow(over, GW_HWNDPREV).unwrap_or_default(); }
            let _ = SetWindowPos(self.me, Some(if over.is_invalid() || (above_all(over) && !top) { HWND_TOP } else { over }), 0, 0, 0, 0, STAY);
        }
    }
    /// How far what's put down next to her goes, to the left of where she starts.
    fn left(&self) -> i32 { ((self.art.w - WIDE) * self.dot) as i32 }
    fn go(&self, (x, y): (i32, i32)) { let _ = unsafe { SetWindowPos(self.me, None, x - self.left(), y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE) }; }
    fn show(&mut self, on: bool) {
        if on == self.shown { return }
        self.shown = on;
        SEEN[self.n].store(on, Relaxed);
        if on { self.paint() } else { self.hop = None; let _ = unsafe { KillTimer(Some(self.me), TIMER) }; }
        let _ = unsafe { ShowWindow(self.me, if on { SW_SHOWNOACTIVATE } else { SW_HIDE }) };
    }
    fn scale(&mut self, dot: usize) -> bool {
        if dot == self.dot { return false }
        let Some(new) = sheet(self.art.w * dot, self.art.h * dot) else { return false };
        self.clear();
        ((self.dc, self.bmp, self.old, self.bits), self.dot) = (new, dot);
        self.paint();
        true
    }
    /// Changes when it's time to. The page may be gone by then.
    fn change(&mut self) {
        let Some(w) = &self.wardrobe else { return };
        let now = &w[late() as usize];
        if self.held.is_some() || self.art_is.as_ref() == Some(now) { return }
        let now = now.clone();
        if self.wear(Some(now)) { self.settle() }
    }
    fn wear(&mut self, art_is: Option<Vec<u8>>) -> bool {
        let Some(art) = Art::new(art_is.as_deref().unwrap_or(ART)) else { return false };
        let Some(new) = sheet(art.w * self.dot, art.h * self.dot) else { return false };
        self.clear();
        ((self.dc, self.bmp, self.old, self.bits), self.art, self.art_is) = (new, art, art_is);
        self.paint();
        if self.hop.is_none() && self.held.is_none() { self.go(self.at) }
        true
    }
    /// Knees up if they're down, and down if they're up, which they are too while she's asleep.
    fn tuck(&mut self) { let nap = self.look.legs == 7; let up = !self.tucked.unwrap_or(nap); self.tucked = (up != nap).then_some(up) }
    fn paint(&mut self) {
        if !self.shown { return }
        let mut l = self.look;
        // She likes being clicked on.
        if self.glad.is_some_and(|g| g.elapsed().as_secs_f32() < 2.0) { l.head = HAPPY }
        if self.shy.is_some_and(|g| g.elapsed().as_secs_f32() < 1.4) { l.legs = 5 }
        // A nap in another pose lasts as long as the nap.
        if l.legs != 7 && self.tucked == Some(false) { self.tucked = None }
        if let Some(up) = self.tucked && self.art.rise.is_some() { l.legs = if up { 5 } else { 0 } }
        // The buttons are out, and she makes room for them.
        if !self.front.is_empty() && self.art.rise.is_some() { l.legs = 6 }
        if self.art.moves { let ms = self.way.go(&mut l, self.since.elapsed().as_secs_f64() * 1000.0); if ms > 0.0 { unsafe { SetTimer(Some(self.me), MOVE, ms.ceil() as u32, None) }; } }
        l.down |= self.low || self.dry;
        let (w, h) = (self.art.w * self.dot, self.art.h * self.dot);
        let bits = unsafe { std::slice::from_raw_parts_mut(self.bits, w * h * 4) };
        self.art.draw(l, self.dot, bits);
        if !self.front.is_empty() { let r = frame(self.on); cut(bits, w, h, &self.front, (r.left - self.at.0 + self.left(), r.top - self.at.1)) }
        let blend = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, BlendFlags: 0, SourceConstantAlpha: self.solid, AlphaFormat: AC_SRC_ALPHA as u8 };
        let _ = unsafe { UpdateLayeredWindow(self.me, None, None, Some(&SIZE { cx: w as i32, cy: h as i32 }), Some(self.dc), Some(&POINT::default()), COLORREF(0), Some(&blend), ULW_ALPHA) };
    }
    /// On her way to another window: along in a straight line, and up a bit and down.
    fn step(&mut self) {
        let Some((from, since)) = self.hop else { let _ = unsafe { KillTimer(Some(self.me), TIMER) }; return };
        let k = (since.elapsed().as_secs_f32() / HOP).min(1.0);
        let (e, up) = (k * k * (3.0 - 2.0 * k), (k * std::f32::consts::PI).sin() * 24.0 * self.dot as f32);
        let mix = |a: i32, b: i32| a as f32 + (b - a) as f32 * e;
        if k >= 1.0 { self.hop = None; let _ = unsafe { KillTimer(Some(self.me), TIMER) }; self.go(self.at); return }
        self.go((mix(from.0, self.at.0).round() as i32, (mix(from.1, self.at.1) - up).round() as i32));
    }

    // ---- being picked up
    fn grab(&mut self) { let mut p = POINT::default(); let _ = unsafe { GetCursorPos(&mut p) }; self.hop = None; let r = { let mut r = RECT::default(); let _ = unsafe { GetWindowRect(self.me, &mut r) }; r }; self.held = Some((p, (r.left + self.left(), r.top), false)); unsafe { SetCapture(self.me) }; }
    fn drag(&mut self) {
        let mut p = POINT::default();
        if unsafe { GetCursorPos(&mut p) }.is_err() { return }
        let Some((from, at, moved)) = &mut self.held else { return };
        let to = (at.0 + p.x - from.x, at.1 + p.y - from.y);
        if !*moved { if (p.x - from.x).abs().max((p.y - from.y).abs()) < 6 { return } *moved = true; let _ = unsafe { SetWindowPos(self.me, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) }; }
        self.at = to; self.go(to);
    }
    /// Lets go of her: she goes to the window she's over, or the one just below her. With nothing there it's the taskbar.
    fn drop_at(&mut self) {
        let Some((p, at, moved)) = self.held.take() else { return };
        let _ = unsafe { ReleaseCapture() };
        if !moved {
            let now = Some(Instant::now());
            self.tuck();
            if self.art.toes && self.art.rise.is_none() && p.y - at.1 > (SEAT + 8) * self.dot as i32 { self.shy = now }
            self.glad = now; self.paint();
            unsafe { SetTimer(Some(self.me), CALM, 1420, None) };
            return
        }
        let (x, y) = (self.at.0 + HAND * self.dot as i32 / 2, self.at.1 + SEAT * self.dot as i32);
        let near = 60 * self.dot as i32;
        let mut h = unsafe { GetTopWindow(None) }.unwrap_or_default();
        let mut to = taskbar();
        for _ in 0..3000 {
            if h.is_invalid() { break }
            if !ours(h) && open(h) && !matches!(class(h).as_str(), "Progman" | "WorkerW") {
                let (r, ex) = (frame(h), unsafe { GetWindowLongPtrW(h, GWL_EXSTYLE) } as u32);
                // Not on something a click goes through, such as what another program draws over the whole screen.
                if r.right - r.left > 150 && r.bottom - r.top > 30 && ex & WS_EX_TRANSPARENT.0 == 0 && (r.left..r.right).contains(&x) && (r.top - near..r.bottom).contains(&y) { to = h; break }
            }
            h = unsafe { GetWindow(h, GW_HWNDNEXT) }.unwrap_or_default();
        }
        self.seat = to;
        let (r, k) = (frame(to), unsafe { GetDpiForWindow(to) }.max(96) as f64 / 96.0);
        let right = x - r.left > r.right - x;
        self.along = Along { right, by: (if right { r.right - x } else { x - r.left } as f64 / k).max(1.0) };
        self.on = HWND::default(); // so that she hops
        self.settle();
    }
    fn clear(&mut self) { unsafe { SelectObject(self.dc, self.old); let _ = DeleteObject(self.bmp.into()); let _ = DeleteDC(self.dc); } }
}
impl Drop for Sit { fn drop(&mut self) { ME[self.n].store(0, Relaxed); SEEN[self.n].store(false, Relaxed); self.unhook(); self.clear(); let _ = unsafe { DestroyWindow(self.me) }; } }

/// What Windows tells her window.
unsafe extern "system" fn hears(me: HWND, m: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    let with = |f: &dyn Fn(&mut Sit)| with(|s| if s.me == me { f(s) });
    match m {
        LOOK => with(&|s| { let l = Look::unpack(wp.0); if s.look != l { s.look = l; s.paint() } }),
        SOLID => with(&|s| if s.solid != wp.0 as u8 { s.solid = wp.0 as u8; s.paint() }),
        // For tests, which have no mouse: lets go of her there.
        #[cfg(debug_assertions)]
        DROP => with(&|s| { s.at = (wp.0 as i32, lp.0 as i32); s.go(s.at); s.held = Some((POINT::default(), s.at, true)); s.drop_at() }),
        #[cfg(debug_assertions)]
        PRETEND => HOUR.store(wp.0 as isize, Relaxed),
        // She's been clicked on, and that's over: first her feet, and then her smile.
        WM_TIMER if wp.0 == CALM => with(&|s| { if s.glad.is_none_or(|g| g.elapsed().as_secs_f32() >= 2.0) { let _ = unsafe { KillTimer(Some(me), CALM) }; } s.paint() }),
        WM_TIMER if wp.0 == MOVE => { let _ = unsafe { KillTimer(Some(me), MOVE) }; with(&Sit::paint) }
        WM_TIMER if wp.0 == DRESS => with(&Sit::change),
        WM_TIMER => with(&Sit::step),
        WM_LBUTTONDOWN => with(&Sit::grab),
        WM_MOUSEMOVE => with(&Sit::drag),
        WM_LBUTTONUP => with(&Sit::drop_at),
        WM_LBUTTONDBLCLK => { with(&|s| { s.tuck(); s.paint() }); if let Some(f) = OPEN.get() { f() } }
        // Something took the mouse away while she was held.
        WM_CAPTURECHANGED => with(&|s| if s.held.is_some_and(|h| h.2) { s.drop_at() } else { s.held = None }),
        WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATE as isize),
        _ => return unsafe { DefWindowProcW(me, m, wp, lp) },
    }
    LRESULT(0)
}
/// Something happened to a window.
unsafe extern "system" fn news(_: HWINEVENTHOOK, event: u32, h: HWND, object: i32, _: i32, _: u32, _: u32) {
    if object != OBJID_WINDOW.0 { return }
    with(|s| {
        // It's said a moment before the window's really gone.
        if event == EVENT_OBJECT_DESTROY { if h == s.home { s.home = HWND::default() } if h == s.seat { s.seat = s.home } }
        if event == EVENT_SYSTEM_FOREGROUND || h == s.on || h == s.seat { s.settle() }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn night_is_from_nine_to_seven() { assert_eq!([0, 6, 7, 12, 20, 21, 23].map(night), [true, true, false, false, false, true, true]) }
    #[test]
    fn she_gets_there_step_by_step() {
        let (mut w, still) = (Way::default(), Look { sway: 2, legs: 0, down: true, head: AWAKE, nod: 0 });
        let mut t = 0.0;
        let mut to = |legs: u8, w: &mut Way| { let mut seen = vec![]; for _ in 0..40 { let mut l = Look { legs, ..still }; let ms = w.go(&mut l, t); if seen.last() != Some(&l.legs) { seen.push(l.legs) } if ms == 0.0 { break } t += ms; } seen };
        assert_eq!(to(5, &mut w), [8, 9, 10, 5]);
        // Falling asleep she stays as she is.
        assert_eq!(to(6, &mut w), [10, 9, 8, 11, 12, 13, 6]);
        assert_eq!(to(1, &mut w), [13, 12, 11, 1]);
        assert_eq!(to(7, &mut w), [0, 8, 9, 10, 7]);
        assert_eq!(to(5, &mut w), [5]);
    }
    #[test]
    fn she_nods_on_the_beat() {
        let at = |k: i64, ago: f64, gap: f64, drop: f64| look(100.0, Some(Tick { k, ago, gap, soft: false }), drop, None);
        assert_eq!((at(0, 0.0, 0.5, 99.0).nod, at(0, 0.2, 0.5, 99.0).nod, at(0, 0.4, 0.5, 99.0).nod), (1, 0, 0));
        assert_eq!((at(0, 0.0, 0.5, 0.0).nod, at(0, 0.2, 0.5, 0.2).nod, at(0, 0.2, 0.5, 0.2).head), (2, 1, HAPPY));
        // In fast music it's every other beat.
        assert_eq!((at(4, 0.0, 0.3, 99.0).nod, at(5, 0.0, 0.3, 99.0).nod), (1, 0));
        // Her tail goes all the way over and back every four.
        let l: Vec<u8> = (0..40).map(|i| at(i / 10, (i % 10) as f64 * 0.05, 0.5, 99.0).sway).collect();
        assert!(l.contains(&0) && l.contains(&4) && l.windows(2).all(|w| w[0].abs_diff(w[1]) <= 1), "{l:?}");
        // Nothing moves once it's quiet, and after a while she's asleep.
        assert_eq!(look(1.0, None, 99.0, Some(1.0)), look(55.0, None, 99.0, Some(5.0)));
        assert!(look(1.0, None, 99.0, Some(9.0)).down && look(1.0, None, 99.0, Some(9.0)).head == ASLEEP);
        // She blinks, but not for long.
        let shut = (0..60000).filter(|i| look(*i as f64 / 100.0, None, 99.0, None).head == ASLEEP).count();
        assert!((1500..6000).contains(&shut), "{shut} of 60000");
        for i in 0..9000 { let l = look(i as f64 * 0.037, Some(Tick { k: i / 9, ago: (i % 9) as f64 * 0.05, gap: 0.45, soft: i % 2 == 0 }), 99.0, None); assert_eq!(Look::unpack(l.pack()), l) }
    }
    #[test]
    fn she_is_put_together_in_whole_dots() {
        let a = Art::new(ART).unwrap();
        assert_eq!((dots(96, 0), dots(96, 1), dots(96, 2), dots(144, 0), dots(144, 1), dots(144, 2), dots(192, 1)), (1, 1, 2, 1, 2, 3, 3));
        let draw = |l: Look, dot: usize| { let mut v = vec![7; a.w * a.h * dot * dot * 4]; a.draw(l, dot, &mut v); v };
        let calm = Look { sway: 2, legs: 0, down: false, head: AWAKE, nod: 0 };
        let (one, two) = (draw(calm, 1), draw(calm, 2));
        for y in 0..a.h { for x in 0..a.w { for (dy, dx) in [(0, 0), (1, 1)] { let (i, j) = ((y * a.w + x) * 4, ((y * 2 + dy) * a.w * 2 + x * 2 + dx) * 4); assert_eq!(one[i..i + 4], two[j..j + 4]) } } }
        // Buttons go in front of her, and only as far as she goes.
        let (mut v, r) = (vec![9u8; 10 * 6 * 4], [[2, 1, 50, 3], [-9, -9, -8, 90]]);
        cut(&mut v, 10, 6, &r, (3, 1));
        for y in 0..6 { for x in 0..10 { assert_eq!(v[(y * 10 + x) * 4] == 0, x >= 5 && (2..4).contains(&y), "{x} {y}") } }
        // Nothing's left open when her head drops.
        let solid = |v: &[u8]| v.chunks_exact(4).filter(|p| p[3] > 0).count();
        for nod in 1..3 { let n = solid(&draw(Look { nod, ..calm }, 1)); assert!(n.abs_diff(solid(&one)) < 60, "{n} and {}", solid(&one)) }
        assert!(Art::new(include_bytes!("../../src/luna/lunaris-peek.webp")).is_none());
        // In her boots she has the umbrella next to her while she's up, and it stays where it is.
        assert!(a.beside && a.moves);
        let next = |legs: u8| { let v = draw(Look { legs, ..calm }, 1); v[(a.h - 12) * a.w * 4..].to_vec() };
        assert!(next(5) == next(6) && next(5) == next(12) && next(5).iter().any(|b| *b > 0));
        // In a quiet part she taps them, which nobody does without boots.
        assert!(draw(Look { legs: 14, ..calm }, 1) == draw(Look { legs: 3, ..calm }, 1) && draw(Look { legs: 14, ..calm }, 1) != one);
        // Without them there's more to see.
        for name in ["socks", "bare"] {
            let a = Art::new(&outfit(name)).unwrap();
            let draw = |legs: u8| { let mut v = vec![7; a.w * a.h * 4]; a.draw(Look { legs, down: true, ..calm }, 1, &mut v); v };
            assert!(a.toes && a.moves && !a.beside && a.w > WIDE && draw(3) == draw(4));
            for (i, j) in [(0, 1), (0, 2), (0, 3), (0, 5), (3, 5), (5, 6)] { assert!(draw(i) != draw(j), "{name} {i} {j}") }
            assert!(draw(14) == draw(0));
            // Nothing hangs over the edge while she kneels, and nothing's missing at the top. Hugging her knees only her feet do, a bit.
            let rows = |v: Vec<u8>| { let on = |y: &usize| v[y * a.w * 4..][..a.w * 4].chunks_exact(4).any(|p| p[3] > 0); ((0..a.h).find(on).unwrap(), (0..a.h).rev().find(on).unwrap()) };
            for legs in [6, 12, 13] { let (top, low) = rows(draw(legs)); assert!(top > 0 && low == SEAT as usize + 1, "{name} {legs}: {top} to {low}") }
            for legs in [5, 7, 10] { let (_, low) = rows(draw(legs)); assert!((1..=SEAT as usize + 12).contains(&low), "{name} {legs}: {low}") }
        }
    }
    #[test]
    fn toes_wiggle_where_its_quiet() {
        let s = Score { fps: 10.0, rows: (0..200).flat_map(|i| [if i < 100 { 40 } else { 200 }; 8]).collect(), beats: vec![0.0, 5.0, 15.0, 19.9, 30.0], ..Default::default() };
        assert_eq!(quiet(&s)[..4], [true, true, false, false]);
        assert_eq!(look(1.0, Some(Tick { k: 2, ago: 0.0, gap: 0.5, soft: true }), 99.0, None).legs, 3);
        let at = |k: i64, soft: bool| look(1.0, Some(Tick { k, ago: 0.0, gap: 0.5, soft }), 99.0, None).legs;
        assert_eq!((at(0, true), at(4, true), at(1, true), at(0, false)), (14, 14, 0, 0));
    }
}
