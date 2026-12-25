//! Voice control: hold a key, say it, let go. Windows' own recognizer does the listening, on this PC, and only knows the phrases here plus
//! the names in the library, so it can't mistake talk for anything else very easily. The microphone's open while the key's held and not a
//! moment longer. What was asked for goes on as a `press`, the same as a button would, so it works without a window too.
use crate::{audio::engine::Shared, library::Library};
use std::{collections::{HashMap, VecDeque}, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering::Relaxed}, mpsc::{RecvTimeoutError, Sender, channel}}, time::{Duration, Instant}};
use wasapi::{AudioCaptureClient, AudioClient, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat};
use windows::{Win32::{Media::{Audio::{WAVE_FORMAT_PCM, WAVEFORMATEX}, Speech::*}, System::Com::{CLSCTX_ALL, CoCreateInstance, CoTaskMemFree}, UI::Shell::SHCreateMemStream}, core::{HSTRING, GUID, IUnknown, Interface, PCWSTR, PWSTR, w}};

const RATE: usize = 16000;
/// SPDFID_WaveFormatEx, which the bindings leave out.
const PCM: GUID = GUID::from_u128(0xC31ADBAE_527F_4FF5_A230_F62BB61FF70C);
/// Nobody asks for a song this long: the key's stuck, or something's lying on it.
const LONGEST: Duration = Duration::from_secs(12);
/// The last word is often still on its way when the key comes up.
const TAIL: Duration = Duration::from_millis(180);
/// How long the recognizer's kept ready after it was last needed.
const KEEP: Duration = Duration::from_secs(300);

/// What can be said, and what it does. The first word of a `press` is for `away.rs` or `ACTS` in the window.
const SAY: &[(&str, &[&str])] = &[
    ("play", &["play", "play music", "play the music", "resume", "keep playing", "unpause"]),
    ("pause", &["pause", "pause the music", "stop", "stop the music", "stop playing", "be quiet"]),
    ("next", &["next", "next song", "next one", "skip", "skip this", "skip this one", "skip this song", "play the next song"]),
    ("prev", &["previous", "previous song", "go back", "last song", "play the last song"]),
    ("again", &["start over", "restart", "restart this song", "from the top", "play it again", "play that again"]),
    ("louder", &["louder", "turn it up", "volume up"]),
    ("quieter", &["quieter", "turn it down", "volume down"]),
    ("mute", &["mute", "unmute", "mute the music"]),
    ("heart", &["heart this", "heart this song", "love this", "love this song", "I love this song", "like this song"]),
    ("steer:1", &["something heavier", "play something heavier", "skip this something heavier", "heavier", "something harder", "something faster", "something louder", "something with more energy", "more energy", "pick it up"]),
    ("steer:-1", &["something calmer", "play something calmer", "skip this something calmer", "calmer", "something softer", "something slower", "something quieter", "something chill", "play something chill", "less energy", "calm it down"]),
    ("shuffle:1", &["shuffle", "shuffle on", "turn on shuffle"]),
    ("shuffle:0", &["shuffle off", "turn off shuffle", "stop shuffling"]),
    ("last", &["stop after this", "stop after this song"]),
    ("radio", &["radio", "play the radio", "turn on the radio"]),
    ("want", &["add to want list", "add this to my want list", "I want this song"]),
    ("vol:10", &["volume ten"]), ("vol:20", &["volume twenty"]), ("vol:30", &["volume thirty"]), ("vol:40", &["volume forty"]), ("vol:50", &["volume fifty", "half volume"]),
    ("vol:60", &["volume sixty"]), ("vol:70", &["volume seventy"]), ("vol:80", &["volume eighty"]), ("vol:90", &["volume ninety"]), ("vol:100", &["volume one hundred", "full volume"]),
];
/// What goes before a name. The longest that fits is the one that's meant.
const VERBS: &[(&str, &str)] = &[("play something by", "say"), ("play some", "say"), ("play", "say"), ("put on", "say"), ("queue up", "queue"), ("queue", "queue"), ("add", "queue")];
const CALLS: &[&str] = &["lunaris", "hey lunaris", "nocturne"];

