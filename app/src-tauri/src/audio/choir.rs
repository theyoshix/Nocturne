//! Karaoke done properly: Kimberley Jensen's Kim Vocal 2 listens to a song and works out what's being sung, so just that can be taken out.
//!
//! None of it runs while karaoke is off. When it's on, the listening is done by a second copy of this program (`helper`), so all the memory
//! it needs goes back to Windows the moment karaoke is switched off. The helper starts where the song has got to, stays ahead of it, and
//! writes the singing it finds to a file for each song, which is there at once the next time. The player reads it from there (`Choir::sung`),
//! and until there's something to read, `voice` does what it can.
//!
//! Lunaris sings along on stage, and for that it's enough to know when somebody's singing, how loud, and how far their mouth's open: one byte
//! for every 40 ms (`lips`). The helper goes through a song once while she's on stage, leaves again, and nothing it heard is kept but that.
use super::{decode::Source, format::{Rate, remix}};
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex, num_complex::Complex};
use rten::{Model, ModelOptions, OpRegistry, RunOptions, ThreadPool, op_types as ops};
use rten_tensor::{NdTensor, prelude::*};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{collections::{BTreeSet, HashMap}, fs::{self, File, OpenOptions}, io::{BufRead, BufReader, Read, Seek, SeekFrom, Write}, os::windows::process::CommandExt, path::{Path, PathBuf}, process::{Child, ChildStdin, Command, Stdio}, sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock}, time::{Duration, SystemTime}};

type Res<T> = Result<T, String>;
fn say(e: impl std::fmt::Display) -> String { e.to_string() }

// ---- the model
const URL: &str = "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/Kim_Vocal_2.onnx";
pub const SIZE: u64 = 66_759_214;
const SUM: &str = "ce74ef3b6a6024ce44211a07be9cf8bc6d87728cc852a68ab34eb8e58cde9c8b";
/// What starts the helper, in place of the player.
const ARG: &str = "--karaoke";
/// The same for only a part of one song, which it hands over and is gone.
const PART: &str = "--singing";

/// It was taught at this rate, in pieces of this many frames, seen through windows of `N` that are `HOP` apart.
const RATE: u32 = 44100;
const N: usize = 7680;
const HOP: usize = 1024;
const TIMES: usize = 256;
const TONES: usize = 3072;
const PIECE: usize = HOP * (TIMES - 1);
/// The ends of a piece aren't any good, and neighbors fade into each other over `OVER`.
const TRIM: usize = N / 2;
const GOOD: usize = PIECE - 2 * TRIM;
const OVER: usize = GOOD / 8;
const STEP: usize = GOOD - OVER;
/// What comes out is this much too quiet.
const LIFT: f32 = 1.009;
/// Frames to a byte of `lips`. There's a whole number of those in a piece.
const SLOT: usize = 1760;
/// Nobody's listened to this bit yet.
const UNHEARD: u8 = 0xff;

/// How the mouth of whoever's singing goes: in every byte five bits for how loud they are, in steps of 1.75 dB, and three for how open the
/// vowel is. An open one is strong between 550 and 1200 Hz, a closed one only below that.
fn lips(v: &[f32]) -> Vec<u8> {
    const W: usize = 2048;
    let fft = RealFftPlanner::new().plan_fft_forward(W);
    let (mut a, mut z) = (fft.make_input_vec(), fft.make_output_vec());
    let n = v.len() / 2;
    (0..n.div_ceil(SLOT)).map(|k| {
        let slot = &v[k * SLOT * 2..((k + 1) * SLOT).min(n) * 2];
        let loud = 10.0 * (slot.iter().map(|s| s * s).sum::<f32>() / slot.len().max(1) as f32 + 1e-12).log10();
        let level = ((loud + 54.0) / 1.75).clamp(0.0, 30.0) as u8;
        if level == 0 { return 0 }
        let from = (k * SLOT + SLOT / 2).saturating_sub(W / 2).min(n.saturating_sub(W));
        for (i, a) in a.iter_mut().enumerate() { *a = v.get((from + i) * 2..(from + i) * 2 + 2).map_or(0.0, |f| f[0] + f[1]) * (0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / W as f32).cos()) }
        if fft.process(&mut a, &mut z).is_err() { return level << 3 }
        let sum = |a: f32, b: f32| z[(a * W as f32 / RATE as f32) as usize..(b * W as f32 / RATE as f32) as usize].iter().map(|c| c.norm_sqr()).sum::<f32>();
        let (low, mid, hiss) = (sum(150.0, 550.0), sum(550.0, 1200.0), sum(4000.0, 12000.0));
        level << 3 | (mid / (low + mid + hiss * 2.0 + 1e-9) * 7.99) as u8
    }).collect()
}

