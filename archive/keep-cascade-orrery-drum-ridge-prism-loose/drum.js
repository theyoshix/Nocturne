// Drum. The song list is wrapped round a cylinder of light. The songs in the middle face you and read normally; the rest curve away
// over the top and under the bottom. The wheel at the end carries the letters: click one to turn to it.
import { el, fitted, follow } from '../shared.js'
import { clamp, deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { chips, ply, power, put, still } from './kit.js'
import './drum.css'

const EDGE = 1.2 // how far round the last visible song sits, in radians
export default async function drum(root) {
  let A, G
  function draw({ lite, lv }) {
    if (!G) return; const [c] = fitted(A.$('.cv')), { l, r, cy, R, rx } = G, spin = (A.box.scrollTop / G.r0) % 6.2832; c.globalCompositeOperation = 'lighter'
    const body = c.createLinearGradient(0, cy - R, 0, cy + R); for (const [k, a] of [[0, '#8fe6ff50'], [0.1, '#2fb5e82e'], [0.5, '#2fb5e80d'], [0.9, '#2fb5e82e'], [1, '#8fe6ff50']]) body.addColorStop(k, a); c.fillStyle = body; c.beginPath(); c.moveTo(l, cy - R); c.lineTo(r, cy - R); c.ellipse(r, cy, rx, R, 0, -Math.PI / 2, Math.PI / 2); c.lineTo(l, cy + R); c.ellipse(l, cy, rx, R, 0, Math.PI / 2, -Math.PI / 2); c.fill()
    c.strokeStyle = tone.light; for (const [a, w] of [[0.95, 2], [0.15, 11]]) { c.globalAlpha = a; c.lineWidth = w; c.beginPath(); c.moveTo(l, cy - R); c.lineTo(r, cy - R); c.moveTo(l, cy + R); c.lineTo(r, cy + R); c.stroke(); for (const x of [l, r]) { c.beginPath(); c.ellipse(x, cy, rx, R, 0, 0, 7); c.stroke() } }
    for (const x of [l, r]) for (const [q, a, w, len] of [[0.98, 0.75, 2, 0.07], [0.55, 0.5, 1.5, 0.05]]) { c.globalAlpha = a; c.lineWidth = w; c.beginPath(); for (let i = 0; i < 72; i++) { const t = (i / 72) * 6.2832 - spin, s = q - len - (i % 6 ? 0 : 0.05); c.moveTo(x + Math.cos(t) * rx * q, cy + Math.sin(t) * R * q); c.lineTo(x + Math.cos(t) * rx * s, cy + Math.sin(t) * R * s) } c.stroke() }
    c.globalAlpha = 0.8; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 60; i++) { const t = (i / 60) * 6.2832, v = 0.16 + (lite ? 0.3 : lv[i % 48]) * 0.24; for (const x of [l, r]) { c.moveTo(x + Math.cos(t) * rx * 0.14, cy + Math.sin(t) * R * 0.14); c.lineTo(x + Math.cos(t) * rx * v, cy + Math.sin(t) * R * v) } } c.stroke()
    c.globalAlpha = 1; c.fillStyle = WHITE; for (const [x, s] of [[l + rx + 6, 1], [r - rx - 6, -1]]) { c.beginPath(); c.moveTo(x, cy - 9); c.lineTo(x + s * 11, cy); c.lineTo(x, cy + 9); c.fill() }
    const i = A.items.findIndex((t) => t === G.now), n = A.items.length; if (i >= 0 && A.view === 'songs') { const t = (i / n) * 6.2832 - (A.box.scrollTop + A.box.clientHeight / 2) / A.rowH / n * 6.2832; c.globalCompositeOperation = 'source-over'; c.fillStyle = SPARK; c.beginPath(); c.arc(r + Math.cos(t) * rx, cy + Math.sin(t) * R, 5, 0, 7); c.fill() }
  }
  const wheel = () => { if (!G || !A) return; const n = A.items.length, mid = (A.box.scrollTop + A.box.clientHeight / 2) / A.rowH; let last = -1e9; for (const x of A.bins) { if (!x.tab) continue; const a = ((x.i + Math.min(x.n / 2, 1e9) - mid) / Math.max(n, 1)) * 6.2832, near = Math.abs(a) < 1.45, ok = near && Math.sin(a) * G.R - last > 23; if (ok) last = Math.sin(a) * G.R; x.tab.hidden = !ok; x.tab.style.transform = `translate(${(Math.cos(a) * G.rx).toFixed(1)}px,${(Math.sin(a) * G.R).toFixed(1)}px) translate(0,-50%)`; x.tab.ariaCurrent = mid >= x.i && mid < x.i + x.n } if (power.lite) draw(still) }
  await deck(root, `<canvas class="cv"></canvas><div class="grab" title="Drag to turn the drum"></div><div class="tabs2" aria-label="Jump to"></div>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 809, floor: 0.86, warm: 0.14, glow: [0.5, 0.45] }),
    layout(api) { A = api; const { W, H, small } = api, side = small ? 34 : W < 1120 ? 74 : 124, top = small ? 48 : 56, h = H - top - (small ? 150 : 170), rx = small ? 18 : W < 1120 ? 30 : 56; api.$('.songs').classList.add('at'); put(root, { sl: small ? 10 : side, sw: W - (small ? 54 : side * 2), st: top, sh: h }); const bar = small ? 78 : 84, cy = top + bar + (h - bar) / 2 - 2, R = (h - bar) / 2 + 2; G = { ...G, l: small ? 8 : side - (W < 1120 ? 34 : 48), r: W - (small ? 44 : side - (W < 1120 ? 12 : 40)), cy, R, rx, r0: (h - bar) / 2 / EDGE }; put(root, { wx: G.r, wy: cy, wr: R, wrx: rx }) },
    row(n, y) { const h = A.box.clientHeight / 2, a = clamp(((y - h) / h) * EDGE, -1.5, 1.5), k = h / Math.sin(EDGE), to = h + Math.sin(a) * k * 0.985; const flat = Math.abs(a) < 0.02; n.style.transform = flat ? `translateY(${(to - y).toFixed(1)}px)` : `translateY(${(to - y).toFixed(1)}px) scale(${(0.93 + Math.cos(a) * 0.07).toFixed(3)},${Math.max(0.12, Math.cos(a) ** 0.8).toFixed(3)})`; n.style.opacity = clamp(0.25 + Math.cos(a) * 0.95, 0, 1) },
    built(api) { api.$('.tabs2').replaceChildren(...api.bins.map((x) => { x.tab = el(`<button aria-label="${api.sort.name} ${x.b}, ${x.n} songs">${api.small ? String(x.b).slice(-3) : api.sort.tag ? api.sort.tag(x.b) : x.b}</button>`); x.tab.onclick = () => { api.goTo(x.i); api.box.scrollTop = (x.i + 0.5) * api.rowH - api.box.clientHeight / 2 }; return x.tab })); wheel() },
    moved: wheel, draw, track(t) { if (G) G.now = t; else G = { now: t } },
  })
  root.querySelector('.grab').onpointerdown = (e) => { let y = e.clientY; e.preventDefault(); follow((v) => { A.box.scrollTop -= (v.clientY - y) * 3; y = v.clientY }) }
}
