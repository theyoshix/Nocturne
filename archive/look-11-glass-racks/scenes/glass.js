// An interface of clear glass. Every genre is a rack of panes standing on edge: run along it and they turn to face
// you one by one, with the rest visible through them. The player, the queue and an open album are panes too.
import './glass.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, follow, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { DEPTH, slabs } from './glass-light.js'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const POSE = ['x', 'y', 'z', 'w', 'h', 'yaw', 'tilt', 'ax', 'ay', 'as']
const near = (p, to, k) => { for (const n of POSE) p[n] = mix(p[n], to[n], k) }
const COOL = [0.5, 0.9, 1]
/** An album's strongest colour, lifted so it can light an edge. */
const inkOf = (a) => { const s = (c) => Math.max(...c) - Math.min(...c), pal = a.palette.map(rgb), c = s(pal[0]) > 0.22 ? pal[0] : pal.reduce((p, q) => (s(q) > s(p) ? q : p)), top = Math.max(...c, 0.2); return c.map((v) => 0.1 + 0.9 * (v / top)) }

export default async function glass(root) {
  await fillShelf()
  const lists = playlists(), seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<canvas class="gl"></canvas><div class="space">
    <div class="face strip"><input type="search" placeholder="Search" aria-label="Search your music"><div class="secs"></div></div>
    <div class="aim"></div><div class="heads"></div><div class="shelf" aria-label="Albums"></div><p class="none">Nothing matches that search.</p>
    <section class="face now" aria-label="Now playing"><div class="gap"></div><h1></h1><p class="who"></p><p class="rec"></p>
      <div class="wave"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position"></div><div class="times"><time></time><time></time></div>
      <div class="keys"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div></section>
    <aside class="face side"><div class="tabs" role="tablist"><button role="tab" data-tab="next">Up next</button><button role="tab" data-tab="words">Lyrics</button></div><div class="list"></div></aside>
    <section class="face open" aria-label="Album" hidden></section></div>
    <input class="slide" type="range" min="0" step="0.01" aria-label="Browse albums">`
  const $ = (q) => root.querySelector(q), space = $('.space'), pane = $('.list'), find = $('.strip input'), slide = $('.slide'), shelf = $('.shelf'), seek = $('.wave input'), now = $('.now'), side = $('.side'), strip = $('.strip'), sheet = $('.open'), pp = $('.pp')
  const paint = await slabs($('.gl')); if (!paint) return
  for (const a of albums) a.ink = inkOf(a)

  let G = null, list = albums, scroll = 0, goal = 0, tab = 'next', opened = null, drag = null, over = null
  /** Puts a face exactly on its slab. */
  const lay = (n, s, w = s.w, h = s.h) => { n.style.width = `${w}px`; n.style.height = `${h}px`; n.style.transform = `translate3d(${(G.W / 2 + s.x - w / 2).toFixed(2)}px,${(G.H / 2 + s.y - h / 2).toFixed(2)}px,${s.z.toFixed(2)}px) rotateX(${s.tilt.toFixed(4)}rad) rotateY(${s.yaw.toFixed(4)}rad) scale(${(s.w / w).toFixed(4)})` }

  // ---- the racks
  for (const a of albums) {
    const b = el(`<div class="tile"><button class="pick" aria-label="${a.title}, ${a.artist}"><b>${a.title}</b><span>${a.artist}</span></button><button class="go" aria-label="Play ${a.title}">${icon.play}</button></div>`)
    const s = (a.s = { b, x: 0, y: 0, z: -600, w: 100, h: 140, yaw: 0, tilt: 0, ax: 0, ay: 0, as: 90, layer: a.layer, ink: a.ink, on: 0, hot: 0, lean: [0, 0] })
    const pick = b.firstChild; pick.onfocus = () => { if (!pick.matches(':focus-visible') || !s.rack) return; s.rack.f = s.at; const r = s.rack.n; if (r < goal || r > goal + G.rows - 1) goal = clamp(r, 0, G.end); again() }
    pick.onclick = () => show(a); b.lastChild.onclick = () => start(a.tracks, a)
    shelf.append(b)
  }
  // The pointer picks a pane by how far along the rack it is, so panes can move without slipping out from under it.
  let racks = []
  const rackAt = (e) => { if (opened || drag || !G) return null; const p = spot(e), n = Math.floor((p.y - G.wy + G.py / 2) / G.py), k = racks[n + Math.round(scroll)]; return n >= 0 && n < G.rows && k && Math.abs(p.x - G.mx) < G.ww / 2 + 12 ? { k, i: clamp(Math.floor((p.x - k.x0) / k.span * k.list.length), 0, k.list.length - 1) } : null }
  const aim = $('.aim')
  root.addEventListener('pointermove', (e) => { if (!e.target.closest('.aim')) return; const h = rackAt(e); for (const k of racks) k.hot = k === h?.k; if (h) { h.k.f = h.i; again() } })
  aim.onpointerleave = (e) => { if (e.relatedTarget?.closest?.('.go')) return; for (const k of racks) k.hot = false; again() }
  aim.onpointerdown = (e) => {
    const h = !e.button && rackAt(e); if (!h) return; e.preventDefault(); h.k.f = h.i; const a = h.k.list[h.i], from = [e.clientX, e.clientY]; let moved = false
    follow((v) => { if (!moved && Math.hypot(v.clientX - from[0], v.clientY - from[1]) < 9) return; moved = true; drag = { a, ...spot(v) }; over = under(v); root.classList.add('held'); again() },
      (v) => { root.classList.remove('held'); drag = null; if (!moved) { if (v.type === 'pointerup') show(a) } else if (over === 'now') start(a.tracks, a); else if (over === 'side') queue(a); over = null; again() })
  }
  const spot = (e) => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left - G.W / 2, y: e.clientY - r.top - G.H / 2 } }
  const under = (e) => { const p = spot(e), hit = (s) => Math.abs(p.x - s.x) < s.w / 2 + 20 && Math.abs(p.y - s.y) < s.h / 2 + 20; return hit(G.now) ? 'now' : G.side && hit(G.side) ? 'side' : null }
  const pose = (s) => Object.fromEntries(POSE.map((n) => [n, s[n]]))

  const sections = [{ name: 'All music', test: () => true }, { name: 'High-res', test: (a) => a.hires }, { name: 'Forgotten', test: (a) => a.daysAgo > 270 }, null, ...genres.map((g) => ({ name: g, test: (a) => a.genre === g })), null, ...lists.map((l) => ({ name: l.name, test: (a) => l.tracks.some((t) => t.album === a) }))]
  let filter = sections[0]
  $('.secs').append(...sections.map((f) => { if (!f) return el('<i></i>'); f.b = el(`<button>${f.name}</button>`); f.b.onclick = () => { filter = f; find.value = ''; sift(); f.b.scrollIntoView({ inline: 'nearest', block: 'nearest' }) }; return f.b }))
  function sift() {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q)
    list = albums.filter((a) => filter.test(a) && (!q || hit(a.title) || hit(a.artist) || a.tracks.some((t) => hit(t.title)))).sort((a, b) => a.daysAgo - b.daysAgo)
    for (const f of sections) if (f) f.b.ariaCurrent = f === filter
    root.classList.toggle('empty', !list.length); goal = 0; close(); layout()
  }

  // ---- where every slab rests. The middle of the window is 0, 0, 0, in pixels.
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, small = W < 700, mid = !small && W < 1150, m = small ? 14 : mid ? 24 : 34, ml = small ? m : m + 12
    const nw = small ? W - m * 2 : mid ? 262 : clamp(H * 0.42, 290, 372), sw = small ? 0 : mid ? nw : clamp(W * 0.19, 260, 330)
    const text = small ? 0 : 236, nh = small ? 190 : mid ? nw + 226 : Math.min(H - m * 2 - 34, nw + text + 24), as = small ? 186 : nw
    const at = (x, y, w, h, more) => ({ x: x + w / 2 - W / 2, y: y + h / 2 - H / 2, z: 0, w, h, yaw: 0, tilt: 0, ax: 0, ay: 0, as: 60, ...more })
    const ny = small ? m : mid ? m + 34 : (H - nh) / 2 + 16
    const N = at(ml, ny, nw, nh, { yaw: small ? 0 : mid ? 0.1 : 0.17, ax: small ? -nw / 2 + as / 2 : 0, ay: small ? 0 : -nh / 2 + as / 2, as, z: small ? 0 : 20 })
    const S = small ? null : mid ? at(ml, ny + nh + 22, sw, H - ny - nh - 22 - m, { yaw: 0.1 }) : at(W - m - sw, m + 62, sw, H - m * 2 - 62, { yaw: -0.17 })
    const wx = small ? m : ml + nw + (mid ? 40 : 78), wr = small || mid ? W - m : W - m - sw - 40, ww = wr - wx, T = small ? at(m, ny + nh + 14, ww, 46) : at(wx, m, (mid ? wr : W - m) - wx, 46)
    const wy = (small ? ny + nh + 14 : m) + 46 + 12, wh = H - wy - 24, sets = list.length < 17 ? [list].filter((l) => l.length) : genres.map((g) => list.filter((a) => a.genre === g)).filter((l) => l.length), rows = clamp(sets.length, 1, Math.max(1, Math.round(wh / 232))), py = Math.min(wh / rows, 430), ch = Math.min(py - 48, rows > 1 ? 250 : 370, ww * 0.8), cell = Math.min(ch - 52, 290)
    racks = sets.map((l, n) => { const g = list.length < 17 ? (find.value ? 'Found' : filter.name) : l[0].genre; const span = Math.min(ww, (l.length + 0.6) * cell * 0.62), keep = racks.find((k) => k.g === g); return { g, n, list: l, span, x0: wx - W / 2, f: clamp(keep?.f ?? Math.floor(l.length * [0.3, 0.55, 0.42][n % 3]), 0, l.length - 1), hot: false } })
    racks.forEach((k) => k.list.forEach((a, i) => { a.s.rack = k; a.s.at = i }))
    const oh = clamp(H * 0.62, 330, 470), ow = small ? W - 40 : Math.min(ww - 10, 660), oa = small ? ow : oh
    G = { W, H, small, mid, now: N, side: S, strip: T, rows, cw: cell, ch, py, ww, wy: wy + (wh - rows * py) / 2 + py / 2 - H / 2, mx: wx + ww / 2 - W / 2, end: Math.max(0, racks.length - rows) }
    Object.assign(aim.style, { left: `${wx - 10}px`, top: `${wy}px`, width: `${ww + 20}px`, height: `${wh}px` })
    $('.heads').replaceChildren(...racks.map((k) => (k.head = el(`<h3>${k.g}<span>${k.list.length}</span></h3>`))))
    G.open = { x: G.mx, y: wy + wh / 2 - H / 2, z: small ? 40 : 70, w: ow, h: oh, yaw: 0, tilt: 0, ax: small ? 0 : -ow / 2 + oa / 2, ay: small ? -oh / 2 + oa / 2 : 0, as: oa }
    goal = clamp(goal, 0, G.end); slide.max = G.end; slide.style.cssText = `left:${wx + ww * 0.2}px;width:${ww * 0.6}px;visibility:${G.end ? '' : 'hidden'}`
    const has = new Set(list); for (const a of albums) a.s.in = has.has(a)
    root.classList.toggle('small', small); root.classList.toggle('mid', mid); root.style.setProperty('--art', `${as - 14}px`); root.style.setProperty('--oart', `${Math.min(oa, ow * 0.5) - 14}px`)
    side.hidden = !S; if (S) lay(side, S); lay(strip, T); if (!main) main = { ...N }; fit(); waves(); again()
    Object.assign($('.none').style, { left: `${wx}px`, top: `${wy + 40}px`, width: `${ww}px` })
  }

  // ---- what's playing. The slab you chose becomes the player; the old one slides out.
  let was, main = null, going = [], from = null, bars = [], tint = COOL.slice(), tint2 = COOL.slice(), arrive = 1
  const h1 = $('h1'), [t0, t1] = root.querySelectorAll('.times time')
  const start = (tracks, a) => { from = a && (a === opened ? { ...pose(op), on: 1 } : a.s.on > 0.1 ? { ...pose(a.s), on: 1 } : null); if (a === opened) close(true); player.play(tracks) }
  const queue = (a) => { player.add(a.tracks); if (G.side) going.push({ ...a.s, ...pose(a.s), to: { ...G.side, w: G.side.w * 0.6, h: G.side.w * 0.8, as: G.side.w * 0.5, ay: -G.side.w * 0.1, z: -30 }, life: 1, rate: 2 }) }
  const fit = () => { h1.style.fontSize = ''; const s = parseFloat(getComputedStyle(h1).fontSize), w = h1.scrollWidth; if (w > h1.clientWidth) h1.style.fontSize = `${Math.max(17, (s * h1.clientWidth) / w)}px` }
  let count = -1
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) {
      if (main && was && was.album !== t.album) {
        going.push({ ...pose(main), layer: was.album.layer, ink: was.album.ink, to: { ...main, x: main.x - main.w * 1.25, z: main.z + 160, yaw: 0.9 }, life: 1, rate: 1.5 })
        near(main, from ?? { ...main, x: main.x + 30, y: main.y - 26, z: main.z - 70 }, 1); arrive = 0
      }
      from = null; was = t; bars = rngBars(t.seed, 90)
      h1.textContent = t.title; $('.who').textContent = t.artist; $('.rec').textContent = `${t.album.title}, ${t.album.year}, ${t.album.format}`; root.style.setProperty('--ink', `rgb(${t.album.ink.map((v) => Math.round((0.3 + 0.7 * v) * 255)).join(' ')})`); fit(); count = -1
    }
    if (count !== player.queue.length) { count = player.queue.length; fill() }
    seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; t0.textContent = time(player.t); t1.textContent = time(t.duration)
    const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play }
    sing(); again()
  }
  function waves(lv) {
    if (!was) return; const [c, w, h] = fitted($('.wave canvas')); if (!w) return; const n = Math.min(90, Math.floor(w / 4)), f = player.t / was.duration
    for (let i = 0; i < n; i++) { const u = i / n, done = u < f, v = Math.max(2, bars[Math.floor(u * 90)] * h * 0.86 * (done && lv && player.on ? 0.86 + 0.3 * lv[i % 24] : 0.9)); c.fillStyle = done ? '#fff' : '#ffffff4d'; c.fillRect(i * (w / n), h - v, 2, v) }
    c.fillStyle = getComputedStyle(root).getPropertyValue('--ink'); c.fillRect(f * w - 1, 0, 3, h)
  }
  seek.oninput = () => player.seek(seek.value / 1000)
  { const [p, , n] = $('.keys').children; p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }

  // ---- the queue and lyrics slab
  function fill() {
    for (const b of root.querySelectorAll('[data-tab]')) b.ariaSelected = b.dataset.tab === tab
    pane.scrollTop = 0; pane.className = `list ${tab}`; sung = -1
    if (tab === 'words') { pane.replaceChildren(...verse(player.track).map((w) => el(`<p>${w}</p>`))); sing(); return }
    const rest = player.queue.slice(player.i + 1)
    pane.replaceChildren(el(`<p>${rest.length ? `${rest.length} tracks, ${long(total(rest))}` : 'The queue ends after this track.'}</p>`), ...rest.map((t, k) => { const r = el(`<button class="tr"><img src="${t.album.coverUrl}" alt=""><b>${t.title}</b><time>${time(t.duration)}</time><span>${t.artist}</span></button>`); r.onclick = () => player.play(player.queue, player.i + 1 + k); return r }))
  }
  let sung = -1
  function sing() { if (tab !== 'words') return; const k = Math.min(pane.children.length - 1, Math.floor((player.t / player.track.duration) * pane.children.length)); if (k === sung) return; sung = k; [...pane.children].forEach((p, i) => p.classList.toggle('on', i === k)); const p = pane.children[k]; pane.scrollTo({ top: p.offsetTop - pane.clientHeight * 0.4, behavior: power.lite ? 'auto' : 'smooth' }) }
  for (const b of root.querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; fill() }

  // ---- an album, lifted off the wall
  let op = null, opK = 0, focusBack
  function show(a) {
    if (opened) close(true); opened = a; op = { ...pose(a.s), layer: a.layer, ink: a.ink }; opK = 0; focusBack = a.s.b.firstChild; root.classList.add('reading')
    sheet.hidden = false; sheet.innerHTML = `<div class="info"><button class="x" aria-label="Close">${icon.close}</button><h2>${a.title}</h2><p>${a.artist}</p><p>${a.year}, ${a.genre}, ${a.format}</p><div class="acts2"><button>${icon.play}Play</button><button>${icon.add}<span>Queue</span></button></div><div class="tracks"></div></div>`
    const [x, go, add] = sheet.querySelectorAll('button'); x.onclick = () => close(); go.onclick = () => start(a.tracks, a)
    add.onclick = () => { player.add(a.tracks); add.lastChild.textContent = 'Added'; setTimeout(() => (add.lastChild.textContent = 'Queue'), 1400) }
    sheet.querySelector('.tracks').append(...a.tracks.map((t, i) => { const r = el(`<button class="tr2"><i>${i + 1}</i><b>${t.title}</b><time>${time(t.duration)}</time></button>`); r.onclick = () => { start(a.tracks, a); if (i) { player.i = i; player.tell() } }; r.classList.toggle('live', t === player.track); return r }))
    x.focus({ preventScroll: true }); again()
  }
  function close(gone) { if (!opened) return; const a = opened; opened = null; sheet.hidden = true; root.classList.remove('reading'); if (!gone) { near(a.s, op, 1); a.s.on = 1; focusBack?.focus({ preventScroll: true }) } op = null; again() }
  root.addEventListener('pointerdown', (e) => { if (opened && !e.target.closest('.face,.slide')) { e.preventDefault(); e.stopPropagation(); close() } }, true)

  // ---- moving about
  let look = [0, 0], eye = [0, 0], last = 0, bass = 0
  root.addEventListener('pointermove', (e) => { const b = root.getBoundingClientRect(); look = [((e.clientX - b.left) / b.width - 0.5) * 0.12, -((e.clientY - b.top) / b.height - 0.5) * 0.08]; again() })
  root.addEventListener('pointerleave', () => { look = [0, 0]; again() })
  root.addEventListener('wheel', (e) => { if (e.target.closest('.secs')) { $('.secs').scrollLeft += e.deltaY || e.deltaX; return } if (e.target.closest('.list,.tracks')) return; e.preventDefault(); if (!opened) goal = clamp(Math.round(goal) + Math.sign(e.deltaY || e.deltaX), 0, G.end); again() }, { passive: false })
  slide.oninput = () => { goal = +slide.value; again() }
  find.oninput = () => { filter = sections[0]; sift() }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (opened) close(); else if (find.value) { find.value = ''; sift() } else find.blur(); return }
    if (e.target.matches('input') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '/') { e.preventDefault(); find.focus() } else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); player.toggle() }
    else if (e.key === 'ArrowRight') player.go(1); else if (e.key === 'ArrowLeft') player.go(-1)
  })

  // ---- one frame
  function draw(t) {
    if (!G || !was) return
    const dt = clamp(t - last, 0, 0.05), ease = (r) => (power.lite ? 1 : 1 - Math.exp(-dt * r)); last = t
    eye = eye.map((v, i) => mix(v, power.lite ? 0 : look[i], ease(5))); const lv = levels(24, t); bass = mix(bass, lv[0], 0.3); scroll = mix(scroll, goal, ease(10)); if (document.activeElement !== slide) slide.value = scroll
    const nextUp = player.queue.slice(player.i + 1, player.i + 4); tint = tint.map((v, i) => mix(v, was.album.ink[i], ease(2.5))); tint2 = tint2.map((v, i) => mix(v, (nextUp[0]?.album ?? was.album).ink[i], ease(2.5)))
    space.style.transform = `rotateX(${eye[1]}rad) rotateY(${eye[0]}rad)`
    const L = [], bob = (i) => (power.lite ? 0 : Math.sin(t * 0.7 + i * 1.7) * 2.2)
    for (const k of racks) { const y = G.wy + (k.n - scroll) * G.py - G.py / 2 + 12, on = clamp(Math.min(k.n - scroll + 0.6, G.rows - 0.4 - k.n + scroll) * 2.4, 0, 1) * (opened ? 0 : 1); k.head.style.transform = `translate3d(${(G.W / 2 + k.x0).toFixed(1)}px,${(G.H / 2 + y - 14).toFixed(1)}px,0)`; k.head.style.opacity = on }
    for (const a of albums) {
      const s = a.s, k = s.rack, held = drag?.a === a, r = k ? k.n - scroll : 0, edge = clamp(Math.min(r + 0.6, G.rows - 0.4 - r) * 2.4, 0, 1), want = held ? 1 : s.in && a !== opened ? edge : 0, w = G.cw, face = s.in && s.at === k.f
      if (s.in || held) {
        // The pane you're on faces you. The others stand on edge either side, closing up to fit.
        const n = k.list.length, d = s.at - k.f, pad = n > 1 ? Math.min(w * 0.3, k.span * 0.1) : 0, mid = k.x0 + w / 2 + (n > 1 ? pad * Math.min(1, k.f) + (k.f / (n - 1)) * (k.span - w - pad * 2) + pad * (k.f === n - 1 ? 1 : 0) : 0), side = Math.sign(d), reach = side < 0 ? mid - w * 0.76 - k.x0 : k.x0 + k.span - mid - w * 0.76, count = side < 0 ? k.f : n - 1 - k.f, step = Math.min(w * 0.42, Math.max(0, reach) / Math.max(1, count - 0.5))
        const to = { x: mid + side * (d ? w * 0.47 + (Math.abs(d) - 0.5) * step : 0), y: G.wy + r * G.py + 19 + (face ? bob(k.n) - (k.hot ? 5 : 0) : 0), z: (face ? 62 + (k.hot ? 26 : 0) : -8 - Math.abs(d) * 5) - (opened ? 220 : 0), yaw: face ? 0 : -side * 0.96, tilt: 0, w, h: G.ch, ax: 0, ay: -G.ch / 2 + w / 2, as: w }
        if (held) Object.assign(to, { x: drag.x * 0.89, y: drag.y * 0.89, z: 150, yaw: 0 })
        near(s, to, s.on < 0.01 ? 1 : ease(held ? 18 : 10))
      }
      s.on = mix(s.on, want, ease(9)); s.hot = mix(s.hot, held || (face && k.hot) ? 1 : a === was.album ? 0.6 : 0, ease(10)); s.face = mix(s.face ?? 0, face || held ? 1 : 0, ease(9))
      const vis = s.on > 0.02; if (vis !== s.vis) { s.vis = vis; s.b.style.visibility = vis ? 'visible' : 'hidden' } if (!vis) continue
      lay(s.b, s, w, G.ch); s.b.style.opacity = s.on * s.face * (opened ? 0 : 1); s.b.classList.toggle('front', !!face && !opened); s.b.classList.toggle('hot', !!face && k.hot); if (face) s.b.lastChild.style.left = `${clamp(k.x0 + (k.f + 0.5) / k.list.length * k.span - s.x + w / 2 - 22, 4, w - 48)}px`; s.b.classList.toggle('live', a === was.album); L.push({ ...s, on: s.on * (opened ? 0.55 : 1), art: 0.62 + 0.38 * s.face, thick: 8, round: 12 })
    }
    L.push({ ...G.strip, ink: COOL, on: 1, thick: 8, round: 12, art: 0, bend: 1, late: 1 }); if (G.side) L.push({ ...G.side, ink: tint2, on: 1, bend: 1, late: 1, hot: over === 'side' ? 1 : 0, art: 0 })
    near(main, G.now, ease(6.5)); arrive = power.lite ? 1 : Math.min(1, arrive + dt * 1.6); lay(now, main, G.now.w, G.now.h); now.style.opacity = clamp(arrive * 2 - 1, 0, 1)
    if (!G.small) nextUp.forEach((n, i) => { const k = i + 1 + (1 - arrive) ** 3; L.push({ ...G.now, x: G.now.x + k * 15, y: G.now.y - k * 17, z: G.now.z - k * 50, layer: n.album.layer, ink: n.album.ink, on: 0.85 - i * 0.2, art: 0.8, late: 1.5 }) })
    L.push({ ...main, layer: was.album.layer, ink: was.album.ink, on: 1, hot: over === 'now' ? 1 : 0.06 + bass * 0.2, thick: 13, bend: 1, late: 2 })
    for (const g of going) { near(g, g.to, ease(5)); g.life = power.lite ? 0 : g.life - dt * g.rate; L.push({ ...g, on: Math.max(0, g.life), thick: 12, late: 2.5 }) } going = going.filter((g) => g.life > 0)
    if (opened) { near(op, G.open, ease(8)); opK = power.lite ? 1 : Math.min(1, opK + dt * 2.6); lay(sheet, op, G.open.w, G.open.h); sheet.style.opacity = clamp(opK * 2 - 1, 0, 1); L.push({ ...op, on: 1, hot: 0.1, thick: 14, bend: 1, late: 3 }) }
    for (const s of L) s.key = s.z + (s.late ?? 0) * 1000 + (drag && s.b === drag.a.s.b ? 2500 : 0); L.sort((a, b) => a.key - b.key)
    waves(lv); paint({ yaw: eye[0], tilt: eye[1], time: t, bass, tint, tint2, list: L })
  }
  let due = false
  function again() { if (power.lite && !due) { due = true; requestAnimationFrame(() => { due = false; draw(performance.now() / 1000) }) } }
  space.parentNode.style.setProperty('--depth', `${DEPTH}px`)
  await document.fonts.ready
  sift(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); everyFrame(draw)
}