// ---- names, the way they're said
fn number(n: &str) -> String {
    const ONES: [&str; 20] = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    const TENS: [&str; 10] = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
    fn small(n: usize) -> String { match n { 0..20 => ONES[n].into(), 20..100 => if n % 10 == 0 { TENS[n / 10].into() } else { format!("{} {}", TENS[n / 10], ONES[n % 10]) }, _ => if n % 100 == 0 { format!("{} hundred", ONES[n / 100]) } else { format!("{} hundred {}", ONES[n / 100], small(n % 100)) } } }
    let v = n.parse::<usize>().unwrap_or(0);
    match (n.len(), n.starts_with('0') && n.len() > 1) {
        (1..=3, false) => small(v),
        (4, false) if v % 1000 == 0 => format!("{} thousand", small(v / 1000)),
        (4, false) if (2001..2010).contains(&v) => format!("two thousand {}", small(v % 100)),
        // Years, mostly.
        (4, false) => format!("{} {}", small(v / 100), match v % 100 { 0 => "hundred".into(), x @ 1..10 => format!("oh {}", small(x)), x => small(x) }),
        _ => n.bytes().map(|b| ONES[(b - b'0') as usize]).collect::<Vec<_>>().join(" "),
    }
}
/// A name as someone would say it: no brackets, no "feat.", numbers in words. None if there's nothing an English recognizer could hear.
pub fn spoken(name: &str) -> Option<String> {
    let mut s = String::new();
    let mut deep = 0;
    for c in name.chars() { match c { '(' | '[' => deep += 1, ')' | ']' => deep = (deep - 1).max(0), _ if deep == 0 => s.push(c), _ => {} } }
    let low = s.to_lowercase();
    let end = [" feat. ", " feat ", " ft. ", " featuring ", " - "].iter().filter_map(|x| low.find(x)).filter(|&i| i > 0).min().unwrap_or(low.len());
    let mut out: Vec<String> = vec![];
    let (mut word, mut digits) = (String::new(), String::new());
    let done = |word: &mut String, digits: &mut String, out: &mut Vec<String>| {
        if !digits.is_empty() { out.push(number(digits)); digits.clear() }
        let w = word.trim_matches('\''); if !w.is_empty() { out.push(w.into()) } word.clear();
    };
    for c in low[..end].chars() {
        let plain = match c { 'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' => 'a', 'ç' | 'ć' | 'č' => 'c', 'è' | 'é' | 'ê' | 'ë' | 'ē' => 'e', 'ì' | 'í' | 'î' | 'ï' | 'ī' => 'i', 'ñ' => 'n', 'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' => 'o', 'š' => 's', 'ù' | 'ú' | 'û' | 'ü' | 'ū' => 'u', 'ý' | 'ÿ' => 'y', 'ž' => 'z', '’' | '‘' => '\'', c => c };
        match plain {
            '0'..='9' => { if !word.is_empty() { done(&mut word, &mut digits, &mut out) } digits.push(plain) }
            'a'..='z' | '\'' => { if !digits.is_empty() { done(&mut word, &mut digits, &mut out) } word.push(plain) }
            '&' | '+' => { done(&mut word, &mut digits, &mut out); out.push("and".into()) }
            '.' => {} // R.E.M.
            c if c.is_alphabetic() => return None,
            _ => done(&mut word, &mut digits, &mut out),
        }
    }
    done(&mut word, &mut digits, &mut out);
    (!out.is_empty()).then(|| out.join(" "))
}

/// Every name there is to ask for, and what it stands for. When two sound the same, the kind that's listed first wins.
fn names(l: Vec<(String, String)>) -> HashMap<String, String> {
    let mut m = HashMap::new();
    for (name, what) in l {
        let Some(s) = spoken(&name) else { continue };
        if let Some(short) = s.strip_prefix("the ").filter(|x| !x.is_empty()) { m.entry(short.to_string()).or_insert_with(|| what.clone()); }
        m.entry(s).or_insert(what);
    }
    m
}
/// What to do about something that was heard.
fn meaning(heard: &str, names: &HashMap<String, String>) -> Option<String> {
    let s = heard.to_lowercase();
    let mut calls = CALLS.to_vec();
    calls.sort_by_key(|c| std::cmp::Reverse(c.len()));
    let s = calls.iter().find_map(|c| s.strip_prefix(c)?.strip_prefix(' ')).unwrap_or(&s);
    if let Some((what, _)) = SAY.iter().find(|(_, l)| l.iter().any(|x| x.eq_ignore_ascii_case(s))) { return Some(what.to_string()) }
    VERBS.iter().find_map(|(v, how)| names.get(s.strip_prefix(v)?.strip_prefix(' ')?).map(|n| format!("{how}:{n}")))
}

// ---- hearing it
type Res<T> = Result<T, String>;
fn say(e: impl std::fmt::Display) -> String { e.to_string() }

