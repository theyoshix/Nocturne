// LoFi: things on her desk.
const HAND = "'Ink Free', 'Segoe Print', cursive"
/** Something that takes a while to draw and stays the same, like wood. */
const kept = {}, keep = (key, w, h, make) => (kept[key] ??= (() => { const c = document.createElement('canvas'), k = 2; c.width = w * k; c.height = h * k; const x = c.getContext('2d'); x.scale(k, k); make(x, w, h); return c })())
const wood = (w, h) => keep(`wood${w}x${h}`, w, h, (c) => {
  const r = rnd(9); c.fillStyle = '#4a2b22'; c.fillRect(0, 0, w, h)
  for (let y = -10; y < h + 10; y += 1.5) { const v = r(); c.strokeStyle = v > 0.5 ? `rgb(120 72 50 / ${v * 0.32})` : `rgb(26 12 12 / ${(1 - v) * 0.36})`; c.lineWidth = 0.6 + r() * 1.6; c.beginPath(); for (let x = 0; x <= w; x += 20) { const o = Math.sin(x / 150 + y / 46) * 7 + Math.sin(x / 47 + y / 21) * 2; x ? c.lineTo(x, y + o) : c.moveTo(x, y + o) } c.stroke() }
})
const cutTo = (c, s, max) => { if (c.measureText(s).width <= max) return s; while (s && c.measureText(`${s}…`).width > max) s = s.slice(0, -1); return `${s.trim()}…` }
/** Turns for as long as music plays, and stops with it. */
const spin = (perSecond) => now.turned * perSecond * TAU

