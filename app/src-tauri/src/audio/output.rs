//! Handing sound to Windows (WASAPI), on a thread of its own. It takes finished blocks from the queue and does as little as it can.
//! While nothing plays the thread sleeps, and in exclusive mode the device is given back so other programs can be heard.
use super::{dsp::{Limit, Shaper, Tone}, engine::{AudioSettings, Event, Mode, Shared, Timing}, format::{Kind, OutFormat, pack}};
use std::{collections::VecDeque, sync::{Arc, atomic::Ordering::Relaxed, mpsc::Sender}, time::{Duration, Instant}};
use wasapi::*;

type Res<T> = Result<T, String>;
fn say(e: WasapiError) -> String {
    let s = e.to_string();
    // The codes worth explaining. Everything else is passed on as Windows worded it.
    if s.contains("8889000A") { "another program is using this device on its own".into() }
    else if s.contains("8889000E") { "exclusive mode is switched off for this device in Windows".into() }
    else if s.contains("88890004") { "the device was unplugged or switched off".into() }
    else { s }
}

#[derive(serde::Serialize, Clone)]
pub struct DeviceInfo { pub id: String, pub name: String, pub default: bool }

pub fn devices() -> Res<Vec<DeviceInfo>> {
    let _ = initialize_mta();
    let e = DeviceEnumerator::new().map_err(say)?;
    let first = e.get_default_device(Direction::Render).and_then(|d| d.get_id()).unwrap_or_default();
    let all = e.get_device_collection(Direction::Render).map_err(say)?;
    Ok((0..all.get_nbr_devices().map_err(say)?).filter_map(|i| {
        let d = all.get_device_at_index(i).ok()?;
        let id = d.get_id().ok()?;
        Some(DeviceInfo { default: id == first, name: d.get_friendlyname().ok()?, id })
    }).collect())
}

fn device(id: Option<&str>) -> Res<Device> {
    let e = DeviceEnumerator::new().map_err(say)?;
    match id {
        Some(id) => e.get_device(id).map_err(|_| "the chosen device isn't connected".into()),
        None => e.get_default_device(Direction::Render).map_err(|_| "there's no sound device".into()),
    }
}

fn wave(f: &OutFormat) -> WaveFormat {
    let (store, valid) = f.kind.bits();
    WaveFormat::new(store, valid, if f.kind == Kind::F32 { SampleType::Float } else { SampleType::Int }, f.rate as usize, f.ch, None)
}

/// Works out what to send the device for a song. Exclusive mode asks for the song's own rate first, so nothing has to be changed.
pub fn pick(s: &AudioSettings, rate: u32, ch: usize) -> Res<OutFormat> {
    let _ = initialize_mta();
    let c = device(s.device.as_deref())?.get_iaudioclient().map_err(say)?;
    let mix = c.get_mixformat().map_err(say)?;
    let (mix_rate, mix_ch) = (mix.get_samplespersec(), mix.get_nchannels() as usize);
    if s.mode == Mode::Shared {
        return Ok(OutFormat { rate: mix_rate, ch: if ch > 2 && mix_ch >= ch { ch } else { 2 }, kind: Kind::F32, exclusive: false });
    }
    // Doubles and halves of the song's rate come next: they're the gentlest to convert to.
    let mut rates = s.rate.into_iter().collect::<Vec<_>>();
    rates.extend([rate, rate * 2, rate * 4]);
    if rate > 96000 { rates.extend([rate / 2, rate / 4]) }
    rates.extend([mix_rate, 48000, 44100]);
    for ch in if ch > 2 { vec![ch, 2] } else { vec![2] } {
        for &rate in &rates {
            for kind in [Kind::I32, Kind::I24In32, Kind::I24, Kind::F32, Kind::I16] {
                let f = OutFormat { rate, ch, kind, exclusive: true };
                if c.is_supported_exclusive_with_quirks(&wave(&f)).is_ok() {
                    return Ok(f);
                }
            }
        }
    }
    Err("this device doesn't allow exclusive mode".into())
}

