// Hologram: instruments of the observatory.
const VERSIONS = []
const words = (more = '') => `<div class="tx"><h1 data-is="title"></h1><p data-is="by"></p>${more}</div>`
const clock = '<p class="tt"><span data-is="at"></span><i></i><span data-is="len"></span></p>'
const keys = `<div class="keys"><button data-do="mix" aria-label="Shuffle">${ICON.mix}</button><button data-do="prev" aria-label="Previous">${ICON.prev}</button><button data-do="play" class="pp" aria-label="Play or pause"></button><button data-do="next" aria-label="Next">${ICON.next}</button><button data-do="loop" aria-label="Repeat">${ICON.loop}</button><label class="vol">${ICON.loud}<input type="range" min="0" max="100" aria-label="Volume"></label></div>`
const ring = (c, x, y, r, col, w = 1, a = 0, b = TAU) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, a, b); c.stroke() }
const dot = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }
const glow = (c, x, y, r, col, a = 0.8) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgb(col, a)); g.addColorStop(0.35, rgb(col, a * 0.3)); g.addColorStop(1, rgb(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2) }
const spoke = (c, x, y, a, r1, r2) => { c.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2) }
const disc = (c, s, x, y, r) => { c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); c.drawImage(s.cover, x - r, y - r, r * 2, r * 2); c.restore() }
const ease = (f) => 1 - (1 - clamp(f)) ** 3
/** How far the change to this song has come, from 0 to 1. */
const change = () => ease((performance.now() - now.since) / 750)
/** Where on a ring that begins at the top, from 0 to 1. */
const round = (x, y) => ((Math.atan2(y, x) / TAU + 1.25) % 1)

