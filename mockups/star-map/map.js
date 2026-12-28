// The sky, four ways, and a journey through it. Positions are worked out once for the size of the pane; changing the map flies every star over.
const all = (s, e = document) => [...e.querySelectorAll(s)], st = { map: 'systems', lib: 'big', size: 'wide', look: 'holo', len: '60', form: 'straight' }
const libs = {}, sky = $('.sky'), cv = $('#stars'), over = $('#over'), who = $('#who')
let L, W = 0, H = 0, at = {}, from = null, k = 1, deco = {}, cam = { z: 1, x: 0, y: 0 }, hot = null, hotA = null, on = null, picking = '', stops = [], trip = [], grown = 1, ride = 0
const css = (n) => getComputedStyle(document.body).getPropertyValue(n).trim(), hue = (c) => (st.look === 'light' ? dark(c, 0.42) : light(c, 0.12)), mean = (l, f) => l.reduce((n, x) => n + f(x), 0) / l.length
const SX = (x) => (x - cam.x) * cam.z, SY = (y) => (y - cam.y) * cam.z
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const pos = (s) => { const b = at[s.id]; if (!from || k >= 1) return b; const a = from[s.id], f = ease(clamp(k * 1.35 - (s.g / 10) * 0.35)); return [mix(a[0], b[0], f), mix(a[1], b[1], f)] }

// ---- how alike two things sound: tempo (twice as fast counts as close), energy and key
const beat = (a, b) => { const d = Math.abs(Math.log2(a / b)); return Math.min(d, Math.abs(d - 1) + 0.12) }, fifths = (a, b) => { const d = Math.abs(a.key - b.key), n = Math.min(d, 12 - d); return n + (a.minor !== b.minor && n ? 0.5 : 0) }