/// Finds the singing in one piece.
struct Ear { model: Model, pool: Arc<ThreadPool>, there: Arc<dyn RealToComplex<f32>>, back: Arc<dyn ComplexToReal<f32>>, hann: Vec<f32> }
impl Ear {
    fn new(file: &Path) -> Res<Ear> {
        let model = ModelOptions::with_ops(OpRegistry::with_ops(&[&ops::Conv, &ops::ConvTranspose, &ops::MatMul, &ops::BatchNormalization, &ops::Relu, &ops::Transpose, &ops::Add, &ops::Mul])).load_file(file).map_err(say)?;
        // Up to four threads, and never more than half of what there is.
        let threads = std::thread::available_parallelism().map_or(2, |n| n.get() / 2).clamp(1, 4);
        let mut p = RealFftPlanner::new();
        let hann = (0..N).map(|i| (0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / N as f64).cos()) as f32).collect();
        Ok(Ear { model, pool: Arc::new(ThreadPool::with_num_threads(threads)), there: p.plan_fft_forward(N), back: p.plan_fft_inverse(N), hann })
    }
    /// `PIECE` frames of left and right in, and the singing in the `GOOD` ones in the middle out.
    fn hear(&self, x: &[f32]) -> Res<Vec<f32>> {
        if x.iter().all(|s| s.abs() < 1e-4) { return Ok(vec![0.0; GOOD * 2]) }
        let (mut a, mut z) = (self.there.make_input_vec(), self.there.make_output_vec());
        let mut t = NdTensor::<f32, 4>::zeros([1, 4, TONES, TIMES]);
        let d = t.data_mut().ok_or("no room")?;
        for c in 0..2 {
            for f in 0..TIMES {
                for (i, a) in a.iter_mut().enumerate() {
                    // Past either end it's the same sound in a mirror.
                    let p = (f * HOP + i) as i64 - TRIM as i64;
                    let p = if p < 0 { -p } else if p >= PIECE as i64 { 2 * (PIECE as i64 - 1) - p } else { p } as usize;
                    *a = x[p * 2 + c] * self.hann[i];
                }
                self.there.process(&mut a, &mut z).map_err(say)?;
                for (k, z) in z[..TONES].iter().enumerate().skip(3) {
                    d[(c * 2 * TONES + k) * TIMES + f] = z.re;
                    d[((c * 2 + 1) * TONES + k) * TIMES + f] = z.im;
                }
            }
        }
        let r: NdTensor<f32, 4> = self.model.run_one(t.into(), Some(RunOptions::default().with_thread_pool(Some(self.pool.clone())))).map_err(say)?.try_into().map_err(say)?;
        if r.shape() != [1, 4, TONES, TIMES] { return Err("the model doesn't fit".into()) }
        let r = r.to_contiguous();
        let d = r.data();
        let (mut out, mut sum) = (vec![0f32; GOOD * 2], vec![0f32; GOOD]);
        let (mut a, mut z) = (self.back.make_output_vec(), self.back.make_input_vec());
        for c in 0..2 {
            for f in 0..TIMES {
                z.fill(Complex::default());
                for (k, z) in z[..TONES].iter_mut().enumerate() { *z = Complex::new(d[(c * 2 * TONES + k) * TIMES + f], d[((c * 2 + 1) * TONES + k) * TIMES + f]) }
                z[0].im = 0.0;
                self.back.process(&mut z, &mut a).map_err(say)?;
                for (i, a) in a.iter().enumerate() {
                    let Some(p) = (f * HOP + i).checked_sub(2 * TRIM).filter(|&p| p < GOOD) else { continue };
                    out[p * 2 + c] += a * self.hann[i] / N as f32;
                    if c == 0 { sum[p] += self.hann[i] * self.hann[i] }
                }
            }
        }
        for (o, s) in out.chunks_exact_mut(2).zip(&sum) { for o in o { *o *= LIFT / s.max(1e-6) } }
        Ok(out)
    }
}

// ---- a song's file: `HEAD` bytes, of which the ninth says whether it's all there, and then left and right, 16 bits each
const HEAD: u64 = 16;
const MARK: &[u8; 8] = b"NOCVOX01";
fn whole(p: &Path) -> bool { let mut b = [0; 9]; File::open(p).and_then(|mut f| f.read_exact(&mut b)).is_ok() && &b[..8] == MARK && b[8] == 1 }

