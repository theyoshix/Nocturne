# Nocturne

The music player. Tauri 2, a Rust engine (`src-tauri/`), and plain TypeScript for the window (`src/`).

```bash
npm install
npm run app         # the app, with live reload (the finished build lands in src-tauri/target/release/nocturne.exe)
npm run app:build   # the installer. Clears out old build files first (scripts/tidy.mjs)
npm run check       # types, and that no color is written in by hand
cd src-tauri && cargo test   # the engine and the library
```

`npm run dev` opens the window in a browser at `http://localhost:5190` with made-up albums and no sound (`?songs=20000` for a big
collection, `?empty` for a first run). `NOCTURNE_DATA` points the app at another library folder, for testing.

## Installer and releases

- `npm run app:build` makes `src-tauri/target/release/bundle/nsis/Nocturne_…_x64-setup.exe`. Its settings are in `tauri.installer.conf.json`,
  and `scripts/notices.mjs` collects everyone’s licenses for it (`licenses.txt` beside the program)
- It installs for one person, without administrator rights. The library is in `%APPDATA%\app.nocturne.desktop`, which updates leave alone
- `.github/workflows/release.yml` builds a draft release on GitHub, and says at the top how to make one. The files are signed so that Lunamere
  can tell an update is real. Nocturne itself never looks for updates

## Colors

- `src/theme/tokens.ts` is the list of every color: 12 **keys** each look must choose, and the **parts**, worked out from the keys
  unless a look or the person changes them. Settings > Look is built from this file, so a new token shows up there by itself.
- `src/theme/looks.ts` has the looks (Hologram, LoFi, Orbit, Deep Station, Blackout for OLED screens, Daylight). A look also has a shape: corners, edges,
  fonts, backdrop. `CORNERS` in `tokens.ts` lists the ways a corner can be cut; any look can wear any of them (Settings > Look).
- CSS uses `var(--token)`. Drawings use `ink('token')`.
- `npm run check` fails on a color written anywhere else, a token that doesn't exist, or one nothing uses. Measurements that a pane
  works out for itself are named `--at-…`.

## The window

- `src/frame.ts`: panes, arrangements, moving and stretching. `src/panes/`: what a pane can hold (`index.ts` is the list)
- A pane's title opens `src/panepick.ts`, which has a drawing of every kind of pane, in groups. The drawings, the groups and the other words that
  find them are in `src/panes/pictures.ts`, and a new kind of pane won't compile without its own
- `src/library.ts`: one list, one sort and one set of filters for every pane. `src/player.ts`: what's playing and what's next
- `src/wheel.ts`: the wheel (Q). What lights up is worked out from the same rings it's drawn with, so it's always what's under the mouse
- `src/slim.ts` and `src/mini.ts`: the two small windows, one line or the whole player. The full window does no work while one's showing
- While someone's singing, Slim shows the line that's being sung, which counts as having lyrics open. For OLED screens a small window moves by a
  pixel a minute (`creep` in `lib.rs`), and where you put it is still what's remembered
- `src/float.ts`: how a small window turns see-through when left alone, and lets clicks through. Windows does both (`Veil` in `lib.rs`)
- `src/mix.ts`: shuffle, repeat and volume, inside Now playing
- `src/pointed.ts` lights up what belongs to the thing you point at in the other panes, `src/hologram.ts` lifts an album's cover and fans out its songs,
  and `src/theme/index.ts` lets the playing cover color the panes (Settings > Look > Cover light, on to begin with)
- `python scripts/icon.py` draws the icon and makes every file with it in `src-tauri/icons`, the installer's pictures too. `icons/choices` has it in other
  colors: change `WORN` and run it again to swap. `face` in `desk.rs` gives Windows the sizes it asks for
- `src/dome.ts` has the rooms behind Hologram, LoFi, Orbit and Deep Station, whose own lamps take the colors of the cover. `scripts/relight.py` makes the two files of each
  from three pictures of the same room, with its lights off, the main ones on, and the others on. `scripts/water.py` goes first for Deep Station, whose water was too blue for warm covers.
  It also has a picture for when the cover doesn't light it