VERSIONS.push({
  look: 'holo', name: 'Orrery', cls: 'orrery', html: words(clock) + keys,
  // The first slot is the middle. The others are where the next songs wait: distance, angle and size.
  at: {
    wide: { x: 196, y: 180, r: 94, slots: [[540, -0.18, 27], [612, 0.17, 23], [684, -0.11, 19], [760, 0.12, 14]] },
    tall: { x: 220, y: 226, r: 92, slots: [[168, 0.75, 20], [184, 2.5, 17], [200, 3.75, 14], [250, 5, 10]] },
    small: { x: 86, y: 85, r: 44, slots: [[372, 0, 20], [440, -0.1, 14], [470, 0.1, 10], [500, 0, 8]] },
  },
  draw(c, w, h, size) {
    const { x, y, r, slots } = this.at[size], s = now.song, [a, b] = hues().map((k) => light(k, 0.3)), k = size === 'small' ? 0.55 : 1, r1 = r + 22 * k + 6, len = 24 * k
    for (const [i, [R]] of slots.slice(0, 3).entries()) {
      ring(c, x, y, R, rgb(b, 0.42 - i * 0.07), 1.2)
      c.strokeStyle = rgb(b, 0.3); c.lineWidth = 1; c.beginPath(); const n = Math.round(R * 0.7); for (let j = 0; j < n; j++) spoke(c, x, y, (j / n) * TAU, R, R + (j % 10 ? 3 : 8)); c.stroke()
    }
    glow(c, x, y, r * 2.1, a, 0.3)
    // The song's shape, all the way round.
    const n = size === 'small' ? 90 : 180
    for (const on of [false, true]) { c.beginPath(); for (let i = 0; i < n; i++) if (i / n < now.f === on) spoke(c, x, y, (i / n) * TAU - TAU / 4, r1, r1 + 2 + shapeAt(s, i / n) * len); c.strokeStyle = on ? rgb(a) : rgb(b, 0.38); c.lineWidth = on ? 2.4 : 1.5; c.stroke() }
    ring(c, x, y, r1 - 4, rgb(b, 0.5)); ring(c, x, y, r1 - 4, rgb(a), 2.5, -TAU / 4, now.f * TAU - TAU / 4)
    // The next songs, each going in by one when a song ends.
    const e = change(), spot = (i) => { if (!i) return [x, y, r]; const [R, A, d] = slots[i - 1], q = A - now.f * (size === 'tall' ? 0.5 : 0.05); return [x + Math.cos(q) * R, y + Math.sin(q) * R, d] }
    if (e < 1) { c.globalAlpha = 1 - e; disc(c, SONGS[now.was], x, y, r * (1 - e * 0.3)); c.globalAlpha = 1 }
    this.hits = []
    for (let i = 3; i >= 0; i--) {
      const from = spot(i + 1), to = spot(i), [px, py, pr] = from.map((v, j) => mix(v, to[j], e)), t = now.next(i)
      if (i) { glow(c, px, py, pr * 2, light(t.a, 0.2), 0.5); this.hits.push([px, py, pr + 5, i]) }
      disc(c, t, px, py, pr); ring(c, px, py, pr, rgb(i ? light(t.a, 0.4) : a, 0.95), i ? 1.5 : 2)
    }
    // Glass over the middle, and the little planet that's the song itself.
    const g = c.createLinearGradient(x - r, y - r, x + r * 0.4, y + r * 0.6); g.addColorStop(0, 'rgb(255 255 255 / .34)'); g.addColorStop(0.42, 'rgb(255 255 255 / .05)'); g.addColorStop(0.43, 'rgb(255 255 255 / 0)'); dot(c, x, y, r - 1, g)
    const q = now.f * TAU - TAU / 4, hx = x + Math.cos(q) * (r1 - 4), hy = y + Math.sin(q) * (r1 - 4); glow(c, hx, hy, 20 * k + 6, a, 0.9); dot(c, hx, hy, 5 * k + 1.5, '#fff')
    if (this.over) { const [px, py, pr, i] = this.hits.find((m) => m[3] === this.over) ?? []; if (i) tag(c, w, h, px, py - pr - 16, now.next(i).title) }
  },
  point(px, py, size, press) {
    const { x, y, r } = this.at[size], d = Math.hypot(px - x, py - y), hit = this.hits?.find(([hx, hy, hr]) => Math.hypot(px - hx, py - hy) < hr)
    this.over = hit?.[3] ?? 0
    if (hit) return press ? { go: hit[3] } : { hot: true }
    if (d > r && d < r + 60) return { seek: round(px - x, py - y) }
  },
})
/** A name next to something that's pointed at. */
function tag(c, w, h, x, y, s) {
  c.font = '600 16px Saira Semi Condensed'; const W = c.measureText(s).width + 18, X = clamp(x - W / 2, 6, w - W - 6), Y = clamp(y - 14, 6, h - 34)
  c.fillStyle = 'rgb(6 14 26 / .94)'; c.strokeStyle = rgb(light(hues()[0], 0.3)); c.lineWidth = 1.2; c.beginPath(); c.roundRect(X, Y, W, 28, 5); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(s, X + 9, Y + 15)
}

