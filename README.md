# Nocturne

A music player for Windows. Holographic, loud about it, and quiet when you're not looking: nothing is drawn while nothing changes.

- **Sound:** shared or exclusive output, gapless, ReplayGain, crossfade, and an equalizer with up to 32 bands
- **Formats:** FLAC, ALAC, WavPack, APE, WAV, AIFF, DSD, MP3, AAC, WMA, Opus and Ogg Vorbis
- **Panes you arrange yourself:** songs, albums, lyrics, history, a map of your music, radio, podcasts, and more
- **Every color is yours to change**
- **Two small windows** and a see-through mode for playing over a game
- **Lunaris**, who finds songs and makes playlists, if you give her a language model
- **Offline by default.** Radio, podcasts, online lyrics and cloud models go online only when you use them or turn them on

## Install

Get the newest `Nocturne_…_x64-setup.exe` from [Releases](https://github.com/theyoshix/Nocturne/releases). It installs for you only, so it
doesn't ask for administrator rights. It isn't code-signed, so Windows may warn about it: More info, then Run anyway.

Your library stays where it is when you update or uninstall, unless you tick the box to delete it.

## Build

Needs Node 24, Rust and Tauri's [Windows requirements](https://tauri.app/start/prerequisites/).

```bash
cd app
npm install
npm run app         # try it
npm run app:build   # make the installer
```

[app/README.md](app/README.md) explains the code. `mockups/`, `archive/` and `src/` are the ideas it grew out of, with
[their own page](mockups/README.md).

## License

[MIT](LICENSE) for the code. Lunaris and her pictures aren't included in that.