- `src/designs/`: other ways for Now playing to look (Settings > Look > Now playing). A design draws behind the pane's own names and buttons, round where
  the cover and the song's shape are, so it works at any size. `glass.ts` has the observatory's instruments, `rainy.ts` LoFi's rainy window.
- `src/panes/spines.ts`: the shelf in Songs when it's sorted by album (Settings > Look > Album spines). Only spines that can be seen are there.
- `src/dress/`: a version of every pane for Hologram, LoFi, Orbit and Deep Station (Settings > Look > Matching panes). `glass.ts` draws the visors and portholes. `index.ts` says what each pane's made of and where the
  lamps are in each picture, `dress.css` has the shapes, `rain.ts` draws LoFi's rainy glass, and `src/theme/stuff.ts` has the colors.
- `src/experiments/`: things being tried out, off to begin with (Settings > Experiments). `frames.ts` has outlines that aren't boxes, and says how to
  take them out again
- Built-in arrangements never change: what's done to one on screen is kept apart (`now` in `frame.ts`) until it's saved as one of your own. Ctrl+Z takes back the last thing done to the
  panes or the queue, whichever was later
- There's no bar along the bottom: panes, arrangements and looks are on the right-click menu, which every pane's own menu ends with, except a song's
  and an album's, which are kept `short`
- `src/words.ts`: the lyrics of the song that's on, and looking for others
- `src/radio.ts`: the stations on the dial, finding more, their logos, and the names of songs they've played. `src/panes/radio.ts` is the pane.
  A station that's on is `player.live`, and `player.track` then hands out a stand-in song for it, so every place that shows a song shows a
  station too. The queue stays underneath, untouched, to go back to
- `src/podcasts.ts`: the shows you follow, what there is to hear, finding more, downloads and what comes after an episode.
  `src/panes/podcasts.ts` is the pane, and `src/notes.ts` turns an episode's notes into something with links and times to press. An episode
  that's on is `player.pod`, beside `player.live`; `player.aside` is whichever of the two there is, and the queue waits under both
- `src/menu.ts`: every menu. `onMenu(element, …)` gives something a right-click menu; `src/actions.ts` has what goes in them. An item with
  `more` opens a submenu beside it when it's pointed at. `src/round.ts` places the same buttons around a cover, for menus with `art`
  (Settings > Look > Song menu)
- `src/native.ts`: nothing of the browser's own is ever shown. Write `title` as usual and our tooltip takes it over; `<select>` is restyled;
  text boxes get our menu and suggestions; `src/theme/picker.ts` picks colors. `npm run check` fails on color inputs, datalists and alerts
- `src/smart.ts`: smart playlists, which are rules instead of songs. The ones under "Made for you" are built in
- `src/keys.ts`: everything a key can do, and which keys do it. Anything added to `ACTS` shows up in Settings > Controls by itself
- `src/desk.ts`: tells Windows what's playing. `src/route.ts`: what the sound goes through on its way out
- `src/backend.ts`: everything the window asks of Rust. `src/dev/pretend.ts` stands in for it in a browser
- Nothing draws unless something changed. Long lists only make the rows on screen

## Settings

- `src/store.ts` holds every setting and how it starts out, in three groups: `prefs` belong to the window, `audio` goes to the sound
  engine, `options` go to `src-tauri/src/desk.rs`. `setPrefs`, `setAudio` and `setOptions` save them and tell whoever listens
- Names in settings are short and standard (Clickthrough, Game Mode, Fade when idle), with a note only when the name isn't enough
- `src/settings/pages.ts` is the whole settings window written as a list: pages, cards, rows. A new setting is one `row(…)` there. Search,
  the button that puts it back, and hiding it when it doesn't apply come with it; `also` holds other words people search for, such as MusicBee's
- `src/settings/controls.ts` has the switches and sliders, `stages.ts` the picture at the top of each page, drawn from the real settings

## The engine

