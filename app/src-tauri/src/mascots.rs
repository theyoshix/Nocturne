//! Mascots that take Lunaris's place. Each comes as one `.mascot` file: words and colors, with the pictures packed inside. Adding one unpacks
//! it into a folder of its own, where the window finds it. Nothing in it can run, and only pictures are ever unpacked.
use serde_json::Value;
use std::path::{Path, PathBuf};

type Res<T> = Result<T, String>;
/// More than enough for a few dozen pictures.
const MOST: u64 = 60 << 20;
const BROKEN: &str = "that mascot file is damaged";

fn word(s: &str) -> bool { (1..=40).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') }
/// A mascot's folder. The names are checked, so nothing outside `mascots` can be asked for.
fn home(dir: &Path, id: &str) -> Res<PathBuf> { if word(id) { Ok(dir.join("mascots").join(id)) } else { Err("that isn’t one of the mascots".into()) } }

fn base64(s: &str) -> Option<Vec<u8>> {
    let (mut out, mut held, mut bits) = (Vec::with_capacity(s.len() / 4 * 3), 0u32, 0);
    for b in s.trim_end_matches('=').bytes() {
        let v = match b { b'A'..=b'Z' => b - b'A', b'a'..=b'z' => b - b'a' + 26, b'0'..=b'9' => b - b'0' + 52, b'+' => 62, b'/' => 63, _ => return None };
        held = held << 6 | v as u32; bits += 6;
        if bits >= 8 { bits -= 8; out.push((held >> bits) as u8); held &= (1 << bits) - 1 }
    }
    Some(out)
}

/// Unpacks a mascot, and says what it's called here. One that's already there is replaced, so a newer file can simply be added again.
pub fn add(dir: &Path, file: &Path) -> Res<String> {
    if std::fs::metadata(file).map_err(|e| e.to_string())?.len() > MOST { return Err("that file is too big".into()) }
    let mut v: Value = serde_json::from_slice(&std::fs::read(file).map_err(|e| e.to_string())?).map_err(|_| "that isn’t a mascot file")?;
    let m = v.as_object_mut().filter(|m| m.get("mascot").and_then(Value::as_u64).is_some()).ok_or("that isn’t a mascot file")?;
    if m["mascot"] != 1 { return Err("that mascot needs a newer Nocturne".into()) }
    let files = match m.remove("files") { Some(Value::Object(f)) if !f.is_empty() => f, _ => return Err(BROKEN.into()) };
    let id = m.get("id").and_then(Value::as_str).unwrap_or("").to_string();
    let (to, new) = (home(dir, &id).map_err(|_| BROKEN)?, home(dir, &format!("{}-new", &id)).map_err(|_| BROKEN)?);
    // It's put together beside the old one, which only goes once this one is whole.
    let _ = std::fs::remove_dir_all(&new);
    std::fs::create_dir_all(&new).map_err(|e| e.to_string())?;
    let unpack = || -> Res<()> {
        for (name, data) in &files {
            let b = data.as_str().and_then(base64).filter(|_| word(name)).ok_or(BROKEN)?;
            if image::guess_format(&b).ok() != Some(image::ImageFormat::WebP) || image::load_from_memory(&b).is_err() { return Err(BROKEN.into()) }
            std::fs::write(new.join(format!("{name}.webp")), b).map_err(|e| e.to_string())?;
        }
        std::fs::write(new.join("mascot.json"), v.to_string()).map_err(|e| e.to_string())
    };
    if let Err(e) = unpack() { let _ = std::fs::remove_dir_all(&new); return Err(e) }
    let _ = std::fs::remove_dir_all(&to);
    std::fs::rename(&new, &to).map_err(|e| e.to_string())?;
    Ok(id)
}
/// The ones that have been added.
pub fn all(dir: &Path) -> Vec<Value> {
    let Ok(l) = std::fs::read_dir(dir.join("mascots")) else { return vec![] };
    let mut l: Vec<Value> = l.flatten().filter_map(|d| {
        let v: Value = serde_json::from_slice(&std::fs::read(d.path().join("mascot.json")).ok()?).ok()?;
        (v["id"].as_str() == d.file_name().to_str()).then_some(v)
    }).collect();
    l.sort_by_key(|v| v["id"].as_str().unwrap_or("").to_string());
    l
}
/// Lets go of our copy. The file it came from stays where it is.
pub fn drop(dir: &Path, id: &str) -> Res<()> { std::fs::remove_dir_all(home(dir, id)?).map_err(|e| e.to_string()) }
/// One of a mascot's pictures.
pub fn picture(dir: &Path, id: &str, name: &str) -> Res<Vec<u8>> {
    if !word(name) { return Err("that isn’t one of the pictures".into()) }
    std::fs::read(home(dir, id)?.join(format!("{name}.webp"))).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_mascot_moves_in_and_out() {
        let dir = crate::tests_dir().join(format!("nocturne-mascot-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut b = std::io::Cursor::new(vec![]);
        image::RgbaImage::from_pixel(8, 8, image::Rgba([1, 2, 3, 255])).write_to(&mut b, image::ImageFormat::WebP).unwrap();
        let abc = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let pack = |b: &[u8]| b.chunks(3).map(|c| { let n = c.iter().chain([&0, &0]).take(3).fold(0u32, |v, &x| v << 8 | x as u32); (0..4).map(|i| if i <= c.len() { abc[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' }).collect::<String>() }).collect::<String>();
        let f = dir.join("x.mascot");
        let put = |id: &str, name: &str, data: String, n: u32| { std::fs::write(&f, serde_json::json!({ "mascot": n, "id": id, "name": "Pip", "files": { name: data } }).to_string()).unwrap(); add(&dir, &f) };
        let good = pack(b.get_ref());
        assert_eq!(put("pip", "main", good.clone(), 1).unwrap(), "pip");
        assert_eq!(put("pip", "main", good.clone(), 1).unwrap(), "pip");
        let l = all(&dir);
        assert!(l.len() == 1 && l[0]["name"] == "Pip" && l[0].get("files").is_none());
        assert_eq!(&picture(&dir, "pip", "main").unwrap(), b.get_ref());
        // Nothing gets out of its folder, and nothing but pictures gets in. What was there stays.
        for (id, name, data, n) in [("../pip", "main", good.clone(), 1), ("pip", "../main", good.clone(), 1), ("pip", "main", pack(b"MZ not a picture"), 1), ("pip", "main", "?".into(), 1), ("pip", "main", good, 2)] { assert!(put(id, name, data, n).is_err()) }
        std::fs::write(&f, "{}").unwrap();
        assert!(add(&dir, &f).is_err() && picture(&dir, "..", "main").is_err() && picture(&dir, "pip", "../pip/main").is_err() && drop(&dir, "").is_err());
        assert_eq!(all(&dir).len(), 1);
        drop(&dir, "pip").unwrap();
        assert!(all(&dir).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
