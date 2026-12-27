# The game, first try

An idle game as a visualizer, from 2026-12-26. Mascots fight what's wrong with sound (Static, Hum, Clip, and Feedback for a boss), and every beat
is a turn. It worked, and it's on the roadmap, but it wants planning first, so it's not in Nocturne.

To have it back, from the top of the repo, on top of 0.1.3 or near it:

    git apply archive/game-first-try/game.patch

A mascot whose `mascot.json` says `"game": true` then has it show up with the visualizers.

- `engine.ts`: the rules, without a picture. `scene.ts` draws it, `sprites.ts` works out stand-ins for the enemies, `save.ts` keeps the progress
- `balance.ts`: plays an hour of it in seconds and says how fast they level. `node archive/game-first-try/balance.ts`

Known: it's too easy (hardly anybody's ever knocked out), only the one who sings learns new attacks, and everything on the road is a stand-in.
Not tried: HDR, a whole album, and what they earn while it's closed.
