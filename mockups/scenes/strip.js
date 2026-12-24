import './strip.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, genres, icon, long, player, playlists, power, seekWave, shuffled, time, total, tracks, transport, verse } from '../shared.js'
import { street } from './street.js'

const COLS = [['n', '#'], ['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['year', 'Year'], ['duration', 'Length'], ['plays', 'Plays'], ['format', 'Format']]
/** Each skin is the colour of the air, and glass to match (strip.css). */
const SKINS = {
  petrol: ['Petrol', [0.004, 0.026, 0.034], [0.012, 0.115, 0.125]],
  violet: ['Ultraviolet', [0.014, 0.008, 0.045], [0.085, 0.022, 0.15]],
  sodium: ['Sodium', [0.03, 0.011, 0.008], [0.2, 0.066, 0.014]],
  black: ['Black (for OLED screens)', [0.0006, 0.0008, 0.0014], [0.002, 0.003, 0.005]],
}
const value = { n: (t) => t.album.tracks.indexOf(t), album: (t) => t.album.title, year: (t) => t.album.year, plays: (t) => t.album.plays, format: (t) => t.album.format }
const compare = (f) => (a, b) => { const x = f(a), y = f(b); return typeof x === 'number' ? x - y : String(x).localeCompare(y) }

export default async function strip(root) {
  await fillShelf()
  const lists = playlists()
  const seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true

  await Promise.all([500, 600].map((w) => document.fonts.load(`${w} 20px 'Saira Semi Condensed'`)))
  root.innerHTML = `
    <header class="top">
      <b class="mark">Nocturne</b>
      <label class="find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input type="search" placeholder="Search your music" aria-label="Search your music"><kbd>/</kbd></label>
      <div class="skins" role="group" aria-label="Skin">${Object.entries(SKINS).map(([k, [n]]) => `<button data-skin-pick="${k}" aria-label="${n}" title="${n}"></button>`).join('')}</div>
      <button class="out" aria-pressed="true"></button>
      <button class="full" aria-pressed="false">Street view</button>
    </header>
    <canvas class="city"></canvas>
    <section class="stage" aria-label="Now playing"><div class="tag" hidden></div>
      <div class="now"><h1></h1><p class="who"></p><p class="rec"></p></div></section>
    <div class="deck"></div>
    <nav class="rail" aria-label="Library"></nav>
    <section class="lib"><header><h2></h2><span class="count"></span><div class="tools"><select aria-label="Sort by"><option value="recent">Recently played</option><option value="plays">Most played</option><option value="artist">Artist</option><option value="title">Title</option><option value="year">Newest</option></select>
      <div class="seg" role="group" aria-label="View"><button data-view="covers">Covers</button><button data-view="tracks">Tracks</button></div></div></header><div class="body"></div></section>
    <aside><div class="tabs" role="tablist"><button role="tab" data-tab="next">Up next</button><button role="tab" data-tab="album">Album</button><button role="tab" data-tab="words">Lyrics</button></div><div class="pane"></div></aside>`
  const $ = (q) => root.querySelector(q)
  const body = $('.body'), pane = $('.pane'), find = $('.find input'), sort = $('select')
  let filter = { name: 'All music', test: () => true }, view = 'covers', tab = 'next', chosen = player.track.album, col = 'artist', down = false

  // ---- the street
  const tag = $('.tag')
  const scene = street($('.city'), $('.stage'), (g) => {
    tag.hidden = !g || (g.playing && player.on)
    if (tag.hidden) return
    tag.innerHTML = `<b>${g.playing ? 'Resume' : g.t.title}</b><span>${g.t.artist}</span>`
    tag.style.left = `${g.at[0]}px`; tag.style.top = `${Math.max(46, g.at[1])}px`
  })
  everyFrame((t) => scene.draw(t))
  const wear = (k) => { root.dataset.skin = k; scene.air(...SKINS[k].slice(1)); sessionStorage.setItem('strip-skin', k); for (const b of root.querySelectorAll('[data-skin-pick]')) b.ariaPressed = b.dataset.skinPick === k }
  for (const b of root.querySelectorAll('[data-skin-pick]')) b.onclick = () => wear(b.dataset.skinPick)
  const kept = sessionStorage.getItem('strip-skin')
  wear(Object.hasOwn(SKINS, kept ?? '') ? kept : 'petrol')

  // ---- the line between street and library
  const clock = [el('<time></time>'), el('<time class="left"></time>')]
  const vol = el(`<label class="vol"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg><input type="range" value="${player.vol}" aria-label="Volume"></label>`)
  const level = vol.querySelector('input')
  level.oninput = () => { player.vol = +level.value; level.style.setProperty('--f', `${level.value}%`) }
  level.oninput()
  $('.deck').append(transport(), clock[0], seekWave(), clock[1], vol)

  // ---- library
  const groups = [
    ['', [filter, { name: 'High-res', test: (a) => a.hires }, { name: 'Forgotten', test: (a) => a.daysAgo > 270 }]],
    ['Genres', genres.map((g) => ({ name: g, test: (a) => a.genre === g }))],
    ['Playlists', lists.map((l) => ({ name: l.name, list: l.tracks, test: (a) => l.tracks.some((t) => t.album === a) }))],
  ]
  $('.rail').append(...groups.map(([name, items]) => {
    const g = el(`<div>${name && `<h3>${name}</h3>`}</div>`)
    g.append(...items.map((f) => { f.b = el(`<button>${f.name}<i>${f.list?.length ?? albums.filter(f.test).length}</i></button>`); f.b.onclick = () => { filter = f; find.value = ''; library() }; return f.b }))
    return g
  }))

  const match = (s) => s.toLowerCase().includes(find.value.trim().toLowerCase())
  const order = { recent: (a, b) => a.daysAgo - b.daysAgo, plays: (a, b) => b.plays - a.plays, artist: compare((a) => a.artist), title: compare((a) => a.title), year: (a, b) => b.year - a.year }
  function library() {
    for (const [, items] of groups) for (const f of items) f.b.ariaCurrent = f === filter
    $('h2').textContent = filter.name
    for (const b of root.querySelectorAll('[data-view]')) b.ariaPressed = b.dataset.view === view
    sort.hidden = view === 'tracks'
    body.scrollTop = 0; body.className = `body ${view}`
    if (view === 'covers') {
      const list = albums.filter((a) => filter.test(a) && (match(a.title) || match(a.artist) || a.tracks.some((t) => match(t.title)))).sort(order[sort.value])
      $('.count').textContent = `${list.length} albums`
      body.replaceChildren(...list.map((a) => {
        const c = el(`<div class="alb" style="--a:${a.palette[0]}"><button class="pick" aria-label="${a.title}, ${a.artist}"><img src="${a.coverUrl}" alt="" loading="lazy"><b>${a.title}</b><span>${a.artist}</span></button><button class="go" aria-label="Play ${a.title}">${icon.play}</button></div>`)
        c.album = a
        c.firstChild.onclick = () => { chosen = a; tab = 'album'; side() }
        c.firstChild.ondblclick = c.lastChild.onclick = () => player.play(a.tracks)
        return c
      }))
    } else {
      const f = value[col] ?? ((t) => t[col])
      const list = (filter.list ?? tracks.filter((t) => filter.test(t.album))).filter((t) => match(t.title) || match(t.artist) || match(t.album.title)).sort((a, b) => compare(f)(a, b) * (down ? -1 : 1) || compare(value.album)(a, b) || value.n(a) - value.n(b))
      $('.count').textContent = `${list.length} tracks, ${long(total(list))}`
      const head = el(`<div class="row head">${COLS.map(([k, n]) => `<button data-c="${k}" ${k === col ? `aria-pressed="true" class="${down ? 'dn' : 'up'}"` : ''}>${n}</button>`).join('')}</div>`)
      head.onclick = (e) => { const k = e.target.dataset.c; if (!k) return; down = k === col ? !down : k === 'plays' || k === 'year'; col = k; library() }
      body.replaceChildren(head, ...list.map((t, i) => {
        const r = el(`<button class="row"><span>${value.n(t) + 1}</span><b>${t.title}</b><span>${t.artist}</span><span class="al"><img src="${t.album.coverUrl}" alt="" loading="lazy">${t.album.title}</span><span>${t.album.year}</span><span>${time(t.duration)}</span><span>${t.album.plays}</span><span class="${t.album.hires ? 'hi' : ''}">${t.album.format}</span></button>`)
        r.track = t
        r.onclick = () => { chosen = t.album; if (tab === 'album') side() }
        r.ondblclick = () => player.play(list, i)
        r.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); player.play(list, i) } }
        return r
      }))
    }
    if (!body.querySelector('.alb, .row:not(.head)')) body.append(el(`<p class="none">Nothing here matches “${find.value.replace(/[<&]/g, '')}”.</p>`))
    lit()
  }

  // ---- side panel
  const line = (t, play, extra = '') => { const r = el(`<button class="tr">${extra}<div><b>${t.title}</b><span>${t.artist}</span></div><time>${time(t.duration)}</time></button>`); r.track = t; r.onclick = play; return r }
  function side() {
    for (const b of root.querySelectorAll('[data-tab]')) b.ariaSelected = b.dataset.tab === tab
    pane.className = `pane ${tab}`; pane.scrollTop = 0
    if (tab === 'next') {
      const rest = player.queue.slice(player.i + 1)
      pane.replaceChildren(el(`<p class="sum">${rest.length ? `${rest.length} tracks, ${long(total(rest))}` : 'The queue ends after this track.'}</p>`), ...rest.map((t, k) => line(t, () => player.play(player.queue, player.i + 1 + k), `<img src="${t.album.coverUrl}" alt="">`)))
    } else if (tab === 'album') {
      const a = chosen
      const head = el(`<div class="about"><img src="${a.coverUrl}" alt=""><div><h3>${a.title}</h3><p>${a.artist}</p><p class="dim">${a.year}, ${a.genre}</p><p class="dim">${a.format}</p></div></div>`)
      const acts = el(`<div class="two"><button class="go">${icon.play}Play</button><button>${icon.add}Add to queue</button></div>`)
      acts.firstChild.onclick = () => player.play(a.tracks)
      acts.lastChild.onclick = (e) => { player.add(a.tracks); scene.draw(performance.now() / 1000); const b = e.currentTarget; b.lastChild.textContent = 'Added'; setTimeout(() => (b.lastChild.textContent = 'Add to queue'), 1400) }
      pane.replaceChildren(head, acts, ...a.tracks.map((t, i) => line(t, () => player.play(a.tracks, i), `<i>${i + 1}</i>`)))
    } else pane.replaceChildren(...verse(player.track).map((w) => el(`<p>${w}</p>`)))
    lit(); sing()
  }
  const lit = () => { for (const r of root.querySelectorAll('.alb, .row, .tr')) r.classList.toggle('live', !!player.track && (r.album === player.track.album || r.track === player.track)) }
  let sung = -1
  const sing = () => { if (tab !== 'words') { sung = -1; return } const k = Math.min(pane.children.length - 1, Math.floor((player.t / player.track.duration) * pane.children.length)); if (k === sung) return; sung = k; [...pane.children].forEach((p, i) => p.classList.toggle('on', i === k)); const p = pane.children[k]; pane.scrollTo({ top: p.offsetTop - pane.clientHeight / 2, behavior: power.lite ? 'auto' : 'smooth' }) }

  // ---- what's playing
  const h1 = $('h1')
  const fit = () => { h1.style.fontSize = ''; for (let s = parseFloat(getComputedStyle(h1).fontSize); s > 26 && h1.scrollWidth > h1.clientWidth + 1; s -= 3) h1.style.fontSize = `${s}px` }
  let was, count
  const draw = () => {
    const t = player.track
    clock[0].textContent = time(player.t); clock[1].textContent = time(t.duration)
    root.classList.toggle('on', player.on)
    if (was !== t || count !== player.queue.length) {
      if (was !== t) {
        h1.textContent = t.title; $('.who').textContent = t.artist; $('.rec').textContent = `${t.album.title}, ${t.album.year}`; fit()
        root.style.setProperty('--a', t.album.palette[0]); out()
        if (!power.lite) $('.now').animate([{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' })
      }
      was = t; count = player.queue.length; sung = -1
      if (tab !== 'album') side(); else lit()
    }
    sing()
  }
  const o = $('.out')
  const out = () => { const own = o.ariaPressed === 'true', a = player.track.album; o.innerHTML = `<i></i>${own ? 'Exclusive' : 'Shared'}<span>${own ? (a.hires ? '24-bit, 96 kHz' : '16-bit, 44.1 kHz') : 'Mixed by Windows at 48 kHz'}</span>` }
  o.onclick = () => { o.ariaPressed = o.ariaPressed !== 'true'; out() }

  const wide = $('.full')
  const full = (v) => { root.classList.toggle('open', v); wide.ariaPressed = v; fit(); scene.draw(performance.now() / 1000) }
  wide.onclick = () => full(!root.classList.contains('open'))
  find.oninput = () => library()
  sort.onchange = () => library()
  for (const b of root.querySelectorAll('[data-view]')) b.onclick = () => { view = b.dataset.view; library() }
  for (const b of root.querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; side() }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (e.target === find && find.value) { find.value = ''; library() } else if (root.classList.contains('open')) full(false); return }
    if (e.target.matches('input, select') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '/') { e.preventDefault(); full(false); find.focus() }
    else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); player.toggle() }
    else if (e.key === 'ArrowRight') player.go(1)
    else if (e.key === 'ArrowLeft') player.go(-1)
    else if (e.key === 'f') full(!root.classList.contains('open'))
  })
  library(); side(); player.subs.add(draw); draw()
  new ResizeObserver(fit).observe($('.stage'))
}