// ---- where everything goes
const MAPS = {
  today: ['Today', () => {
    const p = {}, r = rnd(5); for (const s of L.songs) p[s.id] = [60 + (W - 90) * clamp(Math.log(s.bpm / 58) / Math.log(190 / 58)) + r() * 5, 14 + (H - 56) * (1 - s.energy / 100) + r() * 5]
    return [p, {}]
  }],
  systems: ['Systems', () => {
    // Every artist needs room for their albums' orbits. The biggest is in the middle of its genre, and genres start where they sound and push apart until they fit.
    const gs = GENRES.map(([name, , , color], g) => ({ name, color, g, l: L.artists.filter((a) => a.g === g).sort((a, b) => b.albums.length - a.albums.length) })), wide = W / ($('.pane').clientHeight - 46) // as if the journey weren't open, so nothing changes places when it is
    for (const G of gs) {
      for (const a of G.l) a.R = 21 + a.albums.length * 9.5
      const put = []
      for (const a of G.l) { let best = null; for (let d = 0; !best; d += 3) for (let q = 0; q < 40; q++) { const x = Math.cos((q / 40) * TAU + G.g) * d, y = Math.sin((q / 40) * TAU + G.g) * d; if (put.every((o) => Math.hypot(o.cx - x, o.cy - y) > o.R + a.R + 7)) { best = [x, y]; break } } [a.cx, a.cy] = best; put.push(a) }
      const mx = mean(put, (a) => a.cx), my = mean(put, (a) => a.cy); for (const a of put) { a.cx -= mx; a.cy -= my } G.R = Math.max(...put.map((a) => Math.hypot(a.cx, a.cy) + a.R)) + 13
      const sg = L.songs.filter((s) => s.g === G.g); G.x = (Math.log2(mean(sg, (s) => s.bpm) / 110)) * 700 * wide; G.y = (55 - mean(sg, (s) => s.energy)) * 9
    }
    for (let n = 0; n < 700; n++) { for (const G of gs) { G.x *= 0.995; G.y *= 1 - 0.005 * wide } for (const a of gs) for (const b of gs) if (a.g < b.g) { const dx = b.x - a.x || 1, dy = b.y - a.y, d = Math.hypot(dx, dy), o = a.R + b.R - d; if (o > 0) { const m = o / d / 2; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m } } }
    const x0 = Math.min(...gs.map((G) => G.x - G.R)), x1 = Math.max(...gs.map((G) => G.x + G.R)), y0 = Math.min(...gs.map((G) => G.y - G.R)), y1 = Math.max(...gs.map((G) => G.y + G.R)), f = Math.min((W - 24) / (x1 - x0), (H - 24) / (y1 - y0)), p = {}
    // What's left over at the sides is shared out, so a wide pane isn't empty at its ends.
    const ex = Math.min(1.3, (W - 24) / ((x1 - x0) * f)), ey = Math.min(1.25, (H - 24) / ((y1 - y0) * f)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2
    for (const G of gs) { G.x = W / 2 + (G.x - mx) * f * ex; G.y = H / 2 + (G.y - my) * f * ey; G.R *= f; for (const a of G.l) { a.x = G.x + a.cx * f; a.y = G.y + a.cy * f; a.r = a.R * f; a.albums.forEach((al, i) => { al.o = (19 + (i + 1) * 9.5) * f; al.songs.forEach((s, q) => { const t = (q / al.songs.length) * TAU + al.i * 2.4; p[s.id] = [a.x + Math.cos(t) * al.o, a.y + Math.sin(t) * al.o] }) }) } }
    // Lanes to whoever sounds closest, whatever their genre.
    const lanes = new Set(); for (const a of L.artists) for (const b of [...L.artists].filter((b) => b !== a).sort((b, c) => beat(a.bpm, b.bpm) * 2 + Math.abs(a.energy - b.energy) / 40 - beat(a.bpm, c.bpm) * 2 - Math.abs(a.energy - c.energy) / 40).slice(0, 2)) lanes.add([Math.min(a.i, b.i), Math.max(a.i, b.i)].join())
    return [p, { gs, f, lanes: [...lanes].map((l) => l.split(',').map((i) => L.artists[i])) }]
  }],
  keys: ['Keys', () => {
    const ry = H / 2 - 34, rx = Math.min(W / 2 - 60, ry * 1.65), p = {}, r = rnd(9), rank = [...L.songs].sort((a, b) => a.energy - b.energy); rank.forEach((s, i) => (s.rank = i / rank.length))
    for (const s of L.songs) { const t = ((s.key + (s.minor ? -0.25 : 0.25) + (r() - 0.5) * 0.38) / 12) * TAU - TAU / 4, d = 0.17 + 0.79 * s.rank ** 0.62; p[s.id] = [W / 2 + Math.cos(t) * rx * d, H / 2 + Math.sin(t) * ry * d] }
    return [p, { wheel: MAJOR.map((m, i) => `${m} · ${MINOR[i]}m`), rx, ry, rings: [[0.36, 'Calm'], [0.96, 'Lively']] }]
  }],
  yours: ['Yours', () => {
    // Near the middle is what you play and love. Everything drifts out the longer it's been left.
    const ry = H / 2 - 34, rx = Math.min(W / 2 - 90, ry * 1.75), p = {}, r = rnd(3), warm = (s) => (Math.log2(1 + s.plays) + (s.love ? 4 : 0)) * 0.5 ** (s.ago / 150), rank = [...L.songs].sort((a, b) => warm(b) - warm(a)), n = GENRES.map((_, g) => L.songs.filter((s) => s.g === g).length)
    const start = n.map((_, g) => n.slice(0, g).reduce((a, b) => a + b, 0) / L.songs.length), size = n.map((v) => v / L.songs.length)
    rank.forEach((s, i) => { const f = i / rank.length, d = 0.06 + 0.9 * f ** 0.6, t = (start[s.g] + size[s.g] * (0.07 + r() * 0.86)) * TAU - TAU / 4; p[s.id] = [W / 2 + Math.cos(t) * rx * d, H / 2 + Math.sin(t) * ry * d] })
    return [p, { slices: GENRES.map((G, g) => ({ name: G[0], color: G[3], a: start[g], b: start[g] + size[g] })), rx, ry, rings: [[0.3, 'Always on'], [0.64, 'Now and then'], [0.96, 'Forgotten']] }]
  }],
}
function chart(fly) {
  W = sky.clientWidth; H = sky.clientHeight
  const was = Object.keys(at).length === L.songs.length && fly ? Object.fromEntries(L.songs.map((s) => [s.id, pos(s)])) : null
  ;[at, deco] = MAPS[st.map][1](); cam = { z: 1, x: 0, y: 0 }; from = was; k = was ? 0 : 1; if (was) run()
  draw()
}
// Only runs while something's moving.
let raf = 0, last = 0
function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step) } }
function step(t) {
  const d = Math.min(50, t - last); last = t; raf = 0
  if (k < 1) k = Math.min(1, k + d / 1100); else if (grown < 1) grown = Math.min(1, grown + d / 1000)
  if (ride && trip.length) { ride = Math.min(trip.length, ride + d / 900); on = trip[Math.min(trip.length - 1, Math.floor(ride))]; mark(); if (ride >= trip.length) ride = 0 }
  draw(); if (k < 1 || grown < 1 || ride) raf = requestAnimationFrame(step)
}

