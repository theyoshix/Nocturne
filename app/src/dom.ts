// Small helpers for building the page. Song names come from files, so anything put into HTML is made safe unless it's marked as markup.
import { inkOf } from './theme'
export class Markup { readonly html: string; constructor(html: string) { this.html = html } }
type Bit = string | number | false | null | undefined | Markup | Markup[]
const safe = (v: Bit): string => v instanceof Markup ? v.html : Array.isArray(v) ? v.map((x) => x.html).join('') : v === false || v == null ? '' : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export const html = (s: TemplateStringsArray, ...v: Bit[]) => new Markup(s.reduce((out, x, i) => out + safe(v[i - 1]) + x))

/** One element. */
export function el<T extends HTMLElement = HTMLElement>(s: TemplateStringsArray, ...v: Bit[]): T {
  const t = document.createElement('template')
  t.innerHTML = html(s, ...v).html.trim()
  const n = t.content.firstElementChild as T
  n.remove()
  return n
}
export const $ = <T extends HTMLElement = HTMLElement>(q: string, from: ParentNode = document) => from.querySelector<T>(q)!
export const $$ = <T extends HTMLElement = HTMLElement>(q: string, from: ParentNode = document) => [...from.querySelectorAll<T>(q)]
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export const svg = (d: string) => new Markup(`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`)
export const PATHS = {
  prev: 'M6 5h2v14H6zM20 5v14L9 12z', next: 'M16 5h2v14h-2zM4 5v14l11-7z', play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  close: 'M5 3l7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z', grow: 'M3 3h8v3H6v5H3zM21 21h-8v-3h5v-5h3z', add: 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z', min: 'M4 17h16v3H4z',
  shuffle: 'M3 6h4l10 12h2v-3l4 4.500-4 4.500v-3h-3L6 9H3zM3 18h3l2.500-3-1.900-2.300L6 15H3zM13 9l3-3h3V3l4 4.500L19 12V9h-2l-2.100 2.300z', repeat: 'M6 6h11V3l5 4.500L17 12V9H9v4H6zM18 18H7v3l-5-4.500L7 12v3h8v-4h3z',
  sound: 'M3 9h4l6-5v16l-6-5H3zM16 8c2 2 2 6 0 8l1.500 1.500c3-3 3-8 0-11z', queue: 'M3 5h18v3H3zM3 11h18v3H3zM3 17h11v3H3z', albums: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
  spark: 'M12 1l2.600 8.400L23 12l-8.400 2.600L12 23l-2.600-8.400L1 12l8.400-2.600z', undo: 'M9 3L2 9.500 9 16v-4h5a4 4 0 0 1 0 8H7v3h7a7 7 0 0 0 0-14H9z', redo: 'M15 3l7 6.500-7 6.500v-4h-5a4 4 0 0 0 0 8h7v3h-7a7 7 0 0 1 0-14h5z', find: 'M10 2a8 8 0 1 0 4.900 14.300l5.400 5.400 2-2-5.400-5.400A8 8 0 0 0 10 2zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  words: 'M3 4h18v3H3zM3 10h12v3H3zM3 16h16v3H3z', eq: 'M4 3h3v7H4zM4 14h3v7H4zM2 10h7v4H2zM11 3h3v3h-3zM11 10h3v11h-3zM9 6h7v4H9zM18 3h3v10h-3zM18 17h3v4h-3zM16 13h7v4h-7z', keys: 'M2 5h20v14H2zM5 8v2h2V8zM9 8v2h2V8zM13 8v2h2V8zM17 8v2h2V8zM5 12v2h2v-2zM17 12v2h2v-2zM8 14.500v2h8v-2zM9 12v1.500h6V12z', pc: 'M2 3h20v14h-8v2h4v2H6v-2h4v-2H2zM5 6v8h14V6z', about: 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM10.500 5h3v3h-3zM10.500 10h3v9h-3z',
  radio: 'M17.500 1.500l1 2.800L9.500 7H21v14H3V7.500zM7.500 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM14 10v2.500h5V10zM14 15v2.500h5V15z',
  pods: 'M12 1a4 4 0 0 0-4 4v7a4 4 0 0 0 8 0V5a4 4 0 0 0-4-4zM4 11h2.500v1a5.500 5.500 0 0 0 11 0v-1H20v1a8 8 0 0 1-6.700 7.900V22h-2.600v-2.100A8 8 0 0 1 4 12z', down: 'M10 2h4v9h5l-7 8-7-8h5zM3 20h18v2.500H3z', tick: 'M9 15.800l-4.700-4.700L2 13.400l7 7L22 7.400l-2.300-2.300z', dots: 'M3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4z',
  fade: 'M11 2a10 10 0 0 0 0 20zM13 3h3v3h-3zM18 6h3v3h-3zM13 8h3v3h-3zM18 11h3v3h-3zM13 13h3v3h-3zM18 16h2v2h-2zM13 18h3v3h-3z', through: 'M3 2l13 7-5.500 1.800L8 16zM12 14l2-2 2 2-2 2zM15.500 17.500l2-2 4.500 4.500v2h-2z',
  slim: 'M2 7h7v10H2zM11 7h11v4H11zM11 13h7v4h-7z', mini: 'M3 3h18v9H3zM3 14h7v7H3zM12 14h9v3h-9zM12 19h9v2h-9z',
  tune: 'M2 5h9V3h3v7h-3V8H2zM16 5h6v3h-6zM2 16h4v-2h3v7H6v-2H2zM11 16h11v3H11z',
  flask: 'M8 1h8v3h-1v6l6.500 11a1.500 1.500 0 0 1-1.300 2.300H3.800A1.500 1.500 0 0 1 2.500 21L9 10V4H8zM11.500 4v7l-3 5h7l-3-5V4z',
  crop: 'M6 1h3v14h14v3h-5v5h-3v-5H6V9H1V6h5zM11 6h7v7h-3V9h-4z', send: 'M2 3l20 9-20 9 3-7.500 9-1.500-9-1.500z', stop: 'M5 5h14v14H5z',
  lunaris: 'M3 1.500l6 4.500h6l6-4.500V13a9 9.500 0 0 1-18 0zM8.300 11a1.500 2.200 0 1 0 0 4.400a1.500 2.200 0 1 0 0-4.400zM15.700 11a1.500 2.200 0 1 0 0 4.400a1.500 2.200 0 1 0 0-4.400z',
  hall: 'M2 2h20v4H2zM3 7h7c-.300 6-2.500 10-7 12zM21 7h-7c.300 6 2.500 10 7 12zM2 20h20v2H2z',
  song: 'M8 3l13-2v15.500a3.500 3 0 1 1-3-3V6.500L11 7.600v11.900a3.500 3 0 1 1-3-3z', user: 'M12 2a5 5 0 1 0 0 10a5 5 0 0 0 0-10zM2 22c0-6 4-8.500 10-8.500S22 16 22 22z',
  phone: 'M6 1h12v22H6zM8.500 4v13.500h7V4zM10.500 19v1.800h3V19z',
  upnext: 'M2 4h14v3H2zM2 10h7v3H2zM2 16h7v3H2zM12 10l10 6-10 6z', enqueue: 'M2 4h18v3H2zM2 10h9v3H2zM2 16h9v3H2zM16 10h3v4h4v3h-4v4h-3v-4h-4v-3h4z', goto: 'M2 10h11V4l9 8-9 8v-6H2z', edit: 'M3 17L14 6l4 4L7 21H3zM15.500 4.500l2-2 4 4-2 2z',
  want: 'M5 2h14v20l-7-5.500L5 22z', trail: 'M2 16h6v6H2zM9 2h6v6H9zM16 16h6v6h-6zM5.500 15l4-7 2 1-4 7zM12.500 9l2-1 4 7-2 1z',
  look: 'M12 2a10 10 0 1 0 0 20zM14 2.200v19.600A10 10 0 0 0 14 2.200z', lay: 'M3 3h18v7H3zM3 12h10v9H3zM15 12h6v9h-6z', small: 'M3 3h18v18H3zM12 12v7h7v-7z',
}
export const icon = Object.fromEntries(Object.entries(PATHS).map(([k, d]) => [k, svg(d)])) as Record<keyof typeof PATHS, Markup>

