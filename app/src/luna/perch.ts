// Sitting on a pane: on its top edge, over whatever's above it. They go where the pane goes, can be dragged to another one, and pull their
// legs up when the mouse needs the title they're dangling in front of.
import { clamp, follow } from '../dom'
import type { Kind } from '../panes'
import { player } from '../player'
import { moves, setPrefs, store } from '../store'
import { learn } from '../theater/mood'
import { onMenu } from '../menu'
import { CALM, FOLD, HAND, HIGH, mover, SEAT, sheet, sitting, WIDE, type Look, type Sheet } from './sitting'
import { dressed, pal, who } from './who'

/** A pane, as far as somebody sitting on it cares. */
export interface Ledge { k: Kind; x: number; y: number; w: number; h: number; e: HTMLElement }
const ASLEEP = 1, HAPPY = 2
/** How large a dot is: whole pixels of the screen, the same as on windows. */
const dot = () => { const k = devicePixelRatio, s = store.prefs.sitSize; return clamp(s === 0 ? Math.floor(k) : Math.round(k * (s === 1 ? 1.34 : 2)), 1, 12) / k }

/** Who's sitting on a pane right now, the second one last, and who wants to hear when that changes. */
export const perched = { now: [false, false], subs: new Set<() => void>() }

/** Puts one of them on a pane, or takes them off it. They're still out then, so a visualizer in a pane has them instead. */
export const seat = (second: boolean, k: Kind | '', at?: number) => setPrefs(!k && !perched.now[+!second] ? { perch: false } : { ...(k && { perch: true, roams: false }), /* Only the one that was asked for. */ ...(k && !store.prefs.perch && (second ? { perchOn: '' } : { palOn: '' })), ...(second ? { palOn: k, palAt: at ?? store.prefs.palAt } : { perchOn: k, perchAt: at ?? store.prefs.perchAt }) })

