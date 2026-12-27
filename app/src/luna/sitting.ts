// Somebody small who sits on things and nods along: pixel art, cut into parts by scripts/sitting.py. On windows she's drawn by
// src-tauri/src/sitting.rs, which goes on without this page. What's here is for pictures in it, and does the same.
import { known } from '../theater/mood'
import { player } from '../player'
import { store } from '../store'

export const WIDE = 144, HIGH = 194, /** The row she sits on, how far her hand reaches, and how many rows are free above her once the umbrella's down. */ SEAT = 143, HAND = 112, FOLD = 36
const PARTS = 14, /** There can be more: with the toes up, all of them but the head, hugging their knees and kneeling, three on the way to each of those, and an umbrella put down next to them. */ TOES = 14, POSE = 15, MOVES = 17, BESIDE = 23, AWAKE = 0, ASLEEP = 1, FLICK = 3
export const HAPPY = 2
/** Which of the parts are showing, and how many dots her head's down. `legs` are still, or one of them kicks. 3 and 4 are the same kicks where
 *  it's quiet, which are only her toes if she has any to show. At 5 she hugs her knees, at 6 she kneels, and at 7 she's asleep. Without those pictures
 *  she sits as usual, except that 5 is her toes. From 8 on she's on her way to hugging her knees, and from 11 on to kneeling: see `mover`. At 14 she
 *  taps her boots, if she has them on. */
export interface Look { sway: number; legs: number; down: boolean; head: number; nod: number }
export const CALM: Look = { sway: 3, legs: 0, down: false, head: AWAKE, nod: 0 }

/** Something that puts her together, once her picture is here. */
export async function sheet(src: string) {
  const img = new Image()
  img.crossOrigin = 'anonymous'; img.src = src
  await img.decode()
  const wide = img.width, parts = img.height / HIGH, toes = parts > TOES
  if (wide < WIDE || wide > 400 || ![PARTS, TOES + 1, MOVES, BESIDE, BESIDE + 1].includes(parts)) throw Error('that picture isn’t made for sitting')
  const pen = new OffscreenCanvas(wide, img.height).getContext('2d', { willReadFrequently: true })!
  pen.drawImage(img, 0, 0)
  const all = new Uint32Array(pen.getImageData(0, 0, wide, img.height).data.buffer), size = wide * HIGH
  // How many rows higher they are when they kneel, so that's on the edge they sit on. Only what's below their middle counts. Hugging their
  // knees they still sit on it, with their feet a bit in front.
  const low = (p: number) => { let y = HIGH; const left = wide - WIDE; while (y > 0 && !all.subarray((p * HIGH + y - 1) * wide + left, (p * HIGH + y - 1) * wide + left + 88).some((d) => d >>> 24 > 127)) y--; return Math.max(0, y - SEAT - 2) }
  const moves = parts >= BESIDE
  const rise = parts > POSE ? [0, low(POSE + 1), ...(moves ? [0, 0, 0, 0, low(MOVES + 4), low(MOVES + 5)] : [])] : null
  const build = (from: Uint32Array) => { const out = new Uint32Array(size), bytes = new Uint8Array(out.buffer); return (l: Look) => { out.fill(0); join(all, from, out, l, wide, toes, rise, parts > BESIDE); return bytes } }
  /** The umbrella's own light, if it has any: the mean of what's bright and not red on it, 0 to 1. */
  const lit = [...all.subarray(8 * size, 9 * size)].filter((p) => p >>> 24 > 127).map((p) => [p & 255, (p >> 8) & 255, (p >> 16) & 255]).filter(([r, g, b]) => Math.min(g, b) - r > 115)
  const halo = [0, 1, 2].map((k) => lit.reduce((sum, c) => sum + c[k], 0) / Math.max(1, lit.length) / 255)
  return Object.assign(build(all), { halo, /** How wide it is. More than usual means there's something next to them, on the left. */ wide, toes, poses: !!rise, moves, /** The same, but which way every dot faces. */ bumps: () => build(relief(all)) })
}
/** Lays the parts over each other. `all` says where there's anything. */
function join(all: Uint32Array, from: Uint32Array, out: Uint32Array, l: Look, wide: number, toes: boolean, rise: number[] | null, beside: boolean) {
  const size = wide * HIGH, one = l.legs > 7 ? l.legs - 6 : +(l.legs === 6), pose = rise && l.legs > 4 && l.legs < 14, up = pose ? rise[one] : 0, legs = l.legs < 3 ? 5 + l.legs : l.legs === 14 && beside ? TOES : l.legs > 5 ? 5 : toes ? TOES : l.legs === 5 ? 5 : 3 + l.legs
  for (const [part, by] of pose ? [[l.sway, 0], [POSE + one, 0], ...(beside ? [[BESIDE, up]] : []), [10 + l.head, l.nod]] : [[l.sway, 0], [legs, 0], [8 + +l.down, 0], [10 + l.head, l.nod]]) for (let low = by - up, k = part * size, i = Math.max(0, -low) * wide; i < size - Math.max(0, low) * wide; i++) if (all[k + i] >>> 24 > 127) out[i + low * wide] = from[k + i]
}
/** Makes a flat picture round, so light can come from somewhere: it swells from its edges, and what's painted lighter stands out a bit. Each
 *  part's looked at where it belongs, with the others around it, or there'd be an edge wherever two of them meet. The umbrella's a thing of its
 *  own. Red and green say which way a dot faces, and blue whether it's the umbrella. */