VERSIONS.push({
  look: 'lofi', name: 'Cassette', cls: 'tape', html: words(clock) + keys,
  at: { wide: { t: [24, 23, 490], s: [540, 172, 372, 50] }, tall: { t: [22, 48, 396], s: [22, 426, 396, 52] }, small: { t: [16, 18, 210], s: [244, 74, 238, 34] } },
  draw(c, w, h, size) {
    const { t: [X, Y, W], s: [sx, sy, sw, sh] } = this.at[size], u = W / 100, s = now.song, [a, b] = hues(), box = (x, y, w, h, r, f) => { c.fillStyle = f; c.beginPath(); c.roundRect(x * u, y * u, w * u, h * u, r * u); c.fill() }
    c.save(); c.translate(X, Y)
    c.shadowColor = 'rgb(0 0 0 / .6)'; c.shadowBlur = 22; c.shadowOffsetY = 9; box(0, 0, 100, 64, 3.5, rgb(dark(s.b, 0.66))); c.shadowColor = 'transparent'
    const g = c.createLinearGradient(0, 0, 0, 64 * u); g.addColorStop(0, rgb(light(s.b, 0.35), 0.5)); g.addColorStop(0.1, rgb(s.b, 0.24)); g.addColorStop(1, 'rgb(0 0 0 / .32)'); box(0, 0, 100, 64, 3.5, g)
    c.strokeStyle = rgb(light(s.b, 0.45), 0.7); c.lineWidth = 1.4; c.beginPath(); c.roundRect(0.7, 0.7, 100 * u - 1.4, 64 * u - 1.4, 3.5 * u); c.stroke()
    // The label: paper, with the cover on it and the album written by hand.
    box(5.5, 4.5, 89, 44, 2, '#e9dfcb'); c.save(); c.beginPath(); c.roundRect(5.5 * u, 16 * u, 89 * u, 32.5 * u, [0, 0, 2 * u, 2 * u]); c.clip(); c.drawImage(s.cover, 0, 84, 320, 117, 5.5 * u, 16 * u, 89 * u, 32.5 * u); c.restore()
    c.fillStyle = '#2b2030'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = `700 ${7.4 * u}px ${HAND}`; c.fillText(cutTo(c, s.album, 72 * u), 16 * u, 10.6 * u)
    box(8, 6.6, 6, 7, 1, '#2b2030'); c.fillStyle = '#e9dfcb'; c.font = `700 ${5.4 * u}px Tektur`; c.textAlign = 'center'; c.fillText('A', 11 * u, 10.4 * u)
    // The window, with the tape going from the left reel to the right one.
    const wx = 25, wy = 23, ww = 50, wh = 18; box(wx - 1, wy - 1, ww + 2, wh + 2, 4, 'rgb(20 12 20 / .88)'); c.save(); c.beginPath(); c.roundRect(wx * u, wy * u, ww * u, wh * u, 3.2 * u); c.clip(); c.fillStyle = '#1a1119'; c.fill()
    const lo = 6.6, hi = 19, size2 = (f) => Math.sqrt(mix(lo * lo, hi * hi, f)), hubs = [[36, 1 - now.f], [64, now.f]], cy = 32
    for (const [x, f] of hubs) { const R = size2(f); dot(c, x * u, cy * u, R * u, '#573329'); for (let q = lo + 1; q < R; q += 1.15) ring(c, x * u, cy * u, q * u, 'rgb(20 8 8 / .34)', 0.5 * u); ring(c, x * u, cy * u, R * u, '#9a6550', 0.35 * u) }
    c.restore()
    for (const [x, f] of hubs) { const q = spin(0.32 * (12 / size2(f))); dot(c, x * u, cy * u, 5.9 * u, '#efe6d8'); dot(c, x * u, cy * u, 4 * u, '#1a1119'); c.strokeStyle = '#efe6d8'; c.lineWidth = 1.5 * u; c.beginPath(); for (let i = 0; i < 6; i++) spoke(c, x * u, cy * u, (i / 6) * TAU - q, 2.4 * u, 4.6 * u); c.stroke() }
    c.fillStyle = 'rgb(255 255 255 / .07)'; c.beginPath(); c.moveTo(44 * u, wy * u); c.lineTo(60 * u, wy * u); c.lineTo(52 * u, (wy + wh) * u); c.lineTo(36 * u, (wy + wh) * u); c.fill()
    // The thick part at the bottom, its holes, and the screws.
    c.fillStyle = 'rgb(0 0 0 / .26)'; c.beginPath(); c.moveTo(20 * u, 64 * u); c.lineTo(23 * u, 51.5 * u); c.lineTo(77 * u, 51.5 * u); c.lineTo(80 * u, 64 * u); c.fill(); c.strokeStyle = rgb(light(s.b, 0.4), 0.4); c.lineWidth = 1; c.stroke()
    for (const x of [30, 41, 59, 70]) dot(c, x * u, 58.5 * u, (x === 30 || x === 70 ? 2 : 1.5) * u, '#120b12')
    for (const [x, y] of [[3, 3], [97, 3], [3, 61], [97, 61]]) { dot(c, x * u, y * u, 1.3 * u, 'rgb(255 255 255 / .45)'); c.fillStyle = 'rgb(0 0 0 / .55)'; c.fillRect((x - 0.9) * u, (y - 0.18) * u, 1.8 * u, 0.36 * u) }
    c.restore()
    // The song on a strip of tape, passing the head.
    c.fillStyle = '#3a211c'; c.fillRect(sx, sy, sw, sh); c.fillStyle = 'rgb(255 214 180 / .18)'; c.fillRect(sx, sy, sw, 1.5); c.fillRect(sx, sy + sh - 1.5, sw, 1.5)
    const n = Math.floor(sw / 5); for (let i = 0; i < n; i++) { const v = 2 + shapeAt(s, i / n) * (sh - 12); c.fillStyle = i / n < now.f ? rgb(light(a, 0.25)) : 'rgb(240 206 178 / .42)'; c.fillRect(sx + i * 5 + 1, sy + (sh - v) / 2, 3, v) }
    const hx = sx + now.f * sw; c.fillStyle = '#efe6d8'; c.fillRect(hx - 2, sy - 6, 4, sh + 12); c.beginPath(); c.roundRect(hx - 8, sy - 10, 16, 7, 2); c.fill()
  },
  point(px, py, size) { const [x, y, w, h] = this.at[size].s; if (px > x - 6 && px < x + w + 6 && py > y - 10 && py < y + h + 10) return { seek: clamp((px - x) / w) } },
})

