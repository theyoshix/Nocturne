// Stand-ins for everybody on the road until there's real art: shapes that are worked out here, shaded in five steps with a line around them, the way
// a pixel artist would. A dot is a number, and `paint` turns those into colors, so they're always the look's own.
export interface Sprite { w: number; h: number; dots: Uint8Array }
/** What a number stands for: nothing, the outline, four shades from dark to light, what glows, white, and the dark inside of a mouth. */
export const NONE = 0, LINE = 1, DARK = 2, MID = 3, LIGHT = 4, SHINE = 5, GLOW = 6, WHITE = 7, MAW = 8, METAL = 9, STEEL = 10, BRIGHT = 11, GOO = 12, GOO_LIGHT = 13

type Round = [x: number, y: number, rx: number, ry: number, ramp?: number]
/** Balls in front of each other, lit from the top left. `wobble` moves the edge in and out, `more` goes on last. */
function balls(w: number, h: number, parts: Round[], wobble: (a: number, x: number, y: number) => number, more: (put: (x: number, y: number, v: number) => void, has: (x: number, y: number) => boolean) => void): Sprite {
  const dots = new Uint8Array(w * h), of = new Int8Array(w * h).fill(-1), at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : of[y * w + x])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = -1, shade = 0
    for (const [k, [px, py, rx, ry]] of parts.entries()) {
      const dx = (x + 0.5 - px) / rx, dy = (y + 0.5 - py) / ry, r = Math.hypot(dx, dy) / wobble(Math.atan2(dy, dx), x, y)
      if (r >= 1) continue
      best = k; const z = Math.sqrt(1 - r * r); shade = -dx * 0.5 - dy * 0.62 + z * 0.6
    }
    if (best < 0) continue
    of[y * w + x] = best
    const v = shade + (((x + y) & 1) - 0.5) * 0.1
    dots[y * w + x] = v > 0.93 ? SHINE : v > 0.62 ? LIGHT : v > 0.18 ? MID : DARK
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const me = at(x, y); if (me >= 0 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(x + a, y + b) < me)) dots[y * w + x] = LINE }
  more((x, y, v) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) dots[y * w + x] = v }, (x, y) => at(x, y) >= 0)
  return { w, h, dots }
}
const fill = (put: (x: number, y: number, v: number) => void, x: number, y: number, w: number, h: number, v: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, v) }
const disc = (put: (x: number, y: number, v: number) => void, cx: number, cy: number, r: number, v: number, q = 1) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if ((x * x) / q / q + y * y <= r * r + 0.6) put(cx + x, cy + y, v) }
const eye = (put: (x: number, y: number, v: number) => void, x: number, y: number, r: number, cross = 0) => { disc(put, x, y, r + 1, LINE); disc(put, x, y, r, GLOW); disc(put, x - 1, y + 1, Math.max(1, r - 2), LINE); put(x - 2, y - 1, WHITE); put(x - 1, y - 1, WHITE); if (cross) for (let i = -r - 1; i <= r + 1; i++) for (let j = 0; j < 3; j++) put(x + i, y - r + j + Math.round(i * 0.45 * cross) - 1, LINE) }