- One thread decodes ahead, one feeds the device; both sleep when there's nothing to do. No gap between songs
- Shared or exclusive output, any device, event or timer driven, buffer length, ReplayGain by song or album, and measuring songs that have none
- `src-tauri/src/audio/dsp.rs`: equalizer, crossfeed, balance, mono and the limiter that catches what would go over the top. All off, the sound isn't touched
- The equalizer has up to 32 bands of seven kinds, each at any pitch, width, slope and side. `src/eq.ts` has the same sums for drawing, and
  `the_window_draws_what_is_heard` fails if the two ever differ. `src/eqedit.ts` is its window, in a pane and in settings alike. It reads and
  writes Equalizer APO's format, which Peace and AutoEq use. The live sound behind the curve is only worked out while someone's looking
- `src/backdrop.ts`: what's behind the panes: the look's own scene, another look's, the album cover, Lunaris’s room or a picture of yours (Settings > Look).
  Pictures are copied into the data folder's `walls`, and dimmed and blurred once into a canvas, so they cost nothing while they're there
- Crossfade, a pause or a mix between songs. Songs that follow each other on an album run straight on unless told otherwise
- `src-tauri/src/audio/blend.rs`: mixing. It listens to this song and the next while this one plays, picks where they meet, and mixes the
  overlap ahead of time. The tempo slides from one song's to the other's in there, so not a sample is changed on either side of it, and
  `nothing_outside_a_mix_is_touched` proves it. What can't be lined up is crossfaded.
  While Karaoke is on, the singing goes through the same mix next to the music, so it can be turned down there too. It comes from the file Karaoke's
  helper makes for each song. If that isn't there in time it's a crossfade, and without the vocal model it's guessed from the mix
  Vocal handoff listens to just the overlap with the vocal model, in a helper that's gone afterwards, and mixes it again with one singer at a time. The music changes speed there, and the voices don't
- `src-tauri/src/desk.rs`: the icon by the clock, Windows' media panel and media keys, shortcuts that work in any program, starting with
  Windows, and noticing new music in the folders
- FLAC, ALAC, WavPack, APE, WAV, AIFF, DSD (DSF, DFF, and inside WavPack), MP3, AAC, WMA, Opus, Ogg Vorbis. Each kind of file has a
  reader in `src-tauri/src/audio/decode/`, behind one small interface
  - WavPack is its official C library, in `vendor/wavpack` (reading only). It needs the C++ build tools Tauri already asks for
  - WMA goes through the decoder in Windows. `src/asf.rs` reads its tags
  - DSD is turned into 88.2 or 96 kHz samples
- `src-tauri/src/words.rs`: lyrics. A song's own come first (a `.lrc` beside it, or its tags). LRCLIB fills the gaps, only when that's switched
  on and the Lyrics pane can be seen, one request at a time, and what it finds is kept in the library. Besides the radio, podcasts, finding tags and Lunaris’s cloud models, `Web::get` is the only thing in Nocturne that goes online
- The library is SQLite, with covers kept small beside it. Stars, hearts and playlists live in the library too, not in your files.
  It keeps a copy of itself every week in `copies/`, the newest four

## Lunaris

She finds songs, makes playlists and queues things up, in her own pane (T). She needs a language model that can use tools.

- `src-tauri/src/companion.rs` is her only way out. It refuses any server that isn't on this PC or your own network unless cloud models are
  switched on, never follows a redirect, and sends an API key only to the server it was saved for. Keys are in Windows Credential Manager,
  and the page can't read one back
- `src/lunaris.ts` holds everything she can do, in `TOOLS`. None of them touches a file or a tag, or deletes anything, and of the settings only looks and what's about herself. `main.ts` hands her what's in the window (`luna.hands`), and `src/luna/guide.ts` is what she knows about using Nocturne. [What they are](../docs/lunaris-tools.md). Search,
  Playlists, Queue, Playback and Nocturne are each Allow, Ask or Off, and what's off isn't offered to the model at all. She can only use songs a search
  has shown her, never sees where files are, and what she does can be undone, except skipping, pausing and going back
