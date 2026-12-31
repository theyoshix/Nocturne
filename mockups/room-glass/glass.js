// Matching panes for Orbit and Deep Station. Each has one material: a visor with a star chart etched in it, and thick porthole glass in brass.
OWN.orbit = [[161, 132, 255], [111, 220, 255]]; OWN.deep = [[79, 216, 204], [255, 220, 154]]
ROOMS.orbit = { src: 'orbit', at: [0.5, 1], lamps: [[0.47, 0.86, 0, 1.2], [0.72, 0.3, 0, 0.8], [0.1, 0.45, 0, 0.7], [0.47, 0, 1, 0.7], [0.76, 0, 1, 0.7], [0.92, 0.36, 1, 0.8]] }
ROOMS.deep = { src: 'deep', at: [0.5, 0.5], lamps: [[0.5, 0.2, 0, 1.4], [0.5, 0.95, 0, 0.7], [0.06, 0.68, 1, 1.1], [0.1, 0.32, 1, 0.7], [0.9, 0.32, 1, 0.7]] }
const q = new URLSearchParams(location.search), st = { detail: q.get('detail') ?? 'Full', deco: q.get('deco') !== '0' }
now.look = q.get('room') ?? 'orbit'; now.k = +(q.get('cover') ?? 0); now.lit = q.get('light') !== '0'; now.on = q.get('play') === '1'
const orbit = () => now.look === 'orbit', full = () => st.detail === 'Full'
const BRASS = [[250, 232, 184], [196, 160, 92], [104, 80, 42], [46, 35, 20]]

// ---- shapes
const visor = (w, h, i = 0) => { const p = new Path2D(); p.roundRect(i, i, w - 2 * i, h - 2 * i, [34, 12, 34, 12].map((r) => Math.max(2, r - i))); return p }
/** Corners in two steps, like the top of a skyscraper. */
function steps(w, h, i = 0, s = 9) {
  const p = new Path2D(), x = i, y = i, X = w - i, Y = h - i, a = s, b = 2 * s
  const pts = [[x + b, y], [X - b, y], [X - b, y + a], [X - a, y + a], [X - a, y + b], [X, y + b], [X, Y - b], [X - a, Y - b], [X - a, Y - a], [X - b, Y - a], [X - b, Y], [x + b, Y], [x + b, Y - a], [x + a, Y - a], [x + a, Y - b], [x, Y - b], [x, y + b], [x + a, y + b], [x + a, y + a], [x + b, y + a]]
  pts.forEach(([X, Y], n) => (n ? p.lineTo(X, Y) : p.moveTo(X, Y))); p.closePath(); return p
}
const ring = (a, b) => { const p = new Path2D(a); p.addPath(b); return p }

/** The room as it is behind a pane, squeezed toward its middle: what the edge of a thick glass shows. */
function bend(c, b, k) {
  const r = ROOMS[now.look], s = Math.max(innerWidth / 2560, innerHeight / 1440), W = 2560 * s, H = 1440 * s
  c.save(); c.translate(b.width / 2, b.height / 2); c.scale(k, k); c.translate(-b.width / 2 - b.x, -b.height / 2 - b.y)
  c.drawImage($('#room'), -(W - innerWidth) * r.at[0], -(H - innerHeight) * r.at[1], W, H); c.restore()
}
/** Whatever `draw` paints with, once for each lamp, from where it is. */
function lit(c, b, reach, a, draw) {
  c.save(); c.globalCompositeOperation = 'lighter'
  for (const m of lamps()) { const x = m.x - b.x, y = m.y - b.y, g = c.createRadialGradient(x, y, 0, x, y, m.r * reach); g.addColorStop(0, rgb(light(m.c, 0.3), clamp(a * m.s))); g.addColorStop(1, rgb(m.c, 0)); draw(g) }
  c.restore()
}
const fillWith = (c, p, rule) => (g) => { c.fillStyle = g; c.fill(p, rule) }, strokeWith = (c, p, w) => (g) => { c.strokeStyle = g; c.lineWidth = w; c.stroke(p) }

