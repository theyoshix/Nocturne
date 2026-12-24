// An interface made of light. Nothing has a panel, an edge or a backing: it is
// either glowing or it isn't there. It all hangs in one space that turns together.
import './holo.css'
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, follow, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { DEPTH, projector } from './light.js'

const COOL = [0.55, 0.88, 1], LIVE = [1, 0.62, 0.2]
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v))
/** What an album is made into, by genre: globe, record, ring, crystal, block, twist or landscape (light.js). */
const SOLID = { Ambient: 1, Jazz: 2, Electronic: 3, Classical: 4, Techno: 5, Indie: 6, Synthwave: 7 }
const solid = (a) => SOLID[a.genre] ?? 1

export default async function holo(root) {
  await fillShelf()
  const lists = playlists(), seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<canvas></canvas><div class="space">
    <header><b>Nocturne</b><input type="search" placeholder="Search" aria-label="Search your music"><button class="flat" aria-pressed="false">Cover</button><button class="wide" aria-pressed="false">Library</button></header>
    <nav class="wing l" aria-label="Library"></nav>
    <button class="core" aria-label="Turn the hologram by dragging it"></button>
    <div class="name"><h1></h1><p class="who"></p><p class="rec"></p></div>
    <input class="seek" type="range" min="0" max="1000" aria-label="Position"><time class="t0"></time><time class="t1"></time>
    <div class="keys"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div>
    <div class="shelf" aria-label="Albums"></div><input class="slide" type="range" min="0" step="0.01" aria-label="Browse albums">
    <aside class="wing r"><div class="tabs" role="tablist"><button role="tab" data-tab="next">Up next</button><button role="tab" data-tab="album">Album</button><button role="tab" data-tab="words">Lyrics</button></div><div class="pane"></div></aside></div>`
  const $ = (q) => root.querySelector(q), space = $('.space'), pane = $('.pane'), find = $('header input'), slide = $('.slide'), seek = $('.seek'), shelf = $('.shelf'), h1 = $('h1')
  const throwLight = await projector($('canvas'))
  if (!throwLight) return

  // ---- albums on the shelf
  let filter, list = albums, big = false, G = {}, scroll = 0, goal = 0, tab = 'next', chosen = player.track.album
  for (const a of albums) {
    const b = el(`<div class="alb"><button class="pick" aria-label="${a.title}, ${a.artist}"><b>${a.title}</b><span>${a.artist}</span></button><button class="go" aria-label="Play ${a.title}">${icon.play}</button></div>`)
    a.h = { b, on: 0, hot: 0, x: 0, y: 300, z: -500, over: false }
    b.onpointerenter = () => (a.h.over = true); b.onpointerleave = () => (a.h.over = false)
    b.firstChild.onfocus = () => { if (!b.firstChild.matches(':focus-visible')) return; a.h.over = true; const c = Math.floor(list.indexOf(a) / G.rows); if (c < goal || c > goal + G.seen - 1) goal = clamp(c - 1, 0, G.end) }
    b.firstChild.onblur = () => (a.h.over = false)
    b.firstChild.onclick = () => { chosen = a; tab = 'album'; side() }
    b.firstChild.ondblclick = b.lastChild.onclick = () => player.play(a.tracks)
    shelf.append(b)
  }
  const sections = [{ name: 'All music', test: () => true }, { name: 'High-res', test: (a) => a.hires }, { name: 'Forgotten', test: (a) => a.daysAgo > 270 }, null, ...genres.map((g) => ({ name: g, test: (a) => a.genre === g })), null, ...lists.map((l) => ({ name: l.name, test: (a) => l.tracks.some((t) => t.album === a), tracks: l.tracks }))]
  filter = sections[0]
  $('.l').append(...sections.map((f) => { if (!f) return el('<i></i>'); f.b = el(`<button>${f.name}<span>${albums.filter(f.test).length}</span></button>`); f.b.onclick = () => { filter = f; find.value = ''; sift() }; f.b.ondblclick = () => player.play(f.tracks ?? shuffled(albums.filter(f.test).flatMap((a) => a.tracks), 3)); return f.b }))
  function sift() {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q)
    list = albums.filter((a) => filter.test(a) && (!q || hit(a.title) || hit(a.artist) || a.tracks.some((t) => hit(t.title)))).sort((a, b) => a.daysAgo - b.daysAgo)
    for (const f of sections) if (f) f.b.ariaCurrent = f === filter
    root.classList.toggle('empty', !list.length); goal = 0; layout()
  }

  // ---- where everything hangs. The middle of the window is 0, 0, 0, in pixels.
  const put = (n, x, y, w, h, z = 0, more = '') => { Object.assign(n.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: h === null ? '' : `${h}px`, transform: `translateZ(${z}px)${more}` }) }
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, small = W < 700, l = small ? 0 : W < 1100 ? 138 : 200, r = small ? 0 : W < 1100 ? 226 : 310, top = small ? 104 : 62
    const cw = W - l - r, cx = l + cw / 2 - W / 2
    const S = big ? Math.min(190, H * 0.24) : clamp(H - top - 404, 190, cw * 0.94), wish = clamp(cw / (big ? 6 : 5.4), 92, 128)
    const core = big ? { x: cx - cw / 2 + S * 0.68, y: top + S * 0.52 - H / 2 } : { x: cx, y: top + S * 0.5 - H / 2 }
    const ring = big ? { y: top + S + 40, rx: cw * 0.44, rz: 50 } : { y: top + S + 84, rx: Math.min(cw * 0.45, 470), rz: 130 }
    const y0 = ring.y + (big ? 74 : 120 + clamp((H - ring.y - 330) * 0.4, 0, 60)), room = H - y0 - 30, rows = Math.max(1, big ? Math.round(room / (wish + 48)) : Math.floor(room / (wish + 44))), cell = Math.min(wish, room / rows - 48), rowH = room / rows > cell + 90 ? cell + 60 : room / rows, pitch = Math.max(cell + 16, wish)
    G = { W, H, cx, cw, S, core, ring: { ...ring, x: cx, y: ring.y - H / 2 }, cell, pitch, rows, rowH, y0: y0 + cell / 2 - H / 2, seen: Math.max(1, Math.floor((cw * 0.9) / pitch)), small }
    G.end = Math.max(0, Math.ceil(list.length / rows) - G.seen); goal = clamp(goal, 0, G.end); slide.max = G.end; slide.style.visibility = G.end ? '' : 'hidden'
    put($('header'), 0, 0, W, null)
    put($('.l'), small ? 0 : -8, small ? 54 : top - 8, small ? W : l + 24, small ? 40 : H - top - 30, 0, small ? '' : ' rotateY(20deg)')
    put($('.r'), W - r - 14, top + 6, r, H - top - 24, 0, ' rotateY(-17deg)')
    put($('.core'), W / 2 + core.x - S / 2, H / 2 + core.y - S / 2, S, S)
    const nx = big ? l + S * 1.36 : l, nw = big ? cw - S * 1.38 : cw
    put($('.name'), nx, big ? top + S * 0.2 : top + S * 0.77, nw, null, big ? 30 : 110); root.classList.toggle('big', big)
    const rw = ring.rx * 2, front = ring.rz * (big ? 0.2 : 0.34)
    put(seek, W / 2 + cx - ring.rx, ring.y - 34, rw, 46 + front, 60)
    put($('.t0'), W / 2 + cx - ring.rx - 2, ring.y + front * 0.6 + 8, 60, null, 40); put($('.t1'), W / 2 + cx + ring.rx - 58, ring.y + front * 0.6 + 8, 60, null, 40)
    put($('.keys'), W / 2 + cx - 90, ring.y + front + 14, 180, null, 90)
    put(slide, l + cw * 0.2, H - 19, cw * 0.6, 18)
    fit()
    for (const [i, a] of list.entries()) { a.h.col = Math.floor(i / rows); a.h.row = i % rows }
    const inList = new Set(list); for (const a of albums) a.h.in = inList.has(a)
    root.classList.toggle('small', small); again()
  }
  function fit() {
    h1.style.fontSize = ''
    const room = h1.clientWidth, one = h1.firstChild; if (!one) return
    const s = parseFloat(getComputedStyle(h1).fontSize), w = one.offsetWidth
    if (w > room * 0.98) h1.style.fontSize = `${Math.max(24, (s * room * 0.98) / w)}px`
  }

  // ---- what's playing
  let was, old = player.track.album.layer, now = old, change = 1, bars = [], tint = COOL.slice(), aim = COOL, count
  const pp = $('.pp')
  const tell = () => {
    const t = player.track
    if (t !== was) {
      if (was) { old = was.album.layer; change = 0 }
      now = t.album.layer; was = t; if (shape[1] !== form()) remake(); bars = rngBars(t.seed, 132)
      const pal = t.album.palette.map(rgb); const strong = (c) => Math.max(...c) - Math.min(...c); aim = strong(pal[0]) > 0.22 ? pal[0] : pal.reduce((a, b) => (strong(b) > strong(a) ? b : a)); const top = Math.max(...aim, 0.2); aim = aim.map((v) => 0.06 + 0.94 * (v / top))
      // Light has no thickness, so a few faint copies further back give the letters depth.
      h1.innerHTML = `<span></span>${'<span aria-hidden="true"></span>'.repeat(4)}`; for (const s of h1.children) s.textContent = t.title
      $('.who').textContent = t.artist; $('.rec').textContent = `${t.album.title}, ${t.album.year}`; fit()
      if (!power.lite) $('.name').animate([{ opacity: 0, filter: 'blur(14px)' }, { opacity: 1, filter: 'none' }], { duration: 1000, delay: 250, fill: 'backwards', easing: 'ease-out' })
      count = -1
    }
    if (count !== player.queue.length) { count = player.queue.length; if (tab !== 'album') side(); else lit() }
    seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`
    $('.t0').textContent = time(player.t); $('.t1').textContent = time(t.duration)
    const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } root.classList.toggle('on', player.on)
    sing(); again()
  }
  seek.oninput = () => player.seek(seek.value / 1000)
  const [prev, , next] = $('.keys').children
  prev.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); next.onclick = () => player.go(1)

  // ---- the right wing
  const line = (t, play, extra) => { const r = el(`<button class="tr">${extra}<b>${t.title}</b><time>${time(t.duration)}</time><span>${t.artist}</span></button>`); r.track = t; r.onclick = play; return r }
  function side() {
    for (const b of root.querySelectorAll('[data-tab]')) b.ariaSelected = b.dataset.tab === tab
    pane.className = `pane ${tab}`; pane.scrollTop = 0
    if (tab === 'next') { const rest = player.queue.slice(player.i + 1); pane.replaceChildren(el(`<p>${rest.length ? `${rest.length} tracks, ${long(total(rest))}` : 'The queue ends after this track.'}</p>`), ...rest.map((t, k) => line(t, () => player.play(player.queue, player.i + 1 + k), ''))) }
    else if (tab === 'album') {
      const a = chosen, head = el(`<div class="about"><h2>${a.title}</h2><p>${a.artist}</p><p>${a.year}, ${a.genre}, ${a.format}</p><div><button>${icon.play}Play</button><button>${icon.add}<span>Queue</span></button></div></div>`), [go, add] = head.querySelectorAll('button')
      go.onclick = () => player.play(a.tracks); add.onclick = () => { player.add(a.tracks); add.lastChild.textContent = 'Added'; setTimeout(() => (add.lastChild.textContent = 'Queue'), 1400) }
      pane.replaceChildren(head, ...a.tracks.map((t, i) => line(t, () => player.play(a.tracks, i), '')))
    } else pane.replaceChildren(...verse(player.track).map((w) => el(`<p>${w}</p>`)))
    sung = -1; lit(); sing()
  }
  const lit = () => { for (const r of root.querySelectorAll('.tr')) r.classList.toggle('live', r.track === player.track); for (const a of albums) a.h.b.classList.toggle('live', a === player.track.album) }
  let sung = -1
  const sing = () => { if (tab !== 'words') return; const k = Math.min(pane.children.length - 1, Math.floor((player.t / player.track.duration) * pane.children.length)); if (k === sung) return; sung = k; [...pane.children].forEach((p, i) => p.classList.toggle('on', i === k)); const p = pane.children[k]; pane.scrollTo({ top: p.offsetTop - pane.clientHeight * 0.4, behavior: power.lite ? 'auto' : 'smooth' }) }
  for (const b of root.querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; side() }

  // ---- turning things
  let look = [0, 0], eye = [0, 0], own = [0, 0], held = false, shape = [1, 1, 1], bass = 0, last = 0, spin = 0, kS = null
  root.addEventListener('pointermove', (e) => { const b = root.getBoundingClientRect(); look = [((e.clientX - b.left) / b.width - 0.5) * 0.11, -((e.clientY - b.top) / b.height - 0.5) * 0.07]; again() })
  root.addEventListener('pointerleave', () => { look = [0, 0] })
  $('.core').onpointerdown = (e) => { held = true; const [x, y] = [e.clientX, e.clientY], [a, b] = own; follow((v) => { own = [a + (v.clientX - x) / 170, clamp(b - (v.clientY - y) / 220, -1, 1)]; again() }, () => (held = false)) }
  $('.core').onkeydown = (e) => { const d = { ArrowLeft: -0.3, ArrowRight: 0.3 }[e.key]; if (d) { e.stopPropagation(); own[0] += d } }
  const flat = $('.flat'), form = () => (flat.ariaPressed === 'true' ? 0 : solid(player.track.album))
  const remake = () => { shape = [shape[1], form(), 0]; again() }
  flat.onclick = () => { flat.ariaPressed = flat.ariaPressed !== 'true'; remake() }
  root.addEventListener('wheel', (e) => { if (e.target.closest('.wing')) return; e.preventDefault(); goal = clamp(Math.round(goal) + Math.sign(e.deltaY || e.deltaX) * (e.shiftKey ? G.seen : 1), 0, G.end); again() }, { passive: false })
  slide.oninput = () => { goal = +slide.value; again() }
  const wide = $('.wide'), grow = (v) => { big = v; wide.ariaPressed = v; goal = 0; layout() }
  wide.onclick = () => grow(!big)
  find.oninput = () => { if (find.value && !big) { big = true; wide.ariaPressed = true } sift() }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (find.value) { find.value = ''; sift() } else if (big) grow(false); find.blur(); return }
    if (e.target.matches('input') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '/') { e.preventDefault(); find.focus() } else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); player.toggle() }
    else if (e.key === 'ArrowRight') player.go(1); else if (e.key === 'ArrowLeft') player.go(-1); else if (e.key === 'l') grow(!big)
  })

  // ---- one frame of light
  const dust = rngBars(9, 540)
  function draw(t) {
    if (!G.W || !was) return
    const dt = clamp(t - last, 0, 0.05), ease = (r) => (power.lite ? 1 : 1 - Math.exp(-dt * r)); last = t
    eye = eye.map((v, i) => mix(v, power.lite ? 0 : look[i], ease(4))); if (!held) own = own.map((v) => mix(v, Math.round(v / 6.2832) * 6.2832, ease(1.6)))
    change = power.lite ? 1 : Math.min(1, change + dt / 1.5); shape[2] = power.lite ? 1 : Math.min(1, shape[2] + dt * 1.5); spin += dt * (player.on ? 0.5 : 0.08)
    const lv = levels(24, t); bass = mix(bass, lv[0], 0.3); tint = tint.map((v, i) => mix(v, aim[i], ease(2.5)))
    kS = kS ? { x: mix(kS.x, G.core.x, ease(5)), y: mix(kS.y, G.core.y, ease(5)), S: mix(kS.S, G.S, ease(5)), ry: mix(kS.ry, G.ring.y, ease(5)), rx: mix(kS.rx, G.ring.rx, ease(5)), rz: mix(kS.rz, G.ring.rz, ease(5)) } : { x: G.core.x, y: G.core.y, S: G.S, ry: G.ring.y, rx: G.ring.rx, rz: G.ring.rz }
    scroll = mix(scroll, goal, ease(9)); if (document.activeElement !== slide) slide.value = scroll
    space.style.transform = `rotateX(${eye[1]}rad) rotateY(${eye[0]}rad)`

    const main = [kS.x, kS.y, 0, kS.S, own[0] + Math.sin(t * 0.32) * 0.16, own[1] + 0.05, old, now, 0.6, change, 1, 1, shape[0], shape[1], shape[2] * shape[2] * (3 - 2 * shape[2]), spin]
    const small = [], th = [], add = (x0, y0, z0, x1, y1, z1, w, c, k) => th.push(x0, y0, z0, w, x1, y1, z1, 0, c[0] * k, c[1] * k, c[2] * k, 0)
    for (const a of albums) {
      const h = a.h, x = (h.col - scroll - (G.seen - 1) / 2) * G.pitch, ax = Math.abs(x), edge = clamp((G.seen * G.pitch / 2 + 6 - ax) / (G.pitch * 0.5), 0, 1), want = h.in ? edge : 0
      if (h.in) { const y = G.y0 + h.row * G.rowH, z = (x * x) / 4200; if (h.on < 0.01 && !want) Object.assign(h, { x: G.cx + x, y, z }); else { h.x = mix(h.x, G.cx + x, ease(9)); h.y = mix(h.y, y, ease(7)); h.z = mix(h.z, z, ease(7)) } }
      h.on = mix(h.on, want, ease(7)); h.hot = mix(h.hot, h.over ? 1 : 0, ease(10))
      const vis = h.on > 0.03; if (vis !== h.vis) { h.vis = vis; h.b.style.visibility = vis ? 'visible' : 'hidden' }
      if (!vis) continue
      const yaw = -(h.x - G.cx) / 1250, live = a === was.album
      h.b.style.cssText += `;width:${G.cell}px;height:${G.cell + 42}px;opacity:${h.on.toFixed(3)};transform:translate3d(${(G.W / 2 + h.x - G.cell / 2).toFixed(1)}px,${(G.H / 2 + h.y - G.cell / 2).toFixed(1)}px,${h.z.toFixed(1)}px) rotateY(${yaw.toFixed(4)}rad)`
      small.push(h.x, h.y - h.hot * 12, h.z + h.hot * 50, G.cell * (1.02 + h.hot * 0.04), yaw + h.hot * Math.sin(t * 1.4) * 0.3, 0, a.layer, a.layer, h.on * (0.78 + h.hot * 0.1), 1, 1, 0, solid(a), 0, h.hot * h.hot * (3 - 2 * h.hot), spin * 0.8 + a.layer * 1.7)
    }

    const { ry, rx, rz } = kS, sink = big ? 0.2 : 0.34, foot = kS.y + kS.S * 0.42, ex = big ? kS.x : G.cx, ey = big ? kS.y + kS.S * 0.66 : ry, er = big ? kS.S * 1.6 : rx, f = player.t / was.duration
    const hoop = (x, y, a, b, w, c, s, from = 0, to = 6.2832, n = 72) => { for (let i = 0; i < n; i++) { const p = [i, i + 1].map((j) => from + ((to - from) * j) / n), P = p.map((g) => [x + Math.cos(g) * a, y + Math.sin(g) * b * sink, Math.sin(g) * b]); add(...P[0], ...P[1], w, c, s) } }
    hoop(G.cx, ry, rx * 1.02, rz * 1.02, 3, COOL, 0.3, Math.PI, Math.PI * 2); hoop(ex, ey, er * 0.2, er * 0.055, 4, tint, 0.5); hoop(ex, ey, er * 0.12, er * 0.033, 9, tint, 0.3 + bass * 0.3); hoop(ex, ey, er * 0.27, er * 0.074, 2.5, COOL, 0.25, spin, spin + 4)
    add(ex, ey, 0, ex, ey, 0, er * 0.5, tint, 0.25)
    // Light climbing from the projector to the album.
    for (let i = 0; i < 22; i++) { const g = (i / 22) * 6.2832 + spin * 0.4, k = 0.5 + 0.5 * Math.sin(i * 5.1 + t * 0.9); add(ex + Math.cos(g) * er * 0.12, ey + Math.sin(g) * er * 0.033 * sink, Math.sin(g) * er * 0.033, kS.x + Math.cos(g) * kS.S * 0.3, foot, Math.sin(g) * kS.S * 0.3, 7, tint, 0.03 + 0.07 * k) }
    // The track itself, standing along the front of the ring.
    const n = bars.length, tall = big ? 24 : 40
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = u * 2 - 1, z = Math.sqrt(1 - x * x) * rz, y = ry + z * sink, done = u < f, v = bars[i] * tall * (done && player.on ? 0.86 + 0.3 * lv[i % 24] : 0.86) + 2, near = Math.max(0, 1 - Math.abs(u - f) * n * 0.35)
      add(G.cx + x * rx, y, z, G.cx + x * rx, y - v, z, 3 + near * 3, done ? tint : COOL, done ? 0.95 + near : 0.2) }
    { const x = f * 2 - 1, z = Math.sqrt(Math.max(0, 1 - x * x)) * rz, y = ry + z * sink; add(G.cx + x * rx, y + 6, z, G.cx + x * rx, y - tall - 12, z, 5, LIVE, 1.3); add(G.cx + x * rx, y, z, G.cx + x * rx, y, z, 34, LIVE, 0.6) }
    for (let i = 0; i < 180; i++) { const a = dust[i], b = dust[i + 180], c = dust[i + 360], y = ((((b * 7 + i * 0.137 - t * 0.012 * (0.5 + a)) % 1) + 1) % 1 - 0.5) * G.H, x = (((i * 0.6180 + c) % 1) - 0.5) * G.W + Math.sin(t * 0.2 + i) * 14, k = Math.exp(-(((x - G.cx) / (G.S * 0.7)) ** 2)); add(x, y, (a - 0.5) * 500, x, y, (a - 0.5) * 500, 2.2 + b * 2.4, k > 0.2 ? tint : COOL, 0.12 + 0.5 * k * a) }
    throwLight({ yaw: eye[0], tilt: eye[1], time: t, bass, core: [kS.x, kS.y], reach: Math.max(kS.S * 1.25, 260), tint, clouds: [[G.S > 300 ? 190 : 150, main], [56, small]], threads: th })
  }
  let due = false
  function again() { if (power.lite && !due) { due = true; requestAnimationFrame(() => { due = false; draw(performance.now() / 1000) }) } }
  await document.fonts.ready
  sift(); side(); player.subs.add(tell); tell(); layout(); scroll = goal
  new ResizeObserver(layout).observe(root); everyFrame(draw)
}
