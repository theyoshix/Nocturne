//! Other programs' sound, as Windows' mixer has it. Two things come of it: the music makes room while people talk on Discord and the like,
//! and the volume here sets Spotify's while that's what's playing.
use crate::audio::engine::Shared;
use std::{collections::BTreeMap, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering::Relaxed}, mpsc::{Receiver, RecvTimeoutError, Sender, channel}}, time::{Duration, Instant}};
use windows::{Win32::{Foundation::{CloseHandle, PROPERTYKEY}, Media::Audio::{AudioSessionStateActive, AudioSessionStateExpired, DEVICE_STATE_ACTIVE, Endpoints::IAudioMeterInformation, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator, eRender}, Storage::Packaging::Appx::GetApplicationUserModelId, System::{Com::{CLSCTX_ALL, CoCreateInstance, CoTaskMemFree}, Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW}}, UI::Shell::{IShellItem2, SHCreateItemFromParsingName}}, core::{GUID, HSTRING, Interface, PWSTR}};

/// Programs people talk on: what the file's called, and what people call it.
const TALK: [(&str, &str); 18] = [("discord", "Discord"), ("discordptb", "Discord PTB"), ("discordcanary", "Discord Canary"), ("vesktop", "Vesktop"), ("ms-teams", "Microsoft Teams"), ("teams", "Microsoft Teams"), ("zoom", "Zoom"), ("slack", "Slack"), ("teamspeak", "TeamSpeak"), ("ts3client_win64", "TeamSpeak 3"), ("mumble", "Mumble"), ("skype", "Skype"), ("ciscocollabhost", "Webex"), ("guilded", "Guilded"), ("element", "Element"), ("signal", "Signal"), ("telegram", "Telegram"), ("whatsapp", "WhatsApp")];
fn talks(exe: &str) -> Option<&'static str> { TALK.iter().find(|t| t.0 == exe).map(|t| t.1) }

/// One program's sound on one device. `exe` is its file without the ending, in small letters, and `id` what Windows calls it, if it came
/// from the Store.
struct Strip { pid: u32, exe: String, path: String, id: String, ctl: IAudioSessionControl2 }
impl Strip {
    fn on(&self) -> bool { unsafe { self.ctl.GetState() }.is_ok_and(|s| s == AudioSessionStateActive) }
    /// How loud it is right now, before the mixer has its say: nought to one.
    fn peak(&self) -> f32 { self.ctl.cast::<IAudioMeterInformation>().and_then(|m| unsafe { m.GetPeakValue() }).unwrap_or(0.0) }
    fn knob(&self) -> Option<ISimpleAudioVolume> { self.ctl.cast().ok() }
}

/// Everything in the mixer, on every device, except Windows' own sounds.
fn strips() -> Vec<Strip> {
    let _ = wasapi::initialize_mta();
    let go = || -> windows::core::Result<Vec<Strip>> { unsafe {
        let all = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)?.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        let mut out: Vec<Strip> = vec![];
        for d in 0..all.GetCount()? {
            let Ok(l) = all.Item(d).and_then(|d| d.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)).and_then(|m| m.GetSessionEnumerator()) else { continue };
            for i in 0..l.GetCount().unwrap_or(0) {
                let Ok(ctl) = l.GetSession(i).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                let pid = ctl.GetProcessId().unwrap_or(0);
                if pid == 0 || ctl.GetState().is_ok_and(|s| s == AudioSessionStateExpired) { continue }
                let (path, id) = match out.iter().find(|s| s.pid == pid) { Some(s) => (s.path.clone(), s.id.clone()), None => who(pid) };
                if path.is_empty() { continue }
                out.push(Strip { pid, exe: stem(&path), path, id, ctl });
            }
        }
        Ok(out)
    } };
    go().unwrap_or_default()
}
fn stem(path: &str) -> String { let f = path.rsplit(['\\', '/']).next().unwrap_or(path).to_lowercase(); f.strip_suffix(".exe").map(str::to_string).unwrap_or(f) }
/// A program's file, and Windows' name for it if it has one.
fn who(pid: u32) -> (String, String) {
    unsafe {
        let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return Default::default() };
        let (mut path, mut n) = ([0u16; 1024], 1024u32);
        let path = if QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut n).is_ok() { String::from_utf16_lossy(&path[..n as usize]) } else { String::new() };
        let (mut id, mut n) = ([0u16; 256], 256u32);
        let id = if GetApplicationUserModelId(p, &mut n, Some(PWSTR(id.as_mut_ptr()))).is_ok() { String::from_utf16_lossy(&id[..(n as usize).saturating_sub(1)]) } else { String::new() };
        let _ = CloseHandle(p);
        (path, id)
    }
}
/// What a program calls itself, for one that isn't on the list.
fn called(path: &str, exe: &str) -> String {
    const ABOUT: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x0CEF7D53_FA64_11D1_A203_0000F81FEDEE), pid: 3 }; // PKEY_FileDescription
    let ask = || unsafe { let i: IShellItem2 = SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()?; let p = i.GetString(&ABOUT).ok()?; let s = p.to_string().ok(); CoTaskMemFree(Some(p.0 as _)); s };
    talks(exe).map(str::to_string).or_else(|| ask().filter(|s| !s.trim().is_empty())).unwrap_or_else(|| exe.into())
}

