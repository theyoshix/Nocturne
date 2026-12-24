// Corridor. A hallway with your albums hung along both walls, in the order you sorted them. Scrolling the songs walks you down it.
import { el, fitted } from '../shared.js'
import { clamp, deck, room, songs, SPARK, tone } from './glow.js'
import { chips, lineup, ply, power, put, still } from './kit.js'
import './corridor.css'

export default async function corridor(root) {
  let A, G, line = [], cam = 0, doors = new Map(), now
  const aim = () => { const t = A.items[clamp(Math.floor(A.first() + 0.5), 0, A.items.length - 1)]; return Math.max(0, line.indexOf(t?.album)) }
  const hang = (a, i) => { const b = el(`<button class="door ${i % 2 ? 'r' : 'l'}" aria-label="Only ${a.title}, ${a.artist}"><img alt="" src="${a.coverUrl}"><span><b>${a.title}</b>${a.artist}, ${a.year}</span></button>`); b.onclick = () => A.narrow(a.title, (t) => t.album === a); return b }
  function draw({ lite, lv }) {
    if (!G || !line.length) return; const to = A.view === 'songs' ? aim() : cam; cam = lite ? to : cam + (to - cam) * 0.085
    const [c, W] = fitted(A.$('.cv')), { p, X, Y, cx, cy, step } = G, at = (d) => p / (p + d), off = ((cam / 2) % 1) * step
    c.save(); c.beginPath(); c.rect(0, G.top, W, G.h); c.clip(); c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(cx, cy, 0, cx, cy, X * 0.8); g.addColorStop(0, '#8fe6ff55'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, G.top, W, G.h)
    c.strokeStyle = tone.light; const far = at(step * 12), near = at(-p * 0.6); for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const [a, l] of [[0.9, 2], [0.16, 10]]) { c.globalAlpha = a; c.lineWidth = l; c.beginPath(); c.moveTo(cx + sx * X * far, cy + sy * Y * far); c.lineTo(cx + sx * X * near, cy + sy * Y * near); c.stroke() }
    for (let k = -1; k < 13; k++) { const d = k * step - off; if (d < -p * 0.55) continue; const s = at(d), v = lite ? 0.4 : lv[(k + 2) * 3]; c.globalAlpha = clamp(1.1 - d / (step * 11), 0.08, 1) * (0.35 + v * 0.6); c.lineWidth = 1 + s * 1.6; c.strokeRect(cx - X * s, cy - Y * s, X * 2 * s, Y * 2 * s) }
    c.globalAlpha = 0.22; c.lineWidth = 1; c.beginPath(); for (let k = -5; k <= 5; k++) for (const sy of [-1, 1]) { c.moveTo(cx + (k / 6) * X * far, cy + sy * Y * far); c.lineTo(cx + (k / 6) * X * near, cy + sy * Y * near) } c.stroke(); c.restore()
    const keep = new Set(), from = Math.floor(cam / 2) * 2 - 2
    for (let i = Math.max(0, from); i < Math.min(line.length, from + 18); i++) { let n = doors.get(i); if (!n) { n = hang(line[i], i); doors.set(i, n); A.$('.hall').append(n) } keep.add(i); const d = (Math.floor(i / 2) - cam / 2) * step; n.style.transform = `translate3d(${(i % 2 ? X : -X) - G.sz / 2}px,0,${(-d - step / 2).toFixed(1)}px) rotateY(${i % 2 ? -90 : 90}deg)`; const o = clamp(1.15 - d / (step * 8), 0, 1); n.style.opacity = d < -p * 0.75 ? 0 : o; n.classList.toggle('now', line[i] === now) }
    for (const [i, n] of doors) if (!keep.has(i)) { n.remove(); doors.delete(i) }
  }
  await deck(root, `<canvas class="cv"></canvas><div class="hall" aria-label="Albums along the walls"></div>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 601, floor: 0.8, warm: 0.1, glow: [0.5, 0.42] }),
    layout(api) { A = api; const { W, H, small } = api, tall = W < 1120, w = small ? W - 16 : tall ? W * 0.62 : 700, top = small ? 48 : 0, h = small ? 176 : H - 160; G = small ? { p: 230, X: W * 0.47, Y: 84, cx: W / 2, step: 128, sz: 112 } : tall ? { p: 620, X: W * 0.5 + 16, Y: h / 2 - 8, cx: W / 2, step: 250, sz: 226 } : { p: 820, X: W * 0.5 - 20, Y: h / 2 - 8, cx: W / 2, step: 330, sz: 300 }; Object.assign(G, { top, h, cy: top + h / 2 }); doors.forEach((n) => n.remove()); doors.clear(); api.$('.songs').classList.add('at'); put(root, { ht: top, hh: h, p: G.p, sz: G.sz, sl: (W - w) / 2, sw: w, st: small ? 232 : 56, sh: small ? H - 232 - 146 : H - 230 }) },
    built(api) { line = lineup(api); doors.forEach((n) => n.remove()); doors.clear(); if (power.lite) draw(still) }, draw, moved: () => { if (power.lite) draw(still) }, track(t) { now = t.album },
  })
}
