// Nocturne on a phone: the library on the PC, played here. It shares the library, search and playlists with the window, and wears the same look.
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/500.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/600.css'
import '@fontsource/tektur/700.css'
import '../fonts/limelight.css'
import './phone.css'
import { $, $$, el, html, icon, long, many, rows, svg, tell, time, type Markup } from '../dom'
import { byName, column, cover, lib, total, value, type Album, type SortKey, type Track } from '../library'
import { sayRules, type List } from '../smart'
import { ink, LOOKS, onColors, strip, wear, type Changes, type Corners, type LookId } from '../theme'
import { ask, post, type Far } from './far'
import { play, rules } from './play'

type View = { k: 'albums' | 'songs' | 'artists' | 'lists' } | { k: 'album'; a: Album } | { k: 'artist'; name: string } | { k: 'list'; l: List }
const LIST = svg('M3 4h13v3H3zM3 10h13v3H3zM3 16h8v3H3zM14 15l8 4.500-8 4.500z')
const HEART = svg('M12 21.500L3 12.500C0 9 1.500 3.500 6.500 3.500c2.500 0 4.300 1.300 5.500 3.200 1.200-1.900 3-3.200 5.500-3.200 5 0 6.500 5.500 3.500 9z')
const BACK = svg('M15.500 3l2.500 2.500L11.500 12l6.500 6.500-2.500 2.500-9-9z')
const TABS: [View['k'], string, Markup][] = [['albums', 'Albums', icon.albums], ['songs', 'Songs', icon.song], ['artists', 'Artists', icon.user], ['lists', 'Playlists', LIST]]
const SORTS: SortKey[] = ['title', 'artist', 'added', 'plays', 'rating']

const root = $('#phone')
onColors(() => { $<HTMLMetaElement>('meta[name=theme-color]').content = ink('back') })
wear('hologram')

/** The PC's look. One that came with a mascot is sent along whole. */
function dress(s: string) {
  try {
    const l = JSON.parse(s) as { id: string; own: Changes[LookId]; corners: 'look' | Corners; made?: unknown }
    if (l.made) (LOOKS as Record<string, unknown>)[l.id] = l.made
    strip({ backdrop: 'look', rays: true, corners: l.corners })
    wear(l.id as LookId, { [l.id]: l.own })
  } catch { /* as it is */ }
}
function stuck(title: string, says: string, retry = false) {
  const e = el`<div class="stuck"><div class="moon"></div><h1>${title}</h1><p>${says}</p>${retry && html`<button class="go">Try again</button>`}</div>`
  if (retry) $('button', e).onclick = () => void begin()
  root.replaceChildren(e)
}
function take(f: Far) { rules.part = f.part; rules.secs = f.secs; if (f.look) dress(f.look); lib.fill(f.shelf); lib.setLists(f.lists) }

async function begin() {
  // The code came after the #. It works once, so it doesn't stay in the address.
  const code = location.hash.slice(1)
  if (code) {
    history.replaceState(null, '', '/')
    const r = await post('/pair', code).catch(() => null)
    if (!r?.ok) { const had = await ask().catch(() => null); if (!had) return stuck('That code has run out', 'Show a new one on your PC and scan it again.') }
  }
  let f: Far | null
  try { f = await ask() } catch { return stuck('Can’t reach your PC', 'Nocturne has to be running, with this phone on the same Wi‑Fi.', true) }
  if (!f) return stuck('Not paired', 'On your PC, open Settings, then Phone, and scan the code.')
  lib.sort = column('title')
  take(f)
  if (!lib.all.length) return stuck('No music yet', 'Add a music folder on your PC first.', true)
  shell()
}