// ---- drawing
const say = (c, s, x, y, size, col, bold) => { c.font = `${bold ? 600 : 400} ${size}px 'Saira Semi Condensed'`; c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = st.look === 'light' ? '#f3f6fbd0' : '#060a14c8'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y) }
function draw() {
  const [c, w, h] = fit(cv), z = cam.z, D = k < 1 ? clamp((k - 0.65) / 0.35) : 1, dimmed = trip.length > 0, faint = css('--faint'), text = css('--text'), dim = css('--dim')
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = D
  if (deco.gs) {
    for (const G of deco.gs) { const x = SX(G.x), y = SY(G.y), R = G.R * z * 1.12, g = c.createRadialGradient(x, y, 0, x, y, R), col = hue(G.color); g.addColorStop(0, rgb(col, 0.27)); g.addColorStop(0.65, rgb(col, 0.13)); g.addColorStop(1, rgb(col, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill() }
    c.strokeStyle = faint; c.lineWidth = 1.2; c.beginPath(); for (const [a, b] of deco.lanes) { const x = SX(a.x), y = SY(a.y), X = SX(b.x), Y = SY(b.y); c.moveTo(x, y); c.quadraticCurveTo((x + X) / 2 + (Y - y) * 0.13, (y + Y) / 2 - (X - x) * 0.13, X, Y) } c.stroke()
    for (const a of L.artists) {
      const x = SX(a.x), y = SY(a.y), R = 14.5 * deco.f * z, near = hotA === a
      if (x < -200 || x > w + 200 || y < -200 || y > h + 200) continue
      c.lineWidth = near ? 1.6 : 1; for (const al of a.albums) { c.strokeStyle = rgb(hue(al.a), near ? 0.95 : dimmed ? 0.2 : 0.42); c.beginPath(); c.arc(x, y, al.o * z, 0, TAU); c.stroke() }
      c.save(); c.globalAlpha = D * (dimmed && !near ? 0.45 : 1); c.beginPath(); c.arc(x, y, R, 0, TAU); c.shadowColor = rgb(a.color); c.shadowBlur = near ? 26 : 13; c.fillStyle = rgb(a.color); c.fill(); c.shadowBlur = 0; c.clip(); c.drawImage(a.albums[0].pic, x - R, y - R, R * 2, R * 2); c.restore()
    }
  }
  if (deco.rx) {
    const X = SX(W / 2), Y = SY(H / 2), rx = deco.rx * z, ry = deco.ry * z, edge = (t, d = 1) => [X + Math.cos(t * TAU - TAU / 4) * rx * d, Y + Math.sin(t * TAU - TAU / 4) * ry * d]
    const cuts = deco.wheel ? deco.wheel.map((name, i) => ({ name, a: (i - 0.5) / 12, b: (i + 0.5) / 12, color: [0, 1, 2].map((q) => 150 + 105 * Math.cos(TAU * (i / 12 - q / 3))) })) : deco.slices
    for (const s of cuts) { c.beginPath(); c.moveTo(X, Y); for (let q = 0; q <= 20; q++) c.lineTo(...edge(mix(s.a, s.b, q / 20))); c.closePath(); const g = c.createRadialGradient(X, Y, 0, X, Y, rx), col = hue(s.color); g.addColorStop(0, rgb(col, 0.03)); g.addColorStop(1, rgb(col, 0.21)); c.fillStyle = g; c.fill(); c.strokeStyle = faint; c.lineWidth = 1; c.stroke() }
    for (const [d] of deco.rings) { c.beginPath(); c.ellipse(X, Y, rx * d, ry * d, 0, 0, TAU); c.setLineDash([3, 6]); c.strokeStyle = dim; c.globalAlpha = D * 0.55; c.stroke(); c.setLineDash([]); c.globalAlpha = D }
    for (const s of cuts) { const t = (s.a + s.b) / 2, [x, y] = edge(t, 1); c.textAlign = Math.abs(x - X) < 30 ? 'center' : x < X ? 'right' : 'left'; say(c, s.name, x + (x > X + 30 ? 9 : x < X - 30 ? -9 : 0), y + (y < Y - ry * 0.9 ? -13 : y > Y + ry * 0.9 ? 14 : 0), 16, text, true) }
    c.textAlign = 'center'
  }
  if (st.map === 'today') { c.fillStyle = dim; c.strokeStyle = faint; c.lineWidth = 1; for (const b of [60, 70, 80, 90, 100, 120, 140, 160, 180]) { const x = SX(60 + (W - 90) * Math.log(b / 58) / Math.log(190 / 58)); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h - 28); c.stroke(); say(c, String(b), x, h - 13, 16, dim) } c.textAlign = 'left'; say(c, 'Lively', 8, 16, 16, dim); say(c, 'Calm', 8, h - 40, 16, dim); c.textAlign = 'center' }
  c.globalAlpha = 1
  const base = (L.songs.length > 300 ? 2.1 : 4.2) * z ** 0.55, inTrip = new Set(trip)
  for (const s of L.songs) {
    const [px, py] = pos(s), x = SX(px), y = SY(py); if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue
    const r = base * (0.75 + Math.min(1, s.plays / 60) * 0.8), kin = hot && s.al === hot.al
    c.globalAlpha = dimmed && !inTrip.has(s) ? 0.3 : 1; c.fillStyle = rgb(kin ? light(s.al.a, 0.5) : hue(s.al.a)); c.beginPath(); c.arc(x, y, kin ? r * 1.4 : r, 0, TAU); c.fill()
    if (s.love) { const g = r * 3; c.beginPath(); c.moveTo(x, y - g); c.lineTo(x + r * 0.5, y); c.lineTo(x, y + g); c.lineTo(x - r * 0.5, y); c.closePath(); c.moveTo(x - g, y); c.lineTo(x, y - r * 0.5); c.lineTo(x + g, y); c.lineTo(x, y + r * 0.5); c.fill() }
  }
  // Names go on last, and only where there's room for them.
  c.globalAlpha = D; const taken = [], room = (s, x, y, size) => { c.font = `600 ${size}px 'Saira Semi Condensed'`; const tw = c.measureText(s).width / 2 + 5, b = [x - tw, y - size * 0.6, x + tw, y + size * 0.6]; if (b[0] < 2 || b[2] > w - 2 || b[1] < 2 || b[3] > h - 2 || taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false; taken.push(b); return true }
  if (deco.gs) {
    for (const G of deco.gs) { const x = SX(G.x), y = clamp(SY(G.y - G.R) + 6, 14, h), size = clamp(17 + z * 3, 18, 30); if (room(G.name, x, y, size)) say(c, G.name, x, y, size, rgb(st.look === 'light' ? dark(G.color, 0.6) : light(G.color, 0.35)), true) }
    if (z > 1.25 || L.artists.length * 16000 < w * h) for (const a of [...L.artists].sort((a, b) => b.R - a.R)) { const size = clamp(12 + z * 2.4, 15, 24), near = z > 2.2, x = SX(a.x), y = SY(a.y) + (near ? 14.5 * deco.f * z + size * 0.75 : a.r * z + 9); if (room(a.name, x, y, size)) say(c, a.name, x, y, size, text, near) }
  }
  if (deco.rings) for (const [d, name] of deco.rings) { const y = SY(H / 2) + deco.ry * z * d; if (room(name, SX(W / 2), y - 9, 15)) say(c, name, SX(W / 2), y - 9, 15, dim) }
  if (z > 3.4) for (const s of L.songs) { const [px, py] = pos(s), x = SX(px), y = SY(py) + base + 11; if (x > 0 && x < w && y > 0 && y < h && room(s.title, x, y, 15)) say(c, s.title, x, y, 15, text) }
  c.globalAlpha = 1; front()
}
/** A smooth line through every stop, as many of them as have been reached. */
function line(c, pts, upto) {
  c.beginPath(); c.moveTo(...pts[0])
  for (let i = 0; i < pts.length - 1 && i < upto; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], d = pts[i + 1], e = pts[Math.min(pts.length - 1, i + 2)], n = 16, m = clamp(upto - i); for (let q = 1; q <= n * m; q++) { const t = q / n; const t2 = t * t, t3 = t2 * t, s = 0.38; const f = (v) => (2 * t3 - 3 * t2 + 1) * b[v] + (t3 - 2 * t2 + t) * s * (d[v] - a[v]) + (-2 * t3 + 3 * t2) * d[v] + (t3 - t2) * s * (e[v] - b[v]); c.lineTo(f(0), f(1)) } }
}
function front() {
  const [c] = fit(over), lit = css('--lit'), text = css('--text'), P = (s) => { const [x, y] = pos(s); return [SX(x), SY(y)] }, ring = (s, r, col, w = 2) => { const [x, y] = P(s); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke() }
  if (trip.length) {
    const pts = trip.map(P), upto = (trip.length - 1) * ease(grown); c.lineCap = c.lineJoin = 'round'
    line(c, pts, upto); c.strokeStyle = lit; c.globalAlpha = 0.2; c.lineWidth = 11; c.stroke(); c.globalAlpha = 1; c.lineWidth = 2.6; c.stroke()
    trip.forEach((s, i) => { if (i > upto + 0.01) return; const [x, y] = pts[i], end = stops.includes(s), r = end ? 17 : 9; c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = lit; c.fill(); c.clip(); c.drawImage(s.al.pic, x - r, y - r, r * 2, r * 2); c.restore(); ring(s, r, end ? text : lit, end ? 2.6 : 1.6) })
  } else for (const s of stops) ring(s, 13, lit, 3)
  if (hot && deco.gs === undefined && !trip.length) { const l = hot.al.songs.map(P); if (l.length > 1) { c.strokeStyle = rgb(hue(hot.al.a), 0.8); c.lineWidth = 1.4; c.beginPath(); l.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke() } }
  if (on) { const [x, y] = P(on); c.fillStyle = '#ff9a3c'; c.beginPath(); c.arc(x, y, 4, 0, TAU); c.fill(); ring(on, trip.length ? 21 : 11, '#ff9a3c', 2.4) }
  if (hot) ring(hot, 12, text)
  who.hidden = !hot
  if (hot) { const s = hot, [x, y] = P(s), key = String(s.id); if (who.dataset.k !== key) { who.dataset.k = key; who.innerHTML = `<img src="${s.al.url}" alt=""><div><b>${s.title}</b><span>${s.A.name}</span><span>${s.bpm} bpm, ${keyName(s)}, energy ${s.energy}</span></div>` } const ww = who.offsetWidth, hh = who.offsetHeight; who.style.translate = `${clamp(x + ww + 34 > W ? x - ww - 26 : x + 26, 4, Math.max(4, W - ww - 4))}px ${clamp(y - hh / 2, 4, H - hh - 4)}px` }
}

// ---- the journey
const FORMS = { straight: ['Straight', () => 0], climb: ['Climb', (f) => 34 * Math.sin(Math.PI * f ** 1.5)], dip: ['Dip', (f) => -34 * Math.sin(Math.PI * f)], waves: ['Waves', (f) => 20 * Math.sin(f * TAU * 2)] }, LENS = { 30: '30 min', 60: '1 h', 120: '2 h' }
/** Finds a way from each stop to the next. Every step it keeps the best few dozen routes so far: each song has to suit where the route is by then,
 *  and follow well from the one before it in tempo, energy and key, without the same artist twice in a row. */
function plan() {
  trip = []; if (stops.length < 2) return deckOff()
  const secs = +st.len * 60, n = Math.max(stops.length, Math.min(L.songs.length, Math.round(secs / mean(L.songs, (s) => s.len)))), legs = stops.length - 1, shape = FORMS[st.form][1], keep = new Set(stops), out = [stops[0]], used = new Set([stops[0]])
  for (let g = 0; g < legs; g++) {
    const A = stops[g], B = stops[g + 1], first = Math.round((g * (n - 1)) / legs), end = Math.round(((g + 1) * (n - 1)) / legs), m = end - first
    let best = [{ l: [], cost: 0 }]
    for (let i = 1; i < m; i++) {
      const f = i / m, E = clamp(mix(A.energy, B.energy, f) + shape((first + i) / (n - 1)), 3, 98), T = Math.exp(mix(Math.log(A.bpm), Math.log(B.bpm), f)), fit1 = L.songs.filter((s) => !keep.has(s) && !used.has(s)).map((s) => ({ s, c: ((s.energy - E) / 14) ** 2 + (beat(s.bpm, T) * 5) ** 2 + (s.g !== A.g && s.g !== B.g ? 0.25 : 0) })).sort((a, b) => a.c - b.c).slice(0, 70), next = []
      for (const r of best) { const p = r.l.at(-1) ?? A, back = [p, r.l.at(-2)]; for (const { s, c } of fit1) { if (r.l.includes(s)) continue; next.push({ l: r.l, s, cost: r.cost + c + (beat(p.bpm, s.bpm) * 6) ** 2 + ((p.energy - s.energy) / 22) ** 2 + fifths(p, s) * 0.42 + (back.some((q) => q && q.A === s.A) ? 3 : 0) }) } }
      best = next.sort((a, b) => a.cost - b.cost).slice(0, 36).map((r) => ({ l: [...r.l, r.s], cost: r.cost })); if (!best.length) { best = [{ l: [], cost: 0 }]; break }
    }
    const l = best[0].l; out.push(...l, B); l.forEach((s) => used.add(s)); used.add(B)
  }
  trip = out; grown = 0; ride = 0; deck(); run()
}
function deckOff() { $('.deck').hidden = true; if (sky.clientHeight !== H) chart(false); else draw() }
function deck() {
  $('.deck').hidden = false; if (sky.clientHeight !== H) chart(false)
  const box = $('.strip'), svg = $('svg', box), n = trip.length, w = box.clientWidth, size = clamp((w / n) * 0.8, 17, 40), X = (i) => ((i + 0.5) / n) * 100, Y = (s) => 14 + (1 - s.energy / 100) * 62
  svg.setAttribute('viewBox', '0 0 100 100'); const l = trip.map((s, i) => `${X(i)} ${Y(s)}`); svg.innerHTML = `<path class="fill" d="M${X(0)} 86L${l.join('L')}L${X(n - 1)} 86Z"/><path d="M${l.join('L')}"/>`
  all('button, small', box).forEach((e) => e.remove()); const each = Math.ceil((n * 34) / w)
  trip.forEach((s, i) => { const b = el(`<button class="${stops.includes(s) ? 'end' : ''}" style="left:${X(i)}%;top:${Y(s)}%;width:${size}px;height:${size}px;background-image:url(${s.al.url})"></button>`); b.onmouseenter = () => { hot = s; front() }; b.onmouseleave = () => { hot = null; front() }; b.onclick = () => { on = s; mark(); front() }; box.append(b); if (i % each === 0) box.append(el(`<small style="left:${X(i)}%">${s.bpm}</small>`)) })
  const t = trip.reduce((a, s) => a + s.len, 0); $('#tot').textContent = `${n} songs, ${t < 3600 ? '' : `${Math.floor(t / 3600)} h `}${Math.round((t % 3600) / 60)} min`; mark()
}
const mark = () => all('.strip button').forEach((b, i) => b.classList.toggle('at', trip[i] === on))
const asking = () => { const a = $('#ask'); a.hidden = !picking; a.textContent = picking; $('#go').setAttribute('aria-pressed', String(!!picking || trip.length > 0)) }
const start = () => { if (trip.length || picking) return stop(); stops = on ? [on] : []; picking = on ? 'Pick where it ends' : 'Pick where it starts'; asking(); front() }
const stop = () => { stops = []; trip = []; picking = ''; ride = 0; asking(); deckOff() }
function pick(s) {
  if (picking) { if (stops.includes(s)) return; stops.push(s); picking = stops.length < 2 ? 'Pick where it ends' : ''; asking(); return stops.length > 1 ? plan() : front() }
  // With a journey up, a song on it that you chose goes away, and any other becomes a stop where it lengthens the way least.
  if (trip.length) {
    const i = stops.indexOf(s)
    if (i >= 0) { if (stops.length > 2) { stops.splice(i, 1); plan() } return }
    const d = (a, b) => beat(a.bpm, b.bpm) * 3 + Math.abs(a.energy - b.energy) / 25; let best = 1, least = 1e9; for (let q = 1; q < stops.length; q++) { const v = d(stops[q - 1], s) + d(s, stops[q]) - d(stops[q - 1], stops[q]); if (v < least) { least = v; best = q } }
    stops.splice(best, 0, s); return plan()
  }
  on = s; draw()
}

// ---- hands
const reach = (x, y, within = 20) => { let best = null, d = within ** 2; for (const s of L.songs) { const [a, b] = pos(s), q = (SX(a) - x) ** 2 + (SY(b) - y) ** 2; if (q < d) { d = q; best = s } } return best }
const hold = () => { const a = W - W / cam.z, b = H - H / cam.z; cam.x = clamp(cam.x, 0, a); cam.y = clamp(cam.y, 0, b) }
const zoom = (f, x = W / 2, y = H / 2) => { const z = clamp(cam.z * f, 1, 9), wx = x / cam.z + cam.x, wy = y / cam.z + cam.y; cam = { z, x: wx - x / z, y: wy - y / z }; hold(); draw() }
over.onwheel = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY) }
all('.zoom button').forEach((b) => (b.onclick = () => zoom(+b.dataset.z)))
let down = null
over.onpointerdown = (e) => { down = { x: e.offsetX, y: e.offsetY, cx: cam.x, cy: cam.y, moved: false }; over.setPointerCapture(e.pointerId) }
over.onpointermove = (e) => {
  if (down) { if (Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 5) down.moved = true; if (down.moved) { cam.x = down.cx - (e.offsetX - down.x) / cam.z; cam.y = down.cy - (e.offsetY - down.y) / cam.z; hold(); draw() } return }
  const s = reach(e.offsetX, e.offsetY), a = deco.gs ? L.artists.find((a) => Math.hypot(SX(a.x) - e.offsetX, SY(a.y) - e.offsetY) < a.r * cam.z) ?? null : null
  if (s !== hot || a !== hotA) { hot = s; hotA = a; over.classList.toggle('hit', !!s); draw() }
}
over.onpointerup = (e) => { const d = down; down = null; if (d && !d.moved) { const s = reach(e.offsetX, e.offsetY); if (s) pick(s) } }
over.onpointerleave = () => { if (hot || hotA) { hot = hotA = null; draw() } }
$('#go').onclick = start; $('#no').onclick = stop; $('#play').onclick = () => { ride = 0.001; run() }; $('#save').onclick = () => { $('#save').textContent = 'Saved'; setTimeout(() => ($('#save').textContent = 'Save'), 1200) }
addEventListener('keydown', (e) => { if (e.key === 'Escape') stop() })

