//! Somebody small, sitting on the edge of a window: on the slim one, or on top of any other you put her on. She's pixel art in a window of
//! her own, cut into parts by scripts/sitting.py, and nods along with what's playing. That's worked out here and not by the page, so she
//! goes on while Nocturne's in the tray. All she ever knows about another window is where it is: she never touches it.
//! `Mind` decides on a thread of its own how she sits, and only says so when that changes. Her windows have one too: on the
//! main thread, moving Nocturne would have to wait for her every step of the way.
use crate::{audio::{ears::Score, engine::Shared}, library::Library, peek::sheet, podcasts::EPISODE};
use std::{cell::RefCell, collections::VecDeque, sync::{Arc, Mutex, OnceLock, atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering::Relaxed}}, time::{Duration, Instant}};
use windows::{Win32::{Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM},
    Graphics::{Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute}, Gdi::{AC_SRC_ALPHA, AC_SRC_OVER, BLENDFUNCTION, DeleteDC, DeleteObject, GetMonitorInfoW, HBITMAP, HDC, HGDIOBJ, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTONULL, MONITORINFO, MonitorFromPoint, MonitorFromWindow, SelectObject}},
    System::{SystemInformation::GetLocalTime, Threading::GetCurrentThreadId}, UI::{Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent}, HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForWindow, SetThreadDpiAwarenessContext}, Input::KeyboardAndMouse::{ReleaseCapture, SetCapture}, WindowsAndMessaging::*}}, core::w};

/// Made by scripts/sitting.py.
const ART: &[u8] = include_bytes!("../../src/luna/lunaris-sitting.webp");
/// Lunaris without her boots, by what src/luna/who.ts calls it, or as usual.
pub fn outfit(name: &str) -> Vec<u8> { match name { "socks" => include_bytes!("../../src/luna/lunaris-socks.webp") as &[u8], "bare" => include_bytes!("../../src/luna/lunaris-bare.webp"), "pajamas" => include_bytes!("../../src/luna/lunaris-pajamas.webp"), "pajamas-bare" => include_bytes!("../../src/luna/lunaris-pajamas-bare.webp"), _ => ART }.to_vec() }
/// Her changing from one of those into another, and in what order those pictures go: scripts/changing.py makes both.
const CHANGING: &[u8] = include_bytes!("../../src/luna/lunaris-change.webp");
const ORDER: &str = include_str!("../../src/luna/lunaris-change.json");
/// The same in her pajamas, and asleep and stretching in them. Those come from scripts/pajamas.py.
const PJ_CHANGING: &[u8] = include_bytes!("../../src/luna/lunaris-pajamas-change.webp");
const PJ_ORDER: &str = include_str!("../../src/luna/lunaris-pajamas.json");
const PJ_NAPPING: &[u8] = include_bytes!("../../src/luna/lunaris-pajamas-nap.webp");
const PJ_STRETCHING: &[u8] = include_bytes!("../../src/luna/lunaris-pajamas-stretch.webp");
/// What she wears, in the order of `which`. The last two are her pajamas, in socks and barefoot.
const WEARS: [&str; 5] = ["boots", "socks", "bare", "pajamas", "pajamas-bare"];
fn cozy(n: usize) -> bool { n > 2 }
fn feet(n: usize) -> usize { if cozy(n) { n - 2 } else { n } }
/// How many parts come before those pictures.
const ACTS: usize = 14;
/// Which of her outfits it is, by `WEARS`, or none of them if it's somebody else.
fn which(art: Option<&[u8]>) -> Option<usize> { match art { None => Some(0), Some(a) => WEARS.iter().position(|n| outfit(n) == a) } }
/// A picture, for how many milliseconds, which face, and how many dots her head's down.
type Step = [u16; 4];
/// How she gets from one to another, one thing after the other. src/luna/sitting.ts does the same.
fn steps(from: usize, to: usize) -> Vec<Step> {
    let Ok(all) = serde_json::from_str::<std::collections::HashMap<String, Vec<Step>>>(if cozy(to) { PJ_ORDER } else { ORDER }) else { return vec![] };
    let l = |n: &str| all.get(n).cloned().unwrap_or_default();
    // From boots to bare feet, or back, she doesn't get up in between.
    let both = |a: &str, b: &str| { let mut a = l(a); a.pop(); a.extend(l(b).into_iter().skip(1)); a };
    match (from, to) { (0, 1) => l("boots off"), (1, 2) => l("socks off"), (0, 2) => both("boots off", "socks off"), (2, 1) => l("socks on"), (1, 0) => l("boots on"), (2, 0) => both("socks on", "boots on"), (3, 4) => l("socks off"), (4, 3) => l("socks on"), /* Into her pajamas and out of them there's nothing in between. */ _ => vec![] }
}
/// Her on the way to other clothes.
struct Act { steps: Vec<Step>, to: usize, since: Instant, sway: u8, swung: Instant }
/// Her lying down, by scripts/napping.py: nine tails from left to right, the umbrella, her legs by what she wears, and the rest of her, which is
/// asleep, smiling, flicking an ear, or yawning in two ways.
const NAPPING: &[u8] = include_bytes!("../../src/luna/lunaris-nap.webp");
const NAP_PARTS: usize = 18;
const LONG: usize = 190;
/// And her stretching, by scripts/stretching.py: five tails, her legs by what she wears, and her upper bodies. The order is an upper body, for how many
/// milliseconds, and which tail.
const STRETCHING: &[u8] = include_bytes!("../../src/luna/lunaris-stretch.webp");
#[derive(serde::Deserialize, Default)]
struct Airs { stretch: Vec<[u32; 3]>, rubs: Vec<[u32; 3]> }
fn airs() -> &'static Airs { static A: OnceLock<Airs> = OnceLock::new(); A.get_or_init(|| serde_json::from_str(include_str!("../../src/luna/lunaris-stretch.json")).unwrap_or_default()) }
/// Which one it is after `u` milliseconds: the tail, her upper body, and for how long that's good.
fn plays(mut u: u64, l: &[[u32; 3]]) -> Option<(usize, usize, u64)> { for &[top, ms, tail] in l { if u < ms as u64 { return Some((tail as usize, top as usize, ms as u64 - u + 1)) } u -= ms as u64 } None }
fn long(l: &[[u32; 3]]) -> u64 { l.iter().map(|s| s[1] as u64).sum() }
/// What she stretches in, or sleeps.
fn airing(pj: bool, up: bool) -> &'static [u8] { match (pj, up) { (false, true) => STRETCHING, (false, false) => NAPPING, (true, true) => PJ_STRETCHING, _ => PJ_NAPPING } }
/// Her asleep: since when, since when she's awake again, which legs those are, and whether it's only a stretch.
struct Nap { since: Instant, woke: Option<Instant>, legs: usize, /** In her pajamas. */ pj: bool, just: bool, /** Woken before she'd lain down. */ stays: bool }
/// How long each picture of a yawn takes, before and after.
const YAWN: [u64; 3] = [500, 1100, 500];
const WAKES: [u64; 3] = [250, 650, 300];
fn yawn(mut u: u64, l: [u64; 3]) -> Option<(usize, usize, u64)> { for (i, ms) in l.into_iter().enumerate() { if u < ms { return Some((1, 3 + i % 2, ms - u + 1)) } u -= ms } None }
/// What she does while she dreams, `t` seconds in: where her tail is, which face, and for how many milliseconds. src/luna/sitting.ts does the same.
fn dream(t: f64) -> (usize, usize, u64) {
    const LONG: f64 = 6.0;
    let n = (t / LONG).floor() as i64;
    let (u, r) = (t - n as f64 * LONG - dice(n * 5 + 3) * 3.0, dice(n * 7 + 2));
    let (over, right, smile) = (n % 5 == 4, n / 5 % 2 == 1, (dice(n * 3 + 1) < 0.45) as usize);
    let side = |k: usize| if right { 8 - k } else { k };
    if u < 0.0 { return (side(1), smile, (-u * 1000.0) as u64 + 1) }
    let (every, way): (f64, &[usize]) = if over { (0.17, &[2, 3, 4, 5, 6, 7, 8, 8]) } else if r < 0.65 { (0.11, &[2, 3, 2, 1, 0, 0]) } else if r < 0.9 { (0.12, &[1, 1, 1]) } else { (0.12, &[]) };
    let i = (u / every) as usize;
    let Some(k) = way.get(i) else { return (side(if over { 7 } else { 1 }), smile, (((n + 1) as f64 * LONG - t) * 1000.0).max(0.0) as u64 + 1) };
    (side(*k), if !over && r >= 0.65 && i % 2 == 0 { 2 } else { smile }, (((i + 1) as f64 * every - u) * 1000.0).max(0.0) as u64 + 1)
}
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
/// There's something in `JOBS`.
const JOB: u32 = WM_APP + 11;
#[cfg(debug_assertions)]
const MOUSE: u32 = WM_APP + 12;
const TIMER: usize = 1;
const CALM: usize = 2;
const MOVE: usize = 3;
const DRESS: usize = 4;
const DOZE: usize = 5;
const HOVER: usize = 6;
/// Whether she's still in front of the window she's on.
const ABOVE: usize = 8;
/// The rest of Lunaris's faces, made by scripts/faces.py: how large each of them is, and where they go among the usual 144 dots.
const FACES: &[u8] = include_bytes!("../../src/luna/lunaris-faces.webp");
const FACE: (usize, usize, usize, usize) = (28, 24, 92, 62);
fn faces() -> &'static [[u8; 4]] { static F: OnceLock<Vec<[u8; 4]>> = OnceLock::new(); F.get_or_init(|| image::load_from_memory(FACES).map(|i| dots_of(&i.into_rgba8())).unwrap_or_default()) }
fn dots_of(i: &image::RgbaImage) -> Vec<[u8; 4]> { i.pixels().map(|p| if p[3] > 127 { [p[2], p[1], p[0], 255] } else { [0; 4] }).collect() }

