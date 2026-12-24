// EXPERIMENT: frames that aren't boxes. Everything about them is in this folder, and with `frame` off and `apart` off nothing here touches
// a pane. To take it out again: delete this folder, `frame` and `apart` in store.ts, and the few lines that import from here.
// A frame is one outline, worked out when a pane's size changes. It cuts the pane to shape and draws the line round it.
import './frames.css'
import { $, $$, el, html } from '../dom'
import type { Item } from '../menu'
import { player } from '../player'
import type { Bind, Control } from '../settings/controls'
import { changed, moves, setPrefs, store } from '../store'
import { onColors } from '../theme'

export const FRAMES = {
  off: ['Off', 'Uses the look’s own corners.'],
  tabs: ['Tabs', 'Raised title tabs.'],
  steps: ['Steps', 'Stepped edges.'],
  broken: ['Broken', 'Gaps in the outline.'],
  album: ['Album', 'A different shape for every album.'],
} as const
export type Frame = keyof typeof FRAMES

/** What to cut and what to draw. `room` keeps what's inside clear of the parts cut away: top, right, bottom, left. */
interface Cut { shape: string; lines: string; heavy: string; room: [number, number, number, number] }

/** The same numbers every time for the same name. */
function dice(name: string) {
  let h = 2166136261
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}

type Side = 'tl' | 'tr' | 'bl'
/** One corner, drawn clockwise: `s` is how big. */
function corner(kind: number, at: Side, s: number, x: number, y: number): string {
  // Where the line comes in, and where it goes on.
  const [ax, ay, bx, by] = at === 'tl' ? [x, y + s, x + s, y] : at === 'tr' ? [x - s, y, x, y + s] : [x + s, y, x, y - s], across = at === 'tl' ? 0 : 1
  const mx = (ax + bx) / 2, my = (ay + by) / 2
  switch (kind) {
    case 0: return `L${ax} ${ay}L${bx} ${by}`
    case 1: return `L${ax} ${ay}A${s} ${s} 0 0 0 ${bx} ${by}`
    case 2: return `L${ax} ${ay}A${s} ${s} 0 0 1 ${bx} ${by}`
    // A square bite, then a stair with two steps.
    case 3: return across ? `L${ax} ${ay}L${ax} ${by}L${bx} ${by}` : `L${ax} ${ay}L${bx} ${ay}L${bx} ${by}`
    default: return across ? `L${ax} ${ay}L${ax} ${my}L${mx} ${my}L${mx} ${by}L${bx} ${by}` : `L${ax} ${ay}L${mx} ${ay}L${mx} ${my}L${bx} ${my}L${bx} ${by}`
  }
}