struct Dev { client: AudioClient, render: AudioRenderClient, event: Option<Handle>, fmt: OutFormat, frames: usize, running: bool, written: u64, buffer: Duration, full: bool, rev: u64, shaper: Shaper, limit: Limit }

impl Dev {
    fn open(s: &AudioSettings, fmt: OutFormat, rev: u64, room: bool) -> Res<Dev> {
        let d = device(s.device.as_deref())?;
        let mut c = d.get_iaudioclient().map_err(say)?;
        let (usual, _) = c.get_device_period().map_err(say)?;
        let want = s.buffer_ms.clamp(10, 1000) as i64 * 10_000;
        let events = s.timing == Timing::Event;
        let w;
        if fmt.exclusive {
            w = c.is_supported_exclusive_with_quirks(&wave(&fmt)).map_err(say)?;
            // Longer than this and many drivers refuse. The queue behind it is far longer anyway.
            let period = c.calculate_aligned_period_near(if events { want.min(500_000) } else { usual }, Some(128), &w).map_err(say)?;
            let mode = |p: i64| if events { StreamMode::EventsExclusive { period_hns: p } } else { StreamMode::PollingExclusive { period_hns: p, buffer_duration_hns: want.max(p * 2) } };
            if let Err(e) = c.initialize_client(&w, Direction::Render, mode(period), None) {
                // Some devices only take certain buffer lengths, and say which once they've been asked for the wrong one.
                let Ok(n) = c.get_buffer_size() else { return Err(say(e)) };
                c = d.get_iaudioclient().map_err(say)?;
                c.initialize_client(&w, Direction::Render, mode(calculate_period_100ns(n as i64, fmt.rate as i64)), None).map_err(say)?;
            }
        } else {
            w = wave(&fmt);
            let mode = if events { StreamMode::EventsShared { autoconvert: true, buffer_duration_hns: want } } else { StreamMode::PollingShared { autoconvert: true, buffer_duration_hns: want } };
            c.initialize_client(&w, Direction::Render, mode, None).map_err(say)?;
        }
        // Windows can turn other sound down for a whole call. If we do it, only while someone talks, once is enough.
        if !fmt.exclusive && let Ok(k) = c.get_audiosessioncontrol() { let _ = k.set_ducking_preference(room); }
        let event = if events { Some(c.set_get_eventhandle().map_err(say)?) } else { None };
        let frames = c.get_buffer_size().map_err(say)? as usize;
        Ok(Dev { render: c.get_audiorenderclient().map_err(say)?, client: c, event, fmt, frames, running: false, written: 0, buffer: Duration::from_secs_f64(frames as f64 / fmt.rate as f64), full: fmt.exclusive && events, rev, shaper: Shaper::new(fmt.rate, fmt.ch, Tone::new(s, fmt.rate)), limit: Limit::new() })
    }
    fn wait(&self) -> Res<()> {
        match &self.event {
            Some(e) => e.wait_for_event(2000).map_err(|_| "the device stopped responding".into()),
            None => { std::thread::sleep(self.buffer / 3); Ok(()) }
        }
    }
    fn space(&self) -> Res<usize> {
        self.client.get_available_space_in_frames().map(|n| n as usize).map_err(say)
    }
    /// Frames that have been heard so far.
    fn heard(&self) -> u64 {
        let left = if self.full { self.frames as u64 } else { self.client.get_current_padding().unwrap_or(0) as u64 };
        self.written.saturating_sub(left)
    }
}

/// Where in which song a frame came from, so the position on screen matches what's coming out of the speakers.
struct Mark { frame: u64, song: u64, at: f64, /** How much of the song goes by in a second: none, once the sound's run out. */ speed: f64 }

