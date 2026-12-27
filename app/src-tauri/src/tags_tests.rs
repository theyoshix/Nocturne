// Every test works on copies of the small songs in tests-data.
use super::*;

fn words(l: &[(&str, &str)]) -> Words { l.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect() }
fn data(n: &str) -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data").join(n) }
fn all(p: &Path) -> Vec<f32> { let mut s = Source::open(p).unwrap(); let mut o = vec![]; while let Some(b) = s.next().unwrap() { o.extend(b) } o }
fn place(name: &str) -> PathBuf { let d = crate::tests_dir().join(format!("nocturne-{name}-{}", std::process::id())); let _ = fs::remove_dir_all(&d); fs::create_dir_all(d.join("m")).unwrap(); d }
fn library(d: &Path) -> Library { let lib = Library::open(&d.join("data")).unwrap(); lib.add_folder(d.join("m").to_str().unwrap()).unwrap(); lib.scan(|_, _| {}).unwrap(); lib }
fn art() -> Vec<u8> { let mut o = vec![]; image::DynamicImage::ImageRgb8(image::RgbImage::from_fn(300, 300, |x, y| image::Rgb([x as u8, y as u8, (x * y) as u8]))).write_to(&mut Cursor::new(&mut o), image::ImageFormat::Png).unwrap(); assert!(o.len() > 65536); o }

#[test]
fn every_kind_of_file() {
    let d = place("edit");
    let mut names = vec![];
    for e in fs::read_dir(data("")).unwrap().flatten() { let n = e.file_name().into_string().unwrap(); if !n.ends_with(".s32") { fs::copy(e.path(), d.join("m").join(&n)).unwrap(); if !n.ends_with(".wvc") { names.push(n) } } }
    let lib = library(&d);
    let set = words(&[("title", "Новая 雨 & Co"), ("artist", "Someone Else"), ("album", "Other Album"), ("albumArtist", "Various"), ("genre", "Drum & Bass"), ("year", "1998"), ("no", "7"), ("of", "11"), ("disc", "2"), ("discs", "3"), ("bpm", "174"), ("composer", "J. S. Bach"), ("comment", "Two\nlines")]);
    let pic = d.join("new.png");
    fs::write(&pic, art()).unwrap();
    let mut bad = vec![];
    for n in &names {
        let p = d.join("m").join(n);
        let id = lib.find(&p).unwrap();
        let (before, sound) = (fs::read(&p).unwrap(), all(&p));
        let edit = |set: &Words, art: Option<&str>| lib.write_tags(&[Edit { id, set: set.clone(), cover: art.map(String::from) }], |_| {}).unwrap();
        let go = || -> Res<()> {
            for (set, art) in [(&set, None), (&words(&[("title", "Only this")]), pic.to_str()), (&words(&[("composer", ""), ("bpm", ""), ("comment", ""), ("discs", "")]), Some("")), (&words(&[("no", "9")]), None)] {
                let r = edit(set, art);
                if !r.lost.is_empty() { return Err(format!("{:?}", r.lost)) }
                if all(&p) != sound { return Err("it sounds different".into()) }
            }
            let s = &lib.read_tags(&[id])[0];
            let want = words(&[("title", "Only this"), ("artist", "Someone Else"), ("album", "Other Album"), ("albumArtist", "Various"), ("genre", "Drum & Bass"), ("year", "1998"), ("no", "9"), ("of", "11"), ("disc", "2")]);
            if s.words != want || s.pic.is_some() { return Err(format!("{:?}", s.words)) }
            for left in (0..4).rev() { let r = lib.undo_tags(|_| {})?; if r.saved != 1 { return Err(format!("undo {left}: {:?}", r.lost)) } }
            if fs::read(&p).unwrap() != before { return Err("undoing didn't bring it back".into()) }
            Ok(())
        };
        if let Err(e) = go() { bad.push(format!("{n}: {e}")); fs::write(&p, &before).unwrap(); lib.db().execute("DELETE FROM edits", []).unwrap(); }
    }
    assert!(lib.last_edit().unwrap().is_none());
    assert_eq!(fs::read_dir(d.join("m")).unwrap().flatten().filter(|e| e.file_name().to_str().unwrap().starts_with(PART)).count(), 0);
    drop(lib);
    let _ = fs::remove_dir_all(&d);
    assert!(bad.is_empty(), "{}\nof {}", bad.join("\n"), names.len());
}

