// Picking what goes in a pane, and picking an arrangement. Every kind has a drawing, they're in groups, and typing narrows them down. It opens from the title that was clicked, and
// pointing at one that's already on screen lights up where it is, because picking that has the two trade places.
import { ask } from './ask'
import { $, $$, clamp, el, html, icon } from './dom'
import { KINDS, PANES, type Kind } from './panes'
import { GROUPS, picture, PICTURES, plan, sample } from './panes/pictures'
import { moves } from './store'

interface Ask { /** What was clicked, or nothing to have it in the middle. */ at?: HTMLElement; /** What the pane holds now. Without one, it's for a new pane. */ now?: Kind; on(k: Kind): boolean; aim(k: Kind | null): void; pick(k: Kind): void }

const GAP = 12, PAD = 16
let open: (() => void) | null = null

export function pickPane(o: Ask) {
  sample()
  const s = sheet({
    title: o.now ? 'Change pane' : 'Add pane', what: 'panes', tile: 150, most: 6, at: o.at, away: () => o.aim(null),
    words: (b) => [PANES[b.dataset.k as Kind].name, PICTURES[b.dataset.k as Kind].also],
    fill(all, cols, shut) {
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
    },
  })
  s.show()
}

interface One { id: string; name: string; plan: Parameters<typeof plan>[0]; on: boolean; /** It's on screen, but not the way it came. */ changed?: boolean }
interface Arrangements { all(): { came: One[]; yours: One[] }; /** What a new one's called to begin with. */ name(): string; pick(id: string): void; save(name: string): void; rename(id: string, name: string): void; remove(id: string): void; undo(again: boolean): void }

/** Picking an arrangement: the built-in ones, then yours, which can be renamed and deleted. */
export function pickArrangement(o: Arrangements) {
  sample()
  const s = sheet({
    title: 'Arrangements', what: 'arrangements', tile: 190, most: 6, words: (b) => [b.dataset.name!],
    fill(all, cols, shut) {
      const { came, yours } = o.all()
      for (const [title, l, own] of [['Built in', came, false], ['Yours', yours, true]] as const) {
        if (!l.length) continue
        const row = el`<section class="lays"><h3>${title}</h3></section>`
        row.style.setProperty('--at-span', String(cols))
        row.append(...l.map((x) => {
          const b = el<HTMLButtonElement>`<button class="kind" data-name="${x.name}" ${x.on && html`aria-current="true"`}><span class="pic">${plan(x.plan)}${x.changed && html`<small>Changed</small>`}</span><span class="nm">${x.name}</span></button>`
          b.onclick = () => shut(() => { if (!x.on) o.pick(x.id) })
          if (!own) return b
          const box = el`<div class="own"><button class="ib" aria-label="Rename ${x.name}" title="Rename">${icon.edit}</button><button class="ib" aria-label="Delete ${x.name}" title="Delete">${icon.close}</button></div>`, [edit, gone] = $$('button', box)
          edit.onclick = () => void ask('Rename arrangement', x.name).then((n) => { if (n && n !== x.name) { o.rename(x.id, n); s.fresh() } })
          gone.onclick = () => { o.remove(x.id); s.fresh() }
          b.onkeydown = (e) => { if (e.key === 'F2' || e.key === 'Delete') { e.preventDefault(); (e.key === 'F2' ? edit : gone).click() } }
          box.prepend(b)
          return box
        }))
        all.append(row)
      }
    },
  })
  const b = el`<button class="save">Save arrangement</button>`
  b.onclick = () => void ask('Save arrangement', o.name()).then((n) => { if (!n) return; o.save(n); s.fresh(); $('.own [aria-current]', s.d)?.scrollIntoView({ block: 'nearest' }) })
  $('header .look', s.d).before(b)
  // Deleting one shouldn't mean closing this first to have it back.
  s.d.addEventListener('keydown', (e) => { if (e.ctrlKey && e.code === 'KeyZ' && !$<HTMLInputElement>('input', s.d).value) { e.preventDefault(); o.undo(e.shiftKey); s.fresh() } })
  s.show()
}

interface Sheet { title: string; what: string; /** How wide a picture is, and the most in a row. */ tile: number; most: number; at?: HTMLElement; fill(all: HTMLElement, cols: number, shut: (then?: () => void) => void): void; /** What it's called, and what else somebody might type. */ words(b: HTMLElement): string[]; away?(): void }