VERSIONS.push({
  look: 'lofi', name: 'Turntable', cls: 'table', html: words(clock) + keys,
  at: { wide: [188, 180, 154], tall: [184, 214, 162], small: [84, 85, 70] },
  arm(size) { const [x, y, R] = this.at[size], px = x + R * 1.2, py = y - R * 0.74, L = R * 1.3, d = Math.hypot(px - x, py - y), rn = mix(R * 0.95, R * 0.56, now.f); return [px, py, Math.atan2(y - py, x - px) - Math.acos((L * L + d * d - rn * rn) / (2 * L * d)), L] },
  draw(c, w, h, size) {
    const [x, y, R] = this.at[size], s = now.song, [a, b] = hues(), e = change()
    c.drawImage(wood(w, h), 0, 0, w, h)
    c.save(); c.shadowColor = 'rgb(0 0 0 / .7)'; c.shadowBlur = 24; c.shadowOffsetY = 8; dot(c, x, y, R * 1.05, '#241a20'); c.restore(); ring(c, x, y, R * 1.045, 'rgb(255 255 255 / .3)', 1.5)
    dot(c, x, y, R, '#0d0a10')
    // Loud parts of a song really do look different on a record.
    const n = Math.round(R * 0.42 / 1.3); for (let i = 0; i < n; i++) { const f = i / n, v = shapeAt(s, f); ring(c, x, y, R * (0.97 - 0.42 * f), f < now.f ? rgb(light(a, 0.1), 0.22 + v * 0.55) : `rgb(210 205 225 / ${0.05 + v * 0.17})`, 0.9) }
    // The lamps' light lies still on it, however it turns.
    c.save(); c.beginPath(); c.arc(x, y, R * 0.985, 0, TAU); c.clip(); c.globalCompositeOperation = 'screen'; for (const [q, k] of [[-0.9, a], [2.24, b]]) { const g = c.createConicGradient(q - 0.42, x, y); g.addColorStop(0, rgb(k, 0)); g.addColorStop(0.067, rgb(light(k, 0.3), 0.5)); g.addColorStop(0.134, rgb(k, 0)); g.addColorStop(1, rgb(k, 0)); c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2) } c.restore()
    c.save(); c.translate(x, y); c.rotate(spin(33.3 / 60)); if (e < 1) { c.globalAlpha = 1; disc(c, SONGS[now.was], 0, 0, R * 0.5); c.globalAlpha = e } disc(c, s, 0, 0, R * 0.5); c.restore(); ring(c, x, y, R * 0.5, 'rgb(0 0 0 / .6)', 2); dot(c, x, y, R * 0.035 + 1, '#e8e2ea')
    // The arm. It lies where the song is.
    const [px, py, q, L] = this.arm(size), k = R / 154, tx = px + Math.cos(q) * L, ty = py + Math.sin(q) * L
    const pole = (o, col, lw) => { c.strokeStyle = col; c.lineWidth = lw * k; c.lineCap = 'round'; c.beginPath(); c.moveTo(px - Math.cos(q) * 34 * k + o, py - Math.sin(q) * 34 * k + o); c.lineTo(tx + o, ty + o); c.stroke(); c.lineCap = 'butt' }
    dot(c, px + 3, py + 5, 29 * k, 'rgb(0 0 0 / .4)'); dot(c, px, py, 27 * k, '#39303a'); ring(c, px, py, 27 * k, 'rgb(255 255 255 / .35)', 1.2); pole(5 * k, 'rgb(0 0 0 / .4)', 7); pole(0, '#d9d2dc', 6); pole(-1, '#fff', 1.6)
    dot(c, px, py, 11 * k, '#efe9f0'); c.save(); c.translate(px, py); c.rotate(q); c.fillStyle = '#1d161f'; c.beginPath(); c.roundRect(-44 * k, -10 * k, 20 * k, 20 * k, 4 * k); c.fill(); c.translate(L, 0); c.rotate(0.3); c.fillStyle = '#efe9f0'; c.beginPath(); c.roundRect(-8 * k, -8 * k, 30 * k, 16 * k, 3 * k); c.fill(); c.fillStyle = rgb(a); c.fillRect(12 * k, -8 * k, 6 * k, 16 * k); c.restore()
  },
  point(px, py, size) { const [x, y, R] = this.at[size], d = Math.hypot(px - x, py - y) / R; if (d > 0.5 && d < 1.03) return { seek: clamp((0.95 - d) / 0.39) } },
})