// ---- Orbit
function visorGlass(c, w, h, b, id) {
  const [A, B] = hues(), out = visor(w, h), rim = full() ? 13 : 8
  c.save(); c.clip(ring(out, visor(w, h, rim)), 'evenodd'); bend(c, b, 0.84); c.fillStyle = 'rgb(8 11 28 / .16)'; c.fillRect(0, 0, w, h); lit(c, b, 1, 0.3, fillWith(c, out)); c.restore()
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgb(16 21 54 / .58)'); g.addColorStop(0.3, 'rgb(9 13 34 / .66)'); g.addColorStop(1, 'rgb(6 9 24 / .7)'); c.fillStyle = g; c.fill(visor(w, h, rim))
  c.save(); c.clip(visor(w, h, rim))
  // One chart of the sky for the whole window, so its lines go on from pane to pane.
  if (st.detail !== 'None') {
    const px = innerWidth * 0.62 - b.x, py = -innerHeight * 0.16 - b.y, far = Math.hypot(innerWidth, innerHeight) * 1.1
    c.strokeStyle = rgb(light(A, 0.4), full() ? 0.13 : 0.075); c.lineWidth = 1
    for (let r = 110; r < far; r += 110) { c.beginPath(); c.arc(px, py, r, 0, TAU); c.stroke() }
    for (let i = 0; i < 24; i++) { const t = (i / 24) * TAU; c.beginPath(); c.moveTo(px + Math.cos(t) * 110, py + Math.sin(t) * 110); c.lineTo(px + Math.cos(t) * far, py + Math.sin(t) * far); c.stroke() }
    if (full()) {
      c.beginPath(); for (let r = 220; r < far; r += 220) for (let i = 0; i < 360; i += 2) { const t = (i / 360) * TAU, l = i % 10 ? 4 : 9; c.moveTo(px + Math.cos(t) * r, py + Math.sin(t) * r); c.lineTo(px + Math.cos(t) * (r + l), py + Math.sin(t) * (r + l)) } c.stroke()
      const r = rnd(77)
      for (let k = 0; k < 9; k++) {
        let x = r() * innerWidth, y = r() * innerHeight; const s = [[x, y]]; for (let i = 0; i < 5; i++) s.push([(x += 40 + r() * 80), (y += (r() - 0.5) * 130)])
        c.strokeStyle = rgb(light(B, 0.3), 0.13); c.beginPath(); s.forEach(([x, y]) => c.lineTo(x - b.x, y - b.y)); c.stroke()
        for (const [x, y] of s) { c.fillStyle = rgb(light(B, 0.6), 0.34); c.beginPath(); c.arc(x - b.x, y - b.y, 1.4 + r() * 1.8, 0, TAU); c.fill() }
      }
    }
  }
  lit(c, b, 0.9, 0.2, fillWith(c, out))
  // The visor's curve catches the light along the top.
  const s = new Path2D(); s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, 16); s.quadraticCurveTo(w * 0.5, 30, 0, 74); s.closePath()
  const k = c.createLinearGradient(0, 0, 0, 74); k.addColorStop(0, 'rgb(255 255 255 / .17)'); k.addColorStop(1, 'rgb(255 255 255 / .03)'); c.fillStyle = k; c.fill(s)
  c.restore()
  // Its coating goes from one color to the other around the edge.
  const co = c.createLinearGradient(0, 0, w, h); co.addColorStop(0, rgb(light(B, 0.35), 0.8)); co.addColorStop(0.35, rgb(light(A, 0.2), 0.35)); co.addColorStop(0.65, rgb(light(B, 0.1), 0.3)); co.addColorStop(1, rgb(light(A, 0.35), 0.85))
  c.strokeStyle = co; c.lineWidth = 1.5; c.stroke(visor(w, h, 1)); c.strokeStyle = 'rgb(255 255 255 / .2)'; c.lineWidth = 1; c.stroke(visor(w, h, rim))
  lit(c, b, 0.8, 0.5, strokeWith(c, visor(w, h, 1.2), 2))
  if (id !== 'play') { // the title's scale, bowed like a horizon
    c.strokeStyle = rgb(light(A, 0.4), 0.5); c.beginPath(); c.moveTo(22, 49); c.quadraticCurveTo(w / 2, 41, w - 22, 49); c.stroke()
  }
}
// ---- Deep Station
function porthole(c, w, h, b, id) {
  const [A] = hues(), f = full() ? 9 : 5, thick = full() ? 13 : 8, out = steps(w, h), inn = steps(w, h, f), deep = steps(w, h, f + thick)
  // The glass is so thick that its edge shows the room again, brighter and pushed in.
  c.save(); c.clip(ring(inn, deep), 'evenodd'); bend(c, b, 0.8); c.fillStyle = 'rgb(20 66 62 / .4)'; c.fillRect(0, 0, w, h); lit(c, b, 1, 0.3, fillWith(c, inn)); c.restore()
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgb(12 40 40 / .66)'); g.addColorStop(0.4, 'rgb(7 24 25 / .72)'); g.addColorStop(1, 'rgb(4 15 16 / .77)'); c.fillStyle = g; c.fill(deep)
  c.save(); c.clip(deep); lit(c, b, 0.9, 0.17, fillWith(c, out))
  if (st.detail !== 'None') { // light through moving water, and bubbles that were caught in the glass
    const r = rnd(id.length * 97 + id.charCodeAt(0)), T = Math.min(h * 0.5, 120), n = full() ? 1 : 0.55
    for (let y = 8; y < T; y += 15) { c.beginPath(); for (let x = -20; x <= w + 20; x += 12) { const u = x + b.x, v = y + b.y; c.lineTo(x, y + Math.sin(u / 61 + v / 19) * 7 + Math.sin(u / 23 - v / 31) * 4) } c.strokeStyle = rgb(light(A, 0.5), 0.17 * n * (1 - y / T)); c.lineWidth = 1.2 + 2.6 * (1 - y / T); c.stroke() }
    for (let i = 0; i < (w * h) / 26000 * n; i++) { const x = r() * w, y = r() * h, s = 1.2 + r() ** 3 * 5; c.strokeStyle = 'rgb(225 255 246 / .26)'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, s, 0, TAU); c.stroke(); c.fillStyle = 'rgb(255 255 255 / .5)'; c.beginPath(); c.arc(x - s * 0.35, y - s * 0.35, s * 0.24 + 0.3, 0, TAU); c.fill() }
  }
  c.restore()
  c.strokeStyle = 'rgb(214 255 242 / .34)'; c.lineWidth = 1; c.stroke(deep); c.strokeStyle = 'rgb(0 0 0 / .6)'; c.lineWidth = 3; c.stroke(inn)
  // Brass, darker underneath, and lit by whatever lamp is near.
  const m = c.createLinearGradient(0, 0, w * 0.35, h); [[0, 1], [0.18, 2], [0.42, 1], [0.6, 2], [0.85, 3], [1, 2]].forEach(([p, i]) => m.addColorStop(p, rgb(BRASS[i])))
  const band = ring(out, inn); c.fillStyle = m; c.fill(band, 'evenodd'); lit(c, b, 1.1, 0.55, fillWith(c, band, 'evenodd'))
  c.strokeStyle = rgb(BRASS[0], 0.75); c.lineWidth = 1; c.stroke(steps(w, h, 0.5)); if (full()) { c.strokeStyle = 'rgb(20 14 6 / .7)'; c.stroke(steps(w, h, f / 2)) }
  const rivet = (x, y, s = 2.6) => { c.fillStyle = 'rgb(16 11 5 / .8)'; c.beginPath(); c.arc(x, y + 0.8, s + 0.8, 0, TAU); c.fill(); const g = c.createRadialGradient(x - 1, y - 1, 0, x, y, s); g.addColorStop(0, rgb(BRASS[0])); g.addColorStop(1, rgb(BRASS[1])); c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill() }
  if (full()) {
    for (const y of [f / 2, h - f / 2]) { const n = Math.max(2, Math.round((w - 60) / 150)); for (let i = 0; i <= n; i++) rivet(30 + ((w - 60) * i) / n, y) }
    for (const x of [f / 2, w - f / 2]) { const n = Math.max(1, Math.round((h - 60) / 130)); for (let i = 0; i <= n; i++) rivet(x, 30 + ((h - 60) * i) / n) }
  }
  if (id !== 'play') { // a sunburst by the title, and a stepped line under it
    const x = w - f - thick - 40, y = 47; c.strokeStyle = rgb(BRASS[1], 0.9); c.lineWidth = 1.5
    for (let i = 0; i <= 8; i++) { const t = Math.PI + (i / 8) * Math.PI, l = i % 2 ? 17 : 25; c.beginPath(); c.moveTo(x + Math.cos(t) * 7, y + Math.sin(t) * 7); c.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); c.stroke() }
    c.beginPath(); c.arc(x, y, 5, Math.PI, 0); c.fillStyle = rgb(BRASS[0]); c.fill()
    c.beginPath(); c.moveTo(f + thick + 8, y); c.lineTo(w - f - thick - 8, y); c.moveTo(f + thick + 26, y + 4); c.lineTo(w - f - thick - 26, y + 4); c.stroke()
  }
}

