// A version of every pane for the look that's worn: instruments of glass in Hologram, a window on a rainy night in LoFi, a visor in Orbit, and
// portholes in Deep Station. The colors are in theme/stuff.ts, the shapes in dress.css, the rain's in rain.ts, and the last two are in glass.ts. With `dressed` off, nothing here touches a pane.
import './dress.css'
import { el } from '../dom'
import type { Kind } from '../panes'
import { store } from '../store'
import { current, shape } from '../theme'
import { lighter, tone } from '../theme/tones'
import { forgetRoom, glassOn, throughGlass } from './glass'
import { lookAt, rainOn } from './rain'
import { stuffStyles, type Stuff } from '../theme/stuff'

const SUITS = { hologram: 'glass', lofi: 'window', orbit: 'visor', deep: 'port' } satisfies Record<string, Stuff>
type Suit = keyof typeof SUITS
export const canDress = () => current() in SUITS
const suit = (): Suit | '' => (store.prefs.dressed && canDress() ? (current() as Suit) : '')
/** What a pane's made of, if it's dressed. */
export const stuffOf = (e: Element) => e.closest<HTMLElement>('[data-stuff]')?.dataset.stuff as Stuff | undefined

/** Where the lamps are in each picture, in parts of it: across, down, which of the two colors, and how strong. */
type Lamp = [x: number, y: number, other: 0 | 1, strength: number]
const LAMPS: Partial<Record<string, { at: [number, number]; l: Lamp[] }>> = {
  dome: { at: [0.5, 1], l: [[0.5, 1.02, 0, 1.25], [0.125, 0.2, 0, 0.8], [0.285, 0.29, 0, 0.6], [0.715, 0.29, 0, 0.6], [0.875, 0.2, 0, 0.8], [0.99, 0.55, 1, 0.9], [0.19, 0.6, 1, 0.6]] },
  lofi: { at: [0.5, 0.3], l: [[0.68, 0.02, 0, 1], [0.91, 0.02, 0, 1], [0.2, 0.39, 1, 1.35]] },
  orbit: { at: [0.5, 1], l: [[0.47, 0.86, 0, 1.2], [0.72, 0.3, 0, 0.8], [0.1, 0.45, 0, 0.7], [0.47, 0, 1, 0.7], [0.76, 0, 1, 0.7], [0.92, 0.36, 1, 0.8]] },
  deep: { at: [0.5, 0.5], l: [[0.5, 0.2, 0, 1.4], [0.5, 0.95, 0, 0.7], [0.06, 0.68, 1, 1.1], [0.1, 0.32, 1, 0.7], [0.9, 0.32, 1, 0.7]] },
}
/** Behind the panes there's something else: it comes from above, and a little from below. */
const PLAIN: Lamp[] = [[0.62, -0.04, 0, 1], [0.06, 1.02, 1, 0.9]]

let sheet: HTMLStyleElement | null = null
const root = document.documentElement
/** Has the panes wear what they should. Says whether that's any different. */
export function dressUp(panes: Iterable<{ k: Kind; e: HTMLElement }>): boolean {
  const s = suit(); let other = (root.dataset.dress ?? '') !== s
  if (s) {
    root.dataset.dress = s
    const css = stuffStyles(); sheet ??= document.head.appendChild(document.createElement('style')); if (sheet.textContent !== css) sheet.textContent = css
  } else { delete root.dataset.dress; sheet?.remove(); sheet = null }
  for (const { e } of panes) {
    const now = s ? SUITS[s] : undefined; if (e.dataset.stuff === now) continue
    other = true
    for (const x of e.querySelectorAll(':scope > :is(.lampsheen, .lamprim, .rainglass, .thickglass)')) x.remove()
    if (now) { e.dataset.stuff = now; if (now === 'window') e.prepend(el`<canvas class="rainglass"></canvas>`); else if (now !== 'glass') e.prepend(el`<canvas class="thickglass"></canvas>`); else { e.prepend(el`<i class="lampsheen"></i>`); e.append(el`<i class="lamprim"></i>`) } }
    else { delete e.dataset.stuff; for (const v of ['--at-sx', '--at-sy']) e.style.removeProperty(v) }
  }
  return other
}

/** The room was painted again, so the rain on the glass shows something else. */
export function roomChanged(back: HTMLElement) { const s = suit(); if (s === 'orbit' || s === 'deep') throughGlass(back, LAMPS[shape().backdrop]?.at ?? [0.5, 0.5]); else { forgetRoom(); if (s === 'lofi') lookAt(back) } }