VERSIONS.push({
  look: 'lofi', name: 'Sketchbook', cls: 'sketch', html: words() + keys,
  // The photo (where, how big, how crooked), and the drawing of the song.
  at: { wide: { p: [62, 38, 232, -0.045], s: [348, 172, 556, 84] }, tall: { p: [93, 44, 254, 0.035], s: [34, 446, 372, 78] }, small: { p: [34, 18, 112, -0.05], s: [176, 78, 300, 36] } },
  draw(c, w, h, size) {
    const { p: [X, Y, W, turn], s: [sx, sy, sw, sh] } = this.at[size], s = now.song, [a, b] = hues(), k = W / 232, e = change()
    c.fillStyle = 'rgb(74 58 88 / .28)'; for (let y = 16; y < h; y += 18) for (let x = 16; x < w; x += 18) c.fillRect(x, y, 1.6, 1.6)
    // Rings down the side.
    for (let y = 22; y < h - 8; y += 27) { dot(c, 13, y, 4.5, 'rgb(40 26 40 / .75)'); c.strokeStyle = '#8d8796'; c.lineWidth = 3; c.beginPath(); c.arc(4, y - 3, 10, -0.9, 1.05); c.stroke(); c.strokeStyle = '#f4f1f6'; c.lineWidth = 1; c.beginPath(); c.arc(4, y - 4, 10, -0.9, 0.7); c.stroke() }
    const H = W * 1.13; c.save(); c.translate(X + W / 2, Y + H / 2); c.rotate(turn + (1 - e) * 0.12); c.translate(0, (1 - e) * -26); c.globalAlpha = 0.25 + e * 0.75
    c.shadowColor = 'rgb(30 14 34 / .55)'; c.shadowBlur = 16; c.shadowOffsetY = 6; c.fillStyle = '#faf6ee'; c.fillRect(-W / 2, -H / 2, W, H); c.shadowColor = 'transparent'; const m = W * 0.055; c.drawImage(s.cover, -W / 2 + m, -H / 2 + m, W - m * 2, W - m * 2)
    const strip = (x, y, q, col) => { c.save(); c.translate(x, y); c.rotate(q); c.globalAlpha *= 0.82; c.fillStyle = col; c.fillRect(-36 * k, -11 * k, 72 * k, 22 * k); c.fillStyle = 'rgb(255 255 255 / .4)'; for (let i = -3; i < 4; i++) c.fillRect((i * 11 - 2) * k, -11 * k, 4 * k, 22 * k); c.restore() }
    strip(-W / 2 + 6 * k, -H / 2 + 6 * k, -0.75, rgb(light(a, 0.2))); strip(W / 2 - 6 * k, -H / 2 + 6 * k, 0.75, rgb(light(b, 0.2))); c.restore()
    // The song in pencil, colored in as far as it's played.
    const r = rnd(s.seed), n = Math.floor(sw / 5.4), mid = sy + sh / 2, ink = dark(a, 0.18); c.lineCap = 'round'
    for (let i = 0; i < n; i++) { const f = i / n, v = 2 + shapeAt(s, f) * (sh / 2 - 2), x = sx + i * 5.4 + r() * 1.6, o = (r() - 0.5) * 3; if (f < now.f) { c.strokeStyle = rgb(ink, 0.8); c.lineWidth = 4.6; c.beginPath(); c.moveTo(x + 1.5, mid - v); c.lineTo(x - 0.5, mid + v); c.stroke() } c.strokeStyle = `rgb(52 40 64 / ${f < now.f ? 0.85 : 0.55})`; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x + 1.2 + o * 0.3, mid - v - o); c.lineTo(x - 0.6, mid + v + r() * 3); c.stroke() }
    c.lineCap = 'butt'
    // An arrow says where, with the time by it.
    const hx = sx + now.f * sw, low = size !== 'small'; c.strokeStyle = '#34283f'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(hx, sy - 5); c.lineTo(hx + 1, sy + sh + 5); c.stroke()
    c.font = `700 ${low ? 21 : 17}px ${HAND}`; c.fillStyle = '#34283f'; c.textBaseline = 'top'; c.textAlign = 'right'; const end = time(s.len), ew = c.measureText(end).width; if (low) { c.fillText(end, sx + sw, sy + sh + 8); c.textAlign = 'center'; c.fillText(time(now.t), clamp(hx, sx + 18, sx + sw - ew - 34), sy + sh + 8) }
  },
  point(px, py, size) { const [x, y, w, h] = this.at[size].s; if (px > x - 6 && px < x + w + 6 && py > y - 6 && py < y + h + 6) return { seek: clamp((px - x) / w) } },
})