function shell() {
  root.innerHTML = html`<header><button class="ib back" aria-label="Back">${BACK}</button><h1></h1><label class="look">${icon.find}<input type="search" placeholder="Search" aria-label="Search" enterkeyhint="search"></label></header><main></main>
<div class="bar" hidden><button class="open"><img alt=""><span><b></b><small></small></span></button><button class="ib pp"></button><button class="ib nx" aria-label="Next">${icon.next}</button><i></i></div>
<nav>${TABS.map(([k, name, i]) => html`<button data-t="${k}">${i}<span>${name}</span></button>`)}</nav>
<section class="np" hidden inert><img class="far" alt=""><div class="top"><button class="ib shut" aria-label="Close">${BACK}</button><span></span><button class="ib qu" aria-label="Queue">${LIST}</button></div>
<div class="art"><img alt=""></div><div class="q" hidden></div>
<div class="who"><div><b></b><small></small></div><button class="ib love" aria-label="Heart">${HEART}</button></div>
<div class="seek"><input type="range" min="0" step="0.1" aria-label="Position"><span></span><span></span></div>
<div class="keys"><button class="ib sh" aria-label="Shuffle">${icon.shuffle}</button><button class="ib pv" aria-label="Previous">${icon.prev}</button><button class="ib pp"></button><button class="ib nx" aria-label="Next">${icon.next}</button><button class="ib rp" aria-label="Repeat">${icon.repeat}<em>1</em></button></div></section>`.html
  const page = $('main', root), title = $('h1', root), find = $<HTMLInputElement>('header input', root), back = $('.back', root), np = $('.np', root), bar = $('.bar', root)
  /** The pages you came through, the last one showing, and how far down each was. */
  let trail: { v: View; y: number }[] = [{ v: { k: 'albums' }, y: 0 }], up = false, fresh: (() => void) | null = null
  const here = () => trail.at(-1)!

  const song = (t: Track, l: Track[], numbered = false) => {
    const e = el`<div class="song" data-id="${t.id}"><button class="play">${numbered ? html`<u>${t.no || '·'}</u>` : html`<img alt="" loading="lazy" src="${cover(t.album)}">`}<span><b>${t.title}</b><small>${t.artist}</small></span><time>${time(t.duration)}</time></button><button class="ib more" aria-label="More">${icon.dots}</button></div>`
    $('.play', e).onclick = () => play.start(l, t)
    $('.more', e).onclick = () => more(t)
    return e
  }
  const tile = (a: Album) => { const e = el`<button class="tile"><img alt="" loading="lazy" src="${cover(a, 640)}"><b>${a.title}</b><small>${a.artist}</small></button>`; e.onclick = () => go({ k: 'album', a }); return e }
  const line = (name: string, says: string, run: () => void, pic?: Album) => { const e = el`<button class="line">${pic && html`<img alt="" loading="lazy" src="${cover(pic)}">`}<span><b>${name}</b><small>${says}</small></span></button>`; e.onclick = run; return e }
  const box = (...l: (HTMLElement | false | undefined)[]) => { const e = el`<div class="sc"></div>`; e.append(...l.filter((x) => !!x)); return e }
  const grid = (l: Album[]) => { const e = el`<div class="grid"></div>`; e.append(...l.map(tile)); return e }
  const head = (name: string, says: string, l: Track[], pic?: Album) => {
    const e = el`<div class="head">${pic && html`<img alt="" src="${cover(pic, 640)}">`}<div><h2>${name}</h2><p>${says}</p><div class="two"><button class="go">${icon.play}Play</button><button class="go soft">${icon.shuffle}Shuffle</button></div></div></div>`, [a, b] = $$('.go', e)
    a.onclick = () => { play.shuffle = false; play.start(l, l[0]) }; b.onclick = () => play.start(l, null)
    for (const x of [a, b] as HTMLButtonElement[]) x.disabled = !l.length
    return e
  }
  const by = (name: string) => lib.all.filter((t) => t.artist === name || t.album.artist === name)
  const names = (l: Track[]) => [...new Set(l.map((t) => t.album.artist || t.artist))].sort(byName)
  const who = (name: string) => { const l = by(name); return line(name, many(l.length, 'song'), () => go({ k: 'artist', name }), l[0]?.album) }
  /** Songs, however many there are: only those on screen are built. */
  const all = (l: Track[]) => { const e = el`<div class="sc fast"></div>`, r = rows(e, { h: 64, make: (i) => song(l[i], l), mark: now }); requestAnimationFrame(() => r.set(l.length)); return e }

  const views: { [K in View['k']]: (v: Extract<View, { k: K }>) => HTMLElement[] } = {
    albums: () => [box(grid(lib.albums))],
    songs: () => {
      const sorts = el`<div class="chips">${SORTS.map((k) => html`<button data-k="${k}" class="${lib.sort.k === k && 'on'}">${column(k).name}${lib.sort.k === k && (lib.down ? ' ↓' : ' ↑')}</button>`)}</div>`
      for (const b of $$('button', sorts)) b.onclick = () => { lib.order(b.dataset.k as SortKey); here().y = 0; show() }
      return [sorts, all(lib.items)]
    },
    artists: () => [box(...names(lib.all).map(who))],
    lists: () => { const all = lib.lists.map((l) => [l, lib.songs(l)] as const).filter(([l, s]) => l.id > 0 || s.length); return all.length ? [box(...all.map(([l, s]) => line(l.name, many(s.length, 'song'), () => go({ k: 'list', l }), s[0]?.album)))] : [el`<p class="none">No playlists yet.</p>`] },
    album: ({ a }) => [box(head(a.title, [a.artist, a.year || '', many(a.tracks.length, 'song'), long(total(a.tracks))].filter(Boolean).join(' · '), a.tracks, a), ...a.tracks.map((t) => song(t, a.tracks, true)))],
    artist: ({ name }) => { const l = by(name), own = lib.albums.filter((a) => a.tracks.some((t) => l.includes(t))); return [box(head(name, `${many(own.length, 'album')} · ${many(l.length, 'song')}`, l), grid(own), ...l.slice(0, 300).map((t) => song(t, l)))] },
    list: ({ l }) => { const s = lib.songs(l); return [box(head(l.name, l.smart ? sayRules(l.smart) : `${many(s.length, 'song')} · ${long(total(s))}`, s, s[0]?.album), ...s.slice(0, 500).map((t) => song(t, s)))] },
  }
  function found(q: string) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), has = (s: string) => words.every((w) => s.toLowerCase().includes(w))
    const albums = lib.albums.filter((a) => has(`${a.title} ${a.artist}`)).slice(0, 12), artists = names(lib.all).filter(has).slice(0, 6), songs = lib.all.filter((t) => has(`${t.title} ${t.artist} ${t.album.title}`)).slice(0, 100)
    if (!songs.length && !albums.length && !artists.length) return [el`<p class="none">Nothing found.</p>`]
    return [box(...(artists.length ? [el`<h3>Artists</h3>`, ...artists.map(who)] : []), ...(albums.length ? [el`<h3>Albums</h3>`, grid(albums)] : []), ...(songs.length ? [el`<h3>Songs</h3>`, ...songs.map((t) => song(t, songs))] : []))]
  }
  function show() {
    const { v, y } = here(), q = find.value.trim()
    page.replaceChildren(...(q ? found(q) : (views[v.k] as (v: View) => HTMLElement[])(v)))
    root.classList.toggle('deep', trail.length > 1)
    title.textContent = v.k === 'album' ? 'Album' : v.k === 'artist' ? 'Artist' : v.k === 'list' ? 'Playlist' : 'Nocturne'
    for (const b of $$('nav button', root)) b.ariaCurrent = String(b.dataset.t === trail[0].v.k)
    if (!q) requestAnimationFrame(() => { const s = $('.sc', page); if (s) s.scrollTop = y })
    mark()
  }
  const scrolled = () => { if (!find.value.trim()) here().y = $('.sc', page)?.scrollTop ?? 0 }

  // The phone's own way back leaves the player first, then goes through the pages.
  function go(v: View) { scrolled(); find.value = ''; find.blur(); trail.push({ v, y: 0 }); history.pushState({ n: trail.length, up: false }, ''); show() }
  function open(on: boolean) { up = on; np.hidden = false; np.inert = !on; requestAnimationFrame(() => np.classList.toggle('on', on)); if (!on) queue(false); else tick() }
  addEventListener('popstate', (e) => { const s = (e.state ?? { n: 1, up: false }) as { n: number; up: boolean }; if (up && !s.up) open(false); if (trail.length > s.n) { trail = trail.slice(0, s.n); show() } })
  back.onclick = () => history.back()
  for (const b of $$('nav button', root)) b.onclick = () => { find.value = ''; const n = trail.length; trail = [{ v: { k: b.dataset.t } as View, y: 0 }]; if (n > 1) history.go(1 - n); show() }
  find.oninput = show
  find.onkeydown = (e) => { if (e.key === 'Enter') find.blur() }

  /** What can be done with a song. */
  function more(t: Track) {
    const d = el<HTMLDialogElement>`<dialog class="sheet"><h2>${t.title}</h2><p>${[t.artist, value(t, 'length'), t.format].filter(Boolean).join(' · ')}</p></dialog>`
    const add = (i: Markup, say: string, run: () => void) => { const b = el`<button>${i}${say}</button>`; b.onclick = () => { d.close(); run() }; d.append(b) }
    add(icon.next, 'Play next', () => play.add(t, true)); add(icon.add, 'Add to queue', () => play.add(t, false)); add(HEART, t.love ? 'Remove heart' : 'Heart', () => { lib.love([t], !t.love); mark() })
    add(icon.albums, 'Go to album', () => { shut(); go({ k: 'album', a: t.album }) }); add(icon.user, 'Go to artist', () => { shut(); go({ k: 'artist', name: t.artist }) })
    d.onclick = (e) => { if (e.target === d) d.close() }
    d.onclose = () => d.remove()
    root.append(d); d.showModal()
  }
  /** Puts the player away without going back a page, for when another page is about to open. */
  const shut = () => { if (up) { open(false); history.replaceState({ n: trail.length, up: false }, '') } }

  // ---- what's playing
  const now = (r: HTMLElement) => r.classList.toggle('now', Number(r.dataset.id) === play.track?.id)
  const seek = $<HTMLInputElement>('.seek input', np), [a, b] = $$('.seek span', np), q = $('.q', np)
  let held = false
  function mark() {
    const t = play.track
    for (const r of $$('.song', root)) now(r)
    bar.hidden = !t
    if (!t) return
    for (const i of [$<HTMLImageElement>('img', bar), $<HTMLImageElement>('.far', np)]) if (i.getAttribute('src') !== cover(t.album)) i.src = cover(t.album)
    const art = $<HTMLImageElement>('.art img', np); if (art.getAttribute('src') !== cover(t.album, 640)) art.src = cover(t.album, 640)
    $('b', bar).textContent = $('.who b', np).textContent = t.title; $('small', bar).textContent = t.artist; $('.who small', np).textContent = `${t.artist} · ${t.album.title}`
    $('.top span', np).textContent = play.queue.length > 1 ? `${(play.i + 1).toLocaleString()} of ${play.queue.length.toLocaleString()}` : ''
    for (const p of $$('.pp', root)) { p.innerHTML = (play.on ? icon.pause : icon.play).html; p.ariaLabel = play.on ? 'Pause' : 'Play' }
    $('.love', np).ariaPressed = String(t.love); $('.sh', np).ariaPressed = String(play.shuffle); $('.rp', np).ariaPressed = String(play.repeat !== 'off'); $('.rp em', np).hidden = play.repeat !== 'one'
    seek.max = String(t.duration); tick()
    if (!q.hidden) queue(true)
  }
  function tick() {
    const n = held ? Number(seek.value) : play.t, part = play.long ? Math.min(1, n / play.long) : 0
    $('i', bar).style.transform = `scaleX(${part})`
    if (!up) return
    if (!held) seek.value = String(n)
    seek.style.setProperty('--at-part', String(part)); a.textContent = time(n); b.textContent = time(play.long)
  }
  function queue(on: boolean) {
    q.hidden = !on; $('.art', np).hidden = on; $('.qu', np).ariaPressed = String(on)
    if (on) q.replaceChildren(...play.queue.slice(play.i, play.i + 80).map((t, i) => { const e = song(t, play.queue); $('.play', e).onclick = () => play.to(play.i + i); now(e); return e })); else q.replaceChildren()
  }
  seek.oninput = () => { held = true; tick() }; seek.onchange = () => { held = false; play.seek(Number(seek.value)) }
  $('.open', bar).onclick = () => { history.pushState({ n: trail.length, up: true }, ''); open(true) }
  $('.shut', np).onclick = () => history.back()
  $('.qu', np).onclick = () => queue(!!q.hidden)
  for (const x of $$('.pp', root)) x.onclick = () => play.toggle()
  for (const x of $$('.nx', root)) x.onclick = () => play.go(1)
  $('.pv', np).onclick = () => play.go(-1); $('.sh', np).onclick = () => play.setShuffle(); $('.rp', np).onclick = () => play.setRepeat()
  $('.love', np).onclick = () => { const t = play.track; if (t) { lib.love([t], !t.love); mark() } }
  play.subs.add(mark); play.ticks.add(tick)

  // Whatever changed on the PC since is picked up when you come back to this page.
  let read = Date.now()
  fresh = () => { if (document.hidden || Date.now() - read < 60_000) return; read = Date.now(); ask().then((f) => { if (!f) return location.reload(); scrolled(); take(f); play.renew(); for (const x of trail) { if (x.v.k === 'album') { const { id } = x.v.a; x.v.a = lib.albums.find((y) => y.id === id) ?? x.v.a } if (x.v.k === 'list') { const { id } = x.v.l; x.v.l = lib.lists.find((y) => y.id === id) ?? x.v.l } } show() }, () => {}) }
  document.addEventListener('visibilitychange', fresh)
  history.replaceState({ n: 1, up: false }, '')
  play.back(); show()
}
begin().catch((e) => { console.error(e); tell(String(e)) })
