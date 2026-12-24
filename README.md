# Music player

"Nocturne" is a placeholder name. **The real app is in [`app/`](app/README.md)**, built from the Combined mockup.
The rest of this page is about the prototype and mockups, kept for reference.

## The prototype

A clickable prototype of the look: a deck that plays holographic data discs.
Albums are cartridges, listening upgrades their discs, and the room is a signal
grid that moves with the music. "Nocturne" is a placeholder name.

The first look (Lunamere-style cards) is kept in `archive/look-1-cards`.

## Mockups

`http://localhost:5180/mockups/index.html`: ideas to click around in, one tab
each. No sound, and nothing is saved.

**Combined** is what the app is built from, "for now" (Cecil, 2026-12-24) (`mix.js`, `mixpanes.js`, `mixwheel.js`, `mix.css`; opens first): the shortlist as one player. Loose is the frame, and any pane can hold any of the others.

- Panes: Songs, Ridge, Booklet, Browser, Cascade, Wall, Tempo, Tonight, Departures, Now playing, Lyrics. One list and one set of filters for all of them
- Click a pane's name to put something else there. Drag it onto another pane's name to trade places, or anywhere else to float it. Stretch an edge and the neighbours give way
- Looks: Light, Night OS and Terminals (amber only marks the song). "Over a game" is the rig's idea: small panes on top of a game. The wheel is on Q, the right mouse button, or its button
- The Strip isn't in it: it needs to be made light enough first
- Its panes are new code based on the kept mockups, which are unchanged. About 2% of one core when idle, with software drawing

Cecil's shortlist, 2026-12-24 ("the best we've gotten mocked up"), in their order:

- **Tablet: booklet** (`booklet.*`): songs in chapters, like sleeve notes, with each cover beside its songs
- **Tablet: browser** (`browser.*`): genres, artists and albums in trays above one big song table
- **Tonight** (`tonight.*`): a real-time playlist timeline
- **Departures** (`board.*`): the song list as a departures board
- **Cascade** (`cascade.*`): genres, artists and albums narrowing down to the songs
- **Ridge** (`ridge.*`): every song's waveform drawn as a line of hills
- **Loose** (`loose.*`): separate floating panes, with three arrangements
- **Wall** (`wall.*`): albums stacked by year, genres and tempos; every graph is a filter
- **Terminals, refined** (`slate.*`): one big tablet carries every song, albums on slim terminals behind it. "Leaning too much into orange"
- **The Strip** (`strip.*`, `street.js`): as a visualizer option, if it can be made light enough to run. The queue is a street of neon signs over wet ground (one WebGL shader)
- **Night OS** (`os.js`): the player as a small desktop, with albums as windows
- **The rig** (`rig.js`): for the minimalist setting
- **The wheel** (`wheel.js`): an add-in, whatever the main screen is: a radial menu over a game

Shared code: `depth` (booklet, browser), `glow`, `kit` and `hue` (Tonight, Departures, Cascade, Ridge, Loose), `lumen` (Wall). Booklet and browser draw only when something changes; the rest start in Lite, because on Overdrive they redraw all the time.

The other 21 (Sketches, Folio, Light: kin, Projector: arc and carousel, Tablet, Projector table, Voxel, Loom, Orrery, Drum, Prism, Fan, Globe, Pocket, Beam, Core, Songfield, Terminals, Holograms, Lunaris moves in) are in `archive/look-24-the-rest`. They still work, at `/archive/look-24-the-rest/index.html`; that folder has its own copy of the shared code. Of those, Cecil had earlier called Holograms and Terminals future skins and Voxel a future visualizer.

The `archive/keep-*` folders are untouched copies of mockups as they were when Cecil said to keep them.

Turned down, and kept in `archive`:

- `look-3-scenes`: Takeover, the city, the booth. Visualizers more than interfaces.
- `look-4-tools`: patchbay, loadouts, the terminal.
- `look-5-screens`: the Fold, the Cockpit.
- `look-6-objects`: Ghost, Skins, the Chassis, Pirate Signal.
- `look-7-worlds`: Infection, The Net, Character Select, The Exchange, Deep Zoom.
- `look-8-hotter`: a hotter, busier take on Holograms (files only, no page).
- `look-9-slabs`: Slabs of light, kept on purpose as a good idea. Open it at `/archive/look-9-slabs/index.html`.
- `look-10-solid-light`: one wall of mixed-size blocks of light. Glass was closer. Open it at `/archive/look-10-solid-light/index.html`.
- `look-11-glass-racks`: clear glass panes in racks. Read as solid glass, and the layout wasn't right. Open it at `/archive/look-11-glass-racks/index.html`.
- `look-12-afterglow`: slabs of pure light that break into dots. Very far from the look we want. Open it at `/archive/look-12-afterglow/index.html`.
- `look-14-lines-table-visor-corridor`: Table's look may return as a visualizer.
- `look-15-stacks-to-hive`: Stacks, Codex, Layers ("kind of cool"), Console, Lens, Index, Keys, Hive.
- `look-16-relay-to-spines`: Relay, Helix, Pulse, River, Chord, Canopy, Radar, Spines.
- `look-17-pull-to-combo`: Pull focus, Signal path, Folding screen, Sentence, First light, Combination. Some had a good direction with depth.
- `look-18-glass-stack`: "the WORST".
- `look-19-swell`: "awful".
- `look-20-marquee-columns-evening`: made after a review of every kept mockup: one huge song at a time, a list that is its own chart, and drawing the tempo of a night. None kept.
- `look-13-manifest`: a plain sortable track list. "Absurdly plain". Open it at `/archive/look-13-manifest/index.html`.
- `look-21-folio-variations`: covers first, browser first, more hologram.
- `look-22-front-logbook-orbit`: Front page, Logbook, Folio in orbit.
- `look-23-hardline-steps-tower-system`: Hardline, Steps, Night block, Sound system.

## Power

- **Overdrive:** everything on.
- **Lite:** the same shapes, but no shader, no animation and no per-frame
  drawing, for playing beside a game. The default when Windows has its
  animations turned off.
- **Background** (the real app only): the window closes to the tray and just
  the Rust engine keeps playing.

```bash
npm install
npm run dev     # http://localhost:5180
npm run build   # typecheck and production build
```

## What's real and what isn't

- **Real:** tags and covers from your files (embedded, then `cover.jpg` /
  `folder.jpg`, then a drawn stand-in), custom art, play counts, sizes, pins.
- **Stand-in:** the sound. It goes through the browser, so it isn't
  bit-perfect and can't play ALAC. `src/audio/engine.ts` is the only file the
  Rust engine has to replace.
- **Samples:** made-up albums, played by a small synth (`src/audio/synth.ts`).
- Music you add lasts until you reload. Its art and play counts are kept, and
  come back when you add the same folder again. Music files are never changed.

## Where things are

- `src/store.ts`: all state and actions
- `src/library.ts`: album types, foil thresholds, samples
- `src/lib/importer.ts`: reading music folders
- `src/lib/palette.ts`: colours from covers
- `src/room/Room.tsx`: the signal grid shader (Overdrive only)
- `src/audio/waveform.ts`: track shapes for the seek bar
- `src/ui/`: board, tiles, open album, list, player bar

The board draws every tile. The list only draws what's on screen; the board
needs the same before it meets a library of thousands of albums.

## Decided for the real engine

- MusicBee's audio settings are the benchmark: cover essentially all of them.
- The output mode is the user's choice, shared or exclusive. Exclusive silences
  other apps on the same device, so say so where it's chosen.
