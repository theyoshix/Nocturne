//! Lunaris peeking over the top of the slim window, holding on to its edge. The slim window can't draw outside itself, so she's a window of
//! her own: a plain one that holds a picture, as another browser would take far more memory. It belongs to the slim window and is moved
//! along in the same breath, by listening in on what Windows tells that one. Clicks go through her. Once she's up, nothing here runs.
//! Everything happens on the main thread, which both windows belong to.
use std::{cell::RefCell, time::Instant};
use windows::{Win32::{Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, SIZE, WPARAM},
    Graphics::Gdi::{AC_SRC_ALPHA, AC_SRC_OVER, BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BLENDFUNCTION, ClientToScreen, CreateCompatibleDC, CreateDIBSection, DIB_RGB_COLORS, DeleteDC, DeleteObject, HBITMAP, HDC, HGDIOBJ, MONITOR_DEFAULTTONULL, MonitorFromPoint, SelectObject},
    UI::{HiDpi::GetDpiForWindow, Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{CreateWindowExW, DestroyWindow, GetClientRect, IsIconic, IsWindowVisible, KillTimer, PostMessageW, SW_HIDE, SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER, SetTimer, SetWindowPos, ShowWindow, ULW_ALPHA, UpdateLayeredWindow, WM_APP, WM_NCDESTROY, WM_TIMER, WM_WINDOWPOSCHANGED, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP}}}, core::w};

/// Made by scripts/lunaris/peek.py.
const ART: &[u8] = include_bytes!("../../src/luna/lunaris-peek.webp");
/// How wide she is at most, and how tall above the edge, and how far from the right end of the slim window, at 100%.
const WIDE: f64 = 150.0;
const TALL: f64 = 125.0;
const IN: f64 = 12.0;
/// How long coming up takes, and ducking down.
const UP: f32 = 0.38;
const DOWN: f32 = 0.2;
const ID: usize = 0x4C56; // our mark on the slim window, and on its timer
const FADE: u32 = WM_APP + 0x4C5;

/// Her picture at the size it's shown: blue, green, red and how solid, already multiplied. `edge` is the row she's holding on to.
struct Art { px: Vec<u8>, w: usize, h: usize, edge: usize }
impl Art {
    fn new(art: &[u8], k: f64) -> Option<Art> {
        let mut i = image::load_from_memory(art).ok()?.into_rgba8();
        // Her fingers go on below the edge, but the middle of her stops at it.
        let over = (0..i.height()).rev().find(|y| i.get_pixel(i.width() / 2, *y)[3] > 127)? + 1;
        let k = k * (WIDE / i.width() as f64).min(TALL / over as f64);
        for p in i.pixels_mut() { let a = p[3] as u32; for c in 0..3 { p[c] = (p[c] as u32 * a / 255) as u8 } p.0.swap(0, 2); }
        let (w, h) = ((k * i.width() as f64).round().max(1.0) as u32, (k * i.height() as f64).round().max(1.0) as u32);
        let i = image::imageops::resize(&i, w, h, image::imageops::FilterType::CatmullRom);
        let edge = (0..h).rev().find(|y| i.get_pixel(w / 2, *y)[3] > 127)? as usize + 1;
        let mut px = i.into_raw();
        // Making it smaller can leave a color brighter than it's solid, which would glow.
        for p in px.chunks_exact_mut(4) { let a = p[3]; for c in &mut p[..3] { *c = (*c).min(a) } }
        Some(Art { px, w: w as usize, h: h as usize, edge })
    }
    /// Her at some point on the way up, from nought to one. She comes from behind the edge, and only then are her fingers over it.
    fn draw(&self, up: f32, to: &mut [u8]) {
        let row = self.w * 4;
        let (low, fingers) = (((1.0 - up) * self.edge as f32).round() as usize, (((up - 0.7) / 0.3).clamp(0.0, 1.0) * (self.h - self.edge) as f32).round() as usize);
        for (y, line) in to.chunks_exact_mut(row).take(self.h).enumerate() {
            let from = if y < self.edge { y.checked_sub(low) } else { (y - self.edge < fingers).then_some(y) };
            match from { Some(f) => line.copy_from_slice(&self.px[f * row..(f + 1) * row]), None => line.fill(0) }
        }
    }
}

struct Peek { art_is: Option<Vec<u8>>, bar: HWND, me: HWND, dc: HDC, bmp: HBITMAP, old: HGDIOBJ, bits: *mut u8, art: Art, dpi: u32, solid: u8, want: bool, glide: bool, up: f32, from: f32, to: f32, since: Instant, shown: bool }
thread_local! { static HER: RefCell<Option<Peek>> = const { RefCell::new(None) }; }