struct Listener { reco: ISpRecognizer, ctx: ISpRecoContext, gram: ISpRecoGrammar, names: HashMap<String, String> }
impl Listener {
    fn new(names: HashMap<String, String>) -> windows::core::Result<Listener> { unsafe {
        let reco: ISpRecognizer = CoCreateInstance(&SpInprocRecognizer, None, CLSCTX_ALL)?;
        let ctx = reco.CreateRecoContext()?;
        let of = |e: SPEVENTENUM| 1u64 << e.0;
        // Windows wants these two bits with every set of events.
        let l = (1 << 30) | (1 << 33) | of(SPEI_RECOGNITION) | of(SPEI_FALSE_RECOGNITION) | of(SPEI_END_SR_STREAM);
        ctx.SetNotifyWin32Event()?;
        ctx.SetInterest(l, l)?;
        let gram = ctx.CreateGrammar(1)?;
        let (mut top, mut said) = (SPSTATEHANDLE::default(), SPSTATEHANDLE::default());
        let end = SPSTATEHANDLE::default();
        gram.GetRule(w!("ask"), 1, (SPRAF_TopLevel.0 | SPRAF_Active.0) as u32, true, &mut top)?;
        let add = |from: SPSTATEHANDLE, to: SPSTATEHANDLE, s: &str| gram.AddWordTransition(from, to, &HSTRING::from(s), w!(" "), SPWT_LEXICAL, 1.0, std::ptr::null());
        gram.CreateNewState(top, &mut said)?;
        gram.AddWordTransition(top, said, PCWSTR::null(), PCWSTR::null(), SPWT_LEXICAL, 1.0, std::ptr::null())?;
        for c in CALLS { add(top, said, c)? }
        for s in SAY.iter().flat_map(|x| x.1) { add(said, end, s)? }
        if !names.is_empty() {
            let mut name = SPSTATEHANDLE::default();
            gram.CreateNewState(top, &mut name)?;
            for (v, _) in VERBS { add(said, name, v)? }
            // A name Windows can't make anything of costs that one name.
            for n in names.keys() { let _ = add(name, end, n); }
        }
        gram.Commit(0)?;
        Ok(Listener { reco, ctx, gram, names })
    } }
    /// Listens to a recording from start to end. The last thing that was understood is what counts, in words and what it means.
    fn hear(&self, sound: &[i16]) -> windows::core::Result<Option<(String, String)>> { unsafe {
        // A bit of quiet at the end, so it knows that was all.
        let b: Vec<u8> = sound.iter().copied().chain(std::iter::repeat_n(0, RATE * 7 / 10)).flat_map(i16::to_le_bytes).collect();
        let stream: ISpStream = CoCreateInstance(&SpStream, None, CLSCTX_ALL)?;
        stream.SetBaseStream(&SHCreateMemStream(Some(&b)).ok_or_else(windows::core::Error::empty)?, &PCM, &wave())?;
        self.reco.SetRecoState(SPRST_INACTIVE)?;
        self.reco.SetInput(&stream, true)?;
        self.gram.SetRuleState(w!("ask"), std::ptr::null_mut(), SPRS_ACTIVE)?;
        self.reco.SetRecoState(SPRST_ACTIVE)?;
        let (from, mut out, mut over) = (Instant::now(), None, false);
        while !over && from.elapsed() < Duration::from_secs(10) {
            let _ = self.ctx.WaitForNotifyEvent(200);
            loop {
                let (mut e, mut n) = (SPEVENT::default(), 0u32);
                if self.ctx.GetEvents(1, &mut e, &mut n).is_err() || n == 0 { break }
                let (id, kind) = (e._bitfield & 0xffff, e._bitfield >> 16 & 0xffff);
                // What comes with it is ours to let go of.
                let it = (kind == SPET_LPARAM_IS_OBJECT.0 && e.lParam.0 != 0).then(|| IUnknown::from_raw(e.lParam.0 as _));
                if id == SPEI_END_SR_STREAM.0 { over = true }
                if id == SPEI_RECOGNITION.0 && let Some(r) = it.and_then(|x| x.cast::<ISpPhrase>().ok()) {
                    let (p, mut t) = (r.GetPhrase()?, PWSTR::null());
                    let sure = (*p).Base.Rule.Confidence;
                    CoTaskMemFree(Some(p as _));
                    r.GetText(u32::MAX, u32::MAX, false, &mut t, None)?;
                    let text = t.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(t.0 as _));
                    if sure >= 0 && let Some(m) = meaning(text.trim(), &self.names) { out = Some((text.trim().to_string(), m)) }
                }
            }
        }
        self.reco.SetRecoState(SPRST_INACTIVE)?;
        Ok(out)
    } }
}
fn wave() -> WAVEFORMATEX { WAVEFORMATEX { wFormatTag: WAVE_FORMAT_PCM as u16, nChannels: 1, nSamplesPerSec: RATE as u32, nAvgBytesPerSec: RATE as u32 * 2, nBlockAlign: 2, wBitsPerSample: 16, cbSize: 0 } }