VERSIONS.push({
  look: 'holo', name: 'Eyepiece', cls: 'eyepiece', html: words(clock) + keys,
  // The eyepiece, and the engraved barrel that turns under its mark.
  at: { wide: { x: 146, y: 134, r: 108, d: [0, 268, 940, 92] }, tall: { x: 220, y: 192, r: 158, d: [0, 548, 440, 92] }, small: { x: 86, y: 85, r: 66, d: [170, 118, 330, 52] } },
  draw(c, w, h, size) {
    const { x, y, r, d: [X, Y, W, H] } = this.at[size], s = now.song, [a, b] = hues().map((k) => light(k, 0.3)), e = change()
    glow(c, x, y, r * 1.7, a, 0.35)
    // A new song comes into focus.
    c.save(); c.beginPath(); c.arc(x, y, r - 9, 0, TAU); c.clip(); c.drawImage(s.cover, x - r + 9, y - r + 9, (r - 9) * 2, (r - 9) * 2)
    if (e < 1) for (const m of [1, 2, 3]) { c.globalAlpha = 0.45 * (1 - e); const o = (1 - e) * 13 * m; c.drawImage(s.cover, x - r - o, y - r - o, (r + o) * 2, (r + o) * 2) }
    c.globalAlpha = 1; const v = c.createRadialGradient(x, y, r * 0.62, x, y, r); v.addColorStop(0, 'rgb(0 0 0 / 0)'); v.addColorStop(1, 'rgb(0 4 12 / .72)'); c.fillStyle = v; c.fillRect(x - r, y - r, r * 2, r * 2)
    c.strokeStyle = 'rgb(255 255 255 / .55)'; c.lineWidth = 1; c.beginPath(); for (let q = 0; q < 4; q++) { spoke(c, x, y, (q * TAU) / 4, r * 0.62, r); for (let m = 0; m < 5; m++) { const l = r * (0.62 + m * 0.07), A = (q * TAU) / 4, ox = Math.cos(A) * l, oy = Math.sin(A) * l, k = m % 2 ? 3 : 6; c.moveTo(x + ox - Math.sin(A) * k, y + oy + Math.cos(A) * k); c.lineTo(x + ox + Math.sin(A) * k, y + oy - Math.cos(A) * k) } } c.stroke(); c.restore()
    // The whole song, as the ring around it.
    ring(c, x, y, r - 4, 'rgb(4 10 20 / .9)', 10); ring(c, x, y, r + 1, rgb(b, 0.7)); ring(c, x, y, r - 9, rgb(b, 0.7)); ring(c, x, y, r - 4, rgb(a), 6, -TAU / 4, now.f * TAU - TAU / 4)
    // The barrel: 40 seconds on each side of now.
    const cx = X + W / 2, R = W / 2 + 2, span = 40, g = c.createLinearGradient(X, 0, X + W, 0); for (const [o, l] of [[0, 0.92], [0.5, 0.42], [1, 0.92]]) g.addColorStop(o, `rgb(3 9 20 / ${l})`); c.fillStyle = g; c.fillRect(X, Y, W, H)
    const put = (t) => { const q = ((t - now.t) / span) * (TAU / 4); return Math.abs(q) < TAU / 4 ? [cx + Math.sin(q) * R, Math.cos(q)] : null }, small = H < 60, low = Y + H - (small ? 5 : 8), tall = small ? 24 : 42
    c.font = `600 ${small ? 15 : 17}px Saira Semi Condensed`; c.textAlign = 'center'; c.textBaseline = 'top'
    for (let t = Math.max(0, Math.ceil((now.t - span) * 2) / 2); t <= Math.min(s.len, now.t + span); t += 0.5) {
      const p = put(t); if (!p || p[1] < 0.12) continue
      c.fillStyle = t <= now.t ? rgb(a, p[1]) : rgb(b, p[1] * 0.55); const v = 3 + shapeAt(s, t / s.len) * tall; c.fillRect(p[0] - 1.4 * p[1], low - v, 2.8 * p[1], v)
      if (t % 5 === 0) { c.fillStyle = rgb([230, 244, 255], p[1] * 0.8); c.fillRect(p[0] - 0.7, Y + 1, 1.4, t % 10 ? 6 : 11) }
      if (t % 10 === 0 && p[1] > 0.45 && Math.abs(p[0] - cx) > 12) { c.fillStyle = rgb([235, 246, 255], p[1] ** 2); c.fillText(time(t), p[0], Y + (small ? 7 : 14)) }
    }
    c.fillStyle = rgb(b, 0.75); c.fillRect(X, Y, W, 1.2); glow(c, cx, Y + H / 2, H * 0.7, a, 0.45); c.fillStyle = '#fff'; c.fillRect(cx - 1.2, Y, 2.4, H); c.beginPath(); c.moveTo(cx - 8, Y); c.lineTo(cx + 8, Y); c.lineTo(cx, Y + 11); c.fill()
  },
  point(px, py, size, press, drag) {
    const { x, y, r, d: [X, Y, W, H] } = this.at[size], d = Math.hypot(px - x, py - y)
    if (drag?.turn || (py > Y && py < Y + H && px > X)) return { turn: (-40 / (TAU / 4)) / (W / 2) }
    if (d < r + 6 && d > r - 22) return { seek: round(px - x, py - y) }
  },
})

