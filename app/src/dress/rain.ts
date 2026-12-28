// The window glass LoFi's panes are made of: dark, with rain on it and the lights of a city far below, in pixels as big as the room's own.
// It's drawn when a pane's size, its place or the colors change, and stays as it is until then.
import { clamp, dice, step } from '../designs/paint'
import { ink } from '../theme'
import { blend, css, darker, lighter, SHINE, toneOf, type Tone, tone } from '../theme/tones'

export interface Light { x: number; y: number; r: number; tone: Tone }
interface Rect { x: number; y: number; w: number; h: number }
let room: { W: number; H: number; d: Uint8ClampedArray } | null = null, turn = 0
const drawn = new WeakMap<HTMLCanvasElement, string>()
const DUSTY: Tone = [58, 52, 74], MIST: Tone = [205, 215, 235]

/** Has another look at the room, for the drops to show. Without a picture behind the panes, they show the glass's own color. */
export function lookAt(back: HTMLElement) {
  turn++; room = null
  const from = back.querySelector<HTMLCanvasElement>('.dome:last-of-type'), P = step(), W = Math.ceil(back.clientWidth / P), H = Math.ceil(back.clientHeight / P); if (!from?.width || !W || !H) return
  const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true })!, k = Math.max(W / from.width, H / from.height), up = from.classList.contains('lofi') ? 0.3 : 1
  cv.width = W; cv.height = H; c.drawImage(from, (W - from.width * k) / 2, (H - from.height * k) * up, from.width * k, from.height * k); room = { W, H, d: c.getImageData(0, 0, W, H).data }
}

/** `at` is where the pane is over the room, and the lights are placed from the pane's own corner. */
export function rainOn(cv: HTMLCanvasElement, at: Rect, lights: Light[], seed: number) {
  const P = step(), W = Math.round(at.w / P), H = Math.round(at.h / P); if (W < 12 || H < 12) return
  const high = ink('dusk'), low = ink('dusk-low'), key = [turn, W, H, Math.round(at.x), Math.round(at.y), high, low, ink('lit'), ...lights.map((l) => l.tone)].join(); if (drawn.get(cv) === key) return
  drawn.set(cv, key); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  const c = cv.getContext('2d')!, r = dice(seed * 97 + 5), ox = at.x / P, oy = at.y / P, lit = tone('lit'), A = tone('lamp'), B = tone('lamp-low'), own = lighter(toneOf(low), 0.4)
  const px = (x: number, y: number, w: number, h: number, f: string) => { c.fillStyle = f; c.fillRect(x, y, w, h) }
  c.clearRect(0, 0, W, H); const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, high); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(0, 0, W, H)
  // Lights far below, out of focus.
  for (let i = 0; i < W / 17; i++) { const x = Math.round(r() * W), y = Math.round(H - 2 - r() ** 1.6 * Math.min(H * 0.42, 60)), R = 3 + Math.floor(r() * 7), f = css(lighter(r() < 0.55 ? lit : r() < 0.5 ? A : B, 0.15), 0.06 + r() * 0.08); for (let j = -R; j <= R; j++) { const s = Math.round(Math.sqrt(R * R + R * 0.8 - j * j)); px(x - s, y + j, s * 2 + 1, 1, f) } }
  const mist = css(MIST, 0.06), edgy = (x: number, y: number) => { const e = Math.min(x, W - x, H - y) / 13; if (e < 1 && r() > e + 0.25) px(x, y, 1, 1, mist) }
  for (let y = 0; y < H; y++) { if (H - y < 13) for (let x = y % 2; x < W; x += 2) edgy(x, y); else for (let x = y % 2; x < 13; x += 2) { edgy(x, y); edgy(W - 13 + x, y) } }
  // Drops show the room upside down, like real ones do. They gather round the outside, where there's nothing to read.
  const seen = (x: number, y: number): Tone => { if (!room) return own; const i = (clamp(Math.round(y), 0, room.H - 1) * room.W + clamp(Math.round(x), 0, room.W - 1)) * 4; return [room.d[i], room.d[i + 1], room.d[i + 2]] }
  const drop = (x: number, y: number, s: number, a = 1) => {
    x = Math.round(x); y = Math.round(y); if (y * P < 32 && (x * P < 170 || (W - x) * P < 78)) return // the pane's name and its buttons
    const k = seen(ox + x + (r() - 0.5) * 30, oy + H - y), top = css(darker(k, 0.45), 0.7 * a), foot = css(lighter(k, 0.3), 0.75 * a)
    if (s === 1) return px(x, y, 1, 1, css(lighter(k, 0.25), 0.4 * a)); if (s === 2) { px(x, y, 2, 1, top); return px(x, y + 1, 2, 1, foot) }
    px(x + 1, y, 2, 1, top); px(x, y + 1, 4, 2, top); px(x, y + 3, 4, 1, foot); px(x + 1, y + 4, 2, 1, foot); px(x + 1, y + 1, 1, 1, css(SHINE, 0.65 * a))
  }
  for (let i = 0; i < (W + H) / 3; i++) { const q = r() * (W + H) * 2, d = 2 + r() ** 2 * 6, [x, y] = q < W ? [q, d] : q < W * 2 ? [q - W, H - d - 5] : q < W * 2 + H ? [d, q - W * 2] : [W - d - 4, q - W * 2 - H], z = r(); drop(clamp(x, 2, W - 6), clamp(y, 2, H - 7), z < 0.68 ? 1 : z < 0.9 ? 2 : 3) }
  for (let i = 0; i < (W * H) / 900; i++) drop(4 + r() * (W - 8), 4 + r() * (H - 10), 1, 0.45)
  // Its edge, brighter towards the lamps, with stepped corners.
  const edge = (x: number, y: number) => { let t = DUSTY; for (const l of lights) { const f = clamp(1 - Math.hypot(x * P - l.x, y * P - l.y) / l.r) * 0.75; if (f) t = blend(t, l.tone, f) } px(x, y, 1, 1, css(t)) }
  for (let x = 2; x < W - 2; x++) { edge(x, 0); edge(x, H - 1) } for (let y = 2; y < H - 2; y++) { edge(0, y); edge(W - 1, y) }
  for (const [x, y] of [[0, 0], [W - 2, 0], [0, H - 2], [W - 2, H - 2]]) { c.clearRect(x, y, 2, 2); edge(x ? W - 2 : 1, y ? H - 2 : 1) }
}
