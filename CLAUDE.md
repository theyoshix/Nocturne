# Nocturne

A music player for Windows: Tauri 2, a Rust engine and a window in plain TypeScript. The app is in `app/`. `archive/`, `mockups/` and `src/` are what it grew
out of, and stay as they are.

- [app/README.md](app/README.md): how the code fits together, and how to build it
- [docs/mascots.md](docs/mascots.md): making a mascot. **Read it first when someone wants their own character in Nocturne**; that needs no changes to the code
- [docs/pixel-mascots.md](docs/pixel-mascots.md): making and animating a small one for another app
- [docs/lunaris.md](docs/lunaris.md): how small Lunaris is drawn and animated, for changing her
- [docs/lunaris-tools.md](docs/lunaris-tools.md): what she can do in the chat, and how to add to it
- [docs/lunaris-roadmap.md](docs/lunaris-roadmap.md): what's planned for her
- [docs/roadmap.md](docs/roadmap.md): what's planned for the rest, in order

## Before you're done

From `app`: `npm run check` (types, no color written in by hand, and every tool of Lunaris's written down), and in `app/src-tauri`: `cargo test`.

## Worth knowing

- Colors come from `app/src/theme/tokens.ts`: `var(--token)` in CSS, `ink('token')` in drawings. Never write one in.
- Nothing's drawn while nothing changes. No timer or animation goes on when there's nothing to see.
- Going online is always something the person turned on. Nothing's sent anywhere by itself.
- **Never change Lunaris's finished pictures in `app/src/luna`, or how they're made.** The method is in [docs/lunaris.md](docs/lunaris.md#the-exact-method), and `python scripts/prove.py` proves it still works.
- A new picture of Lunaris always comes in the way [docs/lunaris.md](docs/lunaris.md#bringing-in-a-new-picture) says: finished art first, `dots.py` with the picture it was made from, then compare every dot.
- Small Lunaris is drawn twice, in `app/src/luna/sitting.ts` and `app/src-tauri/src/sitting.rs`. Keep them the same.
- Keyboard outlines use `var(--at-ring)`, which only shows with Accessibility mode on.
- No browser-default controls or tooltips, and labels are short and plain.
- American spelling.

## Helping someone make a mascot

1. Ask for a drawing or a description, and whether they want the small one who sits as well.
2. Copy `docs/example-mascot`, and give it an `id` of its own.
3. You can't draw for them unless you have a tool for that: write them the prompts from the guide, filled in for their character.
4. After `dots.py` and `sitting.py`, **look at the picture they save** and fix the boxes until nothing's torn, missing or doubled.
5. Pack it, and have them drop the file on Nocturne.