/// Has her come up or duck down, or somebody else if there's a picture of them. `solid` is how see-through the slim window is by now.
pub fn set(bar: HWND, on: bool, glide: bool, art: Option<Vec<u8>>, solid: u8) {
    // A new pose takes the place of the old one.
    if on && HER.with_borrow(|p| p.as_ref().is_some_and(|p| p.art_is != art)) { let old = HER.with_borrow_mut(|p| p.take()); drop(old); let _ = unsafe { RemoveWindowSubclass(bar, Some(hears), ID) }; }
    if on && HER.with_borrow(|p| p.is_none()) {
        let Some(p) = Peek::new(bar, art, solid) else { eprintln!("Lunaris couldn't come to the window"); return };
        HER.with_borrow_mut(|h| *h = Some(p));
        let _ = unsafe { SetWindowSubclass(bar, Some(hears), ID, 0) };
    }
    with(|p| { p.want = on; p.glide = glide; p.follow() });
}
/// The slim window fades: so does she. This one may come from any thread.
pub fn fade(bar: HWND, solid: u8) { let _ = unsafe { PostMessageW(Some(bar), FADE, WPARAM(solid as usize), LPARAM(0)) }; }

/// Moving her can have Windows call back in here, which can wait. Once she's down for good, she's gone.
fn with(f: impl FnOnce(&mut Peek)) {
    let gone = HER.with(|h| {
        let Ok(mut h) = h.try_borrow_mut() else { return None };
        if let Some(p) = h.as_mut() { f(p) }
        h.take_if(|p| !p.want && p.up == 0.0)
    });
    if let Some(p) = gone { unsafe { let _ = RemoveWindowSubclass(p.bar, Some(hears), ID); } }
}

/// What Windows tells the slim window, once it has dealt with it itself.
unsafe extern "system" fn hears(bar: HWND, m: u32, wp: WPARAM, lp: LPARAM, _: usize, _: usize) -> LRESULT {
    match m {
        FADE => { with(|p| if p.solid != wp.0 as u8 { p.solid = wp.0 as u8; p.paint() }); return LRESULT(0) }
        WM_TIMER if wp.0 == ID => { with(Peek::step); return LRESULT(0) }
        WM_NCDESTROY => { drop(HER.with(|h| h.try_borrow_mut().ok().and_then(|mut h| h.take()))); unsafe { let _ = RemoveWindowSubclass(bar, Some(hears), ID); } }
        _ => {}
    }
    let r = unsafe { DefSubclassProc(bar, m, wp, lp) };
    if m == WM_WINDOWPOSCHANGED { with(Peek::follow) }
    r
}

/// Something to draw on that Windows can put on the screen.
pub(crate) fn sheet(w: usize, h: usize) -> Option<(HDC, HBITMAP, HGDIOBJ, *mut u8)> {
    unsafe {
        let dc = CreateCompatibleDC(None);
        let head = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: w as i32, biHeight: -(h as i32), biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() };
        let mut bits = std::ptr::null_mut();
        match CreateDIBSection(Some(dc), &BITMAPINFO { bmiHeader: head, ..Default::default() }, DIB_RGB_COLORS, &mut bits, None, 0) {
            Ok(b) if !bits.is_null() => { let old = SelectObject(dc, b.into()); Some((dc, b, old, bits as *mut u8)) }
            _ => { let _ = DeleteDC(dc); None }
        }
    }
}

