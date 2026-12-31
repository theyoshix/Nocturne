// What the panes of Orbit and Deep Station are made of: a visor with a star chart etched in it, and thick porthole glass in stepped brass.
// Both bend the room behind them at their edges. They're drawn when a pane's size, its place, the room or the colors change, and not in between.
import { clamp, dice, TAU } from '../designs/paint'
import { fit } from '../dom'
import { inkOf } from '../theme'
import { blend, css, DARK, darker, lighter, SHINE, tone, type Tone } from '../theme/tones'

/** Something that shines on a pane, placed from the pane's own corner. `r` is how far it reaches. */
export interface Shine { x: number; y: number; r: number; s: number; tone: Tone }
export interface Place { x: number; y: number; w: number; h: number; W: number; H: number }
type Ctx = CanvasRenderingContext2D
const drawn = new WeakMap<HTMLCanvasElement, string>()
let room: HTMLCanvasElement | null = null, at: readonly [number, number] = [0.5, 0.5], turn = 0
/** The room was painted again. Without a picture behind the panes, the glass shows its own color. */
export function throughGlass(back: HTMLElement, from: readonly [number, number]) { turn++; at = from; room = back.querySelector<HTMLCanvasElement>('.dome:last-of-type') }
export const forgetRoom = () => { room = null }