// ---- the bar
const seg = (id, opts, key, then) => { const box = $(id), show = () => all('button', box).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === st[key]))); box.replaceChildren(...Object.entries(opts).map(([v, say]) => { const b = el(`<button data-v="${v}">${say}</button>`); b.onclick = () => { st[key] = v; show(); then() }; return b })); show() }
const load = () => { L = libs[st.lib] ??= library(st.lib === 'small'); at = {}; stops = []; trip = []; picking = ''; hot = hotA = null; on = L.songs.find((s) => s.genre === 'Lo-fi' && s.energy < 34) ?? L.songs[0]; asking(); $('.deck').hidden = true; $('#sum').textContent = `${L.songs.length} songs, ${L.artists.length} artists`; chart(false) }
const dress = () => { document.body.className = `${st.look === 'holo' ? '' : st.look} ${st.size}`; now.look = st.look === 'lofi' ? 'lofi' : 'holo'; void paintRoom() }
seg('#maps', Object.fromEntries(Object.entries(MAPS).map(([v, m]) => [v, m[0]])), 'map', () => chart(true))
seg('#lib', { big: 'Big library', small: 'Small' }, 'lib', load); seg('#size', { wide: 'Wide', half: 'Half' }, 'size', () => { dress(); chart(false); if (trip.length) deck() }); seg('#looks', { holo: 'Hologram', lofi: 'LoFi', light: 'Light' }, 'look', () => { dress(); draw() })
seg('#len', LENS, 'len', plan); seg('#form', Object.fromEntries(Object.entries(FORMS).map(([v, m]) => [v, m[0]])), 'form', plan)
addEventListener('resize', () => { chart(false); if (trip.length) deck() })
dress(); document.fonts.load("600 16px 'Saira Semi Condensed'").finally(load)