impl Peek {
    fn new(bar: HWND, art_is: Option<Vec<u8>>, solid: u8) -> Option<Peek> {
        let dpi = unsafe { GetDpiForWindow(bar) }.max(96);
        let art = Art::new(art_is.as_deref().unwrap_or(ART), dpi as f64 / 96.0)?;
        let (dc, bmp, old, bits) = sheet(art.w, art.h)?;
        // No button in the taskbar, never in front, and the mouse doesn't notice it.
        let me = unsafe { CreateWindowExW(WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST, w!("STATIC"), w!("Lunaris"), WS_POPUP, 0, 0, art.w as i32, art.h as i32, Some(bar), None, None, None) }.unwrap_or_default();
        let p = Peek { art_is, bar, me, dc, bmp, old, bits, art, dpi, solid, want: false, glide: false, up: 0.0, from: 0.0, to: 0.0, since: Instant::now(), shown: false };
        (!me.is_invalid()).then_some(p)
    }
    /// Another screen can be sharper, and she's to be drawn at its size.
    fn resize(&mut self, dpi: u32) {
        let Some(art) = Art::new(self.art_is.as_deref().unwrap_or(ART), dpi as f64 / 96.0) else { return };
        let Some((dc, bmp, old, bits)) = sheet(art.w, art.h) else { return };
        self.clear();
        (self.dc, self.bmp, self.old, self.bits, self.art, self.dpi) = (dc, bmp, old, bits, art, dpi);
        self.paint();
    }
    fn clear(&mut self) { unsafe { SelectObject(self.dc, self.old); let _ = DeleteObject(self.bmp.into()); let _ = DeleteDC(self.dc); } }
    /// Puts her where the slim window is now, and has her duck where there's no screen above it.
    fn follow(&mut self) {
        let seen = unsafe { IsWindowVisible(self.bar).as_bool() && !IsIconic(self.bar).as_bool() };
        if !seen { self.stop(0.0); return }
        let dpi = unsafe { GetDpiForWindow(self.bar) }.max(96);
        if dpi != self.dpi { self.resize(dpi) }
        let (mut r, mut at) = (Default::default(), POINT::default());
        if unsafe { GetClientRect(self.bar, &mut r) }.is_err() || !unsafe { ClientToScreen(self.bar, &mut at) }.as_bool() { return }
        let (x, y) = (at.x + r.right - self.art.w as i32 - (IN * dpi as f64 / 96.0).round() as i32, at.y - self.art.edge as i32);
        let _ = unsafe { SetWindowPos(self.me, None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE) };
        let room = !unsafe { MonitorFromPoint(POINT { x: x + self.art.w as i32 / 2, y }, MONITOR_DEFAULTTONULL) }.is_invalid();
        let to = if self.want && room { 1.0 } else { 0.0 };
        if to == self.to { return }
        if !self.glide { return self.stop(to) }
        (self.from, self.to, self.since) = (self.up, to, Instant::now());
        unsafe { SetTimer(Some(self.bar), ID, 10, None) };
    }
    fn step(&mut self) {
        let k = (self.since.elapsed().as_secs_f32() / if self.to > 0.0 { UP } else { DOWN }).min(1.0);
        if k >= 1.0 { return self.stop(self.to) }
        self.up = self.from + (self.to - self.from) * (1.0 - (1.0 - k).powi(3));
        self.paint();
    }
    /// All the way there, and still from now on.
    fn stop(&mut self, at: f32) {
        let _ = unsafe { KillTimer(Some(self.bar), ID) };
        let was = std::mem::replace(&mut self.up, at);
        self.to = at;
        if was != at || at > 0.0 { self.paint() }
    }
    fn paint(&mut self) {
        let show = self.up > 0.0;
        if show {
            self.art.draw(self.up, unsafe { std::slice::from_raw_parts_mut(self.bits, self.art.w * self.art.h * 4) });
            let blend = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, BlendFlags: 0, SourceConstantAlpha: self.solid, AlphaFormat: AC_SRC_ALPHA as u8 };
            let size = SIZE { cx: self.art.w as i32, cy: self.art.h as i32 };
            let _ = unsafe { UpdateLayeredWindow(self.me, None, None, Some(&size), Some(self.dc), Some(&POINT::default()), COLORREF(0), Some(&blend), ULW_ALPHA) };
        }
        if show != self.shown { self.shown = show; let _ = unsafe { ShowWindow(self.me, if show { SW_SHOWNOACTIVATE } else { SW_HIDE }) }; }
    }
}
impl Drop for Peek { fn drop(&mut self) { self.clear(); unsafe { let _ = KillTimer(Some(self.bar), ID); let _ = DestroyWindow(self.me); } } }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn she_comes_up_from_behind_the_edge() {
        for k in [1.0, 1.5, 2.0] {
            let a = Art::new(ART, k).unwrap();
            assert_eq!(a.w, (150.0 * k) as usize);
            // Mostly above it, with her fingertips over it.
            assert!((0.88..0.95).contains(&(a.edge as f64 / a.h as f64)), "the edge is at {} of {}", a.edge, a.h);
            let solid = |up: f32| { let mut to = vec![9; a.px.len()]; a.draw(up, &mut to); let n = |l: &[u8]| l.chunks_exact(4).filter(|p| p[3] > 0).count(); let (over, under) = to.split_at(a.edge * a.w * 4); (n(over), n(under), to) };
            assert_eq!((solid(0.0).0, solid(0.0).1), (0, 0));
            let half = solid(0.5);
            assert!(half.0 > 0 && half.0 < solid(1.0).0 && half.1 == 0);
            assert!(solid(1.0).2 == a.px && solid(1.0).1 > 0);
            assert!(a.px.chunks_exact(4).all(|p| p[..3].iter().all(|c| *c <= p[3])));
        }
    }
}