/** `second` is for whoever else is out. */
export function perch(area: HTMLElement, second = false) {
  const them = () => (second ? pal() : who), place = () => (second ? { k: store.prefs.palOn, at: store.prefs.palAt } : { k: store.prefs.perchOn, at: store.prefs.perchAt })
  const box = document.createElement('div'), cv = document.createElement('canvas'), hold = document.createElement('i')
  box.className = 'perch'; box.hidden = true; box.setAttribute('aria-hidden', 'true')
  cv.width = WIDE; cv.height = HIGH; box.append(cv, hold); area.append(box)
  const pen = cv.getContext('2d')!
  let pic = pen.createImageData(WIDE, HIGH), dry = false
  let put: Sheet | null = null, asked = '', low = false, ledges: Ledge[] = [], on: Ledge | null = null, timer = 0, was = '', still = 0, glad = 0, held = false, kneels = false, nap = false, rests = 0, hopping: Animation | null = null, /** Whether their knees are up because of a click, or down though they're asleep. Null is as it comes. */ tucked: boolean | null = null

  const move = mover()
  const draw = (l: Look) => { const now = Object.values(l).join(); if (!put || now === was) return; was = now; pic.data.set(put(l)); pen.putImageData(pic, 0, 0) }
  /** Looks at the music about thirty times a second, and draws only what's changed. Nothing runs once they're asleep, or can't be seen. */
  const beat = () => {
    clearTimeout(timer); timer = 0
    if (box.hidden || document.hidden || !put) return
    const t = performance.now()
    if (player.on) { still = 0; learn() } else still ||= t
    const calm = !moves(), out = still && t - still > 8000, l = calm ? { ...CALM } : sitting(t / 1000, false, second)
    if (low || dry) l.down = true
    if (out) Object.assign(l, { down: true, head: ASLEEP, legs: 7 })
    // A click has them pull their knees up, and another one lets their legs dangle again. Asleep they're up already, so then it's the other way
    // around, for as long as the nap lasts. The mouse still comes first.
    nap = l.legs === 7
    if (!nap && tucked === false) tucked = null
    if (tucked !== null && put.poses) l.legs = tucked ? 5 : 0
    if (kneels) l.legs = 6
    if (t < glad) { l.head = HAPPY; if (put.toes && !put.poses) l.legs = Math.floor((glad - t) / 180) % 2 ? 3 : 0 }
    const next = move(l, t, put, !calm)
    draw(l)
    if (next) timer = window.setTimeout(beat, player.on || t < glad ? Math.min(33, next) : next)
    else if (t < glad || (player.on && !calm)) timer = window.setTimeout(beat, 33)
    else if (!out && still) timer = window.setTimeout(beat, 8100 - (t - still))
  }
  /** Where they can sit: there has to be room for all of them above it, and no other pane on top of that edge. */
  const roomy = (p: Ledge) => p.y >= SEAT * dot() - 6, fits = (p: Ledge) => p.y >= (SEAT - FOLD) * dot() - 6 && p.w >= WIDE * dot() * 0.8
  const spot = (p: Ledge, at = place().at) => { const d = dot(), w = WIDE * d; return { x: Math.round((p.x + clamp(at, 0, 1) * Math.max(0, p.w - w)) * devicePixelRatio) / devicePixelRatio, y: Math.round((p.y - SEAT * d) * devicePixelRatio) / devicePixelRatio } }
  const go = ({ x, y }: { x: number; y: number }) => { box.style.left = `${x}px`; box.style.top = `${y}px` }
  function settle() {
    const one = store.prefs.perch && place().k ? them() : null, wears = one && dressed(one), src = wears?.small ?? '', want = !!src
    if (want && src !== asked) { asked = src; sheet(src).then((s) => { if (asked !== src) return; put = s; was = ''; dry = !!wears?.dry; cv.width = s.wide; pic = pen.createImageData(s.wide, HIGH); settle(); beat() }, () => {}) }
    if (put && dry !== !!wears?.dry) { dry = !!wears?.dry; was = ''; beat() }
    if (held) return
    // Theirs, or else the nearest thing to it that's there: Now playing, which is in every arrangement, or anything with room.
    const ok = want && put ? ledges.filter(fits) : []
    on = ok.find((p) => p.k === place().k) ?? ok.find((p) => p.k === 'play') ?? ok[0] ?? null
    const show = !!on
    if (on) {
      // Without room for the umbrella it goes down.
      const d = dot(), tight = !roomy(on)
      if (low !== tight) { low = tight; if (timer) { clearTimeout(timer); timer = 0 } }
      Object.assign(cv.style, { width: `${cv.width * d}px`, marginLeft: `${(WIDE - cv.width) * d}px`, height: `${HIGH * d}px` }); box.style.setProperty('--at-dot', `${d}px`)
      go(spot(on))
    }
    if (box.hidden === show) { box.hidden = !show; was = ''; if (!show) box.classList.remove('tuck') }
    if (show && !timer) beat()
    if (perched.now[+second] !== show) { perched.now[+second] = show; for (const f of perched.subs) f() }
  }

  // ---- being picked up. Only the body can be grabbed, so what's under the legs and the umbrella still works.
  hold.onpointerdown = (v) => {
    if (v.button || !on) return
    v.preventDefault(); v.stopPropagation()
    const o = area.getBoundingClientRect(), d = dot(), from = { x: box.offsetLeft, y: box.offsetTop }, s = { x: v.clientX, y: v.clientY }
    let at = from, moved = false
    hopping?.cancel()
    follow((m) => {
      const dx = m.clientX - s.x, dy = m.clientY - s.y
      if (!moved) { if (Math.hypot(dx, dy) < 5) return; moved = held = true; box.classList.add('held') }
      at = { x: clamp(from.x + dx, -WIDE * d * 0.4, o.width - WIDE * d * 0.6), y: clamp(from.y + dy, -20, o.height - 60) }; go(at)
    }, () => {
      box.classList.remove('held'); held = false
      if (!moved) { const up = !(tucked ?? nap); tucked = up === nap ? null : up; kneels = false; clearTimeout(rests); glad = performance.now() + 2000; beat(); return }
      // The closest edge to where they're let go. Dropped inside a pane, that's most likely the one that's meant.
      const sat = { x: at.x + (HAND / 2) * d, y: at.y + SEAT * d }
      const far = (p: Ledge) => { const side = Math.max(p.x - sat.x, 0, sat.x - p.x - p.w), up = Math.abs(p.y - sat.y); return side * 2 + (side === 0 && sat.y > p.y && sat.y < p.y + p.h ? up * 0.4 : up) }
      const p = ledges.filter(fits).sort((a, b) => far(a) - far(b))[0]
      if (p) { const free = p.w - WIDE * d; const by = +(free > 0 ? clamp((at.x - p.x) / free, 0, 1) : 0).toFixed(4); seat(second, p.k, by) }
      settle()
      const to = { x: box.offsetLeft, y: box.offsetTop }, dx = at.x - to.x, dy = at.y - to.y
      if (moves()) hopping = box.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx / 2}px, ${Math.min(dy, 0) / 2 - 26}px)`, offset: 0.5, easing: 'ease-in' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' })
    })
  }
  onMenu(hold, () => ({ title: them()?.name, items: [
    ...(['Small', 'Medium', 'Large'] as const).map((say, i) => ({ say, on: store.prefs.sitSize === i, run: () => setPrefs({ sitSize: i as 0 | 1 | 2 }) })), '-',
    { say: 'Hide', run: () => seat(second, '') },
  ] }))
  // What they're in front of comes first once the mouse is near it: the title, or a button their boots reach.
  // Whoever can kneel does that instead, and stays that way for a moment, so the mouse can wander.
  const tuck = (yes: boolean) => {
    box.classList.toggle('tuck', yes && !put?.poses)
    clearTimeout(rests)
    const now = yes && !!put?.poses
    if (now !== kneels) rests = window.setTimeout(() => { kneels = now; beat() }, now ? 0 : 500)
  }
  area.addEventListener('pointermove', (e) => {
    if (box.hidden || held) return
    const r = box.getBoundingClientRect(), d = dot(), knee = r.top + SEAT * d
    tuck(e.target !== hold && e.clientX > r.left - 16 && e.clientX < r.left + 100 * d + 16 && e.clientY > knee && e.clientY < r.bottom + 16)
  }, { passive: true })
  area.addEventListener('pointerleave', () => tuck(false))
  area.addEventListener('focusin', (e) => tuck(!!on && !!(e.target as Element).closest('.grip') && on.e.contains(e.target as Node) && (e.target as Element).matches(':focus-visible')))
  player.subs.add(() => { if (!box.hidden && !timer) beat() })
  document.addEventListener('visibilitychange', beat)
  return {
    box,
    /** The panes have been moved. */
    on(l: Ledge[]) { ledges = l; settle() },
    fresh: settle,
    /** Whether they can sit on this one, and whether they do. */
    can: (k: Kind) => !!them()?.small && ledges.some((p) => p.k === k && fits(p)),
    get name() { return them()?.name ?? '' },
    sits: (k: Kind) => !box.hidden && on?.k === k,
  }
}