/** Static: a ball of fuzz that never keeps still. */
const fuzz = (f: number) => balls(56, 54, [[28, 30, 23, 21]], (a, _x, _y) => 0.8 + 0.2 * Math.abs(Math.sin(a * 6.5 + f * 1.3)) ** 0.7 + 0.05 * Math.sin(a * 17 + f * 4), (put, has) => {
  for (let i = 0; i < 34; i++) { const x = (i * 37 + f * 11) % 56, y = (i * 23 + f * 17) % 54; if (has(x, y) && has(x + 2, y)) { put(x, y, i % 3 ? DARK : SHINE); put(x + 1, y, i % 3 ? DARK : SHINE) } }
  eye(put, 17, 28, 5, 1); eye(put, 33, 28, 5, -1)
  for (let i = 0; i < 16; i++) { const y = 41 + (i % 4 < 2 ? 0 : 2); put(17 + i, y, LINE); put(17 + i, y + 1, LINE) }
})
/** Hum: a sleepy one that floats, and drones. */
const drone = (f: number) => balls(58, 70, [[28, 40, 17, 27], [28, 24, 22, 20]], (a, x, y) => (y > 50 ? 1 + 0.16 * Math.sin(x * 0.55 + f * 1.57) : 1) + 0 * a, (put) => {
  for (const x of [17, 34]) { disc(put, x, 24, 6, LINE); disc(put, x, 25, 5, GLOW); fill(put, x - 5, 19, 11, 5, MID); fill(put, x - 6, 24, 13, 1, LINE); disc(put, x - 1, 27, 1, LINE) }
  const r = 3 + (f % 2); disc(put, 25, 38, r, LINE); disc(put, 25, 38, r - 1, MAW)
  // What it's wearing says why it hears nothing.
  for (let a = 0; a <= 40; a++) { const t = Math.PI + (a / 40) * Math.PI; for (let k = 0; k < 4; k++) put(28 + Math.cos(t) * (21 + k), 24 + Math.sin(t) * (18 + k), k === 0 || k === 3 ? LINE : STEEL) }
  for (const x of [3, 47]) { fill(put, x, 18, 8, 16, LINE); fill(put, x + 1, 19, 6, 14, STEEL); fill(put, x + 2, 20, 2, 12, BRIGHT) }
})
/** A box with an edge that catches the light. */
const crate = (put: (x: number, y: number, v: number) => void, x: number, y: number, w: number, h: number, ramp: [number, number, number]) => { fill(put, x, y, w, h, LINE); fill(put, x + 1, y + 1, w - 2, h - 2, ramp[1]); fill(put, x + 1, y + 1, w - 2, 3, ramp[2]); fill(put, x + 1, y + 1, 3, h - 2, ramp[2]); fill(put, x + 1, y + h - 5, w - 2, 4, ramp[0]); fill(put, x + w - 5, y + 2, 4, h - 3, ramp[0]) }
const plain = (w: number, h: number, more: (put: (x: number, y: number, v: number) => void) => void) => balls(w, h, [], () => 1, more)
const BODY: [number, number, number] = [DARK, MID, LIGHT], CASE: [number, number, number] = [METAL, STEEL, BRIGHT]
/** Clip: what's left of a wave that was too loud, all square, and it bites. */
const biter = (f: number) => plain(76, 60, (put) => {
  const open = [0, 5, 9, 5][f % 4]
  for (const [i, x] of [6, 22, 44, 60].entries()) crate(put, x, 48 - ((i + f) % 2 ? 0 : 2), 10, 12, BODY)
  crate(put, 2, 34, 72, 18, BODY)
  crate(put, 2, 20 - open, 72, 16, BODY); crate(put, 8, 6 - open, 18, 18, BODY); crate(put, 36, 6 - open, 18, 18, BODY)
  fill(put, 5, 34 - open, 66, open + 3, LINE); fill(put, 6, 35 - open, 64, open + 1, MAW)
  for (let i = 0; i < 8; i++) { const x = 6 + i * 8; fill(put, x, 34 - open, 6, 4, WHITE); fill(put, x + 3, 34, 6, 4, WHITE) }
  for (const x of [11, 39]) { fill(put, x, 11 - open, 12, 8, LINE); fill(put, x + 1, 12 - open, 10, 6, GLOW); fill(put, x + 2, 14 - open, 4, 4, LINE); fill(put, x - 1, 8 - open, 14, 3, LINE) }
})
/** Feedback: a speaker that's been listening to itself. */
const howler = (f: number) => plain(190, 204, (put) => {
  const pump = [0, 2, 5, 2][f % 4], cone = (x: number, y: number, r: number) => { disc(put, x, y, r + 3, LINE); disc(put, x, y, r + 2, BRIGHT); disc(put, x, y, r, LINE); disc(put, x, y, r - 1, METAL); for (let k = r - 4; k > 6; k -= 7) { disc(put, x, y, k, STEEL); disc(put, x, y, k - 2, METAL) } }
  // Its cables are its arms and legs, and they've got plugs on.
  for (const [x, y, dx] of [[20, 100, -1], [168, 100, 1]] as const) for (const line of [true, false]) for (let i = 0; i < 74; i++) { const u = Math.round(x + dx * Math.sin(i / 24) * 14 + (f % 2) * dx * (i / 40)); if (line) disc(put, u, y + i, 5, LINE); else fill(put, u - 3, y + i, 7, 1, i % 10 < 3 ? BRIGHT : STEEL); if (!line && i > 66) fill(put, Math.round(u) - 6, y + i, 13, 3, i > 71 ? LINE : STEEL) }
  for (const x of [44, 122]) { crate(put, x, 176, 26, 28, CASE) }
  for (const d of [0, 1]) for (let i = 0; i < 34; i++) { const w = Math.round((34 - i) * 0.5), x = d ? 150 + i * 0.5 : 38 - i * 0.5; fill(put, Math.round(x) - w, 26 - i, w * 2, 1, LINE); if (w > 2) { fill(put, Math.round(x) - w + 2, 26 - i, w * 2 - 4, 1, WHITE); fill(put, Math.round(x) + w - 6, 26 - i, 4, 1, BRIGHT) } }
  crate(put, 20, 22, 150, 158, CASE); crate(put, 28, 30, 134, 142, BODY)
  for (const [x, s] of [[62, 1], [128, -1]] as const) { cone(x, 66, 22); disc(put, x, 66, 11, LINE); disc(put, x, 66, 9 + (pump > 3 ? 1 : 0), GLOW); disc(put, x - 3, 68, 4, LINE); fill(put, x - 6, 61, 3, 3, WHITE); for (let i = -25; i <= 25; i++) for (let j = 0; j < 9; j++) put(x + i, 44 + j + Math.round(i * 0.35 * s), j < 2 ? BRIGHT : LINE) }
  const r = 30 + pump; for (let y = -r; y <= r; y++) for (let x = -52; x <= 52; x++) { const e = (x / 52) ** 2 + (y / r) ** 2; if (e < 1) put(95 + x, 132 + y, e > 0.86 ? LINE : MAW) }
  for (let k = r - 8; k > 4; k -= 8) for (let a = 0; a < 200; a++) { const t = (a / 200) * Math.PI * 2; put(95 + Math.cos(t) * k * 1.6, 132 + Math.sin(t) * k, (k + f * 2) % 16 < 8 ? GLOW : DARK) }
  for (let i = 0; i < 9; i++) for (let j = 0; j < 11; j++) { const w = Math.round((11 - j) * 0.45), x = 51 + i * 11, up = 132 - Math.sqrt(1 - ((x - 95) / 52) ** 2) * r, low = 264 - up; fill(put, x - w, Math.round(up) + j, w * 2 + 1, 1, WHITE); fill(put, x - w, Math.round(low) - j, w * 2 + 1, 1, WHITE) }
})
const four = (f: (i: number) => Sprite) => [0, 1, 2, 3].map(f)
/** What they stand on: it floats, and it's got an amp on it for whoever sits. */
export const raft = (seat: boolean): Sprite => plain(270, 96, (put) => {
  if (seat) { crate(put, 14, 2, 104, 62, CASE); fill(put, 20, 22, 92, 36, LINE); for (let y = 0; y < 34; y++) for (let x = 0; x < 90; x++) if ((x + y) % 3 === 0) put(21 + x, 23 + y, METAL); fill(put, 20, 18, 92, 2, GLOW); for (let i = 0; i < 6; i++) { disc(put, 30 + i * 15, 11, 3, LINE); disc(put, 30 + i * 15, 11, 2, BRIGHT) } }
  fill(put, 4, 62, 262, 3, LINE); fill(put, 2, 64, 266, 12, LINE); fill(put, 4, 65, 262, 3, BRIGHT); fill(put, 4, 68, 262, 7, STEEL); for (let x = 10; x < 260; x += 8) fill(put, x, 70, 5, 3, GLOW)
  for (let y = 0; y < 12; y++) { fill(put, 20 + y * 3, 76 + y, 230 - y * 6, 1, LINE); fill(put, 22 + y * 3, 76 + y, 226 - y * 6, 1, y < 2 ? STEEL : METAL) }
  for (const x of [58, 135, 212]) { crate(put, x - 14, 84, 28, 8, CASE); fill(put, x - 11, 92, 22, 3, GLOW) }
})
export const FOES = { static: four(fuzz), hum: four(drone), clip: four(biter), boss: four(howler) }
const rows = (l: string[], map: Record<string, number>): Sprite => ({ w: l[0].length, h: l.length, dots: new Uint8Array(l.flatMap((r) => [...r].map((c) => map[c] ?? NONE))) })
export const NOTE = rows(['.....oooooo.', '.....oggggo.', '.....oggggo.', '.....ogoogo.', '.....ogo.ogo', '.....ogo.ogo', '.oooogo..oo.', 'oggggo......', 'oggggo......', 'oggggo......', '.oooo.......'], { o: WHITE, g: GLOW })
export const BLOB = rows(['....oooo....', '..oobbbboo..', '.obbllbbbbo.', '.obllbbbbbo.', 'obbllbbbbbbo', 'obbbbbbbbbbo', 'obbbbbbbbbbo', '.obbbbbbbbo.', '.obbbbbbbbo.', '..oobbbboo..', '....oooo....'], { o: LINE, b: GOO, l: GOO_LIGHT })
/** Numbers and a few letters, five by seven. */
const FONT: Record<string, number[]> = { '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14], '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12], K: [17, 18, 20, 24, 20, 18, 17], M: [17, 27, 21, 21, 17, 17, 17], '.': [0, 0, 0, 0, 0, 12, 12], L: [16, 16, 16, 16, 16, 16, 31], V: [17, 17, 17, 17, 17, 10, 4], U: [17, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], ' ': [0, 0, 0, 0, 0, 0, 0] }
/** Calls `put` for every dot of `say`, which is `zoom` times as large, and first for the line around them. */
export function spell(say: string, zoom: number, put: (x: number, y: number, edge: boolean) => void) {
  const on: [number, number][] = [...say].flatMap((c, i) => (FONT[c] ?? []).flatMap((r, y) => [0, 1, 2, 3, 4].filter((x) => (r >> (4 - x)) & 1).map((x): [number, number] => [i * 6 + x, y])))
  for (const edge of [true, false]) for (const [x, y] of on) for (let j = edge ? -1 : 0; j < (edge ? zoom + 1 : zoom); j++) for (let i = edge ? -1 : 0; i < (edge ? zoom + 1 : zoom); i++) put(x * zoom + i, y * zoom + j, edge)
}
