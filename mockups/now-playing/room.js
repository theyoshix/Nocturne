// The rooms, the covers, and the light that falls on panes. Shared by every version.
const $ = (s, e = document) => e.querySelector(s), TAU = Math.PI * 2
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild }
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, f) => a + (b - a) * f
const rnd = (s) => () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
const rgb = (c, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`
const vivid = (c) => { const m = Math.max(...c, 1); return c.map((v) => 255 * (v / m) ** 1.7) }
const light = (c, f) => c.map((v) => mix(v, 255, f)), dark = (c, f) => c.map((v) => v * (1 - f))
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const ICON = {
  prev: '<svg viewBox="0 0 24 24"><path d="M6 5h3v14H6zM20 5v14L10 12z"/></svg>', next: '<svg viewBox="0 0 24 24"><path d="M15 5h3v14h-3zM4 5v14l10-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l14-8z"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4.500v16H6zM13.500 4H18v16h-4.500z"/></svg>',
  mix: '<svg viewBox="0 0 24 24"><path d="M17 4l4 4-4 4V9.500h-2l-2.500 3-1.700-2L14 7h3zM3 7h5l7 10h2v-2.500l4 4-4 4V20h-3.500L6.500 9.500H3zM3 17h3.500l1.800-2.300 1.600 2.200L8 20H3z"/></svg>',
  loop: '<svg viewBox="0 0 24 24"><path d="M7 6h10V3l5 4.500L17 12V9H8v3H5V8a2 2 0 0 1 2-2zM17 18H7v3l-5-4.500L7 12v3h9v-3h3v4a2 2 0 0 1-2 2z"/></svg>',
  loud: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l6 5V4L7 9zM16 8a5 5 0 0 1 0 8z"/></svg>',
}

const SONGS = [
  { title: 'Paper Mirage', artist: 'Mono Ghost', album: 'Chrome Tongues', len: 233, a: [236, 92, 190], b: [120, 214, 92], seed: 5 },
  { title: 'Static Transit', artist: 'Ilse Varga', album: 'Chrome Lagoon', len: 337, a: [250, 146, 74], b: [58, 196, 186], seed: 11 },
  { title: 'Glass Lagoon', artist: 'Hex Parade', album: 'Night Shift', len: 152, a: [90, 236, 226], b: [92, 120, 244], seed: 23 },
  { title: 'Signals from the Lower Deck', artist: 'Marrow & Pine', album: 'Late Trains', len: 286, a: [255, 92, 96], b: [255, 206, 92], seed: 37 },
  { title: 'Velvet Districts', artist: 'Rook & Wire', album: 'Afterhours', len: 201, a: [164, 122, 255], b: [255, 120, 170], seed: 41 },
  { title: 'Pale Signal', artist: 'Anna Voss', album: 'White Noise', len: 264, a: [222, 226, 232], b: [140, 160, 186], seed: 53 },
]
for (const s of SONGS) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), r = rnd(s.seed)
  c.width = c.height = 320
  const g = x.createLinearGradient(0, 0, 320, 320); g.addColorStop(0, rgb(dark(s.a, 0.72))); g.addColorStop(1, rgb(dark(s.b, 0.62))); x.fillStyle = g; x.fillRect(0, 0, 320, 320)
  x.fillStyle = rgb(s.a); x.beginPath(); x.arc(90 + r() * 140, 100 + r() * 60, 58 + r() * 40, 0, TAU); x.fill()
  x.fillStyle = rgb(s.b, 0.92); x.beginPath(); x.moveTo(0, 210 + r() * 40); x.lineTo(320, 150 + r() * 90); x.lineTo(320, 320); x.lineTo(0, 320); x.fill()
  x.fillStyle = rgb(light(s.a, 0.55)); x.beginPath(); x.arc(60 + r() * 200, 60 + r() * 60, 16 + r() * 14, 0, TAU); x.fill()
  x.strokeStyle = rgb(light(s.b, 0.4), 0.5); x.lineWidth = 3; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(0, 236 + i * 18); x.lineTo(320, 206 + i * 22); x.stroke() }
  s.cover = c
  // Its shape: quiet at both ends, with verses and choruses.
  const n = 260; s.shape = Array.from({ length: n }, (_, i) => { const f = i / n, part = [0.45, 0.6, 0.95, 0.55, 1, 0.4, 0.98, 0.5][Math.floor(f * 8)]; return clamp(part * (0.55 + r() * 0.45) * Math.min(1, f * 14, (1 - f) * 10), 0.05) })
}
const shapeAt = (s, f) => s.shape[Math.floor(clamp(f, 0, 0.9999) * s.shape.length)]

// ---- what's going on
const now = { k: 0, t: 71, on: true, vol: 0.5, mix: false, loop: false, lit: true, look: 'holo', get song() { return SONGS[this.k] }, get f() { return this.t / this.song.len }, next: (n) => SONGS[(now.k + n) % SONGS.length] }
/** The room's two colors, or what the look has without a cover. */
const OWN = { holo: [[143, 230, 255], [120, 190, 255]], lofi: [[109, 185, 255], [255, 192, 112]] }
const hues = () => (now.lit ? [now.song.a, now.song.b] : OWN[now.look])

const ROOMS = {
  holo: { src: 'observatory', at: [0.5, 1], lamps: [[0.5, 1.02, 0, 1.25], [0.125, 0.2, 0, 0.8], [0.285, 0.29, 0, 0.6], [0.715, 0.29, 0, 0.6], [0.875, 0.2, 0, 0.8], [0.99, 0.55, 1, 0.9], [0.19, 0.6, 1, 0.6]] },
  lofi: { src: 'lofi', at: [0.5, 0.3], lamps: [[0.68, 0.02, 0, 1], [0.91, 0.02, 0, 1], [0.2, 0.39, 1, 1.35]] },
}
const pics = {}
const pic = (n) => (pics[n] ??= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = `../../app/src/scenes/${n}.webp` }))
let turn = 0
async function paintRoom() {
  const me = ++turn, r = ROOMS[now.look], [room, sheet] = await Promise.all([pic(r.src), pic(`${r.src}-light`)])
  if (me !== turn) return
  const W = 2560, H = 1440, cv = $('#room'), c = cv.getContext('2d'), one = document.createElement('canvas'), o = one.getContext('2d'), [a, b] = hues().map(vivid)
  cv.width = one.width = W; cv.height = one.height = H; cv.style.objectPosition = r.at.map((v) => `${v * 100}%`).join(' ')
  c.drawImage(room, 0, 0); c.globalCompositeOperation = 'lighter'
  for (const [i, k] of [a, b].entries()) { o.globalCompositeOperation = 'copy'; o.drawImage(sheet, 0, H * i, W, H, 0, 0, W, H); o.globalCompositeOperation = 'multiply'; o.fillStyle = rgb(k); o.fillRect(0, 0, W, H); c.drawImage(one, 0, 0) }
  c.globalAlpha = 0.5; c.drawImage(sheet, 0, H * 2, W, H, 0, 0, W, H)
}
/** Where a room's lamps are on the screen. The picture fills it, so some of it's cut off. */
function lamps() {
  const r = ROOMS[now.look], w = innerWidth, h = innerHeight, k = Math.max(w / 16, h / 9), W = k * 16, H = k * 9, [a, b] = hues()
  return r.lamps.map(([x, y, n, s]) => ({ x: x * W - (W - w) * r.at[0], y: y * H - (H - h) * r.at[1], c: n ? b : a, s, r: s * h * 0.62 }))
}
/** Light on a pane: its edge glows where it faces a lamp, some of it lies on the surface, and the shadow falls the other way. */
function shine(p) {
  const b = p.getBoundingClientRect(), l = lamps(), g = (a, k) => l.map((m) => `radial-gradient(circle ${Math.round(m.r * k)}px at ${Math.round(m.x - b.x)}px ${Math.round(m.y - b.y)}px, ${rgb(light(m.c, 0.25), clamp(a * m.s))}, transparent)`).join(',')
  $('.rim', p).style.background = g(1, 1.25)
  $('.sheen', p).style.background = g(0.34, 1)
  let sx = 0, sy = 0
  for (const m of l) { const dx = b.x + b.width / 2 - m.x, dy = b.y + b.height / 2 - m.y, d = Math.hypot(dx, dy) + 80; sx += (dx / d) * m.s * (300 / d); sy += (dy / d) * m.s * (300 / d) }
  p.style.setProperty('--sx', `${Math.round(clamp(sx * 16, -26, 26))}px`); p.style.setProperty('--sy', `${Math.round(clamp(sy * 16, -26, 26))}px`)
}

// ---- drawing
/** A canvas as sharp as the screen, or with big pixels when `px` says how big. */
function fit(cv, px = 0) {
  const w = cv.clientWidth, h = cv.clientHeight, k = px ? 1 / px : devicePixelRatio, W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), c = cv.getContext('2d')
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  c.setTransform(px ? 1 : k, 0, 0, px ? 1 : k, 0, 0); c.clearRect(0, 0, w, h); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'
  return px ? [c, W, H] : [c, w, h]
}
