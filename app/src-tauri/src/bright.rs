//! How much brighter than white the screen can go. Windows shows everything ordinary at the brightness that's set for it, and an HDR screen
//! has some left above that.
use windows::Win32::{
    Devices::Display::*,
    Foundation::{ERROR_SUCCESS, HWND},
    Graphics::{Dxgi::{Common::DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020, CreateDXGIFactory1, IDXGIFactory1, IDXGIOutput6}, Gdi::{MONITOR_DEFAULTTONEAREST, MonitorFromWindow}},
};
use windows::core::Interface;

/// How many times as bright as white, for the screen that a window's on. That's 1 when HDR is off.
pub fn room(h: HWND) -> f32 { let r = peak(h).and_then(|(name, most)| Some(most / white(&name)?)).unwrap_or(1.0); if r.is_finite() { r.clamp(1.0, 12.0) } else { 1.0 } }

/// What Windows calls the screen, and the most it can do in nits, if HDR is on.
fn peak(h: HWND) -> Option<([u16; 32], f32)> {
    unsafe {
        let m = MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST);
        let f: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
        for a in (0..).map_while(|i| f.EnumAdapters1(i).ok()) { for o in (0..).map_while(|i| a.EnumOutputs(i).ok()) {
            let Some(d) = o.cast::<IDXGIOutput6>().ok().and_then(|o| o.GetDesc1().ok()) else { continue };
            if d.Monitor == m { return (d.ColorSpace == DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020).then_some((d.DeviceName, d.MaxLuminance)) }
        } }
        None
    }
}
/// How bright Windows shows white on it, in nits.
fn white(name: &[u16; 32]) -> Option<f32> {
    unsafe {
        let (mut np, mut nm) = (0, 0);
        if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut np, &mut nm) != ERROR_SUCCESS { return None }
        let (mut paths, mut modes) = (vec![DISPLAYCONFIG_PATH_INFO::default(); np as usize], vec![DISPLAYCONFIG_MODE_INFO::default(); nm as usize]);
        if QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &mut np, paths.as_mut_ptr(), &mut nm, modes.as_mut_ptr(), None) != ERROR_SUCCESS { return None }
        for p in &paths[..np as usize] {
            let mut s = DISPLAYCONFIG_SOURCE_DEVICE_NAME::default();
            s.header = DISPLAYCONFIG_DEVICE_INFO_HEADER { r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, size: size_of_val(&s) as u32, adapterId: p.sourceInfo.adapterId, id: p.sourceInfo.id };
            if DisplayConfigGetDeviceInfo(&mut s.header) != 0 || s.viewGdiDeviceName != *name { continue }
            let mut w = DISPLAYCONFIG_SDR_WHITE_LEVEL::default();
            w.header = DISPLAYCONFIG_DEVICE_INFO_HEADER { r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SDR_WHITE_LEVEL, size: size_of_val(&w) as u32, adapterId: p.targetInfo.adapterId, id: p.targetInfo.id };
            if DisplayConfigGetDeviceInfo(&mut w.header) == 0 && w.SDRWhiteLevel > 0 { return Some(w.SDRWhiteLevel as f32 * 80.0 / 1000.0) }
        }
        None
    }
}