/** `title` is where the pane's title ends, `buttons` how much its buttons need on the right. */
export function cut(kind: Frame | 'apart', w: number, h: number, title: number, album = '', buttons = 86): Cut {
  const L = 0, T = 0, R = w, B = h, whole = (shape: string, room: Cut['room'], heavy = ''): Cut => ({ shape, lines: shape, heavy, room })
  if (kind === 'tabs') {
    const t = title + 22, d = 17, s = 11
    // Not enough edge between the title and the buttons to be worth dropping.
    const dip = R - buttons - s - (t + s) > 16 ? `L${t} ${T}L${t + s} ${T + d}L${R - buttons - s} ${T + d}L${R - buttons} ${T}` : ''
    return whole(`M${L} ${T + 7}L${L + 7} ${T}${dip}L${R - 7} ${T}L${R} ${T + 7}L${R} ${B}L${L + 12} ${B}L${L} ${B - 12}Z`, [0, 0, 0, 0], `M${L + 7} ${T + 1}L${t - 1} ${T + 1}`)
  }
  if (kind === 'steps') {
    const s = 7, a = Math.round(h * 0.36), b = Math.round(h * 0.7), c = Math.round(w * 0.64), d = Math.round(w * 0.3)
    return whole(`M${L} ${T + s}L${L + s} ${T + s}L${L + s} ${T}L${R - 2 * s} ${T}L${R - 2 * s} ${T + s}L${R - s} ${T + s}L${R - s} ${T + 2 * s}L${R} ${T + 2 * s}L${R} ${B}L${c} ${B}L${c} ${B - s}L${d} ${B - s}L${d} ${B}L${L + 2 * s} ${B}L${L + 2 * s} ${B - s}L${L + s} ${B - s}L${L + s} ${B - 2 * s}L${L} ${B - 2 * s}L${L} ${b}L${L + s} ${b}L${L + s} ${a}L${L} ${a}Z`, [0, 0, s + 1, s + 1])
  }
  if (kind === 'broken') {
    const s = 12, t = Math.max(title + 10, w * 0.3), y = Math.max(46, h * 0.34), u = Math.max(40, h * 0.62), x = w * 0.7
    return { shape: `M${L} ${T}L${R - s} ${T}L${R} ${T + s}L${R} ${B}L${L + s} ${B}L${L} ${B - s}Z`, room: [0, 0, 0, 0],
      lines: `M${L} ${u - 26}L${L} ${T}L${t} ${T}M${t + 44} ${T}L${R - s} ${T}L${R} ${T + s}L${R} ${y}M${R} ${y + 26}L${R} ${B}L${x} ${B}M${x - 44} ${B}L${L + s} ${B}L${L} ${B - s}L${L} ${u}`,
      heavy: `M${t - 30} ${T + 1}L${t} ${T + 1}M${R - 1} ${y + 26}L${R - 1} ${y + 50}M${x - 44} ${B - 1}L${x - 74} ${B - 1}M${L + 1} ${u - 26}L${L + 1} ${u - 50}` }
  }
  if (kind === 'album') {
    const r = dice(album), side = () => ({ kind: Math.floor(r() * 5), s: Math.round(9 + r() * 7) }), tl = side(), tr = side(), bl = side()
    const deep = Math.round(4 + r() * 5), lean = Math.round(r() * 3) * 6, from = 0.12 + r() * 0.4, long = 0.16 + r() * 0.3, notch = r() < 0.6, up = 0.3 + r() * 0.25, tall = 0.14 + r() * 0.2, dents = 1 + Math.floor(r() * 3)
    const x2 = w * (from + long), x1 = w * from, y1 = h * up, y2 = h * (up + tall)
    // The bottom has one long lift, or a few short ones side by side.
    let foot = ''
    for (let i = 0, step = (x2 - x1) / dents; i < dents; i++) { const b = x2 - i * step, a = b - step * (dents > 1 ? 0.55 : 1), k = Math.min(lean, step / 5); foot += `L${b} ${B}L${b - k} ${B - deep}L${a + k} ${B - deep}L${a} ${B}` }
    const flank = notch ? `L${L} ${y2}L${L + deep} ${y2 - Math.min(lean, 12)}L${L + deep} ${y1 + Math.min(lean, 12)}L${L} ${y1}` : ''
    // Small at the top left, where the title starts.
    return whole(`${corner(tl.kind, 'tl', Math.min(tl.s, 10), L, T).replace('L', 'M')}${corner(tr.kind, 'tr', Math.min(tr.s, 14), R, T)}L${R} ${B}${foot}${corner(bl.kind, 'bl', bl.s, L, B)}${flank}Z`, [0, 0, deep + 1, notch ? deep + 1 : 0])
  }
  // What's playing: a cartridge, with a point let into each side.
  const s = 14, v = 9, m = Math.round((h + 32) / 2), k = Math.min(22, h * 0.14)
  return whole(`M${L} ${T}L${R} ${T}L${R} ${m - k}L${R - v} ${m}L${R} ${m + k}L${R} ${B - s}L${R - s} ${B}L${L + s} ${B}L${L} ${B - s}L${L} ${m + k}L${L + v} ${m}L${L} ${m - k}Z`, [0, v + 3, 4, v + 3],
    `M${L + 1} ${m - k}L${L + v + 1} ${m}L${L + 1} ${m + k}M${R - 1} ${m - k}L${R - v - 1} ${m}L${R - 1} ${m + k}`)
}

