# How small Lunaris is built

For whoever changes her: which script makes what, what plays it, and what to watch out for. Every script says at its top exactly what it
takes, and that's kept up to date. This page is the map. To make a mascot of your own, see [mascots.md](mascots.md) instead.

Her original pictures aren't in the repo, so the scripts that cut them only run where those are (`art/Lunaris Pixel`). What they make is.

## The parts

| Script in `app/scripts` | Makes, in `app/src/luna` | What it is |
|---|---|---|
| `sitting.py` with `lunaris/sitting.json`, `-socks`, `-bare` | `lunaris-sitting`, `-socks`, `-bare` | Sitting, in each outfit: tail, legs, body, head, blinking, knees up, kneeling |
| `changing.py`, then `sitting.py` with `sitting-change.json` | `lunaris-change` and its `.json` | Boots and socks on and off |
| `napping.py` | `lunaris-nap` | Lying down, dreaming, yawning, the umbrella |
| `stretching.py` | `lunaris-stretch` and its `.json` | Stretching, rubbing an eye |
| `faces.py` | `lunaris-faces` | Sixteen faces that go with anything she wears while sitting |
| `idol.py` | `lunaris-star`, `lunaris-candy` | On stage: singing, dancing, jumping |
| `dots.py` | | Any drawing on green into 200 by 200 dots. For new things and for mascots |

Those `.json` files next to the pictures are the order things are played in: a picture, for how many milliseconds, which face, how far down her head is.

Each has an `-export.py` that saves large cutouts, GIFs and emoji for use outside Nocturne. `moving.py` writes those.

## Who draws her

She's drawn in two places, and **a change to one nearly always needs the other**:

- **In the page:** `src/luna/sitting.ts` puts her together and decides how she sits. `src/luna/perch.ts` has her on a pane: dragging, clicks, sleep, making
  room for buttons. `src/theater/strip.ts` and `stage.ts` use the same.
- **On windows:** `src-tauri/src/sitting.rs`, a window of her own that goes on while Nocturne's in the tray. `Mind` decides how she sits on a thread of its own, and her
  windows are on another, so dragging Nocturne never waits for her.

On stage it's only `src/theater/idol.ts`. `src/luna/who.ts` decides who's here and what they wear: `worn()` is what she has on right now, and `out()` has her put her
boots on for The Strip.

## Numbers both sides share

- A picture is 200 by 200 dots. 144 by 194 of it is used, and she sits on row 143 of that (147 of the 200). Her clothes with boots next to them are wider **on the left**.
- Parts are below each other in one picture: 0 to 4 tail, 5 to 7 legs, 8 and 9 body with the umbrella up and down, 10 to 13 her head awake, asleep, happy and
  flicking an ear. Then what not everybody has: 14 toes, 15 hugging her knees, 16 kneeling, 17 to 22 on the way there, 23 the umbrella next to her.
- `legs` in a `Look`: 0 to 2 still or kicking, 3 and 4 the same where it's quiet, 5 hugging her knees, 6 kneeling, 7 asleep, 8 to 13 on the way, 14 tapping her boots.
- `head`: 0 to 3 as above, and from 4 on `FACES` in `faces.py`, in that order. `plain` is what a mascot without them shows.
- Late is from 9 PM to 7 AM.

## When she does what

| | |
|---|---|
| On the beat | Nods, kicks every fourth beat, sways over four. Where it's quiet only her toes move |
| A drop | Deeper nods, starry eyes for 3 seconds |
| Clicked | Happy, a wink or a blep, then shy, flustered, embarrassed, and a pout from the fifth in a row |
| Carried | Surprised, and a pout after 4.5 seconds. Put down: smug or a blep |
| 4 songs skipped, each within 10 seconds | Pouts for 5 seconds |
| A heart | Flirty or a wink |
| Something she does in the chat, like \*winks\* | The face that goes with it: `src/luna/moods.ts`. Not while she's asleep |
| Synced lyrics | Hums along for three lines, or just listens for three |
| Every 40 seconds or so | Whatever's on her mind, for 2.8 seconds |
| Every 4 to 7 minutes | A stretch |
| No music | Stretches, yawns, lies down, dreams. Waking up she rubs an eye and stretches |
| The mouse needs what's behind her feet | Kneels until half a second after it's gone |

## Adding something

**A face:** draw it from her usual one with the umbrella closed, changing only the face and ears. Add its name to the **end** of `FACES`, run `faces.py`, add its number in
`sitting.ts` and `sitting.rs`, raise the highest number in `Look::unpack`, and decide when it shows, in `sits` and `Mind::feels` or where something happens to her.

**Something she does** from beginning to end: `changing.py` is the one to copy. Take whatever hasn't changed from pictures she already has, or it flickers. Put the
order in a `.json`, so both sides play the same.

**An outfit:** a `.json` that's `like` `sitting.json`, a name in `who.ts` and in `outfit` in `sitting.rs`. Changing into it needs pictures of its own.

**A dance:** pictures from the outfit's original one, `OUTFITS` in `idol.py`, and the steps in `idol.ts`. Every outfit has a character: Star is energetic, Candy dainty.

## What went wrong before

- **Boots:** hers are cute ankle boots. Models draw combat boots unless told.
- **Flicker:** anything a model redraws is slightly off. Only take what's really different.
- **Dark on dark:** her sleeve, skirt and tail are nearly the same color, so cutting by color takes pieces of the wrong one. Boxes and single dots (`patch`) are safer.
- **Her tail** moves by itself. If it's still in a picture as well, there are two.
- **JPGs** smear skin into the outline and lose faint blushes. See `snapped` in `changing.py` and `mark` in `faces.py`.
- **Nothing drawn while nothing changes.** Every timer ends when what it's for is over, and asleep without music she only wakes the PC for the next dream.

## Trying it

- `npm run check`, and `cargo test -- sitting` for the parts of it that are in Rust
- Look at every sheet enlarged, on a color that isn't in it
- Watch it once on a pane **and** on a window, with music, paused, and in The Strip
- In a debug build her window listens for a few messages so tests don't have to wait or move the mouse: `DROP`, `PRETEND` (the hour) and `MOUSE` in `sitting.rs`
