// Menus. There's only ever one open, with its submenus beside it. `onMenu` says what right-clicking something offers; the nearest thing
// with an answer wins.
import { $, $$, clamp, el, html, icon, many } from './dom'
import { fieldMenu, isField } from './native'
import { arc, dial, fan, fits, type Round } from './round'
import { moves, store } from './store'

type Icon = keyof typeof icon
export interface Do { say: string; note?: string; icon?: Icon; off?: boolean; /** The one that's chosen now. */ on?: boolean; run(): void }
/** `more` opens another menu beside it, when it's pointed at. `stars` is a row of them, with a heart. */
export type Item = Do | { say: string; note?: string; icon?: Icon; off?: boolean; more(): Item[] } | { stars: number; love: boolean; rate(n: number): void; heart(on: boolean): void } | '-'
/** The same menu for something that has to make way first, because what's picked may open something of its own. */
export const after = (l: Item[], shut: (then: () => void) => void): Item[] => l.map((i) => (i === '-' || 'stars' in i ? i : 'more' in i ? { ...i, more: () => after(i.more(), shut) } : { ...i, run: () => shut(() => i.run()) }))
export interface Menu { title?: string; items: Item[]; /** Panes and arrangements aren't added to it. */ short?: boolean; /** The cover, for a menu that can go around one. */ art?: string; /** Where to open when it wasn't the mouse that asked. */ by?: Element | null }
type At = Element | { x: number; y: number }

const makers = new WeakMap<Element, (e: MouseEvent) => Menu | null>()
export const onMenu = (on: Element, make: (e: MouseEvent) => Menu | null) => void makers.set(on, make)

// Behind the menu and over everything else, so the click that closes a menu doesn't also press what's under it.
const behind = el`<div class="behind" popover="manual"></div>`
/** The open menu, then the submenu beside it, and so on. */
let open: { box: HTMLElement; from: HTMLElement | null; round?: Round }[] = []
let root: HTMLElement = document.body, back: Element | null = null, owner: Element | null = null, wait = 0

/** Whatever's on top: a dialog if one's open, because nothing outside it can be used. */
export const host = () => $$('dialog[open]').at(-1) ?? root
/** Puts something above everything, in whichever window is being used. */
export function lift(e: HTMLElement) { if (e.parentElement !== host()) host().append(e); if (!e.matches(':popover-open')) e.showPopover() }
const later = (f: () => void, ms: number) => { clearTimeout(wait); wait = window.setTimeout(f, ms) }

/** Closes submenus until `n` menus are left. */
function trim(n: number) {
  clearTimeout(wait)
  for (const l of open.splice(n)) { if (l.box.contains(document.activeElement)) open.at(-1)?.box.focus({ preventScroll: true }); l.from?.setAttribute('aria-expanded', 'false'); l.box.remove() }
}
export function closeMenu() {
  if (!open.length) return
  const held = open.some((l) => l.box.contains(document.activeElement))
  trim(0)
  behind.remove()
  if (held && back instanceof HTMLElement) back.focus({ preventScroll: true })
  owner?.setAttribute('aria-expanded', 'false')
}

