//! Decides what plays next and decodes it a couple of seconds ahead. One song runs into the next with no gap, because the next one is
//! already in the queue before the last one ends. Both threads here sleep whenever there's nothing to do.
use super::{blend::{Blend, Bridge, Side as End, Want}, choir::Choir, decode::Source, dsp::{Band, MOST, Scope, TEN}, format::{OutFormat, Rate, remix}, live::{About, Air, Piece}, output, pulse::{Beat, Pulse}, stretch::Stretch, voice::Voice};
use serde::{Deserialize, Serialize};
use std::{collections::{HashMap, VecDeque}, path::{Path, PathBuf}, sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock, atomic::{AtomicBool, AtomicU32}, mpsc::Sender}};

macro_rules! choice { ($($name:ident { $($v:ident),* })*) => { $(#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)] #[serde(rename_all = "lowercase")] pub enum $name { $($v),* })* } }
choice! {
    Mode { Shared, Exclusive }
    Timing { Event, Poll }
    // Smart keeps an album's own ups and downs when it's played through, and evens out single songs otherwise.
    Level { Off, Smart, Track, Album }
    // Mixing lines up the beats, and falls back on a crossfade where that can't be done.
    Between { Straight, Cross, Mix, Gap }
    Length { Auto, Short, Long }
    Repeat { Off, All, One }
    // What a band of the equalizer does, and to which side.
    Type { Bell, Lowshelf, Highshelf, Highpass, Lowpass, Notch, Bandpass }
    Side { Both, Left, Right }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct AudioSettings {
    /// None follows whatever Windows uses.
    pub device: Option<String>,
    pub mode: Mode,
    pub timing: Timing,
    pub buffer_ms: u32,
    /// In exclusive mode, one rate for everything. None sends each song at its own.
    pub rate: Option<u32>,
    /// Evens out loudness, from ReplayGain tags or what was measured here.
    pub level: Level,
    pub preamp: f32,
    pub no_clip: bool,
    /// For songs whose loudness isn't known.
    pub unknown: f32,
    /// What happens where one song meets the next, and for how many seconds.
    pub between: Between,
    pub cross: f32,
    pub mix: Length,
    /// In a mix, one singer stops before the next begins. It takes the model karaoke has.
    pub hand: bool,
    pub gap: f32,
    /// Crossfade when skipping too, and inside albums too.
    pub cross_skip: bool,
    pub cross_album: bool,
    /// Leaves out silence at either end of a song.
    pub trim: bool,
    /// How long pausing takes to fade out.
    pub fade_ms: u32,
    /// Seconds of a station to gather before it's heard. More starts later, and rides out longer hiccups.
    pub radio: f32,
    pub eq_on: bool,
    pub bands: Vec<Band>,
    /// How it was kept when there were always ten bands. Read once, never written.
    #[serde(skip_serializing)]
    pub eq: Option<[f32; 10]>,
    pub eq_pre: f32,
    /// Turns everything down by as much as the curve lifts, so nothing has to be held back.
    pub eq_room: bool,
    /// -1 is all left, 1 is all right.
    pub balance: f32,
    pub mono: bool,
    /// How much each side hears of the other, for headphones. 0 to 1.
    pub feed: f32,
}
impl AudioSettings {
    /// Settings as they were saved, by this version or an older one.
    pub fn read(saved: Option<&String>) -> AudioSettings {
        let mut s: AudioSettings = saved.and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default();
        if let Some(eq) = s.eq.take() && s.bands.is_empty() { s.bands = ten(eq) }
        s.bands.truncate(MOST);
        s
    }
}
pub fn ten(eq: [f32; 10]) -> Vec<Band> { TEN.iter().zip(eq).map(|(&hz, db)| Band { hz: hz as f32, db, q: std::f32::consts::SQRT_2, ..Default::default() }).collect() }
impl Default for AudioSettings {
    fn default() -> Self {
        AudioSettings {
            device: None, mode: Mode::Shared, timing: Timing::Event, buffer_ms: 100, rate: None, level: Level::Off, preamp: 0.0, no_clip: true, unknown: -6.0,
            between: Between::Straight, cross: 5.0, mix: Length::Auto, hand: false, gap: 2.0, cross_skip: false, cross_album: false, trim: false, fade_ms: 150, radio: 2.0,
            eq_on: false, bands: vec![], eq: None, eq_pre: 0.0, eq_room: true, balance: 0.0, mono: false, feed: 0.0,
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Item { pub id: i64, /** Where a station is, if that's what this is. */ pub live: Option<Arc<str>>, /** How fast to play it, if it's a podcast episode. */ pub talk: Option<f32>, pub path: PathBuf, pub album: i64, pub secs: f64, pub gain: Option<f32>, pub peak: Option<f32>, pub album_gain: Option<f32>, pub album_peak: Option<f32> }

pub enum Cmd {
    /// A new list. With a position it starts there; without one, the song that's playing carries on and only what follows changes.
    Queue { items: Vec<Item>, i: usize, at: Option<f64>, play: bool },
    Jump(usize), Seek(f64), Set(AudioSettings), Repeat(Repeat),
    /// Nothing plays after this song.
    Last(bool),
    /// How fast episodes play. Songs always play as they are.
    Speed(f32),
    /// Whether to look for the singing, so it can be turned down.
    Sing(bool),
    /// Pick up where we were, after losing the device.
    Again,
}

/// What reaches the rest of the app.
#[derive(Debug, Clone)]
pub enum Event { Song(u64, f64), At(f64), Ended, Trouble(String), Unplayable(i64, String), Route(Route), Signal(i64, Signal), About(i64, About), /** Both sides are the same, so there's no telling the singing from the rest. */ Flat(bool) }

/// How a station's coming in. It's waiting when the sound's run out and it's hoping for more.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Signal { Off, Tuning, On, Waiting }

/// How the sound is getting out, for the line that says so.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Route { pub rate_in: u32, pub bits_in: Option<u32>, pub ch_in: usize, pub out: OutFormat, pub gain: f32 }

pub struct Block { pub age: u64, pub song: u64, pub at: f64, /** Seconds of the recording that go by in a second. */ pub speed: f64, pub fmt: OutFormat, pub data: Vec<f32>, /** The singing in it, left and right, if that's being looked for. */ pub voice: Vec<f32> }

#[derive(Default)]
pub struct Inner {
    /// What's been asked for, each with how often play or pause had been pressed by then.
    pub cmds: VecDeque<(u64, Cmd)>, pub blocks: VecDeque<Block>,
    pub pressed: u64,
    /// How much of the first block has gone, in samples, and how many frames wait in all.
    pub used: usize, pub queued: usize,
    /// Goes up with every jump, so blocks from before it can be told apart.
    pub age: u64,
    pub playing: bool, pub over: bool, pub quit: bool,
    /// The engine's doing something it was asked for, so nothing's over before that's done.
    pub busy: bool,
    /// The song the output last took from and how far into it that went, and what's being heard.
    pub taken: (u64, f64), pub heard: (u64, f64),
    /// Which item in the list each started song is.
    pub songs: HashMap<u64, (usize, i64)>,
    /// What stations called theirs.
    pub names: HashMap<u64, String>,
    /// When each of those began, in seconds since the station was called, and what finds its beats.
    pub bases: HashMap<u64, f64>, pub pulse: Option<Arc<Pulse>>,
    /// A station's on. What was waiting when it was paused is old news by the time it carries on.
    pub live: bool,
    pub settings: AudioSettings,
    /// Goes up when the device has to be opened afresh.
    pub rev: u64,
}
impl Inner {
    pub fn take(&mut self) {
        if let Some(b) = self.blocks.pop_front() { self.queued = self.queued.saturating_sub((b.data.len() - self.used) / b.fmt.ch); self.used = 0; }
    }
    fn clear(&mut self) { self.blocks.clear(); self.used = 0; self.queued = 0; }
    /// Leaves only the next few frames, and hands back the rest. With a song, nothing from any other song stays either.
    fn cut(&mut self, frames: usize, song: Option<u64>) -> Vec<f32> {
        let (mut left, mut used, mut kept, mut n, mut rest) = (frames, self.used, 0, 0, vec![]);
        for b in &mut self.blocks {
            if song.is_some_and(|s| s != b.song) { left = 0 }
            let keep = left.min((b.data.len() - used) / b.fmt.ch);
            left -= keep;
            rest.extend(b.data.drain(used + keep * b.fmt.ch..));
            b.voice.truncate((used / b.fmt.ch + keep) * 2);
            if keep > 0 { n += 1; kept += keep }
            used = 0;
        }
        self.blocks.truncate(n);
        if n == 0 { self.used = 0 }
        self.queued = kept;
        rest
    }
}

pub struct Shared { m: Mutex<Inner>, pub feed: Condvar, pub out: Condvar, pub volume: AtomicU32, /** How far it's turned down while someone's talking, on top of the volume, and whether that's done here instead of by Windows. */ pub dip: AtomicU32, pub room: AtomicBool, /** Someone's giving an order, so the music makes way. */ pub hark: AtomicBool, /** How much of the singing is left in, for karaoke. */ pub sing: AtomicU32, /** What finds it properly. */ pub choir: OnceLock<Arc<Choir>>, /** What mixes one song into the next. */ pub blend: OnceLock<Arc<Blend>>, pub scope: Scope }
impl Shared {
    pub fn new(settings: AudioSettings) -> Arc<Shared> {
        Arc::new(Shared { m: Mutex::new(Inner { settings, ..Default::default() }), feed: Condvar::new(), out: Condvar::new(), volume: AtomicU32::new(1f32.to_bits()), dip: AtomicU32::new(1f32.to_bits()), room: AtomicBool::new(false), hark: AtomicBool::new(false), sing: AtomicU32::new(1f32.to_bits()), choir: OnceLock::new(), blend: OnceLock::new(), scope: Scope::default() })
    }
    pub fn lock(&self) -> MutexGuard<'_, Inner> { self.m.lock().unwrap_or_else(|e| e.into_inner()) }
    pub fn send(&self, c: Cmd) { { let mut q = self.lock(); let n = q.pressed; q.cmds.push_back((n, c)); } self.feed.notify_one(); }
    /// Windows switched to another device. Only matters if we're following it.
    pub fn default_changed(&self) {
        let mut q = self.lock();
        if q.settings.device.is_none() { q.rev += 1; let n = q.pressed; q.cmds.push_back((n, Cmd::Again)); self.feed.notify_one(); }
    }
    /// How the station that's on goes around now, if that's known.
    pub fn beat(&self) -> Option<Beat> {
        let (p, base, at) = { let q = self.lock(); if !q.live || !q.playing { return None } (q.pulse.clone()?, *q.bases.get(&q.heard.0)?, q.heard.1) };
        p.at(base + at, base)
    }
    pub fn pause(&self) { self.lock().playing = false; self.out.notify_one(); self.feed.notify_one(); }
    pub fn play(&self, on: bool) {
        { let mut q = self.lock(); if on && !q.playing && q.live { q.age += 1; q.clear() } q.playing = on; q.pressed += 1; }
        self.out.notify_one(); self.feed.notify_one();
    }
}

pub type Pick = Box<dyn Fn(&AudioSettings, u32, usize) -> Result<OutFormat, String> + Send>;

pub struct Engine { pub sh: Arc<Shared> }
impl Engine {
    pub fn start(settings: AudioSettings, tell: Sender<Event>) -> Engine {
        let sh = Shared::new(settings);
        let (a, b, t) = (sh.clone(), sh.clone(), tell.clone());
        std::thread::Builder::new().name("decode".into()).spawn(move || Feeder::new(a, t, Box::new(output::pick)).run()).expect("thread");
        std::thread::Builder::new().name("output".into()).spawn(move || output::run(b, tell)).expect("thread");
        Engine { sh }
    }
}

/// Seconds decoded ahead, and how much is let through early while a longer stretch is still being gathered for a crossfade.
const AHEAD: f64 = 2.0;
const SOON: f64 = 0.4;
/// Seconds of finished sound left alone when what follows has to be made again, so there's always something to hear meanwhile.
const KEPT: f64 = 0.15;
/// Anything under this is silence: 60 dB down.
const HUSH: f32 = 0.001;
/// Frames over which a song slides into its own mix. What's in front of the overlap is longer than this at any rate.
const EASE: usize = 128;
/// This many files in a row that won't open means something bigger is wrong, such as a drive that's been unplugged.
const LOST: usize = 25;

/// Which song some sound belongs to, and how much of it has been sent on.
#[derive(Clone, Copy)]
struct Place { song: u64, album: i64, from: f64, sent: i64, fmt: OutFormat, speed: f64, /** Less than a frame that `from` is off by, and the song that's still heard at the start of this one. Only the singing has to know. */ odd: f64, over: Option<Over> }
/// The end of the last song in the start of this one, from its frame `first` on: `at` seconds into that song. `cross` is whether they're mixed.
#[derive(Clone, Copy)]
struct Over { song: u64, at: f64, first: i64, len: i64, cross: bool }
impl Place {
    fn at(&self) -> f64 { (self.from + self.sent as f64 / self.fmt.rate as f64 * self.speed).max(0.0) }
    /// Where frame `n` of it was in the song, to a fraction of a sample.
    fn exact(&self, n: i64) -> f64 { self.from + self.odd + n as f64 / self.fmt.rate as f64 * self.speed }
}

/// `hush` while waiting for the first sound. `skip` is how many frames to throw away first, which warm up the decoder. A station has no `src`.
/// `slow` is what makes an episode go faster or slower.
struct Now { src: Option<Source>, slow: Option<Stretch>, rate: u32, ch: usize, bits: Option<u32>, p: Place, gain: f32, secs: f64, hush: bool, skip: usize }
/// The end of the last song, fading out under the start of this one.
struct Under { data: Vec<f32>, done: usize }
enum Fail { File(String), Device(String) }
/// A station, in place of a song. There's no `air` while it's paused. `gather` is how many seconds of it to wait for before it's heard, and
/// None once it's running. `done` means it came to an end by itself.
struct Live { i: usize, id: i64, url: Arc<str>, air: Option<Air>, gather: Option<f64>, name: String, done: bool, /** Seconds of it that have been taken since it was called. */ clock: f64 }
/// Seconds to gather after a station has run dry, at least. Its connection isn't a good one.
const CAREFUL: f64 = 4.0;

pub struct Feeder {
    sh: Arc<Shared>, tell: Sender<Event>, pick: Pick, items: Vec<Item>, i: usize, now: Option<Now>, count: u64, age: u64, repeat: Repeat, last: bool,
    rate: Option<Rate>, known: Option<(u32, usize, OutFormat)>, set: AudioSettings, failed: usize,
    /// The song that just ended, until it's been joined to the next, and its last few seconds, kept back in case they have to be mixed.
    past: Option<Place>, hold: VecDeque<f32>, under: Option<Under>, live: Option<Live>,
    /// For karaoke: whether to look for the singing, what's looking, and what the window was last told about it.
    sing: bool, singer: Option<Singer>, flat: bool,
    /// Where the singing in the last few songs is, for the ones it's known for, and how much they've been turned up.
    /// Then the last of the singing that went out and what found it, so changing over can't click.
    sheets: HashMap<u64, (Arc<Path>, f32)>, edge: Option<(bool, [f32; 2])>,
    /// How often play or pause had been pressed when what's being done now was asked for.
    asked: Option<u64>,
    /// For mixing: which song and which one after it that was last thought about, and what was asked for. Then the song that's being mixed in, and
    /// until where in it, and whether the window still has to be told about its file.
    pair: Option<(u64, usize)>, wish: Option<Want>, mixed: Option<(u64, f64)>, quiet: bool,
    /// The frame of this song where a mix takes over.
    stop: Option<i64>,
}

impl Feeder {
    pub fn new(sh: Arc<Shared>, tell: Sender<Event>, pick: Pick) -> Feeder {
        let set = sh.lock().settings.clone();
        Feeder { sh, tell, pick, items: vec![], i: 0, now: None, count: 0, age: 0, repeat: Repeat::Off, last: false, rate: None, known: None, set, failed: 0, past: None, hold: VecDeque::new(), under: None, live: None, sing: false, singer: None, flat: false, sheets: HashMap::new(), edge: None, asked: None, pair: None, wish: None, mixed: None, quiet: false, stop: None }
    }

    pub fn run(mut self) {
        loop {
            let cmd = {
                let sh = self.sh.clone();
                let mut q = sh.lock();
                if std::mem::take(&mut q.busy) && q.over { sh.out.notify_one() }
                loop {
                    if q.quit { return }
                    if let Some(c) = q.cmds.pop_front() { q.busy = true; break Some(c) }
                    if let Some(l) = &self.live { if self.due(l, &q) { break None } }
                    else if let Some(n) = &self.now && ((q.queued as f64) < AHEAD * n.p.fmt.rate as f64 || self.hold.len() < self.back(n.p.fmt)) { break None }
                    q = sh.feed.wait(q).unwrap_or_else(|e| e.into_inner());
                }
            };
            match cmd { Some(c) => self.told(c), None => self.step() }
        }
    }
    pub fn told(&mut self, (n, c): (u64, Cmd)) { self.asked = Some(n); self.act(c); self.asked = None; }
    /// Starts playing, unless it was paused after this was asked for. Says whether it was playing already.
    fn go(&self) -> bool { let mut q = self.sh.lock(); let was = q.playing; q.playing |= self.asked.is_none_or(|n| n == q.pressed); was }

    pub fn act(&mut self, c: Cmd) {
        // Whatever it was, the next song may be another one now.
        self.pair = None;
        match c {
            Cmd::Queue { items, i, at: Some(at), play } => {
                self.items = items;
                if play && at == 0.0 { return self.start(i) }
                if play { self.go(); }
                self.jump(i, at);
            }
            // Neither a station nor an episode is on a list, so nothing comes before or after it.
            Cmd::Queue { at: None, .. } if self.live.is_some() || self.talk().is_some() => {}
            Cmd::Seek(_) if self.live.is_some() => {}
            Cmd::Queue { items, i, at: None, .. } => {
                let sh = self.sh.clone();
                let mut q = sh.lock();
                let song = q.taken.0;
                let id = q.songs.get(&song).map(|s| s.1);
                self.items = items;
                // The list may have been put together a moment before the next song began, so look a little further on too.
                let Some(k) = (i..self.items.len()).find(|&k| Some(self.items[k].id) == id) else { drop(q); return self.jump(i, 0.0) };
                q.songs.insert(song, (k, id.unwrap_or(0)));
                drop(q);
                if self.now.as_ref().is_some_and(|n| n.p.song == song) { self.i = k }
                self.remake(false);
            }
            Cmd::Jump(i) => self.start(i),
            Cmd::Seek(at) => { let i = self.here().map_or(self.i, |h| h.0); self.jump(i, at) }
            Cmd::Repeat(r) => { self.repeat = r; self.remake(false) }
            Cmd::Last(on) => { self.last = on; self.remake(false) }
            // The two seconds that are ready haven't been looked at. Leaving off needs nothing: it's all still there.
            Cmd::Sing(on) => if std::mem::replace(&mut self.sing, on) != on {
                if let Some(c) = self.sh.choir.get() { c.on(on) }
                self.sheets.clear();
                if on { self.flat = false; self.remake(true) }
            },
            Cmd::Speed(v) => if let Some(was) = self.talk() && was != v {
                for t in self.items.iter_mut().filter_map(|x| x.talk.as_mut()) { *t = v }
                // Two seconds are ready at the old speed, so it's made again from here. Not if it's already played to the end.
                if !self.sh.lock().over && let Some((i, at)) = self.here() { self.jump(i, at) }
            },
            Cmd::Set(s) => {
                let was = std::mem::replace(&mut self.set, s.clone());
                let device = (&was.device, was.mode, was.timing, was.buffer_ms, was.rate) != (&s.device, s.mode, s.timing, s.buffer_ms, s.rate);
                let loud = (was.level, was.preamp, was.no_clip, was.unknown) != (s.level, s.preamp, s.no_clip, s.unknown);
                {
                    let mut q = self.sh.lock();
                    q.settings = s;
                    // Emptied at once, so the device isn't opened again for sound that's about to be thrown away.
                    if device { self.known = None; q.rev += 1; q.age += 1; q.clear() }
                }
                // A station goes on where it was, without calling again.
                if self.live.is_some() {
                    if device { (self.now, self.rate, self.singer) = (None, None, None); self.age = self.sh.lock().age }
                    let gain = self.loud(None);
                    if let Some(n) = &mut self.now { n.gain = gain }
                    return;
                }
                // Everything else is either done on the way out, or matters only where this song meets the next.
                if (device || loud) && let Some((i, at)) = self.here() { self.jump(i, at) }
            }
            Cmd::Again if self.live.is_some() => (self.known, self.now, self.rate) = (None, None, None),
            Cmd::Again => { self.known = None; if let Some((i, at)) = self.here() { self.jump(i, at) } }
        }
    }

    /// The speed of the episode that's on, or None for songs and stations.
    fn talk(&self) -> Option<f32> { self.items.get(self.i).filter(|_| self.live.is_none()).and_then(|x| x.talk) }

    /// Which item the sound has got to, and where in it.
    fn here(&self) -> Option<(usize, f64)> {
        let q = self.sh.lock();
        if let Some(s) = q.songs.get(&q.taken.0) { return Some((s.0, q.taken.1)) }
        drop(q);
        (!self.items.is_empty()).then(|| (self.i, self.now.as_ref().map_or(0.0, |n| n.p.at())))
    }

    fn forget(&mut self) { (self.rate, self.now, self.past, self.under, self.singer, self.edge, self.failed) = (None, None, None, None, None, None, 0); self.hold.clear() }

    fn jump(&mut self, i: usize, at: f64) {
        { let mut q = self.sh.lock(); q.age += 1; self.age = q.age; q.clear(); q.over = false; }
        self.forget();
        let url = self.items.get(i).and_then(|x| x.live.clone());
        self.sh.lock().live = url.is_some();
        self.live = url.map(|url| Live { i, id: self.items[i].id, url, air: None, gather: None, name: String::new(), done: false, clock: 0.0 });
        if self.live.is_some() { return }
        if i >= self.items.len() { return self.end() }
        self.i = i;
        if !self.open(at) { self.follow() }
        // So a pause straight after a jump, or a look at the position, already knows where we are.
        if let Some(n) = &self.now { let mut q = self.sh.lock(); q.heard = (n.p.song, at); q.taken = q.heard }
    }

    /// Plays a song from its start. If skipping should crossfade, the one that's on runs into it.
    fn start(&mut self, i: usize) {
        let was = self.go();
        if !(was && self.set.cross_skip && self.fades() && self.slip(i)) { self.jump(i, 0.0) }
    }
    fn slip(&mut self, i: usize) -> bool {
        let Some(it) = self.items.get(i).cloned() else { return false };
        let Ok(mut n) = self.make(i, &it, 0.0) else { return false };
        let f = n.p.fmt;
        let (mut old, was) = {
            let mut q = self.sh.lock();
            if q.blocks.is_empty() || q.blocks.iter().any(|b| b.fmt != f || b.age != self.age) { return false }
            q.over = false;
            let old = q.cut((KEPT * f.rate as f64) as usize, None);
            (old, q.blocks.back().map(|b| (b.song, b.at + (b.data.len() / f.ch) as f64 / f.rate as f64 * b.speed)))
        };
        if let Some(s) = &self.singer { old.extend(s.wait.iter().flat_map(|b| &b.data)) }
        old.extend(self.hold.iter());
        self.forget();
        self.live = None;
        { let mut q = self.sh.lock(); q.live = false; q.pulse = None; }
        // Shorter than between songs: you've asked for the next one now.
        old.truncate((self.set.cross.min(3.0) as f64 * f.rate as f64) as usize * f.ch);
        n.p.over = was.map(|(song, at)| Over { song, at, first: 0, len: (old.len() / f.ch) as i64, cross: true });
        self.under = Some(Under { data: old, done: 0 });
        self.i = i;
        self.begin(n, it.id);
        true
    }

    /// What comes after the song that's on has changed, and some of it may have been made already. Takes that back and carries on from
    /// exactly where the sound had got to. With `all`, the rest of this song is made again too.
    fn remake(&mut self, all: bool) {
        let at = {
            let sh = self.sh.clone();
            let mut q = sh.lock();
            let song = q.taken.0;
            if self.live.is_some() || self.talk().is_some() || self.items.is_empty() || !all && self.now.as_ref().is_some_and(|n| n.p.song == song) { return }
            // Nothing's left to make again, or the end of the last song is still fading out under this one.
            if all && (q.over && q.blocks.is_empty() || self.mixed.is_some_and(|m| m.0 == song && q.taken.1 < m.1) || self.fades() && q.taken.1 < self.set.cross as f64) { return }
            let Some(&(i, _)) = q.songs.get(&song) else { return };
            self.i = i;
            let keep = q.blocks.front().map_or(0, |b| (KEPT * b.fmt.rate as f64) as usize);
            q.cut(keep, Some(song));
            q.over = false;
            q.blocks.back().map_or(q.taken.1, |b| b.at + (b.data.len() / b.fmt.ch) as f64 / b.fmt.rate as f64 * b.speed)
        };
        self.forget();
        let from = (at - 0.1).max(0.0);
        if !self.open(from) { return self.follow() }
        if let Some(n) = &mut self.now {
            n.hush = false;
            n.skip = ((at - from) * n.p.fmt.rate as f64).round() as usize;
            n.p.odd += n.p.from + n.skip as f64 / n.p.fmt.rate as f64 - at;
            n.p.from = at;
        }
    }

    fn end(&mut self) { self.now = None; self.sung(); self.sh.lock().over = true; self.sh.out.notify_one(); }

    /// Which item comes after this one.
    fn after(&self) -> Option<usize> {
        match self.repeat {
            _ if self.last || self.talk().is_some() => None,
            Repeat::One => Some(self.i),
            _ if self.i + 1 < self.items.len() => Some(self.i + 1),
            Repeat::All if !self.items.is_empty() => Some(0),
            _ => None,
        }
    }
    /// On to whatever comes after this song.
    fn follow(&mut self) {
        loop {
            if self.failed >= LOST {
                self.sh.pause();
                let _ = self.tell.send(Event::Trouble(format!("{LOST} songs in a row wouldn’t open. Is the drive they’re on connected?")));
                return;
            }
            let next = match self.repeat {
                _ if self.failed >= self.items.len().max(1) => None,
                Repeat::One if self.failed > 0 => None,
                _ => self.after(),
            };
            let Some(k) = next else { return self.finish() };
            self.i = k;
            if self.open(0.0) { return }
        }
    }

    /// The last few samples still inside the converter.
    fn flush(&mut self) { if let Some(r) = self.rate.take() && let Ok(d) = r.finish() { self.hold.extend(d) } }

    fn finish(&mut self) {
        if let Some(mut p) = self.past.take() { self.flush(); let d = std::mem::take(&mut self.hold).into(); self.put(&mut p, d) }
        self.end()
    }

    /// False if the file won't open. A device that won't is reported here, and stops everything.
    fn open(&mut self, at: f64) -> bool {
        let it = self.items[self.i].clone();
        match self.make(self.i, &it, at) {
            Ok(n) => { self.begin(n, it.id); true }
            Err(Fail::File(e)) => { self.failed += 1; let _ = self.tell.send(Event::Unplayable(it.id, e)); false }
            Err(Fail::Device(e)) => { self.sh.pause(); let _ = self.tell.send(Event::Trouble(e)); true }
        }
    }

    fn make(&mut self, i: usize, it: &Item, at: f64) -> Result<Now, Fail> {
        let src = Source::open(&it.path).and_then(|mut s| { if at > 0.0 { s.seek(at)? } Ok(s) }).map_err(Fail::File)?;
        let fmt = self.shape(src.rate, src.ch).map_err(Fail::Device)?;
        let gain = self.gain(i, it);
        // It starts at the nearest sample there is.
        let odd = (at * src.rate as f64).round() / src.rate as f64 - at;
        self.count += 1;
        // Close enough to its own speed is left exactly as it is.
        let speed = it.talk.map_or(1.0, |v| v.clamp(0.25, 4.0));
        let slow = ((speed - 1.0).abs() > 0.001).then(|| Stretch::new(src.rate, fmt.ch, speed));
        let speed = slow.as_ref().map_or(1.0, |s| s.speed);
        Ok(Now { rate: src.rate, ch: src.ch, bits: src.bits, src: Some(src), slow, p: Place { song: self.count, album: it.album, from: at, sent: 0, fmt, speed, odd, over: None }, gain, secs: it.secs, hush: self.set.trim && at == 0.0 && it.talk.is_none(), skip: 0 })
    }

    /// How much a song's turned up or down.
    fn gain(&self, i: usize, it: &Item) -> f32 {
        let s = &self.set;
        let beside = |k: Option<usize>| k.and_then(|k| self.items.get(k)).is_some_and(|x| x.album == it.album && x.id != it.id);
        let album = s.level == Level::Album || s.level == Level::Smart && (beside(i.checked_sub(1)) || beside(Some(i + 1)));
        let (g, peak) = if album { (it.album_gain.or(it.gain), it.album_peak.or(it.peak)) } else { (it.gain.or(it.album_gain), it.peak) };
        let gain = self.loud(g);
        if s.no_clip && s.level != Level::Off { gain.min(1.0 / peak.unwrap_or(1.0).max(1e-3)) } else { gain }
    }
    /// What the device wants sound like this to be turned into.
    fn shape(&mut self, rate: u32, ch: usize) -> Result<OutFormat, String> {
        if let Some((r, c, f)) = self.known && (r, c) == (rate, ch) { return Ok(f) }
        let f = (self.pick)(&self.set, rate, ch)?;
        self.known = Some((rate, ch, f));
        Ok(f)
    }
    /// How much to turn something up or down to even it out.
    fn loud(&self, known: Option<f32>) -> f32 { let s = &self.set; if s.level == Level::Off { 1.0 } else { 10f32.powf((known.unwrap_or(s.unknown) + s.preamp) / 20.0) } }

    fn begin(&mut self, mut n: Now, id: i64) {
        self.join(&mut n);
        self.enter(n, id);
    }
    fn enter(&mut self, n: Now, id: i64) {
        self.sheet(&n);
        { let mut q = self.sh.lock(); q.songs.retain(|k, _| k + 8 > n.p.song); q.songs.insert(n.p.song, (self.i, id)); }
        // While a mix is on, the last song's file is still the one that's heard first.
        self.quiet = self.mixed.is_some_and(|m| m.0 == n.p.song);
        if !self.quiet { self.route(&n) }
        self.now = Some(n);
    }

    fn route(&self, n: &Now) { let _ = self.tell.send(Event::Route(Route { rate_in: n.rate, bits_in: n.bits, ch_in: n.ch, out: n.p.fmt, gain: 20.0 * n.gain.log10() })); }

    /// Seconds kept back from the end of what's been decoded.
    fn back(&self, f: OutFormat) -> usize {
        if self.talk().is_some() { return 0 }
        let cross = if self.fades() { self.set.cross.clamp(0.0, 15.0) } else { 0.0 };
        (cross.max(if self.set.trim { 6.0 } else { 0.0 }) as f64 * f.rate as f64) as usize * f.ch
    }

    /// Where one song meets the next: straight on, faded into each other, or with a pause. Albums stay the way they were made.
    fn join(&mut self, n: &mut Now) {
        let Some(mut p) = self.past.take() else { return };
        let (f, s) = (p.fmt, self.set.clone());
        let (fits, album) = (f == n.p.fmt, p.album == n.p.album);
        let (cross, gap, trim) = (fits && self.fades() && (!album || s.cross_album), s.between == Between::Gap && !album, s.trim && !album);
        // The converter only carries on into the next song if that's just like this one.
        if cross || gap || trim || !fits || self.rate.as_ref().is_some_and(|r| r.from != n.rate) { self.flush() }
        if trim { let n = self.hold.iter().rposition(|s| s.abs() >= HUSH).map_or(0, |k| k / f.ch + 1); self.hold.truncate(n * f.ch) } else { n.hush = false }
        if cross {
            // A short song isn't all fade.
            let secs = if n.secs > 0.0 { (n.secs / 2.0).min(s.cross as f64) } else { s.cross as f64 };
            let end = self.hold.split_off(self.hold.len().saturating_sub((secs * f.rate as f64) as usize * f.ch));
            n.p.over = Some(Over { song: p.song, at: p.exact(p.sent + (self.hold.len() / f.ch) as i64), first: 0, len: (end.len() / f.ch) as i64, cross: true });
            self.under = (!end.is_empty()).then(|| Under { data: end.into(), done: 0 });
        }
        let d = std::mem::take(&mut self.hold).into();
        self.put(&mut p, d);
        if gap { self.put(&mut p, vec![0.0; (s.gap.clamp(0.0, 10.0) as f64 * f.rate as f64) as usize * f.ch]) }
        // What's still inside the converter belongs to the last song, and comes out first.
        if let Some(r) = &self.rate {
            (n.p.sent, n.p.odd) = (-r.owed(), -r.odd() / f.rate as f64);
            n.p.over = Some(Over { song: p.song, at: p.exact(p.sent), first: n.p.sent, len: r.owed(), cross: false });
        }
    }

    /// Decodes one more piece.
    pub fn step(&mut self) {
        if self.live.is_some() { return self.listen() }
        let Some(mut n) = self.now.take() else { return };
        if std::mem::take(&mut self.quiet) { self.route(&n) }
        let stop = self.meet(&n);
        if let Some((s, b)) = &stop && *s == n.p.sent && self.hold.len() >= EASE * n.p.fmt.ch && self.cross(&mut n, b) { return }
        self.stop = stop.map(|s| s.0).filter(|s| *s > n.p.sent);
        let Some(src) = &mut n.src else { return };
        match src.next() {
            Ok(Some(v)) => { self.failed = 0; if self.pass(&mut n, v) { self.now = Some(n) } }
            Ok(None) => { if let Some(s) = n.slow.take() && !self.send(&mut n, s.finish()) { return } self.past = Some(n.p); self.follow() }
            Err(e) => { let _ = self.tell.send(Event::Unplayable(self.items[self.i].id, e)); self.failed += 1; self.past = Some(n.p); self.follow() }
        }
    }

    /// Turns a decoded piece into what the device takes, and sends it on.
    fn pass(&mut self, n: &mut Now, mut v: Vec<f32>) -> bool {
        let (ch, fmt) = (n.ch, n.p.fmt);
        if n.hush {
            let quiet = v.iter().position(|s| s.abs() >= HUSH).map_or(v.len() / ch, |k| k / ch);
            n.p.from += quiet as f64 / n.rate as f64;
            n.hush = quiet == v.len() / ch && n.p.from < 30.0;
            v.drain(..quiet * ch);
            if v.is_empty() { return true }
        }
        if n.gain != 1.0 { for s in &mut v { *s *= n.gain } }
        v = remix(v, ch, fmt.ch);
        if let Some(s) = &mut n.slow { v = s.push(&v) }
        self.send(n, v)
    }

    /// The second half of that: from the song's own rate to the device's, and into the queue.
    fn send(&mut self, n: &mut Now, mut v: Vec<f32>) -> bool {
        let fmt = n.p.fmt;
        if n.rate != fmt.rate {
            if self.rate.is_none() {
                match Rate::new(n.rate, fmt.rate, fmt.ch) { Ok(r) => self.rate = Some(r), Err(e) => { self.sh.pause(); let _ = self.tell.send(Event::Trouble(e)); return false } }
            }
            if let Some(r) = self.rate.as_mut() { v = r.push(&v).unwrap_or_default() }
        }
        if n.skip > 0 { let k = n.skip.min(v.len() / fmt.ch); v.drain(..k * fmt.ch); n.skip -= k }
        if let Some(u) = &mut self.under {
            // Both at equal power, so the loudness holds steady through the middle.
            let len = u.data.len() / fmt.ch;
            for f in v.chunks_exact_mut(fmt.ch).take(len - u.done) {
                let (up, down) = ((u.done as f32 + 0.5) / len as f32 * std::f32::consts::FRAC_PI_2).sin_cos();
                for (s, old) in f.iter_mut().zip(&u.data[u.done * fmt.ch..]) { *s = *s * up + old * down }
                u.done += 1;
            }
            if u.done >= len { self.under = None }
        }
        let back = if n.src.is_some() { self.back(fmt) } else { 0 };
        if back == 0 && self.hold.is_empty() { self.put(&mut n.p, v); return true }
        self.hold.extend(v);
        let short = (self.sh.lock().queued as f64) < SOON * fmt.rate as f64;
        let ready = if short { self.hold.len() } else { self.hold.len().saturating_sub(back) };
        // Nothing goes out past the place where a mix takes over.
        let ready = self.stop.map_or(ready, |s| ready.min((s - n.p.sent).max(0) as usize * fmt.ch));
        let d = self.hold.drain(..ready).collect();
        self.put(&mut n.p, d);
        true
    }

    // ---- mixing
    /// Whether the end of a song is kept back for a crossfade. A mix that can't be done becomes one.
    fn fades(&self) -> bool { matches!(self.set.between, Between::Cross | Between::Mix) }
    /// Where in this song a mix takes over, if there is one and it isn't too late for it. Asks for one if that hasn't been done.
    fn meet(&mut self, n: &Now) -> Option<(i64, Arc<Bridge>)> {
        let blend = self.sh.blend.get()?.clone();
        // Songs of the same album stay the way they were made.
        let next = if self.set.between == Between::Mix { self.after() } else { None }.filter(|k| *k != self.i && (self.set.cross_album || self.items[*k].album != n.p.album));
        let Some(k) = next else { if self.wish.take().is_some() { blend.want(None) } self.pair = None; return None };
        if self.pair != Some((n.p.song, k)) {
            self.pair = Some((n.p.song, k));
            let (a, b) = (End::of(&self.items[self.i], n.gain), End::of(&self.items[k], self.gain(k, &self.items[k])));
            let able = self.sh.choir.get().is_some_and(|c| c.able());
            // Without the model, karaoke makes its guess from the mix itself.
            let mut w = Want { a, b, out: n.p.fmt, length: self.set.mix, hand: self.set.hand && able, sing: self.sing && able };
            // One that was made for karaoke is the same mix, so it still does when that's switched off.
            if !self.sing && able { w.sing = true; if blend.ready().is_none_or(|b| b.want != w) { w.sing = false } }
            self.wish = (w.b.id != w.a.id && self.items[k].live.is_none()).then_some(w);
            blend.want(self.wish.clone());
        }
        let b = blend.ready().filter(|b| Some(&b.want) == self.wish.as_ref())?;
        let at = ((b.from - n.p.from - n.p.odd) * n.p.fmt.rate as f64).round() as i64;
        (at >= n.p.sent && n.skip == 0 && !n.hush && self.under.is_none()).then_some((at, b))
    }
    /// Puts the mix in, and goes on with the next song from where it ends. False if that one won't open, or comes out differently.
    fn cross(&mut self, n: &mut Now, b: &Bridge) -> bool {
        let Some((_, k)) = self.pair else { return false };
        let (it, at, f) = (self.items[k].clone(), (b.to - 0.1).max(0.0), n.p.fmt);
        let made = self.make(k, &it, at);
        let Some(mut m) = made.ok().filter(|m| m.p.fmt == f) else { self.wish = None; return false };
        (m.hush, m.skip) = (false, ((b.to - at) * f.rate as f64).round() as usize);
        m.p.odd += m.p.from + m.skip as f64 / f.rate as f64 - b.to;
        m.p.from = b.to;
        let mut data = b.data.clone();
        // It's the same sound on both sides, give or take part of a sample.
        for (i, (new, old)) in data.iter_mut().zip(self.hold.iter()).take(EASE * f.ch).enumerate() { let x = ((i / f.ch) as f32 + 0.5) / EASE as f32; if new != old { *new = old * (1.0 - x) + *new * x } }
        let rest = data.split_off(b.lead * f.ch);
        self.put(&mut n.p, data);
        self.hold.clear();
        (self.rate, self.past, self.stop) = (None, None, None);
        self.i = k;
        let song = m.p.song;
        self.mixed = Some((song, b.to));
        self.enter(m, it.id);
        let ends = b.marks.iter().skip(1).map(|m| (m.0 - b.lead) * f.ch).chain([rest.len()]);
        let mut from = 0;
        let look = self.sing && f.ch >= 2;
        let voice: &[f32] = if look { &b.voice } else { &[] };
        let l: Vec<Block> = b.marks.iter().zip(ends).map(|(&(_, at, speed), to)| { let (data, voice) = (rest[from..to].to_vec(), voice.get(from / f.ch * 2..to / f.ch * 2).unwrap_or_default().to_vec()); from = to; Block { age: self.age, song, at, speed, fmt: f, data, voice } }).filter(|b| !b.data.is_empty()).collect();
        if !look { self.queue(l) }
        else if voice.is_empty() { for b in l { self.guess(b) } }
        else { self.sure(l) }
        true
    }

    // ---- stations
    /// Whether the station needs seeing to: there's something new, it's run dry, or it was paused or carried on.
    fn due(&self, l: &Live, q: &Inner) -> bool {
        let Some(a) = &l.air else { return q.playing != l.done };
        if !q.playing || q.age != self.age { return true }
        if let Some(secs) = l.gather { return a.ready(secs) }
        if a.empty() { return q.queued == 0 }
        self.now.as_ref().is_none_or(|n| (q.queued as f64) < AHEAD * n.p.fmt.rate as f64)
    }
    fn signal(&self, l: &Live, s: Signal) { let _ = self.tell.send(Event::Signal(l.id, s)); }

    /// Does the next thing for a station.
    fn listen(&mut self) {
        let Some(mut l) = self.live.take() else { return };
        let (playing, same) = { let q = self.sh.lock(); (q.playing, q.age == self.age) };
        let Some(a) = l.air.as_ref().filter(|_| playing && same) else {
            // Pausing hangs up, and carrying on calls again: what comes next is live, not what you missed.
            if playing && !l.done { self.call(&mut l) } else if !playing { l.done = false; if l.air.take().is_some() { self.now = None; self.signal(&l, Signal::Off) } }
            self.live = Some(l);
            return;
        };
        match a.take() {
            None => if l.gather.is_none() { l.gather = Some(CAREFUL.max(self.set.radio as f64)); self.signal(&l, Signal::Waiting) },
            Some(Piece::About(b)) => { let _ = self.tell.send(Event::About(l.id, b)); }
            Some(Piece::Name(s)) => {
                // Stopping after this song works here too, if the station says when one ends.
                let ends = self.last && self.now.is_some() && !l.name.is_empty();
                l.name = s;
                if ends { l.air = None; l.done = true; self.signal(&l, Signal::Off); self.end() }
                else if let Some(n) = &mut self.now { self.count += 1; n.p = Place { song: self.count, from: 0.0, sent: 0, ..n.p }; self.name(&l, 0.0) }
            }
            Some(Piece::Sound { rate, ch, data }) => {
                if l.gather.take().is_some() { self.signal(&l, Signal::On) }
                let secs = (data.len() / ch) as f64 / rate as f64;
                if !self.hear(&l, rate, ch, data) { l.air = None }
                l.clock += secs;
            }
            Some(Piece::Over(r)) => {
                l.air = None;
                self.signal(&l, Signal::Off);
                match r { Ok(()) => { l.done = true; self.end() } Err(e) => { self.now = None; self.sh.pause(); let _ = self.tell.send(Event::Trouble(e)); } }
            }
        }
        self.live = Some(l);
    }
    fn call(&mut self, l: &mut Live) {
        { let mut q = self.sh.lock(); q.age += 1; self.age = q.age; q.clear(); q.over = false; }
        self.forget();
        l.name.clear();
        l.clock = 0.0;
        l.gather = Some(self.set.radio.clamp(0.2, 10.0) as f64);
        let sh = self.sh.clone();
        // Taking the lock first means this can't slip in between the feeder looking and falling asleep.
        l.air = Some(Air::tune(&l.url, move || { drop(sh.lock()); sh.feed.notify_one(); }));
        { let mut q = self.sh.lock(); q.bases.clear(); q.pulse = l.air.as_ref().map(|a| a.pulse()); }
        self.signal(l, Signal::Tuning);
    }
    /// Every song a station names gets a number of its own, so its name shows up when it's heard and not when it arrives.
    fn name(&self, l: &Live, from: f64) {
        // What's still inside the converter is heard under the new name.
        let base = l.clock - from - self.rate.as_ref().map_or(0.0, |r| r.owed() as f64 / r.to as f64);
        let (mut q, song) = (self.sh.lock(), self.count);
        q.songs.retain(|k, _| k + 8 > song); q.names.retain(|k, _| k + 8 > song);
        q.songs.insert(song, (l.i, l.id)); q.names.insert(song, l.name.clone());
        q.bases.retain(|k, _| k + 8 > song); q.bases.insert(song, base);
    }
    fn hear(&mut self, l: &Live, rate: u32, ch: usize, data: Vec<f32>) -> bool {
        let mut n = match self.now.take() {
            Some(n) if (n.rate, n.ch) == (rate, ch) => n,
            was => {
                let fmt = match self.shape(rate, ch) { Ok(f) => f, Err(e) => { self.sh.pause(); let _ = self.tell.send(Event::Trouble(e)); return false } };
                self.rate = None;
                self.count += 1;
                let n = Now { src: None, slow: None, rate, ch, bits: None, p: Place { song: self.count, album: 0, from: was.map_or(0.0, |n| n.p.at()), sent: 0, fmt, speed: 1.0, odd: 0.0, over: None }, gain: self.loud(None), secs: 0.0, hush: false, skip: 0 };
                self.name(l, n.p.from);
                self.route(&n);
                n
            }
        };
        let fine = self.pass(&mut n, data);
        if fine { self.now = Some(n) }
        fine
    }

    fn put(&mut self, p: &mut Place, data: Vec<f32>) {
        let n = data.len() / p.fmt.ch;
        if n == 0 { return }
        let look = self.sing && p.fmt.ch >= 2 && self.talk().is_none();
        let known = if look { self.known(p, n) } else { None };
        let mut b = Block { age: self.age, song: p.song, at: p.at(), speed: p.speed, fmt: p.fmt, data, voice: vec![] };
        p.sent += n as i64;
        if let Some(v) = known {
            b.voice = v;
            return self.sure(vec![b]);
        }
        if self.singer.as_ref().is_some_and(|s| !look || s.fmt != p.fmt) { self.sung() }
        if !look { return self.queue([b]) }
        self.guess(b)
    }
    /// Sends on sound whose singing is known.
    fn sure(&mut self, l: Vec<Block>) {
        self.sung();
        if std::mem::take(&mut self.flat) { let _ = self.tell.send(Event::Flat(false)); }
        self.out(l, true)
    }
    /// Has the singing in some sound guessed, and sends on what's ready.
    fn guess(&mut self, b: Block) {
        let f = b.fmt;
        let s = self.singer.get_or_insert_with(|| Singer { voice: Voice::new(f.rate), fmt: f, wait: VecDeque::new(), found: VecDeque::new() });
        let ready = s.push(b);
        if s.voice.flat() != self.flat { self.flat = s.voice.flat(); let _ = self.tell.send(Event::Flat(self.flat)); }
        self.out(ready, false)
    }
    /// Has the singing found in the song that's starting, and in the one after it.
    fn sheet(&mut self, n: &Now) {
        if !self.sing || n.src.is_none() || self.talk().is_some() { return }
        let Some(c) = self.sh.choir.get().filter(|c| c.able()) else { return };
        // Left and right are all it knows. More than that only fits once it's been mixed down.
        let fits = n.ch <= 2 || n.p.fmt.ch == 2;
        let Some(it) = self.items.get(self.i) else { return };
        let next = match self.repeat { Repeat::One => None, _ if self.last => None, Repeat::All if self.i + 1 >= self.items.len() => self.items.first(), _ => self.items.get(self.i + 1) };
        let l: Vec<_> = [fits.then(|| (it.path.clone(), n.p.from)), next.filter(|x| x.live.is_none() && x.talk.is_none()).map(|x| (x.path.clone(), 0.0))].into_iter().flatten().collect();
        c.ask(&l);
        self.sheets.retain(|k, _| k + 4 > n.p.song);
        if fits && let Some(f) = c.file(&it.path) { self.sheets.insert(n.p.song, (f.into(), n.gain)); }
    }
    /// The singing in the next `n` frames, if it's been found: in this song, and in whatever's left of the last one.
    fn known(&self, p: &Place, n: usize) -> Option<Vec<f32>> {
        let (c, r) = (self.sh.choir.get()?, p.fmt.rate);
        let (f, gain) = self.sheets.get(&p.song)?;
        let mut v = c.sung(f, p.exact(p.sent), n, r)?;
        for s in &mut v { *s *= gain }
        let Some(o) = p.over.filter(|o| p.sent < o.first + o.len) else { return Some(v) };
        let done = p.sent - o.first;
        let old = self.sheets.get(&o.song).and_then(|(f, g)| Some((c.sung(f, o.at + done as f64 / r as f64, n, r)?, *g)));
        for (i, s) in v.chunks_exact_mut(2).enumerate().take((o.len - done) as usize) {
            // The same curves the songs themselves are mixed with.
            let (up, down) = if o.cross { (((done + i as i64) as f32 + 0.5) / o.len as f32 * std::f32::consts::FRAC_PI_2).sin_cos() } else { (0.0, 1.0) };
            for (c, s) in s.iter_mut().enumerate() { *s = *s * up + old.as_ref().map_or(0.0, |(v, g)| v[i * 2 + c] * g * down) }
        }
        Some(v)
    }
    /// Queues sound whose singing has been found. Where something else starts finding it, the two are eased together.
    fn out(&mut self, mut l: Vec<Block>, sure: bool) {
        const EASE: usize = 400;
        for b in &mut l {
            let n = b.voice.len();
            if n < 2 { continue }
            if let Some((was, e)) = self.edge && was != sure {
                let d = [e[0] - b.voice[0], e[1] - b.voice[1]];
                for (i, f) in b.voice.chunks_exact_mut(2).take(EASE).enumerate() { let k = 1.0 - i as f32 / EASE as f32; f[0] += d[0] * k; f[1] += d[1] * k }
            }
            self.edge = Some((sure, [b.voice[n - 2], b.voice[n - 1]]));
        }
        self.queue(l)
    }
    /// Lets go of what's still waiting to have its singing found.
    fn sung(&mut self) { if let Some(s) = self.singer.take() { let l = s.finish(); self.out(l, false) } }
    fn queue(&self, l: impl IntoIterator<Item = Block>) {
        let mut q = self.sh.lock();
        for b in l { q.queued += b.data.len() / b.fmt.ch; q.blocks.push_back(b) }
        if q.playing { self.sh.out.notify_one() }
    }
}

/// Finds the singing in what goes by. That takes a look a little further ahead, so blocks wait here for theirs.
struct Singer { voice: Voice, fmt: OutFormat, wait: VecDeque<Block>, found: VecDeque<f32> }
impl Singer {
    fn push(&mut self, b: Block) -> Vec<Block> {
        if self.wait.back().is_some_and(|w| w.song != b.song) { self.voice.fresh() }
        let two: Vec<f32> = b.data.chunks_exact(b.fmt.ch).flat_map(|f| [f[0], f[1]]).collect();
        self.found.extend(self.voice.push(&two));
        self.wait.push_back(b);
        self.ready()
    }
    fn ready(&mut self) -> Vec<Block> {
        let mut out = vec![];
        while let Some(n) = self.wait.front().map(|b| b.data.len() / b.fmt.ch) && self.found.len() >= n && let Some(mut b) = self.wait.pop_front() { b.voice = self.found.drain(..n).flat_map(|s| [s, s]).collect(); out.push(b) }
        out
    }
    fn finish(mut self) -> Vec<Block> {
        let rest = std::mem::replace(&mut self.voice, Voice::new(self.fmt.rate)).finish();
        self.found.extend(rest);
        self.ready()
    }
}
