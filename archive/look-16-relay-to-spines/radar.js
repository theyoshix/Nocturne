// Radar. Every song is a blip: years run round the dial, tempo runs outwards. The sweep lights each one as it passes. Point to see what
// it is and click to find it in the list. Filtering leaves only what matches lit.
import { fitted } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { halves, hit, show, touch } from './half.js'
import { chips, ply, power, still } from './kit.js'
import './radar.css'

const TAU = Math.PI * 2, Y0 = 2004, YN = 23, lo = 55, hi = 142
export default async function radar(root) {
  let A, G, dots = [], live = new Set(), hot = null, now, near = new Set()
  const plan = (api) => { dots = api.all.map((t) => { const j = ((t.seed * 7919) % 997) / 997; return { t, a: ((t.album.year - Y0 + 0.1 + j * 0.8) / YN) * TAU - Math.PI / 2, r: 0.16 + ((t.bpm - lo) / (hi - lo)) * 0.84, s: 1.3 + Math.min(1, t.plays / 100) * 2.6 } }) }
  function draw({ now: s, lv, lite }) {
    if (!G) return; const [c] = fitted(A.$('.cv')), { cx, cy, R } = G, sw = lite ? -1 : (s * 0.8) % TAU; c.globalCompositeOperation = 'lighter'
    let g = c.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, '#1b7ea855'); g.addColorStop(1, '#1b7ea812'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill()
    c.strokeStyle = tone.light; c.font = `500 ${G.fs}px 'Saira Semi Condensed'`; c.textAlign = 'center'; c.textBaseline = 'middle'
    for (const b of [60, 80, 100, 120, 140]) { const r = (0.16 + ((b - lo) / (hi - lo)) * 0.84) * R; c.globalAlpha = 0.3; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke() }
    for (let i = 0; i < YN; i++) { const a = (i / YN) * TAU - Math.PI / 2; c.globalAlpha = 0.16; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.13, cy + Math.sin(a) * R * 0.13); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke(); const m = a + TAU / YN / 2; if (A.small && i % 2) continue; c.globalAlpha = hot?.i === i ? 1 : 0.85; c.fillStyle = hot?.i === i ? WHITE : '#c4e4f0'; c.fillText(A.small ? `’${String(Y0 + i).slice(2)}` : Y0 + i, cx + Math.cos(m) * (R + G.pad), cy + Math.sin(m) * (R + G.pad)) }
    c.lineWidth = 2; c.globalAlpha = 0.95; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke(); c.lineWidth = 12; c.globalAlpha = 0.12; c.stroke(); c.lineWidth = 1.6; c.globalAlpha = 0.6; c.beginPath(); for (let i = 0; i < 180; i++) { const a = (i / 180) * TAU, v = 3 + (lite ? 0.3 : lv[i % 48]) * 9; c.moveTo(cx + Math.cos(a) * (R + 3), cy + Math.sin(a) * (R + 3)); c.lineTo(cx + Math.cos(a) * (R + 3 + v), cy + Math.sin(a) * (R + 3 + v)) } c.stroke()
    if (!lite) { const w = c.createConicGradient(sw - Math.PI / 2, cx, cy); w.addColorStop(0, '#0000'); w.addColorStop(0.78, '#0000'); w.addColorStop(1, tone.light); c.fillStyle = w; c.globalAlpha = 0.42; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); const a = sw - Math.PI / 2; c.strokeStyle = WHITE; c.globalAlpha = 0.9; c.lineWidth = 2; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke() }
    let me = null; for (const d of dots) { const on = live.has(d.t), x = cx + Math.cos(d.a) * d.r * R, y = cy + Math.sin(d.a) * d.r * R; if (d.t === now) me = [x, y]; const lag = lite ? 9 : (((sw - d.a - Math.PI / 2) % TAU) + TAU) % TAU, fl = Math.exp(-lag * 2.4); c.fillStyle = near.has(d.t) || fl > 0.45 ? WHITE : tone.light; c.globalAlpha = on ? 0.5 + fl * 0.5 : 0.07; const r = d.s * G.k * (1 + (on ? fl * 1.1 : 0)); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); if (on && fl > 0.3) { c.globalAlpha = fl * 0.2 * G.k; c.beginPath(); c.arc(x, y, r * 3.4, 0, 7); c.fill() } }
    c.globalCompositeOperation = 'source-over'; if (me) { const q = lite ? 0.5 : (s * 0.9) % 1; c.globalAlpha = 1; c.fillStyle = SPARK; c.beginPath(); c.arc(...me, 5.5, 0, 7); c.fill(); c.strokeStyle = SPARK; c.lineWidth = 2; c.globalAlpha = 1 - q; c.beginPath(); c.arc(...me, 7 + q * 22, 0, 7); c.stroke() }
    if (hot?.d) { const { d } = hot, x = cx + Math.cos(d.a) * d.r * R, y = cy + Math.sin(d.a) * d.r * R; c.globalAlpha = 1; c.strokeStyle = WHITE; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 10, 0, 7); c.stroke() }
    c.font = `600 ${G.fs}px 'Saira Semi Condensed'`; for (const b of [80, 100, 120, 140]) { const y = cy - (0.16 + ((b - lo) / (hi - lo)) * 0.84) * R; c.globalAlpha = 0.8; c.fillStyle = '#04121b'; c.fillRect(cx - 16, y - 9, 32, 18); c.globalAlpha = 1; c.fillStyle = '#c4e4f0'; c.fillText(b, cx, y) }
  }
  const again = () => { if (power.lite && A) draw(still) }
  const find = (x, y) => { const dx = x - G.cx, dy = y - G.cy, r = Math.hypot(dx, dy); if (r > G.R + 34) return null; if (r > G.R + 2) { const i = Math.floor((((Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU) / TAU) * YN); return { i, say: `${Y0 + i}: ${A.all.filter((t) => t.album.year === Y0 + i).length} songs` } } let best, d0 = 11; for (const d of dots) { if (!live.has(d.t)) continue; const q = Math.hypot(G.cx + Math.cos(d.a) * d.r * G.R - x, G.cy + Math.sin(d.a) * d.r * G.R - y); if (q < d0) { d0 = q; best = d } } return best ? { d: best, say: `${best.t.title}, ${best.t.artist}, ${best.t.album.year}, ${best.t.bpm} bpm` } : null }
  const seen = (api) => { const a = Math.ceil(api.first()); near = new Set(api.items.slice(a, a + Math.floor(api.box.clientHeight / api.rowH))); again() }
  await deck(root, `<canvas class="cv"></canvas>${hit}${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2801, floor: 0.9, warm: 0.03, glow: [0.25, 0.5] }),
    layout(api) { A = api; const g = halves(api, root, { tall: 0.45, small: 0.35 }), pad = api.small ? 16 : 28; G = { ...g, cx: g.x + g.w / 2, cy: g.y + g.h / 2, R: Math.min(g.w, g.h) / 2 - pad - 12, pad, fs: api.small ? 12 : 15, k: Math.min(g.w, g.h) / 590 }; if (!dots.length) plan(api) },
    built(api) { live = new Set(api.items); seen(api) }, moved: seen, draw, track(t) { now = t },
  })
  touch(root, find, (k) => { if (k.d) show(A, A.items.indexOf(k.d.t)); else A.narrow(String(Y0 + k.i), (t) => t.album.year === Y0 + k.i) }, (k) => { hot = k; again() })
}