/** Opens under a button, or at a point. */
export function openMenu(m: Menu, at: At, keys = false) {
  closeMenu()
  back = document.activeElement
  owner = at instanceof Element && at.hasAttribute('aria-haspopup') ? at : null
  owner?.setAttribute('aria-expanded', 'true')
  lift(behind)
  show(m, at, keys)
}
function side(from: HTMLElement, items: Item[], keys: boolean) {
  const n = open.findIndex((l) => l.box.contains(from)) + 1
  if (open[n]?.from === from) { trim(n + 1); if (keys) $('button:not([disabled])', open[n].box).focus(); return }
  trim(n)
  from.setAttribute('aria-expanded', 'true')
  show({ items }, from, keys, from)
}
function show(m: Menu, at: At, keys: boolean, from: HTMLElement | null = null) {
  const box = el`<div class="menu" role="menu" tabindex="-1" popover="manual"></div>`, level = open.length
  // Pointing at something else closes the submenu, but not at once: the way there may lead across a corner of its neighbors.
  const point = (b: HTMLElement, f = () => trim(level + 1), ms = 240) => { b.onpointerenter = () => { box.focus({ preventScroll: true }); later(f, ms) } }
  const n = m.items.filter((i) => i !== '-' && !('stars' in i)).length, on = open.at(-1)
  const shape = !from && m.art && store.prefs.songMenu !== 'list' && fits(n) ? store.prefs.songMenu : on?.round && from && n < 7 && m.items.every((i) => i === '-' || ('run' in i && i.say.length < 19)) ? 'fan' : null
  const parts = m.items.filter((i) => !shape || i !== '-').map((i) => {
    if (i === '-') return el`<hr>`
    if ('stars' in i) {
      const r = el`<div class="mk-row">${[1, 2, 3, 4, 5].map((n) => html`<button role="menuitem" data-n="${n}" aria-label="${many(n, 'star')}" class="${n <= i.stars && 'lit'}">★</button>`)}<button role="menuitem" class="ht ${i.love && 'lit'}" aria-label="${i.love ? 'Take the heart away' : 'Give it a heart'}">♥</button></div>`
      for (const b of $$('[data-n]', r)) { const n = Number(b.dataset.n); b.onclick = () => { closeMenu(); i.rate(n === i.stars ? 0 : n) }; b.onpointerenter = () => { for (const x of $$('[data-n]', r)) x.classList.toggle('lit', Number(x.dataset.n) <= n) } }
      r.onpointerleave = () => { for (const x of $$('[data-n]', r)) x.classList.toggle('lit', Number(x.dataset.n) <= i.stars) }
      $('.ht', r).onclick = () => { closeMenu(); i.heart(!i.love) }
      return r
    }
    if ('more' in i) {
      const b = el`<button role="menuitem" aria-haspopup="menu" aria-expanded="false" ${i.off && html`disabled`}>${shape && i.icon && icon[i.icon]}<span>${i.say}</span><small>${i.note} ›</small></button>`
      b.onclick = (e) => side(b, i.more(), e.detail === 0)
      point(b, () => side(b, i.more(), false), 90)
      return b
    }
    const b = el`<button role="menuitem" ${i.off && html`disabled`} ${i.on && html`class="chosen"`}>${shape && i.icon && icon[i.icon]}<span>${i.say}</span><small>${i.on ? '✓' : i.note}</small></button>`
    b.onclick = () => { closeMenu(); i.run() }
    point(b)
    return b
  })
  box.append(...(m.title ? [el`<p>${m.title}</p>`] : []), ...parts)
  box.onpointerenter = () => clearTimeout(wait)
  box.onkeydown = (e) => {
    const l = $$('button:not([disabled])', box), now = document.activeElement as HTMLElement, i = l.indexOf(now)
    const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key]
    if (e.key === 'Escape' || e.key === 'Tab') closeMenu()
    else if (to !== undefined) { trim(level + 1); l.at(to % l.length)?.focus() }
    else if (e.key === 'ArrowRight' && now.ariaHasPopup === 'menu') now.click()
    else if (e.key === 'ArrowLeft' && from) { trim(level); from.focus() }
    else return
    e.preventDefault(); e.stopPropagation()
  }
  if (shape) {
    const p = at instanceof Element ? at.getBoundingClientRect() : at
    open.push({ box, from, round: shape === 'fan' ? fan(box, on!, from!) : (shape === 'dial' ? dial : arc)(box, p instanceof DOMRect ? { x: p.x + Math.min(p.width / 2, 90), y: p.y + p.height / 2 } : p, m.art!) })
    lift(box)
    if (moves()) box.animate([shape === 'dial' ? { opacity: 0, transform: 'scale(.6) rotate(-40deg)' } : { opacity: 0, transform: shape === 'arc' ? 'scale(.8)' : 'scale(.94)' }, {}], { duration: shape === 'fan' ? 130 : 220, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    if (keys) $('button:not([disabled])', box).focus({ preventScroll: true }); else if (!from) box.focus({ preventScroll: true })
    return
  }
  open.push({ box, from })
  lift(box)
  const w = box.offsetWidth, h = box.offsetHeight, r = at instanceof Element ? at.getBoundingClientRect() : null
  let x = r ? r.left : (at as { x: number }).x, y = r ? r.bottom + 4 : (at as { y: number }).y
  // Beside the thing it came from, on whichever side has room.
  if (from && r) { x = r.right + w + 6 <= innerWidth ? r.right + 3 : r.left - w - 3; y = r.top - 7 }
  // No room below: go above instead.
  else if (y + h + 8 > innerHeight) y = (r ? r.top - 4 : y) - h
  box.style.left = `${clamp(x, 8, Math.max(8, innerWidth - w - 8))}px`
  box.style.top = `${clamp(y, 8, Math.max(8, innerHeight - h - 8))}px`
  if (moves()) box.animate([{ opacity: 0, transform: from ? `translateX(${r && x < r.left ? 6 : -6}px)` : 'translateY(-5px)' }, {}], { duration: 130, easing: 'ease-out' })
  if (keys) (box.querySelector<HTMLElement>('button:not([disabled])') ?? box).focus({ preventScroll: true })
  else if (!from) box.focus({ preventScroll: true })
}

/** `tail` goes at the end of every menu that isn't the window's own, so it's always within reach. */
export function menus(on: HTMLElement, tail: () => Item[]) {
  root = on
  behind.onpointerdown = closeMenu
  addEventListener('blur', closeMenu)
  addEventListener('resize', closeMenu)
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as Element
    e.preventDefault()
    if (isField(t)) return openMenu({ items: fieldMenu(t) }, { x: e.clientX, y: e.clientY }, e.button !== 2)
    if (t.closest('dialog:not(.every, .holo), .menu, .veil')) return
    for (let n: Element | null = t; n; n = n.parentElement) {
      const m = makers.get(n)?.(e)
      if (m && !m.short && n !== root && n.closest('main')) m.items = [...m.items, ...(m.items.length ? ['-' as const] : []), ...tail()]
      if (m) { const keys = e.button !== 2; return openMenu(m, keys && m.by ? m.by : { x: e.clientX, y: e.clientY }, keys) }
    }
  })
}