/// Takes some of the singing out, sliding there so it can't click. Where nobody's looked for any, the sound's left alone.
pub fn hush(mixed: &mut [f32], ch: usize, sung: &mut Vec<f32>, less: &mut f32, want: f32, step: f32) {
    if sung.is_empty() { if !mixed.is_empty() { *less = 0.0 } return }
    for (f, s) in mixed.chunks_exact_mut(ch).zip(sung.chunks_exact(2)) {
        *less += (want - *less).clamp(-step, step);
        for (x, s) in f.iter_mut().zip(s) { *x -= *less * s }
    }
    sung.clear();
}

/// Seconds, wherever sound is cut off or picked up in the middle.
const FADE: f64 = 0.008;

pub fn run(sh: Arc<Shared>, tell: Sender<Event>) {
    let _ = initialize_mta();
    boost();
    let mut dev: Option<Dev> = None;
    let (mut marks, mut heard_song, mut said) = (VecDeque::<Mark>::new(), 0u64, Instant::now());
    let (mut mixed, mut bytes, mut seed) = (Vec::<f32>::new(), Vec::<u8>::new(), 0x9E37_79B9u32);
    let (mut gain, mut dip) = (f32::from_bits(sh.volume.load(Relaxed)), f32::from_bits(sh.dip.load(Relaxed)));
    let mut last: Vec<f32> = vec![]; // the last frame sent, to fade from when something is cut off
    // The singing in this round, if it's known, and how much of it is being taken out.
    let (mut sung, mut less) = (Vec::<f32>::new(), 0f32);
    let (mut tail, mut rise, mut gen_seen) = (0usize, 0usize, 0u64);
    // How far up the sound is, for pausing and carrying on, and the tone that was asked for last.
    let (mut level, mut tone) = (0f32, (AudioSettings::default(), 0, Tone::default()));
    let mut fails = 0;

    loop {
        // ---- sleep until there's something to do
        let (first, settings, rev) = {
            let mut q = sh.lock();
            loop {
                if q.quit { return }
                if q.playing && !q.blocks.is_empty() { break }
                if dev.as_ref().is_some_and(|d| d.running) { break }
                // Nothing on the list would open, so there's no sound to wait for.
                if q.playing && q.over && !q.busy && q.cmds.is_empty() { q.playing = false; heard_song = 0; let _ = tell.send(Event::Ended); }
                q = sh.out.wait(q).unwrap_or_else(|e| e.into_inner());
            }
            // Blocks from before a jump are worthless.
            while q.blocks.front().is_some_and(|b| b.age != q.age) { q.take(); }
            (q.blocks.front().map(|b| b.fmt), q.settings.clone(), q.rev)
        };

        // ---- open the device, or switch it over
        if let Some(f) = first && dev.as_ref().is_none_or(|d| d.fmt != f || d.rev != rev) {
            if let Some(d) = dev.take() {
                if d.running { drain(&d, d.written); let _ = d.client.stop_stream(); }
            }
            marks.clear();
            match Dev::open(&settings, f, rev, sh.room.load(Relaxed)) {
                Ok(d) => { fails = 0; dev = Some(d); last = vec![0.0; f.ch]; }
                Err(e) => { sh.pause(); let _ = tell.send(Event::Trouble(e)); continue }
            }
        }
        let Some(d) = dev.as_mut() else { continue };
        if tone.0 != settings || tone.1 != d.fmt.rate { tone = (settings.clone(), d.fmt.rate, Tone::new(&settings, d.fmt.rate)) }
        let whole = (d.fmt.rate as f64 * FADE) as f32;
        let long = d.fmt.rate as f32 * settings.fade_ms.clamp(8, 5000) as f32 / 1000.0;

        // ---- one round
        let mut round = || -> Res<bool> {
            if d.running { d.wait()? }
            let space = if d.full && d.running { d.frames } else { d.space()? };
            let ch = d.fmt.ch;
            mixed.clear();
            let (playing, over) = {
                let mut q = sh.lock();
                let want = f32::from_bits(sh.volume.load(Relaxed));
                if q.age != gen_seen {
                    // Cut off mid-sound: let the old sound fall away for a few milliseconds and the new one rise, so there's no click.
                    if last.iter().any(|v| v.abs() > 1e-4) { tail = whole as usize }
                    let fresh = q.blocks.iter().find(|b| b.age == q.age).is_none_or(|b| b.at == 0.0);
                    rise = if fresh && tail == 0 { 0 } else { whole as usize };
                    gen_seen = q.age;
                }
                // A song starting from its beginning doesn't need fading in.
                if !d.running && q.blocks.front().is_some_and(|b| b.at == 0.0 && q.used == 0) { level = 1.0 }
                // Pausing plays on until it has faded out, and takes no more than that needs.
                let most = if q.playing { space } else { space.min((level * long).ceil() as usize) };
                while mixed.len() < most * ch {
                    while q.blocks.front().is_some_and(|b| b.age != q.age) { q.take(); }
                    let used = q.used;
                    let Some(b) = q.blocks.front() else { break };
                    if b.fmt != d.fmt { break }
                    let n = (most * ch - mixed.len()).min(b.data.len() - used);
                    let (song, speed, at) = (b.song, b.speed, b.at + (used / ch) as f64 / b.fmt.rate as f64 * b.speed);
                    marks.push_back(Mark { frame: d.written + (mixed.len() / ch) as u64, song, at, speed });
                    if !b.voice.is_empty() { sung.resize(mixed.len() / ch * 2, 0.0); sung.extend_from_slice(&b.voice[used / ch * 2..(used + n) / ch * 2]) }
                    mixed.extend_from_slice(&b.data[used..used + n]);
                    let done = used + n == b.data.len();
                    q.taken = (song, at + (n / ch) as f64 / d.fmt.rate as f64 * speed);
                    if done { q.take(); } else { q.used += n; q.queued -= n / ch; }
                }
                if most > 0 { sh.feed.notify_one() }
                let (up, down) = (1.0 / long.min(d.fmt.rate as f32 * 0.25), 1.0 / long);
                // Down at once when someone starts talking, back up gently.
                let (room, quick, slow) = (f32::from_bits(sh.dip.load(Relaxed)).min(if sh.hark.load(Relaxed) { 0.12 } else { 1.0 }), 1.0 / (d.fmt.rate as f32 * 0.05), 1.0 / (d.fmt.rate as f32 * 0.45));
                let playing = q.playing;
                let over = q.over && q.blocks.is_empty();
                drop(q);

                hush(&mut mixed, ch, &mut sung, &mut less, 1.0 - f32::from_bits(sh.sing.load(Relaxed)), 1.0 / (d.fmt.rate as f32 * 0.06));
                d.shaper.run(&mut mixed, &tone.2);
                sh.scope.hear(&mixed, ch, d.fmt.rate);
                for f in mixed.chunks_exact_mut(ch) {
                    if gain != want { gain += (want - gain) * 0.004; if (want - gain).abs() < 1e-5 { gain = want } }
                    if dip != room { dip += (room - dip) * if room < dip { quick } else { slow }; if (room - dip).abs() < 1e-4 { dip = room } }
                    let in_ = if rise > 0 { rise -= 1; 1.0 - rise as f32 / whole } else { 1.0 };
                    level = if playing { (level + up).min(1.0) } else { (level - down).max(0.0) };
                    let k = gain * dip * in_ * level * level;
                    if k != 1.0 { for s in f { *s *= k } }
                }
                d.limit.run(&mut mixed, ch, d.fmt.rate);
                if !playing && mixed.len() < most * ch { level = 0.0 }
                (playing || level > 0.0, over)
            };
            let real = mixed.len() / ch;
            // Exclusive mode wants its whole buffer every time, and a fade needs somewhere to go.
            let short = real < space && (d.full || !playing || tail > 0 || !d.running);
            if short {
                if playing && !over { if let Some(m) = marks.back() { marks.push_back(Mark { frame: d.written + real as u64, song: m.song, at: m.at, speed: 0.0 }) } }
                mixed.resize(space * ch, 0.0);
                // Run dry in the middle of a sound: let it fall away, and come back as gently, so there's no click.
                if playing && !over && real > 0 {
                    let (had, rest) = mixed.split_at_mut(real * ch);
                    let end = &had[(real - 1) * ch..];
                    for (i, f) in rest.chunks_exact_mut(ch).take(whole as usize).enumerate() { for (s, l) in f.iter_mut().zip(end) { *s = l * (1.0 - (i + 1) as f32 / whole) } }
                    rise = whole as usize;
                }
            }
            let ends = mixed.len().checked_sub(ch).map(|i| mixed[i..].to_vec());
            for f in mixed.chunks_exact_mut(ch) {
                if tail == 0 { break }
                tail -= 1;
                for (s, l) in f.iter_mut().zip(&last) { *s += l * tail as f32 / whole }
            }
            if tail == 0 && let Some(e) = ends { last = e }
            if !mixed.is_empty() {
                pack(d.fmt.kind, &mixed, &mut bytes, &mut seed);
                d.render.write_to_device(&bytes, None).map_err(say)?;
                d.written += (mixed.len() / ch) as u64;
            }
            if !d.running { d.client.start_stream().map_err(say)?; d.running = true; }

            // What's being heard right now?
            let now = d.heard();
            while marks.len() > 1 && marks[1].frame <= now { marks.pop_front(); }
            if let Some(m) = marks.front() && m.frame <= now {
                let at = m.at + (now - m.frame) as f64 / d.fmt.rate as f64 * m.speed;
                let new = m.song != heard_song;
                heard_song = m.song;
                let mut q = sh.lock();
                q.heard = (m.song, at);
                if q.age == gen_seen && (new || said.elapsed() > Duration::from_millis(480)) {
                    said = Instant::now();
                    let _ = tell.send(if new { Event::Song(m.song, at) } else { Event::At(at) });
                }
            }
            if !playing || over {
                let end = d.written;
                drain(d, end);
                return Ok(over && playing);
            }
            Ok(false)
        };
        let done = round();
        let stop = match done {
            Ok(ended) => {
                let mut q = sh.lock();
                if ended && q.over && q.blocks.is_empty() && !q.busy && q.cmds.is_empty() { q.playing = false; heard_song = 0; level = 0.0; let _ = tell.send(Event::Ended); }
                !q.playing && level == 0.0
            }
            Err(e) => {
                dev = None;
                marks.clear();
                fails += 1;
                // A device that vanished: go back to where we were and try again, on whatever Windows now calls the default.
                if fails <= 3 { std::thread::sleep(Duration::from_millis(300)); sh.send(super::engine::Cmd::Again); let mut q = sh.lock(); q.blocks.clear(); q.used = 0; q.queued = 0; }
                else { fails = 0; sh.pause(); let _ = tell.send(Event::Trouble(e)); }
                continue;
            }
        };
        if stop {
            if let Some(d) = dev.as_mut() { let _ = d.client.stop_stream(); let _ = d.client.reset_stream(); d.running = false; d.written = 0; }
            marks.clear();
            last.fill(0.0);
            tail = 0;
            rise = 0;
            level = 0.0;
            if settings.mode == Mode::Exclusive { dev = None }
        }
    }
}

/// Waits until everything up to `end` has been heard.
fn drain(d: &Dev, end: u64) {
    let begun = Instant::now();
    if d.full { std::thread::sleep(d.buffer * 2); return }
    while d.heard() < end && begun.elapsed() < d.buffer * 3 { std::thread::sleep(Duration::from_millis(5)) }
}

/// Asks Windows to put this thread ahead of ordinary work, so a busy computer doesn't make the music stutter.
fn boost() {
    use windows::{Win32::System::Threading::AvSetMmThreadCharacteristicsW, core::w};
    let mut n = 0;
    let _ = unsafe { AvSetMmThreadCharacteristicsW(w!("Pro Audio"), &mut n) };
}
