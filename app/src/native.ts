// Nothing of the browser's own is ever shown: not its tooltips, its menu in text boxes, its suggestions, or what its keys open. Its dropdowns
// are restyled in native.css, and theme/picker.ts stands in for its color window.
import './native.css'
import { backend } from './backend'
import { $$, clamp, el } from './dom'
import { lift, type Item } from './menu'

type Field = HTMLInputElement
const tall = (e: Element) => e instanceof HTMLTextAreaElement
export const isField = (e: Element): e is Field => tall(e) || e instanceof HTMLInputElement && !['range', 'checkbox', 'button'].includes(e.type)

/** What right-clicking a text box offers. */
export function fieldMenu(f: Field): Item[] {
  // Number boxes don't say what's selected in them.
  const some = f.type === 'number' || f.selectionStart !== f.selectionEnd, run = (what: string, v?: string) => { f.focus(); document.execCommand(what, false, v) }
  return [
    { say: 'Cut', note: 'Ctrl X', off: !some, run: () => run('cut') }, { say: 'Copy', note: 'Ctrl C', off: !some, run: () => run('copy') },
    { say: 'Paste', note: 'Ctrl V', run: () => void backend.clipboard().then((t) => { if (t) run('insertText', tall(f) ? t : t.replace(/[\r\n]+/g, ' ')) }, () => {}) }, '-',
    { say: 'Select all', note: 'Ctrl A', off: !f.value, run: () => { f.focus(); f.select() } },
  ]
}

/** Suggestions under a text box. */
export function suggest(f: Field, from: () => string[]) {
  let box: HTMLElement | null = null
  const close = () => { box?.remove(); box = null }
  const take = (v: string) => { f.value = v; f.dispatchEvent(new Event('input')); close() }
  const show = () => {
    const w = f.value.trim().toLowerCase(), all = from(), l = [...all.filter((x) => x.toLowerCase().startsWith(w)), ...all.filter((x) => !x.toLowerCase().startsWith(w) && x.toLowerCase().includes(w))].slice(0, 7)
    close()
    if (!l.length || (l.length === 1 && l[0] === f.value)) return
    box = el`<div class="menu sug" popover="manual" role="listbox"></div>`
    // On the way down, so the text box keeps the keyboard.
    box.append(...l.map((x) => { const b = el`<button tabindex="-1" role="option"><span>${x}</span></button>`; b.onpointerdown = (e) => { e.preventDefault(); take(x) }; return b }))
    lift(box)
    const r = f.getBoundingClientRect(), h = box.offsetHeight
    Object.assign(box.style, { left: `${r.left}px`, width: `${Math.max(r.width, 180)}px`, top: `${r.bottom + 4 + h > innerHeight ? r.top - h - 4 : r.bottom + 4}px` })
  }
  f.addEventListener('input', (e) => { if (e.isTrusted) show() })
  f.addEventListener('click', () => { if (!box) show() })
  f.addEventListener('blur', close)
  f.addEventListener('keydown', (e) => {
    const l = box ? $$('button', box) : [], i = l.findIndex((b) => b.classList.contains('at')), d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (d && !box) show()
    else if (d) { l[i]?.classList.remove('at'); l.at((i < 0 && d < 0 ? -1 : i + d) % l.length)?.classList.add('at') }
    else if (e.key === 'Enter' && i >= 0) take(l[i].textContent!)
    else if (e.key === 'Escape' && box) close()
    else return
    e.preventDefault(); e.stopPropagation()
  })
}

// ---- tooltips. Everything still says what it is in `title`; it's taken away before the browser gets to show it
const tip = el`<div class="tip" role="tooltip" popover="manual"></div>`
let on: HTMLElement | null = null, wait = 0, gone = 0
function take(e: HTMLElement) {
  const t = e.getAttribute('title')
  if (t === null) return
  e.removeAttribute('title')
  if (t) e.dataset.tip = t; else delete e.dataset.tip
  // Without words of its own, that was also its name for a screen reader.
  if (t && !e.ariaLabel && !(e instanceof HTMLImageElement) && !e.textContent?.trim()) e.ariaLabel = t
}
const hide = () => { clearTimeout(wait); if (tip.isConnected) { tip.remove(); gone = performance.now() } }
function show(at: number | null) {
  const e = on, t = e?.dataset.tip
  if (!e?.isConnected || !t || e.ariaExpanded === 'true') return hide()
  // Nothing to add to words you can already read in full.
  const whole = [e, ...$$('*', e)].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX === 'visible')
  if (e.textContent?.trim() === t && whole) return
  tip.textContent = t
  // The slim window has no room for one that isn't over what it's about.
  if (innerHeight < 100) return
  lift(tip)
  const r = e.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, x = at !== null && r.width > 160 ? at : r.left + r.width / 2
  tip.style.left = `${clamp(x - w / 2, 6, Math.max(6, innerWidth - w - 6))}px`
  tip.style.top = `${r.bottom + 8 + h < innerHeight ? r.bottom + 8 : Math.max(6, r.top - h - 8)}px`
}
const watch = new MutationObserver(() => { if (!on) return; const was = on.dataset.tip; take(on); if (tip.isConnected && on.dataset.tip !== was) show(null) })
function over(t: Element | null, at: number | null) {
  for (let n = t; n; n = n.parentElement) if (n instanceof HTMLElement) take(n)
  const e = t?.closest<HTMLElement>('[data-tip]') ?? null
  if (e === on) return
  hide(); watch.disconnect(); on = e
  if (!e) return
  watch.observe(e, { attributes: true, attributeFilter: ['title'] })
  // The next one comes sooner when you've just been reading one.
  wait = window.setTimeout(() => show(at), performance.now() - gone < 400 ? 90 : 520)
}

let tabbed = false
/** The browser's own keys: finding, printing, reloading, saving, zooming and the like. */
const ITS = /^(F3|F5|F7|Ctrl\+(Key[FGHJOPRSU]|Shift\+Key[GR]|Equal|Minus|Digit0|Numpad(Add|Subtract|0)))$/
export function native() {
  document.addEventListener('pointerover', (e) => over(e.target as Element, e.clientX))
  document.documentElement.addEventListener('pointerleave', () => over(null, null))
  document.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement
    if (isField(t)) { t.autocomplete = 'off'; t.spellcheck = false }
    if (tabbed) over(t, null)
  })
  document.addEventListener('focusout', () => { if (tabbed) over(null, null) })
  document.addEventListener('pointerdown', () => { tabbed = false; hide() }, true)
  document.addEventListener('scroll', hide, true)
  addEventListener('blur', hide)
  addEventListener('keydown', (e) => {
    tabbed = e.key === 'Tab'; hide()
    if (ITS.test(`${e.ctrlKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.code}`)) e.preventDefault()
  }, true)
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
}
