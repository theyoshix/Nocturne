// Puts a look on the page. Styles read the tokens as CSS variables; drawings ask `ink()` for the finished color, so both always agree.
import { addLook, LOOKS, OURS, type Look, type LookId } from './looks'
import { CORNERS, KEYS, PARTS, TOKENS, type Backdrop, type Corners, type Part, type Shape, type Token } from './tokens'
export { addLook, KEYS, LOOKS, OURS, PARTS, TOKENS, type Backdrop, type Corners, type LookId, type Token }

/** Colors you've changed, for each look. */
export type Changes = Partial<Record<LookId, Partial<Record<Token, string>>>>

const root = document.documentElement
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
const seen = new Map<Token, string>()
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
export const toHex = (color: string) => { const [r, g, b, a] = parts(color); return { hex: hex([r, g, b]), alpha: a } }

/** A token's finished color, for drawing with. */
export function ink(t: Token): string {
  let c = seen.get(t)
  if (!c) {
    const e = document.createElement('i')
    e.style.color = `var(--${t})`
    root.append(e)
    c = getComputedStyle(e).color
    e.remove()
    seen.set(t, c)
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

/** Gives an element, and everything in it, the colors and shapes of a look. */
export function dress(on: HTMLElement, id: LookId) {
  const l: Look = LOOKS[id], own = mine[id] ?? {}
  const set = (k: string, v: string) => on.style.setProperty(`--${k}`, v)
  set('album-a', album[0] ? readable(album[0], id) : l.key.accent.startsWith('var') ? readable(LOOKS.hologram.key.accent, id) : l.key.accent)
  set('album-b', album[1] ? readable(album[1], id) : 'var(--album-a)')
  for (const t of TOKENS) set(t, own[t] ?? (t in KEYS ? l.key[t as keyof typeof KEYS] : l.part?.[t as Part] ?? PARTS[t as Part][1]))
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
const tinted = () => [...Object.values(LOOKS[look].key), ...Object.values(('part' in LOOKS[look] && LOOKS[look].part) || {}), ...Object.values(mine[look] ?? {})].some((v) => v.includes('--album'))

export function wear(id: LookId, own: Changes = mine) { look = id in LOOKS ? id : 'hologram'; mine = own; put() }
export function tint(colors: readonly string[]) { if (colors.join() === album.join()) return; album = colors; if (tinted()) put() }
/** Changes one color of the look you're wearing. Without a color, it goes back to how it came. */
export function recolor(t: Token, color?: string) { const l = { ...mine[look] }; if (color) l[t] = color; else delete l[t]; mine = { ...mine, [look]: l }; put() }
export function reset() { mine = { ...mine, [look]: {} }; put() }