- With a cloud model, each request is shown before it goes, exactly as it'll be sent, unless you say otherwise
- Chats aren't saved. Notes about your taste are only kept with Memory on
- `src/dev/brain.ts` is a pretend model for the browser preview. `cargo test -- companion` checks the rules above against pretend servers

### How she moves

- When there's room for all of her in the pane, she moves: `src/luna/live.ts` plays `src/luna/lunaris.anima`, the same drawing cut into 31 pieces
  and rigged. What she puts between asterisks is acted out (`ACTS`, matched by words, so *ears droop* and *smiles and waves* both work), she
  talks, thinks and listens, her eyes follow the mouse over her, and a click gets a gesture. None of that needs a language model but the talking
- She's drawn only while she's doing something and for a few seconds after. Settings > Lunaris > Motion can have her moving all the time, when she
  also sways to the beat, or never. With Animations off she doesn't move either
- Your own picture can be a transparent PNG or WebP, which stays still, or a model exported from Vis Anima (`.anima`), which moves. A model gets
  a still picture of itself for everywhere else, made when it's added
- `node scripts/lunaris/build.mjs` makes her model and `lunaris.webp` again from the drawing. `cut.py` cuts it up and paints what was hidden, by
  points placed by hand, so it's for this one drawing only: a new one is easier to rig in Vis Anima itself and add in Settings. It needs Vis Anima
  beside this project, or its folder in `VIS_ANIMA`, and Python with numpy and Pillow
- `node scripts/lunaris/build.mjs player` bundles the part of Vis Anima that plays her, as `vendor/vis-anima.js`

Small Lunaris, who sits on things, has [a page of her own](../docs/lunaris.md).

## Backgrounds and colors

- `src/crop.ts` crops a background. The picture is never cut: only the part that shows is remembered. `lay` shows that part in a small box
- `src/luna/who.ts` is whose place it is. A `.mascot` file takes Lunaris's: name, pictures, slim-window poses, background, looks and a way of talking,
  in one file to drop on the window or add under Settings > Lunaris > Mascot. `scripts/mascot.py` makes one ([the guide](../docs/mascots.md)), and
  `src-tauri/src/mascots.rs` unpacks it into `mascots/` in the library's folder. Only pictures are unpacked, and nothing in it can run.
- Small Lunaris wears boots in The Strip and takes them off anywhere it doesn’t rain (Feet, in Settings > Lunaris). In pajamas (Outfit) there are no boots, in The Strip either. Each outfit is a picture
  of its own that `scripts/sitting.py` makes from a .json in `scripts/lunaris`, and `dressed` in `who.ts` picks one
- `src/slime` is for a mascot's look that says `drip`: slime on the panes, the cover and the slim window, and a scene of it in the Theater.
- `src/luna/art.ts` is Lunaris's picture. She comes with two: at her desk, which is the usual one and stays still, and in armor, which moves. Yours are kept in `art/` in the library's folder, framed once for her portrait and once for her face
- `src/theme/picker.ts` is the color picker, everywhere there's a color to pick

## History

- `src-tauri/src/history.rs` writes down every listen: what it was, when, how much of it was heard, and where it came from. A listen is saved
  once it's gone on for five seconds and brought up to date every twenty, so a crash costs next to nothing. `Ear` follows one at a time
- Songs you have go by what they're called now. Songs that aren't yours (radio, other programs) keep the name they came with
- `src/panes/history.ts` is the pane (H): a lunar calendar, a moon for each day, lit by how long there was music. A full moon is one of your
  longer days, and the pane says how long that is. It's drawn on a canvas, with one button that follows the mouse and the arrow keys over it
- It feeds “On repeat” and “Forgotten” under the playlists, and Lunaris can look things up in it. Settings > Library turns it off or clears it

## From MusicBee

- `src-tauri/src/bee.rs` reads MusicBee's library file and adds its play counts, skips, stars and hearts (Settings > Library > Import from MusicBee). The file is
  only read. What was brought over is written down in the `bee` table, so doing it again adds only what's new, and stars given here win
- Songs are matched by where they are, or by folder and file name if the rest has changed. Playlists come over as M3U

