//! Cover art: shrunk copies on disk, the colors in them, and a drawn stand-in for albums that have none.
//! The colors in here belong to pictures. The app's own colors live in src/theme.
use image::{DynamicImage, Rgb, RgbImage, imageops::FilterType};
use std::{hash::{DefaultHasher, Hash, Hasher}, path::Path};

pub type Palette = [String; 3];
pub const SIZES: [u32; 2] = [128, 640];

pub fn name(data: &[u8]) -> String {
    let mut h = DefaultHasher::new();
    data.hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Saves a picture in the sizes the app shows, and hands back its colors.
pub fn keep(dir: &Path, name: &str, data: &[u8]) -> Result<Palette, String> {
    let img = image::load_from_memory(data).map_err(|e| e.to_string())?;
    save(dir, name, &img)
}

/// Keeps a picture of Lunaris: what's see-through stays so, and empty edges go. The name ends in x if nothing in it is see-through. A model of
/// her is kept as it is, and its name ends in m; the window makes the still picture that goes with it.
pub fn portrait(dir: &Path, data: &[u8]) -> Result<String, String> {
    const MOST: u32 = 1600;
    if data.starts_with(b"PK\x03\x04") {
        if data.len() > MODEL { return Err("that model is too big".into()) }
        let name = format!("{}m", name(data));
        std::fs::write(dir.join(format!("{name}.anima")), data).map_err(|e| e.to_string())?;
        return Ok(name)
    }
    let mut img = image::load_from_memory(data).map_err(|_| "that file isn’t a picture this can read")?.to_rgba8();
    let (mut l, mut t, mut r, mut b, mut clear) = (u32::MAX, u32::MAX, 0, 0, 0u64);
    for (x, y, p) in img.enumerate_pixels() {
        if p[3] < 250 { clear += 1 }
        if p[3] > 8 { (l, t, r, b) = (l.min(x), t.min(y), r.max(x + 1), b.max(y + 1)) }
    }
    if l >= r || t >= b { return Err("there’s nothing in that picture".into()) }
    let solid = clear * 100 < img.width() as u64 * img.height() as u64;
    if !solid { img = image::imageops::crop_imm(&img, l, t, r - l, b - t).to_image() }
    if img.width().max(img.height()) > MOST {
        // See-through pixels still have a color, which would bleed into the edges when it's made smaller.
        for p in img.pixels_mut() { for c in 0..3 { p[c] = (p[c] as u32 * p[3] as u32 / 255) as u8 } }
        img = DynamicImage::ImageRgba8(img).resize(MOST, MOST, FilterType::CatmullRom).to_rgba8();
        for p in img.pixels_mut() { let a = p[3].max(1) as u32; for c in 0..3 { p[c] = (p[c] as u32 * 255 / a).min(255) as u8 } }
    }
    let name = format!("{}{}", name(data), if solid { "x" } else { "" });
    let f = std::io::BufWriter::new(std::fs::File::create(dir.join(format!("{name}.webp"))).map_err(|e| e.to_string())?);
    img.write_with_encoder(image::codecs::webp::WebPEncoder::new_lossless(f)).map_err(|e| e.to_string())?;
    Ok(name)
}

/// The biggest model that's taken.
pub const MODEL: usize = 96 << 20;
/// The still picture of a model, as the window made it. The model has to be there already.
pub fn still(dir: &Path, name: &str, data: &[u8]) -> Result<(), String> {
    if !name.ends_with('m') || !dir.join(format!("{name}.anima")).is_file() { return Err("that isn’t one of the pictures".into()) }
    let f = std::io::BufWriter::new(std::fs::File::create(dir.join(format!("{name}.webp"))).map_err(|e| e.to_string())?);
    guarded(data)?.to_rgba8().write_with_encoder(image::codecs::webp::WebPEncoder::new_lossless(f)).map_err(|e| e.to_string())
}

/// Opens a picture from somewhere else, unless it's absurdly big.
fn guarded(data: &[u8]) -> Result<DynamicImage, String> {
    let mut r = image::ImageReader::new(std::io::Cursor::new(data)).with_guessed_format().map_err(|e| e.to_string())?;
    let mut most = image::Limits::default();
    (most.max_image_width, most.max_image_height, most.max_alloc) = (Some(5000), Some(5000), Some(128 << 20));
    r.limits(most);
    r.decode().map_err(|e| e.to_string())
}

/// A cover another program handed over. Spotify's comes in a frame with Spotify's name along the bottom, which is cut off again.
pub fn visitor(dir: &Path, name: &str, data: &[u8], framed: bool) -> Result<Palette, String> {
    let img = guarded(data)?;
    if img.width() < 16 || img.height() < 16 { return Err("too small to show".into()) }
    save(dir, name, &if framed { unframed(img) } else { img })
}
fn unframed(img: DynamicImage) -> DynamicImage {
    let p = img.to_rgba8();
    let (w, h) = p.dimensions();
    if w != h { return img }
    let back = *p.get_pixel(0, h - 1);
    let bare = |x: u32| (0..h).all(|y| { let q = p.get_pixel(x, y); q[3] < 10 || (back[3] >= 10 && (0..3).all(|c| q[c].abs_diff(back[c]) < 14)) });
    let (l, r) = ((0..w / 4).take_while(|&x| bare(x)).count() as u32, (0..w / 4).take_while(|&x| bare(w - 1 - x)).count() as u32);
    // It's 33 of 300 on both sides.
    if l.abs_diff(r) > w / 60 || l + r < w / 6 || l + r > w * 3 / 10 { return img }
    img.crop_imm(l, 0, w - l - r, w - l - r)
}

/// A station's logo, whole, on a square of a color that suits it. A cover can lose its edges, but a logo has its name there.
pub fn logo(dir: &Path, name: &str, data: &[u8]) -> Result<Palette, String> {
    let mut img = guarded(data)?;
    if img.width() < 16 || img.height() < 16 { return Err("too small to show".into()) }
    if img.width().max(img.height()) > SIZES[1] { img = img.resize(SIZES[1], SIZES[1], FilterType::CatmullRom) }
    let img = img.to_rgba8();
    let (w, h) = img.dimensions();
    let edge = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)].map(|(x, y)| *img.get_pixel(x, y));
    let clear = edge.iter().any(|p| p[3] < 128);
    // Behind a see-through one: light if it's mostly dark, and the other way round. Otherwise carry on from its corners.
    let back = if clear {
        let (sum, n) = img.pixels().filter(|p| p[3] > 128).fold((0u64, 1u64), |(s, n), p| (s + (p[0] as u64 * 3 + p[1] as u64 * 6 + p[2] as u64) / 10, n + 1));
        if sum / n < 100 { [238, 241, 248] } else { [20, 22, 34] }
    } else { [0, 1, 2].map(|c| (edge.iter().map(|p| p[c] as u32).sum::<u32>() / 4) as u8) };
    let s = if clear { w.max(h) * 7 / 6 } else { w.max(h) };
    let (left, top) = ((s - w) / 2, (s - h) / 2);
    let sq = RgbImage::from_fn(s, s, |x, y| {
        let Some(p) = x.checked_sub(left).zip(y.checked_sub(top)).filter(|(x, y)| *x < w && *y < h).map(|(x, y)| img.get_pixel(x, y)) else { return Rgb(back) };
        Rgb([0, 1, 2].map(|c| ((p[c] as u32 * p[3] as u32 + back[c] as u32 * (255 - p[3] as u32)) / 255) as u8))
    });
    save(dir, name, &DynamicImage::ImageRgb8(sq))
}

