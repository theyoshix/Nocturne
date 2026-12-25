// Slime, for looks that drip: it runs down from the top of a pane, a cover and the slim window, and hangs off the bottom of the panes. Each of
// them is a picture that's painted once (see paint.ts) for its size and then left alone. While music plays a drop falls now and then; otherwise nothing moves.
import './slime.css'
import { player } from '../player'
import { changed, moves, store } from '../store'
import { current, ink, LOOKS, onColors } from '../theme'
import type { Shape } from '../theme/tokens'
import { paint, type Drip } from './paint'

/** Can this look drip at all? */
export const drippy = () => !!(LOOKS[current()].shape as Shape).drip
export const drips = () => drippy() && store.prefs.drip

type Kind = 'title' | 'foot' | 'cover' | 'bar'
/** The same numbers every time for the same seed, so a pane keeps its own drips however often they're drawn. */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

/** Drips along an edge, none too close to the next, with a long one among the short ones. */
function row(from: number, to: number, roll: () => number, r: [number, number], long: [number, number], gap: number): Drip[] {
  const l: Drip[] = []
  for (let x = from + r[1] + roll() * gap; x < to - r[1]; ) {
    const v = roll(), k = r[0] + (r[1] - r[0]) * (0.35 * roll() + 0.65 * v)
    l.push({ x, r: k, to: k * 2 + long[0] + (long[1] - long[0]) * v ** 1.6 })
    x += k * 3.4 + gap * (0.15 + roll() * roll() * 2.4)
  }
  return l
}
/** An edge that's never quite as thick in one place as in the next. */
const wavy = (thick: number, by: number, seed: number, long = 1) => (x: number) => thick + by * (0.6 * Math.sin(x / (31 * long) + seed) + 0.4 * Math.sin(x / (12.7 * long) + seed * 2.3))

const all: { on: HTMLElement; kind: Kind; box: HTMLElement; seed: number; tips: Drip[]; was: string }[] = []
function draw(o: (typeof all)[number], force = false) {
  const w = o.on.clientWidth, dry = !drips() || !w || (o.kind === 'foot' && store.prefs.frame !== 'off'), key = dry ? '' : `${w}x${o.kind === 'cover' ? w : 0}x${devicePixelRatio}`
  if (key === o.was && !force) return
  o.was = key; o.box.hidden = dry; o.tips = []
  if (dry) { o.box.replaceChildren(); return }
  const roll = dice(o.seed), lean = o.seed % 7
  let h = 33, deep = 5, l: Drip[], edge = wavy(4.5, 2, lean)
  if (o.kind === 'title') {
    // Only between the name and the buttons, so nothing runs over a word.
    const what = o.on.querySelector<HTMLElement>('.what'), last = o.on.querySelector<HTMLElement>('.full'), a = (what ? what.offsetLeft + what.offsetWidth : 0) + 4, b = last?.offsetWidth ? last.offsetLeft : w - 50, full = edge
    l = row(a, b, roll, [3, 8], [4, 15], 62)
    edge = (x) => (x > a && x < b ? full(x) : 2 + (full(x) - 2) * Math.max(0, 1 - Math.max(a - x, x - b) / 24))
  } else if (o.kind === 'foot') {
    h = 42; l = row(38, w - 44, roll, [3, 7], [1, 9], 130)
    const full = wavy(2.6, 1.8, lean), near = Math.min(110, w / 4)
    edge = (x) => { const k = Math.min(1, Math.max(0, Math.min(x - 14, w - 14 - x) / near)); return -5 + (full(x) + 5) * Math.sqrt(k) }
  } else if (o.kind === 'cover') { h = Math.max(18, w * 0.42); deep = w * 0.045; edge = wavy(w * 0.06, w * 0.02, lean, w / 120); l = row(0, w, roll, [w * 0.03, w * 0.06], [w * 0.05, w * 0.27], w * 0.1) }
  else { h = 14; deep = 3; edge = wavy(2.4, 0.9, lean, 0.7); l = row(w - 190, w - 6, roll, [2, 3.1], [2, 6], 12) }
  o.tips = l; o.box.replaceChildren(paint({ w, h, edge, drips: l, deep }))
}
/** Has something drip, whenever the look does. */
export function oozes(on: HTMLElement, kind: Kind) {
  const box = document.createElement('div')
  box.className = `ooze ${kind}`; box.hidden = true
  on.append(box)
  const o = { on, kind, box, seed: 7919 * (all.length + 3), tips: [] as Drip[], was: '' }
  all.push(o)
  // While something's being stretched it keeps the one it has.
  let wait = 0
  new ResizeObserver(() => { clearTimeout(wait); wait = window.setTimeout(() => draw(o), o.was ? 90 : 0) }).observe(on)
  draw(o)
}