/** Lamp light on the panes, from where the lamps are in the picture behind them. */
export function shineOn(panes: { e: HTMLElement; x: number; y: number; w: number; h: number }[], back: HTMLElement, area: HTMLElement) {
  const s = suit(); if (!s) return
  const b = back.getBoundingClientRect(), a = area.getBoundingClientRect(), room = LAMPS[shape().backdrop], W = room ? Math.max(b.width, (b.height * 16) / 9) : b.width, H = room ? (W * 9) / 16 : b.height, [ax, ay] = room?.at ?? [0, 0]
  const l = (room?.l ?? PLAIN).map(([x, y, o, s]) => ({ x: x * W + (b.width - W) * ax + b.x - a.x, y: y * H + (b.height - H) * ay + b.y - a.y, c: o ? '--lamp-low' : '--lamp', s })), R = Math.hypot(b.width, b.height)
  if (s === 'lofi') {
    const [A, B] = [lighter(tone('lamp'), 0.1), lighter(tone('lamp-low'), 0.1)]
    for (const p of panes) { const cv = p.e.querySelector<HTMLCanvasElement>(':scope > .rainglass'); if (cv) rainOn(cv, { x: p.x + a.x - b.x, y: p.y + a.y - b.y, w: p.w, h: p.h }, l.map((q) => ({ x: q.x - p.x, y: q.y - p.y, r: R * 0.46 * q.s, tone: q.c === '--lamp' ? A : B })), p.e.dataset.p!.length + p.e.dataset.p!.charCodeAt(0)) }
    return
  }
  if (s !== 'hologram') {
    const [A, B] = [tone('lamp'), tone('lamp-low')], kind = s === 'orbit' ? 'visor' : 'port'
    for (const p of panes) {
      const cv = p.e.querySelector<HTMLCanvasElement>(':scope > .thickglass'), grip = p.e.querySelector<HTMLElement>(':scope > .grip'); if (!cv) continue
      glassOn(cv, kind, { x: p.x + a.x - b.x, y: p.y + a.y - b.y, w: p.w, h: p.h, W: b.width, H: b.height }, l.map((q) => ({ x: q.x - p.x, y: q.y - p.y, r: b.height * 0.62 * q.s, s: q.s, tone: q.c === '--lamp' ? A : B })), grip?.offsetHeight ? grip.offsetTop + grip.offsetHeight - 1 : 0, p.e.dataset.p!.length + p.e.dataset.p!.charCodeAt(0))
    }
    return
  }
  for (const p of panes) {
    const of = (reach: number, strong: number) => l.map((q) => { const r = Math.round(R * reach * q.s); return `radial-gradient(${r}px at ${Math.round(q.x - p.x)}px ${Math.round(q.y - p.y)}px, color-mix(in srgb, var(${q.c}) ${strong}%, transparent), transparent)` }).join()
    const [sheen, rim] = [p.e.querySelector<HTMLElement>(':scope > .lampsheen'), p.e.querySelector<HTMLElement>(':scope > .lamprim')]; if (!sheen || !rim) continue
    sheen.style.background = of(0.3, 22); rim.style.background = of(0.52, 100)
    // Its shadow falls away from them.
    let dx = 0, dy = 0; for (const q of l) { const x = p.x + p.w / 2 - q.x, y = p.y + p.h / 2 - q.y, d = Math.hypot(x, y) || 1, f = q.s / (1 + d / 300); dx += (x / d) * f; dy += (y / d) * f }
    const d = Math.hypot(dx, dy) || 1; p.e.style.setProperty('--at-sx', `${Math.round((dx / d) * 9)}px`); p.e.style.setProperty('--at-sy', `${Math.round((dy / d) * 9)}px`)
  }
}

/** In Orbit the cover's a planet, and its moon is wherever the song is. */
export function moonAt(art: HTMLElement, f: number) {
  if (stuffOf(art) !== 'visor') return
  const t = Math.round(f * 720) / 720, was = art.dataset.moon; if (was === String(t)) return
  art.dataset.moon = String(t); const a = t * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * 49, y = Math.sin(a) * 13.5, tilt = -0.32
  art.style.setProperty('--at-mx', `${(50 + x * Math.cos(tilt) - y * Math.sin(tilt)).toFixed(2)}%`); art.style.setProperty('--at-my', `${(50 + x * Math.sin(tilt) + y * Math.cos(tilt)).toFixed(2)}%`); art.style.setProperty('--at-mz', y < 0 ? '-1' : '2')
}
