// Songs by album, as a shelf seen from the side: every album has a spine beside its songs, and the cover of the one that's playing slides out
// from behind it. Resting the pointer on another spine has a look at its cover, over the songs, so nothing moves. Like the rows, only spines
// that can be seen are there, and a cover's only loaded once it comes out.
import './spines.css'
import { clamp, el, html } from '../dom'
import { cover, type Album, type Track } from '../library'
import { moves, store } from '../store'
import { shine } from '../theme'

export const SPINE = 40
const LOOK = 90, GONE = 700
interface Group { al: Album; i: number; n: number }
interface Spine { g: Group; e: HTMLElement; face: HTMLElement; slot: HTMLElement; size: number; gone: number }

export function shelf(body: HTMLElement, o: { made(e: HTMLElement, al: Album, i: number): void }) {
  const layer = el`<div class="spl" aria-hidden="true"></div>`, live = new Map<number, Spine>()
  let groups: Group[] = [], of: Int32Array = new Int32Array(0), H = 36, open = -1, wide = 224, wait = 0
  body.append(layer)
  const slides = () => store.prefs.spines === 'record' ? 0.29 : 0
  const fits = (g: Group) => Math.min(g.n * H, wide)
  /** Puts a cover behind a spine, ready to come out. */
  const fill = (s: Spine) => { clearTimeout(s.gone); if (s.slot.firstChild) return; const { al } = s.g; s.slot.append(el`<div class="case"><i class="blur"><i></i></i>${store.prefs.spines === 'record' && html`<i class="rec"></i>`}<img alt="" src="${cover(al, 640)}"></div>`); (s.slot.querySelector('.blur > i') as HTMLElement).style.backgroundImage = `url("${cover(al)}")` }
  const empty = (s: Spine) => { clearTimeout(s.gone); s.gone = window.setTimeout(() => { if (!s.e.matches('.open, .peek')) s.slot.replaceChildren() }, moves() ? GONE : 0) }
  const view = () => ({ top: body.scrollTop, h: body.clientHeight })
  /** The name and the cover stay in the middle of what's showing of their album. */
  function place(s: Spine) {
    const { top, h } = view(), y = s.g.i * H, all = s.g.n * H, a = clamp(top - y, 0, all), z = clamp(y + all - top - h, 0, all), seen = Math.max(Math.min(150, all), all - a - z), from = Math.min(a, all - seen)
    s.face.style.top = `${from}px`; s.face.style.height = `${seen}px`
    if (!s.e.classList.contains('open')) return
    const tall = Math.min(all, h), at = clamp(top - y, 0, all - tall), S = s.size, c = clamp(a + (all - a - z - S) / 2, 0, all - S)
    s.slot.style.cssText = `top:${at}px;height:${tall}px;--at-size:${S}px;--at-cy:${Math.round(clamp(c - at, 0, tall - S))}px`
  }
  function make(k: number): Spine {
    const g = groups[k], tall = g.n * H, e = el`<div class="sp">${g.n > 2 ? html`<div class="nm"><b>${g.al.title}</b>${tall > 240 && html`<span>${g.al.artist}</span>`}</div>` : html`<img alt="" src="${cover(g.al)}">`}<div class="slot"></div></div>`
    e.style.cssText = `top:${g.i * H}px;height:${tall}px`; e.style.setProperty('--at-a', shine(g.al.palette?.[0] ?? ''))
    const s: Spine = { g, e, face: e.firstElementChild as HTMLElement, slot: e.lastElementChild as HTMLElement, size: fits(g), gone: 0 }
    e.onpointerenter = (v) => {
      clearTimeout(wait); if (v.pointerType === 'touch' || open === k) return
      wait = window.setTimeout(() => {
        if (open === k || !e.isConnected) return
        const { top, h } = view(), S = Math.min(224, h - 12, body.clientWidth - 90), y = clamp(g.i * H + (tall - S) / 2, top + 6, top + h - S - 6)
        fill(s); s.slot.style.cssText = `top:${Math.round(y - g.i * H)}px;height:${S}px;--at-size:${S}px;--at-cy:0px`; void s.slot.offsetWidth; e.classList.add('peek')
      }, LOOK)
    }
    e.onpointerleave = () => { clearTimeout(wait); if (e.classList.contains('peek')) { e.classList.remove('peek'); empty(s) } }
    o.made(e, g.al, g.i)
    if (k === open) { fill(s); e.classList.add('open') }
    layer.append(e); return s
  }
  const drop = (k: number, s: Spine) => { clearTimeout(s.gone); s.e.remove(); live.delete(k) }
  const clear = () => { clearTimeout(wait); for (const [k, s] of live) drop(k, s) }
  return {
    /** Other songs, another size or another way of coming out. */
    set(l: Track[], h: number, room: number, on: Track | undefined) {
      clear(); H = h; wide = Math.round(clamp((room - 250) * 0.45, 72, 224)); groups = []; of = new Int32Array(l.length)
      l.forEach((t, i) => { const g = groups.at(-1); if (g?.al === t.album) g.n++; else groups.push({ al: t.album, i, n: 1 }); of[i] = groups.length - 1 })
      open = -1; const i = on ? l.indexOf(on) : -1; if (i >= 0) this.turn(i)
    },
    /** The song at `i` is playing, or none of these if it's -1. */
    turn(i: number) {
      const k = i < 0 ? -1 : of[i]; if (k === open) return
      const was = live.get(open), now = live.get(k); open = k
      if (was) { was.e.classList.remove('open'); empty(was) }
      if (k >= 0) body.style.setProperty('--at-room', `${Math.round(fits(groups[k]) * (1 + slides()))}px`)
      if (now) { clearTimeout(wait); now.e.classList.remove('peek'); now.e.classList.add('open'); const fresh = !now.slot.firstChild; if (fresh) now.e.classList.remove('open'); fill(now); now.e.classList.add('open'); place(now); if (fresh) { now.e.classList.remove('open'); void now.slot.offsetWidth; now.e.classList.add('open') } }
    },
    /** Whether the song at `i` makes room for its cover. */
    inside: (i: number) => of[i] === open,
    /** What the song at `i` is colored by. */
    tint: (i: number) => shine(groups[of[i]]?.al.palette?.[0] ?? ''),
    paint() {
      if (!groups.length) return
      const { top, h } = view(), n = of.length, a = of[clamp(Math.floor(top / H) - 2, 0, n - 1)], b = of[clamp(Math.ceil((top + h) / H) + 1, 0, n - 1)]
      for (const [k, s] of live) if (k < a || k > b) drop(k, s)
      for (let k = a; k <= b; k++) { let s = live.get(k); if (!s) live.set(k, (s = make(k))); place(s) }
    },
    clear() { clear(); groups = []; of = new Int32Array(0); open = -1 },
  }
}