const visor = (w: number, h: number, i = 0) => { const p = new Path2D(); p.roundRect(i, i, w - 2 * i, h - 2 * i, [26, 9, 26, 9].map((r) => Math.max(2, r - i))); return p }
/** Corners in two steps, like the top of a skyscraper. */
function stepped(w: number, h: number, i = 0, s = 7) {
  const p = new Path2D(), quarter = [[0, 2], [1, 2], [1, 1], [2, 1], [2, 0]], [r, b] = [w - i, h - i]
  const all = [...quarter.map(([x, y]) => [i + x * s, i + y * s]), ...[...quarter].reverse().map(([x, y]) => [r - x * s, i + y * s]), ...quarter.map(([x, y]) => [r - x * s, b - y * s]), ...[...quarter].reverse().map(([x, y]) => [i + x * s, b - y * s])]
  all.forEach(([x, y], n) => (n ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p
}
const between = (a: Path2D, b: Path2D) => { const p = new Path2D(a); p.addPath(b); return p }
/** The room as it is behind a pane, squeezed toward the pane's middle. */
function bend(c: Ctx, p: Place, k: number, own: Tone) {
  if (!room?.width) { c.fillStyle = css(lighter(own, 0.14), 0.8); c.fillRect(0, 0, p.w, p.h); return }
  const s = Math.max(p.W / room.width, p.H / room.height), W = room.width * s, H = room.height * s
  c.save(); c.translate(p.w / 2, p.h / 2); c.scale(k, k); c.translate(-p.w / 2 - p.x, -p.h / 2 - p.y); c.drawImage(room, (p.W - W) * at[0], (p.H - H) * at[1], W, H); c.restore()
}
/** Whatever `put` paints with, once for each lamp, from where it is. */
function lit(c: Ctx, lamps: Shine[], reach: number, a: number, put: (g: CanvasGradient) => void) {
  c.save(); c.globalCompositeOperation = 'lighter'
  for (const l of lamps) { const g = c.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r * reach); g.addColorStop(0, css(lighter(l.tone, 0.3), clamp(a * l.s))); g.addColorStop(1, css(l.tone, 0)); put(g) }
  c.restore()
}
const fills = (c: Ctx, p: Path2D) => (g: CanvasGradient) => { c.fillStyle = g; c.fill(p, 'evenodd') }
const down = (c: Ctx, h: number, stops: [number, string][]) => { const g = c.createLinearGradient(0, 0, 0, h); for (const [f, s] of stops) g.addColorStop(f, s); return g }

/** Draws the glass of a pane, unless it's already there. `foot` is where the pane's title ends, or 0 without one. */
export function glassOn(cv: HTMLCanvasElement, kind: 'visor' | 'port', p: Place, lamps: Shine[], foot: number, seed: number) {
  if (p.w < 40 || p.h < 40) return
  inkOf(cv)
  const own = tone(kind === 'visor' ? 'visor' : 'port'), brass = tone('brass'), key = [turn, kind, foot, devicePixelRatio, own, brass, ...[p.x, p.y, p.w, p.h, p.W, p.H].map(Math.round), ...lamps.map((l) => l.tone)].join()
  if (drawn.get(cv) === key) return
  const [c, w, h] = fit(cv); if (!w || !h) return
  drawn.set(cv, key); (kind === 'visor' ? inOrbit : underSea)(c, w, h, p, lamps, own, foot, seed)
}

function inOrbit(c: Ctx, w: number, h: number, p: Place, lamps: Shine[], own: Tone, foot: number) {
  const RIM = 8, A = tone('lamp'), B = tone('lamp-low'), out = visor(w, h), inn = visor(w, h, RIM), line = lighter(A, 0.4)
  c.save(); c.clip(between(out, inn), 'evenodd'); bend(c, p, 0.84, own); c.fillStyle = css(own, 0.16); c.fillRect(0, 0, w, h); lit(c, lamps, 1, 0.3, fills(c, out)); c.restore()
  c.fillStyle = down(c, h, [[0, css(lighter(own, 0.04), 0.62)], [0.3, css(own, 0.68)], [1, css(darker(own, 0.3), 0.72)]]); c.fill(inn)
  c.save(); c.clip(inn)
  // One chart of the sky for the whole window, so its lines go on from pane to pane.
  const x = p.W * 0.62 - p.x, y = -p.H * 0.16 - p.y, far = Math.hypot(p.W, p.H) * 1.1, near = Math.max(0, Math.hypot(Math.max(0, -x, x - w), Math.max(0, -y, y - h)))
  c.strokeStyle = css(line, 0.085); c.lineWidth = 1; c.beginPath()
  for (let r = Math.max(110, Math.floor(near / 110) * 110); r < far; r += 110) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU) }
  for (let i = 0; i < 24; i++) { const t = (i / 24) * TAU, u = Math.cos(t), v = Math.sin(t); c.moveTo(x + u * 110, y + v * 110); c.lineTo(x + u * far, y + v * far) }
  c.stroke(); lit(c, lamps, 0.9, 0.13, fills(c, out))
  // The curve of the visor catches the light along its top.
  const s = new Path2D(); s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, 11); s.quadraticCurveTo(w / 2, 21, 0, 52); s.closePath(); c.fillStyle = down(c, 52, [[0, css(SHINE, 0.15)], [1, css(SHINE, 0.025)]]); c.fill(s)
  c.restore()
  // Its coating goes from one color to the other around the edge.
  const g = c.createLinearGradient(0, 0, w, h); for (const [f, t, a] of [[0, lighter(B, 0.35), 0.8], [0.35, lighter(A, 0.2), 0.4], [0.65, lighter(B, 0.1), 0.35], [1, lighter(A, 0.35), 0.85]] as [number, Tone, number][]) g.addColorStop(f, css(t, a))
  c.strokeStyle = g; c.lineWidth = 1.5; c.stroke(visor(w, h, 1)); c.strokeStyle = css(SHINE, 0.18); c.lineWidth = 1; c.stroke(inn)
  lit(c, lamps, 0.8, 0.5, (g) => { c.strokeStyle = g; c.lineWidth = 2; c.stroke(visor(w, h, 1.2)) })
  // The line under its title is bowed, like a horizon.
  if (foot) { c.strokeStyle = css(line, 0.5); c.beginPath(); c.moveTo(18, foot); c.quadraticCurveTo(w / 2, foot - 7, w - 18, foot); c.stroke() }
}