/// Reads a song from wherever it's asked to, as left and right at `RATE`. It's quickest going forward.
struct Reader { src: Source, rate: Option<Rate>, have: Vec<f32>, from: i64, over: bool }
impl Reader {
    fn open(p: &Path, at: i64) -> Res<Reader> {
        let mut src = Source::open(p)?;
        // A little early, since the start of anything that's been converted isn't right yet, and on a tenth of a second, where every rate has a sample.
        let tenth = (at / (RATE as i64 / 10) - 2).max(0);
        if tenth > 0 { src.seek(tenth as f64 / 10.0)? }
        let rate = if src.rate == RATE { None } else { Some(Rate::new(src.rate, RATE, 2)?) };
        Ok(Reader { src, rate, have: vec![], from: tenth * (RATE as i64 / 10), over: false })
    }
    fn end(&self) -> i64 { self.from + self.have.len() as i64 / 2 }
    /// Frames `from` up to `to`. There's silence before the start and after the end.
    fn read(&mut self, from: i64, to: i64) -> Res<Vec<f32>> {
        while self.end() < to && !self.over {
            match self.src.next()? {
                Some(v) => { let v = remix(v, self.src.ch, 2); match &mut self.rate { Some(r) => self.have.extend(r.push(&v)?), None => self.have.extend(v) } }
                None => { self.over = true; if let Some(r) = self.rate.take() { self.have.extend(r.finish()?) } }
            }
            let old = (from.min(self.end()) - self.from).max(0);
            self.have.drain(..old as usize * 2);
            self.from += old;
        }
        let mut out = vec![0.0; (to - from) as usize * 2];
        let (a, b) = (from.max(self.from), to.min(self.end()));
        if a < b { out[(a - from) as usize * 2..(b - from) as usize * 2].copy_from_slice(&self.have[(a - self.from) as usize * 2..(b - self.from) as usize * 2]) }
        Ok(out)
    }
}