## Other programs

- `src-tauri/src/guests.rs` listens to what Windows is told by Spotify, browsers and other players, the same news that's behind the volume
  pop-up. It sleeps until Windows has something to say, and nothing goes online. Nocturne shows it while it's quiet itself: cover, colors,
  lyrics (if finding them online is on), Slim, history and the seek bar where the program allows it. The equalizer can't touch it
- In browsers, music sites always count and plain videos don't, unless “Browser videos” is on. Video names are tidied into artist and song
- `player.guest` in the window sits on top of whatever Nocturne had on, and that comes back paused when it goes. `player.mine` is the song in
  your library that's on, whoever's playing it, and `player.ours` is what Nocturne has on itself, which is all Windows is told about
- `cargo test -- --ignored device_hears_another_program` plays silence the way other programs do and checks that it's noticed

## The Theater

- On the way out the last picture stays in front while the window goes back to its size and the panes are laid out and painted behind it, once. Then it fades (`leave`)
- F, or the button in Now playing: one picture that moves with the music, over the whole screen, which stays awake while music plays. Right-click
  or the bar picks the scene, and Esc goes back. `src/theater/index.ts` is all of that. `SCENES` in `src/visual/index.ts` is the list, and a scene is one file
- `mood.ts` says what the music's doing. Your own songs have been heard to the end before they start, so the beats and drops are known ahead: the
  lights go down over the eight beats before a drop, and come back on it. A station's sound gets
  here a few seconds before it's heard, and `src-tauri/src/audio/pulse.rs` finds its beats and many of its drops in that. Episodes only have
  what can be heard right now, and other
  programs' sound can't be heard at all, so there the picture just breathes
- Cover: the art as light. The Strip: the queue as signs in a street in the rain; the mouse wheel walks down it, and a click plays a sign.
  Its rain comes down harder where the sound is loud, low notes left and high ones right, lands on the beat, and hangs in the air before a drop.
  The city behind it is `skyline.webp`, 640 pixels across, which `scripts/skyline.py` makes from a big painted one: it finds the real pixels, and
  what's a window, a neon tube, a sign, a billboard or sky, so all of those can be lit by the music.
  Its weather follows the song: drizzle and mist where it's quiet, a downpour where it's loud, the moon in a quiet stretch or a long one without
  singing, and lightning on a drop
  On stage: Lunaris sings in front of a wall of lamps with the cover on it, in one of two outfits. The picture is drawn as small as her own dots
  and enlarged by whole pixels, so it costs next to nothing at any size. She sings along with the singer: with karaoke's vocal model, a helper
  goes through each song once while she's on stage, and keeps a byte for every 40 ms of how loud and how open the singing is. That's about 6 KB
  a song, 50 MB at most, and no sound. Until it's done or without the model, her mouth follows lyrics with times, or else the part of the sound
  that voices are in. `src/theater/lips.ts` reads it. Whoever else is here sits on the amp. `src/theater/idol.ts` moves her, `scripts/idol.py` cuts her
  pictures into the parts for that, and `scripts/idol-export.py` makes large cutouts, animations and emojis of her
  Voxel: the art in 4,096 columns, with the song lying around the front. Holograms: a solid for every kind of music, with the art wrapped around it
- Nothing large may flash more than three times in a second, because that can bring on a seizure. No scene flickers, and in very fast music
  `calm` in `mood.ts` has every scene's light sink slowly between the beats.
- Keys: left and right seek, up and down are the volume, Page Up and Page Down or 1 to 9 pick a scene, and F11 is the full screen. An act in
  `src/keys.ts` can say `when` its key is for it. The rest of the time that key is left for whatever else wants it
- They're written for WebGL as it is, without a library. It draws 60 times a second at most, and not at all once the music's stopped. At 4K
  The Strip takes an RTX 4090 half a millisecond per picture. `sharp` in `gl.ts` measures that, and draws less sharply on slower cards

## Visualizers

- The pane and the Theater open a gallery of them (`src/visual/gallery.ts`). Each has a picture in `src/visual/previews`, 960 × 540, named after
  the scene, so a new scene needs one too
