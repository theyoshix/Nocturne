// LoFi, second round: from what's in her picture.
VERSIONS.find((v) => v.name === 'Cassette').look = 'out'
/** How loud a stretch of the song gets. */
const peak = (s, a, b) => { let m = 0; for (let f = a; f < b; f += 0.004) m = Math.max(m, shapeAt(s, f)); return m }
const block = (c, x, y, w, h, r, f) => { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill() }
const inside = ([x, y, w, h], px, py, more = 6) => px > x - more && px < x + w + more && py > y - more && py < y + h + more
const HOUSE = {}

const skyline = {
  look: 'lofi', name: 'Rainy window', cls: 'rainy', html: words(clock) + keys,
  // The window sill's height, the picture that leans there, and the part of the city that's the song.
  at: { wide: { sill: 294, p: [38, 80, 214], s: [292, 152, 612, 142] }, tall: { sill: 556, p: [108, 46, 224], s: [24, 412, 392, 144] }, small: { sill: 122, p: [22, 20, 102], s: [146, 62, 336, 60] } },
  houses(s, w) {
    const key = `${s.seed}-${w}`; if (HOUSE[key]) return HOUSE[key]
    const r = rnd(s.seed * 3), l = []; for (let x = 0; x < w - 8;) { const b = Math.min(w - x, w < 350 ? 11 + r() * 9 : 17 + r() * 17); l.push({ x, w: b - 2, v: peak(s, x / w, (x + b) / w), roof: Math.floor(r() * 5), seed: Math.floor(r() * 1e6) }); x += b }
    return (HOUSE[key] = l)
  },
  draw(c, w, h, size) {
    const { sill, p: [X, Y, W], s: [sx, sy, sw, sh] } = this.at[size], s = now.song, [a, b] = hues(), e = change(), k = size === 'small' ? 0.55 : 1
    const g = c.createLinearGradient(0, 0, 0, sill); g.addColorStop(0, '#141a33'); g.addColorStop(0.62, rgb([0, 1, 2].map((i) => mix([52, 44, 84][i], b[i], 0.2)))); g.addColorStop(1, rgb([0, 1, 2].map((i) => mix([96, 62, 92][i], a[i], 0.34)))); c.fillStyle = g; c.fillRect(0, 0, w, sill)
    // Clouds, and the city further off.
    const r = rnd(77); for (let i = 0; i < 9; i++) { const x = r() * w, y = r() * sill * 0.6, R = 60 + r() * 120, q = c.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, 'rgb(190 190 230 / .09)'); q.addColorStop(1, 'rgb(190 190 230 / 0)'); c.fillStyle = q; c.fillRect(x - R, y - R, R * 2, R * 2) }
    for (let x = -4; x < w;) { const b = 16 + r() * 30, t = (34 + r() * 74) * k; c.fillStyle = 'rgb(46 40 78 / .8)'; c.fillRect(x, sill - t, b, t); c.fillStyle = 'rgb(255 220 180 / .2)'; for (let i = 0; i < 4; i++) c.fillRect(x + 3 + r() * (b - 8), sill - t + 6 + r() * (t - 12), 2.4, 3); x += b + 1 }
    // The song: every house is as tall as it's loud, and its windows light up when the song gets there.
    for (const o of this.houses(s, sw)) {
      const t = (12 * k + o.v * (sh - 14 * k)) * (0.25 + 0.75 * e), x = sx + o.x, y = sill - t, q = rnd(o.seed + 1); c.fillStyle = '#191529'; c.fillRect(x, y, o.w, t); c.fillStyle = 'rgb(255 255 255 / .13)'; c.fillRect(x, y, o.w, 1); c.fillRect(x, y, 1, t)
      c.fillStyle = '#191529'; if (k === 1 && o.roof === 1) c.fillRect(x + o.w / 2 - 0.8, y - 11, 1.6, 11); else if (o.roof === 2) c.fillRect(x + 3, y - 5 * k, o.w * 0.4, 5 * k); else if (o.roof === 3) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + o.w / 2, y - 7 * k); c.lineTo(x + o.w, y); c.fill() }
      const px = k === 1 ? 7 : 5, py = k === 1 ? 8.5 : 6.5, n = Math.max(1, Math.floor((o.w - 3) / px)), off = (o.w - n * px + (px - 4 * k - 0.6)) / 2
      for (let j = 0; y + 5 + j * py < sill - 5; j++) for (let i = 0; i < n; i++) { const v = q(), f = (o.x + off + i * px) / sw; c.fillStyle = f < now.f && v < 0.8 ? rgb(v < 0.5 ? light(a, 0.38) : v < 0.68 ? light(b, 0.4) : [255, 232, 190]) : 'rgb(120 116 160 / .24)'; c.fillRect(x + off + i * px, y + 5 + j * py, 4 * k + 0.6, 5 * k + 0.6) }
    }
    // Rain falls as long as music plays. Drops stay on the glass.
    const rain = rnd(5); c.strokeStyle = 'rgb(200 214 255 / .26)'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < w / 9; i++) { const v = 150 + rain() * 170, x0 = rain() * (w + 60), y = ((rain() * sill + now.turned * v) % (sill + 30)) - 20, x = x0 - y * 0.12, l = 9 + v / 22; c.moveTo(x, y); c.lineTo(x - l * 0.12, Math.min(sill, y + l)) } c.stroke()
    const drops = rnd(21); for (let i = 0; i < w / 11; i++) { const x = drops() * w, y = drops() * sill, R = (0.9 + drops() * 2.3) * (k === 1 ? 1 : 0.7); dot(c, x, y, R, 'rgb(205 220 255 / .2)'); dot(c, x - R * 0.3, y - R * 0.35, R * 0.35, 'rgb(255 255 255 / .75)') }
    // Where the song is: a light in the sky above the house it's at.
    const hx = sx + now.f * sw, o = this.houses(s, sw).findLast((o) => o.x <= now.f * sw), hy = sill - (12 * k + o.v * (sh - 14 * k)) - 13 * k; glow(c, hx, hy, 24 * k + 5, light(a, 0.3), 0.9); dot(c, hx, hy, 3.4 * k + 1, '#fff')
    // The sill, and the picture on it. In a tall pane it hangs from the frame.
    c.drawImage(wood(w, h), 0, 0, w, h - sill, 0, sill, w, h - sill); const t = c.createLinearGradient(0, sill, 0, h); t.addColorStop(0, 'rgb(255 220 190 / .3)'); t.addColorStop(0.09, 'rgb(255 220 190 / .06)'); t.addColorStop(1, 'rgb(0 0 0 / .3)'); c.fillStyle = t; c.fillRect(0, sill, w, h - sill)
    if (size === 'tall') { c.strokeStyle = '#d8c3a8'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(X + 26, Y); c.lineTo(X + W / 2, 9); c.lineTo(X + W - 26, Y); c.stroke(); dot(c, X + W / 2, 9, 4, '#e9dfcb') } else { const q = c.createLinearGradient(0, sill, 0, sill + 14 * k); q.addColorStop(0, 'rgb(0 0 0 / .6)'); q.addColorStop(1, 'rgb(0 0 0 / 0)'); c.fillStyle = q; c.fillRect(X - 4, sill, W + 12, 14 * k) }
    const m = 9 * k + 1; c.save(); c.shadowColor = 'rgb(0 0 0 / .6)'; c.shadowBlur = 16; c.shadowOffsetY = 5; block(c, X, Y, W, W, 3, '#7a4c36'); c.restore(); block(c, X + 1.5, Y + 1.5, W - 3, W - 3, 2, '#94624a'); if (e < 1) c.drawImage(SONGS[now.was].cover, X + m, Y + m, W - m * 2, W - m * 2); c.globalAlpha = e; c.drawImage(s.cover, X + m, Y + m, W - m * 2, W - m * 2); c.globalAlpha = 1; c.strokeStyle = 'rgb(30 12 12 / .7)'; c.lineWidth = 1.5; c.strokeRect(X + m, Y + m, W - m * 2, W - m * 2)
  },
  point(px, py, size) { const [x, y, w, h] = this.at[size].s; if (inside([x, y, w, h], px, py)) return { seek: clamp((px - x) / w) } },
}

