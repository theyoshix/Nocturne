// Sitting on a pane: on its top edge, over whatever's above it. They go where the pane goes, can be dragged to another one, and pull their
// legs up when the mouse needs the title they're dangling in front of.
import { clamp, follow } from '../dom'
import type { Kind } from '../panes'
import { player } from '../player'
import { lib } from '../library'
import { moves, setPrefs, store } from '../store'
import { learn } from '../theater/mood'
import { onMenu } from '../menu'
import { AMAZED, BLEP, CALM, change, FLIRTIER, hers, FOLD, HAPPY, HAND, HIGH, LONG, mover, nap as doze, poked, POUT, SEAT, sheet, sitting, SMUG, SURPRISED, WIDE, WINK, type Look, type Sheet } from './sitting'
import { moods } from './moods'
import { dressed, late, pal, who, worn } from './who'

/** A pane, as far as somebody sitting on it cares. */
export interface Ledge { k: Kind; x: number; y: number; w: number; h: number; e: HTMLElement }
const ASLEEP = 1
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

  /** What's on, what's to be worn next, and her on the way to it. */
  let wearing = '', soon: { of: string; as: string; s: Sheet; dry: boolean; hour: boolean } | null = null, act: Awaited<ReturnType<typeof change>> = null, busy = false, hour = late(), naps: Awaited<ReturnType<typeof doze>> | null = null, /** She's about to, or can't. */ nods = false, /** When she'd like a stretch in between. */ due = 0, /** Until when she's awake without music, because she's been clicked on. */ roused = 0
  // What she makes of being clicked on, carried around, or a heart for a song.
  const poke = poked(); let face = HAPPY, picked = 0
  const feel = ([head, ms]: [number, number]) => { face = head; glad = performance.now() + ms; beat() }
  const later = () => { due = performance.now() + (240 + 180 * Math.random()) * 1000 }
  later()
  const shape = (s: Sheet) => { was = ''; cv.width = s.wide; pic = pen.createImageData(s.wide, HIGH); lay() }
  /** Lying down she's wider, and stays on the pane if she fits. */
  const lay = () => {
    const d = dot(), wide = cv.width * d; let by = (WIDE - cv.width) * d
    if (cv.width === LONG && on) { const x = spot(on).x + by; by += clamp(x, on.x, Math.max(on.x, on.x + on.w - wide)) - x }
    Object.assign(cv.style, { width: `${wide}px`, marginLeft: `${by}px`, height: `${HIGH * d}px` })
  }
  const wear = () => { const n = soon!; soon = null; act = null; naps = null; busy = false; put = n.s; dry = n.dry; wearing = n.of + n.as; hour = n.hour; tucked = null; shape(put) }
  /** Lunaris changes where you can see it. If it's only got late and she's asleep, she does that once she's awake. */
  const turn = () => {
    const n = soon
    if (!n || busy) return
    if (n.of || !hers(wearing) || wearing === n.as || !moves() || box.hidden || document.hidden) return wear()
    if (nap && store.prefs.outfit === 'auto' && n.hour !== hour) return
    // She finishes stretching first.
    if (naps && !nap) return
    busy = true
    const to = n.as
    change(wearing, to).then((a) => {
      if (!a || box.hidden || document.hidden) { if (soon) wear(); return beat() }
      act = a; naps = null; shape(a.put); wearing = to; beat()
    }, () => { if (soon) wear(); beat() })
  }

  const move = mover()
  const draw = (l: Look) => { const now = Object.values(l).join(); const s = act?.put ?? naps?.put ?? put; if (!s || now === was) return; was = now; pic.data.set(s(l)); pen.putImageData(pic, 0, 0) }
  /** Looks at the music about thirty times a second, and draws only what's changed. Nothing runs once they're asleep, or can't be seen. */
  const beat = () => {
    clearTimeout(timer); timer = 0
    if (box.hidden || document.hidden || !put) return
    const t = performance.now()
    if (player.on) { still = roused = 0; learn() } else still ||= t
    const calm = !moves(), out = still > 0 && t - still > 8000 && t > roused, l = calm ? { ...CALM } : sitting(t / 1000, false, second)
    if (act) {
      const a = act.now(t, l)
      if (a) { draw(a.look); timer = window.setTimeout(beat, a.ms); return }
      // Something else may have been chosen by now.
      act = null; busy = false
      if (soon && soon.as === wearing) wear(); else turn()
      if (busy) return
    }
    const lies = out && tucked !== false && !them()?.id && !!on && on.w >= LONG * dot()
    if (naps) {
      nap = out
      const a = naps.now(t, lies, !low && !dry, calm)
      if (a) { if (cv.width !== naps.put.wide) shape(naps.put); draw(a.look); if (a.ms) timer = window.setTimeout(beat, a.ms); return }
      naps = null; shape(put); later()
    } else if (!nods && (lies || (t > due && !calm && !kneels && tucked === null && t > glad && !them()?.id && player.on && (l.legs > 2 || t > due + 120000)))) {
      nods = true; nap = out
      // In other clothes, and not drawn in them yet.
      if (!was) draw({ ...l, down: l.down || low || dry })
      doze(wearing, !lies).then((n) => { nods = false; if (!act) { naps = n; shape(n.put) } beat() }, () => beat())
      return
    }
    if (low || dry) l.down = true
    if (out) Object.assign(l, { down: true, head: ASLEEP, legs: 7 })
    // A click has them pull their knees up, and another one lets their legs dangle again. Asleep they're up already, so then it's the other way
    // around, for as long as the nap lasts. The mouse still comes first.
    nap = l.legs === 7
    if (soon && !busy && !nap) { turn(); if (busy) return }
    if (!nap && tucked === false) tucked = null
    if (tucked !== null && put.poses) l.legs = tucked ? 5 : 0
    if (kneels) l.legs = 6
    if (held && !them()?.id) { const u = t - picked; l.head = u < 1200 ? AMAZED : u < 4500 ? SURPRISED : POUT }
    else if (t < glad) { l.head = face; if (put.toes && !put.poses) l.legs = Math.floor((glad - t) / 180) % 2 ? 3 : 0 }
    const next = move(l, t, put, !calm)
    draw(l)
    if (next) timer = window.setTimeout(beat, player.on || held || t < glad ? Math.min(33, next) : next)
    else if (held || t < glad || (player.on && !calm)) timer = window.setTimeout(beat, 33)
    else if (!out && still) timer = window.setTimeout(beat, Math.max(8100 - (t - still), roused - t + 100))
  }
  /** Where they can sit: there has to be room for all of them above it, and no other pane on top of that edge. */
  const roomy = (p: Ledge) => p.y >= SEAT * dot() - 6, fits = (p: Ledge) => p.y >= (SEAT - FOLD) * dot() - 6 && p.w >= WIDE * dot() * 0.8
  const spot = (p: Ledge, at = place().at) => { const d = dot(), w = WIDE * d; return { x: Math.round((p.x + clamp(at, 0, 1) * Math.max(0, p.w - w)) * devicePixelRatio) / devicePixelRatio, y: Math.round((p.y - SEAT * d) * devicePixelRatio) / devicePixelRatio } }
  const go = ({ x, y }: { x: number; y: number }) => { box.style.left = `${x}px`; box.style.top = `${y}px` }
  function settle() {
    const one = store.prefs.perch && place().k ? them() : null, wears = one && dressed(one), src = wears?.small ?? '', want = !!src
    if (one && wears && want && src !== asked) { asked = src; const as = worn(), of = one.id && `${one.id}.`, now = late(); sheet(src).then((s) => { if (asked !== src) return; soon = { of, as, s, dry: !!wears.dry, hour: now }; turn(); settle(); beat() }, () => {}) }
    else if (put && !soon && !busy && dry !== !!wears?.dry && wearing.includes('.')) { dry = !!wears?.dry; was = ''; beat() }
    if (held) return
    // Theirs, or else the nearest thing to it that's there: Now playing, which is in every arrangement, or anything with room.
    const ok = want && put ? ledges.filter(fits) : []
    on = ok.find((p) => p.k === place().k) ?? ok.find((p) => p.k === 'play') ?? ok[0] ?? null
    const show = !!on
    if (on) {
      // Without room for the umbrella it goes down.
      const d = dot(), tight = !roomy(on)
      if (low !== tight) { low = tight; if (timer) { clearTimeout(timer); timer = 0 } }
      lay(); box.style.setProperty('--at-dot', `${d}px`)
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
      if (!moved) { if (Math.hypot(dx, dy) < 5) return; moved = held = true; box.classList.add('held'); picked = performance.now(); beat() }
      at = { x: clamp(from.x + dx, -WIDE * d * 0.4, o.width - WIDE * d * 0.6), y: clamp(from.y + dy, -20, o.height - 60) }; go(at)
    }, () => {
      box.classList.remove('held'); held = false
      if (!moved) { if (naps && nap) { roused = performance.now() + 60000; tucked = null } else if (!naps) { const up = !(tucked ?? nap); tucked = up === nap ? null : up } kneels = false; clearTimeout(rests); feel(poke(performance.now())); return }
      // Carried around for too long she's a bit cross.
      feel([performance.now() - picked > 4500 ? POUT : Math.random() < 0.5 ? SMUG : BLEP, 1800])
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
  // Without music she may not look again for a while, so a song that starts doesn't wait for that.
  if (!second) moods.add((f) => { if (!box.hidden && !nap && !held) feel(f) })
  lib.fond.add(() => { if (!box.hidden && !nap) feel([Math.random() < 0.5 ? FLIRTIER : WINK, 2500]) })
  player.subs.add(() => { if (!box.hidden && (!timer || (player.on && still))) beat() })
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
