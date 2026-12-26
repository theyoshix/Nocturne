// Somebody small who sits on things and nods along: pixel art, cut into parts by scripts/sitting.py. On windows she's drawn by
// src-tauri/src/sitting.rs, which goes on without this page. What's here is for pictures in it, and does the same.
import { known } from '../theater/mood'
import { player } from '../player'
import { store } from '../store'

export const WIDE = 144, HIGH = 194, /** The row she sits on, and how far her hand reaches. */ SEAT = 143, HAND = 112
const PARTS = 14, AWAKE = 0, ASLEEP = 1, HAPPY = 2, FLICK = 3
/** Which of the parts are showing, and how many dots her head's down. */
export interface Look { sway: number; legs: number; down: boolean; head: number; nod: number }
export const CALM: Look = { sway: 3, legs: 0, down: false, head: AWAKE, nod: 0 }

/** Something that puts her together, once her picture is here. */
export async function sheet(src: string) {
  const img = new Image()
  img.crossOrigin = 'anonymous'; img.src = src
  await img.decode()
  if (img.width !== WIDE || img.height !== HIGH * PARTS) throw Error('that picture isn’t made for sitting')
  const pen = new OffscreenCanvas(WIDE, img.height).getContext('2d', { willReadFrequently: true })!
  pen.drawImage(img, 0, 0)
  const all = new Uint32Array(pen.getImageData(0, 0, WIDE, img.height).data.buffer), size = WIDE * HIGH, out = new Uint32Array(size), bytes = new Uint8ClampedArray(out.buffer)
  return (l: Look) => {
    out.fill(0)
    for (const [part, low] of [[l.sway, 0], [5 + l.legs, 0], [8 + +l.down, 0], [10 + l.head, l.nod]]) for (let i = 0, from = part * size; i < size - low * WIDE; i++) { const p = all[from + i]; if (p >>> 24 > 127) out[i + low * WIDE] = p }
    return bytes
  }
}
export type Sheet = Awaited<ReturnType<typeof sheet>>
/** A picture of her, sitting still. */
export async function portrait(src: string): Promise<string> {
  const c = document.createElement('canvas')
  c.width = WIDE; c.height = HIGH
  c.getContext('2d')!.putImageData(new ImageData((await sheet(src))(CALM), WIDE, HIGH), 0, 0)
  return c.toDataURL()
}

const dice = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/** How she sits right now. `t` is a clock in seconds. */
export function sitting(t: number, down: boolean): Look {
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
  return { sway: swing(((k % 4) + Math.min(1, ago / gap)) / 4), legs: ago < gap * 0.5 ? (k % 8 === 2 ? 1 : k % 8 === 6 ? 2 : 0) : 0, down, head, nod }
}
