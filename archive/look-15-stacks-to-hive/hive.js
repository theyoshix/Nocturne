// Hive. Your albums as a honeycomb of covers, growing outwards from the middle in sorted order. Filter or search and it regrows with
// just what's left, larger. Music ripples out through the cells.
import { albums, el, fitted } from '../shared.js'
import { clamp, deck, room, songs, tone } from './glow.js'
import { ink, looking, wash } from './hue.js'
import { chips, lineup, ply, power, put, still } from './kit.js'
import './hive.css'

const S3 = Math.sqrt(3), DIR = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]
/** Cells of a hexagonal spiral: [column, row, ring]. */
const spiral = (n) => { const out = [[0, 0, 0]]; for (let r = 1; out.length < n; r++) { let q = 0, s = -r; for (let d = 0; d < 6; d++) for (let k = 0; k < r && out.length < n; k++) { out.push([q, s, r]); q += DIR[d][0]; s += DIR[d][1] } } return out }
export default async function hive(root) {
  let A, G, line = [], size = 40, on, hot, now
  const cap = () => { const a = hot ?? on; if (!a) return; A.$('.cap b').textContent = a.title; A.$('.cap span').textContent = `${a.artist}, ${a.year}` }
  const cell = (a) => { if (a.cell) return a.cell; const b = el(`<button class="cell" aria-label="Only ${a.title}, ${a.artist}"><i><img alt="" src="${a.coverUrl}"></i></button>`); b.onclick = () => A.narrow(a.title, (t) => t.album === a); b.onpointerenter = () => { hot = a; cap() }; b.onpointerleave = () => { hot = null; cap() }; return (a.cell = b) }
  function grow(api) {
    line = lineup(api); if (!G) return; const cells = spiral(Math.max(1, line.length)), pts = cells.map(([q, r, k]) => [S3 * (q + r / 2), 1.5 * r, k]), mx = Math.max(...pts.map((p) => Math.abs(p[0]))) + 0.9, my = Math.max(...pts.map((p) => Math.abs(p[1]))) + 1.02; size = Math.min(G.w / 2 / mx, G.h / 2 / my, 120)
    line.forEach((a, i) => { const [x, y, k] = pts[i]; a.pt = [x * size, y * size, k]; const b = cell(a); b.style.transform = `translate(${(x * size).toFixed(1)}px,${(y * size).toFixed(1)}px) scale(${((size * 0.965) / 100).toFixed(3)})`; b.classList.remove('gone'); b.inert = false; if (!b.isConnected) api.$('.comb').append(b) })
    const keep = new Set(line); for (const a of albums) if (a.cell && !keep.has(a)) { a.cell.classList.add('gone'); a.cell.inert = true } moved(api); if (power.lite) draw(still)
  }
  const moved = (api) => { if (!api.items.length || !G) return; const a = api.items[looking(api)].album; if (a !== on) { on?.cell?.classList.remove('on'); on = a; a.cell?.classList.add('on'); cap(); if (power.lite) draw(still) } }
  function draw({ now: s, lv, lite }) {
    if (!G || !line.length) return; const [c] = fitted(A.$('.cv')); c.globalCompositeOperation = 'lighter'; c.translate(G.cx, G.cy); const g = c.createRadialGradient(0, 0, 0, 0, 0, G.h * 0.7); g.addColorStop(0, `rgb(from ${tone.light} r g b / .25)`); g.addColorStop(0, '#3fdcc840'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(-G.w, -G.h, G.w * 2, G.h * 2)
    c.strokeStyle = tone.light; const hex = (x, y, r) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i + 0.5) * (Math.PI / 3); c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r) } c.closePath() }
    for (const a of line) { if (!a.pt) continue; const [x, y, k] = a.pt, v = lite ? 0.25 : Math.max(0, Math.sin(s * 4.2 - k * 1.1)) ** 3 * (0.35 + lv[1]) + lv[(k * 5) % 48] * 0.3; hex(x, y, size * (1.0 + v * 0.035)); c.globalAlpha = 0.35 + v * 0.65; c.lineWidth = 1.4 + v * 3.4; c.stroke() }
    if (now?.pt && line.includes(now)) { hex(now.pt[0], now.pt[1], size * 1.02); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.strokeStyle = '#ff9a5c'; c.lineWidth = 2.5; c.stroke() }
  }
  for (const a of albums) a.cell = null
  await deck(root, `${wash}<canvas class="cv"></canvas><div class="comb" aria-label="Albums in this list"></div><section class="cap" aria-hidden="true"><b></b><span></span></section>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2111, floor: 0.88, warm: 0.05, glow: [0.28, 0.45] }),
    layout(api) { A = api; ink(root, 'aqua'); const { W, H, small } = api, wide = W >= 1120, foot = small ? 146 : 170, top = small ? 48 : 54, h = wide ? H - foot - top - 40 : H * (small ? 0.33 : 0.42), w = wide ? W * 0.5 - 30 : W - (small ? 16 : 32); G = { w, h, cx: wide ? W * 0.25 + 4 : W / 2, cy: top + h / 2 }; const st = wide ? 56 : top + h + 10; api.$('.songs').classList.add('at'); put(root, { cx: G.cx, cy: G.cy, ct: wide ? top + h + 4 : top + h - 40, sl: wide ? W * 0.5 + 6 : small ? 8 : 16, sw: wide ? W * 0.5 - 28 : W - (small ? 16 : 32), st, sh: H - st - foot }); if (api.items.length) grow(api) },
    built: grow, moved, draw, track(t) { now = t.album },
  })
}
