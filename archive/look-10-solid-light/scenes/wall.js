// One wall of solid light, tiled edge to edge. The player, the search and the queue are blocks in it like any album.
// Open an album and it grows inside the wall, pushing its neighbours out. Browse and you go deeper: the front
// layer flies past and the next one comes forward.
import './wall.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, follow, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { rng } from '/src/lib/random.ts'
import { blocks, DEPTH } from './wall-light.js'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const POSE = ['x', 'y', 'z', 'w', 'h', 'ax', 'ay', 'as'], near = (p, to, k) => { for (const n of POSE) p[n] = mix(p[n], to[n], k) }, pose = (s) => Object.fromEntries(POSE.map((n) => [n, s[n]]))
const STEEL = [0.62, 0.82, 0.9]
/** An album's strongest colour, lifted so it can glow. */
const inkOf = (a) => { const s = (c) => Math.max(...c) - Math.min(...c), pal = a.palette.map(rgb), c = s(pal[0]) > 0.22 ? pal[0] : pal.reduce((p, q) => (s(q) > s(p) ? q : p)), top = Math.max(...c, 0.2); return c.map((v) => 0.1 + 0.9 * (v / top)) }
const hits = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs

export default async function wall(root) {
  await fillShelf()
  const lists = playlists(), seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<canvas class="gl"></canvas><div class="space"><div class="shelf" aria-label="Albums"></div>
    <section class="face find" aria-label="Library"><input type="search" placeholder="Search" aria-label="Search your music"><div class="secs"></div><div class="deep"><button aria-label="Nearer layer">${icon.prev}</button><span></span><button aria-label="Deeper layer">${icon.next}</button></div></section>
    <section class="face now" aria-label="Now playing"><h1></h1><p class="who"></p><p class="rec"></p>
      <div class="wave"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position"></div>
      <div class="keys"><time></time><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button><time></time></div></section>
    <aside class="face side"><div class="tabs" role="tablist"><button role="tab" data-tab="next">Up next</button><button role="tab" data-tab="words">Lyrics</button></div><div class="list"></div></aside>
    <section class="face open" aria-label="Album" hidden></section></div><p class="none">Nothing matches that search.</p>`
  const $ = (q) => root.querySelector(q), space = $('.space'), pane = $('.list'), find = $('.find input'), shelf = $('.shelf'), seek = $('.wave input'), sheet = $('.open'), pp = $('.pp')
  const paint = await blocks($('.gl')); if (!paint) return
  for (const a of albums) a.ink = inkOf(a)
  let G = null, list = albums, page = 0, pages = [], tab = 'next', opened = null, drag = null, over = null
  const lay = (n, s, w = s.w, h = s.h) => { n.style.width = `${w}px`; n.style.height = `${h}px`; n.style.transform = `translate3d(${(G.W / 2 + s.x - w / 2).toFixed(2)}px,${(G.H / 2 + s.y - h / 2).toFixed(2)}px,${s.z.toFixed(2)}px) scale(${(s.w / w).toFixed(4)})` }

  // ---- albums
  for (const a of albums) {
    const b = el(`<div class="tile"><button class="pick" aria-label="${a.title}, ${a.artist}"><b>${a.title}</b><span>${a.artist}</span></button><button class="go" aria-label="Play ${a.title}">${icon.play}</button></div>`)
    const s = (a.s = { b, x: 0, y: 0, z: -500, w: 100, h: 100, ax: 0, ay: 0, as: 100, layer: a.layer, ink: a.ink, on: 0, hot: 0, slot: null })
    b.onpointerenter = () => (s.over = true); b.onpointerleave = () => (s.over = false)
    const pick = b.firstChild; let moved = false
    pick.onfocus = () => { if (pick.matches(':focus-visible')) s.over = true }; pick.onblur = () => (s.over = false)
    pick.onpointerdown = (e) => {
      if (e.button) return; e.preventDefault(); moved = false; const from = [e.clientX, e.clientY]
      follow((v) => { if (!moved && Math.hypot(v.clientX - from[0], v.clientY - from[1]) < 7) return; moved = true; drag = { a, ...spot(v) }; over = under(a); root.classList.add('held'); again() },
        () => { if (!moved) return; root.classList.remove('held'); drag = null; if (over === 'now') start(a.tracks, a); else if (over === 'side') queue(a); else if (over) [a.s.slot, over.s.slot] = [over.s.slot, a.s.slot]; over = null; dress(); again() })
    }
    pick.onclick = () => { if (moved) { moved = false; return } show(a) }
    b.lastChild.onclick = () => start(a.tracks, a)
    shelf.append(b)
  }
  const spot = (e) => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left - G.W / 2, y: e.clientY - r.top - G.H / 2 } }
  const inside = (s) => s && Math.abs(drag.x - s.x) < s.w / 2 && Math.abs(drag.y - s.y) < s.h / 2
  const under = (a) => (inside(G.now) ? 'now' : inside(G.side) ? 'side' : (pages[page] ?? []).find((o) => o !== a && o.s.slot && inside(place(o.s.slot))) ?? null)

  const sections = [{ name: 'All music', test: () => true }, { name: 'High-res', test: (a) => a.hires }, { name: 'Forgotten', test: (a) => a.daysAgo > 270 }, ...genres.map((g) => ({ name: g, test: (a) => a.genre === g })), ...lists.map((l) => ({ name: l.name, test: (a) => l.tracks.some((t) => t.album === a) }))]
  let filter = sections[0]
  $('.secs').append(...sections.map((f) => { f.b = el(`<button>${f.name}</button>`); f.b.onclick = () => { filter = f; find.value = ''; sift() }; return f.b }))
  function sift() {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q)
    list = albums.filter((a) => filter.test(a) && (!q || hit(a.title) || hit(a.artist) || a.tracks.some((t) => hit(t.title)))).sort((a, b) => a.daysAgo - b.daysAgo)
    for (const f of sections) f.b.ariaCurrent = f === filter
    root.classList.toggle('empty', !list.length); close(true); page = 0; layout()
  }

  // ---- the tiling
  /** Pixels for a set of cells. */
  const place = ({ c, r, cs, rs }) => { const w = cs * G.px - G.gap, h = rs * G.py - G.gap; return { x: G.m + c * G.px + w / 2 - G.W / 2, y: G.m + r * G.py + h / 2 - G.H / 2, z: 0, w, h } }
  /** Where the artwork sits in a block, and which way it melts into clear light. */
  const picture = ({ w, h }, kind) => (kind === 'wide' ? { ax: -w / 2 + h / 2, ay: 0, as: h, fade: 2 } : kind === 'tall' ? { ax: 0, ay: -h / 2 + w / 2, as: w, fade: 1 } : { ax: 0, ay: 0, as: Math.max(w, h), fade: kind === 'big' ? 3 : 0 })
  const kindOf = (s) => (s.cs > s.rs ? 'wide' : s.rs > s.cs ? 'tall' : s.cs > 1 ? 'big' : 'one')
  /** Cuts what's left of the wall into blocks of mixed sizes. */
  function cut(seed) {
    const R = rng(seed * 77 + 13), used = [...G.fixed], out = [], all = []
    for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) all.push([c, r])
    const free = (s) => s.c + s.cs <= G.cols && s.r + s.rs <= G.rows && !used.some((u) => hits(u, s)), room = all.filter(([c, r]) => free({ c, r, cs: 1, rs: 1 })).length, order = shuffled(all, seed + 3)
    const take = (cs, rs, share) => { let n = Math.round((room * share) / (cs * rs)); for (const [c, r] of order) { if (n < 1) break; const s = { c, r, cs, rs }; if (free(s)) { used.push(s); out.push(s); n-- } } }
    take(2, 2, 0.46); take(2, 1, 0.14 + R.range(0, 0.06)); take(1, 2, 0.1); take(1, 1, 1)
    const d = (s) => Math.hypot(s.c + s.cs / 2 - G.fixed[0].c - 2, s.r + s.rs / 2 - G.fixed[0].r - 2)
    return out.sort((a, b) => b.cs * b.rs - a.cs * a.rs || d(a) - d(b))
  }
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, small = W < 640, mid = !small && W < 1150, want = small ? 98 : mid ? 104 : 122, gap = small ? 9 : 12, m = small ? 12 : 28
    const cols = small ? 4 : clamp(Math.round((W - m * 2) / want), 8, 20), rows = Math.max(small ? 7 : 6, Math.round((H - m * 2) / want))
    let N, F, Q
    if (small) { N = { c: 0, r: 0, cs: 4, rs: 2 }; F = { c: 0, r: 2, cs: 4, rs: 1 }; Q = null }
    else if (mid) { N = { c: 0, r: 0, cs: 4, rs: Math.min(5, rows - 3) }; F = { c: 4, r: 0, cs: cols - 4, rs: 2 }; Q = { c: cols - 4, r: rows - 3, cs: 4, rs: 3 } }
    else { const h = Math.min(5, rows - 1); N = { c: Math.floor((cols - 4) / 2), r: rows > 6 ? 1 : 0, cs: 4, rs: h }; F = { c: 0, r: 0, cs: 2, rs: 4 }; Q = { c: cols - 2, r: rows - 4, cs: 2, rs: 4 } }
    G = { W, H, m, gap, cols, rows, small, mid, px: (W - m * 2 + gap) / cols, py: (H - m * 2 + gap) / rows, fixed: [N, F, Q].filter(Boolean) }
    G.now = place(N); Object.assign(G.now, picture(G.now, small ? 'wide' : 'tall'), { z: 18 }); G.find = place(F); G.side = Q && place(Q)
    pages = []; let i = 0, n = 1
    while (i < list.length || !pages.length) { const slots = cut(n++), some = list.slice(i, i + slots.length); [...some].sort((a, b) => b.plays - a.plays).forEach((a, k) => (a.s.slot = slots[k])); pages.push(some); i += slots.length }
    page = clamp(page, 0, pages.length - 1); pages.forEach((p, k) => p.forEach((a) => (a.s.page = k))); const has = new Set(list); for (const a of albums) a.s.in = has.has(a)
    root.classList.toggle('small', small); root.classList.toggle('mid', mid); const S = $('.side'); S.hidden = !Q; if (Q) lay(S, G.side); lay($('.find'), G.find); $('.now').style.setProperty('--art', `${small ? G.now.h * 0.95 : Math.min(G.now.w * 0.8, G.now.h - 186)}px`)
    if (!main) main = { ...pose(G.now) }; if (opened) close(true); dress(); fit(); again()
  }
  /** Tells each face its shape, and the layer buttons where we are. */
  function dress() {
    for (const a of albums) if (a.s.slot) { const at = a.s.spare ?? a.s.slot, p = place(at); a.s.kind = kindOf(at); Object.assign(a.s, { rest: { ...p, ...picture(p, a.s.kind) } }); a.s.b.className = `tile ${a.s.kind}${a === was?.album ? ' live' : ''}` }
    const [a, l, b] = $('.deep').children; a.disabled = page < 1; b.disabled = page > pages.length - 2; l.textContent = pages.length > 1 ? `Layer ${page + 1} of ${pages.length}` : `${list.length} ${list.length === 1 ? 'album' : 'albums'}`
  }
  const dive = (by) => { const to = clamp(page + by, 0, pages.length - 1); if (to === page) return; close(true); page = to; dress(); again() }
  { const [a, , b] = $('.deep').children; a.onclick = () => dive(-1); b.onclick = () => dive(1) }

  // ---- what's playing
  let was, main = null, going = [], from = null, bars = [], tint = STEEL.slice(), arrive = 1, count = -1, beat = 0
  const h1 = $('h1'), [t0, t1] = root.querySelectorAll('.keys time')
  const start = (tracks, a) => { from = a === opened ? pose(op) : a.s.on > 0.1 ? pose(a.s) : null; if (a === opened) close(true); player.play(tracks) }
  const queue = (a) => { player.add(a.tracks); if (G.side) going.push({ ...a.s, to: { ...pose(a.s), x: G.side.x, y: G.side.y, z: -140, w: 60, h: 60, ax: 0, ay: 0, as: 60 }, life: 1, rate: 2.2 }) }
  const fit = () => { h1.style.fontSize = ''; const s = parseFloat(getComputedStyle(h1).fontSize), w = h1.scrollWidth; if (w > h1.clientWidth) h1.style.fontSize = `${Math.max(18, (s * h1.clientWidth) / w)}px` }
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) {
      if (main && was && was.album !== t.album) { going.push({ ...pose(main), fade: G.now.fade, layer: was.album.layer, ink: was.album.ink, to: { ...main, z: -420 }, life: 1, rate: 1.7 }); near(main, from ?? { ...main, z: 330 }, 1); arrive = 0 }
      from = null; was = t; bars = rngBars(t.seed, 120); h1.textContent = t.title; $('.who').textContent = t.artist; $('.rec').textContent = `${t.album.title}, ${t.album.year}, ${t.album.format}`; fit(); count = -1; dress()
    }
    if (count !== player.queue.length) { count = player.queue.length; fill() }
    seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; t0.textContent = time(player.t); t1.textContent = time(t.duration)
    const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play }
    sing(); again()
  }
  function waves(lv) {
    const [c, w, h] = fitted($('.wave canvas')); if (!w) return; const n = Math.min(120, Math.floor(w / 5)), f = player.t / was.duration, step = w / n
    for (let i = 0; i < n; i++) { const u = i / n, done = u < f, v = Math.max(3, bars[Math.floor(u * 120)] * h * (done && player.on ? 0.8 + 0.2 * lv[i % 24] : 0.8)); c.fillStyle = done ? '#ffb057' : '#ffffff66'; c.fillRect(i * step, h - v, step - 2, v) }
  }
  seek.oninput = () => player.seek(seek.value / 1000)
  { const [p, , n] = $('.keys').querySelectorAll('button'); p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }

  // ---- queue and lyrics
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

  // ---- an album, grown in place
  let op = null, opK = 0, hole = null, back
  function show(a) {
    if (opened) close(true)
    const cs = Math.min(4, G.cols), rs = 3, s = a.s.slot, best = []
    for (let r = 0; r + rs <= G.rows; r++) for (let c = 0; c + cs <= G.cols; c++) { const t = { c, r, cs, rs }; if (!G.fixed.some((f) => hits(f, t))) best.push([Math.hypot(c + 2 - s.c - s.cs / 2, r + 1.5 - s.r - s.rs / 2), t]) }
    if (!best.length) best.push([0, { c: G.fixed[0].c, r: G.fixed[0].r, cs, rs }])
    hole = best.sort((p, q) => p[0] - q[0])[0][1]; opened = a; opK = 0; back = a.s.b.firstChild; const at = place(hole); op = { ...pose(a.s), rest: { ...at, ...picture(at, 'wide'), z: 16 } }
    // Whoever got pushed out squeezes into the cells left over.
    const mine = pages[page].filter((o) => o !== a && hits(hole, o.s.slot)), spare = [a, ...mine].flatMap(({ s: { slot: q } }) => Array.from({ length: q.cs * q.rs }, (_, i) => ({ c: q.c + (i % q.cs), r: q.r + Math.floor(i / q.cs), cs: 1, rs: 1 }))).filter((q) => !hits(q, hole))
    mine.forEach((o, i) => (o.s.spare = spare[i])); dress()
    sheet.hidden = false; sheet.style.setProperty('--art', `${G.small ? at.w * 0.42 : at.h * 0.8}px`)
    sheet.innerHTML = `<button class="x" aria-label="Close">${icon.close}</button><h2>${a.title}</h2><p>${a.artist}</p><p>${a.year}, ${a.genre}, ${a.format}</p><div class="acts2"><button>${icon.play}Play</button><button>${icon.add}<span>Queue</span></button></div><div class="tracks"></div>`
    const [x, go, add] = sheet.querySelectorAll('button'); x.onclick = () => close(); go.onclick = () => start(a.tracks, a)
    add.onclick = () => { player.add(a.tracks); add.lastChild.textContent = 'Added'; setTimeout(() => (add.lastChild.textContent = 'Queue'), 1400) }
    sheet.querySelector('.tracks').append(...a.tracks.map((t, i) => { const r = el(`<button class="tr2"><b>${t.title}</b><time>${time(t.duration)}</time></button>`); r.onclick = () => { start(a.tracks, a); if (i) { player.i = i; player.tell() } }; r.classList.toggle('live', t === player.track); return r }))
    x.focus({ preventScroll: true }); again()
  }
  function close(gone) { if (!opened) return; const a = opened; near(a.s, op, 1); a.s.on = 1; opened = hole = op = null; sheet.hidden = true; for (const o of albums) o.s.spare = null; dress(); if (!gone) back?.focus({ preventScroll: true }); again() }
  root.addEventListener('pointerdown', (e) => { if (opened && !e.target.closest('.face,.tile')) close() })

  // ---- moving about
  let look = [0, 0], eye = [0, 0], last = 0, bass = 0, tired = 0
  root.addEventListener('pointermove', (e) => { const b = root.getBoundingClientRect(); look = [(e.clientX - b.left) / b.width - 0.5, (e.clientY - b.top) / b.height - 0.5]; again() })
  root.addEventListener('pointerleave', () => { look = [0, 0]; again() })
  root.addEventListener('wheel', (e) => { if (e.target.closest('.list,.tracks,.small .secs')) return; e.preventDefault(); const n = performance.now(); if (n - tired < 260 || Math.abs(e.deltaY) < 8) return; tired = n; dive(Math.sign(e.deltaY)) }, { passive: false })
  find.oninput = () => { filter = sections[0]; sift() }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (opened) close(); else if (find.value) { find.value = ''; sift() } else find.blur(); return }
    if (e.target.matches('input') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '/') { e.preventDefault(); find.focus() } else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); player.toggle() }
    else if (e.key === 'ArrowRight') player.go(1); else if (e.key === 'ArrowLeft') player.go(-1); else if (e.key === 'ArrowDown' || e.key === 'PageDown') dive(1); else if (e.key === 'ArrowUp' || e.key === 'PageUp') dive(-1)
  })

  // ---- one frame
  function draw(t) {
    if (!G || !was) return
    const dt = clamp(t - last, 0, 0.05), ease = (r) => (power.lite ? 1 : 1 - Math.exp(-dt * r)); last = t
    const lv = levels(24, t); bass = mix(bass, lv[0], 0.3); tint = tint.map((v, i) => mix(v, was.album.ink[i], ease(2.5)))
    // The wall doesn't turn: your eye moves, as it would in front of a real one.
    eye = eye.map((v, i) => mix(v, power.lite ? [0, -G.H * 0.12][i] : [look[0] * G.W * 0.42, -G.H * 0.12 + look[1] * G.H * 0.5][i], ease(5))); space.style.perspectiveOrigin = `${G.W / 2 + eye[0]}px ${G.H / 2 + eye[1]}px`
    const L = []
    for (const a of albums) {
      const s = a.s, held = drag?.a === a, here = s.in && s.page === page && s.slot, pushed = here && hole && hits(hole, s.spare ?? s.slot), next = drag && s.in && s.slot && s.page === page + 1, want = held || (here && !pushed && a !== opened) ? 1 : next ? 0.45 : 0
      if (s.rest) {
        // Each block moves with its own band, so the music spreads outwards from the player.
        const far = Math.hypot(s.rest.x - G.now.x, s.rest.y - G.now.y), lift = power.lite ? 0 : lv[Math.min(23, Math.floor(far / 42))] * 30
        const to = { ...s.rest, z: here ? (pushed ? -260 : lift + (s.over && !drag ? 46 : 0) + (over === a ? -60 : 0)) : s.page > page ? -380 : 420 }
        if (held) { const k = Math.min(1, 120 / s.rest.w), back = 1 - 150 / DEPTH; for (const n of ['w', 'h', 'ax', 'ay', 'as']) to[n] *= k; Object.assign(to, { x: eye[0] + (drag.x - eye[0]) * back, y: eye[1] + (drag.y - eye[1]) * back, z: 150 }) }
        near(s, to, s.on < 0.01 && want ? (power.lite ? 1 : ((s.z = s.page === page && s.z > 200 ? 380 : -480), near(s, { ...to, z: s.z }, 1), 0)) : ease(held ? 18 : 7))
      }
      s.on = mix(s.on, want, ease(want ? 6 : 9)); s.hot = mix(s.hot, (s.over && !drag) || held ? 0.8 : a === was.album ? 0.35 : 0, ease(10)); const vis = s.on > 0.02
      if (vis !== s.vis) { s.vis = vis; s.b.style.visibility = vis ? 'visible' : 'hidden' } if (!vis) continue
      s.b.style.pointerEvents = want === 1 ? '' : 'none'; lay(s.b, s, s.rest.w, s.rest.h); s.b.style.opacity = clamp(s.on * 2.5 - 1.5, 0, 1); L.push({ ...s, fade: s.rest.fade, deep: 120 + s.hot * 60, cut: s.kind === 'one' ? 12 : 18, soft: 0 })
    }
    const still = { ax: 0, ay: 0, as: 60, art: 0, on: 1, body: 1, deep: 110, cut: 18 }; L.push({ ...G.find, ...still, ink: STEEL }); if (G.side) L.push({ ...G.side, ...still, ink: STEEL, hot: over === 'side' ? 0.8 : 0 })
    near(main, { ...G.now, z: G.now.z + bass * 16 }, ease(6)); arrive = power.lite ? 1 : Math.min(1, arrive + dt * 1.7); lay($('.now'), main, G.now.w, G.now.h); $('.now').style.opacity = clamp(arrive * 2 - 1, 0, 1)
    L.push({ ...main, fade: G.now.fade, layer: was.album.layer, ink: was.album.ink, on: 1, hot: over === 'now' ? 0.6 : bass * 0.12, deep: 220, cut: 30, body: 1 })
    for (const g of going) { near(g, g.to, ease(5)); g.life = power.lite ? 0 : g.life - dt * g.rate; L.push({ ...g, on: Math.max(0, g.life), deep: 160 }) } going = going.filter((g) => g.life > 0)
    if (opened) { near(op, op.rest, ease(8)); opK = power.lite ? 1 : Math.min(1, opK + dt * 2.8); lay(sheet, op, op.rest.w, op.rest.h); sheet.style.opacity = clamp(opK * 2 - 1, 0, 1); L.push({ ...op, fade: 2, layer: opened.layer, ink: opened.ink, on: 1, hot: 0.1, deep: 200, cut: 24, body: 1 }) }
    L.sort((a, b) => a.z - b.z); waves(lv); paint({ eye, time: t, bass, tint, list: L })
  }
  let due = false
  function again() { if (power.lite && !due) { due = true; requestAnimationFrame(() => { due = false; draw(performance.now() / 1000) }) } }
  root.style.setProperty('--depth', `${DEPTH}px`); await document.fonts.ready
  was = undefined; sift(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); everyFrame(draw)
}
