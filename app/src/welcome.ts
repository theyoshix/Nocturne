// The first start. It asks for a folder, the covers fly in as they're found, and then there's a look and an arrangement to pick. Once it's
// been through, or with music already here, there's none of it on the page.
import { backend } from './backend'
import { $, $$, clamp, el, html, long, many } from './dom'
import { SETS, setName } from './frame'
import { lib, total } from './library'
import { plan, sample } from './panes/pictures'
import { moves, setPrefs, store } from './store'
import { current, dress, LOOKS, type LookId } from './theme'

/** The ones that make sense before anything's been set up. The rest are in the menu. */
const FIRST = ['Browser', 'Booklet', 'Tonight', 'Wall', 'Cascade', 'Stars'], EASE = 'cubic-bezier(.16, .8, .3, 1)'

export function welcome(main: HTMLElement, o: { add(): void; folders(): string[]; wear(k: LookId): void; arrange(k: string): void }) {
  let e: HTMLElement | null = null, step: 'ask' | 'read' | 'pick' = 'ask'
  // ---- the covers. Each flies to a place of its own, and once they're all taken new ones land on old ones.
  let wait: string[] = [], had = new Set<string>(), spots: { x: number; y: number; img?: HTMLImageElement }[] = [], next = 0, size = 100, timer = 0
  const field = () => {
    const w = main.clientWidth, h = main.clientHeight
    size = clamp(Math.round(w / 13), 72, 150)
    const over = Math.ceil(w / size), down = Math.ceil(h / size), left = (w - over * size) / 2, top = (h - down * size) / 2
    spots = Array.from({ length: over * down }, (_, i) => ({ x: left + (i % over) * size, y: top + Math.floor(i / over) * size }))
    // In no order, but the edges fill up first: the middle's behind the words.
    const far = (s: { x: number; y: number }) => Math.hypot((s.x + size / 2 - w / 2) / w, (s.y + size / 2 - h / 2) / h) + Math.random() * 0.35
    spots = spots.map((s) => ({ s, d: far(s) })).sort((a, b) => b.d - a.d).map((x) => x.s)
    next = 0
  }
  const land = () => {
    timer = 0
    const name = wait.shift()
    if (!name || !e) return
    const sky = $('.covers', e), s = spots[next++ % spots.length], img = new Image(size, size), old = s.img
    s.img = img
    img.alt = ''; img.src = backend.cover(name, 128)
    Object.assign(img.style, { left: `${s.x}px`, top: `${s.y}px` })
    void img.decode().then(() => {
      sky.append(img)
      if (!moves()) return old?.remove()
      const dx = main.clientWidth / 2 - s.x - size / 2, turn = Math.random() * 70 - 35
      img.animate([{ translate: `${dx}px ${main.clientHeight - s.y + size}px`, rotate: `${turn}deg`, scale: '2.1', opacity: 0 }, { opacity: 1, offset: 0.25 }, { translate: '0 0', rotate: '0deg', scale: '1', opacity: 1 }], { duration: 850, easing: EASE })
      if (old) setTimeout(() => old.remove(), 850)
    }, () => {})
    if (wait.length) timer = window.setTimeout(land, clamp(1800 / wait.length, 12, 70))
  }
  const fly = (l: string[]) => { for (const n of l) if (n && !had.has(n) && wait.length < 240) { had.add(n); wait.push(n) } if (wait.length && !timer) land() }

  // ---- what's in the middle
  const card = (...parts: HTMLElement[]) => {
    const c = $('.card', e!), was = c.offsetHeight
    c.replaceChildren(...parts)
    if (was && moves()) c.animate([{ opacity: 0.2, scale: '.97' }, {}], { duration: 260, easing: EASE })
  }
  const ask = () => {
    step = 'ask'
    const b = el`<button class="go">Add a folder…</button>`
    b.onclick = o.add
    const access = el`<button class="ax" role="switch" aria-checked="${String(store.prefs.access)}"><i></i><span><b>Accessibility mode</b><small>Outlines what the keyboard is on.</small></span></button>`
    access.onclick = () => { setPrefs({ access: !store.prefs.access }); access.ariaChecked = String(store.prefs.access) }
    card(el`<h1>Where’s your music?</h1>`, el`<p>Pick a folder, and Nocturne reads the songs in it. It only changes a file when you edit its tags.</p>`, b, el`<p class="scan" role="status"></p>`, access)
  }
  const read = (done: number, of: number) => {
    if (step !== 'read') { step = 'read'; field(); card(el`<h1>Reading your music</h1>`, el`<div class="bar"><i></i></div>`, el`<p class="scan" role="status"></p>`) }
    $('.bar i', e!).style.scale = `${of ? done / of : 0} 1`
    $('.scan', e!).textContent = of ? `${done.toLocaleString()} of ${of.toLocaleString()}` : 'Looking…'
  }
  const pick = () => {
    step = 'pick'
    if (!spots.length) field()
    // Any place that's still open gets a cover too. In a small collection some come round again.
    const l = [...new Set(lib.albums.map((a) => a.cover).filter(Boolean))], open = Math.max(0, spots.length - next - wait.length), more = l.filter((n) => !had.has(n))
    wait.push(...[...more, ...l, ...l, ...l].slice(0, open))
    if (wait.length && !timer) land()
    sample()
    let set = 'Browser'
    const looks = el`<div class="ls1" role="radiogroup" aria-label="Look">${Object.entries(LOOKS).map(([k, l]) => html`<button role="radio" data-l="${k}"><span class="pv"></span><b>${l.name}</b></button>`)}</div>`
    const sets = el`<div class="ls1" role="radiogroup" aria-label="Arrangement">${FIRST.map((k) => html`<button role="radio" data-s="${k}"><span class="pv"></span><b>${setName(k)}</b></button>`)}</div>`
    // Looks are shown on the arrangement that's picked, and arrangements in the look that is.
    const show = () => {
      for (const b of $$('[data-l]', looks)) { const p = $('.pv', b); b.ariaChecked = String(b.dataset.l === current()); p.innerHTML = plan(SETS[set].wide).html; dress(p, b.dataset.l as LookId) }
      for (const b of $$('[data-s]', sets)) { b.ariaChecked = String(b.dataset.s === set); const p = $('.pv', b); if (!p.firstChild) p.innerHTML = plan(SETS[b.dataset.s!].wide).html }
    }
    for (const b of $$('[data-l]', looks)) b.onclick = () => { o.wear(b.dataset.l as LookId); show() }
    for (const b of $$('[data-s]', sets)) b.onclick = () => { set = b.dataset.s!; show() }
    for (const g of [looks, sets]) g.onkeydown = (v) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[v.key], l = $$('button', g), i = l.indexOf(document.activeElement as HTMLElement); if (!d || i < 0) return; v.preventDefault(); v.stopPropagation(); const b = l[(i + d + l.length) % l.length]; b.focus(); b.click() }
    const go = el`<button class="go">Start listening</button>`
    go.onclick = () => leave(set)
    show()
    card(el`<h1>${many(lib.all.length, 'song')}, ${many(lib.albums.length, 'album')}</h1>`, el`<p>That’s ${long(total(lib.all))} of music. Pick a look and an arrangement. You can change both whenever you like.</p>`, el`<h2>Look</h2>`, looks, el`<h2>Arrangement</h2>`, sets, go)
    e!.classList.add('picks')
    go.focus({ preventScroll: true })
  }
  const gone = () => { clearTimeout(timer); timer = 0; wait = []; had = new Set(); spots = []; e?.remove(); e = null }
  /** The covers part, and what was picked is behind them. */
  const leave = (set: string) => {
    const had1 = e
    if (!had1 || had1.classList.contains('going')) return
    main.classList.remove('empty')
    o.arrange(set)
    wait = []
    if (!moves()) return gone()
    had1.classList.add('going')
    const w = main.clientWidth / 2, h = main.clientHeight / 2
    for (const s of spots) if (s.img) { const x = s.x + size / 2 - w, y = s.y + size / 2 - h, d = Math.hypot(x, y) || 1, far = Math.hypot(w, h) * 1.25; s.img.animate([{}, { translate: `${(x / d) * far}px ${(y / d) * far}px`, rotate: `${x / 9}deg`, opacity: 0 }], { duration: 620, delay: (d / far) * 160, easing: 'cubic-bezier(.5, 0, .8, .5)', fill: 'forwards' }) }
    setTimeout(gone, 800)
  }

  /** With no songs it's here, and with some it isn't, unless they've only just been found. */
  const check = () => {
    if (!lib.all.length) { if (!e) { e = el`<section class="hello"><div class="covers" aria-hidden="true"></div><div class="card"></div></section>`; main.append(e); main.classList.add('empty') } if (step !== 'read' || e.classList.contains('picks')) { e.classList.remove('picks'); ask() } return }
    if (e && step !== 'pick' && !e.classList.contains('going')) pick()
  }
  lib.fresh.add(check)
  backend.on('scan', ([done, of]) => { if (e && step !== 'pick') read(done, of) })
  backend.on('found', (l) => { if (e && step === 'read') fly([l]) })
  return { check, /** The folders have been read. */ done() { if (e && !lib.all.length) { ask(); $('.scan', e).textContent = o.folders().length ? 'There’s nothing in that folder Nocturne can play.' : '' } } }
}