/// The microphone, ready but not listening yet.
fn mic() -> Res<(AudioClient, AudioCaptureClient)> {
    let _ = wasapi::initialize_mta();
    let d = DeviceEnumerator::new().map_err(say)?.get_default_device(Direction::Capture).map_err(|_| "there’s no microphone")?;
    let mut c = d.get_iaudioclient().map_err(say)?;
    let f = WaveFormat::new(16, 16, SampleType::Int, RATE, 1, None);
    c.initialize_client(&f, Direction::Capture, StreamMode::PollingShared { autoconvert: true, buffer_duration_hns: 2_000_000 }, None).map_err(|e| { let e = say(e); if e.contains("80070005") { "Windows doesn’t let apps use the microphone (Settings > Privacy > Microphone)".into() } else { e } })?;
    let cap = c.get_audiocaptureclient().map_err(say)?;
    Ok((c, cap))
}
/// What it hears for as long as the key's down.
fn record(held: &AtomicBool) -> Res<Vec<i16>> {
    let (c, cap) = mic()?;
    let mut b = VecDeque::new();
    c.start_stream().map_err(say)?;
    let (from, mut up) = (Instant::now(), None::<Instant>);
    while from.elapsed() < LONGEST && up.is_none_or(|t| t.elapsed() < TAIL) {
        std::thread::sleep(Duration::from_millis(20));
        while cap.get_next_packet_size().map_err(say)?.unwrap_or(0) > 0 { cap.read_from_device_to_deque(&mut b).map_err(say)?; }
        if up.is_none() && !held.load(Relaxed) { up = Some(Instant::now()) }
    }
    let _ = c.stop_stream();
    Ok(b.make_contiguous().as_chunks::<2>().0.iter().map(|&x| i16::from_le_bytes(x)).collect())
}

/// What the window shows: that it's listening, what was heard, or what went wrong.
#[derive(serde::Serialize, Clone, Debug)] #[serde(rename_all = "lowercase")]
pub enum Said { On, Brief, Lost, Heard(String), Failed(String) }