// ---- covers
/** A cover as a planet. `on` gives it a ring, and `at` puts a moon where the song is. */
function planet(cv, s, on, at) {
  const [c, w] = fit(cv), m = w / 2, r = w * (on ? 0.33 : 0.42), [A] = hues(), rx = w * 0.485, ry = w * 0.13, tilt = -0.32
  const half = (a, b) => { if (!on) return; c.save(); c.translate(m, m); c.rotate(tilt); for (const [k, o] of [[1, 0.95], [0.9, 0.45]]) { c.strokeStyle = rgb(light(A, 0.45), o); c.lineWidth = Math.max(1.2, w / 90); c.beginPath(); c.ellipse(0, 0, rx * k, ry * k, 0, a, b); c.stroke() } c.restore() }
  const moon = () => { const t = at * TAU - Math.PI / 2, x = Math.cos(t) * rx, y = Math.sin(t) * ry; c.save(); c.translate(m, m); c.rotate(tilt); c.fillStyle = '#fff'; c.shadowColor = rgb(A); c.shadowBlur = 14; c.beginPath(); c.arc(x, y, w / 32, 0, TAU); c.fill(); c.restore() }, back = at != null && (at < 0.25 || at > 0.75)
  half(Math.PI, TAU); if (back) moon()
  c.save(); c.beginPath(); c.arc(m, m, r, 0, TAU); c.clip(); c.drawImage(s.cover, m - r, m - r, r * 2, r * 2)
  const g = c.createRadialGradient(m - r * 0.35, m - r * 0.4, r * 0.3, m, m, r * 1.08); g.addColorStop(0, 'rgb(255 255 255 / .16)'); g.addColorStop(0.45, 'rgb(4 6 20 / 0)'); g.addColorStop(1, 'rgb(4 6 20 / .72)'); c.fillStyle = g; c.fillRect(0, 0, w, w); c.restore()
  c.strokeStyle = rgb(light(s.a, 0.4), 0.8); c.lineWidth = 1.2; c.beginPath(); c.arc(m, m, r, 0, TAU); c.stroke()
  half(0, Math.PI); if (at != null && !back) moon()
}
/** Brass around a cover: an arched window, or a porthole with its bolts. */
function brass(cv, s, round) {
  const [c, w] = fit(cv), t = w * (round ? 0.075 : 0.045), shape = (i) => { const p = new Path2D(); if (round) p.arc(w / 2, w / 2, w / 2 - i, 0, TAU); else p.roundRect(i, i, w - 2 * i, w - 2 * i, [w / 2 - i, w / 2 - i, 2, 2].map((r) => Math.min(r, w * 0.36))); return p }
  c.save(); c.clip(shape(t)); c.drawImage(s.cover, t, t, w - 2 * t, w - 2 * t); const k = c.createLinearGradient(0, 0, w * 0.7, w); k.addColorStop(0, 'rgb(255 255 255 / .26)'); k.addColorStop(0.42, 'rgb(255 255 255 / .02)'); c.fillStyle = k; c.fillRect(0, 0, w, w); c.strokeStyle = 'rgb(0 0 0 / .6)'; c.lineWidth = t; c.stroke(shape(t)); c.restore()
  const g = c.createLinearGradient(0, 0, w, w); [[0, 0], [0.3, 1], [0.6, 2], [0.8, 1], [1, 3]].forEach(([p, i]) => g.addColorStop(p, rgb(BRASS[i]))); c.fillStyle = g; c.fill(ring(shape(0.5), shape(t)), 'evenodd')
  c.strokeStyle = rgb(BRASS[0], 0.7); c.lineWidth = 1; c.stroke(shape(1))
  if (round && w > 60) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, x = w / 2 + Math.cos(a) * (w / 2 - t / 2), y = w / 2 + Math.sin(a) * (w / 2 - t / 2); c.fillStyle = rgb(BRASS[3]); c.beginPath(); c.arc(x, y, 3.6, 0, TAU); c.fill(); c.fillStyle = rgb(BRASS[0]); c.beginPath(); c.arc(x - 0.5, y - 0.5, 2.3, 0, TAU); c.fill() }
}
const cover = (cv, s, on, big) => (orbit() ? planet(cv, s, on, big ? now.f : null) : brass(cv, s, big || cv.closest('.row')))

