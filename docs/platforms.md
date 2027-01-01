# Nocturne on Linux and Android

A plan, scoped on 2026-12-31 by reading the code. Nothing's been built for either yet, so what's marked **Unproven** is a guess until it's tried.

## The rules

- One repository and one codebase. No copies for each system: only what differs has a version for each
- Everything happens on a branch, `platforms`. `main` stays releasable, and each step is merged only once Windows is proven unchanged
- Code is moved before it's changed, in commits of their own, so any step can be undone alone
- Going online stays something the person turned on, on every system

**Windows is unchanged** when all of these hold: every test passes, the tests that compare sound sample by sample among them; the installer
builds; and the app's been used for a few minutes with sound in Shared and Exclusive, media keys, the tray, small Lunaris and a voice command.

## What's tied to Windows

The engine is about 18,100 lines of Rust, and some 3,500 to 4,000 of them only work on Windows. Most are in files of their own.

| What | Where | On Linux |
|---|---|---|
| Sound output | `audio/output.rs` | PipeWire, and ALSA for what Exclusive does. The biggest piece |
| Media keys, tray, starting with the system | `desk.rs` | MPRIS, a tray icon through Tauri, an autostart file |
| Following other players | `guests.rs` | MPRIS as well |
| Turning down for people talking | `mixer.rs` | PipeWire knows who's making sound. Later |
| Voice commands | `hark.rs` | A recognizer that runs on this PC. Which one is open. Later |
| Saved keys | `companion.rs` | The desktop's keyring (Secret Service) |
| WMA, and AAC from radio stations | `decode/wma.rs`, `live/aac.rs` | AAC with Symphonia, which is there already, where it can. WMA needs GStreamer or FFmpeg, or is left out |
| Converting | `convert.rs` | FLAC and WAV first. MP3 and AAC need encoders of their own |
| How bright HDR goes | `bright.rs` | Asked from the compositor. See below |
| Lunaris on other windows, and peeking | `sitting.rs`, `peek.rs` | Left out. She sits inside the pane, which the page draws (`luna/sitting.ts`) |
| Taking the window down in the tray | `away.rs` | The queue that plays on is shared. What talks to WebView2 isn't |
| Small things | `lib.rs`, `cue.rs`, `parcels.rs`, `tags.rs`, `pocket.rs`, `choir.rs` | Clipboard, staying awake, thread priority, old text encodings, file times, free space |

The window is some 16,300 lines of TypeScript and mostly carries over. About 35 lines of it say "Windows". Settings a system doesn't have are
hidden there, not grayed out.

### File paths

`library.rs` stores paths as Windows writes them, splits them at `\`, and takes upper and lower case for the same. Linux does neither. This is
spread through shared code, so it's the riskiest part to change, and gets tests first.

## Taking your library along

Songs are known by their path. After a move from `D:\Music` to `/home/you/Music`, every one would look new, and its plays, stars, playlists
and history would stay with songs that are gone. So there has to be a **Move library**: pick where the old folder is now, see how many songs were
found, and only then change anything, with a backup of the library first. It's useful on Windows too, for a new drive.

The same goes for anything that's moved by copying the data folder. Saved keys don't come along, on purpose.

## The steps

### 1. Separate (Windows only, nothing new to see)
- A folder for each system under `src-tauri/src/system`, with the same functions in each. The Windows files move there as they are
- `windows`, `wasapi`, `webview2-com` and `windows-registry` are only asked for on Windows
- Done when Windows is unchanged

### 2. A bare Linux build, to find out early
- It opens, reads a folder and plays through PipeWire. Everything else says it isn't there yet
- GitHub builds it on every push, so Windows work can't break it
- **Unproven, and the reason this comes second:** the page runs in WebKitGTK there, not Chromium. The rooms, glass and visualizers may be slower, and
  HDR may not get through even on a desktop that has it
- If it's too slow, choose before going on: lighter drawing on Linux, or a shell that brings Chromium

### 3. Android, downloads first
- An app of its own in the same repository, which starts from the phone page (`src/phone`) and pairs with the PC as that does
- A small test first: music that keeps playing with the screen off, with controls on the lock screen
- Then: choose albums and playlists, copy them over at home, play them anywhere, and send plays and stars back
- Full Nocturne on a phone, without a PC, isn't part of this

### 4. Finish Linux
- Media keys, tray, keyring, Exclusive, converting, Move library, then voice commands and HDR
- Ready to switch when a week of normal use needs nothing from Windows

## Away from home

Downloads need nothing. Streaming from further away only ever goes through a private network of the person's own, such as Tailscale or WireGuard.
The phone server speaks plain HTTP, which is fine inside one of those and never on the open internet: no port forwarding, and no server of ours.
It listens on one address now, so it would have to be told to use that network's.

## The first Linux machine

A Steam Deck, so SteamOS: KDE in Desktop Mode, and Gaming Mode. It's tried by hand there, with a build from GitHub and a short list of what to look at.
What can be tested without a screen or a sound device runs on GitHub's Linux machines.

- **Installed as a Flatpak.** The system itself is read-only on a Deck and updates replace it, so that's the way that lasts
- The screen is 1280 by 800, and small. The window already goes down to 420 by 560
- Its processor and graphics chip are modest and run on a battery, so it's an honest test of the rooms and visualizers
- Only the OLED model's own screen has HDR
- Gaming Mode shows one program at a time, by touch or controller. Desktop Mode comes first

## To decide

1. Whether WMA matters enough to bring a decoder for it
2. How the Android app gets to people: from GitHub's releases, or a store as well
3. Whether Gaming Mode gets a layout of its own
