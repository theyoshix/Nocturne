// Picking what goes in a pane. Every kind has a drawing, they're in groups, and typing narrows them down. It opens from the title that was clicked, and
// pointing at one that's already on screen lights up where it is, because picking that has the two trade places.
import { $, $$, clamp, el, html, icon } from './dom'
import { KINDS, PANES, type Kind } from './panes'
import { GROUPS, picture, PICTURES, sample } from './panes/pictures'
import { moves } from './store'

interface Ask { /** What was clicked, or nothing to have it in the middle. */ at?: HTMLElement; /** What the pane holds now. Without one, it's for a new pane. */ now?: Kind; on(k: Kind): boolean; aim(k: Kind | null): void; pick(k: Kind): void }

const TILE = 150, GAP = 12, PAD = 16
let open: (() => void) | null = null

export function pickPane(o: Ask) {
  open?.()
  sample()
  const d = el<HTMLDialogElement>`<dialog class="pk" aria-label="${o.now ? 'Change pane' : 'Add pane'}"><header><b>${o.now ? 'Change pane' : 'Add pane'}</b><label class="look">${icon.find}<input type="search" placeholder="Search" aria-label="Search panes" maxlength="40"></label><button class="ib" aria-label="Close" title="Close">${icon.close}</button></header><div class="all"></div></dialog>`
  const all = $('.all', d), q = $<HTMLInputElement>('input', d), wide = Math.min(6 * (TILE + GAP) - GAP + PAD * 2 + 10, innerWidth - 16), cols = Math.max(2, Math.floor((wide - PAD * 2 - 10 + GAP) / (TILE + GAP)))
  d.style.width = `${wide}px`; all.style.setProperty('--at-cols', String(cols))
  for (const g of GROUPS) {
    const l = KINDS.filter((k) => PICTURES[k].group === g).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), s = el`<section><h3>${g}</h3></section>`
    s.style.setProperty('--at-span', String(Math.min(cols, l.length)))
    s.append(...l.map((k) => {
      const on = o.on(k), me = k === o.now, b = el<HTMLButtonElement>`<button class="kind" data-k="${k}" ${me && html`aria-current="true"`} ${!o.now && on && html`disabled`}><span class="pic">${picture(k)}${on && !me && html`<small>On screen</small>`}</span><span class="nm">${PANES[k].name}</span></button>`
      b.onclick = () => shut(() => { if (!me) o.pick(k) })
      const aim = () => o.aim(on && !me ? k : null)
      b.onpointerenter = aim; b.onpointerleave = () => o.aim(null); b.onfocus = () => { if (b.matches(':focus-visible')) aim() }; b.onblur = () => o.aim(null)
      return b
    }))
    all.append(s)
  }
  const none = el`<p class="none" hidden>No pane by that name.</p>`
  all.append(none)
  const seen = () => $$<HTMLButtonElement>('.kind:not([hidden], :disabled)', all)

  let going = false
  function shut(then?: () => void) {
    if (going) return
    going = true; open = null; o.aim(null)
    const end = () => { d.close(); d.remove(); then?.() }
    if (!moves()) return end()
    d.classList.add('going')
    d.animate([{}, { opacity: 0, scale: '.97' }], { duration: 110, easing: 'ease-in', fill: 'forwards' }).finished.then(end, end)
  }
  open = () => { going = true; o.aim(null); d.close(); d.remove(); open = null }
  d.addEventListener('cancel', (e) => { e.preventDefault(); shut() })
  d.addEventListener('pointerdown', (e) => { const r = d.getBoundingClientRect(); if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) shut() })
  $('header .ib', d).onclick = () => shut()

  q.oninput = () => {
    const w = q.value.trim().toLowerCase()
    for (const b of $$('.kind', all)) { const k = b.dataset.k as Kind; b.hidden = !!w && !`${PANES[k].name} ${PICTURES[k].also}`.toLowerCase().split(' ').some((x) => x.startsWith(w)) && !PANES[k].name.toLowerCase().includes(w) }
    for (const s of $$('section', all)) s.hidden = !$('.kind:not([hidden])', s)
    none.hidden = !!$('.kind:not([hidden])', all)
    // What Enter would take. A name counts for more than what else it goes by.
    const l = seen(), first = l.find((b) => PANES[b.dataset.k as Kind].name.toLowerCase().startsWith(w)) ?? l[0]
    for (const b of $$('.kind', all)) b.classList.toggle('first', !!w && b === first)
    all.scrollTop = 0
  }
  d.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const me = document.activeElement as HTMLElement, l = seen(), i = l.indexOf(me as HTMLButtonElement)
    if (me === q) {
      if (e.key === 'Enter') { e.preventDefault(); all.querySelector<HTMLElement>('.first')?.click() }
      if (e.key === 'ArrowDown') { e.preventDefault(); (all.querySelector<HTMLElement>('.first') ?? l[0])?.focus() }
      return
    }
    // Typing goes to the search from anywhere.
    if (e.key.length === 1 && e.key !== ' ') return q.focus()
    if (i < 0) return
    let to: HTMLElement | undefined
    if (e.key === 'ArrowRight') to = l[i + 1]
    else if (e.key === 'ArrowLeft') to = l[i - 1]
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // The nearest one in the next row, whichever group that's in.
      const down = e.key === 'ArrowDown', r = me.getBoundingClientRect(), at = (b: HTMLElement) => b.getBoundingClientRect(), past = l.filter((b) => (down ? at(b).top > r.top + 9 : at(b).top < r.top - 9)), row = down ? Math.min(...past.map((b) => at(b).top)) : Math.max(...past.map((b) => at(b).top))
      to = past.filter((b) => Math.abs(at(b).top - row) < 9).sort((a, b) => Math.abs(at(a).left - r.left) - Math.abs(at(b).left - r.left))[0]
      if (!to && !down) to = q
    } else return
    e.preventDefault(); to?.focus({ preventScroll: true }); to?.scrollIntoView({ block: 'nearest' })
  })

  document.body.append(d)
  d.showModal(); q.focus({ preventScroll: true })
  // As tall as it needs to be with everything in it, and it stays that way, so nothing jumps while you type.
  const h = Math.min(d.offsetHeight + 2, innerHeight - 16), r = o.at?.getBoundingClientRect()
  const x = r ? clamp(r.left - 8, 8, innerWidth - wide - 8) : (innerWidth - wide) / 2, y = r ? clamp(r.bottom + 6, 8, innerHeight - h - 8) : (innerHeight - h) / 2
  Object.assign(d.style, { height: `${h}px`, left: `${x}px`, top: `${y}px`, transformOrigin: r ? `${r.left + r.width / 2 - x}px ${clamp(r.top + r.height / 2 - y, 0, h)}px` : '50% 50%' })
  if (!moves()) return
  const ease = 'cubic-bezier(.2, 0, .1, 1)'
  d.animate([{ opacity: 0, scale: '.9' }, { opacity: 1, scale: '1' }], { duration: 220, easing: ease })
  $$('.kind', all).forEach((b, i) => b.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 240, delay: 30 + i * 9, easing: ease, fill: 'backwards' }))
}
/** Within a group, the ones most people want come first. */
const ORDER = Object.keys(PICTURES) as Kind[]