const all = new Set<HTMLElement>()
const album = () => { const a = player.track?.album; return a ? `${a.artist}/${a.title}` : 'nothing' }
const kindOf = (e: HTMLElement): Frame | 'apart' => (store.prefs.apart && e.dataset.p === 'play' ? 'apart' : store.prefs.frame in FRAMES ? store.prefs.frame : 'off')
function draw(e: HTMLElement) {
  const kind = kindOf(e), had = $('.edges', e)
  if (kind === 'off') { if (had) { had.remove(); e.classList.remove('drawn', 'apart'); e.style.clipPath = ''; e.style.removeProperty('--at-room') } return }
  e.classList.add('drawn'); e.classList.toggle('apart', kind === 'apart')
  const w = e.offsetWidth, h = e.offsetHeight, what = $('.what', e)
  if (!w || !h) return
  const c = cut(kind, w, h, what.offsetLeft + what.offsetWidth, album())
  const lay = had ?? e.appendChild(el`<svg class="edges" aria-hidden="true"><path class="line"/><path class="heavy"/></svg>`)
  $('.line', lay).setAttribute('d', c.lines); $('.heavy', lay).setAttribute('d', c.heavy)
  e.style.clipPath = `path('${c.shape}')`
  e.style.setProperty('--at-room', c.room.map((v) => `${v}px`).join(' '))
}
const again = () => { for (const e of all) draw(e) }

let ready = false
/** Has a pane wear whichever frame is chosen. */
export function framed(e: HTMLElement) {
  all.add(e)
  new ResizeObserver(() => { if (store.prefs.frame !== 'off' || store.prefs.apart) draw(e) }).observe(e)
  if (ready) return
  ready = true
  changed.add((kind, k) => { if (kind === 'prefs' && (k === 'frame' || k === 'apart')) again() })
  // Another look can mean other letters, so another width for the titles.
  onColors(() => { if (store.prefs.frame !== 'off' || store.prefs.apart) again() })
  // Titles get their real width once the letters are in.
  void document.fonts.ready.then(again)
  let was = ''
  player.subs.add((song) => {
    if (!song || store.prefs.frame !== 'album' || was === album()) return
    was = album(); again()
    if (moves()) for (const p of all) if (!p.hidden) $('.edges', p)?.animate([{ opacity: 0 }, {}], { duration: 420, easing: 'ease-out' })
  })
}

/** The frames as things to pick from a menu. */
export const frameItems = (): Item[] => [
  ...(Object.keys(FRAMES) as Frame[]).map((k): Item => ({ say: FRAMES[k][0], on: store.prefs.frame === k, run: () => setPrefs({ frame: k }) })), '-',
  { say: 'Now playing accent', on: store.prefs.apart, run: () => setPrefs({ apart: !store.prefs.apart }) },
]

/** The frames as pictures to pick from. */
export function framePictures(b: Bind<Frame>): Control {
  const W = 190, H = 118, e = el`<div class="s-frames" role="radiogroup" aria-label="Frames">${(Object.keys(FRAMES) as Frame[]).map((k) => html`<button role="radio" data-f="${k}"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="fill"/><path class="line"/><path class="heavy"/><path class="text" d="M14 16H54M14 48H120M14 66H150M14 84H100"/></svg><b>${FRAMES[k][0]}</b></button>`)}</div>`
  for (const x of $$('[data-f]', e)) x.onclick = () => b.set(x.dataset.f as Frame, true)
  return { e, read() {
    for (const x of $$('[data-f]', e)) {
      const k = x.dataset.f as Frame, c = k === 'off' ? { shape: `M9 1H181A8 8 0 0 1 189 9V109A8 8 0 0 1 181 117H9A8 8 0 0 1 1 109V9A8 8 0 0 1 9 1Z`, lines: '', heavy: '' } : cut(k, W, H, 58, album(), 40)
      x.ariaChecked = String(b.get() === k)
      $('.fill', x).setAttribute('d', c.shape); $('.line', x).setAttribute('d', c.lines || c.shape); $('.heavy', x).setAttribute('d', c.heavy)
    }
  } }
}