fn save(dir: &Path, name: &str, img: &DynamicImage) -> Result<Palette, String> {
    // Square, from the middle: that's how every pane shows it.
    let s = img.width().min(img.height());
    let sq = img.crop_imm((img.width() - s) / 2, (img.height() - s) / 2, s, s);
    for size in SIZES {
        let small = if s > size { sq.resize_exact(size, size, FilterType::CatmullRom) } else { sq.clone() }.to_rgb8();
        let mut out = std::io::BufWriter::new(std::fs::File::create(dir.join(format!("{name}-{size}.jpg"))).map_err(|e| e.to_string())?);
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 90).encode_image(&small).map_err(|e| e.to_string())?;
    }
    Ok(palette(&sq.resize_exact(48, 48, FilterType::Triangle).to_rgb8()))
}

fn hsl(p: &Rgb<u8>) -> (f32, f32, f32) {
    let [r, g, b] = p.0.map(|v| v as f32 / 255.0);
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let (l, d) = ((max + min) / 2.0, max - min);
    if d == 0.0 { return (0.0, 0.0, l) }
    let h = if max == r { ((g - b) / d + 6.0) % 6.0 } else if max == g { (b - r) / d + 2.0 } else { (r - g) / d + 4.0 };
    (h * 60.0, d / (1.0 - (2.0 * l - 1.0).abs()), l)
}
fn rgb(h: f32, s: f32, l: f32) -> Rgb<u8> {
    let a = s * l.min(1.0 - l);
    Rgb([0.0, 8.0, 4.0].map(|n| { let k = (n + h / 30.0) % 12.0; ((l - a * (k - 3.0).min(9.0 - k).min(1.0).max(-1.0)) * 255.0).round() as u8 }))
}
fn hex(p: Rgb<u8>) -> String { let [r, g, b] = p.0; format!("#{r:02x}{g:02x}{b:02x}") }