// ---- the helper
/// A song to do: where it is, where the singing in it goes, and the second to start from.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
struct Job { song: PathBuf, out: PathBuf, at: f64, /** Only `lips` are wanted, and these pieces are there already. */ #[serde(default)] lips: bool, #[serde(default)] have: Vec<i64> }
/// What the helper says: these frames are ready, all of them are, or it won't work.
#[derive(Serialize, Deserialize, Debug)]
struct Word { out: PathBuf, from: i64, to: i64, #[serde(default)] lips: Vec<u8>, #[serde(default)] all: bool, #[serde(default)] bad: Option<String> }

#[derive(Default)]
struct Track { reader: Option<Reader>, file: Option<File>, done: BTreeSet<i64>, /** The pieces' edges, until there's a neighbor to fade into. */ heads: HashMap<i64, Vec<f32>>, tails: HashMap<i64, Vec<f32>>, /** How many frames there are, once that's known. */ len: Option<i64>, over: bool }
impl Track {
    fn next(&self, at: f64) -> Option<i64> {
        if self.over { return None }
        let n = self.len.map(|l| (l + STEP as i64 - 1) / STEP as i64);
        let first = |from: i64| (from..).find(|k| !self.done.contains(k)).filter(|k| n.is_none_or(|n| *k < n));
        first(((at * RATE as f64) as i64 / STEP as i64).max(0)).or_else(|| first(0))
    }
    /// Does one piece, and says which frames that finished, and how her mouth goes in them.
    fn step(&mut self, ear: &Ear, j: &Job, k: i64) -> Res<(i64, i64, Vec<u8>)> {
        let (s, trim) = (k * STEP as i64, TRIM as i64);
        let (a, b) = (s - trim, s - trim + PIECE as i64);
        if self.reader.as_ref().is_none_or(|r| r.from > a.max(0) || r.end() < a - RATE as i64 * 5) { self.reader = Some(Reader::open(&j.song, a.max(0))?) }
        let r = self.reader.as_mut().ok_or("nothing to read")?;
        let x = r.read(a, b)?;
        if r.over { self.len = Some(r.end()) }
        let end = (s + STEP as i64).min(self.len.unwrap_or(i64::MAX));
        self.done.insert(k);
        if end <= s { return Ok((s, s, vec![])) }
        let mut v = ear.hear(&x)?;
        let l = lips(&v[..(end - s) as usize * 2]);
        if j.lips { return Ok((s, end, l)) }
        let tail = v.split_off(STEP * 2);
        if let Some(t) = self.tails.remove(&(k - 1)) { blend(&t, &mut v[..OVER * 2]) } else if k > 0 { self.heads.insert(k, v[..OVER * 2].to_vec()); }
        self.write(&j.out, s, &v[..(end - s) as usize * 2])?;
        // The piece after this was done first, so its start was left hard.
        if let Some(mut h) = self.heads.remove(&(k + 1)) {
            blend(&tail, &mut h);
            let n = (self.len.unwrap_or(i64::MAX) - s - STEP as i64).clamp(0, OVER as i64) as usize;
            self.write(&j.out, s + STEP as i64, &h[..n * 2])?;
        } else if !self.done.contains(&(k + 1)) { self.tails.insert(k, tail); }
        Ok((s, end, l))
    }
    fn write(&mut self, p: &Path, at: i64, v: &[f32]) -> Res<()> {
        let f = match &mut self.file { Some(f) => f, None => { let mut f = OpenOptions::new().write(true).create(true).truncate(true).open(p).map_err(say)?; f.write_all(MARK).and_then(|_| f.write_all(&[0; 8])).map_err(say)?; self.file.insert(f) } };
        let b: Vec<u8> = v.iter().flat_map(|s| ((s * 32768.0).round().clamp(-32768.0, 32767.0) as i16).to_le_bytes()).collect();
        f.seek(SeekFrom::Start(HEAD + at as u64 * 4)).and_then(|_| f.write_all(&b)).map_err(say)
    }
    fn finish(&mut self) -> Res<()> {
        self.over = true;
        (self.reader, self.heads, self.tails) = (None, HashMap::new(), HashMap::new());
        if let Some(mut f) = self.file.take() { f.seek(SeekFrom::Start(8)).and_then(|_| f.write_all(&[1])).map_err(say)? }
        Ok(())
    }
}
/// Fades from the end of one piece into the start of the next.
fn blend(old: &[f32], new: &mut [f32]) { for (i, (o, n)) in old.chunks_exact(2).zip(new.chunks_exact_mut(2)).enumerate() { let k = (i as f32 + 0.5) / OVER as f32; for c in 0..2 { n[c] = o[c] * (1.0 - k) + n[c] * k } } }

/// Finds the singing in part of a song, and writes it out as it goes. It takes the model, the song, and the frames it starts and ends at.
fn part(a: &[std::ffi::OsString]) -> Res<()> {
    let [model, song, from, to] = a else { return Err("four things are needed".into()) };
    let n = |s: &std::ffi::OsString| s.to_str().and_then(|s| s.parse::<i64>().ok()).ok_or("not a number");
    let (mut s, to) = (n(from)?, n(to)?);
    let (ear, mut r) = (Ear::new(Path::new(model))?, Reader::open(Path::new(song), (s - TRIM as i64).max(0))?);
    let mut tail: Option<Vec<f32>> = None;
    while s < to {
        let mut v = ear.hear(&r.read(s - TRIM as i64, s - TRIM as i64 + PIECE as i64)?)?;
        let next = v.split_off(STEP * 2);
        if let Some(t) = tail.replace(next) { blend(&t, &mut v[..OVER * 2]) }
        let b: Vec<u8> = v[..(to - s).min(STEP as i64) as usize * 2].iter().flat_map(|x| x.to_le_bytes()).collect();
        // Whoever asked may have changed their mind and hung up.
        let mut o = std::io::stdout().lock();
        o.write_all(&b).and_then(|_| o.flush()).map_err(say)?;
        s += STEP as i64;
    }
    Ok(())
}

/// Whether this copy of the program was started to help with karaoke. If so, it does that until whoever started it hangs up.
pub fn helper() -> bool {
    let mut a = std::env::args_os().skip(1);
    let what = a.next();
    if what.as_ref().is_some_and(|x| x == PART) {
        let l: Vec<_> = a.collect();
        if let Err(e) = part(&l) { eprintln!("{e}"); std::process::exit(1) }
        return true
    }
    if what.is_none_or(|x| x != ARG) { return false }
    let Some(model) = a.next() else { return true };
    let asked = Arc::new((Mutex::new(None::<Vec<Job>>), Condvar::new()));
    let tell = asked.clone();
    std::thread::spawn(move || {
        for l in std::io::stdin().lines() {
            let Ok(l) = l else { break };
            if let Ok(j) = serde_json::from_str(&l) { *tell.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(j); tell.1.notify_one() }
        }
        std::process::exit(0)
    });
    let ear = match Ear::new(Path::new(&model)) { Ok(e) => e, Err(e) => { eprintln!("{e}"); std::process::exit(1) } };
    let (mut jobs, mut tracks) = (vec![], HashMap::<PathBuf, Track>::new());
    let speak = |w: Word| { let mut o = std::io::stdout().lock(); if serde_json::to_string(&w).map_err(say).and_then(|s| writeln!(o, "{s}").and_then(|_| o.flush()).map_err(say)).is_err() { std::process::exit(0) } };
    loop {
        if let Some(j) = asked.0.lock().unwrap_or_else(|e| e.into_inner()).take() { jobs = j }
        // One file open for each song that's wanted, and none for the others.
        for (p, t) in &mut tracks { if !jobs.iter().any(|j: &Job| &j.out == p) { t.reader = None } }
        let next = jobs.iter().find_map(|j| Some((j.clone(), tracks.entry(j.out.clone()).or_insert_with(|| Track { done: j.have.iter().copied().collect(), ..Default::default() }).next(j.at)?)));
        let Some((j, k)) = next else {
            let g = asked.0.lock().unwrap_or_else(|e| e.into_inner());
            drop(asked.1.wait_while(g, |j| j.is_none()).unwrap_or_else(|e| e.into_inner()));
            continue;
        };
        let t = tracks.entry(j.out.clone()).or_default();
        match t.step(&ear, &j, k) {
            Ok((from, to, lips)) => {
                if to > from { speak(Word { out: j.out.clone(), from, to, lips, all: false, bad: None }) }
                if t.len.is_some() && t.next(0.0).is_none() { let bad = t.finish().err(); speak(Word { out: j.out, from: 0, to: 0, lips: vec![], all: bad.is_none(), bad }) }
            }
            Err(e) => { t.over = true; speak(Word { out: j.out, from: 0, to: 0, lips: vec![], all: false, bad: Some(e) }) }
        }
    }
}

// ---- the player's side
/// No window, and everything else goes first.
const QUIET: u32 = 0x0800_0000 | 0x0000_4000;
/// How much room songs may take up on the drive. The ones that haven't been sung for longest go first.
const ROOM: u64 = 1 << 30;
/// The same for `lips`, which take about 6 KB a song.
const LIPS: u64 = 50 << 20;
const LIPMARK: &[u8; 8] = b"NOCLIP01";
/// How many samples either side are looked at to find what's between two of them, and how finely.
const SIDE: usize = 16;
const FINE: usize = 512;

#[derive(Default)]
struct Book { helper: Option<(Child, ChildStdin)>, turn: u64, fell: u32, on: bool, asked: Vec<Job>, /** Frames that are ready, in order and apart. */ ready: HashMap<PathBuf, Vec<(i64, i64)>>, open: Option<(PathBuf, File)>, /** What's known so far of songs that aren't finished. */ lips: HashMap<PathBuf, Vec<u8>>, /** Songs that couldn't be read. */ mute: BTreeSet<PathBuf> }
pub struct Choir { dir: PathBuf, exe: PathBuf, book: Arc<Mutex<Book>> }
fn lock(b: &Mutex<Book>) -> MutexGuard<'_, Book> { b.lock().unwrap_or_else(|e| e.into_inner()) }

impl Choir {
    /// `dir` is where the model and the songs go. Songs that were never finished are cleared out.
    pub fn new(dir: PathBuf, exe: PathBuf) -> Choir {
        let c = Choir { dir, exe, book: Arc::default() };
        for (p, ..) in c.songs() { if !whole(&p) { let _ = fs::remove_file(p); } }
        c
    }
    pub fn model(&self) -> PathBuf { self.dir.join("Kim_Vocal_2.onnx") }
    pub fn able(&self) -> bool { fs::metadata(self.model()).is_ok_and(|m| m.len() == SIZE) }
    fn songs(&self) -> Vec<(PathBuf, u64, SystemTime)> { self.kept("vox") }
    fn kept(&self, what: &str) -> Vec<(PathBuf, u64, SystemTime)> {
        fs::read_dir(&self.dir).into_iter().flatten().flatten().filter(|e| e.path().extension().is_some_and(|x| x == what)).filter_map(|e| { let m = e.metadata().ok()?; Some((e.path(), m.len(), m.modified().ok()?)) }).collect()
    }
    /// How many bytes the songs take up.
    pub fn size(&self) -> u64 { self.songs().iter().chain(&self.kept("lip")).map(|s| s.1).sum() }
    /// Forgets every song, and the model too if that's wanted.
    pub fn clear(&self, model: bool) {
        let was = lock(&self.book).on;
        self.on(false);
        for (p, ..) in self.songs().into_iter().chain(self.kept("lip")) { let _ = fs::remove_file(p); }
        lock(&self.book).lips.clear();
        if model { let _ = fs::remove_file(self.model()); }
        self.on(was);
    }

