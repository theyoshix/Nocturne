# What's next for Nocturne

In order. Lunaris's own list is in [lunaris-roadmap.md](lunaris-roadmap.md).

## Bugs to fix first

- **Removing a pane changes the built-in arrangement.** Take one out of a built-in arrangement such as Browser, and it's kept under that name, so picking it again gives you the changed one. Only Reset, at the end of the Arrangement menu, brings the original back. Moving and resizing are
  kept the same way: `own[slot()]` in `app/src/frame.ts`. The fix:
  - Built-in arrangements never change. Picking one always gives you the original
  - What's on screen is still there after a restart, changed or not, but a built-in one isn't changed by it. No question and no note about it when picking another
  - **Save arrangement** keeps it under a name of your own. Those remember what's changed as it's changed, and can be renamed and deleted
  - Arrangements get a window like Add pane's, with a small picture of each, the built-in ones first and yours below. `plan` in `app/src/panes/pictures.ts` draws them for the first start already
  - **Ctrl+Z** takes back the last thing done to the panes: closed, moved, resized, added, or another arrangement picked. Several steps, Ctrl+Shift+Z to redo, and it never says anything by itself. It undoes changes to the queue already (`undo` in `app/src/main.ts`), so it takes back whichever came last, a pane or the queue. The equalizer and text you're typing keep their own
  - The right-click menu then only needs Add pane… and Arrangements…
  - Whatever somebody has changed so far becomes one of their own, so an update loses nothing
- **Sluggish when leaving the visualizer with Nocturne maximized.** With it in a smaller window it's smooth, though the visualizer fills the screen (`full`) and gives it back either way. So compare the two: how Windows goes from full screen to maximized, and how much more there is to draw at that size. It's every scene, and LoFi and Night OS as well, so it isn't the scene, the room or Lunaris changing: it's the window
  getting its old size back. `leave` in `app/src/theater/index.ts` waits up to 250 ms for that, and every pane is laid out again meanwhile. Time each part first, then try:
  - Laying out the panes once, at the size the window's going to have, instead of at every size on the way
  - Keeping the last picture of the scene, or black, over everything until the panes are ready, then fading it out
  - Checking what Windows itself does with the window in between (`full` in the Rust side)
- **Nothing notices if the page's process dies.** Listen for WebView2's `ProcessFailed`: load the page again in the same shape with the music going on, and write down why and when. If it happens again right away,
  stop trying

## 1. Speed and memory

First, so it's known how much room there is for the rest. Measure before changing anything, and write the numbers down here.

| Measure | Try it with |
|---|---|
| Time from opening to the first song showing, and to sound | 65, 10,000 and 50,000 songs |
| Smoothness: scrolling Songs, the Star map, a visualizer, dragging a pane | An integrated graphics chip, and the interface slowed 4 to 6 times |
| Memory after start, after an hour, and with every pane opened once | A 1 GB cap |
| Processor and graphics use when idle, paused, minimized and in the small window | 2 cores at a share of their speed |
| Listening to new songs in the background | The same 2 cores, while music plays: it must never skip |

Limits go on Nocturne's own processes only, its web view's included, with a small script that puts them in a Windows job. Cap what's heavy
by itself (covers kept in memory, how often a scene draws) before adding a setting for it.

## 2. Journeys that mix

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

An option on top of Mix: one singer stops before the next begins. `choir.rs` already finds the singing ahead of time and keeps it in a
file for each song, for karaoke. It needs the vocal model, so it's only offered to those who have it. Without the file in time, it's a plain mix.

## 4. Journeys with a clock

"Calm by 11 pm", or "wake me up over 30 minutes". A Journey with a time to arrive and a mood to arrive at, instead of a last song.

- Moods are a tempo and an energy: calm, steady, lively
- Skipping or pausing plans the rest again, so it still arrives on time
- Lunaris gets a tool for it, under the same permission as Playback: from, to, minutes, shape and arrival. She can start one, change it and say how it's going

## 5. A new room

Night OS or Terminals, the way Hologram and LoFi were made: one picture, a mask for what the cover lights, matching panes. Waits for pictures.

## 6. Mascots that can do more

Today only Lunaris has these, and her shapes are built into the scripts. In order, each with a section in [mascots.md](mascots.md) and pictures of Pip as the example:

1. **More faces**, in a list of the mascot's own, with whichever they have. What's missing falls back to the usual or happy one, as it does now
2. **Lying down to nap**
3. **Changing clothes and stretching.** The hardest: every character's pictures are cut differently

[pixel-mascots.md](pixel-mascots.md) is for people who'd like one in an app of their own.

## 7. More for Lunaris to do

What she can call is under `TOOLS` in `app/src/lunaris.ts`. In order:

1. **Play by name:** one tool that takes a playlist, album, artist or song. Now she has to search and copy every number across, 80 at most, and albums come out shuffled
2. **Small things:** volume, shuffle, repeat, jumping to a point in a song, hearts and stars, taking songs out of the queue
3. **Starting things:** Journeys (see 4), radio, podcasts, a sleep timer
4. **`docs/lunaris-tools.md`:** what she can do, what she can't and why, and how to add a tool. A check fails when a tool isn't in it

Each is under Allow, Ask or Off like the rest. She still never touches files or settings, and deletes nothing.

## Later

- A time machine: a date slider on the Yours map
- An Android app
- Casting, only ever Nocturne's own sound