/// Three colors from a cover: the main one, and two that go with it.
pub fn palette(img: &RgbImage) -> Palette {
    let mut bins = [[0f32; 5]; 24];
    let mut color = 0.0;
    for p in img.pixels() {
        let (h, s, l) = hsl(p);
        // Vivid middle tones count most, near-black and near-white hardly at all.
        let w = s * (1.0 - (2.0 * l - 1.0).abs()).powf(0.7);
        color += w;
        let b = &mut bins[(h / 15.0) as usize % 24];
        for (at, v) in b.iter_mut().zip([w, h.to_radians().cos() * w, h.to_radians().sin() * w, s * w, l * w]) { *at += v }
    }
    if color / (img.width() * img.height()) as f32 <= 0.035 { return ["#c9d2e8", "#8f9bb8", "#5d6680"].map(String::from) }
    bins.sort_by(|a, b| b[0].total_cmp(&a[0]));
    let mut found: Vec<(f32, f32, f32)> = vec![];
    for b in bins.iter().filter(|b| b[0] > 0.0) {
        let h = (b[2].atan2(b[1]).to_degrees() + 360.0) % 360.0;
        if found.iter().any(|f| (((f.0 - h + 540.0) % 360.0) - 180.0).abs() < 26.0) { continue }
        found.push((h, b[3] / b[0], b[4] / b[0]));
        if found.len() == 3 { break }
    }
    while found.len() < 3 { let f = found[0]; found.push(((f.0 + found.len() as f32 * 24.0) % 360.0, f.1, f.2)) }
    let mut i = 0;
    [(); 3].map(|_| { let (h, s, l) = found[i]; i += 1; hex(rgb(h, s.clamp(0.5, 0.95), if i == 1 { l.clamp(0.62, 0.74) } else { l.clamp(0.5, 0.68) })) })
}