// ---- drops
/** One drop, from a place in the window: it swells, lets go and falls. */
function drop(x: number, y: number, r: number, far: number) {
  const e = document.createElement('i')
  e.className = 'droplet'; Object.assign(e.style, { left: `${x - r}px`, top: `${y - r * 2}px`, width: `${r * 2}px`, height: `${r * 2.5}px` })
  document.body.append(e)
  e.animate([{ transform: 'scale(.5, .3)', opacity: 0 }, { transform: 'scale(1, .9)', opacity: 1, offset: 0.35, easing: 'cubic-bezier(.6, 0, .9, .5)' }, { transform: `translateY(${far}px) scale(.8, 1.25)`, opacity: 1, offset: 0.93 }, { transform: `translateY(${far}px) scale(1.7, .2)`, opacity: 0 }], { duration: 900 + far * 0.7 }).finished.finally(() => e.remove())
}
const wet = () => drips() && moves() && !document.hidden && !document.body.matches('.slimmed, .inhall')
function fall() {
  const l = all.filter((o) => o.kind === 'foot' && o.tips.length && o.on.offsetWidth && getComputedStyle(o.on).visibility === 'visible'), o = l[Math.floor(Math.random() * l.length)]
  if (!o) return
  const t = o.tips[Math.floor(Math.random() * o.tips.length)], b = o.box.getBoundingClientRect(), y = b.top + t.to
  if (y < innerHeight) drop(b.left + t.x, y, t.r * 0.8, Math.min(innerHeight - y, 520))
}
let timer = 0
/** The next one's due in a few seconds, as long as there's music. */
const later = () => { clearTimeout(timer); if (wet() && player.on) timer = window.setTimeout(() => { if (wet()) fall(); later() }, 3500 + Math.random() * 5500) }
/** What flies off a button when it's pressed. */
function splash(x: number, y: number) {
  for (let i = 0; i < 9; i++) {
    const e = document.createElement('i'), r = 2.5 + Math.random() * 4, a = -Math.PI * (0.08 + 0.84 * Math.random()), v = 26 + Math.random() * 44, dx = Math.cos(a) * v, up = Math.sin(a) * v
    e.className = 'droplet round'; Object.assign(e.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${r * 2}px`, height: `${r * 2}px` })
    ;(document.querySelector('dialog[open]') ?? document.body).append(e)
    e.animate([{ transform: 'scale(.4)' }, { transform: `translate(${dx * 0.7}px, ${up}px) scale(1)`, offset: 0.4, easing: 'cubic-bezier(.5, 0, .9, .6)' }, { transform: `translate(${dx}px, ${46 - up * 0.2}px) scale(.3)`, opacity: 0.6 }], { duration: 480 + Math.random() * 240, easing: 'cubic-bezier(.1, .6, .4, 1)' }).finished.finally(() => e.remove())
  }
}

/** Slime that comes down over the whole window, or runs off it again. `on` has the colors it's to be in. */
export async function pour(down: boolean, dress?: (on: HTMLElement) => void) {
  if (!moves()) return
  const e = document.createElement('div'), w = innerWidth, h = innerHeight, tail = Math.min(300, h * 0.35)
  // As a popover it's in front of the settings, which it's usually called from.
  e.className = 'pour'; e.popover = 'manual'; dress?.(e)
  document.body.append(e); e.showPopover()
  const roll = dice((Date.now() % 9999) + 1), big = w * 0.012 + 8
  e.append(paint({ w, h: h + tail, edge: wavy(h + 14, 9, 1, 3), drips: row(0, w, roll, [big * 0.7, big * 1.7], [tail * 0.05, tail * 0.7], w * 0.03).map((d) => ({ ...d, to: d.to + h })), deep: big * 1.1, scale: 0.6, on: dress && e }))
  const up = `translateY(${-h - tail}px)`, off = `translateY(${h + 10}px)`
  await e.animate(down ? [{ transform: up }, { transform: 'none' }] : [{ transform: 'none' }, { transform: off }], { duration: down ? 780 : 950, delay: down ? 0 : 160, easing: down ? 'cubic-bezier(.45, 0, .5, 1)' : 'cubic-bezier(.6, 0, .75, .6)', fill: 'both' }).finished
  if (!down) e.remove()
}

let dyed = ''
function again() {
  const on = drips(), dye = on ? (['slime-a', 'slime-mid', 'slime-b', 'slime-rim', 'slime-shine'] as const).map(ink).join() : '', force = dye !== dyed
  dyed = dye; document.body.classList.toggle('slimy', on)
  if (on && force) document.body.style.setProperty('--at-drop', `url(${paint({ w: 24, h: 36, edge: () => -20, drips: [], drops: [{ x: 12, r: 10.5, to: 34 }], deep: 9, scale: 2 }).toDataURL()})`)
  for (const o of all) draw(o, force)
  later()
}
export function slime() {
  onColors(again)
  changed.add((kind, k) => { if (kind === 'prefs' && (k === 'drip' || k === 'frame' || k === 'glide')) again() })
  document.addEventListener('visibilitychange', later)
  let on = false
  player.subs.add((song) => { if (song && wet() && player.on) for (let i = 0; i < 4; i++) setTimeout(fall, i * 130); if (on !== player.on) { on = player.on; later() } })
  addEventListener('pointerdown', (e) => { if (e.button === 0 && wet() && (e.target as Element).closest?.('button')) splash(e.clientX, e.clientY) }, true)
  again()
}
