// The frame: any pane can hold anything. Panes can be moved, stretched, swapped, added, closed and made to fill the window, and every
// arrangement remembers how you left it. Nothing in here runs unless you're moving something.
import { backdrop, rays, words } from './backdrop'
import { backend } from './backend'
import { $, $$, clamp, el, follow, icon } from './dom'
import { designItems } from './designs'
import { onRoom } from './dome'
import { dressUp, roomChanged, shineOn } from './dress'
import { framed } from './experiments/frames'
import { oozes } from './slime'
import { lib } from './library'
import { onMenu, type Item } from './menu'
import { perch, seat } from './luna/perch'
import { who } from './luna/who'
import { pickArrangement, pickPane } from './panepick'
import { PANES, type Kind } from './panes'
import type { View } from './panes/view'
import { player } from './player'
import { changed, moves } from './store'
import { inkOf, onColors, tint } from './theme'

type Rect = { x: number; y: number; w: number; h: number }
type Part = [left: number, top: number, right: number, bottom: number]
type Plan = Partial<Record<Kind, Part>>
/** What's been changed about the arrangement called `base`, in a wide window and in a tall one. */
interface Kept { base: string; wide?: Plan; tall?: Plan }
interface Own extends Kept { id: string; name: string }
interface Pane extends Rect { k: Kind; e: HTMLElement; box: HTMLElement; view: View; on: boolean; /** The size it was last laid out for. */ told: string }

const G = 10, M = 14, WIDE = 1120, play: Plan = { play: [0, 0.82, 1, 1] }
/** Left, top, right and bottom as parts of the window, for a tall or square window and for a wide one. */
/** What an arrangement's called. Hers goes by whoever's here. */
export const setName = (k: string) => (k === 'Lunaris' ? who.name : k)
export const SETS: Record<string, { tall: Plan; wide: Plan }> = {
  Browser: { tall: { songs: [0, 0.37, 0.67, 0.82], browse: [0, 0, 1, 0.37], board: [0.67, 0.37, 1, 0.82], ...play }, wide: { songs: [0, 0.4, 0.7, 0.82], browse: [0, 0, 0.7, 0.4], board: [0.7, 0, 1, 0.47], lyrics: [0.7, 0.47, 1, 0.82], ...play } },
  Booklet: { tall: { booklet: [0, 0, 0.67, 0.82], board: [0.67, 0, 1, 0.46], lyrics: [0.67, 0.46, 1, 0.82], ...play }, wide: { booklet: [0, 0, 0.5, 0.82], wall: [0.5, 0, 1, 0.45], board: [0.5, 0.45, 0.76, 0.82], lyrics: [0.76, 0.45, 1, 0.82], ...play } },
  Tonight: { tall: { ridge: [0, 0.35, 1, 0.82], tonight: [0, 0, 1, 0.35], ...play }, wide: { ridge: [0, 0.39, 0.7, 0.82], tonight: [0, 0, 1, 0.39], board: [0.7, 0.39, 1, 0.82], ...play } },
  Wall: { tall: { songs: [0, 0.36, 0.67, 0.82], wall: [0, 0, 1, 0.36], tempo: [0.67, 0.36, 1, 0.58], lyrics: [0.67, 0.58, 1, 0.82], ...play }, wide: { songs: [0, 0.4, 0.7, 0.82], wall: [0, 0, 1, 0.4], tempo: [0.7, 0.4, 1, 0.62], lyrics: [0.7, 0.62, 1, 0.82], ...play } },
  Cascade: { tall: { songs: [0, 0.38, 1, 0.82], cascade: [0, 0, 1, 0.38], ...play }, wide: { songs: [0.48, 0, 1, 0.82], cascade: [0, 0, 0.48, 0.82], ...play } },
  Stars: { tall: { stars: [0, 0, 1, 0.5], songs: [0, 0.5, 1, 0.82], ...play }, wide: { stars: [0, 0, 0.64, 0.82], songs: [0.64, 0, 1, 0.5], lyrics: [0.64, 0.5, 1, 0.82], ...play } },
  Radio: { tall: { radio: [0, 0, 1, 0.52], songs: [0, 0.52, 1, 0.82], ...play }, wide: { radio: [0, 0, 0.66, 0.82], wall: [0.66, 0, 1, 0.38], songs: [0.66, 0.38, 1, 0.82], ...play } },
  History: { tall: { history: [0, 0, 1, 0.82], ...play }, wide: { history: [0, 0, 1, 0.82], ...play } },
  Podcasts: { tall: { pods: [0, 0, 1, 0.82], ...play }, wide: { pods: [0, 0, 1, 0.82], ...play } },
  Lunaris: { tall: { lunaris: [0, 0, 1, 0.52], songs: [0, 0.52, 1, 0.82], ...play }, wide: { lunaris: [0.6, 0, 1, 0.82], songs: [0, 0.4, 0.6, 0.82], browse: [0, 0, 0.6, 0.4], ...play } },
  Playlists: { tall: { songs: [0, 0.38, 1, 0.82], lists: [0, 0, 1, 0.38], ...play }, wide: { songs: [0.34, 0, 1, 0.82], lists: [0, 0, 0.34, 0.82], ...play } },
}