- Spectrum, Scope and Tunnel draw the sound itself. They're scenes too, in `src/visual`, and `src/panes/visual.ts` shows any scene in a pane.
  Going from one to the other, the same picture moves over and goes on
- The window asks for the `sound` command with every picture: how loud each pitch is, then 2,048 moments of left and right. The engine keeps the
  last bit of what it plays only while somebody asks, and sends what's coming out of the speakers about now
- They draw 60 times a second at most, half that in the pane while you're in another program, and not at all when the music's paused or they're
  out of sight. Without a graphics card it's 10 times a second and less sharp, because then the processor has to draw every dot
- Colors are the `vis-` tokens, or the cover's

## Karaoke

- K: the lyrics as big as they fit, filling up word by word over whichever scene you like, with a count of four before the singing starts. It
  counts as having lyrics open. `src/theater/karaoke.ts`
- Vocals, in the bar, is how much of the singer is left. `src-tauri/src/audio/voice.rs` takes whatever's in the middle, in the range of a voice
  and not a drum hit. That's a good guess and no more: a lead guitar in the middle goes too, and echoes to the sides stay. Mono songs have no
  sides to compare, so they're left alone
- While it's off, or Vocals is at 100%, the sound isn't touched, and that's tested to the bit. `cargo test -- voice`

## In the tray

- Twenty seconds after the window's hidden it's taken down completely (`src-tauri/src/away.rs`), which brings Nocturne from about 460 MB to 50.
  Rust plays on by itself from the same queue. Settings > System > Memory saver turns this off
- If the page's process dies, the page starts over in the same shape and the music goes on (`watch` in `away.rs`). Not twice within a minute. What happened is in `problems.txt`,
  beside the library
- The window's asked first (`src/away.ts`), and it stays for whatever only it can do: a sleep timer, a Journey with a clock, an episode, a download, a question that's
  still open. Should Rust need it later on, it comes back without being shown
- A minimized window asks its browser for less memory as well. `?tray` in the preview plays all of this through

## Voice chat and the mixer

- `src-tauri/src/mixer.rs` reads Windows' volume mixer. While someone talks on Discord, Zoom, Teams and so on, the music goes down to a level you
  pick, and back up about a second after they stop. It only looks while music plays, and only often (14 times a second) while a call is on
- A program has to have had its sound open for three seconds before it counts, so the ping of a message doesn't do it
- Windows has its own way of turning music down during calls. With Ducking on, Nocturne tells Windows not to, so it doesn't happen twice
- While another program's playing, the volume in Nocturne is that program's volume in the mixer
- `cargo test -- --ignored device_makes_room` plays noise at a volume of nothing and checks that it's noticed

## Voice control

- Hold V, say it, let go. For a key that works in a game, set the global one under Settings > Controls. `src-tauri/src/hark.rs` has every
  phrase (`SAY`) and what goes before a name (`VERBS`); what was asked for becomes a `press`, so it works while the window's gone
- Windows' offline recognizer (SAPI) does the listening, with a grammar of those phrases and the library's names. Nothing goes online, and
  the microphone's only open while the key's held. Names in other scripts can't be asked for
- `src/voice.ts` does what a button can't: names, "volume fifty", and "something heavier" (`player.steer`, which goes by energy)

## Phone

- Settings > Phone lets a phone on the same Wi-Fi play the library in its browser. It's off until it's switched on. `src-tauri/src/pocket.rs` is
  the server; `phone.html` and `src/phone` are the page, which shares the library, search, playlists and look with the window
- A phone is paired by scanning a code, which works once and for five minutes. It then holds a key of its own. Only a fingerprint of the key is
  kept here, and Remove ends it. Songs are asked for by number, and nothing a phone sends can change a music file
- FLAC, MP3, AAC, Opus, Vorbis and WAV are sent as they are. The rest are unpacked to 16-bit WAV on the way out. Plays, hearts and history count
- It's plain HTTP, so somebody else on the same network could listen in. Don't open the port to the internet
- `cargo test -- pocket` only listens on this PC. `pocket_by_hand` serves the built page there for a browser