const kit = {
  look: 'lofi', name: 'Model kit', cls: 'kit', html: words(clock) + keys,
  // The box, and the frame with the song's parts on it.
  at: { wide: { p: [30, 32, 250], s: [312, 150, 598, 112] }, tall: { p: [92, 30, 256], s: [26, 422, 388, 116] }, small: { p: [16, 17, 122], s: [156, 68, 326, 52] } },
  draw(c, w, h, size) {
    const { p: [X, Y, W], s: [sx, sy, sw, sh] } = this.at[size], s = now.song, [a, b] = hues(), e = change(), k = size === 'small' ? 0.6 : 1
    // The cutting mat.
    c.fillStyle = '#1d4a45'; c.fillRect(0, 0, w, h); for (const [n, o] of [[14, 0.1], [70, 0.32]]) { c.strokeStyle = `rgb(150 226 206 / ${o})`; c.lineWidth = 1; c.beginPath(); for (let x = 10.5; x < w; x += n) { c.moveTo(x, 10); c.lineTo(x, h - 10) } for (let y = 10.5; y < h; y += n) { c.moveTo(10, y); c.lineTo(w - 10, y) } c.stroke() }
    c.strokeStyle = 'rgb(150 226 206 / .5)'; c.lineWidth = 1.4; c.strokeRect(10, 10, w - 20, h - 20); c.strokeStyle = 'rgb(12 34 32 / .5)'; c.lineWidth = 1; const r = rnd(14); c.beginPath(); for (let i = 0; i < 9; i++) { const x = r() * w, y = r() * h; c.moveTo(x, y); c.lineTo(x + r() * 90 - 45, y + r() * 60 - 30) } c.stroke()
    // The box, with the cover as its art.
    const H = W * 1.13, m = 5 * k; c.save(); c.translate(X + W / 2, Y + H / 2); c.rotate(-0.022 + (1 - e) * 0.06); c.globalAlpha = 0.3 + 0.7 * e; c.translate(-W / 2, -H / 2)
    c.shadowColor = 'rgb(0 0 0 / .55)'; c.shadowBlur = 18; c.shadowOffsetX = 5; c.shadowOffsetY = 9; block(c, 0, 0, W, H, 3, '#f1ece2'); c.shadowColor = 'transparent'
    c.drawImage(s.cover, m, m, W - m * 2, W - m * 2); c.fillStyle = rgb(dark(s.a, 0.12)); c.fillRect(m, W - m + 2 * k, W * 0.24, H - W - 2 * k); c.textBaseline = 'middle'; const by = W - m + 2 * k + (H - W - 2 * k) / 2 + 1; c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `700 ${19 * k + 1}px Tektur`; c.fillText('1:1', m + W * 0.12, by); c.fillStyle = '#2a2030'; c.textAlign = 'left'; c.font = `600 ${15 * k + 3}px Saira Semi Condensed`; c.fillText(cutTo(c, s.album, W * 0.66), W * 0.29, by)
    c.strokeStyle = 'rgb(255 255 255 / .5)'; c.lineWidth = 1; c.strokeRect(0.5, 0.5, W - 1, H - 1); c.restore()
    // The frame the parts come on.
    const pipe = 6 * k + 1, bare = [214, 218, 226], runner = (off, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.roundRect(sx + off, sy + off, sw, sh, 9 * k); c.stroke() }
    runner(3, 'rgb(0 0 0 / .4)', pipe); runner(0, '#a4abb8', pipe); runner(-1, '#eef1f6', pipe * 0.36)
    const n = Math.round(sw / (k === 1 ? 17 : 13)), step = (sw - 14 * k) / n, mid = sy + sh / 2, room = sh / 2 - pipe - 5 * k, q = rnd(s.seed * 5)
    for (let i = 0; i < n; i++) {
      const f = i / n, t = (0.2 + peak(s, f, f + 1 / n) * 0.8) * room, x = sx + 7 * k + i * step + 1.5, pw = step - 3.5, done = clamp((now.f - f) * n), kind = Math.floor(q() * 4)
      c.strokeStyle = '#a4abb8'; c.lineWidth = 1.8 * k + 0.4; c.beginPath(); c.moveTo(x + pw / 2, sy + pipe / 2); c.lineTo(x + pw / 2, mid - t); c.moveTo(x + pw / 2, mid + t); c.lineTo(x + pw / 2, sy + sh - pipe / 2); c.stroke()
      block(c, x + 2, mid - t + 3, pw, t * 2, 3 * k, 'rgb(0 0 0 / .34)')
      const part = (col) => { block(c, x, mid - t, pw, t * 2, [kind === 1 ? pw / 2 : 3 * k, 3 * k, kind === 2 ? pw / 2 : 3 * k, 3 * k], rgb(col)); block(c, x + 1.2, mid - t + 1.2, pw * 0.3, t * 2 - 2.4, 2 * k, rgb(light(col, 0.55), 0.8)); if (t > 13 * k) { c.fillStyle = rgb(dark(col, 0.5), 0.55); if (kind === 0) c.fillRect(x + 2, mid - 0.7, pw - 4, 1.4); else if (kind === 3) { c.beginPath(); c.arc(x + pw / 2, mid, pw * 0.2, 0, TAU); c.fill() } else c.fillRect(x + 2, mid - t * 0.4, pw - 4, 1.4) } }
      part(bare); if (done > 0) { c.save(); c.beginPath(); c.rect(x, mid - t - 1, pw * done, t * 2 + 2); c.clip(); part(i % 7 === 3 ? b : a); c.restore() }
    }
    // Where the song is: the tip of a marker pen, painting.
    const hx = clamp(sx + 7 * k + now.f * (sw - 14 * k), sx, sx + sw); c.save(); c.translate(hx, mid); c.rotate(0.55); c.scale(k, k); block(c, 3, -72, 15, 56, [4, 4, 2, 2], 'rgb(0 0 0 / .3)'); c.fillStyle = rgb(a); c.beginPath(); c.moveTo(0, 0); c.lineTo(-4, -8); c.lineTo(4, -8); c.fill(); block(c, -5, -20, 10, 13, 2, '#3a3442'); block(c, -7.5, -76, 15, 57, [4, 4, 2, 2], '#f1ece2'); block(c, -7.5, -76, 15, 13, [4, 4, 0, 0], rgb(a)); block(c, -5, -60, 3, 38, 1, '#fff'); c.restore()
  },
  point(px, py, size) { const [x, y, w, h] = this.at[size].s; if (inside([x, y, w, h], px, py)) return { seek: clamp((px - x) / w) } },
}

