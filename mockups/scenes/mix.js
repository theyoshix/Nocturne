// Combined. Loose is the frame, and any pane can hold any of the favourites: Songs, Ridge, Booklet, Browser, Cascade, Wall, Tonight,
// Departures and the player. They share one list and one set of filters, so what you pick in one changes the others.
// Nothing is drawn while it sits still, apart from the song's position twice a second.
import { clamp, el, icon, keys, library, player, room } from './depth.js'
import { follow, gameScene } from '../shared.js'
import { ink, KINDS, LEAST, MAKE } from './mixpanes.js'
import { wheel } from './mixwheel.js'
import './mix.css'

const G = 10, FOOT = 50
// Left, top, right and bottom, as parts of the room. A narrow window shows the first pane, with the second above it when it's a way to pick songs.
const ply = { play: [0, 0.82, 1, 1] }
const SETS = {
  Browser: { tall: { songs: [0, 0.37, 0.67, 0.82], browse: [0, 0, 1, 0.37], board: [0.67, 0.37, 1, 0.82], ...ply }, wide: { songs: [0, 0.4, 0.7, 0.82], browse: [0, 0, 0.7, 0.4], board: [0.7, 0, 1, 0.47], lyrics: [0.7, 0.47, 1, 0.82], ...ply } },
  Booklet: { tall: { booklet: [0, 0, 0.67, 0.82], board: [0.67, 0, 1, 0.46], lyrics: [0.67, 0.46, 1, 0.82], ...ply }, wide: { booklet: [0, 0, 0.5, 0.82], wall: [0.5, 0, 1, 0.45], board: [0.5, 0.45, 0.76, 0.82], lyrics: [0.76, 0.45, 1, 0.82], ...ply } },
  Tonight: { tall: { ridge: [0, 0.35, 1, 0.82], tonight: [0, 0, 1, 0.35], ...ply }, wide: { ridge: [0, 0.39, 0.7, 0.82], tonight: [0, 0, 1, 0.39], board: [0.7, 0.39, 1, 0.82], ...ply } },
  Wall: { tall: { songs: [0, 0.36, 0.67, 0.82], wall: [0, 0, 1, 0.36], tempo: [0.67, 0.36, 1, 0.58], lyrics: [0.67, 0.58, 1, 0.82], ...ply }, wide: { songs: [0, 0.4, 0.7, 0.82], wall: [0, 0, 1, 0.4], tempo: [0.7, 0.4, 1, 0.62], lyrics: [0.7, 0.62, 1, 0.82], ...ply } },
  Cascade: { tall: { songs: [0, 0.38, 1, 0.82], cascade: [0, 0, 1, 0.38], ...ply }, wide: { songs: [0.48, 0, 1, 0.82], cascade: [0, 0, 0.48, 0.82], ...ply } },
}
const LOOKS = {
  light: { name: 'Light', ink: { light: '#8fe6ff', hot: '#eafbff', spark: '#ff9a5c', fill: '#0c3a51', deep: '#071a26' } },
  night: { name: 'Night OS', ink: { spark: '#ffffff', hot: '#ffffff', deep: '#07070c' } },
  term: { name: 'Terminals', ink: { light: '#e2d8c4', hot: '#fffaf0', spark: '#ffb347', fill: '#39362e', deep: '#12130f' } },
}
/** The cover's own colour, made bright enough to read against black. */
const bright = (c) => { const p = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); p.fillStyle = c; p.fillRect(0, 0, 1, 1); let [r, g, b] = p.getImageData(0, 0, 1, 1).data; for (let i = 0; i < 12 && (r * 0.3 + g * 0.59 + b * 0.11) < 150; i++) { r += (255 - r) * 0.14; g += (255 - g) * 0.14; b += (255 - b) * 0.14 } return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}` }

export default async function mix(root) {
  const lib = await library(), P = {}, order = ['genre', 'artist', 'album', 'year', 'bpm'], beat = (t) => clamp(Math.floor(t.bpm / 10) * 10, 60, 140); let set = 'Browser', look = 'light', small = false, narrow = false, top = 10, W = 0, H = 0, big
  const tests = { genre: (v) => (t) => t.album.genre === v, artist: (v) => (t) => t.artist === v, album: (v) => (t) => t.album === v, year: (v) => (t) => t.album.year === v, bpm: (v) => (t) => beat(t) === v }
  // ---- one set of filters for every pane
  const F = {
    pick: {}, beat, pool: (...skip) => { const f = Object.entries(F.pick).filter(([k]) => !skip.includes(k)).map(([k, v]) => tests[k](v)); return lib.all.filter((t) => f.every((x) => x(t))) },
    /** Picks something, or lets it go if it was picked. Earlier picks that would leave nothing to show are dropped. */
    set(k, v, down) { const off = F.pick[k] === v; delete F.pick[k]; if (down) for (const x of ['genre', 'artist', 'album'].slice(['genre', 'artist', 'album'].indexOf(k) + 1)) delete F.pick[x]; if (!off) { F.pick[k] = v; for (const x of ['bpm', 'year', 'album', 'artist', 'genre']) if (x !== k && !F.pool().length) delete F.pick[x] } lib.tests.clear(); for (const [x, y] of Object.entries(F.pick)) lib.tests.set(x, tests[x](y)); lib.build() },
    on: () => order.filter((k) => k in F.pick).map((k) => [k, F.pick[k], k === 'album' ? F.pick[k].title : k === 'bpm' ? `${F.pick[k]} bpm` : String(F.pick[k])]),
  }
  root.append(el('<div class="back"></div>'), el('<canvas class="rays"></canvas>'), el('<div class="area"></div>'), el(`<footer class="foot"><div class="sets" role="group" aria-label="Arrangements">${Object.keys(SETS).map((k) => `<button data-set="${k}">${k}</button>`).join('')}</div><button class="addp" aria-haspopup="menu">+ Pane</button><div class="looks" role="group" aria-label="Look">${Object.entries(LOOKS).map(([k, l]) => `<button data-look="${k}" title="${l.name}" aria-label="Look: ${l.name}"></button>`).join('')}</div><button class="wh">Wheel</button><button class="sm1"></button></footer>`), el('<div class="menu" role="menu" hidden></div>'))
  const $ = (q) => root.querySelector(q), area = $('.area'), menu = $('.menu'), back = $('.back'), vis = () => Object.values(P).filter((p) => p.on)

  // ---- panes
  const hear = (p, ...what) => { for (const w of what) p.view[w]?.() }
  const place = (p) => { p.e.style.left = `${p.x}px`; p.e.style.top = `${p.y}px`; p.e.style.width = `${p.w}px`; p.e.style.height = `${p.h}px` }
  function pane(k) {
    if (P[k]) return P[k]
    const e = el(`<article class="mp" data-p="${k}" aria-label="${KINDS[k]}" hidden><header class="grip"><button class="what" aria-haspopup="menu" title="Put something else here">${KINDS[k]}<i></i></button><span class="here">Drop here to trade places</span><button class="full" aria-label="Fill the window" title="Fill the window">${icon.grow}</button><button class="shut" aria-label="Close ${KINDS[k]}">${icon.close}</button></header><div class="in k-${k}"></div><i class="ex"></i><i class="ey"></i><i class="ec"></i></article>`), p = (P[k] = { k, e, on: false, x: 0, y: 0, w: 0, h: 0 }); area.append(e); p.box = e.querySelector('.in'); p.view = MAKE[k](p.box, { lib, F })
    new ResizeObserver(() => { if (p.on && p.box.offsetWidth) hear(p, 'size') }).observe(p.box)
    e.addEventListener('pointerdown', () => { e.style.zIndex = ++top }, true); e.querySelector('.what').onclick = (v) => { v.stopPropagation(); choose(v.currentTarget, p) }; e.querySelector('.shut').onclick = () => { hide(p); rays() }; e.querySelector('.full').onclick = () => fill(p)
    const g = e.querySelector('.grip'); g.ondblclick = (v) => { if (!v.target.closest('button')) fill(p) }; g.onpointerdown = (v) => carry(v, p); for (const [q, x, y] of [['.ex', 1, 0], ['.ey', 0, 1], ['.ec', 1, 1]]) e.querySelector(q).onpointerdown = (v) => stretch(v, p, x, y)
    return p
  }
  const hide = (p) => { if (big?.p === p) big = null; p.on = false; p.e.hidden = true; p.e.classList.remove('max') }
  const show = (p, r) => { const was = p.on && { x: p.x, y: p.y }, fresh = !p.on; Object.assign(p, r); p.on = true; p.e.hidden = false; place(p); if (fresh) hear(p, 'size', 'fresh', 'track', 'tick'); if (!document.body.classList.contains('lite')) p.e.animate(was ? [{ transform: `translate(${was.x - p.x}px, ${was.y - p.y}px)` }, {}] : [{ opacity: 0 }, {}], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }) }
  const rect = ({ x, y, w, h }) => ({ x, y, w, h })
  function arrange(name = set) {
    set = name; unfill(); const s = SETS[name], a = {}; let want
    if (small) { const w = Math.min(420, W - 24); want = { play: { x: W - w - 14, y: 14, w, h: 172 }, board: { x: W - w - 14, y: 196, w, h: 190 }, lyrics: { x: W - w - 14, y: H - 214, w, h: 200 } } }
    else if (narrow) { const [k, k2] = Object.keys(s.tall), two = ['browse', 'tonight', 'wall', 'cascade'].includes(k2), h = two ? Math.round((H - 196) * 0.42) : 0; want = { ...(two && { [k2]: { x: 8, y: 8, w: W - 16, h } }), [k]: { x: 8, y: two ? h + 16 : 8, w: W - 16, h: H - 188 - (two ? h + 8 : 0) }, play: { x: 8, y: H - 172, w: W - 16, h: 164 } } }
    else { const f = s[W >= 1120 ? 'wide' : 'tall'], M = 14, w = W - M * 2, h = H - M; for (const [k, [l, t, r, b]] of Object.entries(f)) { const x = M + l * w + (l ? G / 2 : 0), y = M + t * h + (t ? G / 2 : 0); a[k] = { x: Math.round(x), y: Math.round(y), w: Math.round(M + r * w - (r < 1 ? G / 2 : 0) - x), h: Math.round(M + b * h - (b < 1 ? G / 2 : 0) - y) } } want = a }
    for (const p of vis()) if (!want[p.k]) hide(p); for (const [k, r] of Object.entries(want)) { const p = pane(k); p.e.style.zIndex = 1; show(p, r) } mark(); rays()
  }
  /** Puts something else in a pane. If it's already on screen, the two trade places. */
  function swap(p, k) { if (p.k === k) return; unfill(); const q = pane(k), r = rect(p); if (q.on) { const o = rect(q); show(q, r); show(p, o) } else { hide(p); show(q, r) } q.e.style.zIndex = ++top; rays(); q.e.querySelector('.what').focus({ preventScroll: true }) }
  const unfill = () => { if (!big) return; const { p, r } = big; big = null; p.e.classList.remove('max'); p.e.querySelector('.full').ariaLabel = 'Fill the window'; show(p, r) }
  function fill(p) { if (big?.p === p) { unfill(); return rays() } unfill(); big = { p, r: rect(p) }; p.e.classList.add('max'); p.e.style.zIndex = ++top; p.e.querySelector('.full').ariaLabel = 'Back to its place'; show(p, { x: 14, y: 14, w: W - 28, h: H - 14 }); rays() }

  /** Moving a pane. It lines up with its neighbours when it's close, and dropping it on another pane's name trades places. */
  function carry(v, p) {
    if (v.button || v.target.closest('button:not(.what)') || narrow || big) return; const s = { x: v.clientX, y: v.clientY }, from = rect(p); let moved, on, raf
    follow((m) => {
      const dx = m.clientX - s.x, dy = m.clientY - s.y; if (!moved && Math.hypot(dx, dy) < 5) return; if (!moved) { moved = true; root.classList.add('moving'); p.e.classList.add('held') }
      let x = clamp(from.x + dx, 80 - p.w, W - 80), y = clamp(from.y + dy, 0, H - 40); const o = area.getBoundingClientRect(), mx = m.clientX - o.left, my = m.clientY - o.top, hit = vis().filter((q) => q !== p && mx >= q.x && mx <= q.x + q.w && my >= q.y && my <= q.y + 34).sort((a, b) => b.e.style.zIndex - a.e.style.zIndex)[0]
      if (hit !== on) { on?.e.classList.remove('hit'); hit?.e.classList.add('hit'); on = hit }
      if (!on) { let bx = 9, by = 9, sx = 0, sy = 0; const X = [14, W - 14], Y = [14, H]; for (const q of vis()) if (q !== p) { X.push(q.x, q.x + q.w, q.x - G, q.x + q.w + G); Y.push(q.y, q.y + q.h, q.y - G, q.y + q.h + G) } for (const e of X) for (const d of [e - x, e - x - p.w]) if (Math.abs(d) < bx) { bx = Math.abs(d); sx = d } for (const e of Y) for (const d of [e - y, e - y - p.h]) if (Math.abs(d) < by) { by = Math.abs(d); sy = d } x += sx; y += sy }
      p.x = Math.round(x); p.y = Math.round(y); raf ??= requestAnimationFrame(() => { raf = null; place(p); rays() })
    }, () => { if (!moved) return; root.classList.remove('moving'); p.e.classList.remove('held'); on?.e.classList.remove('hit'); quiet = true; setTimeout(() => (quiet = false)); if (on) { const o = rect(on); show(on, from); show(p, o) } place(p); rays() })
  }
  let quiet = false
  /** Stretching a pane. Panes that share the edge move with it, so there's never a hole or an overlap between them. */
  function stretch(v, p, ax, ay) {
    if (v.button || narrow || big) return; v.preventDefault(); const s = { x: v.clientX, y: v.clientY }
    const group = (at, len, c, cl) => { const edge = p[at] + p[len], A = new Set([p]), B = new Set(), meet = (a, b) => a[c] < b[c] + b[cl] + G && b[c] < a[c] + a[cl] + G; let n; do { n = A.size + B.size; for (const q of vis()) { if (Math.abs(q[at] - edge - G) < 3 && [...A].some((a) => meet(a, q))) B.add(q); if (Math.abs(q[at] + q[len] - edge) < 3 && B.size && [...B].some((b) => meet(b, q))) A.add(q) } } while (A.size + B.size > n); return { A: [...A].map((q) => [q, rect(q)]), B: [...B].map((q) => [q, rect(q)]), at, len, least: len === 'w' ? 0 : 1, end: len === 'w' ? W - 14 : H } }
    const gs = [ax && group('x', 'w', 'y', 'h'), ay && group('y', 'h', 'x', 'w')].filter(Boolean); let raf; root.classList.add('moving'); p.e.classList.add('held')
    follow((m) => { for (const g of gs) { let d = g.len === 'w' ? m.clientX - s.x : m.clientY - s.y; for (const [q, r] of g.A) d = Math.max(d, LEAST[q.k][g.least] - r[g.len]); if (g.B.length) for (const [q, r] of g.B) d = Math.min(d, r[g.len] - LEAST[q.k][g.least]); else d = Math.min(d, g.end - p[g.at] - g.A[0][1][g.len]); d = Math.round(d); for (const [q, r] of g.A) q[g.len] = r[g.len] + d; for (const [q, r] of g.B) { q[g.at] = r[g.at] + d; q[g.len] = r[g.len] - d } } raf ??= requestAnimationFrame(() => { raf = null; for (const g of gs) for (const [q] of [...g.A, ...g.B]) place(q); rays() }) }, () => { root.classList.remove('moving'); p.e.classList.remove('held') })
  }

  // ---- the list of things a pane can hold
  let at
  const shutMenu = () => { if (menu.hidden) return; menu.hidden = true; at?.setAttribute('aria-expanded', 'false') }
  function choose(btn, p) {
    if (quiet) return; if (!menu.hidden && at === btn) return shutMenu(); at = btn; btn.setAttribute('aria-expanded', 'true')
    menu.replaceChildren(el(`<p>${p ? `Instead of ${KINDS[p.k]}` : 'Add a pane'}</p>`), ...Object.entries(KINDS).filter(([k]) => k !== p?.k).map(([k, n]) => { const on = P[k]?.on, b = el(`<button role="menuitem" ${!p && on ? 'disabled' : ''}>${n}<small>${on ? (p ? 'trade places' : 'on screen') : ''}</small></button>`); b.onclick = () => { shutMenu(); p ? swap(p, k) : add(k) }; return b }))
    menu.hidden = false; const o = root.getBoundingClientRect(), b = btn.getBoundingClientRect(), mh = menu.offsetHeight; menu.style.left = `${clamp(b.left - o.left, 8, root.clientWidth - menu.offsetWidth - 8)}px`; menu.style.top = `${b.bottom - o.top + mh + 8 < root.clientHeight ? b.bottom - o.top + 4 : Math.max(8, b.top - o.top - mh - 4)}px`; menu.querySelector('button:not([disabled])')?.focus({ preventScroll: true })
  }
  /** A new pane takes half of the biggest one, or floats if there's no room to share. */
  function add(k) {
    unfill(); const p = pane(k), L = LEAST[k]; if (narrow) { const m = vis().find((q) => q.k !== 'play'); return m ? swap(m, k) : arrange() }
    const c = small ? [] : vis().sort((a, b) => b.w * b.h - a.w * a.h); let r
    for (const q of c) { const [lw, lh] = LEAST[q.k]; if (q.w - G >= lw + L[0] && (q.w > q.h || q.h - G < lh + L[1])) { const w = Math.max(L[0], Math.min(Math.round((q.w - G) / 2), q.w - G - lw)); r = { x: q.x + q.w - w, y: q.y, w, h: q.h }; show(q, { ...rect(q), w: q.w - w - G }); break } if (q.h - G >= lh + L[1]) { const h = Math.max(L[1], Math.min(Math.round((q.h - G) / 2), q.h - G - lh)); r = { x: q.x, y: q.y + q.h - h, w: q.w, h }; show(q, { ...rect(q), h: q.h - h - G }); break } }
    const w = Math.min(W - 28, Math.max(L[0], 420)), h = Math.min(H - 28, Math.max(L[1], 260)); show(p, r ?? { x: small ? 14 : Math.round((W - w) / 2), y: small ? 14 : Math.round((H - h) / 2), w, h }); p.e.style.zIndex = ++top; rays()
  }
  addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu') && !e.target.closest('[aria-haspopup]')) shutMenu() }, true)
  root.addEventListener('keydown', (e) => { if (!menu.hidden) { const l = [...menu.querySelectorAll('button:not([disabled])')], d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (e.key === 'Escape') { shutMenu(); at.focus() } else if (d) { l[(l.indexOf(document.activeElement) + d + l.length) % l.length].focus(); e.preventDefault() } } else if (e.key === 'Escape' && big) { unfill(); rays() } })

  // ---- looks
  const words = () => { const w = back.querySelector('.wd'); if (w) w.innerHTML = `<div>${`${player.track.title} `.repeat(6)}</div>`.repeat(9) }
  function tint() { const [a, b] = player.track.album.palette; const c = bright(a); root.style.setProperty('--c', c); root.style.setProperty('--d', b); if (look === 'night') Object.assign(ink, LOOKS.night.ink, { light: c, fill: `color-mix(in srgb, ${c} 38%, #07070c)` }) }
  function dress(k = look) { look = k; root.dataset.look = k; Object.assign(ink, LOOKS[k].ink); tint(); back.replaceChildren(small ? el('<canvas></canvas>') : k === 'light' ? room('loft') : k === 'night' ? el('<div class="wd" aria-hidden="true"></div>') : el('<i></i>')); if (small) gameScene(back.firstChild); words(); for (const p of vis()) hear(p, 'skin'); mark(); rays() }
  /** Light from a projector on the floor to the foot of each pane, only seen in the gaps between them. */
  function rays() {
    const cv = $('.rays'); cv.hidden = small || narrow || look !== 'light'; if (cv.hidden) return; const w = root.clientWidth, h = root.clientHeight; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h } const c = cv.getContext('2d'); c.clearRect(0, 0, w, h); const x = w / 2, y = h - FOOT + 2; c.globalCompositeOperation = 'lighter'
    for (const p of vis()) { const e = p.y + p.h, g = c.createLinearGradient(x, y, p.x + p.w / 2, e); g.addColorStop(0, '#8fe6ff'); g.addColorStop(1, '#4fcdf71c'); c.fillStyle = g; c.globalAlpha = p.e.classList.contains('held') ? 0.6 : 0.2; c.beginPath(); c.moveTo(x - 8, y); c.lineTo(p.x + 4, e); c.lineTo(p.x + p.w - 4, e); c.lineTo(x + 8, y); c.fill() }
    c.strokeStyle = '#8fe6ff'; c.lineWidth = 1.8; for (const [r, a] of [[60, 0.9], [84, 0.5], [112, 0.25]]) { c.globalAlpha = a; c.beginPath(); c.ellipse(x, y, r, r * 0.12, 0, 0, 7); c.stroke() }
  }
  const mark = () => { for (const b of root.querySelectorAll('[data-set]')) b.ariaPressed = !small && b.dataset.set === set; for (const b of root.querySelectorAll('[data-look]')) b.ariaPressed = b.dataset.look === look; $('.sm1').textContent = small ? 'Full size' : 'Over a game' }
  const mini = (v) => { small = v; root.classList.toggle('mini', v); dress(); arrange() }
  for (const b of root.querySelectorAll('[data-set]')) b.onclick = () => (small ? ((set = b.dataset.set), mini(false)) : arrange(b.dataset.set)); for (const b of root.querySelectorAll('[data-look]')) b.onclick = () => dress(b.dataset.look); $('.addp').onclick = (e) => choose(e.currentTarget); $('.sm1').onclick = () => mini(!small)
  const W1 = wheel(root, () => ({ looks: Object.entries(LOOKS).map(([k, l]) => ({ name: l.name, sub: 'Look', run: () => dress(k) })), sets: Object.keys(SETS).map((k) => ({ name: k, sub: 'Arrangement', run: () => (small ? ((set = k), mini(false)) : arrange(k)) })), small: { name: small ? 'Full size' : 'Over game', icon: 'small', run: () => mini(!small) } })); $('.wh').onclick = () => W1.show()

  // ---- what every pane listens to
  let was
  const tell = () => { if (!player.track) return; const t = player.track, now = t !== was; was = t; if (now) { tint(); if (look === 'night') { words(); for (const p of vis()) hear(p, 'skin') } } for (const p of vis()) { if (now) hear(p, 'track'); hear(p, 'tick') } }
  player.subs.add(tell); lib.subs.add(() => { for (const p of vis()) hear(p, 'fresh') }); keys(root)
  let sized; const size = () => {
    const w = root.clientWidth, h = root.clientHeight - FOOT; if (!w || h < 200) return; const oldN = narrow, oldB = W >= 1120, kx = w / W, ky = h / H; narrow = w < 640; root.classList.toggle('narrow', narrow); const same = W && narrow === oldN && (w >= 1120) === oldB && !narrow && !small; W = w; H = h
    if (!sized) { sized = true; dress(); arrange(); return } if (small) dress(); if (same) { for (const p of vis()) { for (const [a, l, k] of [['x', 'w', kx], ['y', 'h', ky]]) { const s = Math.round(p[a] * k), e = Math.round((p[a] + p[l]) * k); p[a] = s; p[l] = e - s } place(p) } if (big) { const r = big.r; big.r = { x: Math.round(r.x * kx), y: Math.round(r.y * ky), w: Math.round(r.w * kx), h: Math.round(r.h * ky) } } rays() } else arrange()
  }
  size(); new ResizeObserver(size).observe(root)
}