pub struct Hark { tx: Mutex<Sender<()>>, held: Arc<AtomicBool> }
impl Hark {
    pub fn start(lib: Arc<Library>, sh: Arc<Shared>, tell: impl Fn(Said) + Send + 'static, act: impl Fn(&str) + Send + 'static) -> Hark {
        let ((tx, rx), held) = (channel::<()>(), Arc::new(AtomicBool::new(false)));
        let key = held.clone();
        std::thread::spawn(move || {
            let _ = wasapi::initialize_mta();
            let mut ready: Option<Listener> = None;
            loop {
                match if ready.is_some() { rx.recv_timeout(KEEP) } else { rx.recv().map_err(|_| RecvTimeoutError::Disconnected) } {
                    Ok(()) => {}
                    Err(RecvTimeoutError::Timeout) => { ready = None; continue }
                    Err(_) => return,
                }
                // Pressed again while the last one was being worked out, and let go since.
                if !key.load(Relaxed) { continue }
                let began = Instant::now();
                sh.hark.store(true, Relaxed);
                tell(Said::On);
                let k = key.clone();
                let mic = std::thread::spawn(move || record(&k));
                // Getting ready takes a moment the first time, so that happens while you're talking.
                let all = names(lib.names().unwrap_or_default());
                if ready.as_ref().is_none_or(|l| l.names != all) { ready = None; match Listener::new(all) { Ok(l) => ready = Some(l), Err(e) => eprintln!("voice: {e}") } }
                let sound = mic.join().unwrap_or_else(|_| Err("the microphone stopped".into()));
                sh.hark.store(false, Relaxed);
                tell(match (sound, &ready) {
                    (Err(e), _) => Said::Failed(e),
                    (_, None) => Said::Failed("Windows has no speech recognition set up".into()),
                    _ if began.elapsed() < Duration::from_millis(450) => Said::Brief,
                    (Ok(s), Some(l)) => match l.hear(&s) {
                        Ok(Some((text, what))) => { act(&what); Said::Heard(text) }
                        Ok(None) => Said::Lost,
                        Err(e) => { ready = None; Said::Failed(e.message()) }
                    },
                });
            }
        });
        Hark { tx: Mutex::new(tx), held }
    }
    /// The key went down or came up.
    pub fn hold(&self, on: bool) { if self.held.swap(on, Relaxed) != on && on { let _ = self.tx.lock().unwrap_or_else(|e| e.into_inner()).send(()); } }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;
    #[test]
    fn names_are_put_the_way_they_are_said() {
        for (a, b) in [("Around the World (Radio Edit)", "around the world"), ("Simon & Garfunkel", "simon and garfunkel"), ("1979 - Remastered 2012", "nineteen seventy nine"), ("Röyksopp feat. Robyn", "royksopp"), ("R.E.M.", "rem"), ("Blink-182", "blink one hundred eighty two"), ("Don’t Stop", "don't stop"), ("2005", "two thousand five"), ("1905", "nineteen oh five")] { assert_eq!(spoken(a).as_deref(), Some(b)) }
        assert_eq!(spoken("夜に駆ける"), None);
        assert_eq!(spoken("(...)"), None);
    }
    #[test]
    fn what_was_said_means_one_thing() {
        let n = names(vec![("The Knife".into(), "artist:The Knife".into()), ("Knife".into(), "song:4".into())]);
        for (a, b) in [("hey lunaris skip this", "next"), ("Skip this something heavier", "steer:1"), ("play the knife", "say:artist:The Knife"), ("play knife", "say:artist:The Knife"), ("play something by the knife", "say:artist:The Knife"), ("lunaris queue the knife", "queue:artist:The Knife"), ("volume fifty", "vol:50")] { assert_eq!(meaning(a, &n).as_deref(), Some(b), "{a}") }
        assert_eq!(meaning("play the spoon", &n), None);
        let mut all = HashSet::new();
        assert!(SAY.iter().flat_map(|x| x.1).all(|x| all.insert(x.to_lowercase())), "one phrase does two things");
    }
    /// Opens the microphone without listening to it.
    #[test] #[ignore]
    fn the_microphone_opens() { mic().map(drop).unwrap() }
    /// Windows reads the phrases out, into memory and not aloud, and has to understand itself.
    #[test]
    fn windows_understands() {
        let _ = wasapi::initialize_mta();
        let read = |s: &str| unsafe {
            let v: ISpVoice = CoCreateInstance(&SpVoice, None, CLSCTX_ALL)?;
            let (m, st): (_, ISpStream) = (SHCreateMemStream(None).unwrap(), CoCreateInstance(&SpStream, None, CLSCTX_ALL)?);
            st.SetBaseStream(&m, &PCM, &wave())?;
            v.SetOutput(&st, false)?;
            v.Speak(&HSTRING::from(s), 0, None)?;
            m.Seek(0, windows::Win32::System::Com::STREAM_SEEK_SET, None)?;
            let mut b = vec![0u8; RATE * 2 * 12];
            let mut n = 0u32;
            m.Read(b.as_mut_ptr() as _, b.len() as u32, Some(&mut n)).ok()?;
            Ok::<_, windows::core::Error>(b[..n as usize].as_chunks::<2>().0.iter().map(|&x| i16::from_le_bytes(x)).collect::<Vec<_>>())
        };
        let n = names([("Carbon Based Lifeforms", "artist:cbl"), ("Daft Punk", "artist:Daft Punk"), ("Random Access Memories", "album:2"), ("Around the World", "song:3"), ("1979", "song:4"), ("Synthwave", "genre:Synthwave")].map(|(a, b)| (a.into(), b.into())).to_vec());
        let Ok(l) = Listener::new(n) else { eprintln!("no recognizer here"); return };
        let Ok(_) = read("test") else { eprintln!("no voice here"); return };
        let mut wrong = vec![];
        for (a, b) in [("skip this", Some("next")), ("skip this, something heavier", Some("steer:1")), ("something calmer", Some("steer:-1")), ("pause", Some("pause")), ("turn it up", Some("louder")), ("volume fifty", Some("vol:50")), ("play Daft Punk", Some("say:artist:Daft Punk")), ("queue Around the World", Some("queue:song:3")), ("play nineteen seventy nine", Some("say:song:4")), ("hey Lunaris, play some synthwave", Some("say:genre:Synthwave")), ("play Random Access Memories", Some("say:album:2")),
            ("he's pushing through the middle, watch the flank", None), ("I think we should order a pizza after this round", None), ("", None)] {
            let t = Instant::now();
            let got = l.hear(&read(a).unwrap()).unwrap();
            eprintln!("{a:?} -> {got:?} in {} ms", t.elapsed().as_millis());
            if got.map(|g| g.1).as_deref() != b { wrong.push(a) }
        }
        assert!(wrong.is_empty(), "{wrong:?}");
    }
}
