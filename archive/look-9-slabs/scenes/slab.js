// An interface built from one thing: a clear slab of light, like a glass tablet with no glass in it.
// Albums are slabs, so is the player, and so is the queue. You see through all of them, and you move them by hand.
import './slab.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, follow, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { DEPTH, slabs } from './slab-light.js'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const POSE = ['x', 'y', 'z', 'w', 'h', 'yaw', 'tilt', 'ax', 'ay', 'as']
const near = (p, to, k) => { for (const n of POSE) p[n] = mix(p[n], to[n], k) }
const COOL = [0.5, 0.9, 1]
/** An album's strongest colour, lifted so it can light an edge. */
const inkOf = (a) => { const s = (c) => Math.max(...c) - Math.min(...c), pal = a.palette.map(rgb), c = s(pal[0]) > 0.22 ? pal[0] : pal.reduce((p, q) => (s(q) > s(p) ? q : p)), top = Math.max(...c, 0.2); return c.map((v) => 0.1 + 0.9 * (v / top)) }

export default async function slab(root) {
  await fillShelf()
  const lists = playlists(), seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<canvas class="gl"></canvas><div class="space">
    <div class="face strip"><input type="search" placeholder="Search" aria-label="Search your music"><div class="secs"></div></div>
    <div class="shelf" aria-label="Albums"></div><p class="none">Nothing matches that search.</p>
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

  // ---- the wall of albums
  for (const a of albums) {
    const b = el(`<div class="tile"><button class="pick" aria-label="${a.title}, ${a.artist}"><b>${a.title}</b><span>${a.artist}</span></button><button class="go" aria-label="Play ${a.title}">${icon.play}</button></div>`)
    const s = (a.s = { b, x: 0, y: 0, z: -600, w: 100, h: 140, yaw: 0, tilt: 0, ax: 0, ay: 0, as: 90, layer: a.layer, ink: a.ink, on: 0, hot: 0, lean: [0, 0] })
    b.onpointerenter = () => (s.over = true); b.onpointerleave = () => { s.over = false; s.lean = [0, 0] }
    b.onpointermove = (e) => { s.lean = [clamp(e.offsetX / s.w - 0.5, -0.5, 0.5), clamp(e.offsetY / s.h - 0.5, -0.5, 0.5)] }
    const pick = b.firstChild; let moved = false
    pick.onfocus = () => { if (!pick.matches(':focus-visible')) return; s.over = true; const r = Math.floor(list.indexOf(a) / G.cols); if (r < goal || r > goal + G.rows - 1) goal = clamp(r, 0, G.end); again() }
    pick.onblur = () => (s.over = false)
    pick.onpointerdown = (e) => {
      if (e.button) return; e.preventDefault(); moved = false; const from = [e.clientX, e.clientY]
      follow((v) => { if (!moved && Math.hypot(v.clientX - from[0], v.clientY - from[1]) < 7) return; moved = true; drag = { a, ...spot(v) }; over = under(v); root.classList.add('held'); again() },
        () => { if (!moved) return; root.classList.remove('held'); drag = null; if (over === 'now') start(a.tracks, a); else if (over === 'side') queue(a); over = null; again() })
    }
    pick.onclick = () => { if (moved) { moved = false; return } show(a) }
    b.lastChild.onclick = () => start(a.tracks, a)
    shelf.append(b)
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
    const wx = small ? m : ml + nw + (mid ? 44 : 84), wr = small || mid ? W - m : W - m - sw - 44, ww = wr - wx, T = small ? at(m, ny + nh + 14, ww, 46) : at(wx, m, (mid ? wr : W - m) - wx, 46)
    const wy = (small ? ny + nh + 14 : m) + 46 + 20, wh = H - wy - 26, gap = small ? 12 : 15, fits = (n) => { const w = (ww - gap * (n - 1)) / n, r = Math.max(1, Math.floor((wh + gap) / (w + 46 + gap))); return { n, w, waste: (wh + gap) / r - (w + 46 + gap) + Math.abs(w - 128) * (small ? 1.5 : 0.5) + Math.max(0, (small ? 96 : 112) - w) * 9 } }, best = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(fits).sort((a, b) => a.waste - b.waste)[0], cols = best.n, cw = best.w
    const rows = Math.max(1, Math.floor((wh + gap) / (cw + 46 + gap))), cell = cw, ch = Math.min((wh + gap) / rows - gap, cw + 62)
    const oh = clamp(H * 0.62, 330, 470), ow = small ? W - 40 : Math.min(ww - 10, 660), oa = small ? ow : oh
    G = { W, H, small, mid, now: N, side: S, strip: T, cols, rows, cw: cell, ch, px: cw + gap, py: (wh + gap) / rows, wx: wx + cw / 2 - W / 2, wy: wy + ch / 2 - H / 2, mx: wx + ww / 2 - W / 2, end: Math.max(0, Math.ceil(list.length / cols) - rows) }
    G.open = { x: G.mx, y: wy + wh / 2 - H / 2, z: small ? 40 : 70, w: ow, h: oh, yaw: 0, tilt: 0, ax: small ? 0 : -ow / 2 + oa / 2, ay: small ? -oh / 2 + oa / 2 : 0, as: oa }
    goal = clamp(goal, 0, G.end); slide.max = G.end; slide.style.cssText = `left:${wx + ww * 0.2}px;width:${ww * 0.6}px;visibility:${G.end ? '' : 'hidden'}`
    list.forEach((a, i) => { a.s.col = i % cols; a.s.row = Math.floor(i / cols) }); const has = new Set(list); for (const a of albums) a.s.in = has.has(a)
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
    for (const [i, a] of albums.entries()) {
      const s = a.s, r = s.row - scroll, edge = clamp(Math.min(r + 0.75, G.rows - 0.25 - r) * 2.2, 0, 1), held = drag?.a === a, want = held ? 1 : s.in && a !== opened ? edge : 0
      if (s.in || held) {
        const x = G.wx + s.col * G.px, off = x - G.mx, to = held ? { x: drag.x, y: drag.y, z: 150, yaw: 0, tilt: 0 } : { x, y: G.wy + r * G.py + bob(i), z: (off * off) / 5200 - (opened ? 240 : 0) + (s.over && !opened ? 58 : 0), yaw: -off / 2600 + (s.over ? s.lean[0] * 0.42 : 0), tilt: s.over ? -s.lean[1] * 0.3 : 0 }
        Object.assign(to, { w: G.cw, h: G.ch, ax: 0, ay: -G.ch / 2 + G.cw / 2, as: G.cw })
        near(s, to, s.on < 0.01 ? 1 : ease(held ? 18 : 11))
      }
      s.on = mix(s.on, want, ease(9)); s.hot = mix(s.hot, (s.over && !opened) || held ? 1 : a === was.album ? 0.45 : 0, ease(10))
      const vis = s.on > 0.02; if (vis !== s.vis) { s.vis = vis; s.b.style.visibility = vis ? 'visible' : 'hidden' }
      if (!vis) continue
      lay(s.b, s, G.cw, G.ch); s.b.style.opacity = s.on * (opened ? 0 : 1); s.b.classList.toggle('live', a === was.album); L.push({ ...s, on: s.on * (opened ? 0.5 : 1), soft: opened ? 0.6 : 0, thick: 9, round: 12 })
    }
    L.push({ ...G.strip, ink: COOL, on: 0.9, thick: 8, round: 12, art: 0 }); if (G.side) L.push({ ...G.side, ink: tint2, on: 1, hot: over === 'side' ? 1 : 0, art: 0 })
    near(main, G.now, ease(6.5)); arrive = power.lite ? 1 : Math.min(1, arrive + dt * 1.6); lay(now, main, G.now.w, G.now.h); now.style.opacity = clamp(arrive * 2 - 1, 0, 1)
    if (!G.small) nextUp.forEach((n, i) => { const k = i + 1 + (1 - arrive) ** 3; L.push({ ...G.now, x: G.now.x + k * 15, y: G.now.y - k * 17, z: G.now.z - k * 50, layer: n.album.layer, ink: n.album.ink, on: 0.7 - i * 0.15, art: 0.75, soft: 0.12 + i * 0.12 }) })
    L.push({ ...main, layer: was.album.layer, ink: was.album.ink, on: 1, hot: over === 'now' ? 1 : 0.08 + bass * 0.25, thick: 15 })
    for (const g of going) { near(g, g.to, ease(5)); g.life = power.lite ? 0 : g.life - dt * g.rate; L.push({ ...g, on: Math.max(0, g.life), thick: 13 }) } going = going.filter((g) => g.life > 0)
    if (opened) { near(op, G.open, ease(8)); opK = power.lite ? 1 : Math.min(1, opK + dt * 2.6); lay(sheet, op, G.open.w, G.open.h); sheet.style.opacity = clamp(opK * 2 - 1, 0, 1); L.push({ ...op, on: 1, hot: 0.2, thick: 16, soft: -1, front: 1 }) }
    L.sort((a, b) => a.z + (a.front ? 999 : 0) - b.z - (b.front ? 999 : 0))
    waves(lv); paint({ yaw: eye[0], tilt: eye[1], time: t, bass, tint, tint2, list: L })
  }
  let due = false
  function again() { if (power.lite && !due) { due = true; requestAnimationFrame(() => { due = false; draw(performance.now() / 1000) }) } }
  space.parentNode.style.setProperty('--depth', `${DEPTH}px`)
  await document.fonts.ready
  sift(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); everyFrame(draw)
}
