// Afterglow. Two things hang in the air and nothing else. Above, the library curves around you and you turn to look at it.
// Below, one ribbon of light runs through time: the song you're in, and the next ones on their way. It's the seek bar and the queue.
import './drift.css'
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { DEPTH, lights } from './drift-light.js'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), css = (c, a = 1) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')} / ${a})`
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), POSE = ['x', 'y', 'z', 'yaw', 's']
const near = (p, to, k) => { for (const n of POSE) p[n] = mix(p[n], to[n], k) }, pose = (s) => Object.fromEntries(POSE.map((n) => [n, s[n]]))
/** An album's strongest colour, lifted so it can glow. */
const inkOf = (a) => { const s = (c) => Math.max(...c) - Math.min(...c), pal = a.palette.map(rgb), c = s(pal[0]) > 0.22 ? pal[0] : pal.reduce((p, q) => (s(q) > s(p) ? q : p)), top = Math.max(...c, 0.2); return c.map((v) => 0.14 + 0.86 * (v / top)) }
const R = 1500, PACE = 3.4 // the panorama's radius, and the ribbon's pixels per second

export default async function drift(root) {
  await fillShelf()
  const lists = playlists(), seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<canvas class="gl"></canvas><div class="space"><div class="sky" aria-label="Library"></div><div class="names"></div><div class="shelf"></div>
      <section class="now" aria-label="Now playing"><h1></h1><p class="who"></p><p class="line"></p><p class="then"></p></section>
      <canvas class="rib"></canvas><div class="ahead"></div><input class="seek" type="range" min="0" max="1000" aria-label="Position"></div>
    <header><input type="search" placeholder="Search" aria-label="Search your music"><div class="secs"></div></header>
    <div class="keys"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div><p class="left"></p>
    <section class="open" aria-label="Album" hidden></section><p class="none">Nothing matches that search.</p>`
  const $ = (q) => root.querySelector(q), space = $('.space'), sky = $('.sky'), shelf = $('.shelf'), find = $('header input'), rib = $('.rib'), sheet = $('.open'), pp = $('.pp'), h1 = $('h1'), seek = $('.seek')
  const paint = await lights($('.gl')); if (!paint) return
  for (const a of albums) a.ink = inkOf(a)
  let G = null, list = albums, pan = 0, goal = 0, speed = 0, opened = null, drag = null, over = null
  const lay = (n, x, y, z, yaw = 0, k = 1) => { n.style.transform = `translate3d(${(G.W / 2 + x).toFixed(1)}px,${(G.H / 2 + y).toFixed(1)}px,${z.toFixed(1)}px) rotateY(${yaw.toFixed(4)}rad) scale(${k.toFixed(4)}) translate(-50%,-50%)` }

  // ---- the library
  for (const a of albums) {
    const b = el(`<div class="tile"><button class="pick" aria-label="${a.title}, ${a.artist}"></button><button class="go" aria-label="Play ${a.title}">${icon.play}</button><b>${a.title}</b><span>${a.artist}</span></div>`)
    const s = (a.s = { b, x: 0, y: 0, z: -700, yaw: 0, s: 120, layer: a.layer, ink: a.ink, on: 0, hot: 0, gone: 1, wob: a.layer * 2.4 })
    b.onpointerenter = () => (s.over = true); b.onpointerleave = () => (s.over = false)
    const pick = b.firstChild; pick.onfocus = () => { if (pick.matches(':focus-visible') && s.at) { s.over = true; goal = clamp(s.at.u, G.lo, G.hi); again() } }; pick.onblur = () => (s.over = false)
    pick.onclick = (e) => { if (!e.detail) show(a, true) } // a real click is handled where the drag is
    b.querySelector('.go').onclick = () => start(a.tracks, a); shelf.append(b)
  }
  const sections = [{ name: 'All', test: () => true }, ...genres.map((g) => ({ name: g, genre: g })), { name: 'High-res', test: (a) => a.hires }, { name: 'Forgotten', test: (a) => a.daysAgo > 270 }, ...lists.map((l) => ({ name: l.name, test: (a) => l.tracks.some((t) => t.album === a) }))]
  let filter = sections[0], groups = []
  // A genre is a direction to face. The others change what's out there.
  $('.secs').append(...sections.map((f) => { f.b = el(`<button>${f.name}</button>`); f.b.onclick = () => { close(); if (f.genre) { if (filter !== sections[0] || find.value) { filter = sections[0]; find.value = ''; sift() } goal = clamp(groups.find((g) => g.name === f.genre).u + G.W * 0.3, G.lo, G.hi); speed = 0; again() } else { filter = f; find.value = ''; sift() } }; return f.b }))
  function sift() {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q)
    list = albums.filter((a) => filter.test(a) && (!q || hit(a.title) || hit(a.artist) || a.tracks.some((t) => hit(t.title)))).sort((a, b) => a.daysAgo - b.daysAgo)
    root.classList.toggle('empty', !list.length); close(); layout(); goal = pan = G.lo
  }

  // ---- where things hang. The middle of the window is 0, 0, 0, in pixels.
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, small = W < 640, art = small ? 104 : clamp(H * 0.2, 130, 190), foot = small ? 56 : 62, tall = small ? 54 : 84, line = H - foot, top = small ? 84 : 58, up = small ? 40 : 12, low = line - tall - art - up - 32
    const want = small ? 116 : 142, few = list.length < 17, rows = few ? 2 : Math.max(2, Math.round((low - top - 46) / want)), cell = (low - top - 46) / rows
    // Each genre is packed on its own patch: favourites take four places, the rest one.
    const sets = few ? [{ name: find.value ? 'Found' : filter.name, l: list }] : genres.map((g) => ({ name: g, l: list.filter((a) => a.genre === g) })).filter((g) => g.l.length); let u = 0; groups = []
    for (const { name, l } of sets) {
      const used = new Set(), fav = new Set([...l].sort((a, b) => b.plays - a.plays).slice(0, Math.max(1, Math.round(l.length / 6)))); let width = 1
      l.forEach((a, i) => { const n = fav.has(a) && rows > 1 ? 2 : 1; for (let k = 0; ; k++) { const c = Math.floor(k / rows), r = (k + (n > 1 ? i : 0)) % rows, cells = [[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]].slice(0, n > 1 ? 4 : 1); if (r + n > rows || cells.some((q) => used.has(q.join()))) continue; for (const q of cells) used.add(q.join()); width = Math.max(width, c + n)
        a.s.at = { u: u + (c + n / 2) * cell, y: top + 46 + (r + n / 2) * cell - H / 2 - 9, s: n * cell - (small ? 26 : 32), n, z: ((a.layer * 37) % 50) - 25 + (n > 1 ? 20 : 0), dy: n > 1 ? 0 : ((a.layer * 53) % 13) - 6 }; break } })
      groups.push({ name, u, width: width * cell, n: l.length }); u += width * cell + cell * 0.55
    }
    const end = u - cell * 0.55, view = W * 0.44
    G = { W, H, small, line: line - H / 2, tall, foot, art, low: low - H / 2, lo: end < view * 2 ? end / 2 : view, hi: end < view * 2 ? end / 2 : end - view, nowX: small ? 24 : Math.round(W * 0.3) }
    const has = new Set(list); for (const a of albums) a.s.in = has.has(a); goal = clamp(goal, G.lo, G.hi); pan = clamp(pan, G.lo, G.hi)
    G.main = { x: G.nowX - W / 2 + (small ? art / 2 - 6 : -art / 2 - 26), y: line - tall - art / 2 - H / 2 - up, z: 30, yaw: small ? 0 : 0.12, s: art }
    $('.names').replaceChildren(...groups.map((g) => (g.b = el(`<h2>${g.name}<span>${g.n}</span></h2>`)))); G.nameY = top + 10 - H / 2
    Object.assign(sky.style, { left: 0, top: `${top}px`, width: `${W}px`, height: `${low - top + 6}px` }); const N = $('.now').style; N.left = `${G.nowX + (small ? art + 6 : 0)}px`; N.top = `${line - tall - art - up}px`; N.width = `${small ? W - art - 40 : W - G.nowX - 260}px`; N.height = `${art}px`
    Object.assign(rib.style, { left: 0, top: `${line - tall}px`, width: `${W}px`, height: `${tall + 16}px` }); Object.assign(seek.style, { left: 0, top: `${line - tall}px`, width: `${W}px`, height: `${tall + 10}px` }); $('.keys').style.bottom = `${foot + tall + (small ? 12 : 34)}px`; $('.left').style.bottom = `${foot + tall + 14}px`; $('.ahead').style.top = `${line + 8}px`
    root.classList.toggle('small', small); if (!main) main = { ...G.main }; fit(); again()
  }

  // ---- what's playing
  let was, main = null, mainGone = 0, from = null, going = [], tint = [0.4, 0.5, 1], shape = new Map(), ahead = 0, aheadGoal = 0, said = ''
  const start = (tracks, a) => { from = a === opened ? pose(op) : a.s.on > 0.1 ? pose(a.s) : null; if (a === opened) close(true); player.play(tracks) }
  const fit = () => { h1.style.fontSize = ''; const s = parseFloat(getComputedStyle(h1).fontSize), w = h1.scrollWidth; if (w > h1.clientWidth) h1.style.fontSize = `${Math.max(20, (s * h1.clientWidth) / w)}px` }
  const barsOf = (t) => { if (!shape.has(t)) shape.set(t, rngBars(t.seed, 400)); return shape.get(t) }
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) {
      if (main && was && was.album !== t.album) { going.push({ ...pose(main), layer: was.album.layer, ink: was.album.ink, gone: 0, on: 1, to: { ...main, x: main.x - 190, z: -60 } }); if (from) { Object.assign(main, from); mainGone = 0 } else { near(main, { ...G.main, x: G.main.x + 150 }, 1); mainGone = 1 } }
      if (was) { ahead = player.queue.includes(was) ? ahead + (player.queue.indexOf(was) < player.i ? -was.duration * PACE * 0.3 : was.duration * 0.3) : 0; aheadGoal = 0 }
      from = null; was = t; h1.textContent = t.title; $('.who').textContent = `${t.artist}, ${t.album.title}, ${t.album.format}`; for (const n of [root, h1, $('.line')]) n.style.setProperty('--ink', css(t.album.ink.map((v) => 0.35 + 0.65 * v))); fit(); said = ''
      if (!power.lite) $('.now').animate([{ opacity: 0, translate: '40px 0' }, { opacity: 1, translate: '0 0' }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' })
    }
    const words = verse(t), wi = Math.min(words.length - 1, Math.floor((player.t / t.duration) * words.length)), w = words[wi]; if (w !== said) { said = w; $('.line').textContent = w; $('.then').textContent = words[wi + 1] ?? ''; if (!power.lite) $('.line').animate([{ opacity: 0 }, { opacity: 1 }], 600) }
    const rest = player.queue.slice(player.i + 1); $('.left').textContent = `${time(player.t)} of ${time(t.duration)}${rest.length ? `, then ${rest.length} more, ${long(total(rest))}` : ''}`
    if (document.activeElement !== seek) seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } again()
  }
  seek.oninput = () => player.seek(seek.value / 1000)
  { const [p, , n] = $('.keys').children; p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }

  // ---- the ribbon. Now is a fixed spot; the music comes to it.
  /** Every song that crosses the window, with where it starts and ends in pixels. */
  function onRibbon() {
    const out = [], q = player.queue, x0 = G.nowX - player.t * PACE - ahead; let x = x0
    for (let i = player.i; i < q.length && x < G.W + 60; i++) { const w = q[i].duration * PACE; if (x + w > -60) out.push({ t: q[i], i, x, w }); x += w + 26 }
    x = x0; for (let i = player.i - 1; i >= 0 && x > -60; i--) { const w = q[i].duration * PACE; x -= w + 26; out.unshift({ t: q[i], i, x, w }) }
    return out
  }
  let tags = new Map(), hoverX = -1, scrub = null
  function ribbon(lv, songs) {
    const [c, w] = fitted(rib), base = G.tall, step = 5; c.globalCompositeOperation = 'lighter'
    for (const { t, x, w: long_, i } of songs) {
      const bars = barsOf(t), ink = t.album.ink, live = i === player.i, n = Math.floor(long_ / step), a = Math.max(0, Math.floor(-x / step)), b = Math.min(n, Math.ceil((w - x) / step)), hot = hoverX >= x && hoverX < x + long_
      for (let k = a; k < b; k++) {
        const px = x + k * step, near_ = Math.exp(-(((px - G.nowX) / 130) ** 2)), done = px < G.nowX + (ahead ? -ahead : 0), v = bars[Math.floor((k / n) * 400)], tall = Math.max(3, v * base * (live ? 0.74 + near_ * 0.22 : 0.52) * (live && player.on && near_ > 0.05 ? 0.8 + 0.35 * lv[k % 24] : 0.92)), dim = clamp(1.05 - Math.abs(px - G.nowX) / (w * 0.95), 0.25, 1), p = live ? (done ? 0.95 : 0.6) : hot ? 0.85 : 0.5
        c.fillStyle = css(ink, p * dim * 0.16); c.fillRect(px - 2.5, base - tall - 3, 8, tall + 6); c.fillStyle = done && live ? css(ink.map((q) => 0.45 + 0.55 * q), p * dim) : css(ink, p * dim); c.fillRect(px, base - tall, 3, tall); c.fillStyle = css(ink, p * dim * 0.2); c.fillRect(px, base + 2, 3, tall * 0.16)
      }
    }
    const g = c.createLinearGradient(0, -4, 0, base + 14); g.addColorStop(0, '#fff0'); g.addColorStop(0.35, '#fff'); g.addColorStop(0.85, '#fff'); g.addColorStop(1, '#fff0'); const nx = G.nowX - ahead; c.fillStyle = g; c.fillRect(nx - 1, 0, 3, base + 14); const r = c.createRadialGradient(nx, base * 0.6, 0, nx, base * 0.6, 46); r.addColorStop(0, css(was.album.ink, 0.5)); r.addColorStop(1, css(was.album.ink, 0)); c.fillStyle = r; c.fillRect(nx - 60, 0, 120, base + 16)
  }
  function labels(songs, L) {
    const keep = new Set()
    for (const s of songs) if (s.i !== player.i) { const size = G.small ? 34 : 42, x = clamp(s.x, 14, s.x + s.w - 200 > 14 ? s.x + s.w - 200 : 14); keep.add(s.t); let n = tags.get(s.t); if (!n) { n = el(`<button aria-label="Play ${s.t.title}"><b>${s.t.title}</b><span>${s.t.artist}, ${time(s.t.duration)}</span></button>`); n.onclick = () => { const i = player.queue.indexOf(s.t); if (i >= 0) player.play(player.queue, i) }; tags.set(s.t, n); $('.ahead').append(n) } const on = clamp((s.x + s.w - 60) / 120, 0, 1); n.style.transform = `translateX(${x + size + 12}px)`; n.style.maxWidth = `${Math.max(60, Math.min(240, s.w - size - 20))}px`; n.style.opacity = on
      L.push({ x: x + size / 2 - G.W / 2, y: G.line + 8 + size / 2, z: 0, yaw: 0, s: size, layer: s.t.album.layer, ink: s.t.album.ink, on: on * 0.9, apart: 0 }) }
    for (const [t, n] of tags) if (!keep.has(t)) { n.remove(); tags.delete(t) }
  }
  const songAt = (x) => onRibbon().find((s) => x >= s.x && x < s.x + s.w)
  seek.onpointermove = (e) => { hoverX = e.clientX; again() }; seek.onpointerleave = () => { hoverX = -1; again() }
  seek.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); scrub = { x: e.clientX, t: player.t, moved: false }; seek.setPointerCapture(e.pointerId) }
  seek.addEventListener('pointermove', (e) => { if (!scrub) return; if (Math.abs(e.clientX - scrub.x) > 5) scrub.moved = true; if (scrub.moved) player.seek(clamp((scrub.t - (e.clientX - scrub.x) / PACE) / was.duration, 0, 0.999)) })
  seek.onpointerup = (e) => { if (scrub && !scrub.moved) { const s = songAt(e.clientX); if (s && s.i === player.i) player.seek((e.clientX - s.x) / s.w); else if (s) player.play(player.queue, s.i); aheadGoal = 0 } scrub = null }

  // ---- an album comes forward and its track list floats out in front
  let op = null, back
  function show(a, keys) {
    close(true); opened = a; op = pose(a.s); back = a.s.b.firstChild; root.classList.add('reading')
    const H = G.low + G.H / 2, s = G.small ? 150 : clamp(H * 0.68, 220, 380), gap = G.small ? 0 : 46, w = G.small ? G.W - 40 : 350, x0 = G.small ? 20 : G.W / 2 - (s + gap + w) / 2; op.to = { x: x0 + s / 2 - G.W / 2, y: (G.small ? 92 + s / 2 : (H + 58) / 2) - G.H / 2, z: 0, yaw: 0, s }
    Object.assign(sheet.style, G.small ? { left: '20px', top: `${92 + s + 14}px`, width: `${w}px`, maxHeight: `${G.H - s - 130}px` } : { left: `${x0 + s + gap}px`, top: `${(H + 58) / 2 - s / 2}px`, width: `${w}px`, maxHeight: `${s + 40}px` })
    sheet.hidden = false; sheet.innerHTML = `<h2>${a.title}</h2><p>${a.artist}</p><p>${a.year}, ${a.genre}, ${a.format}</p><div class="do"><button>${icon.play}Play</button><button>${icon.add}<span>Play next</span></button><button>${icon.close}Close</button></div><div class="tracks"></div>`
    const [go, add, x] = sheet.querySelectorAll('button'); go.onclick = () => start(a.tracks, a); x.onclick = () => close(); add.onclick = () => { next(a); add.lastChild.textContent = 'Added' }
    sheet.querySelector('.tracks').append(...a.tracks.map((t, i) => { const r = el(`<button class="tr" style="--i:${i}"><b>${t.title}</b><time>${time(t.duration)}</time></button>`); r.onclick = () => { start(a.tracks, a); if (i) { player.i = i; player.tell() } }; r.classList.toggle('live', t === player.track); return r })); if (keys) go.focus({ preventScroll: true }); again()
  }
  function close(gone) { if (!opened) return; const a = opened; near(a.s, op, 1); a.s.on = 1; a.s.gone = 0; opened = op = null; sheet.hidden = true; root.classList.remove('reading'); if (!gone) back?.focus({ preventScroll: true }); again() }
  const next = (a) => { player.queue.splice(player.i + 1, 0, ...a.tracks); player.tell() }

  // ---- turning, and pulling an album down
  let look = [0, 0], eye = [0, 0], last = 0, bass = 0, hold = null
  const spot = (e) => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left - G.W / 2, y: e.clientY - r.top - G.H / 2 } }
  root.addEventListener('pointerdown', (e) => {
    if (e.button) return; if (opened && !e.target.closest('.open, button, input')) { close(); return } if (!e.target.closest('.sky, .pick')) return; e.preventDefault(); if (opened) { close(); return }
    const a = albums.find((v) => v.s.b === e.target.closest('.tile')); hold = { x: e.clientX, y: e.clientY, at: goal, a, mode: null, lastX: e.clientX, when: performance.now() }; speed = 0
  })
  addEventListener('pointermove', (e) => {
    if (!hold) return; const dx = e.clientX - hold.x, dy = e.clientY - hold.y
    if (!hold.mode && Math.hypot(dx, dy) > 8) { hold.mode = hold.a && dy > Math.abs(dx) * 1.2 ? 'pull' : 'turn'; root.classList.add('held') }
    if (hold.mode === 'turn') { goal = clamp(hold.at - dx * 1.15, G.lo - 80, G.hi + 80); const n = performance.now(); speed = mix(speed, -(e.clientX - hold.lastX) / Math.max(1, n - hold.when) * 1000, 0.4); hold.lastX = e.clientX; hold.when = n }
    if (hold.mode === 'pull') { drag = { a: hold.a, ...spot(e) }; over = drag.y > G.line - G.tall - 8 ? 'ribbon' : drag.y > G.low + 10 ? 'now' : null } again()
  })
  const letGo = (e) => { if (!hold) return; const h = hold; hold = null; root.classList.remove('held'); if (!h.mode && h.a && e.type === 'pointerup') show(h.a); if (h.mode === 'turn') { goal = clamp(goal + clamp(speed, -2600, 2600) * 0.22, G.lo, G.hi) } if (h.mode === 'pull') { if (over === 'now') start(h.a.tracks, h.a); else if (over === 'ribbon') next(h.a) } drag = null; over = null; again() }
  addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo)
  root.addEventListener('pointermove', (e) => { const p = spot(e); look = [p.x / G.W * 0.1, -p.y / G.H * 0.06]; again() }); root.addEventListener('pointerleave', () => { look = [0, 0]; again() })
  root.addEventListener('wheel', (e) => { if (e.target.closest('.tracks')) return; e.preventDefault(); const d = e.deltaY || e.deltaX; if (e.target.closest('.secs')) $('.secs').scrollLeft += d; else if (e.target.closest('.seek, .ahead')) { const all = total(player.queue.slice(player.i)) * PACE; aheadGoal = clamp(aheadGoal + d * 3, 0, Math.max(0, all - G.W * 0.5)) } else if (!opened) goal = clamp(goal + d * 2.4, G.lo, G.hi); again() }, { passive: false })
  find.oninput = () => { filter = sections[0]; sift() }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (opened) close(); else if (find.value) { find.value = ''; sift() } else find.blur(); return }
    if (e.target.matches('input') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '/') { e.preventDefault(); find.focus() } else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); player.toggle() } else if (e.key === 'ArrowRight') player.go(1); else if (e.key === 'ArrowLeft') player.go(-1)
  })

  // ---- one frame
  let clock = 0, facing
  function draw(t) {
    if (!G || !was) return
    const dt = clamp(t - last, 0, 0.05), ease = (r) => (power.lite ? 1 : 1 - Math.exp(-dt * r)); last = t; const lv = levels(24, t); bass = mix(bass, lv[0], 0.3); tint = tint.map((v, i) => mix(v, was.album.ink[i], ease(2)))
    eye = eye.map((v, i) => mix(v, power.lite ? 0 : look[i], ease(4))); space.style.transform = `rotateX(${eye[1]}rad) rotateY(${eye[0]}rad)`; pan = mix(pan, goal, ease(7)); ahead = mix(ahead, aheadGoal, ease(6)); if (Math.abs(ahead) < 0.3) ahead = 0
    const L = [], wrap = (u) => { const g = (u - pan) / R; return { x: Math.sin(g) * R, z: (1 - Math.cos(g)) * R * 0.8, yaw: -g, off: Math.abs(u - pan) } }
    for (const a of albums) {
      const s = a.s, p = s.at && s.in ? wrap(s.at.u) : null, held = drag?.a === a, seen_ = p && p.off < G.W * 0.62 + 160, want = held || (seen_ && a !== opened) ? 1 : 0
      if (held) near(s, { x: drag.x * 0.88, y: drag.y * 0.88, z: 160, yaw: 0, s: Math.min(s.at.s, 120) }, ease(16))
      else if (p) { const to = { x: p.x, y: s.at.y + s.at.dy + (power.lite ? 0 : Math.sin(t * 0.6 + s.wob) * 3), z: p.z + s.at.z + (s.over && !hold && !opened ? 70 : 0) - (opened ? 260 : 0), yaw: p.yaw, s: s.at.s }; near(s, to, s.on < 0.01 ? 1 : ease(hold?.mode === 'turn' ? 30 : 12)) }
      s.on = mix(s.on, want, ease(7)); s.gone = mix(s.gone, want ? 0 : 1, ease(5)); s.hot = mix(s.hot, (s.over && !hold && !opened) || held ? 1 : 0, ease(10)); const vis = s.on > 0.02 && (seen_ || held || s.on > 0.1)
      if (vis !== s.vis) { s.vis = vis; s.b.style.visibility = vis ? 'visible' : 'hidden' } if (!vis) continue
      const size = s.at?.s ?? s.s; s.b.style.width = `${size}px`; s.b.style.height = `${size}px`; lay(s.b, s.x, s.y, s.z + 16, s.yaw, s.s / size); s.b.style.opacity = opened ? 0 : s.on * clamp(1.25 - s.gone, 0, 1); s.b.className = `tile${s.at?.n > 1 ? ' big' : ''}${a === was.album ? ' live' : ''}`; L.push({ ...s, on: s.on * (opened ? 0.13 : 1), apart: 9 + s.hot * 26 })
    }
    for (const g of groups) { const p = wrap(clamp(pan - G.W * 0.45, g.u, g.u + g.width - 150)), off = p.off < G.W * 0.75; g.b.style.visibility = off ? 'visible' : 'hidden'; g.b.style.transform = `translate3d(${(G.W / 2 + p.x).toFixed(1)}px,${(G.H / 2 + G.nameY * (DEPTH - p.z) / DEPTH).toFixed(1)}px,${p.z.toFixed(1)}px) rotateY(${p.yaw.toFixed(4)}rad) translateY(-50%)`; g.b.style.opacity = opened ? 0.15 : 1 }
    const at = filter !== sections[0] || groups.length < 2 ? null : groups.findLast((g) => g.u <= pan)?.name; if (at !== facing || filter.b.ariaCurrent !== 'true') { facing = at; for (const f of sections) f.b.ariaCurrent = f === filter && (!at || f !== sections[0]) || f.name === at }
    near(main, { ...G.main, s: G.main.s * (1 + bass * 0.025) }, ease(6)); mainGone = mix(mainGone, 0, ease(3)); L.push({ ...main, layer: was.album.layer, ink: was.album.ink, on: 1, gone: mainGone, hot: over === 'now' ? 1 : 0.25 + bass * 0.4, apart: 13 })
    for (const g of going) { near(g, g.to, ease(3)); g.gone = power.lite ? 1 : g.gone + dt * 1.3; g.on = 1 - g.gone * 0.6; L.push(g) } going = going.filter((g) => g.gone < 1)
    if (opened) { near(op, op.to, ease(8)); L.push({ ...op, z: op.z + 400, layer: opened.layer, ink: opened.ink, on: 1, hot: 0.35, apart: 20, lift: 1 }) }
    const songs = onRibbon(); ribbon(lv, songs); labels(songs, L); rib.classList.toggle('over', over === 'ribbon')
    L.sort((a, b) => a.z - b.z); for (const s of L) if (s.lift) s.z -= 400; paint({ yaw: eye[0], tilt: eye[1], time: t, bass, tint, line: G.line - G.tall * 0.4, list: L })
  }
  let due = false
  function again() { if (power.lite && !due) { due = true; requestAnimationFrame(() => { due = false; draw(performance.now() / 1000) }) } }
  root.style.setProperty('--depth', `${DEPTH}px`); await document.fonts.ready
  layout(); sift(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); everyFrame(draw)
}