VERSIONS.push({
  look: 'holo', name: 'Star chart', cls: 'chart', html: '<img data-is="cover" alt="">' + words(clock) + keys,
  at: { wide: [296, 34, 612, 168], tall: [28, 48, 384, 216], small: [168, 12, 308, 48] },
  /** A song's constellation: its loud moments, joined up. The same every time. */
  stars(s) {
    if (s.stars) return s.stars
    const r = rnd(s.seed * 7), n = 21, l = []
    for (let i = 0; i <= n; i++) { const f = i / n, v = shapeAt(s, f); l.push([f, clamp(0.9 - v * 0.78 + (r() - 0.5) * 0.22 + (i % 2 ? 0.12 : 0), 0.04, 0.96), v]) }
    const side = l.flatMap((p, i) => (i % 4 === 2 ? [[i, clamp(p[0] + (r() - 0.3) * 0.07), clamp(p[1] + (p[1] > 0.5 ? -0.42 : 0.42) * (0.6 + r() * 0.4), 0.02, 0.98), 0.3 + r() * 0.4]] : []))
    return (s.stars = { l, side, far: Array.from({ length: 150 }, () => [r(), r(), r()]) })
  },
  draw(c, w, h, size) {
    const [X, Y, W, H] = this.at[size], s = now.song, [a, b] = hues().map((k) => light(k, 0.35)), { l, side, far } = this.stars(s), k = size === 'small' ? 0.6 : 1, e = change()
    for (const [fx, fy, m] of far) dot(c, fx * w, fy * (size === 'tall' ? 300 : h), 0.5 + m, `rgb(230 242 255 / ${0.12 + m * 0.4})`)
    glow(c, X + W * 0.28, Y + H * 0.6, H * 1.3, hues()[0], 0.3); glow(c, X + W * 0.74, Y + H * 0.35, H * 1.2, hues()[1], 0.28)
    // The chart's own lines, bent like the sky.
    c.strokeStyle = rgb(b, 0.24); c.lineWidth = 1; c.beginPath(); for (let i = 0; i <= 4; i++) { const y = Y + (H * i) / 4; c.moveTo(X, y + 14 * k); c.quadraticCurveTo(X + W / 2, y - 14 * k, X + W, y + 14 * k) } for (let i = 0; i <= 8; i++) { const x = X + (W * i) / 8, o = (i - 4) * 5 * k; c.moveTo(x - o, Y); c.lineTo(x + o, Y + H) } c.stroke()
    const at = ([f, v]) => [X + f * W, Y + v * H], i0 = Math.min(l.length - 2, Math.floor(now.f * (l.length - 1))), p0 = at(l[i0]), p1 = at(l[i0 + 1]), q = now.f * (l.length - 1) - i0, hx = mix(p0[0], p1[0], q), hy = mix(p0[1], p1[1], q), upto = X + W * e
    c.save(); c.beginPath(); c.rect(0, 0, upto + 6, h); c.clip()
    const line = (pts, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke() }
    line(l.map(at), rgb(b, 0.55), 1.3); for (const [i, f, v] of side) line([at(l[i]), at([f, v])], rgb(b, l[i][0] < now.f ? 0.75 : 0.35), 1)
    const done = [...l.slice(0, i0 + 1).map(at), [hx, hy]]; line(done, rgb(a, 0.28), 7 * k); line(done, rgb(light(a, 0.3)), 2.4 * k + 0.4)
    const star = (x, y, m, lit) => { if (lit) glow(c, x, y, (9 + m * 13) * k, a, 0.75); dot(c, x, y, (1.5 + m * 2.5) * k + 0.3, lit ? '#fff' : rgb(b, 0.8)) }
    for (const p of l) star(...at(p), p[2], p[0] <= now.f); for (const [i, f, v, m] of side) star(...at([f, v]), m * 0.7, l[i][0] <= now.f)
    c.restore()
    // Where the song is: the brightest star of them all.
    glow(c, hx, hy, 38 * k, a, 1); c.fillStyle = '#fff'; for (const [L, T] of [[26, 1.6], [1.6, 26]]) { c.beginPath(); c.moveTo(hx - L * k, hy); c.lineTo(hx, hy - T * k); c.lineTo(hx + L * k, hy); c.lineTo(hx, hy + T * k); c.fill() } dot(c, hx, hy, 4.5 * k + 0.5, '#fff')
  },
  point(px, py, size) { const [X, Y, W, H] = this.at[size]; if (px > X - 8 && px < X + W + 8 && py > Y - 8 && py < Y + H + 8) return { seek: clamp((px - X) / W) } },
})
