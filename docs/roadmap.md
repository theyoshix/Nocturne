# What's next for Nocturne

In order. Lunaris's own list is in [lunaris-roadmap.md](lunaris-roadmap.md).

## 1. Speed and memory

Done on 2026-12-30. There's plenty of room for the rest. Measured with made-up libraries in a 1280 × 860 window, on a fast PC and on the same
one held to 2 cores at 40% and 1 GB.

| Measure | 65 songs | 10,000 | 50,000 |
|---|---|---|---|
| Opening to the first song showing | 0.4 s | 0.4 to 0.6 s | 0.6 s |
| The same, held back | | 1.2 s | 1.7 s |
| Memory after 5 seconds, web view included | 377 MB | 426 MB | 515 MB |

- An empty page in the same web view already takes about 400 MB. With every pane opened once, the graphics process grows to about 1 GB, and
  is back under 500 MB 8 seconds later.
- Scrolling 10,000 songs: 120 frames a second, and 42 with the page slowed 6 times, never stopping for more than 43 ms.
- Processor, as a share of one core: about 1% with nothing playing, 1 to 4% playing, 32 to 41% with a visualizer in a pane.
- Listening to new songs while music plays, held back: 54 songs in half a minute, and the music never fell behind.
- **Fixed:** minimized or in the tray, a visualizer went on drawing at full speed. That's about 35% of a core down to 0.5%.
- **Leaving the Theater:** no late frame in four tries at 4K, so it stays as it is. That was in a window nobody could see: if it's ever felt
  again, try one pane per frame behind the picture.

Not measured: time to sound, an hour of use, a real integrated graphics chip, dragging a pane, and the small window.

## 2. Journeys that mix

Built on 2026-12-31, for any queue, and off to begin with (`blend.rs`). Journeys go through songs that can be mixed when it's on. The tempo
slides over the whole overlap instead of easing back after it, so nothing outside is touched. Still to do: pick the lengths by ear, and mix
while Karaoke is on.

A third way between songs, next to Crossfade and Gap: **Mix**. For Journeys first, then for any queue.

What's there: every song's tempo, key, energy and beats (`ears.rs`), crossfades (`join` in `engine.rs`), and changing speed without
changing pitch (`stretch.rs`).

1. Pick where to leave one song and enter the next: on a beat, at the start of a phrase, where it's quiet or steady
2. Line up the beats, and bring the tempo of both together over the overlap, then back. No more than about 6% either way. Further apart than that, a plain crossfade
3. Swap the bass over at the halfway point, so there's never two at once
4. Songs with no steady beat get a plain crossfade, and albums stay as recorded

Tried on 2026-12-28, with 118 clicks over a held chord:

| | Hits lost or doubled | Off the beat |
|---|---|---|
| `stretch.rs` as it is, 3% either way | 2 lost faster, 5 doubled slower | up to 11 ms |
| The same with longer pieces, for music | 0 lost faster, 8 doubled slower | up to 19 ms |

Two drums that far apart can be heard as two, so it won't do for lining up beats. Changing the speed and letting the pitch move along, as a
turntable does, keeps every hit whole and where it should be. 3% is half a semitone, and 6% a whole one. Start with that, prefer songs
within 3%, and count the moved pitch when matching keys.

How long it takes is counted in bars: 1, 2, 4 or 8. Short when both are singing or the keys clash, longer when there's room. One setting,
**Mix length: Auto, Short, Long**. Make the same few transitions at every length first, and pick by ear.

The rule: Mix is an option, and off to begin with. With it off, not one sample is different from today. With it on, nothing's touched outside
the overlap and the few seconds of easing back. Both get a test that compares the sound sample by sample.

## 3. Vocal handoffs

Built on 2026-12-31 (`hand` and `turn` in `blend.rs`, `part` in `choir.rs`). It doesn't use karaoke's files: only the overlap is listened to.

An option on top of Mix: one singer stops before the next begins. `choir.rs` already finds the singing ahead of time and keeps it in a
file for each song, for karaoke. It needs the vocal model, so it's only offered to those who have it. Without the file in time, it's a plain mix.

## 4. Journeys with a clock

Built on 2026-12-31 (`clock.ts`). In the Star map under Journey > Mood and time, or by asking Lunaris.

"Calm by 11 pm", or "wake me up over 30 minutes". A Journey with a time to arrive and a mood to arrive at, instead of a last song.

- Moods are a tempo and an energy: calm, steady, lively
- Skipping or pausing plans the rest again, so it still arrives on time
- Lunaris gets a tool for it, under the same permission as Playback: from, to, minutes, shape and arrival. She can start one, change it and say how it's going

## 5. New rooms

Each the way Hologram and LoFi were made: one picture with its lights off, two edits of it with white lights on for `relight.py`, and matching panes. In order:

1. **Orbit:** an observation deck above a planet. The cover colors the nebula and the aurora outside, which suits the Star map and its journeys
2. **Deep Station:** an art deco lounge at the bottom of the sea. The cover colors the water, the jellyfish and the lamps
3. **Sky Garden:** a glass greenhouse on top of a megacity, by day, with light panes
4. **Night Train:** a cabin with the city going by. Last, because the view has to move, and only while music plays

Orbit and Deep Station are in, as looks of their own with matching panes (2026-12-31). The other two wait for pictures.

## 6. Mascots that can do more

Today only Lunaris has these, and her shapes are built into the scripts. In order, each with a section in [mascots.md](mascots.md) and pictures of Pip as the example:

1. **More faces**, in a list of the mascot's own, with whichever they have. What's missing falls back to the usual or happy one, as it does now
2. **Lying down to nap**
3. **Changing clothes and stretching.** The hardest: every character's pictures are cut differently

[pixel-mascots.md](pixel-mascots.md) is for people who'd like one in an app of their own.

## Later

- A time machine: a date slider on the Yours map
- An Android app
- Casting, only ever Nocturne's own sound