/// Whether a program in the mixer is the one that says it's playing something. Programs from the Store are known by the same name in both
/// places. The others only leave their file's name to go by, and browsers call themselves whatever they like.
fn is(playing: &str, exe: &str, id: &str) -> bool {
    if !id.is_empty() { let family = |s: &str| s.split('!').next().unwrap_or(s).to_lowercase(); return family(id) == family(playing) }
    const BROWSERS: [(&str, &str); 9] = [("308046b0af4a39cb", "firefox"), ("firefox", "firefox"), ("chrome", "chrome"), ("msedge", "msedge"), ("microsoftedge", "msedge"), ("brave", "brave"), ("vivaldi", "vivaldi"), ("opera", "opera"), ("chromium", "chromium")];
    let p = playing.to_lowercase();
    // Chrome adds a profile's name to its own: "Chrome.UserData.Profile1".
    if let Some(b) = BROWSERS.iter().find(|b| p == b.0 || p.starts_with(&format!("{}.", b.0)) || p.starts_with(&format!("{}-", b.0))) { return exe == b.1 }
    let last = stem(p.rsplit('!').next().unwrap_or(&p));
    let plain = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let (a, b) = (plain(&last), plain(exe));
    a == b || last.split('.').any(|part| part == exe) || (a.len() > 3 && b.len() > 3 && (a.contains(&b) || b.contains(&a)))
}

/// How loud a program is in the mixer, nought to one, and setting it. None if it isn't there.
pub fn volume(playing: &str, to: Option<f32>) -> Option<f32> {
    let mut at: Option<f32> = None;
    for k in strips().iter().filter(|s| is(playing, &s.exe, &s.id)).filter_map(Strip::knob) {
        unsafe {
            if let Some(v) = to { let _ = k.SetMasterVolume(v.clamp(0.0, 1.0), std::ptr::null()); if v > 0.0 { let _ = k.SetMute(false, std::ptr::null()); } }
            let v = if k.GetMute().is_ok_and(|m| m.as_bool()) { 0.0 } else { k.GetMasterVolume().unwrap_or(1.0) };
            at = Some(at.map_or(v, |a| a.max(v)));
        }
    }
    at
}
/// The programs in the mixer that could be made room for: their file, their name, and whether that's what they're for.
pub fn programs() -> Vec<(String, String, bool)> {
    let (me, mut l) = (std::process::id(), Vec::<(String, String, bool)>::new());
    for s in strips() { if s.pid != me && !l.iter().any(|(e, ..)| *e == s.exe) { l.push((s.exe.clone(), called(&s.path, &s.exe), talks(&s.exe).is_some())) } }
    l.sort_by_key(|x| (!x.2, x.1.to_lowercase()));
    l
}

// ---- making room
/// Whether to, how loud the music stays, and the programs you've added or taken out.
#[derive(Clone, Default, PartialEq)]
pub struct Rules { pub on: bool, pub to: f32, pub talk: BTreeMap<String, bool> }
impl Rules { fn hears(&self, exe: &str) -> bool { self.talk.get(exe).copied().unwrap_or_else(|| talks(exe).is_some()) } }

/// Decides when people are talking. A cough isn't, and a breath between two sentences doesn't mean they've stopped.
#[derive(Default)]
struct Gate { had: f32, left: f32, on: bool }
impl Gate {
    fn hear(&mut self, peak: f32, secs: f32) -> bool {
        const LOUD: f32 = 0.015;
        self.had = if peak > LOUD { (self.had + secs).min(1.0) } else { (self.had - secs / 2.0).max(0.0) };
        if peak > LOUD && self.had >= 0.12 { self.on = true; self.left = 0.7 + self.had * 0.8 } else { self.left -= secs; if self.left <= 0.0 { self.on = false } }
        self.on
    }
}

