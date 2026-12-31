// Puts a look on the page. Styles read the tokens as CSS variables; drawings ask `ink()` for the finished color, so both always agree.
import { addLook, LOOKS, OURS, type Look, type LookId } from './looks'
import { CORNERS, KEYS, PARTS, TOKENS, type Backdrop, type Corners, type Part, type Shape, type Token } from './tokens'
export { addLook, KEYS, LOOKS, OURS, PARTS, TOKENS, type Backdrop, type Corners, type LookId, type Token }

/** Colors you've changed, for each look. */
export type Changes = Partial<Record<LookId, Partial<Record<Token, string>>>>

const root = document.documentElement
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
const seen = new Map<string, string>()
let look: LookId = 'hologram', mine: Changes = {}, album: readonly string[] = []
const heard = new Set<() => void>()

/** Hears about every change of color. */
export const onColors = (f: () => void) => void heard.add(f)
export const current = () => look
/** What you've chosen to have behind the panes, instead of what the look comes with. */
let bare: { backdrop: 'look' | Backdrop; rays: boolean; corners: 'look' | Corners } = { backdrop: 'look', rays: false, corners: 'look' }
const cornered = (s: Shape): Shape => (bare.corners === 'look' ? s : { ...s, frame: undefined, ...CORNERS[bare.corners] })
export const shape = (): Shape => { const s = LOOKS[look].shape as Shape; return { ...s, backdrop: bare.backdrop === 'look' ? s.backdrop : bare.backdrop, rays: s.rays && !bare.rays } }
export function strip(what: typeof bare) { bare = what; put() }
export const changes = () => mine

/** Red, green, blue (0 to 255) and opacity (0 to 1) of any CSS color. */
export function parts(color: string): [number, number, number, number] {
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = 'transparent'
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
  return [r, g, b, a / 255]
}
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
/** What a shadow in a picture is made of, whatever the look. */
export const SHADOW = '#000'
/** A color as a lamp would have it: as bright as it goes, and stronger than words may be. */
export function vivid(color: string) { const rgb = parts(color).slice(0, 3), most = Math.max(...rgb, 1); return hex(rgb.map((v) => 255 * (v / most) ** 1.7)) }
export const toHex = (color: string) => { const [r, g, b, a] = parts(color); return { hex: hex([r, g, b]), alpha: a } }

/** A pane can be made of something with colors of its own. Whatever's drawn next is drawn for that pane, until the end of this turn at the most. */
let made: HTMLElement | null = null
export function inkOf(e?: Element | null) { const p = e?.closest<HTMLElement>('[data-stuff]') ?? null; if (p === made) return; made = p; if (p) queueMicrotask(() => { if (made === p) made = null }) }
/** A token's finished color, for drawing with. */
export function ink(t: Token): string {
  const on = made?.isConnected ? made : root, name = on === root ? t : `${on.dataset.stuff} ${t}`
  let c = seen.get(name)
  if (!c) {
    const e = document.createElement('i')
    e.style.color = `var(--${t})`
    on.append(e)
    c = getComputedStyle(e).color
    e.remove()
    seen.set(name, c)
  }
  return c
}

const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return r * 0.2126 + g * 0.7152 + b * 0.0722 }
export const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

/** A cover's color, moved towards white or black until it can be read on this look's panes. */
function readable(c: string, id: LookId, least = 6.5): string {
  const l: Look = LOOKS[id], panel = parts(mine[id]?.panel ?? l.key.panel).slice(0, 3), to = l.dark ? 255 : 0
  let rgb = parts(c).slice(0, 3)
  for (let i = 0; i < 30 && contrast(rgb, panel) < least; i++) rgb = rgb.map((v) => v + (to - v) * 0.1)
  return hex(rgb)
}

const shone = new Map<string, string>()
/** A cover's color as a small dot on a pane. It can be fainter than words, but it has to be seen. */
export function shine(c: string): string { let v = shone.get(c); if (!v) { v = c ? readable(c, look, 3.4) : ink('accent'); shone.set(c, v) } return v }

/** One of many colors that belong together, from 0 to 1: blue, green, yellow, red and on to violet. */
export const hue = (f: number) => shine(`hsl(${Math.round(570 - f * 330) % 360} 88% 68%)`)