// ---- what's in the panes
const NAMES = ['Late shift', 'Loved', 'Rain', 'Drive', 'Sunday', 'New', 'Loud', 'Slow'], WORDS = ['Streetlight folding into the rain', 'I left my name on the last train', 'Every window hums a different key', 'Nobody up there is looking for me', 'Count the floors until the noise is gone', 'Wires singing what the wind got wrong']
$('#songs .body').append(el('<div class="row head"><span></span><span>Title</span><span>Artist</span><span>Album</span><span>Rating</span><span>Length</span></div>'))
const rows = Array.from({ length: 18 }, (_, i) => { const s = SONGS[i % 6], e = el(`<div class="row"><canvas></canvas><b>${s.title}</b><span>${s.artist}</span><span>${s.album}</span><span class="rate">${[0, 1, 2, 3, 4].map((n) => `<i class="${n < 2 + ((i * 7) % 4) ? 'y' : ''}"></i>`).join('')}</span><span>${time(s.len)}</span></div>`); e.onclick = () => { now.k = i % 6; now.t = 0; at = i; wear() }; $('#songs .body').append(e); return e })
let at = now.k
const lists = NAMES.map((n, i) => { const e = el(`<div class="pl"><canvas></canvas><b>${n}</b></div>`); $('#lists .body').append(e); return e })
WORDS.forEach((w, i) => $('#lyrics .body').append(el(`<p class="${i === 2 ? 'on' : ''}">${w}</p>`)))
for (const p of document.querySelectorAll('.pane')) p.prepend(el('<canvas class="glass"></canvas>'))