function relief(all: Uint32Array): Uint32Array {
  const size = WIDE * HIGH, out = new Uint32Array(all.length), is = new Uint8Array(size), dots = new Uint32Array(size), far = new Float32Array(size), high = new Float32Array(size), ROUND = 13, BRIM = 68
  for (let part = 0; part < PARTS; part++) {
    const o = part * size
    is.fill(0)
    // The one that's looked at goes on last, so all of it can be seen.
    for (const q of [3, 5, part === 9 ? 9 : 8, 10, part]) for (let i = 0; i < size; i++) if (all[q * size + i] >>> 24 > 127) { is[i] = q === 8 && i < BRIM * WIDE ? 2 : 1; dots[i] = all[q * size + i] }
    // How far it is to the edge: once from the top left, and once from the bottom right.
    const next = (i: number, x: number, y: number, by: number) => { const u = (i % WIDE) + x, v = Math.floor(i / WIDE) + y, k = i + x + y * WIDE; return (u < 0 || v < 0 || u >= WIDE || v >= HIGH || is[k] !== is[i] ? 0 : far[k]) + by }
    for (let i = 0; i < size; i++) far[i] = is[i] && Math.min(ROUND, next(i, -1, 0, 1), next(i, 0, -1, 1), next(i, -1, -1, 1.41), next(i, 1, -1, 1.41))
    for (let i = size - 1; i >= 0; i--) if (is[i]) far[i] = Math.min(far[i], next(i, 1, 0, 1), next(i, 0, 1, 1), next(i, 1, 1, 1.41), next(i, -1, 1, 1.41))
    for (let i = 0; i < size; i++) { const p = dots[i], k = 1 - far[i] / ROUND; high[i] = is[i] ? ROUND * Math.sqrt(1 - k * k) + ((p & 255) * 0.3 + ((p >> 8) & 255) * 0.59 + ((p >> 16) & 255) * 0.11) * 0.014 : 0 }
    for (let i = 0; i < size; i++) if (all[o + i] >>> 24 > 127) {
      const x = i % WIDE, y = (i - x) / WIDE, at = (u: number, v: number) => (u < 0 || v < 0 || u >= WIDE || v >= HIGH || is[v * WIDE + u] !== is[i] ? 0 : high[v * WIDE + u])
      const dx = (at(x - 1, y) - at(x + 1, y)) * 0.5 + (at(x - 2, y) - at(x + 2, y)) * 0.15, dy = (at(x, y - 1) - at(x, y + 1)) * 0.5 + (at(x, y - 2) - at(x, y + 2)) * 0.15, l = Math.hypot(dx, dy, 1)
      out[o + i] = ((255 << 24) | ((is[i] === 2 ? 255 : 0) << 16) | (Math.round((dy / l) * 127 + 128) << 8) | Math.round((dx / l) * 127 + 128)) >>> 0
    }
  }
  return out
}
/** Has them get to another pose instead of just being in it. Give it how they should sit, and it changes that to how far they are, and says in how
 *  many milliseconds to ask again, or 0 once they're there. src-tauri/src/sitting.rs does the same. */