/** Cover light. The playing cover's colors stand in for the look's own, except in looks that take them from the cover anyway. */
let lit = false
const mixed = (t: string, percent: number, own: string) => `color-mix(in srgb, var(--${t}) ${percent}%, ${own})`
/** What goes back to being worked out from the main colors, where a look has chosen something else. */
const LIT: Part[] = ['selected-a', 'selected-b', 'on-selected', 'hill', 'hill-line', 'hill-now', 'wave-left', 'block', 'block-now', 'moon-dark', 'moon-glow', 'lyric-now', 'room-wall', 'room-sky', 'room-dusk', 'room-floor', 'lamp', 'lamp-low']
const glows = (id: LookId) => lit && !!album[0] && !takes(id)
/** Whether the cover's what lights the room right now. */
export const coverLit = () => glows(look)
function glowing(t: Token, own: string, l: Look): string {
  if (t === 'accent') return 'var(--album-a)'
  if (t === 'accent-deep') return 'var(--album-b)'
  if (t === 'edge') return mixed('album-a', 80, 'transparent')
  if (t === 'rule') return mixed('album-a', 18, 'transparent')
  // On an OLED screen black stays black.
  if (!l.shape.drift && (t === 'head' || t === 'panel' || t === 'menu')) return mixed('album-a', t === 'head' ? 20 : 5, own)
  return LIT.includes(t as Part) ? PARTS[t as Part][1] : own
}

/** Gives an element, and everything in it, the colors and shapes of a look. */
export function dress(on: HTMLElement, id: LookId) {
  const l: Look = LOOKS[id], own = mine[id] ?? {}
  const set = (k: string, v: string) => on.style.setProperty(`--${k}`, v)
  set('album-a', album[0] ? readable(album[0], id) : l.key.accent.startsWith('var') ? readable(LOOKS.hologram.key.accent, id) : l.key.accent)
  set('album-b', album[1] ? readable(album[1], id) : 'var(--album-a)')
  const glow = on === root && glows(id)
  for (const t of TOKENS) { const v = t in KEYS ? l.key[t as keyof typeof KEYS] : l.part?.[t as Part] ?? PARTS[t as Part][1]; set(t, own[t] ?? (glow ? glowing(t, v, l) : v)) }
  const s = cornered(l.shape)
  on.dataset.frame = s.frame ?? 'line'
  for (const [k, v] of Object.entries({ corner: s.corner, cut: s.cut, 'edge-width': s.edge, small: s.small, 'small-cut': s.smallCut, display: `${s.display}, 'Saira Semi Condensed', sans-serif` })) set(`shape-${k}`, v)
  on.style.colorScheme = l.dark ? 'dark' : 'light'
}
function put() {
  dress(root, look)
  seen.clear(); shone.clear()
  for (const f of heard) f()
}

/** Does this look take its colors from the cover that's playing? */
function takes(id: LookId) { const l: Look = LOOKS[id]; return [...Object.values(l.key), ...Object.values(l.part ?? {}), ...Object.values(mine[id] ?? {})].some((v) => v.includes('--album')) }

export function wear(id: LookId, own: Changes = mine) { look = id in LOOKS ? id : 'hologram'; mine = own; put() }
export function tint(colors: readonly string[]) { if (colors.join() === album.join()) return; album = colors; if (!lit && !takes(look)) return
  clearTimeout(fading); clearTimeout(faded)
  if (!root.classList.contains('lit') || document.body.classList.contains('still') || document.hidden) return put()
  // Styles fade to the new colors by themselves. Drawings are made again halfway there, and once it's done.
  dress(root, look)
  fading = window.setTimeout(again, FADE / 2); faded = window.setTimeout(again, FADE + 400)
}
root.addEventListener('transitionend', (e) => { if (e.target !== root || !e.propertyName.startsWith('--album')) return; clearTimeout(fading); clearTimeout(faded); faded = window.setTimeout(again) })
const FADE = 900
let fading = 0, faded = 0
const again = () => { seen.clear(); shone.clear(); for (const f of heard) f() }
/** Turns Cover light on or off. */
export function light(on: boolean) { if (lit === on) return; lit = on; put(); requestAnimationFrame(() => root.classList.toggle('lit', on)) }
/** Changes one color of the look you're wearing. Without a color, it goes back to how it came. */
export function recolor(t: Token, color?: string) { const l = { ...mine[look] }; if (color) l[t] = color; else delete l[t]; mine = { ...mine, [look]: l }; put() }
export function reset() { mine = { ...mine, [look]: {} }; put() }