function underSea(c: Ctx, w: number, h: number, p: Place, lamps: Shine[], own: Tone, foot: number, seed: number) {
  const BAND = 7, THICK = 9, A = tone('lamp'), hi = tone('brass-light'), mid = tone('brass'), dark = tone('brass-dark'), low = blend(mid, dark, 0.58), out = stepped(w, h), inn = stepped(w, h, BAND), pane = stepped(w, h, BAND + THICK), r = dice(seed * 97 + 13)
  // It's so thick that its edge shows the room a second time, brighter and pushed in.
  c.save(); c.clip(between(inn, pane), 'evenodd'); bend(c, p, 0.8, own); c.fillStyle = css(lighter(own, 0.18), 0.36); c.fillRect(0, 0, w, h); lit(c, lamps, 1, 0.3, fills(c, inn)); c.restore()
  c.fillStyle = down(c, h, [[0, css(lighter(own, 0.05), 0.71)], [0.4, css(own, 0.75)], [1, css(darker(own, 0.35), 0.79)]]); c.fill(pane)
  c.save(); c.clip(pane); lit(c, lamps, 0.9, 0.08, fills(c, out))
  // Light that came through moving water, and bubbles that were caught in the glass.
  const deep = Math.min(h * 0.5, 110)
  for (let y = 6; y < deep; y += 14) { c.beginPath(); for (let x = -12; x <= w + 12; x += 12) { const u = x + p.x, v = y + p.y; c.lineTo(x, y + Math.sin(u / 61 + v / 19) * 6 + Math.sin(u / 23 - v / 31) * 3.5) } c.strokeStyle = css(lighter(A, 0.5), 0.15 * (1 - y / deep)); c.lineWidth = 1.2 + 2.4 * (1 - y / deep); c.stroke() }
  for (let i = 0; i < (w * h) / 26000; i++) { const x = r() * w, y = r() * h, s = 1.2 + r() ** 3 * 4.5; c.strokeStyle = css(SHINE, 0.24); c.lineWidth = 1; c.beginPath(); c.arc(x, y, s, 0, TAU); c.stroke(); c.fillStyle = css(SHINE, 0.45); c.beginPath(); c.arc(x - s * 0.35, y - s * 0.35, s * 0.24 + 0.3, 0, TAU); c.fill() }
  c.restore()
  c.strokeStyle = css(SHINE, 0.3); c.lineWidth = 1; c.stroke(pane); c.strokeStyle = css(DARK, 0.6); c.lineWidth = 3; c.stroke(inn)
  // Brass, darker underneath, and lit by whatever lamp is near.
  const g = c.createLinearGradient(0, 0, w * 0.35, h), band = between(out, inn); for (const [f, t] of [[0, mid], [0.18, low], [0.42, mid], [0.6, low], [0.85, dark], [1, low]] as [number, Tone][]) g.addColorStop(f, css(t))
  c.fillStyle = g; c.fill(band, 'evenodd'); lit(c, lamps, 0.8, 0.26, fills(c, band)); c.strokeStyle = css(hi, 0.75); c.lineWidth = 1; c.stroke(stepped(w, h, 0.5)); c.strokeStyle = css(dark, 0.7); c.stroke(stepped(w, h, BAND / 2))
  const rivet = (x: number, y: number) => { const s = 2.2, g = c.createRadialGradient(x - 0.8, y - 0.8, 0, x, y, s); g.addColorStop(0, css(hi)); g.addColorStop(1, css(mid)); c.fillStyle = css(dark, 0.85); c.beginPath(); c.arc(x, y + 0.6, s + 0.8, 0, TAU); c.fill(); c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill() }
  const along = (long: number, gap: number, put: (at: number) => void) => { const n = Math.max(1, Math.round((long - 48) / gap)); for (let i = 0; i <= n; i++) put(24 + ((long - 48) * i) / n) }
  along(w, 140, (x) => { rivet(x, BAND / 2); rivet(x, h - BAND / 2) }); along(h, 120, (y) => { rivet(BAND / 2, y); rivet(w - BAND / 2, y) })
  if (!foot) return
  // Two lines under its title, and a sun coming up in the middle of them where there's room.
  const from = BAND + THICK + 4, sun = w > 330, x = w / 2
  c.strokeStyle = css(mid, 0.85); c.lineWidth = 1; c.beginPath(); c.moveTo(from, foot); c.lineTo(w - from, foot); c.moveTo(from + 18, foot + 3); c.lineTo(w - from - 18, foot + 3); c.stroke(); if (!sun) return
  c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i <= 8; i++) { const t = Math.PI * (1 + i / 8), l = i % 2 ? 14 : 20; c.moveTo(x + Math.cos(t) * 6.5, foot + Math.sin(t) * 6.5); c.lineTo(x + Math.cos(t) * l, foot + Math.sin(t) * l) } c.stroke()
  c.beginPath(); c.arc(x, foot, 4.5, Math.PI, 0); c.fillStyle = css(hi); c.fill()
}
