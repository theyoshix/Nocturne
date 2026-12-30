// The settings window. A page for each part of Nocturne, with a picture at the top of what its settings do, and a search over all of them.
import { lookRoom } from '../theater/hdr'
import './settings.css'
import { backend, type Given } from '../backend'
import { $, $$, el, icon, tell } from '../dom'
import { cover, lib } from '../library'
import { player, shapeSubs } from '../player'
import { pods } from '../podcasts'
import { changed } from '../store'
import { onColors } from '../theme'
import { pages, type Card, type Page, type Row, type Win } from './pages'
import { arrive } from './stages'

export function settings(root: HTMLElement, state: { folders: string[]; version: string; data: string }) {
  const box = el<HTMLDialogElement>`<dialog class="prefs" aria-label="Settings"><nav><label class="look">${icon.find}<input type="search" placeholder="Search settings" aria-label="Search settings"></label><div role="tablist" aria-orientation="vertical"></div><button class="np" hidden><img alt=""><span><b></b><small></small></span></button></nav><section><header><h1></h1><p></p><button class="done" aria-label="Close" title="Close">${icon.close}</button></header><div class="body" tabindex="-1"><div class="flow"></div></div></section></dialog>`
  root.append(box)
  const find = $<HTMLInputElement>('.look input', box), rail = $('[role=tablist]', box), body = $('.body', box), flow = $('.flow', box), title = $('h1', box), says = $('header p', box), np = $('.np', box)
  /** What's on screen, and how to bring it up to date. */
  let live: (() => void)[] = [], raf = 0
  const win: Win = { ...state, podsFolder: '', devices: [], scanning: '', measuring: [0, 0], studying: [0, 0], close: () => box.close(), go: (p, r) => open(p, r), refresh, addFolder }
  const all = pages(win)
  let page: Page = all[0]

  function refresh() { if (box.open) raf ||= requestAnimationFrame(() => { raf = 0; for (const f of live) f(); tabs() }) }
  const row = (r: Row): HTMLElement => {
    const c = r.make(), e = el`<div class="row ${r.under && 'under'}" data-name="${r.name}"><div class="tx"><b>${r.name}</b><button class="un" title="Reset" aria-label="Reset ${r.name}">${icon.undo}</button><small></small></div></div>`, note = $('small', e), un = $('.un', e)
    // Whatever's in there says the setting's name to a screen reader.
    for (const i of [c.e, ...$$('input, select', c.e)]) if (i.matches('input, select, .sw, .seg') && !i.ariaLabel) i.ariaLabel = r.name
    un.onclick = () => r.undo?.back()
    e.append(c.e)
    live.push(() => { const s = typeof r.note === 'function' ? r.note() : (r.note ?? ''); if (note.textContent !== s) note.textContent = s; note.hidden = !s; un.hidden = !r.undo?.changed(); if (!searching()) e.hidden = r.when?.() === false; c.read() })
    return e
  }
  const card = (c: Card, rows = c.rows) => { const e = el`<section class="card ${c.wide && 'wide'}"><h2>${c.title}</h2></section>`; if (!c.fold || searching()) { const l = rows.map(row); e.append(...l); live.push(() => (e.hidden = l.every((r) => r.hidden))); return e }
    // Its rows are only made once it's opened.
    const b = el<HTMLButtonElement>`<button class="fold" aria-expanded="false"><b>${c.title}</b><small></small></button>`, inside = el`<div hidden></div>`, say = $('small', b)
    b.onclick = () => { const on = inside.hidden; if (on && !inside.firstChild) { const n = live.length; inside.append(...rows.map(row)); for (const f of live.slice(n)) f() } inside.hidden = !on; b.ariaExpanded = String(on) }
    live.push(() => { const s = c.fold!(); if (say.textContent !== s) say.textContent = s })
    $('h2', e).replaceChildren(b); e.append(inside)
    return e
  }
  const searching = () => !!find.value.trim()

  const tabs = () => { for (const b of $$('[data-p]', rail)) { const p = all.find((x) => x.id === b.dataset.p)!, on = p === page && !searching(); b.ariaSelected = String(on); b.tabIndex = p === page ? 0 : -1; const s = p.say(), m = $('small', b); if (m.textContent !== s) m.textContent = s } if (!searching()) says.textContent = page.say() }
  const draw = () => {
    live = []
      if (searching()) {
      const want = find.value.toLowerCase().split(/\s+/).filter(Boolean), hit = (r: Row, c: Card, p: Page) => { const s = `${r.name} ${typeof r.note === 'function' ? r.note() : (r.note ?? '')} ${r.also ?? ''} ${c.title} ${p.name}`.toLowerCase(); return want.every((w) => s.includes(w)) }
      const l = all.map((p) => ({ p, rows: p.cards.flatMap((c) => c.rows.filter((r) => hit(r, c, p))) })).filter((x) => x.rows.length), n = l.reduce((s, x) => s + x.rows.length, 0)
      title.textContent = 'Search'; says.textContent = n ? `${n} found` : ''
      flow.replaceChildren(...l.map(({ p, rows }) => { const e = card({ title: p.name, rows }), h = $('h2', e), b = el`<button title="Go to ${p.name}">${p.name}</button>`; b.onclick = () => open(p.id); h.replaceChildren(b); return e }), ...(n ? [] : [el`<p class="none">No matches.</p>`]))
    } else {
      const s = page.stage(), top = el`<div class="stage ${`g-${page.id}`}"></div>`
      top.append(s.e)
      title.textContent = page.name
      flow.replaceChildren(top, ...page.cards.map((c) => card(c)))
      live.push(s.read)
    }
    for (const f of live) f()
    tabs()
  }
  function open(id = page.id, name?: string) {
    const to = all.find((p) => p.id === id) ?? page, fresh = to !== page || !box.open || searching()
    page = to; find.value = ''
    if (!box.open) { box.showModal(); track() }
    if (fresh) { draw(); body.scrollTop = 0; arrive(flow) }
    void lookRoom().then(refresh)
    if (page.id === 'sound') void backend.devices().then((l) => { win.devices = l; refresh() }, (e) => tell(String(e)))
    if (page.id === 'podcasts' && !win.podsFolder) void backend.podsFolder().then((f) => { win.podsFolder = f; refresh() }, () => {})
    // What's asked for may be in a part that's closed.
    if (name) { const at = page.cards.findIndex((c) => c.fold && c.rows.some((r) => r.name === name)); if (at >= 0) $$('.card', flow)[at]?.querySelector<HTMLElement>('.fold[aria-expanded=false]')?.click() }
    if (name) { const r = $$('.row', body).find((x) => x.dataset.name === name); r?.scrollIntoView({ block: 'center' }); r?.classList.add('here'); setTimeout(() => r?.classList.remove('here'), 1600); r?.querySelector<HTMLElement>('button:not(.un), input, select')?.focus({ preventScroll: true }) } else if (fresh) $(`[data-p="${page.id}"]`, rail).focus({ preventScroll: true })
  }
  rail.append(...all.flatMap((p, i) => { const b = el`<button role="tab" data-p="${p.id}">${icon[p.icon]}<span><b>${p.name}</b><small></small></span></button>`; b.onclick = () => open(p.id); return p.group === all[i - 1]?.group ? [b] : [el`<i class="gr" role="presentation">${p.group}</i>`, b] }))
  rail.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); open(all[(all.indexOf(page) + d + all.length) % all.length].id) }
  let typing = 0
  find.oninput = () => { clearTimeout(typing); typing = window.setTimeout(() => { draw(); body.scrollTop = 0 }, 90) }
  find.onkeydown = (e) => { if (e.key === 'Escape' && find.value) { e.preventDefault(); e.stopPropagation(); find.value = ''; draw() } }
  $('.done', box).onclick = () => box.close()
  box.addEventListener('pointerdown', (e) => { if (e.target === box) box.close() })
  box.onclose = () => { live = []; flow.replaceChildren() }
  box.addEventListener('keydown', (e) => { if (e.ctrlKey && e.code === 'KeyF') { e.preventDefault(); find.select() } })

  const track = () => { const t = player.track; np.hidden = !t; if (t) { $<HTMLImageElement>('img', np).src = t.album.cover && cover(t.album); $('b', np).textContent = t.title; $('small', np).textContent = t.artist } }
  np.onclick = () => player.toggle()

  function addFolder() { backend.addFolder().then((l) => { if (l) { state.folders = win.folders = l; refresh() } }, (e) => tell(`Couldn’t add that: ${e}.`)) }

  // ---- everything that can change what's shown
  changed.add(refresh)
  player.subs.add((song) => { if (song && box.open) { track(); refresh() } })
  shapeSubs.add(() => { if (page.id === 'playing') refresh() })
  lib.fresh.add(refresh); lib.marked.add(refresh); pods.subs.add((what) => { if (what === 'shows') refresh() })
  onColors(refresh)
  backend.on('route', refresh)
  backend.on('scan', ([done, of]) => { win.scanning = of ? `Reading ${done.toLocaleString()} of ${of.toLocaleString()}…` : 'Looking…'; refresh() })
  backend.on('scanned', () => { win.scanning = ''; refresh() })
  backend.on('studied', (n) => { win.studying = n; refresh() })
  lib.learned.add(refresh)
  backend.on('measured', (m) => { win.measuring = m; refresh() })
  backend.on('given', (g: Given) => { if (g.folders) void backend.folders().then((l) => { state.folders = win.folders = l; refresh() }, () => {}) })
  addEventListener('resize', refresh)
  addEventListener('focus', () => { if (box.open && page.id === 'sound') void backend.devices().then((l) => { win.devices = l; refresh() }, () => {}) })
  /** Every setting there is now, for searching from outside. */
  const list = () => all.flatMap((p) => p.cards.flatMap((c) => c.rows.filter((r) => r.when?.() !== false).map((r) => ({ page: p.id, in: p.name, icon: p.icon, name: r.name, also: `${r.also ?? ''} ${c.title}`, get note() { return typeof r.note === 'function' ? r.note() : (r.note ?? '') } }))))
  return { addFolder, open, list, pages: all.map((p) => ({ id: p.id, name: p.name, icon: p.icon })) }
}