/// How often she looks at the clock, for what she wears by the time of day.
const CLOCK: u32 = if cfg!(debug_assertions) { 1000 } else { 60_000 };
/// For tests: the hour it's meant to be, or -1 for what it really is.
static HOUR: AtomicIsize = AtomicIsize::new(-1);
/// Whether it's late enough for what's worn at night, by the PC's clock. The page goes by the same hours: see `late` in src/luna/who.ts.
fn late() -> bool { let h = HOUR.load(Relaxed); night(if h < 0 { unsafe { GetLocalTime() }.wHour as isize } else { h }) }
fn night(h: isize) -> bool { !(7..21).contains(&h) }

// ---- how she sits
/// Four to seven minutes from now.
fn later() -> Instant { Instant::now() + Duration::from_secs(if cfg!(debug_assertions) { 40 } else { 240 + unsafe { GetLocalTime() }.wMilliseconds as u64 * 180 / 1000 }) }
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
/// The rest of them are only Lunaris's, in the order of scripts/faces.py.
const SURPRISED: u8 = 4; const AMAZED: u8 = 5; const POUT: u8 = 6; const HUM: u8 = 7; const SING: u8 = 8; const WINK: u8 = 9;
const BLEP: u8 = 10; const SHY: u8 = 11; const EMBARRASSED: u8 = 12; const FLIRTY: u8 = 13; const FLIRTIER: u8 = 14;
const FLUSTERED: u8 = 15; const GREMLIN: u8 = 16; const SMUG: u8 = 17; const SMUGGER: u8 = 18; const STARRY: u8 = 19;
const WHIMS: [u8; 6] = [SMUG, SMUGGER, BLEP, GREMLIN, FLIRTY, WINK];
/// What somebody else does instead.
fn plain(head: u8) -> u8 { match head { 0..4 => head, WINK | BLEP | SHY | EMBARRASSED | FLIRTY | FLIRTIER | FLUSTERED | STARRY => HAPPY, _ => AWAKE } }
impl Look {
    fn pack(self) -> usize { self.sway as usize | (self.legs as usize) << 4 | (self.down as usize) << 8 | (self.head as usize) << 12 | (self.nod as usize) << 20 }
    fn unpack(v: usize) -> Look { let f = |k: usize| (v >> k & 15) as u8; Look { sway: f(0).min(4), legs: f(4).min(14), down: f(8) > 0, head: (v >> 12 & 31).min(STARRY as usize) as u8, nod: f(20).min(2) } }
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
struct Mind { song: u64, id: i64, beats: Vec<f64>, soft: Vec<bool>, drops: Vec<f64>, gap: f64, asked: Option<Instant>, still: Option<Instant>, /** From when to when there's singing, by the lyrics, and whether those say so. */ lines: Vec<(f64, f64)>, temper: Temper }
/// Several songs skipped in a row, and she'd have liked to hear one of them.
#[derive(Default, Clone, Copy)]
struct Temper { song: u64, since: Option<Instant>, n: u32, until: Option<Instant> }
/// What's found out about a song, which takes a moment, and what song that is.
type Found = Arc<Mutex<Option<(i64, Vec<f64>, Vec<f64>, f64, Vec<bool>, Vec<(f64, f64)>)>>>;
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
        if self.temper.song != song {
            let (now, was) = (Instant::now(), self.temper);
            let n = if was.song > 0 && was.since.is_some_and(|s| s.elapsed().as_secs() < 10) { was.n + 1 } else { 0 };
            self.temper = Temper { song, since: Some(now), n, until: if n > 2 { Some(now + Duration::from_secs(5)) } else { was.until } };
        }
        let mut at = at;
        if live {
            // A station's beats are found a few seconds ahead, over and over. What's just been or is about to be stays put, so none lands twice.
            at += base.unwrap_or(0.0);
            if self.id != id { *self = Mind { id, temper: self.temper, ..Mind::default() } }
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
            *self = Mind { song, id, temper: self.temper, ..Mind::default() };
            if (1..EPISODE).contains(&id) {
                let (lib, found) = (lib.clone(), found.clone());
                std::thread::spawn(move || if let Ok(s) = lib.score(id) {
                    let l = |v: Vec<f32>| v.into_iter().map(f64::from).collect();
                    *found.lock().unwrap_or_else(|e| e.into_inner()) = Some((id, l(s.beats.clone()), l(s.drops.iter().map(|d| d.0).collect()), if s.tempo > 0.0 { 60.0 / s.tempo as f64 } else { 0.5 }, quiet(&s), lib.lyrics(id).map(|w| w.sung()).unwrap_or_default()));
                });
            }
        }
        if !live && self.beats.is_empty() && let Some(f) = found.lock().unwrap_or_else(|e| e.into_inner()).take_if(|f| f.0 == id) { (self.beats, self.drops, self.gap, self.soft, self.lines) = (f.1, f.2, f.3, f.4, f.5) }
        let n = self.beats.partition_point(|b| *b <= at);
        let tick = n.checked_sub(1).map(|k| Tick { k: k as i64, ago: at - self.beats[k], gap: self.beats.get(n).map_or(self.gap, |b| b - self.beats[k]).clamp(0.2, 2.0), soft: self.soft.get(k).copied().unwrap_or(false) }).filter(|b| b.ago < b.gap * 4.0);
        let drop = self.drops.iter().filter(|d| **d <= at + 0.03).map(|d| at - d).fold(99.0, f64::min);
        let mut l = look(t, tick, drop, None);
        l.head = self.feels(l.head, t, at, tick, live);
        l
    }
    /// Which face that is. src/luna/sitting.ts does the same.
    fn feels(&self, head: u8, t: f64, at: f64, tick: Option<Tick>, live: bool) -> u8 {
        if self.temper.until.is_some_and(|u| Instant::now() < u) { return POUT }
        if head == HAPPY { return STARRY }
        if head == ASLEEP { return head }
        // Now and then she just has something on her mind.
        let n = (t / 40.0).floor() as i64;
        let u = t - n as f64 * 40.0 - dice(n * 7 + 5) * 36.0;
        if u > 0.0 && u < 2.8 { return WHIMS[(dice(n * 3 + 8) * WHIMS.len() as f64) as usize % WHIMS.len()] }
        // She sings along for a few lines, and then she just listens for a few.
        let k = tick.map_or(0, |t| t.k);
        let i = self.lines.partition_point(|l| l.0 <= at);
        let hums = !live && if self.lines.is_empty() { tick.is_some_and(|t| t.soft) && dice(k.div_euclid(16) * 3 + 1) < 0.5 } else { i > 0 && at < self.lines[i - 1].1 && dice((i as i64 - 1) / 3 * 5 + 2) < 0.5 };
        if hums { if k % 2 == 0 { HUM } else { SING } } else { head }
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
struct Art { px: Vec<[u8; 4]>, w: usize, h: usize, toes: bool, /** There's something on the way to those poses. */ moves: bool, beside: bool, /** She's Lunaris, who has more faces. */ faced: bool,
    /** How many rows higher she is when she kneels, so that's on the edge she sits on. Hugging her knees she still sits on it, with her feet a bit in front. */ rise: Option<[usize; 8]> }
impl Art {
    fn new(art: &[u8]) -> Option<Art> { Art::read(art, false) }
    fn read(art: &[u8], acts: bool) -> Option<Art> {
        let i = image::load_from_memory(art).ok()?.into_rgba8();
        let (w, h, n) = (i.width() as usize, HIGH, i.height() as usize / HIGH);
        // A mascot's is somebody else's, so it can be anything.
        if !(WIDE..=400).contains(&w) || i.height() as usize != h * n || !(if acts { n > ACTS } else { [PARTS, TOES + 1, MOVES, BESIDE, BESIDE + 1].contains(&n) }) { return None }
        // Only what's below her middle counts.
        let low = |part: usize| (0..h).rev().find(|y| (w - WIDE..w - WIDE + 88).any(|x| i.get_pixel(x as u32, (part * h + y) as u32)[3] > 127)).map_or(0, |y| y.saturating_sub(SEAT as usize + 1));
        let rise = (n > POSE && !acts).then(|| { let b = low(POSE + 1); if n < BESIDE { [0, b, 0, 0, 0, 0, 0, 0] } else { [0, b, 0, 0, 0, 0, low(MOVES + 4), low(MOVES + 5)] } });
        Some(Art { px: dots_of(&i), faced: !acts && which(Some(art)).is_some(), w, h, toes: n > PARTS, moves: n >= BESIDE, beside: n > BESIDE, rise })
    }
    /// Puts her together, every dot `dot` pixels wide and high.
    fn draw(&self, l: Look, dot: usize, to: &mut [u8]) {
        let (pose, up) = match (l.legs, self.rise) { (5 | 7, Some(r)) => (Some(POSE), r[0]), (6, Some(r)) => (Some(POSE + 1), r[1]), (k @ 8..14, Some(r)) => (Some(MOVES + k as usize - 8), r[k as usize - 6]), _ => (None, 0) };
        let legs = match l.legs { k @ 0..3 => 5 + k as usize, 3..6 if self.toes => TOES, 14 if self.beside => TOES, k @ 3..5 => 3 + k as usize, _ => 5 };
        let third = match pose { Some(_) if self.beside => (BESIDE, up), Some(p) => (p, 0), _ => (8 + l.down as usize, 0) };
        let face = (self.faced && l.head > FLICK).then(|| (l.head as usize - 4, l.nod as usize));
        let parts = [(l.sway as usize, 0), (pose.unwrap_or(legs), 0), third, (10 + plain(l.head) as usize, l.nod as usize)];
        self.lay(&parts[..parts.len() - face.is_some() as usize], face, up, dot, to);
    }
    /// The same for one of the pictures of her changing.
    fn act(&self, sway: u8, [act, _, head, nod]: Step, dot: usize, to: &mut [u8]) { self.lay(&[(sway as usize, 0), (ACTS + act as usize, 0), (10 + head as usize, nod as usize)], None, 0, dot, to) }
    /// And for her lying down.
    fn nap(&self, (tail, top): (usize, usize), legs: usize, umbrella: bool, dot: usize, to: &mut [u8]) { let two = self.px.len() / (self.w * self.h) > NAP_PARTS && legs == 2; let l = [(9, 0), (10 + legs, 0), (tail, 0), (13 + top + two as usize * 5, 0)]; self.lay(&l[!umbrella as usize..], None, 0, dot, to) }
    /// In her pajamas there are upper bodies for both, one after the other, when she's asleep too.
    fn stretch(&self, (tail, top): (usize, usize), legs: usize, dot: usize, to: &mut [u8]) { let two = self.px.len() / (self.w * self.h) > 16 && legs == 2; self.lay(&[(tail, 0), (5 + legs, 0), (8 + top + two as usize * 8, 0)], None, 0, dot, to) }
    /// Every part, and how many rows lower it goes. A face goes on last.
    fn lay(&self, parts: &[(usize, usize)], face: Option<(usize, usize)>, up: usize, dot: usize, to: &mut [u8]) {
        let (size, mut all) = (self.w * self.h, vec![[0u8; 4]; self.w * self.h]);
        for &(part, low) in parts {
            let from = &self.px[part * size..][up.saturating_sub(low) * self.w..size];
            for (a, b) in all[low.saturating_sub(up) * self.w..].iter_mut().zip(from) { if b[3] > 0 { *a = *b } }
        }
        if let Some((face, low)) = face {
            let (x, y, wide, high) = FACE;
            for (k, line) in faces().chunks_exact(wide).skip(face * high).take(high).enumerate() {
                let Some(row) = (y + k + low).checked_sub(up) else { continue };
                for (a, b) in all[row * self.w + self.w - WIDE + x..].iter_mut().zip(line) { if b[3] > 0 { *a = *b } }
            }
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
    n: usize, /** There's no room for the umbrella. */ low: bool, /** Dressed for indoors, so it's put away. */ dry: bool, /** Somebody touched her feet. */ shy: Option<Instant>, /** Whether her knees are up because of a click, or down though she's asleep. None is as it comes. */ tucked: Option<bool>, way: Way, since: Instant, me: HWND, /** What she wears by day and at night, if that goes by the time. */ wardrobe: Option<[Vec<u8>; 2]>, art_is: Option<Vec<u8>>, art: Art, act: Option<Act>, nap: Option<Nap>, /** When she'd like a stretch in between. */ due: Instant, /** Until when she's awake without music, because she's been clicked on. */ roused: Option<Instant>, /** Things may move. */ glide: bool, dot: usize, size: u8, dc: HDC, bmp: HBITMAP, old: HGDIOBJ, bits: *mut u8,
    place: Place, /** Nocturne's own window, the one she's been put on, and the one she's on for now. */ home: HWND, seat: HWND, on: HWND, along: Along,
    look: Look, solid: u8, shown: bool, at: (i32, i32), hop: Option<((i32, i32), Instant)>, held: Option<(POINT, (i32, i32), bool)>, /** Since when she's been carried around. */ picked: Option<Instant>, /** What she makes of something that's happened, and until when. */ feel: Option<(u8, Instant)>, /** How often she's been clicked on in a row, and when. */ pokes: (usize, Option<Instant>), /** When the mouse was last where her feet were. */ kneels: Option<Instant>,
    hooks: Vec<HWINEVENTHOOK>, hooked: HWND, /** What's in front of her on the slim window, from its top left corner: left, top, right and bottom. */ front: Vec<[i32; 4]>,
}
thread_local! { static HER: RefCell<[Option<Sit>; 2]> = const { RefCell::new([None, None]) }; }
/// What a double click does.
pub static OPEN: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

type Job = Box<dyn FnOnce() + Send>;
static JOBS: Mutex<VecDeque<Job>> = Mutex::new(VecDeque::new());
/// Does something on the thread their windows are on, after whatever else it's been asked to do. That starts with the first of them.
fn there(f: impl FnOnce() + Send + 'static) {
    static THREAD: OnceLock<u32> = OnceLock::new();
    JOBS.lock().unwrap_or_else(|e| e.into_inner()).push_back(Box::new(f));
    let id = *THREAD.get_or_init(|| {
        let (tx, rx) = std::sync::mpsc::channel();
        let _ = std::thread::Builder::new().name("windows".into()).spawn(move || unsafe {
            let mut m = MSG::default();
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            // It can be sent messages once it has looked for one.
            let _ = PeekMessageW(&mut m, None, 0, 0, PM_NOREMOVE);
            let _ = tx.send(GetCurrentThreadId());
            while GetMessageW(&mut m, None, 0, 0).0 > 0 {
                if m.message != JOB || !m.hwnd.is_invalid() { DispatchMessageW(&m); continue }
                loop { let job = JOBS.lock().unwrap_or_else(|e| e.into_inner()).pop_front(); if let Some(job) = job { job() } else { break } }
            }
        });
        rx.recv().unwrap_or(0)
    });
    if unsafe { PostThreadMessageW(id, JOB, WPARAM(0), LPARAM(0)) }.is_err() { eprintln!("nobody can sit down") }
}

/// Has her sit down somewhere, or leave. `n` is which of the two it is.
#[allow(clippy::too_many_arguments)]
pub fn set(n: usize, home: HWND, place: Option<Place>, size: u8, art: Option<Vec<u8>>, at_night: Option<Vec<u8>>, dry: bool, glide: bool, solid: u8, lib: &Arc<Library>, sh: &Arc<Shared>) {
    let (home, lib, sh) = (home.0 as isize, lib.clone(), sh.clone());
    there(move || seated(n, HWND(home as _), place, size, art, at_night, dry, glide, solid, &lib, &sh));
}
#[allow(clippy::too_many_arguments)]
fn seated(n: usize, home: HWND, place: Option<Place>, size: u8, art: Option<Vec<u8>>, at_night: Option<Vec<u8>>, dry: bool, glide: bool, solid: u8, lib: &Arc<Library>, sh: &Arc<Shared>) {
    let Some(place) = place else { TURN[n].fetch_add(1, Relaxed); drop(HER.with_borrow_mut(|h| h[n].take())); return };
    let wardrobe = art.clone().zip(at_night).map(|(day, night)| [day, night]);
    let art = match &wardrobe { Some([_, night]) if late() => Some(night.clone()), _ => art };
    if HER.with_borrow(|h| h[n].as_ref().is_some_and(|h| h.place != place)) { drop(HER.with_borrow_mut(|h| h[n].take())) }
    // Other clothes, or somebody else: they stay where they are.
    if HER.with_borrow_mut(|h| h[n].as_mut().is_some_and(|h| { h.glide = glide; h.art_is != art && !h.waits(&wardrobe) && !h.dress(art.clone()) })) { drop(HER.with_borrow_mut(|h| h[n].take())) }
    if HER.with_borrow(|h| h[n].is_none()) {
        let Some(s) = Sit::new(n, home, place, size, art, solid) else { eprintln!("she couldn't sit down"); return };
        think(n, s.me.0 as isize, lib.clone(), sh.clone());
        HER.with_borrow_mut(|h| h[n] = Some(s));
    }
    with(|s| if s.n == n {
        s.home = home; s.size = size; s.wardrobe = wardrobe.clone();
        if s.dry != dry { s.dry = dry; if s.act.is_none() { s.paint() } }
        if place == Place::Slim || !real(s.seat) { s.seat = home }
        s.settle();
    });
}
/// The slim window fades: so does she, if she's on it. This one may come from any thread.
pub fn fade(solid: u8) { for n in 0..2 { let me = ME[n].load(Relaxed); if me != 0 && FADES[n].load(Relaxed) { let _ = unsafe { PostMessageW(Some(HWND(me as _)), SOLID, WPARAM(solid as usize), LPARAM(0)) }; } } }
/// The slim window's buttons are out, or away again. She's a window on top of it, so what they'd cover of her is left out.
pub fn behind(front: Vec<[i32; 4]>) { there(move || with(|s| if s.place == Place::Slim && s.front != front { s.front = front.clone(); s.paint() })) }
/// Does it for everybody who's out.
fn with(mut f: impl FnMut(&mut Sit)) { HER.with(|h| if let Ok(mut h) = h.try_borrow_mut() { for s in h.iter_mut().flatten() { f(s) } }) }
/// Is it one of theirs?
fn ours(h: HWND) -> bool { !h.is_invalid() && ME.iter().any(|m| m.load(Relaxed) == h.0 as isize) }

#[cfg(debug_assertions)]
static AT: Mutex<Option<(i32, i32)>> = Mutex::new(None);
fn mouse() -> Option<POINT> {
    #[cfg(debug_assertions)]
    if let Some((x, y)) = *AT.lock().unwrap() { return Some(POINT { x, y }) }
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p) }.is_ok().then_some(p)
}
/// A song's been given a heart.
pub fn fond() { if ME.iter().any(|m| m.load(Relaxed) != 0) { there(|| with(|s| if !s.asleep() { let any = unsafe { GetLocalTime() }.wMilliseconds / 10 % 2; s.feels(if any == 0 { FLIRTIER } else { WINK }, 2500) })) } }

/// Something's been said in the chat that she has a face for. That's only ever about the first of them.
pub fn feel(face: u8, ms: u64) { if ME[0].load(Relaxed) != 0 { there(move || with(|s| if s.n == 0 && !s.asleep() { s.feels(face.min(STARRY), ms.min(10_000)) })) } }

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
        let s = Sit { n, low: false, dry: false, shy: None, tucked: None, way: Way::default(), since: Instant::now(), me, wardrobe: None, art_is, art, act: None, nap: None, due: later(), roused: None, glide: true, dot, size, dc, bmp, old, bits, place, home, seat: home, on: HWND::default(), along: Along { right: false, by: 0.0 }, look: Look { sway: 2, legs: 0, down: false, head: AWAKE, nod: 0 },
            solid: if place == Place::Slim { solid } else { 255 }, shown: false, at: (0, 0), hop: None, held: None, picked: None, feel: None, pokes: (0, None), kneels: None, hooks: vec![], hooked: HWND::default(), front: vec![] };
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
    fn left(&self) -> i32 {
        let by = ((self.art.w - WIDE) * self.dot) as i32;
        // Lying down she stays on the window.
        if self.art.w != LONG || self.nap.is_none() || self.held.is_some() || !real(self.on) { return by }
        let (r, x) = (frame(self.on), self.at.0 - by);
        self.at.0 - x.clamp(r.left, (r.right - (self.art.w * self.dot) as i32).max(r.left))
    }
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
        // Asleep she stays the way she is, and does it once she's awake.
        if self.nods(&now) { return }
        if self.dress(Some(now)) { self.settle() }
    }
    /// Whether she'd rather sleep than change into that.
    fn nods(&self, to: &[u8]) -> bool { self.shown && self.glide && (self.asleep() || self.nap.is_some()) && which(self.art_is.as_deref()).is_some() && which(Some(to)).is_some() }
    /// It's only the time of day that's changed, not what she's been told to wear.
    fn waits(&self, wardrobe: &Option<[Vec<u8>; 2]>) -> bool { wardrobe.as_ref().is_some_and(|w| self.wardrobe.as_ref() == Some(w) && self.nods(&w[late() as usize])) }
    /// Puts something else on. If it's Lunaris and she can be seen, she does that herself, one thing after the other.
    fn dress(&mut self, art_is: Option<Vec<u8>>) -> bool {
        // She's at it. What's next comes after that.
        if self.act.is_some() && self.shown && which(art_is.as_deref()).is_some() { self.art_is = art_is; return true }
        self.act = None;
        self.nap = None;
        let l = match (which(self.art_is.as_deref()), which(art_is.as_deref())) { (Some(a), Some(b)) if self.shown && self.glide && self.held.is_none() => (steps(a, b), b), _ => (vec![], 0) };
        if l.0.is_empty() || !self.begin(l.0, l.1) { return self.wear(art_is) }
        self.art_is = art_is;
        true
    }
    fn begin(&mut self, steps: Vec<Step>, to: usize) -> bool {
        let Some(art) = Art::read(if cozy(to) { PJ_CHANGING } else { CHANGING }, true) else { return false };
        self.act = Some(Act { steps, to, since: Instant::now(), sway: 2, swung: Instant::now() });
        if !self.put(art) { self.act = None; return false }
        true
    }
    /// The next picture of her changing, or what's after that. Says whether she's still at it.
    fn acts(&mut self) -> bool {
        let Some(a) = &mut self.act else { return false };
        let since = a.since.elapsed().as_millis() as u64;
        let mut left = since;
        let step = a.steps.iter().find(|s| { let on = left < s[1] as u64; if !on { left -= s[1] as u64 } on }).copied();
        let Some(step) = step else {
            let to = a.to;
            self.act = None;
            let next = which(self.art_is.as_deref()).unwrap_or(to);
            // Something else has been chosen by now.
            let l = steps(to, next);
            if !l.is_empty() && self.begin(l, next) { return true }
            let on = self.art_is.clone();
            return self.wear(on);
        };
        // Her tail goes on, one step at a time.
        if a.swung.elapsed().as_millis() > 110 { a.swung = Instant::now(); let want = (2.0 + 2.0 * (since as f64 / 540.0).sin()).round() as u8; a.sway = if want > a.sway { a.sway + 1 } else if want < a.sway { a.sway - 1 } else { want } }
        let sway = a.sway;
        unsafe { SetTimer(Some(self.me), MOVE, (step[1] as u64 - left).clamp(1, 110) as u32, None) };
        let (w, h) = (self.art.w * self.dot, self.art.h * self.dot);
        self.art.act(sway, step, self.dot, unsafe { std::slice::from_raw_parts_mut(self.bits, w * h * 4) });
        self.flip();
        true
    }
    /// Stretches, lies down when she's asleep, and dreams. Says whether that's what she's doing.
    fn naps(&mut self) -> bool {
        let lies = self.asleep() && self.tucked != Some(false) && self.front.is_empty() && { let r = frame(self.on); r.right - r.left >= (LONG * self.dot) as i32 };
        let Some(nap) = &mut self.nap else {
            // In between it's where it's quiet, or after a while anywhere.
            let just = !lies && self.glide && self.tucked.is_none() && self.held.is_none() && self.front.is_empty() && self.kneels.is_none() && self.look.legs != 7 && { let now = Instant::now(); now > self.due && (matches!(self.look.legs, 3 | 4 | 14) || (self.look.legs > 0 && now > self.due + Duration::from_secs(if cfg!(debug_assertions) { 0 } else { 120 }))) };
            let (true, Some(is)) = (lies || just, which(self.art_is.as_deref())) else { return false };
            let (legs, pj) = (feet(is), cozy(is));
            let Some(art) = Art::read(airing(pj, self.glide), true) else { return false };
            self.nap = Some(Nap { since: Instant::now(), woke: None, legs, pj, just, stays: false });
            if !self.put(art) { self.nap = None; return false }
            return true
        };
        let ms = |i: Instant| i.elapsed().as_millis() as u64;
        let (u, a) = (ms(nap.since), airs());
        let first = long(&a.stretch);
        // Whether she's up, and what of her it is.
        let (air, bed) = (|l: Option<(usize, usize, u64)>| l.map(|l| (true, l)), |l: Option<(usize, usize, u64)>| l.map(|l| (false, l)));
        let now = if nap.just { if self.glide { air(plays(u, &a.stretch)) } else { None } }
        else if lies {
            nap.woke = None;
            if !self.glide { bed(Some((1, 1, 0))) } else { air(plays(u, &a.stretch)).or_else(|| bed(yawn(u - first, YAWN).or_else(|| Some(dream((u - first - YAWN.iter().sum::<u64>()) as f64 / 1000.0))))) }
        } else if !self.glide { None } else if nap.stays || (nap.woke.is_none() && u < first) { nap.stays = true; air(plays(u, &a.stretch)) } else {
            let v = ms(*nap.woke.get_or_insert_with(Instant::now));
            bed(yawn(v, WAKES)).or_else(|| { let v = v - WAKES.iter().sum::<u64>(); air(plays(v, &a.rubs).or_else(|| plays(v - long(&a.rubs), &a.stretch))) })
        };
        let (legs, pj) = (nap.legs, nap.pj);
        let Some((up, (tail, top, next))) = now else {
            self.nap = None; self.due = later();
            let on = self.art_is.clone();
            return self.wear(on)
        };
        // Those are two pictures.
        if up == (self.art.w == LONG) {
            if Art::read(airing(pj, up), true).is_some_and(|art| self.put(art)) { return true }
            self.nap = None;
            return false
        }
        if next > 0 { unsafe { SetTimer(Some(self.me), MOVE, next as u32, None) }; }
        let (w, h) = (self.art.w * self.dot, self.art.h * self.dot);
        let bits = unsafe { std::slice::from_raw_parts_mut(self.bits, w * h * 4) };
        if up { self.art.stretch((tail, top), legs, self.dot, bits) } else { self.art.nap((tail, top), legs, !self.low && !self.dry, self.dot, bits) }
        self.flip();
        true
    }
    fn wear(&mut self, art_is: Option<Vec<u8>>) -> bool {
        let Some(art) = Art::new(art_is.as_deref().unwrap_or(ART)) else { return false };
        self.art_is = art_is;
        self.put(art)
    }
    fn put(&mut self, art: Art) -> bool {
        let Some(new) = sheet(art.w * self.dot, art.h * self.dot) else { return false };
        self.clear();
        ((self.dc, self.bmp, self.old, self.bits), self.art) = (new, art);
        self.paint();
        if self.hop.is_none() && self.held.is_none() { self.go(self.at) }
        true
    }
    /// Knees up if they're down, and down if they're up, which they are too while she's asleep.
    fn tuck(&mut self) {
        // Lying down that wakes her, and what she's doing is finished first.
        if let Some(n) = &self.nap { if !n.just && self.asleep() { self.roused = Some(Instant::now() + Duration::from_secs(60)); self.tucked = None } return }
        let nap = self.asleep(); let up = !self.tucked.unwrap_or(nap); self.tucked = (up != nap).then_some(up)
    }
    fn asleep(&self) -> bool { self.look.legs == 7 && self.roused.is_none_or(|r| Instant::now() >= r) }
    fn paint(&mut self) {
        if !self.shown || self.acts() || self.naps() { return }
        let mut l = self.look;
        // She's been woken, so she's up for a while, or until there's music again.
        if l.legs != 7 { self.roused = None }
        if l.legs == 7 && let Some(r) = self.roused && Instant::now() < r { (l.legs, l.head, l.down) = (0, AWAKE, false); unsafe { SetTimer(Some(self.me), DOZE, r.duration_since(Instant::now()).as_millis() as u32 + 20, None) }; }
        // She likes being clicked on.
        if let Some(p) = self.picked { l.head = match p.elapsed().as_millis() { 0..1200 => AMAZED, 1200..4500 => SURPRISED, _ => POUT } }
        else if let Some((face, until)) = self.feel && Instant::now() < until { l.head = face }
        if self.shy.is_some_and(|g| g.elapsed().as_secs_f32() < 1.4) { l.legs = 5 }
        // A nap in another pose lasts as long as the nap.
        if l.legs != 7 && self.tucked == Some(false) { self.tucked = None }
        if let Some(up) = self.tucked && self.art.rise.is_some() { l.legs = if up { 5 } else { 0 } }
        // The buttons are out, or the mouse needs what her feet are in front of, and she makes room for them.
        if (!self.front.is_empty() || self.kneels.is_some()) && self.art.rise.is_some() { l.legs = 6 }
        if self.art.moves { let ms = self.way.go(&mut l, self.since.elapsed().as_secs_f64() * 1000.0); if ms > 0.0 { unsafe { SetTimer(Some(self.me), MOVE, ms.ceil() as u32, None) }; } }
        l.down |= self.low || self.dry;
        let (w, h) = (self.art.w * self.dot, self.art.h * self.dot);
        let bits = unsafe { std::slice::from_raw_parts_mut(self.bits, w * h * 4) };
        self.art.draw(l, self.dot, bits);
        self.flip();
    }
    /// Shows what's been drawn.
    fn flip(&mut self) {
        let (w, h) = (self.art.w * self.dot, self.art.h * self.dot);
        let bits = unsafe { std::slice::from_raw_parts_mut(self.bits, w * h * 4) };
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
    /// She has a face for something that's happened.
    fn feels(&mut self, face: u8, ms: u64) { self.feel = Some((face, Instant::now() + Duration::from_millis(ms))); self.paint(); unsafe { SetTimer(Some(self.me), CALM, 250, None) }; }
    /// Until that's over.
    fn calms(&mut self) {
        let over = self.picked.is_none() && self.feel.is_none_or(|f| Instant::now() >= f.1) && self.shy.is_none_or(|g| g.elapsed().as_secs_f32() >= 1.4);
        if over { let _ = unsafe { KillTimer(Some(self.me), CALM) }; }
        self.paint();
    }
    /// The first click is nice, and if it goes on it gets to be a bit much.
    fn poked(&mut self) {
        let now = Instant::now();
        let n = if self.pokes.1.is_some_and(|p| p.elapsed().as_millis() < 2500) { self.pokes.0 + 1 } else { 0 };
        self.pokes = (n, Some(now));
        let any = (unsafe { GetLocalTime() }.wMilliseconds / 10 % 4) as usize;
        if n == 0 { self.feels([HAPPY, WINK, HAPPY, BLEP][any], 2000) } else { self.feels([SHY, FLUSTERED, EMBARRASSED, POUT][(n - 1).min(3)], if n > 3 { 4000 } else { 2200 }) }
    }
    /// The mouse is where her feet dangle, or close to it.
    fn close(&self) -> bool {
        let Some(p) = mouse() else { return false };
        let (dot, by) = (self.dot as i32, 16);
        (self.at.0 - by..self.at.0 + 100 * dot + by).contains(&p.x) && (self.at.1 + (SEAT + 2) * dot..self.at.1 + HIGH as i32 * dot + by).contains(&p.y)
    }
    /// She pulls her legs up when the mouse needs what's behind them, and lets them down a moment after it has gone. Nothing asks where it is until it
    /// touches them.
    fn hover(&mut self) {
        if self.place != Place::Free || self.held.is_some() || self.art.rise.is_none() || self.kneels.is_some() || !self.close() { return }
        match &self.nap { Some(n) if !n.just => return, Some(_) => { self.nap = None; self.due = later(); let on = self.art_is.clone(); self.wear(on); } None => {} }
        self.kneels = Some(Instant::now());
        self.paint();
        unsafe { SetTimer(Some(self.me), HOVER, 100, None) };
    }
    fn hovers(&mut self) {
        if self.close() { self.kneels = Some(Instant::now()) }
        else if self.kneels.is_none_or(|k| k.elapsed().as_millis() > 500) { self.kneels = None; let _ = unsafe { KillTimer(Some(self.me), HOVER) }; self.paint() }
    }
    fn grab(&mut self) { let mut p = POINT::default(); let _ = unsafe { GetCursorPos(&mut p) }; self.hop = None; let r = { let mut r = RECT::default(); let _ = unsafe { GetWindowRect(self.me, &mut r) }; r }; self.held = Some((p, (r.left + self.left(), r.top), false)); unsafe { SetCapture(self.me) }; }
    fn drag(&mut self) {
        let mut p = POINT::default();
        if unsafe { GetCursorPos(&mut p) }.is_err() { return }
        let Some((from, at, moved)) = &mut self.held else { return };
        let to = (at.0 + p.x - from.x, at.1 + p.y - from.y);
        if !*moved { if (p.x - from.x).abs().max((p.y - from.y).abs()) < 6 { return } *moved = true; let _ = unsafe { SetWindowPos(self.me, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) }; self.picked = Some(Instant::now()); self.paint(); unsafe { SetTimer(Some(self.me), CALM, 250, None) }; }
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
            self.poked();
            return
        }
        // Carried around for too long she's a bit cross.
        if let Some(p) = self.picked.take() { let ms = p.elapsed().as_millis(); self.feels(if ms > 4500 { POUT } else if ms % 2 == 0 { SMUG } else { BLEP }, 1800) }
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
        DROP => with(&|s| { s.at = (wp.0 as i32, lp.0 as i32); s.go(s.at); s.held = Some((POINT::default(), s.at, true)); s.picked = Some(Instant::now()); s.drop_at() }),
        #[cfg(debug_assertions)]
        PRETEND => HOUR.store(wp.0 as isize, Relaxed),
        #[cfg(debug_assertions)]
        MOUSE => { *AT.lock().unwrap() = Some((wp.0 as i32, lp.0 as i32)); with(&Sit::hover) }
        // She's been clicked on, and that's over: first her feet, and then her smile.
        WM_TIMER if wp.0 == CALM => with(&Sit::calms),
        WM_TIMER if wp.0 == HOVER => with(&Sit::hovers),
        WM_TIMER if wp.0 == DOZE => { let _ = unsafe { KillTimer(Some(me), DOZE) }; with(&Sit::paint) }
        WM_TIMER if wp.0 == MOVE => { let _ = unsafe { KillTimer(Some(me), MOVE) }; with(&Sit::paint) }
        WM_TIMER if wp.0 == ABOVE => { let _ = unsafe { KillTimer(Some(me), ABOVE) }; with(&|s| if s.held.is_none() && s.shown && real(s.on) { s.stack() }) }
        WM_TIMER if wp.0 == DRESS => with(&Sit::change),
        WM_TIMER => with(&Sit::step),
        WM_LBUTTONDOWN => with(&Sit::grab),
        WM_MOUSEMOVE => with(&|s| { s.drag(); s.hover() }),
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
    // Windows were raised or lowered, which may well come after the news of who's in front. Behind her window, she'd have no feet.
    if event == EVENT_OBJECT_REORDER { return with(|s| if s.held.is_none() && s.shown && real(s.on) { s.stack() }) }
    if object != OBJID_WINDOW.0 { return }
    with(|s| {
        // It's said a moment before the window's really gone.
        if event == EVENT_OBJECT_DESTROY { if h == s.home { s.home = HWND::default() } if h == s.seat { s.seat = s.home } }
        if event == EVENT_SYSTEM_FOREGROUND || h == s.on || h == s.seat { s.settle() }
        // And once more when that's settled down, in case nobody says so.
        if event == EVENT_SYSTEM_FOREGROUND { unsafe { SetTimer(Some(s.me), ABOVE, 250, None) }; }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn night_is_from_nine_to_seven() { assert_eq!([0, 6, 7, 12, 20, 21, 23].map(night), [true, true, false, false, false, true, true]) }
    #[test]
    fn she_changes_one_thing_after_the_other() {
        let a = Art::read(CHANGING, true).unwrap();
        assert!(Art::new(CHANGING).is_none() && which(None) == Some(0) && which(Some(&outfit("bare"))) == Some(2) && which(Some(b"no")).is_none());
        for from in 0..3 { for to in 0..3 {
            let l = steps(from, to);
            assert_eq!(l.is_empty(), from == to);
            for s in l { assert!((ACTS + s[0] as usize) * HIGH * a.w < a.px.len() && s[1] > 0 && s[2] < 4 && s[3] < 3, "{s:?}") }
        } }
        assert!(steps(0, 2).len() == steps(0, 1).len() + steps(1, 2).len() - 2);
    }
    /// Nothing's shown for this: windows have an order even when they can't be seen.
    #[test]
    fn her_feet_stay_in_front() {
        unsafe {
            let bar = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, w!("STATIC"), w!("bar"), WS_POPUP, 0, 0, 0, 0, None, None, None, None).unwrap();
            let mut s = Sit::new(0, bar, Place::Slim, 0, None, 255).unwrap();
            let me = s.me;
            (s.on, s.shown) = (bar, true);
            s.hook();
            s.stack();
            HER.with_borrow_mut(|h| h[0] = Some(s));
            let above = || { let mut h = bar; loop { h = GetWindow(h, GW_HWNDPREV).unwrap_or_default(); if h == me { return true } if h.is_invalid() { return false } } };
            assert!(above());
            let id = bar.0 as isize;
            let raise = move || { let _ = SetWindowPos(HWND(id as _), Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); };
            raise();
            assert!(!above());
            let mut m = MSG::default();
            for _ in 0..50 { while PeekMessageW(&mut m, None, 0, 0, PM_REMOVE).as_bool() { DispatchMessageW(&m); } if above() { break } std::thread::sleep(std::time::Duration::from_millis(5)); }
            let ok = above();
            drop(HER.with_borrow_mut(|h| h[0].take()));
            let _ = DestroyWindow(bar);
            assert!(ok, "she stayed behind it");
        }
    }
    #[test]
    fn she_dreams() {
        let a = Art::read(NAPPING, true).unwrap();
        assert!(a.px.len() == NAP_PARTS * HIGH * a.w && a.w == 190 && Art::new(NAPPING).is_none());
        // Her tail never jumps, and goes all the way over sometimes. Most of the time nothing moves.
        let (mut t, mut was, mut seen, mut busy) = (0.0, 1usize, [false; 9], 0);
        while t < 300.0 { let (tail, top, ms) = dream(t); assert!(tail.abs_diff(was) <= 2 && top < 3 && ms > 0 && ms < 9100, "{t}: {was} to {tail}, {top}, {ms}"); if ms < 180 { busy += ms } seen[tail] = true; was = tail; t += ms as f64 / 1000.0; }
        assert!(seen.iter().all(|s| *s) && busy < 60_000, "{seen:?} {busy}");
        assert_eq!((yawn(0, YAWN).unwrap().1, yawn(600, YAWN).unwrap().1, yawn(2100, YAWN)), (3, 4, None));
        let draw = |tail, legs, up| { let mut v = vec![0; a.w * a.h * 4]; a.nap((tail, 0), legs, up, 1, &mut v); v };
        assert!(draw(1, 0, true) != draw(1, 0, false) && draw(1, 0, true) != draw(1, 1, true) && draw(1, 0, true) != draw(2, 0, true));
    }
    #[test]
    fn her_pajamas_have_all_of_it() {
        assert_eq!(WEARS.map(|n| which(Some(&outfit(n)))), [Some(0), Some(1), Some(2), Some(3), Some(4)]);
        // No boots, and nothing in between to or from her other clothes.
        for a in 0..3 { for b in 3..5 { assert!(steps(a, b).is_empty() && steps(b, a).is_empty()) } }
        let (c, n, s) = (Art::read(PJ_CHANGING, true).unwrap(), Art::read(PJ_NAPPING, true).unwrap(), Art::read(PJ_STRETCHING, true).unwrap());
        let parts = |a: &Art| a.px.len() / (a.w * a.h);
        assert!(parts(&n) == 23 && n.w == LONG && parts(&s) == 24 && s.w != LONG && [&c, &n, &s].iter().all(|a| a.h == HIGH));
        for l in [steps(3, 4), steps(4, 3)] { assert!(l.len() > 8 && l.iter().all(|s| ACTS + (s[0] as usize) < parts(&c) && s[1] > 0 && s[2] < 4 && s[3] < 3)) }
        let same = |a: &Art, x: usize, y: usize| a.px[x * a.w * a.h..][..a.w * a.h] == a.px[y * a.w * a.h..][..a.w * a.h];
        assert!((13..18).all(|k| !same(&n, k, k + 5)) && (8..16).all(|k| !same(&s, k, k + 8)));
        let asleep = |legs| { let mut v = vec![0; n.w * n.h * 4]; n.nap((1, 0), legs, false, 1, &mut v); v };
        let up = |legs| { let mut v = vec![0; s.w * s.h * 4]; s.stretch((2, 2), legs, 1, &mut v); v };
        assert!(asleep(1) != asleep(2) && up(1) != up(2));
    }
    #[test]
    fn she_stretches() {
        let (a, l) = (Art::read(STRETCHING, true).unwrap(), airs());
        assert!(a.w != LONG && Art::new(STRETCHING).is_none() && !l.stretch.is_empty() && !l.rubs.is_empty());
        for s in l.stretch.iter().chain(&l.rubs) { assert!(s[1] > 0 && s[2] < 5 && (8 + s[0] as usize + 1) * HIGH * a.w <= a.px.len(), "{s:?}") }
        assert!(plays(0, &l.stretch).is_some() && plays(long(&l.stretch) - 1, &l.stretch).is_some() && plays(long(&l.stretch), &l.stretch).is_none());
        let draw = |top, legs| { let mut v = vec![0; a.w * a.h * 4]; a.stretch((2, top), legs, 1, &mut v); v };
        assert!(draw(0, 0) != draw(2, 0) && draw(2, 0) != draw(2, 1) && draw(2, 1) != draw(2, 2));
    }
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
        for name in ["socks", "bare", "pajamas", "pajamas-bare"] {
            let a = Art::new(&outfit(name)).unwrap();
            let draw = |legs: u8| { let mut v = vec![7; a.w * a.h * 4]; a.draw(Look { legs, down: true, ..calm }, 1, &mut v); v };
            assert!(a.toes && a.moves && !a.beside && (a.w > WIDE) == (name != "pajamas") && draw(3) == draw(4));
            for (i, j) in [(0, 1), (0, 2), (0, 3), (0, 5), (3, 5), (5, 6)] { assert!(draw(i) != draw(j), "{name} {i} {j}") }
            assert!(draw(14) == draw(0));
            // Nothing hangs over the edge while she kneels, and nothing's missing at the top. Hugging her knees only her feet do, a bit.
            let rows = |v: Vec<u8>| { let on = |y: &usize| v[y * a.w * 4..][..a.w * 4].chunks_exact(4).any(|p| p[3] > 0); ((0..a.h).find(on).unwrap(), (0..a.h).rev().find(on).unwrap()) };
            for legs in [6, 12, 13] { let (top, low) = rows(draw(legs)); assert!(top > 0 && low == SEAT as usize + 1, "{name} {legs}: {top} to {low}") }
            for legs in [5, 7, 10] { let (_, low) = rows(draw(legs)); assert!((1..=SEAT as usize + 12).contains(&low), "{name} {legs}: {low}") }
        }
    }
    #[test]
    fn she_has_a_face_for_everything() {
        assert_eq!(faces().len(), FACE.2 * FACE.3 * 16);
        for name in WEARS {
            let a = Art::new(&outfit(name)).unwrap();
            let draw = |head: u8, legs: u8| { let mut v = vec![7; a.w * a.h * 4]; a.draw(Look { sway: 2, legs, down: true, head, nod: 1 }, 1, &mut v); v };
            for legs in [0, 5, 6] {
                let all: Vec<_> = (0..=STARRY).map(|h| draw(h, legs)).collect();
                // Only her head's different, and none of it is missing.
                for (i, v) in all.iter().enumerate() { assert!(all[..i].iter().all(|o| o != v), "{name} {legs} {i}"); assert!(v[SEAT as usize * a.w * 4..] == all[0][SEAT as usize * a.w * 4..]) }
                let solid = |v: &[u8]| v.chunks_exact(4).filter(|p| p[3] > 0).count();
                for v in &all { assert!(solid(v).abs_diff(solid(&all[0])) < 160, "{name} {legs}: {} and {}", solid(v), solid(&all[0])) }
            }
        }
        let l = Look { sway: 4, legs: 14, down: true, head: STARRY, nod: 2 };
        assert_eq!(Look::unpack(l.pack()), l);
        // Whoever has skipped a few songs gets a look for it, a drop makes her eyes shine, and she sings along with a line but not after it.
        let mut m = Mind { lines: (0..40).map(|i| (i as f64 * 10.0, i as f64 * 10.0 + 4.0)).collect(), ..Mind::default() };
        let sings = |m: &Mind, by: f64| (0..40).filter(|i| matches!(m.feels(AWAKE, 1.0e6, *i as f64 * 10.0 + by, Some(Tick { k: *i, ago: 0.0, gap: 0.5, soft: false }), false), HUM | SING)).count();
        assert!((6..36).contains(&sings(&m, 1.0)) && sings(&m, 6.0) == 0, "{}", sings(&m, 1.0));
        assert_eq!(m.feels(HAPPY, 0.0, 0.0, None, false), STARRY);
        m.temper.until = Some(Instant::now() + Duration::from_secs(5));
        assert_eq!(m.feels(HAPPY, 0.0, 0.0, None, false), POUT);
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