/** Clears a canvas to fit its box, and hands back something to draw on, in ordinary pixels. */
export function fit(cv: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  inkOf(cv)
  const k = Math.min(devicePixelRatio, 1.5), w = cv.offsetWidth, h = cv.offsetHeight
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k) }
  const c = cv.getContext('2d')!
  c.setTransform(k, 0, 0, k, 0, 0)
  c.globalAlpha = 1
  c.clearRect(0, 0, w, h)
  return [c, w, h]
}

/** Follows the pointer until it's let go. */
export function follow(move: (e: PointerEvent) => void, done?: () => void) {
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); done?.() }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}

export interface Rows { n: number; h: number; paint(fresh?: boolean): void; set(n: number, h?: number): void; show(i: number, third?: boolean): void }
/** A list of any length that only builds the rows you can see. `make(i)` builds row i, `mark` keeps it up to date. */
export function rows(box: HTMLElement, o: { h: number; make(i: number): HTMLElement; mark?(r: HTMLElement, i: number): void; moved?(): void }): Rows {
  const long = el`<div class="long"></div>`, live = new Map<number, HTMLElement>()
  box.append(long)
  const list: Rows = {
    n: 0, h: o.h,
    paint(fresh) {
      if (fresh) { live.clear(); long.replaceChildren() }
      const a = Math.max(0, Math.floor(box.scrollTop / list.h) - 2), b = Math.min(list.n, Math.ceil((box.scrollTop + box.clientHeight) / list.h) + 2)
      for (const [i, r] of live) if (i < a || i >= b) { r.remove(); live.delete(i) }
      for (let i = a; i < b; i++) {
        let r = live.get(i)
        if (!r) { r = o.make(i); r.style.top = `${i * list.h}px`; r.style.height = `${list.h}px`; live.set(i, r); long.append(r) }
        o.mark?.(r, i)
      }
      o.moved?.()
    },
    set(n, h = list.h) { list.n = n; list.h = h; long.style.height = `${n * h}px`; list.paint(true) },
    show(i, third) {
      const y = i * list.h, H = box.clientHeight
      if (third) box.scrollTop = Math.max(0, i - Math.floor((H * 0.3) / list.h)) * list.h
      else if (y < box.scrollTop) box.scrollTop = y
      else if (y + list.h > box.scrollTop + H) box.scrollTop = y + list.h - H
      list.paint()
    },
  }
  box.addEventListener('scroll', () => list.paint(), { passive: true })
  return list
}

export const time = (s: number) => { const t = Math.max(0, Math.floor(s || 0)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, z = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${z}` : `${m}:${z}` }
export const long = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : m < 6000 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 60).toLocaleString()} hours` }
export const many = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`

let toast: HTMLElement | undefined, gone = 0
/** In front of everything. An open dialog covers the page and takes its clicks, so the line goes inside it, and back out if it closes first. */
function front(t: HTMLElement) {
  const d = [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1)
  ;(d ?? document.body).append(t); t.showPopover()
  d?.addEventListener('close', () => { if (t.parentElement === d && !t.hidden) front(t) }, { once: true })
}
/** A line that says something went wrong, or was done, then leaves. */
/** `act` is a button on it, such as Undo. */
export function tell(text: string, bad = true, act?: { say: string; run(): void }) {
  toast ??= el`<p class="toast" role="status" popover="manual"></p>`
  toast.textContent = text
  if (act) { const b = el`<button>${act.say}</button>`; b.onclick = () => { toast!.hidden = true; act.run() }; toast.append(b) }
  toast.classList.toggle('bad', bad); toast.hidden = false; front(toast)
  clearTimeout(gone); gone = window.setTimeout(() => (toast!.hidden = true), act ? 12000 : 6000)
}