export function mover() {
  let at = 0, due = 0, there = 0
  return (l: Look, t: number, put: Sheet, moves: boolean): number => {
    const to = l.legs === 5 || l.legs === 7 ? 4 : l.legs === 6 ? -4 : 0
    if (!put.moves || !moves) { at = put.moves ? to : 0; return 0 }
    if (at !== to && t >= due) {
      at += Math.sign(to - at)
      // From one pose to the other they don't sit down in between.
      if (!at && to) at = Math.sign(to)
      // Quick out of the mouse's way, and slow when they're sleepy.
      due = t + (l.legs === 7 ? 130 : to < 0 ? 50 : 70)
      if (at === to) there = t + 110
    }
    if (at !== to || (at && t < there)) l.nod = at === to ? 1 : [0, 2, 1, 0, 0][Math.abs(at)]
    if (at !== to || Math.abs(at) === 4) l.legs = !at ? 0 : at === 4 ? (l.legs === 7 ? 7 : 5) : at === -4 ? 6 : 7 + Math.abs(at) + (at < 0 ? 3 : 0)
    return at !== to ? Math.max(1, due - t) : at && t < there ? there - t : 0
  }
}
export type Sheet = Awaited<ReturnType<typeof sheet>>
/** A picture of her, sitting still. */
export async function portrait(src: string, down = false): Promise<string> {
  const c = document.createElement('canvas')
  const s = await sheet(src)
  c.width = s.wide; c.height = HIGH
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(s({ ...CALM, down })), s.wide, HIGH), 0, 0)
  return c.toDataURL()
}

const dice = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/** How she sits right now. `t` is a clock in seconds. The second one of two blinks at other times, and leans the other way. */
export function sitting(t: number, down: boolean, second = false): Look {
  if (!second) return sits(t, down)
  const l = sits(t + 17.3, down)
  return { ...l, sway: 4 - l.sway, legs: [0, 2, 1, 4, 3][l.legs] ?? l.legs }
}
/** Whether the two seconds around a beat are a good deal quieter than the song is. A station's never are. */
const quiet = { of: null as typeof known.score, mean: 0 }
function soft(at: number): boolean {
  const s = known.score
  if (!s || known.power !== null) return false
  const mean = (a: number, b: number) => { let sum = 0; for (let i = a; i < b; i++) sum += s.rows[i]; return sum / Math.max(1, b - a) }
  if (quiet.of !== s) { quiet.of = s; quiet.mean = mean(0, s.rows.length) }
  const row = (t: number) => Math.min(s.rows.length / 8, Math.max(0, Math.floor(t * s.fps))) * 8
  return mean(row(at - 1), row(at + 1)) < quiet.mean * 0.75
}
function sits(t: number, down: boolean): Look {
  // Every few seconds something small, at no set time.
  const now = (every: number, long: number, salt: number) => { const n = Math.floor(t / every); return Math.abs(t - n * every - dice(n * 7 + salt) * (every - long)) * 2 < long }
  const swing = (turn: number) => Math.round(2 + 2 * Math.sin(turn * Math.PI * 2)), s = known.score, at = known.at - store.prefs.late
  if (!player.on) return { ...CALM, sway: 2, down }
  const l = s?.beats ?? []
  let lo = 0, hi = l.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid] <= at) lo = mid + 1; else hi = mid }
  let k = lo - 1, ago = at - l[k], gap = Math.min(2, Math.max(0.2, l[lo] !== undefined ? l[lo] - l[k] : s?.tempo ? 60 / s.tempo : 0.5))
  const drop = Math.min(99, ...(s?.drops ?? []).filter((d) => d[0] <= at + 0.03).map((d) => at - d[0]))
  const head = drop < 3 ? HAPPY : now(3.7, 0.28, 1) ? ASLEEP : now(6.1, 0.3, 2) ? FLICK : AWAKE
  if (k < 0 || ago > gap * 4) return { sway: swing(t / 3.4), legs: 0, down, head, nod: 0 }
  // Nobody nods three times a second.
  if (gap < 0.36) { if (k % 2) ago += gap; k >>= 1; gap *= 2 }
  const deep = drop < gap * 4 ? 2 : 1, nod = ago < Math.min(0.15, gap * 0.3) ? deep : ago < Math.min(0.24, gap * 0.45) ? deep - 1 : 0
  const out = { sway: swing(((k % 4) + Math.min(1, ago / gap)) / 4), legs: ago < gap * 0.5 ? (k % 8 === 2 ? 1 : k % 8 === 6 ? 2 : 0) : 0, down, head, nod }
  if ((out.legs || (ago < gap * 0.5 && k % 4 === 0)) && soft(at)) out.legs = out.legs ? out.legs + 2 : 14
  return out
}