const lights = {
  look: 'lofi', name: 'String lights', cls: 'bulbs', html: words(clock) + keys,
  // The photo, and the hooks the wire hangs from.
  at: { wide: { p: [54, 106, 194], n: 40, hooks: [[-6, 20], [292, 44], [604, 30], [948, 22]] }, tall: { p: [106, 104, 228], n: 34, hooks: [[-6, 24], [146, 30], [298, 28], [448, 20]] }, small: { p: [28, 46, 92], n: 26, hooks: [[-6, 8], [150, 18], [330, 13], [508, 9]] } },
  /** The wire: evenly spaced places along it, from 0 to 1. */
  wire(size) {
    this.lines ??= {}; if (this.lines[size]) return this.lines[size]
    const { hooks } = this.at[size], sag = { wide: 44, tall: 26, small: 20 }[size], l = []; let long = 0
    for (let i = 0; i + 1 < hooks.length; i++) { const [x0, y0] = hooks[i], [x1, y1] = hooks[i + 1]; for (let q = 0; q < 60; q++) { const f = q / 60, x = mix(x0, x1, f), y = mix(y0, y1, f) + 4 * f * (1 - f) * sag, p = l.at(-1); if (p) long += Math.hypot(x - p[0], y - p[1]); l.push([x, y, long]) } }
    for (const p of l) p[2] /= long
    return (this.lines[size] = l)
  },
  on(size, f) { const l = this.wire(size), g = 0.03 + f * 0.94, i = Math.max(1, l.findIndex((p) => p[2] >= g)), p = l[i - 1], q = l[i], m = (g - p[2]) / (q[2] - p[2]); return [mix(p[0], q[0], m), mix(p[1], q[1], m)] },
  draw(c, w, h, size) {
    const { p: [X, Y, W], n, hooks } = this.at[size], s = now.song, [a, b] = hues(), e = change(), k = size === 'small' ? 0.58 : size === 'tall' ? 0.85 : 1, l = this.wire(size), of = (i) => (i % 3 === 1 ? b : a)
    // Boards painted dark, catching the light of the bulbs that are on.
    c.fillStyle = '#2a1a30'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 62) { c.fillStyle = `rgb(255 220 240 / ${((x / 62) % 3) * 0.012})`; c.fillRect(x, 0, 62, h); c.fillStyle = 'rgb(0 0 0 / .34)'; c.fillRect(x, 0, 2, h); c.fillStyle = 'rgb(255 220 240 / .07)'; c.fillRect(x + 2, 0, 1, h) }
    c.save(); c.globalCompositeOperation = 'screen'; for (let i = 0; i < n; i += 2) if (i / n < now.f) { const [x, y] = this.on(size, i / n); glow(c, x, y + 14 * k, (70 + 80 * shapeAt(s, i / n)) * k, of(i), 0.24) } c.restore()
    c.strokeStyle = '#120a16'; c.lineWidth = 3 * k + 0.6; c.beginPath(); l.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); for (const [x, y] of hooks.slice(1, -1)) { dot(c, x, y - 1, 4.5 * k, '#d8b98f'); dot(c, x - 1, y - 2, 1.6 * k, '#fff') }
    // The photo hangs by a peg.
    const H = W * 1.13; let top = l[0]; for (const p of l) if (Math.abs(p[0] - X - W / 2) < Math.abs(top[0] - X - W / 2)) top = p
    // One bulb for each part of the song, bigger where it's louder.
    for (let i = 0; i < n; i++) {
      const f = i / n, [x, y] = this.on(size, f), v = peak(s, f, f + 1 / n), R = (4.2 + v * 5.4) * k, far = now.f - f, lit = far > 0 ? clamp(far * n * 1.4) : 0, o = of(i), cy = y + 6 * k + R
      if (Math.abs(x - X - W / 2) < 15 * k) continue
      if (lit) glow(c, x, cy, R * (far < 1 / n ? 6.5 : 4), light(o, 0.15), lit * (far < 1 / n ? 1 : 0.7)); c.fillStyle = '#120a16'; c.fillRect(x - 2.6 * k, y - 1, 5.2 * k, 8 * k)
      c.beginPath(); c.ellipse(x, cy, R * 0.86, R * 1.12, 0, 0, TAU); c.fillStyle = lit ? rgb(light(o, 0.3)) : rgb([0, 1, 2].map((j) => mix([74, 56, 80][j], o[j], 0.3))); c.fill(); if (lit) dot(c, x, cy + R * 0.1, R * 0.5, rgb(light(o, 0.88), lit)); else dot(c, x - R * 0.3, cy - R * 0.4, R * 0.22, 'rgb(255 255 255 / .6)')
    }
    c.save(); c.translate(top[0], top[1]); c.rotate(Math.sin(e * 9) * (1 - e) * 0.16 - 0.018); const py = Y - top[1]; c.shadowColor = 'rgb(0 0 0 / .6)'; c.shadowBlur = 18; c.shadowOffsetY = 8; c.fillStyle = '#efe7da'; c.fillRect(-W / 2, py, W, H); c.shadowColor = 'transparent'; const m = W * 0.055; if (e < 1) c.drawImage(SONGS[now.was].cover, -W / 2 + m, py + m, W - m * 2, W - m * 2); c.globalAlpha = e; c.drawImage(s.cover, -W / 2 + m, py + m, W - m * 2, W - m * 2); c.globalAlpha = 1
    block(c, -6 * k, -9 * k, 12 * k, py + 22 * k, 2, '#c99a67'); block(c, -6 * k, -9 * k, 5 * k, py + 22 * k, 2, '#e4bd8c'); c.fillStyle = '#6d6470'; c.fillRect(-7 * k, 5 * k, 14 * k, 3 * k); c.restore()
  },
  point(px, py, size) { let best = 34, at = null; for (let f = 0; f <= 1; f += 0.004) { const [x, y] = this.on(size, f), d = Math.hypot(px - x, py - y - 10); if (d < best) { best = d; at = f } } if (at !== null) return { seek: at } },
}
VERSIONS.splice(3, 0, skyline, kit, lights)