/// For albums with no art: overlapping rings in two colors, always the same for the same album.
pub fn stand_in(dir: &Path, of: &str) -> Result<(String, Palette), String> {
    let id = name(of.as_bytes());
    let mut n = u64::from_str_radix(&id, 16).unwrap_or(1);
    let mut next = |m: u64| { n = n.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (n >> 33) % m };
    let (h, rings) = (next(360) as f32, 3 + next(3));
    let (a, b, dark) = (rgb(h, 0.7, 0.62), rgb((h + 40.0 + next(120) as f32) % 360.0, 0.65, 0.5), rgb(h, 0.45, 0.13));
    let c: Vec<_> = (0..rings).map(|i| (next(640) as f32, next(640) as f32, 90.0 + next(210) as f32, if i % 2 == 0 { a } else { b })).collect();
    let img = RgbImage::from_fn(640, 640, |x, y| {
        let mut p = dark.0.map(|v| v as f32 * (0.7 + y as f32 / 900.0));
        for (cx, cy, r, col) in &c {
            let d = ((x as f32 - cx).powi(2) + (y as f32 - cy).powi(2)).sqrt();
            let k = ((r - d) / 1.5).clamp(0.0, 1.0) * if (d / 14.0) as u32 % 3 == 0 { 0.85 } else { 0.28 };
            for (v, q) in p.iter_mut().zip(col.0) { *v += (q as f32 - *v) * k }
        }
        Rgb(p.map(|v| v.min(255.0) as u8))
    });
    let pal = save(dir, &id, &DynamicImage::ImageRgb8(img))?;
    Ok((id, pal))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portraits_keep_what_is_see_through() {
        let dir = crate::tests_dir().join(format!("nocturne-art-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let png = |i: &image::RgbaImage| { let mut b = std::io::Cursor::new(vec![]); i.write_to(&mut b, image::ImageFormat::Png).unwrap(); b.into_inner() };
        let back = |n: &str| image::open(dir.join(format!("{n}.webp"))).unwrap().to_rgba8();
        // White behind what's see-through, as painting programs leave it, and more of it than there's room for.
        let see = image::RgbaImage::from_fn(1000, 4000, |x, y| if (300..700).contains(&x) && y >= 800 { image::Rgba([200, 20, 20, 255]) } else { image::Rgba([255, 255, 255, 0]) });
        let n = portrait(&dir, &png(&see)).unwrap();
        let i = back(&n);
        assert!(!n.ends_with('x'));
        assert_eq!(i.dimensions(), (200, 1600));
        assert!(i.pixels().all(|p| p[3] < 9 || (p[1] < 26 && p[2] < 26)), "white bled into the edge");
        let n = portrait(&dir, &png(&image::RgbaImage::from_pixel(60, 40, image::Rgba([9, 8, 7, 255])))).unwrap();
        assert!(n.ends_with('x') && back(&n).dimensions() == (60, 40));
        assert!(portrait(&dir, &png(&image::RgbaImage::new(20, 20))).is_err());
        assert!(portrait(&dir, b"not a picture").is_err());
        // A model's kept as it is, and only a model gets a still picture.
        let m = portrait(&dir, b"PK\x03\x04 and the rest").unwrap();
        assert!(m.ends_with('m') && std::fs::read(dir.join(format!("{m}.anima"))).unwrap() == b"PK\x03\x04 and the rest");
        still(&dir, &m, &png(&see)).unwrap();
        assert_eq!(back(&m).dimensions(), see.dimensions());
        assert!(still(&dir, &n, &png(&see)).is_err() && still(&dir, "feedm", &png(&see)).is_err() && still(&dir, &m, b"no").is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn frames_come_off_covers() {
        // Spotify's: 234 of 300, at the top, see-through or black around it, with a name underneath.
        let framed = |around: [u8; 4]| DynamicImage::ImageRgba8(image::RgbaImage::from_fn(300, 300, |x, y| if (33..267).contains(&x) && y < 234 { image::Rgba([x as u8, y as u8, 90, 255]) } else if (120..180).contains(&x) && (250..280).contains(&y) { image::Rgba([30, 215, 96, 255]) } else { image::Rgba(around) }));
        for around in [[0, 0, 0, 0], [0, 0, 0, 255]] { let i = unframed(framed(around)); assert_eq!((i.width(), i.height(), i.to_rgba8().get_pixel(0, 0).0), (234, 234, [33, 0, 90, 255])); }
        // Pictures with nothing around them stay as they are, and so do ones that are only plain.
        let whole = DynamicImage::ImageRgb8(RgbImage::from_fn(300, 300, |x, y| Rgb([x as u8, y as u8, 90])));
        assert_eq!(unframed(whole).width(), 300);
        assert_eq!((unframed(DynamicImage::new_rgb8(300, 300)).width(), unframed(DynamicImage::new_rgb8(320, 180)).width()), (300, 320));
    }
}