#[test]
fn what_it_doesnt_know_is_kept() {
    use lofty::{id3::v2::{BinaryFrame, ExtendedTextFrame, Frame, FrameId, Id3v2Tag}, TextEncoding, ogg::tag::VorbisComments};
    let d = place("keep");
    for n in ["tagged.mp3", "tagged.flac", "whole.opus", "whole.m4a", "whole.wv", "std.wma"] { fs::copy(data(n), d.join("m").join(n)).unwrap(); }
    let f = |n: &str| d.join("m").join(n);
    // Something of each kind that no field here stands for.
    let mut t = Id3v2Tag::new();
    t.insert(Frame::UserText(ExtendedTextFrame::new(TextEncoding::UTF16, "MY_FIELD", "kept")));
    t.insert(Frame::Binary(BinaryFrame::new(FrameId::Valid("PRIV".into()), b"owner\0secret".to_vec())));
    t.save_to_path(f("tagged.mp3"), WriteOptions::new().use_id3v23(true)).unwrap();
    for n in ["tagged.flac", "whole.opus"] {
        let mut file = fs::File::open(f(n)).unwrap();
        let mut v: VorbisComments = if n.ends_with("flac") { lofty::flac::FlacFile::read_from(&mut file, ParseOptions::new()).unwrap().vorbis_comments().unwrap().clone() } else { lofty::ogg::OpusFile::read_from(&mut file, ParseOptions::new()).unwrap().vorbis_comments().clone() };
        drop(file);
        v.push("MY_FIELD".into(), "kept".into());
        v.push("ARTIST".into(), "Second Artist".into());
        v.save_to_path(f(n), WriteOptions::new()).unwrap();
    }
    let lib = library(&d);
    let extras = |n: &str| { let id = lib.find(&f(n)).unwrap(); (lib.items(&[id]).unwrap()[0].gain, lib.read_tags(&[id])[0].pic.as_ref().map(|p| p.name.clone()), lib.lyrics(id).unwrap().lines.len()) };
    let had: Vec<_> = ["whole.m4a", "whole.wv", "std.wma"].iter().map(|n| extras(n)).collect();
    assert!(had[1].0.is_some() && had[1].1.is_some() && had[1].2 == 2 && had[2].2 == 2);
    for n in ["tagged.mp3", "tagged.flac", "whole.opus", "whole.m4a", "whole.wv", "std.wma"] {
        let r = lib.write_tags(&[Edit { id: lib.find(&f(n)).unwrap(), set: words(&[("title", "New"), ("no", "4")]), cover: None }], |_| {}).unwrap();
        assert!(r.lost.is_empty(), "{n}: {:?}", r.lost);
    }
    let b = fs::read(f("tagged.mp3")).unwrap();
    assert!(b.starts_with(b"ID3\x03") && find(&b, b"owner\0secret").is_some());
    for n in ["tagged.flac", "whole.opus"] {
        let b = fs::read(f(n)).unwrap();
        assert!(find(&b, b"MY_FIELD=kept").is_some() && find(&b, b"Second Artist").is_some(), "{n}");
        assert!(lib.read_tags(&[lib.find(&f(n)).unwrap()])[0].words["artist"].ends_with("; Second Artist"));
    }
    // Loudness, covers and lyrics are all still there.
    assert_eq!(["whole.m4a", "whole.wv", "std.wma"].iter().map(|n| extras(n)).collect::<Vec<_>>(), had);
    drop(lib);
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn the_library_keeps_up() {
    let d = place("follow");
    for n in ["1.flac", "2.flac"] { fs::copy(data("tagged.flac"), d.join("m").join(n)).unwrap(); }
    let lib = library(&d);
    let ids: Vec<i64> = ["1.flac", "2.flac"].iter().map(|n| lib.find(&d.join("m").join(n)).unwrap()).collect();
    let show = || serde_json::to_value(lib.shelf(0.0).unwrap()).unwrap();
    let album = show()["albums"][0]["id"].as_i64().unwrap();
    lib.set_cover(album, Some(&Path::new(env!("CARGO_MANIFEST_DIR")).join("icon-source.png"))).unwrap();
    lib.played(ids[0]).unwrap();
    lib.rate(&ids, 5).unwrap();
    let shape = lib.shape(ids[0]).unwrap();
    let mut l: Vec<_> = ids.iter().enumerate().map(|(i, id)| Edit { id: *id, set: words(&[("album", "Renamed"), ("no", &(i + 1).to_string())]), cover: None }).collect();
    assert_eq!(lib.write_tags(&l, |_| {}).unwrap().saved, 2);
    let s = show();
    assert_eq!((s["albums"].as_array().unwrap().len(), s["albums"][0]["title"].as_str(), s["albums"][0]["own"].as_bool()), (1, Some("Renamed"), Some(true)));
    assert!(s["tracks"].as_array().unwrap().iter().all(|t| t["rating"] == 5) && s["tracks"].as_array().unwrap().iter().any(|t| t["plays"] == 1));
    assert_eq!(lib.shape(ids[0]).unwrap(), shape);
    // Nothing's left for the next look through the folders to do.
    lib.scan(|_, n| assert_eq!(n, 0)).unwrap();
    // A picture in the files takes over from the one that was picked, and undoing gives it back.
    fs::write(d.join("new.png"), art()).unwrap();
    for e in &mut l { e.cover = d.join("new.png").to_str().map(String::from) }
    lib.write_tags(&l, |_| {}).unwrap();
    assert!(lib.read_tags(&ids).iter().all(|s| s.pic.as_ref().unwrap().w == 300));
    for e in &mut l { e.cover = None }
    assert_eq!(show()["albums"][0]["own"], false);
    lib.undo_tags(|_| {}).unwrap();
    assert_eq!(show()["albums"][0]["own"], true);
    // One that's changed by something else since is left alone, and one that's read-only isn't touched.
    let p = d.join("m/1.flac");
    let mut b = fs::read(&p).unwrap();
    b.push(0);
    fs::write(&p, &b).unwrap();
    let r = lib.undo_tags(|_| {}).unwrap();
    assert_eq!((r.saved, r.lost.len(), fs::read(&p).unwrap() == b), (1, 1, true));
    let mut m = fs::metadata(&p).unwrap().permissions();
    m.set_readonly(true);
    fs::set_permissions(&p, m.clone()).unwrap();
    assert!(lib.read_tags(&ids[..1])[0].stuck.is_some() && lib.write_tags(&l[..1], |_| {}).unwrap().saved == 0 && fs::read(&p).unwrap() == b);
    #[allow(clippy::permissions_set_readonly_false)]
    m.set_readonly(false);
    fs::set_permissions(&p, m).unwrap();
    // While it's playing.
    let mut playing = Source::open(&p).unwrap();
    playing.next().unwrap();
    assert_eq!(lib.write_tags(&l[..1], |_| {}).unwrap().saved, 1);
    while playing.next().unwrap().is_some() {}
    drop((playing, lib));
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn getting_back_from_a_difference() {
    let song: Vec<u8> = (0..400_000u32).scan(7u32, |s, i| { *s ^= *s << 13; *s ^= *s >> 17; *s ^= *s << 5; Some(if (190_000..210_000).contains(&i) { 0 } else { *s as u8 }) }).collect();
    let old = [b"front".as_slice(), &song, b"back"].concat();
    for new in [[b"a much longer front".as_slice(), &song, b"x"].concat(), song.clone(), vec![], old.clone(), song[5000..].to_vec()] {
        let x = differ(&old, &new);
        assert_eq!(rebuild(&x, &new).unwrap(), old);
        if new.len() > 399_999 { assert!(x.len() < 200, "{}", x.len()) }
    }
    assert!(rebuild(&[0, 1, 2], &old).is_none());
}

/// What iTunes says about the silence at either end isn't in the list of things that can be changed, and has to outlive a change all the same.
#[test]
fn the_ends_of_an_m4a_stay_known() {
    use lofty::mp4::{Atom, AtomData, AtomIdent, Ilst};
    let d = crate::tests_dir().join(format!("nocturne-ends-{}", std::process::id()));
    fs::create_dir_all(d.join("m")).unwrap();
    let p = d.join("m/a.m4a");
    fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data/aac.m4a"), &p).unwrap();
    assert_eq!(all(&p).len(), 132300 * 2);
    let mut t = Ilst::new();
    t.insert(Atom::new(AtomIdent::Freeform { mean: "com.apple.iTunes".into(), name: "iTunSMPB".into() }, AtomData::UTF8(format!(" 00000000 00000400 00000434 {:016X}", 132000))));
    t.save_to_path(&p, WriteOptions::new()).unwrap();
    assert_eq!(all(&p).len(), 132000 * 2);
    let lib = Library::open(&d.join("data")).unwrap();
    lib.add_folder(d.join("m").to_str().unwrap()).unwrap();
    lib.scan(|_, _| {}).unwrap();
    let r = lib.write_tags(&[Edit { id: lib.find(&p).unwrap(), set: words(&[("title", "New")]), cover: None }], |_| {}).unwrap();
    assert_eq!((r.saved, all(&p).len()), (1, 132000 * 2));
    let _ = fs::remove_dir_all(&d);
}