export function frame(root: HTMLElement) {
  root.append(el`<div class="back"></div>`, el`<i class="coverlight"></i>`, el`<canvas class="rays"></canvas>`, el`<div class="panes"></div>`)
  const back = $('.back', root), cv = $<HTMLCanvasElement>('.rays', root), area = $('.panes', root)
  const P = new Map<Kind, Pane>()
  let set = 'Browser', narrow = false, top = 10, W = 0, H = 0, big: { p: Pane; r: Rect } | null = null, ready = false, resting = false
  const shown = () => [...P.values()].filter((p) => p.on), rect = ({ x, y, w, h }: Rect): Rect => ({ x, y, w, h })
  const sizeOf = (p: Pane) => `${p.box.offsetWidth} ${p.box.offsetHeight}`
  const hear = (p: Pane, ...what: (keyof View)[]) => { for (const w of what) { if (w === 'size') p.told = sizeOf(p); inkOf(p.e); p.view[w]?.(); inkOf() } }
  const place = (p: Pane) => Object.assign(p.e.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` })
  const small = [perch(area), perch(area, true)], WHERE = ['perch', 'perchOn', 'perchAt', 'sitSize', 'outfit', 'clothes', 'pal', 'palOn', 'palAt']
  changed.add((kind, k) => { if (kind === 'prefs' && WHERE.includes(String(k))) for (const s of small) s.fresh() })
  const light = () => { shineOn(shown(), back, area); for (const s of small) s.on(resting ? [] : big ? [big.p] : shown()); rays(cv, area.clientWidth, area.clientHeight, narrow ? [] : shown().map((p) => ({ ...rect(p), held: p.e.classList.contains('held') }))) }

  // ---- panes
  function pane(k: Kind): Pane {
    const had = P.get(k)
    if (had) return had
    const name = PANES[k].name
    const e = el`<article class="mp" data-p="${k}" aria-label="${name}" hidden><header class="grip"><button class="what" aria-haspopup="dialog" title="Change pane">${name}<i></i></button><span class="here">Drop here to trade places</span><button class="full" aria-label="Maximize" title="Maximize">${icon.grow}</button><button class="shut" aria-label="Close ${name}" title="Close">${icon.close}</button></header><div class="in k-${k}"></div><i class="ex"></i><i class="ey"></i><i class="ec"></i></article>`
    area.append(e); framed(e); oozes($('.grip', e), 'title'); oozes(e, 'foot')
    const box = $('.in', e), p: Pane = { k, e, box, view: PANES[k].make(box), on: false, told: '', x: 0, y: 0, w: 0, h: 0 }
    P.set(k, p); dressUp([p])
    // Not twice for the same size: laying it out again replaces its covers, and the browser gives up on moving things that are replaced.
    new ResizeObserver(() => { if (p.on && box.offsetWidth && p.told !== sizeOf(p)) hear(p, 'size') }).observe(box)
    e.addEventListener('pointerdown', () => { e.style.zIndex = String(++top) }, true)
    $('.what', e).onclick = (v) => choose(v.currentTarget as HTMLElement, p)
    const away = () => glide(() => { hide(p); light(); keep() }), grow = () => glide(() => fill(p), p)
    $('.shut', e).onclick = away
    $('.full', e).onclick = grow
    const g = $('.grip', e)
    g.ondblclick = (v) => { if (!(v.target as Element).closest('button')) grow() }
    g.onpointerdown = (v) => carry(v, p)
    onMenu(g, () => { const sits = small.map((s, i) => (s.can(p.k) || s.sits(p.k)) && { say: `${s.name} sits here`, on: s.sits(p.k), run: () => seat(i > 0, s.sits(p.k) ? '' : p.k) }).filter((x) => !!x); return { items: narrow ? sits : [{ say: big?.p === p ? 'Restore' : 'Maximize', run: grow }, { say: `Close ${name}`, run: away }, ...(p.k === 'play' ? [{ say: 'Design', more: designItems }] : []), ...sits] } })
    for (const [q, x, y] of [['.ex', true, false], ['.ey', false, true], ['.ec', true, true]] as const) $(q, e).onpointerdown = (v) => stretch(v, p, x, y)
    return p
  }
  const hide = (p: Pane) => { if (big?.p === p) big = null; p.on = false; p.e.hidden = true; p.e.classList.remove('max') }
  function show(p: Pane, r: Rect) {
    const was = p.on
    Object.assign(p, r)
    p.on = true; p.e.hidden = false
    place(p)
    if (!was) hear(p, 'size', 'fresh', 'track', 'tick')
  }
  /** Does something to the panes, and has them grow, shrink and drift from how they were to how they are. The browser takes a picture of each
   *  before and after and the graphics card moves the pictures, so nothing's laid out again on the way, and nothing's left running after. */
  let going: ViewTransition | null = null
  function glide(change: () => void, front?: Pane) {
    if (!ready || resting || document.hidden || !moves() || !document.startViewTransition) return change()
    going?.skipTransition()
    name(front)
    // Everything inside is laid out for its new size before the second picture's taken, so each cover knows where it's going.
    const t = (going = document.startViewTransition(() => { change(); for (const p of shown()) hear(p, 'size'); name(front) }))
    // Being cut short by the next one is fine.
    t.ready.catch(() => {})
    void t.finished.catch(() => {}).then(() => { if (going !== t) return; going = null; unname() })
  }
  const named: HTMLElement[] = [], ids = new Map<string, number>(), sizes = new Map<string, string>()
  const unname = () => { for (const e of named.splice(0)) { e.style.viewTransitionName = ''; e.style.removeProperty('view-transition-class') } }
  /** Says what's the same thing before and after: the pane, what's in it, its title, its buttons and every cover you can see in full. */
  function name(front?: Pane) {
    unname()
    const used = new Set<string>()
    const tag = (e: HTMLElement, n: string, kind: string) => { if (used.has(n) || !e.offsetWidth) return; used.add(n); e.style.viewTransitionName = n; e.style.setProperty('view-transition-class', kind); named.push(e) }
    // What's laid out differently than last time fades out before it fades in.
    const soft = (n: string, now: string) => { const was = sizes.get(n); sizes.set(n, now); return was && was !== now ? ' soft' : '' }
    small.forEach((s, i) => { if (!s.box.hidden) tag(s.box, `perch-${i}`, 'pic front') })
    let left = 60
    for (const p of shown()) {
      const top = p === front ? ' front' : ''
      tag(p.e, `pane-${p.k}`, `pane${top}`)
      // When one pane grows over the rest, the rest stay as they are.
      if (front && !top) continue
      tag(p.box, `in-${p.k}`, `part body${soft(p.k, `${p.box.offsetWidth} ${p.box.offsetHeight}`)}${top}`)
      for (const b of ['what', 'full', 'shut']) tag($(`.${b}`, p.e), `${b}-${p.k}`, `part${top}`)
      if (p.k === 'play') {
        // Its buttons go one by one, each to its own new place. The cover's frame takes the picture with it.
        $$('.tri > *, .mix > *', p.box).forEach((b, i) => tag(b, `play-b${i}`, `pic${top}`))
        $$('.tx > *', p.box).forEach((b, i) => tag(b, `play-t${i}`, `part${soft(`t${i}`, getComputedStyle(b).fontSize)}${top}`))
        tag($('.art', p.box), 'play-art', `pic${top}`)
      }
      for (const i of $$<HTMLImageElement>('img', p.box)) {
        if (!left) break
        const r = i.getBoundingClientRect()
        if (r.width < 24 || i.closest('.art') || !i.src || !whole(i, r, p.box)) continue
        if (!ids.has(i.src)) ids.set(i.src, ids.size)
        tag(i, `pic-${p.k}-${ids.get(i.src)}`, `pic${top}`); left--
      }
    }
  }
  /** Whether none of it is scrolled out of sight. */
  function whole(e: HTMLElement, r: DOMRect, box: HTMLElement) {
    for (let n = e.parentElement; n; n = n === box ? null : n.parentElement) {
      if (n !== box && getComputedStyle(n).overflowY === 'visible') continue
      const c = n.getBoundingClientRect()
      if (r.top < c.top - 1 || r.bottom > c.bottom + 1 || r.left < c.left - 1 || r.right > c.right + 1) return false
    }
    return true
  }

  // ---- arrangements
  const toRect = ([l, t, r, b]: Part): Rect => { const w = W - M * 2, h = H - M * 2, x = Math.round(M + l * w + (l > 0.001 ? G / 2 : 0)), y = Math.round(M + t * h + (t > 0.001 ? G / 2 : 0)); return { x, y, w: Math.round(M + r * w - (r < 0.999 ? G / 2 : 0)) - x, h: Math.round(M + b * h - (b < 0.999 ? G / 2 : 0)) - y } }
  const toPart = (q: Rect): Part => { const w = W - M * 2, h = H - M * 2, l = q.x - M, t = q.y - M, r = l + q.w, b = t + q.h; return [l > 2 ? (l - G / 2) / w : 0, t > 2 ? (t - G / 2) / h : 0, r < w - 2 ? (r + G / 2) / w : 1, b < h - 2 ? (b + G / 2) / h : 1] }
  /** The arrangement on screen: one of yours, or a built-in one with whatever's been changed about it since. The built-in ones themselves never change. */
  let now: Kept = { base: 'Browser' }, yours: Own[] = []
  const shape = () => (W >= WIDE ? 'wide' : 'tall'), other = () => (W >= WIDE ? 'tall' : 'wide')
  const byId = (id: string) => yours.find((o) => o.id === id), edited = (k: Kept) => !!(k.wide ?? k.tall)
  /** What somebody made of it, if they did. What was only ever changed in a wide window goes for a tall one as well, until that's changed too. */
  const planned = (k: Kept) => k[shape()] ?? k[other()]
  // Taking things back. Everything there is to know fits in a line of text, so a step back is the line from before.
  type Step = { was: string; at: number }
  let last = '', saving = 0, before: Step[] = [], after: Step[] = []
  const state = () => JSON.stringify({ set, now: byId(set) ? undefined : now, yours })
  function read(s: string) {
    const v = JSON.parse(s) as { set: string; now?: Kept; yours: Own[] }
    yours = v.yours.filter((o) => o.base in SETS); set = v.set
    now = byId(set) ?? (v.now && v.now.base in SETS ? v.now : { base: set in SETS ? set : 'Browser' })
    if (!byId(set)) set = now.base
  }
  const save = () => { clearTimeout(saving); saving = window.setTimeout(() => { backend.save('set', set); backend.save('arranged', last) }, 400) }
  /** Something's been changed. */
  function commit() {
    const s = state()
    if (!ready || s === last) return
    before.push({ was: last, at: performance.now() }); if (before.length > 30) before.shift()
    after = []; last = s; save()
  }
  function step(from: Step[], to: Step[]) {
    const s = from.pop()
    if (!s) return
    to.push({ was: last, at: performance.now() }); last = s.was; save(); read(last)
    glide(lay)
  }
  function keep() {
    if (narrow || !ready) return
    now[shape()] = Object.fromEntries(shown().map((p) => [p.k, toPart(big?.p === p ? big.r : p).map((v) => +v.toFixed(4)) as Part]))
    commit()
  }
  /** Goes to an arrangement: one of yours as you left it, or a built-in one the way it came. */
  function arrange(id: string) {
    const o = byId(id)
    set = o ? id : id in SETS ? id : 'Browser'
    now = o ?? { base: set }
    lay(); commit()
  }
  /** A name nothing else has. */
  const free = (name: string) => { const has = (n: string) => n in SETS || yours.some((o) => o.name === n); let n = name, i = 2; while (has(n)) n = `${name} ${i++}`; return n }
  const called = () => byId(set)?.name ?? setName(set)
  function store(name: string) {
    const o: Own = { ...structuredClone(now), id: `own-${Date.now().toString(36)}`, name }
    yours.push(o); now = o; set = o.id; commit()
  }
  function forget(id: string) {
    const o = byId(id)
    if (!o) return
    yours = yours.filter((x) => x !== o)
    // What's on screen stays there.
    if (set === id) { now = { base: o.base, wide: o.wide, tall: o.tall }; set = o.base }
    commit()
  }
  /** Changes made before there were arrangements of your own were made to the built-in ones. Each of those is one of yours now. */
  function adopt(old: string | undefined) {
    let l: Record<string, Plan> = {}
    try { l = JSON.parse(old ?? '{}') } catch { /* what can't be read is just forgotten */ }
    for (const base of Object.keys(SETS)) {
      const wide = l[`${base}.wide`], tall = l[`${base}.tall`]
      if (wide || tall) yours.push({ id: `own-${base}`, name: free(setName(base)), base, wide, tall })
    }
  }
  function lay() {
    unfill()
    const s = SETS[now.base], mine = planned(now)
    let want: Partial<Record<Kind, Rect>>
    if (narrow) {
      // One thing to read, with a way to pick above it if there is one, and the player.
      const area = (k: Kind) => { const [l, t, r, b] = mine![k]!; return (r - l) * (b - t) }, picks = ['browse', 'tonight', 'wall', 'cascade', 'lists'] as Kind[]
      const all = (Object.keys(mine ?? s.tall) as Kind[]).filter((k) => k !== 'play' && k in PANES)
      if (mine) all.sort((a, b) => Number(picks.includes(a)) - Number(picks.includes(b)) || area(b) - area(a))
      const k = all[0] ?? 'songs', k2 = mine ? all.slice(1).find((x) => picks.includes(x)) : picks.includes(all[1]) ? all[1] : undefined, h = k2 ? Math.round((H - 196) * 0.42) : 0
      want = { ...(k2 && { [k2]: { x: 8, y: 8, w: W - 16, h } }), [k]: { x: 8, y: k2 ? h + 16 : 8, w: W - 16, h: H - 188 - (k2 ? h + 8 : 0) }, play: { x: 8, y: H - 172, w: W - 16, h: 164 } }
    } else {
      // Now playing needs a certain height whatever the window's is, and the rest shares what's left.
      const up = Math.min(0.82, 1 - 160 / (H - M * 2)) / 0.82, at = (v: number) => (mine || v === 1 ? v : v * up)
      want = Object.fromEntries(Object.entries(mine ?? s[shape()]).filter(([k]) => k in PANES).map(([k, f]) => { const [l, t, r, b] = f as Part; return [k, toRect([l, at(t), r, at(b)])] }))
    }
    for (const p of shown()) if (!want[p.k]) hide(p)
    for (const [k, r] of Object.entries(want) as [Kind, Rect][]) { const p = pane(k); p.e.style.zIndex = '1'; show(p, r) }
    light()
  }
  const picks = () => pickArrangement({
    all: () => ({ came: Object.keys(SETS).map((id) => ({ id, name: setName(id), plan: SETS[id].wide, on: id === set && !edited(now), changed: id === set && edited(now) })), yours: yours.map((o) => ({ id: o.id, name: o.name, plan: o.wide ?? o.tall ?? SETS[o.base].wide, on: o.id === set })) }),
    name: () => free(called()), pick: (id) => glide(() => arrange(id)), save: store, rename: (id, name) => { byId(id)!.name = name; commit() }, remove: forget, undo: (again) => (again ? step(after, before) : step(before, after)),
  })
  /** Puts something else in a pane. If it's already on screen, the two trade places. */
  function swap(p: Pane, k: Kind) {
    if (p.k === k) return
    unfill()
    const q = pane(k), r = rect(p)
    if (q.on) { const o = rect(q); show(q, r); show(p, o) } else { hide(p); show(q, r) }
    q.e.style.zIndex = String(++top); light(); keep()
    $('.what', q.e).focus({ preventScroll: true })
  }
  function unfill() { if (!big) return; const { p, r } = big; big = null; p.e.classList.remove('max'); $('.full', p.e).ariaLabel = $('.full', p.e).title = 'Maximize'; show(p, r) }
  function fill(p: Pane) {
    if (narrow) return
    if (big?.p === p) { unfill(); return light() }
    unfill()
    big = { p, r: rect(p) }
    p.e.classList.add('max'); p.e.style.zIndex = String(++top); $('.full', p.e).ariaLabel = $('.full', p.e).title = 'Restore'
    show(p, { x: M, y: M, w: W - M * 2, h: H - M * 2 }); light()
  }

  /** Moving a pane. It lines up with its neighbors when it's close; dropped on another pane's title, the two trade places. */
  let quiet = false
  function carry(v: PointerEvent, p: Pane) {
    if (v.button || (v.target as Element).closest('button:not(.what)') || narrow || big) return
    const s = { x: v.clientX, y: v.clientY }, from = rect(p)
    let moved = false, on: Pane | undefined, raf = 0
    follow((m) => {
      const dx = m.clientX - s.x, dy = m.clientY - s.y
      if (!moved) { if (Math.hypot(dx, dy) < 5) return; moved = true; root.classList.add('moving'); p.e.classList.add('held') }
      let x = clamp(from.x + dx, 80 - p.w, W - 80), y = clamp(from.y + dy, 0, H - 40)
      const o = area.getBoundingClientRect(), mx = m.clientX - o.left, my = m.clientY - o.top
      const hit = shown().filter((q) => q !== p && mx >= q.x && mx <= q.x + q.w && my >= q.y && my <= q.y + 34).sort((a, b) => Number(b.e.style.zIndex) - Number(a.e.style.zIndex))[0]
      if (hit !== on) { on?.e.classList.remove('hit'); hit?.e.classList.add('hit'); on = hit }
      if (!on) {
        const near = (edges: number[], at: number, len: number) => { let best = 9, d = 0; for (const e of edges) for (const k of [e - at, e - at - len]) if (Math.abs(k) < best) { best = Math.abs(k); d = k } return at + d }
        const X = [M, W - M], Y = [M, H - M]
        for (const q of shown()) if (q !== p) { X.push(q.x, q.x + q.w, q.x - G, q.x + q.w + G); Y.push(q.y, q.y + q.h, q.y - G, q.y + q.h + G) }
        x = near(X, x, p.w); y = near(Y, y, p.h)
      }
      p.x = Math.round(x); p.y = Math.round(y)
      raf ||= requestAnimationFrame(() => { raf = 0; place(p); light() })
    }, () => {
      if (!moved) return
      root.classList.remove('moving'); p.e.classList.remove('held'); on?.e.classList.remove('hit')
      quiet = true; setTimeout(() => (quiet = false))
      const other = on
      if (other) glide(() => { const o = rect(other); show(other, from); show(p, o); light(); keep() })
      else { place(p); light(); keep() }
    })
  }
  /** Stretching a pane. Panes that share the edge move with it, so there's never a hole or an overlap between them. */
  function stretch(v: PointerEvent, p: Pane, ax: boolean, ay: boolean) {
    if (v.button || narrow || big) return
    v.preventDefault()
    const s = { x: v.clientX, y: v.clientY }
    const group = (at: 'x' | 'y', len: 'w' | 'h', c: 'x' | 'y', cl: 'w' | 'h') => {
      const edge = p[at] + p[len], A = new Set([p]), B = new Set<Pane>(), meet = (a: Pane, b: Pane) => a[c] < b[c] + b[cl] + G && b[c] < a[c] + a[cl] + G
      for (let n = 0; n !== A.size + B.size; ) {
        n = A.size + B.size
        for (const q of shown()) {
          if (Math.abs(q[at] - edge - G) < 4 && [...A].some((a) => meet(a, q))) B.add(q)
          if (Math.abs(q[at] + q[len] - edge) < 4 && B.size && [...B].some((b) => meet(b, q))) A.add(q)
        }
      }
      return { A: [...A].map((q) => [q, rect(q)] as const), B: [...B].map((q) => [q, rect(q)] as const), at, len, least: len === 'w' ? 0 : 1, end: len === 'w' ? W - M : H - M }
    }
    const groups = [ax && group('x', 'w', 'y', 'h'), ay && group('y', 'h', 'x', 'w')].filter((g) => !!g)
    let raf = 0
    root.classList.add('moving'); p.e.classList.add('held')
    follow((m) => {
      for (const g of groups) {
        let d = g.len === 'w' ? m.clientX - s.x : m.clientY - s.y
        for (const [q, r] of g.A) d = Math.max(d, PANES[q.k].least[g.least] - r[g.len])
        if (g.B.length) for (const [q, r] of g.B) d = Math.min(d, r[g.len] - PANES[q.k].least[g.least]); else d = Math.min(d, g.end - p[g.at] - g.A[0][1][g.len])
        d = Math.round(d)
        for (const [q, r] of g.A) q[g.len] = r[g.len] + d
        for (const [q, r] of g.B) { q[g.at] = r[g.at] + d; q[g.len] = r[g.len] - d }
      }
      raf ||= requestAnimationFrame(() => { raf = 0; for (const g of groups) for (const [q] of [...g.A, ...g.B]) place(q); light() })
    }, () => { root.classList.remove('moving'); p.e.classList.remove('held'); light(); keep() })
  }

  // ---- picking what a pane holds
  function choose(at?: HTMLElement, p?: Pane) {
    if (quiet) return
    pickPane({ at, now: p?.k, on: (k) => !!P.get(k)?.on, aim: (k) => { for (const q of P.values()) q.e.classList.toggle('aim', q.k === k) }, pick: (k) => glide(() => (p ? swap(p, k) : add(k))) })
  }
  /** A new pane takes half of the biggest one, or floats if there's no room to share. */
  function add(k: Kind) {
    unfill()
    const p = pane(k), L = PANES[k].least
    if (narrow) { const m = shown().find((q) => q.k !== 'play'); return m ? swap(m, k) : lay() }
    let r: Rect | null = null
    for (const q of shown().sort((a, b) => b.w * b.h - a.w * a.h)) {
      const [lw, lh] = PANES[q.k].least
      if (q.w - G >= lw + L[0] && (q.w > q.h || q.h - G < lh + L[1])) { const w = Math.max(L[0], Math.min(Math.round((q.w - G) / 2), q.w - G - lw)); r = { x: q.x + q.w - w, y: q.y, w, h: q.h }; show(q, { ...rect(q), w: q.w - w - G }); break }
      if (q.h - G >= lh + L[1]) { const h = Math.max(L[1], Math.min(Math.round((q.h - G) / 2), q.h - G - lh)); r = { x: q.x, y: q.y + q.h - h, w: q.w, h }; show(q, { ...rect(q), h: q.h - h - G }); break }
    }
    const w = Math.min(W - M * 2, Math.max(L[0], 420)), h = Math.min(H - M * 2, Math.max(L[1], 260))
    show(p, r ?? { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h })
    p.e.style.zIndex = String(++top); light(); keep()
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && big && !resting && !e.defaultPrevented && !document.querySelector('dialog[open]')) glide(() => { unfill(); light() }, big.p) })

  // ---- what every pane listens to
  player.subs.add((song) => { if (resting) return; if (song) { tint(player.track?.album.palette ?? []); words(back) } for (const p of shown()) { if (song) hear(p, 'track'); hear(p, 'tick') } })
  lib.subs.add(() => { if (!resting) for (const p of shown()) hear(p, 'fresh') })
  lib.learned.add(() => { if (!resting) for (const p of shown()) hear(p, 'learned') })
  lib.marked.add(() => { if (!resting) for (const p of shown()) hear(p, 'marks') })
  onRoom.add(() => { if (!resting) { roomChanged(back); shineOn(shown(), back, area) } })
  /** Another look, or another version of the panes. */
  const wear = () => { if (!dressUp(P.values())) return; roomChanged(back); if (!resting) for (const p of shown()) hear(p, 'size', 'skin') }
  changed.add((kind, k) => { if (kind === 'prefs' && (k === 'dressed' || k === 'design')) { wear(); light() } })
  onColors(() => { if (!ready || resting) return; wear(); backdrop(back); for (const p of shown()) hear(p, 'skin'); light() })

  const size = () => {
    const w = area.clientWidth, h = area.clientHeight
    if (!w || h < 100 || (w === W && h === H)) return
    W = w; H = h; roomChanged(back)
    narrow = w < 640
    root.classList.toggle('narrow', narrow)
    // Every arrangement is kept as parts of the window, so a new size is just the same parts again.
    lay(); if (big) { const { p } = big; big = null; fill(p) }
  }
  return {
    /** Every arrangement there is, yours first. */
    get sets() { return [...yours.map((o) => ({ id: o.id, name: o.name })), ...Object.keys(SETS).map((id) => ({ id, name: setName(id) }))] },
    arrange: (id: string) => glide(() => arrange(id)),
    /** Has a certain pane on screen. If somebody's made their own version of the arrangement it's usually in, that's the one. */
    bring: (k: Kind, base: string) => { if (!P.get(k)?.on) glide(() => arrange(yours.find((o) => o.base === base && k in (planned(o) ?? SETS[base][shape()]))?.id ?? base)) },
    /** What the right-click menus offer: something more to look at, or everything laid out another way. */
    tail: (): Item[] => [{ say: 'Add pane…', run: () => choose() }, { say: 'Arrangements…', run: picks }],
    /** When the last thing that can be taken back was done, and when the last thing taken back was. Nothing counts while the panes are out of sight. */
    get undoAt() { return (!resting && before.at(-1)?.at) || 0 }, get redoAt() { return (!resting && after.at(-1)?.at) || 0 },
    undo: () => step(before, after), redo: () => step(after, before),
    /** Puts one more pane on screen. */
    add: (k: Kind) => glide(() => add(k)),
    /** Paints what's behind the panes again. */
    paper() { if (!resting) backdrop(back) },
    /** The panes the small one fits on right now. */
    seats: () => shown().filter((p) => small[0].can(p.k)).map((p) => ({ k: p.k, name: PANES[p.k].name })),
    /** Which arrangement it is. */
    get arranged() { return set },
    /** Whether something's on screen. */
    has(k: Kind) { return !!P.get(k)?.on },
    /** Nothing here is on screen, so nothing here does any work. Afterwards everything catches up. */
    rest(on: boolean) { if (resting === on) return; resting = on; if (on) { for (const s of small) s.on([]); for (const p of shown()) hear(p, 'rest'); return } tint(player.track?.album.palette ?? []); backdrop(back); size(); for (const p of shown()) hear(p, 'size', 'fresh', 'track', 'tick'); light() },
    /** `arranged` is everything about the arrangements. Before that there was only `panes`. */
    start(first: string | undefined, panes: string | undefined, arranged: string | undefined) {
      let had = false
      try { if (arranged) { read(arranged); had = true } } catch { yours = [] }
      if (!had) { adopt(panes); set = first && first in SETS ? first : 'Browser'; const o = byId(`own-${set}`); now = o ?? { base: set }; if (o) set = o.id }
      tint(player.track?.album.palette ?? [])
      backdrop(back); size(); ready = true; light(); last = state(); if (!had && yours.length) save()
      new ResizeObserver(size).observe(area)
    },
  }
}
export type Frame = ReturnType<typeof frame>