function sheet(o: Sheet) {
  open?.()
  const d = el<HTMLDialogElement>`<dialog class="pk" aria-label="${o.title}"><header><b>${o.title}</b><label class="look">${icon.find}<input type="search" placeholder="Search" aria-label="Search ${o.what}" maxlength="40"></label><button class="ib" aria-label="Close" title="Close">${icon.close}</button></header><div class="all"></div></dialog>`
  const all = $('.all', d), q = $<HTMLInputElement>('input', d), wide = Math.min(o.most * (o.tile + GAP) - GAP + PAD * 2 + 10, innerWidth - 16), cols = Math.max(2, Math.floor((wide - PAD * 2 - 10 + GAP) / (o.tile + GAP)))
  d.style.width = `${wide}px`; all.style.setProperty('--at-cols', String(cols))
  const none = el`<p class="none" hidden>Nothing by that name.</p>`
  const seen = () => $$<HTMLButtonElement>('.kind:not([hidden], :disabled)', all)

  let going = false
  function shut(then?: () => void) {
    if (going) return
    going = true; open = null; o.away?.()
    const end = () => { d.close(); d.remove(); then?.() }
    if (!moves()) return end()
    d.classList.add('going')
    d.animate([{}, { opacity: 0, scale: '.97' }], { duration: 110, easing: 'ease-in', fill: 'forwards' }).finished.then(end, end)
  }
  open = () => { going = true; o.away?.(); d.close(); d.remove(); open = null }
  d.addEventListener('cancel', (e) => { e.preventDefault(); shut() })
  d.addEventListener('pointerdown', (e) => { const r = d.getBoundingClientRect(); if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) shut() })
  $('header .ib', d).onclick = () => shut()

  const look = () => {
    const w = q.value.trim().toLowerCase()
    for (const b of $$('.kind', all)) { const l = o.words(b).map((x) => x.toLowerCase()); b.hidden = !!w && !l.join(' ').split(' ').some((x) => x.startsWith(w)) && !l[0].includes(w) }
    for (const s of $$('section', all)) s.hidden = !$('.kind:not([hidden])', s)
    none.hidden = !!$('.kind:not([hidden])', all)
    // What Enter would take. A name counts for more than what else it goes by.
    const l = seen(), first = l.find((b) => o.words(b)[0].toLowerCase().startsWith(w)) ?? l[0]
    for (const b of $$('.kind', all)) b.classList.toggle('first', !!w && b === first)
    all.scrollTop = 0
  }
  q.oninput = look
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

  const fill = () => { all.replaceChildren(); o.fill(all, cols, shut); all.append(none); look() }
  /** As tall as it needs to be with everything in it, and it stays that way, so nothing jumps while you type. */
  function place() {
    d.style.height = ''
    const h = Math.min(d.offsetHeight + 2, innerHeight - 16), r = o.at?.getBoundingClientRect()
    const x = r ? clamp(r.left - 8, 8, innerWidth - wide - 8) : (innerWidth - wide) / 2, y = r ? clamp(r.bottom + 6, 8, innerHeight - h - 8) : (innerHeight - h) / 2
    Object.assign(d.style, { height: `${h}px`, left: `${x}px`, top: `${y}px`, transformOrigin: r ? `${r.left + r.width / 2 - x}px ${clamp(r.top + r.height / 2 - y, 0, h)}px` : '50% 50%' })
  }
  return {
    d,
    /** Something in it changed. */
    fresh() { if (going) return; q.value = ''; fill(); place(); if (!d.contains(document.activeElement)) q.focus({ preventScroll: true }) },
    show() {
      fill(); document.body.append(d)
      d.showModal(); q.focus({ preventScroll: true }); place()
      if (!moves()) return
      const ease = 'cubic-bezier(.2, 0, .1, 1)'
      d.animate([{ opacity: 0, scale: '.9' }, { opacity: 1, scale: '1' }], { duration: 220, easing: ease })
      $$('.kind', all).forEach((b, i) => b.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 240, delay: 30 + i * 9, easing: ease, fill: 'backwards' }))
    },
  }
}
/** Within a group, the ones most people want come first. */
const ORDER = Object.keys(PICTURES) as Kind[]
