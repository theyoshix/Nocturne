// One wall holding everything. Zoom in and it becomes genres, artists, albums, then tracks.
import './zoom.css'
import { albums, dock, el, everyFrame, fillShelf, fitted, follow, genres, icon, levels, player, power, shuffled, squarify, time } from '../shared.js'
import { paletteFrom } from '/src/lib/palette.ts'
import { hash, rng } from '/src/lib/random.ts'

const T = 48
export default async (root) => {
  await fillShelf()
  root.innerHTML = `<div class="sky"><canvas tabindex="0" aria-label="The wall. Scroll to zoom, drag to move, click to go closer. Arrow keys move, plus and minus zoom."></canvas>
    <nav class="path" aria-label="Where you are"></nav>
    <div class="seek2"><input type="search" placeholder="Fly to an artist or album" aria-label="Fly to an artist or album"><div class="hits" hidden></div></div>
    <div class="lens" role="group" aria-label="Light up"><span>Light up</span>${[['', 'Everything'], ['dust', 'Forgotten'], ['love', 'Most played'], ['hi', 'High-res']].map(([k, n]) => `<button data-l="${k}">${n}</button>`).join('')}</div>
    <div class="zb"><button data-z="in" aria-label="Zoom in">${icon.add}</button><button data-z="out" aria-label="Zoom out"><svg viewBox="0 0 24 24"><path d="M3 10h18v4H3z"/></svg></button><button data-z="home">Show it all</button><button data-z="now">What's playing</button></div></div>`
  root.append(dock(root))
  const $ = (s) => root.querySelector(s), cv = $('canvas')

  // ---- a much bigger made-up library, with covers recoloured from the first one
  const base = await Promise.all(albums.map((a) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = a.coverUrl })))
  const r = rng(2077), A = ['Neon', 'Dead', 'Paper', 'Lunar', 'Acid', 'Soft', 'Iron', 'Lost', 'Royal', 'Tiny', 'Black', 'Slow', 'Twin', 'Plastic', 'Holy', 'Cold', 'Magnetic', 'Second'], B = ['Choir', 'Dogs', 'Harbour', 'Machine', 'Sisters', 'Weather', 'Union', 'Hotel', 'Teeth', 'Garden', 'Saints', 'Motor', 'Parade', 'Widow', 'Orchestra', 'Satellites', 'Kids', 'Museum'], C = ['Nights', 'Volume Two', 'Afterglow', 'Undertow', 'Exit Music', 'Low Ceiling', 'Rooftops', 'Mercury', 'Slow Burn', 'Ceremony', 'Tunnel', 'Hours', 'Basement', 'Daylight', 'Fever', 'Blackout', 'Pressure', 'Gravity', 'Vapour', 'Signals']
  const all = albums.map((a, i) => ({ a, src: i, hue: 0 })), used = new Set()
  while (all.length < 1500) {
    let who; do who = `${r.pick(A)} ${r.pick(B)}`; while (used.has(who)); used.add(who)
    const genre = r.pick(genres), n = r.int(3, 15), titles = shuffled(C, r.int(1, 1e6))
    for (let k = 0; k < n; k++) {
      const src = r.int(0, albums.length - 1), id = `far-${all.length}`, from = albums[src], o = { src, hue: r.int(1, 11) * 30 }
      const a = { id, title: titles[k], artist: who, genre, year: r.int(1998, 2026), plays: r.int(0, 70), daysAgo: r.int(0, 420), hires: r.next() < 0.4 }
      a.format = a.hires ? 'FLAC 24/96' : 'FLAC 16/44'
      a.tracks = from.tracks.map((t, i) => ({ ...t, id: `${id}/${i}`, artist: who, album: a, seed: hash(id + i) }))
      // Only made when something asks for them.
      Object.defineProperty(a, 'coverUrl', { get: () => (o.url ??= large(o).toDataURL('image/jpeg', 0.9)) })
      Object.defineProperty(a, 'palette', { get: () => (o.pal ??= paletteFrom(large(o))) })
      o.a = a; all.push(o)
    }
  }
  const paint = (c, o, x, y, s) => { c.filter = o.hue ? `hue-rotate(${o.hue}deg)` : 'none'; c.drawImage(base[o.src], x, y, s, s) }
  const large = (o) => { if (!o.big) { o.big = document.createElement('canvas'); o.big.width = o.big.height = 480; paint(o.big.getContext('2d'), o, 0, 0, 480); big.push(o); if (big.length > 260) big.shift().big = null } return o.big }
  const big = [], sheet = document.createElement('canvas'), per = 40
  sheet.width = per * T; sheet.height = Math.ceil(all.length / per) * T
  { const c = sheet.getContext('2d'); c.imageSmoothingQuality = 'high'; all.forEach((o, i) => { o.tx = (i % per) * T; o.ty = Math.floor(i / per) * T; paint(c, o, o.tx, o.ty, T) }) }

  // ---- where everything goes
  const W0 = 1600, H0 = W0 * Math.max(0.45, Math.min(1.7, cv.clientHeight / cv.clientWidth))
  const G = genres.map((name) => { const list = all.filter((o) => o.a.genre === name); return { name, list, v: list.length } })
  squarify(G, 0, 0, W0, H0)
  const people = []
  for (const g of G) {
    g.col = g.list[0].a.palette[0]
    const p = 5; g.x += p; g.y += p; g.w -= p * 2; g.h -= p * 2
    g.who = [...Map.groupBy(g.list, (o) => o.a.artist)].map(([name, list]) => ({ name, list, v: list.length + 1.5, g }))
    squarify(g.who, g.x, g.y, g.w, g.h)
    for (const w of g.who) {
      people.push(w)
      const q = 1.3, x = w.x + q, y = w.y + q, ww = w.w - q * 2, head = Math.min(w.h * 0.17, ww * 0.16), hh = w.h - q * 2 - head, n = w.list.length
      let best = 0, cols = 1
      for (let c = 1; c <= n; c++) { const s = Math.min(ww / c, hh / Math.ceil(n / c)); if (s > best) { best = s; cols = c } }
      w.head = head; w.tx = x; w.ty = y
      const rows = Math.ceil(n / cols), ox = x + (ww - cols * best) / 2, oy = y + head + (hh - rows * best) / 2
      w.list.sort((a, b) => a.a.year - b.a.year).forEach((o, i) => { o.s = best * 0.95; o.x = ox + (i % cols) * best; o.y = oy + Math.floor(i / cols) * best; o.who = w })
    }
  }
  const spot = new Map(all.map((o) => [o.a, o]))

  // ---- the camera
  let W = 1, H = 1, cam = { x: W0 / 2, y: H0 / 2, z: 1 }, fly = null, lens = '', hot = null
  const least = () => Math.min(W / W0, H / H0) * 0.96
  const X = (x) => (x - cam.x) * cam.z + W / 2, Y = (y) => (y - cam.y) * cam.z + H / 2, wx = (x) => (x - W / 2) / cam.z + cam.x, wy = (y) => (y - H / 2) / cam.z + cam.y
  const clamp = () => { cam.z = Math.max(least(), Math.min(cam.z, (Math.min(W, H) * 1.5) / 4)); cam.x = Math.max(0, Math.min(W0, cam.x)); cam.y = Math.max(0, Math.min(H0, cam.y)) }
  const goto = (b, fill = 0.86) => {
    const to = { x: b.x + (b.w ?? b.s) / 2, y: b.y + (b.h ?? b.s) / 2, z: Math.max(least(), Math.min(W / (b.w ?? b.s), H / (b.h ?? b.s)) * fill) }
    // A genre at the edge slides over, so none of the screen is wasted.
    if (G.includes(b)) { const hw = W / 2 / to.z, hh = H / 2 / to.z; to.x = hw * 2 > W0 ? W0 / 2 : Math.max(hw, Math.min(W0 - hw, to.x)); to.y = hh * 2 > H0 ? H0 / 2 : Math.max(hh, Math.min(H0 - hh, to.y)) }
    if (power.lite) { cam = to; fly = null; clamp(); return draw(0) }
    // Far trips pull back first, so you see where you're going.
    const far = Math.hypot(to.x - cam.x, to.y - cam.y) * Math.min(cam.z, to.z) / W
    fly = { from: { ...cam }, to, t0: performance.now(), ms: 700 + Math.min(900, far * 260), up: Math.min(Math.log(Math.min(cam.z, to.z) / least()), Math.log(1 + far) * 1.1) }
  }
  const steer = (now) => {
    if (!fly) return
    const k = Math.min(1, (now - fly.t0) / fly.ms), e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, { from, to } = fly
    const z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e - fly.up * Math.sin(Math.PI * e))
    // Keep the ground speed even while the scale changes.
    const f = Math.abs(to.z / from.z - 1) < 0.01 || fly.up > 0.4 ? e : (1 / from.z - 1 / z) / (1 / from.z - 1 / to.z)
    cam = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, z }
    if (k === 1) { cam = { ...to }; fly = null; clamp() }
  }
  const wide = { x: 0, y: 0, w: W0, h: H0 }
  const zoomAt = (f, px = W / 2, py = H / 2) => { fly = null; const x = wx(px), y = wy(py); cam.z *= f; clamp(); cam.x = x - (px - W / 2) / cam.z; cam.y = y - (py - H / 2) / cam.z; clamp(); if (power.lite) draw(0) }

  // ---- drawing
  const glow = (o) => (!lens ? 1 : lens === 'dust' ? (o.a.daysAgo > 270 ? 1 : 0.09) : lens === 'love' ? (o.a.plays > 55 ? 1 : 0.09) : o.a.hires ? 1 : 0.09)
  const fade = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)))
  const inside = (o, s) => { const p = s * 0.055, n = o.a.tracks.length + 1, top = s * 0.25, h = Math.min(s * 0.075, (s - top - p) / n); return { p, top, h, n } }
  const draw = (t) => {
    const [c, w, h] = fitted(cv); W = w; H = h
    if (!w) return
    const z = cam.z, lv = levels(8, t || 2), now = player.track?.album
    let made = 0
    c.imageSmoothingQuality = z * 8 > T ? 'high' : 'low'
    for (const g of G) {
      const x = X(g.x), y = Y(g.y), gw = g.w * z, gh = g.h * z
      if (x > w || y > h || x + gw < 0 || y + gh < 0) continue
      c.fillStyle = g.col; c.globalAlpha = 0.2; c.fillRect(x, y, gw, gh); c.globalAlpha = 0.8; c.strokeStyle = g.col; c.lineWidth = Math.min(6, 1 + z * 0.8); c.strokeRect(x, y, gw, gh); c.globalAlpha = 1
      for (const p of g.who) {
        const px = X(p.x), py = Y(p.y), pw = p.w * z
        if (px > w || py > h || px + pw < 0 || py + p.h * z < 0) continue
        // The artist's own cover fills the gaps, so the wall never goes dark.
        const f0 = p.list[0]; c.globalAlpha = 0.42 * glow(f0); c.drawImage(sheet, f0.tx + 6, f0.ty + 6, T - 12, T - 12, px + 1, py + 1, pw - 2, p.h * z - 2); c.globalAlpha = 1
        const fs = Math.min(p.head * z * 0.78, 90)
        if (fs > 13) { c.fillStyle = '#fff'; c.font = `700 ${fs}px Tektur`; c.textBaseline = 'middle'; const full = c.measureText(p.name).width, k = Math.min(1, (pw * 0.94) / full); if (fs * k > 10) { c.save(); c.translate(X(p.tx) + 3, Y(p.ty + p.head / 2)); c.scale(k, k); c.fillText(p.name, 0, 0); c.restore() } }
        for (const o of p.list) {
          const s = o.s * z, ox = X(o.x), oy = Y(o.y)
          if (ox > w || oy > h || ox + s < 0 || oy + s < 0) continue
          c.globalAlpha = glow(o)
          if (s > 64 && !o.big && (made < 5 || !t)) { large(o); made++ }
          if (s > 64 && o.big) c.drawImage(o.big, ox, oy, s, s); else c.drawImage(sheet, o.tx, o.ty, T, T, ox, oy, s, s)
          c.globalAlpha = 1
          if (s > 105 && s < 460) { const k = fade(s, 105, 140) * (1 - fade(s, 340, 430)); c.globalAlpha = k; c.fillStyle = '#000d'; c.fillRect(ox, oy + s - 27, s, 27); c.fillStyle = '#fff'; c.font = '600 16px "Saira Semi Condensed"'; c.textBaseline = 'middle'; c.save(); c.beginPath(); c.rect(ox, oy, s - 6, s); c.clip(); c.fillText(o.a.title, ox + 8, oy + s - 13); c.restore(); c.globalAlpha = 1 }
          if (s > 340) print(c, o, ox, oy, s, fade(s, 340, 440))
          if (o === hot && s < 340) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(ox - 2, oy - 2, s + 4, s + 4) }
        }
      }
    }
    // Names over the top while you're far away.
    for (const g of G) {
      const gw = g.w * z, k = 1 - fade(Math.max(gw / w, (g.h * z) / h), 0.62, 0.84)
      if (!k) continue
      c.save(); c.globalAlpha = k; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 100px Tektur'
      const f = Math.min((gw * 0.86) / c.measureText(g.name).width, (g.h * z * 0.55) / 100)
      c.translate(X(g.x + g.w / 2), Y(g.y + g.h / 2)); c.scale(f, f); c.lineJoin = 'round'; c.shadowColor = '#000'; c.shadowBlur = 30; c.lineWidth = 16; c.strokeStyle = '#000'; c.strokeText(g.name, 0, 0); c.shadowBlur = 0; c.fillStyle = '#fff'; c.fillText(g.name, 0, 0); c.restore()
    }
    route(c, t)
    // What's playing calls out from any distance.
    const o = spot.get(now)
    if (o) { const s = o.s * z, x = X(o.x) + s / 2, y = Y(o.y) + s / 2; if (s < 340) for (const i of [0, 1]) { const q = t ? (t * 0.6 + i / 2) % 1 : 0.35 + i * 0.3; c.strokeStyle = '#fff'; c.globalAlpha = 1 - q; c.lineWidth = 4; c.beginPath(); c.arc(x, y, s / 2 + 8 + q * (46 + lv[0] * 40), 0, 7); c.stroke() } c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(x - s / 2 - 3, y - s / 2 - 3, s + 6, s + 6) }
    crumbs()
  }
  // The queue, drawn as a trip across the wall.
  const route = (c, t) => {
    const stops = []
    for (const q of player.queue.slice(player.i)) { const o = spot.get(q.album); if (o && stops.at(-1) !== o) stops.push(o); if (stops.length > 8) break }
    if (stops.length < 2) return
    const at = (o) => [X(o.x + o.s / 2), Y(o.y + o.s / 2)]
    c.save(); c.lineJoin = c.lineCap = 'round'
    c.beginPath(); stops.forEach((o, i) => (i ? c.lineTo(...at(o)) : c.moveTo(...at(o))))
    c.globalAlpha = 0.9 * (1 - fade(cam.z, 14, 26)); c.strokeStyle = '#000'; c.lineWidth = 10; c.stroke(); c.strokeStyle = '#f4ff3a'; c.lineWidth = 4; c.setLineDash([14, 12]); c.lineDashOffset = -t * 44; c.stroke(); c.setLineDash([])
    stops.slice(1).forEach((o, i) => { const [x, y] = at(o); c.fillStyle = '#f4ff3a'; c.beginPath(); c.arc(x, y, 14, 0, 7); c.fill(); c.fillStyle = '#000'; c.font = '700 16px Tektur'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(i + 1, x, y + 1) })
    c.restore()
  }
  // Close up, the cover becomes its own track list.
  const print = (c, o, x, y, s, k) => {
    const { p, top, h, n } = inside(o, s), a = o.a
    c.save(); c.beginPath(); c.rect(x, y, s, s); c.clip()
    c.globalAlpha = k * 0.78; c.fillStyle = '#000'; c.fillRect(x, y, s, s); c.globalAlpha = k; c.textBaseline = 'middle'; c.fillStyle = '#fff'
    const fit = (text, size, max, font, tx, ty, align = 'left') => { c.font = font(size); const m = c.measureText(text).width; if (m > max) c.font = font((size * max) / m); c.textAlign = align; c.fillText(text, tx, ty) }
    fit(a.title, s * 0.085, s - p * 2, (v) => `700 ${v}px Tektur`, x + p, y + s * 0.09)
    fit(`${a.artist}, ${a.year}, ${a.format}. Played ${a.plays} times.`, s * 0.036, s - p * 2, (v) => `400 ${v}px "Saira Semi Condensed"`, x + p, y + s * 0.17)
    for (let i = 0; i < n; i++) {
      const ry = y + top + i * h, tr = a.tracks[i - 1], on = tr && tr === player.track, over = hot === o && hot.row === i
      if (over || on || !i) { c.fillStyle = over ? '#fff' : on ? a.palette[0] : '#ffffff30'; c.fillRect(x + p * 0.5, ry, s - p, h * 0.94) }
      c.fillStyle = over || on ? '#000' : '#fff'
      const f = (v) => `600 ${v}px "Saira Semi Condensed"`
      if (!i) fit('Play the whole album', h * 0.62, s, f, x + p, ry + h / 2)
      else { fit(`${i}`, h * 0.62, s, f, x + p, ry + h / 2); fit(tr.title, h * 0.62, s * 0.66, f, x + p + h, ry + h / 2); fit(time(tr.duration), h * 0.62, s, f, x + s - p, ry + h / 2, 'right') }
    }
    c.restore()
  }

  // ---- what's under a point
  const hit = (px, py) => {
    const x = wx(px), y = wy(py), g = G.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
    const p = g?.who.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h), o = p?.list.find((b) => x >= b.x && x <= b.x + b.s && y >= b.y && y <= b.y + b.s)
    let row = -1
    if (o && o.s * cam.z > 340) { const s = o.s * cam.z, q = inside(o, s); row = Math.floor((py - Y(o.y) - q.top) / q.h); if (row < 0 || row >= q.n) row = -1 }
    return { g, p, o, row }
  }
  const nearer = ({ g, p, o, row }) => {
    if (row === 0) return player.play(o.a.tracks)
    if (row > 0) return player.play(o.a.tracks, row - 1)
    if (!g) return goto(wide, 0.96)
    if (Math.min(g.w * cam.z / W, 1) * Math.min(g.h * cam.z / H, 1) < 0.5 && Math.max(g.w * cam.z / W, g.h * cam.z / H) < 0.85) return goto(g)
    if (p && Math.max(p.w * cam.z / W, p.h * cam.z / H) < 0.7) return goto(p)
    if (o) return goto(o, 0.9)
    if (p) goto(p)
  }
  const here = () => { const { g, p, o } = hit(W / 2, H / 2); return { g: g && Math.max(g.w * cam.z / W, g.h * cam.z / H) > 0.6 ? g : null, p: p && Math.max(p.w * cam.z / W, p.h * cam.z / H) > 0.45 ? p : null, o: o && o.s * cam.z > 340 ? o : null } }
  const back = () => { const { g, p, o } = here(); goto(o ? o.who : p ? p.g : wide, o || p ? 0.86 : 0.96) }
  let shown = ''
  const crumbs = () => {
    const { g, p, o } = here(), key = `${g?.name}/${p?.name}/${o?.a.id}`
    if (key === shown) return
    shown = key
    const steps = [['Everything', wide], ...(g ? [[g.name, g]] : []), ...(p ? [[p.name, p]] : []), ...(o ? [[o.a.title, o]] : [])]
    $('.path').replaceChildren(...steps.map(([n, b]) => { const k = el(`<button>${n}</button>`); k.onclick = () => goto(b, b === wide ? 0.96 : 0.86); return k }))
  }

  // ---- hands
  const touch = new Map()
  cv.onpointerdown = (e) => {
    if (e.button) return
    touch.set(e.pointerId, e)
    if (touch.size === 2) { const [a, b] = [...touch.values()]; pinch = { d: Math.hypot(a.offsetX - b.offsetX, a.offsetY - b.offsetY) } }
    const s = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }, b = cv.getBoundingClientRect()
    let moved = false
    fly = null
    follow((v) => {
      if (v.pointerId !== e.pointerId || touch.size > 1) return
      if (!moved && Math.hypot(v.clientX - s.x, v.clientY - s.y) < 5) return
      moved = true; cv.style.cursor = 'grabbing'
      cam.x = s.cx - (v.clientX - s.x) / cam.z; cam.y = s.cy - (v.clientY - s.y) / cam.z; clamp(); if (power.lite) draw(0)
    }, (v) => { touch.delete(v.pointerId); cv.style.cursor = ''; if (!moved && !pinch && v.type === 'pointerup') nearer(hit(v.clientX - b.x, v.clientY - b.y)); if (!touch.size) pinch = null })
  }
  let pinch = null
  cv.onpointermove = (e) => {
    if (touch.has(e.pointerId)) touch.set(e.pointerId, e)
    if (pinch && touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a.offsetX - b.offsetX, a.offsetY - b.offsetY); zoomAt(d / pinch.d, (a.offsetX + b.offsetX) / 2, (a.offsetY + b.offsetY) / 2); pinch.d = d; return }
    if (fly) return
    const h = hit(e.offsetX, e.offsetY)
    if (hot !== h.o || hot?.row !== h.row) { hot = h.o ?? null; if (hot) hot.row = h.row; cv.title = hot && hot.s * cam.z < 105 ? `${hot.a.title}, ${hot.a.artist}` : ''; if (power.lite) draw(0) }
  }
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 33 : 1))) * 0.0022), e.offsetX, e.offsetY) }, { passive: false })
  cv.oncontextmenu = (e) => { e.preventDefault(); back() }
  cv.onkeydown = (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (d) {
      e.preventDefault()
      const { o } = here()
      if (o) { // step to the neighbouring cover
        let best; for (const q of all) { const ex = q.x + q.s / 2 - o.x - o.s / 2, ey = q.y + q.s / 2 - o.y - o.s / 2, along = ex * d[0] + ey * d[1], off = Math.abs(ex * d[1]) + Math.abs(ey * d[0]); if (q !== o && along > o.s * 0.3) { const s = along + off * 2.5; if (!best || s < best.s) best = { q, s } } }
        return best && goto(best.q, 0.9)
      }
      fly = null; cam.x += (d[0] * W * 0.2) / cam.z; cam.y += (d[1] * H * 0.2) / cam.z; clamp(); if (power.lite) draw(0)
    }
    if (e.key === '+' || e.key === '=') zoomAt(1.5); if (e.key === '-') zoomAt(1 / 1.5)
    if (e.key === 'Enter') { const h = here(); if (h.o) player.play(h.o.a.tracks); else nearer(hit(W / 2, H / 2)) }
    if (e.key === 'Escape') back()
  }
  $('.zb').onclick = (e) => { const z = e.target.closest('button')?.dataset.z; if (z === 'in') zoomAt(1.8); if (z === 'out') zoomAt(1 / 1.8); if (z === 'home') goto(wide, 0.96); if (z === 'now') goto(spot.get(player.track.album), 0.9) }
  const light = (k) => { lens = k; root.querySelectorAll('.lens button').forEach((b) => (b.ariaPressed = String(b.dataset.l === k))); if (power.lite) draw(0) }
  $('.lens').onclick = (e) => { if (e.target.dataset.l !== undefined) light(e.target.dataset.l) }
  const find = $('.seek2 input'), hits = $('.hits')
  find.oninput = () => {
    const q = find.value.trim().toLowerCase()
    hits.hidden = !q
    if (!q) return
    const w = people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 4), l = all.filter((o) => o.a.title.toLowerCase().includes(q)).slice(0, 6)
    hits.replaceChildren(...[...w.map((p) => [p, `<b>${p.name}</b><span>${p.g.name}, ${p.list.length} ${p.list.length > 1 ? 'albums' : 'album'}</span>`]), ...l.map((o) => [o, `<b>${o.a.title}</b><span>${o.a.artist}</span>`])].map(([b, h]) => { const k = el(`<button>${h}</button>`); k.onclick = () => { hits.hidden = true; find.value = ''; goto(b, 0.86); cv.focus({ preventScroll: true }) }; return k }))
    if (!hits.children.length) hits.innerHTML = '<p>Nothing called that on the wall.</p>'
  }
  find.onkeydown = (e) => { if (e.key === 'Enter') hits.querySelector('button')?.click(); if (e.key === 'Escape') { find.value = ''; hits.hidden = true } }

  const some = shuffled(all.filter((o) => o.a.plays > 30), 12).slice(0, 7)
  player.play([albums.find((a) => a.title === 'Afterimage').tracks[1], ...some.map((o) => o.a.tracks[0])]); player.t = 30
  ;[W, H] = [cv.clientWidth, cv.clientHeight]; cam.z = least()
  light('')
  player.subs.add(() => { if (power.lite) draw(0) })
  everyFrame((t) => { steer(performance.now()); draw(t) })
  new ResizeObserver(() => { const all0 = cam.z <= least() * 1.02; W = cv.clientWidth; H = cv.clientHeight; if (all0) cam = { x: W0 / 2, y: H0 / 2, z: least() }; clamp(); draw(0) }).observe(cv)
}