pub struct Duck { tx: Mutex<Sender<Option<Rules>>>, asleep: Arc<AtomicBool> }
impl Duck {
    /// `say` hears who's talking, and nothing once they've stopped.
    pub fn start(sh: Arc<Shared>, say: impl Fn(Option<String>) + Send + 'static) -> Duck {
        let ((tx, rx), asleep) = (channel(), Arc::new(AtomicBool::new(true)));
        let a = asleep.clone();
        std::thread::spawn(move || watch(sh, rx, a, say));
        Duck { tx: Mutex::new(tx), asleep }
    }
    fn send(&self, r: Option<Rules>) { let _ = self.tx.lock().unwrap_or_else(|e| e.into_inner()).send(r); }
    pub fn rules(&self, r: Rules) { self.send(Some(r)) }
    /// Something's playing here. Only then is there anything to turn down.
    pub fn playing(&self) { if self.asleep.swap(false, Relaxed) { self.send(None) } }
}

fn watch(sh: Arc<Shared>, rx: Receiver<Option<Rules>>, asleep: Arc<AtomicBool>, say: impl Fn(Option<String>)) {
    let (mut rules, mut l, mut looked) = (Rules::default(), Vec::<(Strip, Option<Instant>)>::new(), None::<Instant>);
    let (mut gate, mut who, mut last) = (Gate::default(), None::<String>, Instant::now());
    loop {
        let on = rules.on && sh.lock().playing;
        if !on && who.is_some() { gate = Gate::default(); who = None; sh.dip.store(1f32.to_bits(), Relaxed); say(None) }
        // Nothing to do until something plays. Then a look now and then, and often while a call's on, until the music's back up.
        let call = who.is_some() || l.iter().any(|s| s.1.is_some());
        let news = if !on { l.clear(); looked = None; asleep.store(rules.on, Relaxed); rx.recv().map_err(|_| RecvTimeoutError::Disconnected) } else { rx.recv_timeout(Duration::from_millis(if call { 70 } else { 1500 })) };
        match news { Ok(Some(r)) => { looked = None; if r.to != rules.to && who.is_some() { sh.dip.store(r.to.to_bits(), Relaxed) } rules = r; continue } Ok(None) => continue, Err(RecvTimeoutError::Timeout) => {} Err(_) => return }
        if looked.is_none_or(|t| t.elapsed() > Duration::from_secs(5)) {
            looked = Some(Instant::now());
            let had = std::mem::take(&mut l);
            l = strips().into_iter().filter(|s| s.pid != std::process::id() || cfg!(test)).filter(|s| rules.hears(&s.exe)).map(|s| { let since = had.iter().find(|h| h.0.pid == s.pid && h.0.ctl == s.ctl).and_then(|h| h.1); (s, since) }).collect();
        }
        let secs = last.elapsed().as_secs_f32().min(0.2);
        last = Instant::now();
        let mut loudest = (0f32, None);
        for (s, since) in &mut l {
            if !s.on() { *since = None; continue }
            // A call keeps its sound open. A message only opens it to go ping, and the music needn't make room for that.
            let from = *since.get_or_insert_with(Instant::now);
            if from.elapsed() > Duration::from_secs(3) { let p = s.peak(); if p > loudest.0 { loudest = (p, Some(&*s)) } }
        }
        let talk = gate.hear(loudest.0, secs);
        if talk != who.is_some() {
            who = if talk { loudest.1.map(|s| called(&s.path, &s.exe)).or(Some(String::new())) } else { None };
            sh.dip.store((if talk { rules.to } else { 1.0 }).to_bits(), Relaxed);
            say(who.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn programs_are_told_apart() {
        // What a program tells Windows it is, and what it's called in the mixer.
        for (playing, exe, id) in [("Spotify.exe", "spotify", ""), ("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "spotify", "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), ("Chrome", "chrome", ""), ("Chrome.UserData.Profile1", "chrome", ""), ("MSEdge", "msedge", ""), ("308046B0AF4A39CB", "firefox", ""),
            ("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "microsoft.media.player", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"), ("{6D809377-6AF0-444B-8957-A3773F02200E}\\VideoLAN\\VLC\\vlc.exe", "vlc", ""), ("foobar2000.exe", "foobar2000", ""), ("com.squirrel.TIDAL.TIDAL", "tidal", ""), ("MusicBee", "musicbee", ""), ("Brave", "brave", "")] {
            assert!(is(playing, exe, id), "{playing} is {exe}");
            for other in ["discord", "steam", "pathofexile"] { assert!(!is(playing, other, ""), "{playing} isn't {other}") }
        }
        assert!(!is("Chrome", "spotify", "") && !is("Spotify.exe", "chrome", "") && !is("Spotify.exe", "spotify", "Other.App_1234!App"));
        assert_eq!((stem("C:\\Users\\x\\AppData\\Local\\Discord\\app-1.0\\Discord.exe").as_str(), talks("discord")), ("discord", Some("Discord")));
        let r = Rules { talk: BTreeMap::from([("discord".into(), false), ("chrome".into(), true)]), ..Default::default() };
        assert!(!r.hears("discord") && r.hears("chrome") && r.hears("zoom") && !r.hears("steam"));
    }

    #[test]
    fn the_music_waits_for_people_to_finish() {
        // Loudness every 70 ms: a sentence, a breath, another, then nothing.
        let mut g = Gate::default();
        let mut run = |peak: f32, secs: f32| (0..(secs / 0.07) as usize).map(|_| g.hear(peak, 0.07)).collect::<Vec<_>>();
        let first = run(0.2, 1.5);
        assert!(!first[0] && first[2..].iter().all(|on| *on), "down within a fifth of a second");
        assert!(run(0.001, 0.9).iter().all(|on| *on), "a breath isn't the end");
        assert!(run(0.1, 1.0).iter().all(|on| *on));
        let after = run(0.0, 3.0);
        assert!(after[..16].iter().all(|on| *on) && after[25..].iter().all(|on| !on), "back up a second and a half later");
        // A click, and an open microphone with a fan beside it.
        assert!(run(0.4, 0.08).iter().all(|on| !on) && run(0.004, 4.0).iter().all(|on| !on));
    }

    /// Plays noise with its volume in the mixer at nought, so there's nothing to hear, and checks that it's noticed all the same.
    #[test] #[ignore]
    fn device_makes_room_for_a_voice() {
        use wasapi::*;
        let _ = initialize_mta();
        let stop = Arc::new(AtomicBool::new(false));
        let s2 = stop.clone();
        let noise = std::thread::spawn(move || {
            let _ = initialize_mta();
            let d = DeviceEnumerator::new().unwrap().get_default_device(Direction::Render).unwrap();
            let mut c = d.get_iaudioclient().unwrap();
            let w = WaveFormat::new(32, 32, SampleType::Float, 48000, 2, None);
            c.initialize_client(&w, Direction::Render, StreamMode::PollingShared { autoconvert: true, buffer_duration_hns: 1_000_000 }, None).unwrap();
            // Silent before the first sample goes out.
            for k in strips().iter().filter(|s| s.pid == std::process::id()).filter_map(Strip::knob) { unsafe { k.SetMasterVolume(0.0, std::ptr::null()).unwrap() } }
            let r = c.get_audiorenderclient().unwrap();
            let mut n = 7u32;
            let mut going = false;
            while !s2.load(Relaxed) {
                let room = c.get_available_space_in_frames().unwrap() as usize;
                let b: Vec<u8> = (0..room * 2).flat_map(|_| { n = n.wrapping_mul(1664525).wrapping_add(1013904223); ((n >> 8) as f32 / 16777216.0 * 0.4 - 0.2).to_le_bytes() }).collect();
                r.write_to_device(&b, None).unwrap();
                if !going { c.start_stream().unwrap(); going = true }
                std::thread::sleep(Duration::from_millis(25));
            }
            c.stop_stream().unwrap();
        });
        std::thread::sleep(Duration::from_millis(700));
        let me = strips().into_iter().find(|s| s.pid == std::process::id()).expect("it's in the mixer");
        let at = Instant::now();
        for _ in 0..20 { std::hint::black_box(strips()); }
        println!("{} programs in the mixer, {:.2} ms to look; ours is at {:?}, sounding {:.3}", programs().len(), at.elapsed().as_secs_f64() * 50.0, unsafe { me.knob().unwrap().GetMasterVolume() }, me.peak());
        assert!(me.on() && me.peak() > 0.05 && unsafe { me.knob().unwrap().GetMasterVolume() } == Ok(0.0));
        // Through the whole thing: the engine's told to turn down, and by whom.
        let sh = Shared::new(Default::default());
        sh.lock().playing = true;
        let heard = Arc::new(Mutex::new(vec![]));
        let h2 = heard.clone();
        let d = Duck::start(sh.clone(), move |who| h2.lock().unwrap().push(who));
        d.rules(Rules { on: true, to: 0.35, talk: BTreeMap::from([(me.exe.clone(), true)]) });
        d.playing();
        std::thread::sleep(Duration::from_millis(5500));
        assert_eq!(f32::from_bits(sh.dip.load(Relaxed)), 0.35, "{:?}", heard.lock().unwrap());
        stop.store(true, Relaxed);
        noise.join().unwrap();
        std::thread::sleep(Duration::from_millis(3500));
        assert_eq!(f32::from_bits(sh.dip.load(Relaxed)), 1.0);
        println!("{:?}", heard.lock().unwrap());
        assert!(matches!(heard.lock().unwrap().as_slice(), [Some(_), None]));
    }
}