function wave() {
  const [c, w, h] = fit($('.wv canvas')), s = now.song, [A] = hues(), n = Math.floor(w / (orbit() ? 5 : 9)), m = h / 2
  for (let i = 0; i < n; i++) {
    const f = i / n, v = shapeAt(s, f), done = f < now.f, x = (i * w) / n
    if (orbit()) { c.fillStyle = done ? rgb(light(A, 0.3)) : 'rgb(204 210 238 / .34)'; c.beginPath(); c.roundRect(x, m - v * m * 0.92, 2.6, v * m * 1.84, 2); c.fill() }
    else { const k = Math.max(1, Math.round(v * 7)) * (h / 7.4); c.fillStyle = done ? rgb(light(A, 0.2)) : 'rgb(208 219 204 / .28)'; c.fillRect(x + 2, h - k * 0.86, 3, k * 0.86); c.fillRect(x, h - k * 0.7, 7, k * 0.7) }
  }
  const x = now.f * w
  if (orbit()) { c.fillStyle = '#fff'; c.shadowColor = rgb(A); c.shadowBlur = 16; c.beginPath(); c.arc(x, m, 7, 0, TAU); c.fill(); c.shadowBlur = 0 } else { c.fillStyle = rgb(BRASS[0]); c.fillRect(x - 1.5, 0, 3, h); c.beginPath(); c.moveTo(x, 9); c.lineTo(x + 7, 0); c.lineTo(x - 7, 0); c.fill() }
  $('.tt').firstElementChild.textContent = time(now.t); $('.tt').lastElementChild.textContent = time(s.len); if (orbit()) planet($('.art'), s, true, now.f)
}
async function wear() {
  document.body.className = `${now.look}${st.deco ? ' deco' : ''}`; document.body.style.setProperty('--a', light(vivid(hues()[0]), 0.42).map(Math.round).join(' '))
  bar(); await paintRoom()
  for (const p of document.querySelectorAll('.pane')) { const [c, w, h] = fit($('.glass', p)), b = p.getBoundingClientRect(); (orbit() ? visorGlass : porthole)(c, w, h, b, p.id) }
  rows.forEach((e, i) => { e.classList.toggle('on', i === at); cover($('canvas', e), SONGS[i % 6], i === at) })
  lists.forEach((e, i) => cover($('canvas', e), SONGS[(i * 5 + 2) % 6], i === 1)); cover($('.art'), now.song, true, true)
  $('.tx h2').textContent = now.song.title; $('.tx p').textContent = `${now.song.artist}, ${now.song.album}`; $('[data-play]').innerHTML = now.on ? ICON.pause : ICON.play; wave()
}
function bar() {
  const seg = (box, all, is, pick) => box.replaceChildren(...all.map(([v, n]) => { const b = el(`<button aria-pressed="${is(v)}"></button>`); b.append(n); b.onclick = () => { pick(v); wear() }; return b }))
  seg($('#rooms'), [['orbit', 'Orbit'], ['deep', 'Deep Station']], (v) => now.look === v, (v) => (now.look = v))
  seg($('#detail'), [['None', 'Plain'], ['Light', 'Light'], ['Full', 'Full']], (v) => st.detail === v, (v) => (st.detail = v))
  seg($('#covers'), SONGS.map((s, i) => { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').drawImage(s.cover, 0, 0, 64, 64); return [i, c] }), (v) => now.k === v, (v) => { now.k = at = v })
  $('#light').ariaPressed = now.lit; $('#deco').ariaPressed = st.deco
}
$('#light').onclick = () => { now.lit = !now.lit; wear() }; $('#deco').onclick = () => { st.deco = !st.deco; wear() }
$('[data-go="-1"]').innerHTML = ICON.prev; $('[data-go="1"]').innerHTML = ICON.next
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { now.k = at = (now.k + +b.dataset.go + 6) % 6; now.t = 0; wear() }
let last = 0
const tick = (t) => { if (!now.on) return; now.t += Math.min(3, Math.max(0, t - last) / 1000); last = t; if (now.t >= now.song.len) now.t = 0; wave(); requestAnimationFrame(tick) }
const go = () => { last = performance.now(); requestAnimationFrame(tick) }
$('[data-play]').onclick = () => { now.on = !now.on; $('[data-play]').innerHTML = now.on ? ICON.pause : ICON.play; if (now.on) go() }
$('.wv').onclick = (e) => { const b = $('.wv').getBoundingClientRect(); now.t = clamp((e.clientX - b.x) / b.width) * now.song.len; wave() }
let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(wear, 120) })
document.fonts.ready.then(wear); if (now.on) go()
