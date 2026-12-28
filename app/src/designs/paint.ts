// What the designs of Now playing have in common: what they're told, and a few things that are drawn again and again.
import { css, darker, SHINE, tone, type Tone } from '../theme/tones'

export interface Box { x: number; y: number; w: number; h: number }
/** Everything a design needs to know. All of it's in ordinary pixels, from the pane's top left. */
export interface Now {
  c: CanvasRenderingContext2D; w: number; h: number
  /** Where the cover and the song's shape go, and the free room between the names and the buttons, if there's any. */
  art: Box; wave: Box; gap: Box | null
  /** How far the song is, from 0 to 1, how long it is and how far in seconds. A station's always all the way, and has no place. */
  f: number; len: number; t: number; live: boolean
  /** How loud it is somewhere, from 0 to 1, and how loud it gets on the way from one place to another. */
  loud(f: number): number; peak(a: number, b: number): number
  /** Something that's this song's own, for choosing by. */
  seed: number
  /** The lamps' two colors. */
  a: Tone; b: Tone
  /** The cover, the one before it, and how far the change has come. */
  cover: HTMLImageElement | null; was: HTMLImageElement | null; e: number
  album: string
  next: { img: HTMLImageElement | null; name: string }[]
  /** The pane's LoFi's rainy glass already: see dress/. */
  glass: boolean
  /** Seconds of music since the pane opened, for what turns or falls. */
  turned: number
}
export interface Design {
  name: string
  /** What the pane's made of: `glass` lets the look's own pane through. */
  on: 'glass' | 'dark'
  round?: boolean
  draw(n: Now): void
  /** What moves for as long as music plays, in a layer of its own. */
  live?(n: Now): void
  /** Where the next songs are, to be clicked: middle and radius. */
  hits?: [number, number, number][]
  /** Seconds for each pixel something's dragged, instead of going to where it's clicked. */
  drag?(n: Now): number
}

/** One of the room's own pixels, in ordinary ones: about three, and always a whole number of the screen's. */
export const step = () => { const k = Math.max(1, Math.min(devicePixelRatio, 1.5)); return Math.round(3 * k) / k }
export const TAU = Math.PI * 2
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const mix = (a: number, b: number, f: number) => a + (b - a) * f
export const dice = (s: number) => () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
type C = CanvasRenderingContext2D
export const ring = (c: C, x: number, y: number, r: number, col: string, w = 1, a = 0, b = TAU) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, Math.max(0, r), a, b); c.stroke() }
export const dot = (c: C, x: number, y: number, r: number, col: string | CanvasGradient) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill() }
export const glow = (c: C, x: number, y: number, r: number, col: Tone, a = 0.8) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, css(col, a)); g.addColorStop(0.35, css(col, a * 0.3)); g.addColorStop(1, css(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2) }
export const spoke = (c: C, x: number, y: number, a: number, r1: number, r2: number) => { c.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2) }
/** A cover, filling a square. Without one there's a plain square. */
export const pic = (c: C, i: HTMLImageElement | null, x: number, y: number, s: number) => {
  if (!i?.naturalWidth) { c.fillStyle = css(darker(tone('accent'), 0.6)); c.fillRect(x, y, s, s); return }
  const m = Math.min(i.naturalWidth, i.naturalHeight); c.drawImage(i, (i.naturalWidth - m) / 2, (i.naturalHeight - m) / 2, m, m, x, y, s, s)
}
/** The cover that's on, coming in over the one before. */
export const covers = (n: Now, x: number, y: number, s: number) => { const { c, e } = n; if (e < 1 && n.was) { pic(c, n.was, x, y, s); const a = c.globalAlpha; c.globalAlpha = a * e; pic(c, n.cover, x, y, s); c.globalAlpha = a } else pic(c, n.cover, x, y, s) }
export const disc = (c: C, i: HTMLImageElement | null, x: number, y: number, r: number) => { if (r <= 0) return; c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); pic(c, i, x - r, y - r, r * 2); c.restore() }

export const glint = (a: number) => css(SHINE, a), dim = (a: number) => css([0, 0, 0], a)