    /// The singing in part of a song, as left and right at 44100 Hz, for a mix. Both ends are on a hundredth of a second. A helper of its own
    /// finds it, which is gone afterwards. It's sent away early when `go` says it isn't wanted anymore. While karaoke's on, its own helper is
    /// going through these songs already, so this waits for that instead.
    pub fn part(&self, song: &Path, from: f64, to: f64, go: &dyn Fn() -> bool) -> Option<Vec<f32>> {
        if !self.able() || !go() { return None }
        let at = |t: f64| (t * RATE as f64).round() as i64;
        let n = (at(to) - at(from)).max(0) as usize * 8;
        let on = lock(&self.book).on;
        if on && let Some(f) = self.file(song) {
            while go() {
                if let Some(v) = self.sung(&f, from, n / 8, RATE) { return Some(v) }
                let b = lock(&self.book);
                if !b.on || b.helper.is_none() || !b.asked.iter().any(|j| j.out == f) { break }
                if b.mute.contains(&f.with_extension("lip")) { return None }
                drop(b);
                std::thread::sleep(Duration::from_millis(250));
            }
            if !go() { return None }
        }
        let mut c = Command::new(&self.exe).arg(PART).arg(self.model()).arg(song).arg(at(from).to_string()).arg(at(to).to_string()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(QUIET).spawn().ok()?;
        let (mut b, mut buf) = (Vec::with_capacity(n), vec![0; 1 << 16]);
        if let Some(mut o) = c.stdout.take() { while go() { match o.read(&mut buf) { Ok(k) if k > 0 => b.extend_from_slice(&buf[..k]), _ => break } } }
        let _ = c.kill();
        let _ = c.wait();
        (b.len() == n && n > 0).then(|| b.chunks_exact(4).map(|x| f32::from_le_bytes([x[0], x[1], x[2], x[3]])).collect())
    }

    /// Karaoke was switched on or off. Off means the helper's gone, and its memory with it.
    pub fn on(&self, on: bool) {
        let mut b = lock(&self.book);
        b.on = on;
        if on { return }
        b.turn += 1;
        b.fell = 0;
        b.asked.clear();
        b.open = None;
        if let Some((mut c, _)) = b.helper.take() { let _ = c.kill(); let _ = c.wait(); }
        // What it hadn't finished is no use to the next one, which doesn't know what's in it.
        for (p, _) in std::mem::take(&mut b.ready) { if !whole(&p) { let _ = fs::remove_file(p); } }
    }

    /// The file for a song's singing. A song that's been changed gets another.
    pub fn file(&self, song: &Path) -> Option<PathBuf> {
        let m = fs::metadata(crate::cue::file(song)).ok()?;
        let mut h = Sha256::new();
        h.update(song.as_os_str().as_encoded_bytes());
        h.update(m.len().to_le_bytes());
        h.update(m.modified().ok()?.duration_since(SystemTime::UNIX_EPOCH).ok()?.as_nanos().to_le_bytes());
        Some(self.dir.join(h.finalize()[..12].iter().map(|b| format!("{b:02x}")).collect::<String>() + ".vox"))
    }

    /// Gets songs ready, in this order, each from this second on. Finished ones cost nothing, and don't wake the helper.
    pub fn ask(&self, l: &[(PathBuf, f64)]) {
        if !self.able() { return }
        let jobs: Vec<Job> = l.iter().filter_map(|(p, at)| Some(Job { song: p.clone(), out: self.file(p)?, at: *at, lips: false, have: vec![] })).collect();
        let mut b = lock(&self.book);
        if !b.on || b.fell > 2 { return }
        for j in &jobs { if whole(&j.out) { b.ready.insert(j.out.clone(), vec![(0, i64::MAX)]); if let Ok(f) = OpenOptions::new().write(true).open(&j.out) { let _ = f.set_modified(SystemTime::now()); } } }
        let todo: Vec<Job> = jobs.iter().filter(|j| b.ready.get(&j.out).is_none_or(|r| r != &[(0, i64::MAX)])).cloned().collect();
        self.tidy(self.songs(), ROOM, &jobs);
        if todo.is_empty() && b.helper.is_none() || todo == b.asked && b.helper.is_some() { return }
        if b.helper.is_none() && let Err(e) = self.wake(&mut b) { b.fell += 1; eprintln!("karaoke: {e}"); return }
        if let (Some((_, i)), Ok(s)) = (&mut b.helper, serde_json::to_string(&todo)) { let _ = writeln!(i, "{s}").and_then(|_| i.flush()); }
        b.asked = todo;
    }
    fn wake(&self, b: &mut Book) -> Res<()> {
        let mut c = Command::new(&self.exe).arg(ARG).arg(self.model()).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(QUIET).spawn().map_err(say)?;
        let (i, o) = (c.stdin.take().ok_or("no way in")?, c.stdout.take().ok_or("no way out")?);
        b.turn += 1;
        // A new one starts every unfinished song over.
        b.ready.retain(|_, r| r == &[(0, i64::MAX)]);
        let (turn, book) = (b.turn, self.book.clone());
        b.helper = Some((c, i));
        std::thread::spawn(move || {
            for l in BufReader::new(o).lines().map_while(Result::ok) {
                let Ok(w) = serde_json::from_str::<Word>(&l) else { continue };
                let mut b = lock(&book);
                if b.turn != turn { return }
                let file = w.out.with_extension("lip");
                if let Some(e) = w.bad { eprintln!("karaoke: {e}"); b.mute.insert(file); if !b.on { rest(&mut b); return } continue }
                if !w.lips.is_empty() {
                    let (l, at) = (b.lips.entry(file.clone()).or_default(), w.from as usize / SLOT);
                    if l.len() < at + w.lips.len() { l.resize(at + w.lips.len(), UNHEARD) }
                    l[at..at + w.lips.len()].copy_from_slice(&w.lips);
                }
                if w.all && let Some(l) = b.lips.get(&file) && !l.contains(&UNHEARD) && fs::write(&file, [LIPMARK, l.as_slice()].concat()).is_ok() { b.lips.remove(&file); }
                if w.out == file {
                    // That's all she needed, so the helper can go, unless somebody's turned karaoke on.
                    if w.all && !b.on { rest(&mut b); return }
                    continue
                }
                let r = b.ready.entry(w.out).or_default();
                if w.all { *r = vec![(0, i64::MAX)] } else { add(r, (w.from, w.to)) }
            }
            // It stopped by itself, which it shouldn't. The next song tries again.
            let mut b = lock(&book);
            if b.turn == turn { b.fell += 1; b.asked.clear(); if let Some((mut c, _)) = b.helper.take() { let _ = c.wait(); } }
        });
        Ok(())
    }
    fn tidy(&self, mut l: Vec<(PathBuf, u64, SystemTime)>, room: u64, keep: &[Job]) {
        let mut all: u64 = l.iter().map(|s| s.1).sum();
        l.sort_by_key(|s| s.2);
        for (p, n, _) in l { if all <= room { break } if !keep.iter().any(|j| j.out == p) && fs::remove_file(&p).is_ok() { all -= n } }
    }

    /// How the singer's mouth goes in a song (see `lips`), as far as that's known, and whether that's all there'll be. If it isn't known the
    /// helper finds out, starting from this second. Asked again and again until it's all there.
    pub fn lips(&self, song: &Path, at: f64) -> (Vec<u8>, bool) {
        let Some(vox) = self.file(song) else { return (vec![], true) };
        let out = vox.with_extension("lip");
        if let Ok(b) = fs::read(&out) && b.starts_with(LIPMARK) { if let Ok(f) = OpenOptions::new().write(true).open(&out) { let _ = f.set_modified(SystemTime::now()); } return (b[8..].to_vec(), true) }
        // Karaoke's been through this one before.
        if whole(&vox) && let Ok(b) = fs::read(&vox) {
            let l: Vec<u8> = b[HEAD as usize..].chunks(STEP * 4).flat_map(|c| lips(&c.chunks_exact(2).map(|r| i16::from_le_bytes([r[0], r[1]]) as f32 / 32768.0).collect::<Vec<_>>())).collect();
            let _ = fs::write(&out, [LIPMARK, l.as_slice()].concat());
            return (l, true)
        }
        if !self.able() { return (vec![], true) }
        let mut b = lock(&self.book);
        let l = b.lips.get(&out).cloned().unwrap_or_default();
        if b.mute.contains(&out) || b.fell > 2 { return (l, true) }
        // While karaoke's on the helper's at it anyway.
        if b.on { return (l, false) }
        let known = |s: f64| l.get((s.max(0.0) * RATE as f64) as usize / SLOT).is_some_and(|x| *x != UNHEARD);
        if b.helper.is_some() && b.asked.first().is_some_and(|j| j.out == out && (known(at) || (j.at - at).abs() < 10.0)) { return (l, false) }
        let have = l.chunks(STEP / SLOT).enumerate().filter(|(_, c)| !c.contains(&UNHEARD)).map(|(k, _)| k as i64).collect();
        let jobs = vec![Job { song: song.into(), out, at, lips: true, have }];
        self.tidy(self.kept("lip"), LIPS, &jobs);
        if b.helper.is_none() && let Err(e) = self.wake(&mut b) { b.fell += 1; eprintln!("karaoke: {e}"); return (l, false) }
        if let (Some((_, i)), Ok(s)) = (&mut b.helper, serde_json::to_string(&jobs)) { let _ = writeln!(i, "{s}").and_then(|_| i.flush()); }
        b.asked = jobs;
        (l, false)
    }
    /// She's left the stage. What's known of a song by then is kept for when she's back.
    pub fn hush(&self) { let mut b = lock(&self.book); if !b.on { rest(&mut b) } }

    /// The singing in `n` frames of a song from `at` seconds on, for sound at `rate`, as left and right. None if it isn't known yet.
    pub fn sung(&self, file: &Path, at: f64, n: usize, rate: u32) -> Option<Vec<f32>> {
        // Lower than it was found at would need smoothing first. No device asks for that.
        if rate < RATE { return None }
        let (from, step) = (at * RATE as f64, RATE as f64 / rate as f64);
        let a = from.floor() as i64 - SIDE as i64;
        let b = (from + step * n as f64).ceil() as i64 + SIDE as i64 + 1;
        let mut book = lock(&self.book);
        if !book.ready.get(file)?.iter().any(|r| r.0 <= a.max(0) && b <= r.1) { return None }
        if book.open.as_ref().is_none_or(|o| o.0 != file) { book.open = Some((file.into(), File::open(file).ok()?)) }
        let f = &mut book.open.as_mut()?.1;
        let (mut raw, first) = (vec![], a.max(0));
        f.seek(SeekFrom::Start(HEAD + first as u64 * 4)).ok()?;
        f.take((b - first).max(0) as u64 * 4).read_to_end(&mut raw).ok()?;
        drop(book);
        let mut s = vec![0f32; (b - a) as usize * 2];
        for (s, r) in s[(first - a) as usize * 2..].iter_mut().zip(raw.chunks_exact(2)) { *s = i16::from_le_bytes([r[0], r[1]]) as f32 / 32768.0 }
        let k = kernel();
        let mut out = Vec::with_capacity(n * 2);
        for i in 0..n {
            let p = from + step * i as f64;
            let (whole, part) = (p.floor(), (p - p.floor()) * FINE as f64);
            let (row, mix) = (part as usize, part.fract() as f32);
            let s = &s[(whole as i64 - a) as usize * 2 + 2 - SIDE * 2..][..SIDE * 4];
            let (k0, k1) = (&k[row * SIDE * 2..][..SIDE * 2], &k[(row + 1) * SIDE * 2..][..SIDE * 2]);
            let (mut l, mut r) = (0.0, 0.0);
            for ((s, a), b) in s.chunks_exact(2).zip(k0).zip(k1) { let w = a + (b - a) * mix; l += s[0] * w; r += s[1] * w }
            out.extend([l, r]);
        }
        Some(out)
    }

    /// Fetches the model, telling how many bytes have come and whether to go on.
    pub fn fetch(&self, agent: &ureq::Agent, tell: &dyn Fn(u64) -> bool) -> Res<()> {
        fs::create_dir_all(&self.dir).map_err(say)?;
        let part = self.model().with_extension("part");
        let get = || -> Res<()> {
            let mut r = agent.get(URL).call().map_err(|e| format!("Couldn’t download it: {e}."))?;
            let (mut from, mut f, mut h, mut n, mut buf) = (r.body_mut().as_reader(), File::create(&part).map_err(say)?, Sha256::new(), 0, vec![0; 1 << 16]);
            loop {
                let k = from.read(&mut buf).map_err(|e| format!("The download broke off: {e}."))?;
                if k == 0 { break }
                n += k as u64;
                if n > SIZE { break }
                h.update(&buf[..k]);
                f.write_all(&buf[..k]).map_err(say)?;
                if !tell(n) { return Err(String::new()) }
            }
            if n != SIZE || h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>() != SUM { return Err("What was downloaded isn’t the file that was expected, so it wasn’t kept.".into()) }
            Ok(())
        };
        let r = get().and_then(|_| fs::rename(&part, self.model()).map_err(say));
        if r.is_err() { let _ = fs::remove_file(&part); }
        r
    }
}
impl Drop for Choir { fn drop(&mut self) { self.on(false) } }

pub fn agent() -> ureq::Agent {
    use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
    ureq::Agent::config_builder().https_only(true).timeout_global(Some(Duration::from_secs(1800))).timeout_connect(Some(Duration::from_secs(10))).user_agent(concat!("Nocturne/", env!("CARGO_PKG_VERSION"))).tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build()).build().into()
}

/// Sends the helper away.
fn rest(b: &mut Book) { b.turn += 1; b.asked.clear(); if let Some((mut c, _)) = b.helper.take() { let _ = c.kill(); let _ = c.wait(); } }

/// Adds a stretch to the ones that are ready, joining what touches.
fn add(l: &mut Vec<(i64, i64)>, x: (i64, i64)) {
    l.push(x);
    l.sort_unstable();
    let mut o: Vec<(i64, i64)> = vec![];
    for &(a, b) in l.iter() { match o.last_mut() { Some(p) if a <= p.1 => p.1 = p.1.max(b), _ => o.push((a, b)) } }
    *l = o;
}

/// How much each neighbor counts toward what's between two samples, for `FINE` places between them and the next sample itself.
fn kernel() -> &'static [f32] {
    static K: OnceLock<Vec<f32>> = OnceLock::new();
    K.get_or_init(|| {
        use std::f64::consts::PI;
        let mut k = Vec::with_capacity((FINE + 1) * SIDE * 2);
        for i in 0..=FINE {
            for j in 0..SIDE * 2 {
                let x = j as f64 - (SIDE as f64 - 1.0) - i as f64 / FINE as f64;
                let t = PI * x / SIDE as f64;
                let w = 0.42 + 0.5 * t.cos() + 0.08 * (2.0 * t).cos();
                k.push(if x == 0.0 { 1.0 } else if x.abs() >= SIDE as f64 { 0.0 } else { (PI * x).sin() / (PI * x) * w } as f32);
            }
        }
        k
    })
}

/// What the helper reads to find the singing in, all of it: as if everything in the song were sung.
#[cfg(test)]
pub fn everything(song: &Path, from: f64, to: f64) -> Vec<f32> {
    let at = |t: f64| (t * RATE as f64).round() as i64;
    let (mut s, to, mut out) = (at(from), at(to), vec![]);
    let mut r = Reader::open(song, (s - TRIM as i64).max(0)).unwrap();
    while s < to {
        let x = r.read(s - TRIM as i64, s - TRIM as i64 + PIECE as i64).unwrap();
        out.extend_from_slice(&x[TRIM * 2..][..(to - s).min(STEP as i64) as usize * 2]);
        s += STEP as i64;
    }
    out
}

#[cfg(test)]
impl Choir {
    /// Says this is what's sung in a song, all of it, without anyone having listened.
    pub fn pretend(&self, song: &Path, v: &[f32]) {
        fs::create_dir_all(&self.dir).unwrap();
        fs::File::create(self.model()).unwrap().set_len(SIZE).unwrap();
        let mut b = [MARK.as_slice(), &[1, 0, 0, 0, 0, 0, 0, 0]].concat();
        b.extend(v.iter().flat_map(|s| ((s * 32768.0).round().clamp(-32768.0, 32767.0) as i16).to_le_bytes()));
        fs::write(self.file(song).unwrap(), b).unwrap();
    }
    pub fn helping(&self) -> Option<u32> { lock(&self.book).helper.as_ref().map(|h| h.0.id()) }
    pub fn ready(&self, song: &Path) -> Vec<(i64, i64)> { self.file(song).and_then(|f| lock(&self.book).ready.get(&f).cloned()).unwrap_or_default() }
}