## New music and the want list

- Drop a zip on the window, or songs that aren't in your folders yet, and Nocturne shows what's in there first: albums, format, and which songs
  you have already (those start out unticked). Add files them under your music folder as `Artist\Album`, which you can change. Nothing you have is
  ever overwritten, the zip stays where it is, and calling it off takes away what was written so far
- `src-tauri/src/parcels.rs` reads zips itself. Only music, pictures and booklets come out of one, under names made here, so a path in a zip can't
  reach outside the folder. `cargo test -- parcels`; `real_zips` is skipped unless `NOCTURNE_ZIPS` names a folder of zips from elsewhere
- `src/parcels.ts` is the window for it
- The want list (`src-tauri/src/wants.rs`, `src/wants.ts`, `src/panes/wants.ts`) keeps songs you heard on the radio or in another app and don't
  have. W, or the bookmark in Now playing, puts the current one on it. Bandcamp or Qobuz opens in your browser only when you pick it from the
  menu. A song that turns up in your library, from a zip or any other way, is marked as found

## What it hears

- `src-tauri/src/audio/ears.rs` listens to a whole song and works out its tempo, key, energy (1 to 100) and dynamic range, and whether a lossless
  file was made from something worse: an MP3 (its highs stop dead), a lower sample rate, or 16 bits. MP3s at 256 kbps and up can't be told apart
  this way, so finding nothing isn't proof
- Tempo is tried against the genre first, because nobody can agree whether jungle is 170 or 85. A tempo in the file's own tags always wins
- It happens in the background, one song at a time with a rest as long after each, and waits while something fills the screen, such as a game.
  Settings > Library > Song analysis turns it off. Raise `VERSION` in `ears.rs` to have every song heard again
- `src/panes/stars.ts` is the Star map. `src/galaxy.ts` says where the stars go. Systems: artists are suns, their albums orbits, and genres regions.
  Yours: what you play and love is in the middle, and what you haven't in a while is at the edge
- `src/journey.ts` picks the songs of a Journey: from one song to another, changing tempo, energy and key a little at a time. Drag from a star to another, or press Journey
- `src/clock.ts` is a Journey with a clock: a mood to arrive at, and when. `toward` picks songs whose lengths add up to the time that's left, usually to a few seconds, and `clock`
  steers. When a song starts, or somebody skips, pauses or changes the queue, it adds up what's left, and plans the rest again if that's off by more than a minute. No timer runs
  for it, apart from one that ends it when the time comes while paused. Songs added by hand keep their turn, and playing something else ends the journey
- Right-click the column titles in Songs to pick columns. Smart playlists, autoplay and Lunaris use all of this as well
- `cargo test -- ears` makes ten songs with known tempos and keys and has them heard. `write_songs` and `files` are for trying it on real files

## Editing tags

- `src-tauri/src/cue.rs` splits a file that holds a whole album into its songs, going by a CUE sheet beside it or in its tags. `lib.path` gives such a song as `album.flac|300-9000`, which `Source::open` understands. Use `cue::file` where the file itself is wanted
- `src-tauri/src/convert.rs` makes copies of songs in other formats with Windows' own encoders, reads each one back to be sure of it, and gives it the song's tags and cover. `src/convert.ts` is its window
- `src-tauri/src/tags.rs` is the only code that writes to music files, and only when Save is pressed in the tag editor (`src/tagedit.ts`)
- A song's new file is made in memory and read back: every tag, the covers, and the sound have to be right. It's then written beside the old
  one, played in two places to compare, and swapped in with one rename, so a crash or a power cut leaves the old file or the new one, never half
- What was there before is kept in `undo/` beside the library, only the parts that differ. Undo puts files back byte for byte, unless
  something else has changed them since. The newest 30 saves are kept, up to about 2 GB
- Tags Nocturne doesn't know are left as they are. WMA has a writer of its own in `src/asf.rs`
- `cargo test --lib tags::` edits and undoes copies of every kind of file in `tests-data`

