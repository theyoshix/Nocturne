// Voxel. The cover of the album you're looking at, rebuilt from 1,600 columns of light standing on a projector. Bright parts stand
// taller, and the whole thing rises and falls with the music.
import { fitted } from '../shared.js'
import { deck, room, songs, SPARK, tone } from './glow.js'
import { halves } from './half.js'
import { looking } from './hue.js'
import { chips, ply, power, still } from './kit.js'
import './voxel.css'

const N = 40
export default async function voxel(root) {
  let A, G, on, born = 0, cells = null, lastF = 0; const px = document.createElement('canvas'); px.width = px.height = N; const pc = px.getContext('2d', { willReadFrequently: true })
  function open(a) { if (!a || a === on) return; on = a; const im = new Image(); im.onload = () => { if (on !== a) return; pc.drawImage(im, 0, 0, N, N); const d = pc.getImageData(0, 0, N, N).data; cells = Array.from({ length: N * N }, (_, i) => { const [r, g, b] = d.subarray(i * 4, i * 4 + 3), l = (r * 0.3 + g * 0.59 + b * 0.11) / 255, up = (v) => Math.round(v + (255 - v) * 0.12); return { l, top: `rgb(${up(r)},${up(g)},${up(b)})`, side: `rgb(${(r * 0.5) | 0},${(g * 0.52) | 0},${(b * 0.58) | 0})` } }); born = performance.now(); again() }; im.src = a.coverUrl; A.$('.cap b').textContent = a.title; A.$('.cap span').textContent = `${a.artist}, ${a.year}, ${a.genre}` }
  function draw({ now, lv, f, lite }) {
    lastF = f; if (!G) return; const [c] = fitted(A.$('.cv')), { cx, cy, S } = G; c.globalCompositeOperation = 'lighter'; c.strokeStyle = tone.light
    for (const [k, w, al] of [[0.98, 3, 0.8], [0.98, 16, 0.14], [0.9, 1, 0.4], [0.62, 1, 0.3], [0.3, 1.5, 0.6]]) { c.globalAlpha = al; c.lineWidth = w; c.beginPath(); c.ellipse(cx, cy + S * 0.36, S * 0.74 * k, S * 0.27 * k, 0, 0, 7); c.stroke() } c.globalAlpha = 1; c.strokeStyle = SPARK; c.lineWidth = 3; c.beginPath(); c.ellipse(cx, cy + S * 0.36, S * 0.79, S * 0.29, 0, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); c.stroke()
    let g = c.createLinearGradient(0, cy + S * 0.36, 0, cy - S * 0.4); g.addColorStop(0, tone.light); g.addColorStop(1, '#0000'); c.fillStyle = g; c.globalAlpha = 0.13; c.beginPath(); c.moveTo(cx - S * 0.4, cy + S * 0.36); c.lineTo(cx - S * 0.72, cy - S * 0.4); c.lineTo(cx + S * 0.72, cy - S * 0.4); c.lineTo(cx + S * 0.4, cy + S * 0.36); c.fill()
    if (!cells) return; c.globalCompositeOperation = 'source-over'; const yaw = lite ? -0.25 : Math.sin(now * 0.22) * 0.42, co = Math.cos(yaw), si = Math.sin(yaw), u = S / N, tilt = 0.6, age = lite ? 9 : (performance.now() - born) / 1000, fw = u * (Math.abs(co) + 0.12), fh = u * tilt * (Math.abs(co) + 0.12), rise = S * 0.17
    const order = si > 0 ? 1 : -1
    for (let r = 0; r < N; r++) for (let q0 = 0; q0 < N; q0++) { const q = order > 0 ? N - 1 - q0 : q0, d = cells[r * N + q], X = (q - N / 2 + 0.5) * u, Z = (r - N / 2 + 0.5) * u, x = X * co - Z * si, z = X * si + Z * co, far = Math.hypot(q - N / 2, r - N / 2) / N, k = Math.max(0, Math.min(1, (age - far * 0.7) * 2.2)), e = 1 - (1 - k) ** 3, v = lite ? 0.35 : lv[Math.min(47, Math.floor(far * 60))], h = (2 + d.l * rise * (0.5 + v * 0.9)) * e, p = 1 + (z / S) * 0.22, sx = cx + x * p, sy = cy + z * tilt * p + S * 0.1 - (1 - e) * 120 * far, w = fw * p; if (!e) continue; c.globalAlpha = 0.25 + e * 0.75; c.fillStyle = d.side; c.fillRect(sx - w / 2, sy - h, w, h + fh * p); c.fillStyle = d.top; c.fillRect(sx - w / 2, sy - h - fh * p * 0.5, w + 0.4, fh * p) }
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }, moved = (api) => { if (api.items.length && G) open(api.items[looking(api)].album); again() }
  await deck(root, `<canvas class="cv"></canvas><section class="cap" aria-hidden="true"><b></b><span></span></section>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2903, floor: 0.84, warm: 0.04, glow: [0.25, 0.55] }),
    layout(api) { A = api; const g = halves(api, root, { tall: 0.44, small: 0.33 }); G = { ...g, cx: g.x + g.w / 2, cy: g.y + g.h * 0.5, S: Math.min(g.w * 0.62, g.h * 0.8) }; again() }, built: moved, moved, draw,
  })
}