## Finding tags online

- Find online, in the tag editor, asks [MusicBrainz](https://musicbrainz.org) about the songs that are chosen (`src-tauri/src/brainz.rs`, `src/findtags.ts`),
  and its Cover Art Archive for the cover. One song is looked for by its title and album, more by their album. Only what's in the boxes at the top is sent
- Pressings of the same album are folded into one row. Songs are matched by title, length and place, so another script is no trouble
- What's ticked only fills in the tag editor. A genre you've chosen, and names in our letters when the found ones aren't, start out unticked
- MusicBrainz allows one question a second and is often busy, so there's a wait between them, and a few tries

## The radio

- `src-tauri/src/audio/live/`: a station turned into sound. `net.rs` is a small HTTP client of its own, because old SHOUTcast servers answer in
  ways no library accepts, and a read has to stop the moment you pick something else. `frames.rs` finds its feet in the middle of an MP3 or
  AAC stream, `aac.rs` decodes AAC and AAC+ with Windows' own decoder, `hls.rs` follows stations that come as a chain of small files, and
  `mod.rs` ties them together and calls back when the line drops, waiting longer each time
- MP3, AAC, AAC+, Opus, Vorbis and FLAC. Stations locked to their own app won't play
- Pausing hangs up; playing calls again. A song's name shows when it's heard, not when it arrives
- `src-tauri/src/stations.rs`: kept stations, and finding more in [Radio Browser](https://www.radio-browser.info), a free directory kept up by
  volunteers. It's asked when you search, and never as you type. Logos are fetched for the stations on screen, once, and let go after 60 days
  unless the station's kept. Telling the directory what you play is a setting, off to begin with
- Stations aren't in the library, and don't count as plays
- `cargo test -- live stations` plays pretend stations. Three more tests are skipped unless asked for, because they need the internet or
  captured files: two at the end of `live/tests.rs`, one at the end of `stations.rs`

## Podcasts

- `src-tauri/src/podcasts.rs`: shows, episodes and downloads, in tables of their own (`shows`, `episodes`), so nothing about them can turn up
  among your songs. Outside those tables an episode's number has 2^40 added, which no song reaches. Downloads go in `podcasts/` beside the
  library, or a folder you choose, and looking through your music passes them by
- `src-tauri/src/feeds.rs`: reads RSS, Atom and OPML, and writes OPML. Forgiving, because feeds are written by everything
- Finding shows asks Apple's podcast directory, which is free and needs no key, only when you search. An address, or a page that says where its
  feed is, works as well. Feeds and downloads come straight from each show
- Looking for new episodes is a button. Doing it by itself, every six hours, is a setting, off to begin with. A feed that hasn't changed isn't
  sent again
- An episode is downloaded before it's played, one at a time, and carries on where it was if the line drops
- `src-tauri/src/audio/stretch.rs`: changes the speed and keeps the pitch, by laying short pieces of the sound over each other where they fit
  best. At normal speed it isn't there at all. A show can have a speed of its own
- Your place is written down every five seconds, and when you pause or play something else. The last bit (3%, at most 45 seconds) counts as the end
- Podcasts often have advertising stuck in as separate MP3s, end to end in one file; those play through as one
- `cargo test -- feeds podcasts` uses a pretend server. `real_shows` and `real_feeds` are skipped unless asked for: they need the internet or saved feeds

## Not there yet

- Playing an episode while it's still downloading, chapters written inside the file, and podcasts that need a password
- Recording the radio, and going back in it: only what's on now can be heard

- Sending DSD to a DAC as it is (DoP). It needs a DAC that takes it, to test with
- APE files from before version 3.95, APE files holding floating-point sound, and copy-protected WMA files won't play
- AAC songs in M4A files can have a tiny gap between them
- From MusicBee: sorting files into folders, ASIO, VST and Winamp plugins, playing songs faster or slower,
  spreading stereo over 5.1, ripping CDs, syncing devices, scrobbling to Last.fm or ListenBrainz
- Nocturne isn't offered under "Open with" in Explorer by itself yet. Files handed to it do play
