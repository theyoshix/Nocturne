// Visor. A helmet display: the songs hang in the middle of your view and everything else curves around the edge of the glass. The tape
// along the top is your place in the library, and the song's waveform bends along the bottom.
import { el, fitted } from '../shared.js'
import { clamp, cover, deck, keys, name, room, songs, soon, SPARK, tone, wave, WHITE } from './glow.js'
import { power, put, still } from './kit.js'
import './visor.css'

export default async function visor(root) {
  let A, G, bars = []
  const label = (x) => (A.sort.tag ? A.sort.tag(x.b) : x.b)
  function draw({ lv, f, lite }) {
    if (!G) return; const [c, W, H] = fitted(A.$('.cv')), { small } = A; c.globalCompositeOperation = 'lighter'; c.strokeStyle = tone.light
    const rim = (k) => { const x = 10 + k, y = 6 + k, b = H * 0.3; c.beginPath(); c.moveTo(x + 40, y + 6); c.quadraticCurveTo(W / 2, y - 8, W - x - 40, y + 6); c.quadraticCurveTo(W - x + 2, y + 14, W - x, y + 70); c.quadraticCurveTo(W - x - 4, H * 0.55, W - x - W * 0.05, H - b * 0.62); c.quadraticCurveTo(W - x - W * 0.09, H - y - 26, W * 0.68, H - y - 8); c.quadraticCurveTo(W / 2, H - y + 4, W * 0.32, H - y - 8); c.quadraticCurveTo(x + W * 0.09, H - y - 26, x + W * 0.05, H - b * 0.62); c.quadraticCurveTo(x + 4, H * 0.55, x, y + 70); c.quadraticCurveTo(x - 2, y + 14, x + 40, y + 6) }
    if (!small) for (const [k, a, l] of [[0, 0.95, 2.2], [0, 0.18, 14], [9, 0.35, 1]]) { rim(k); c.globalAlpha = a; c.lineWidth = l; c.stroke() }
    // the tape's marks
    const first = A.first(), n = A.items.length; if (A.view === 'songs' && n) { c.globalAlpha = 0.7; c.lineWidth = 1.2; c.beginPath(); const half = G.tw / 2 / G.k; for (let i = Math.max(0, Math.ceil((first - half) / 5) * 5); i < Math.min(n, first + half); i += 5) { const x = W / 2 + (i - first) * G.k, bow = ((x - W / 2) / G.tw) ** 2 * 26; c.moveTo(x, G.ty + bow); c.lineTo(x, G.ty + bow + (i % 25 ? 6 : 12)) } c.stroke() }
    c.globalAlpha = 1; c.fillStyle = WHITE; c.beginPath(); c.moveTo(W / 2 - 7, G.ty + 22); c.lineTo(W / 2 + 7, G.ty + 22); c.lineTo(W / 2, G.ty + 13); c.fill()
    // the waveform, bent
    const N = small ? 90 : 170; for (const on of [0, 1]) { c.beginPath(); for (let i = 0; i < N; i++) { const u = i / N; if (u < f !== !!on) continue; const [x, y, dx, dy] = bend(u), v = Math.max(2, bars[Math.floor(u * 300)] * G.amp * (lite ? 1 : 0.75 + lv[i % 48] * 0.5)); c.moveTo(x - dx * v, y - dy * v); c.lineTo(x + dx * v, y + dy * v) } c.strokeStyle = on ? WHITE : tone.light; c.globalAlpha = on ? 1 : 0.45; c.lineWidth = 3; c.stroke() }
    { const [x, y, dx, dy] = bend(f); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.strokeStyle = SPARK; c.lineWidth = 3; c.beginPath(); c.moveTo(x - dx * G.amp * 1.5, y - dy * G.amp * 1.5); c.lineTo(x + dx * G.amp * 1.5, y + dy * G.amp * 1.5); c.stroke() }
    if (W >= 1120) { c.globalCompositeOperation = 'lighter'; c.strokeStyle = tone.light; c.lineWidth = 3; for (const s of [-1, 1]) { c.globalAlpha = 0.65; c.beginPath(); for (let i = 0; i < 40; i++) { const y = H * 0.2 + i * (H * 0.44 / 40), x = W / 2 + s * (W / 2 - 24 - Math.sin((i / 40) * 2.4) * 5), v = 4 + (lite ? 0.3 : lv[39 - i]) * 26; c.moveTo(x, y); c.lineTo(x - s * v, y) } c.stroke() } }
  }
  const bend = (u) => { const a = (u - 0.5) * 2, x = A.W / 2 + a * G.ww, y = G.wy - a * a * G.sag, s = (-2 * a * G.sag) / G.ww, m = Math.hypot(1, s); return [x, y, -s / m * -1, 1 / m] }
  const slide = () => { if (!G || !A) return; const first = A.first(); let last = -1e9; for (const x of A.bins) { if (!x.tab) continue; const p = x.i <= first && first < x.i + x.n ? 0 : (x.i - first) * G.k, on = Math.abs(p) < G.tw / 2, room2 = p - last > x.w && (p >= 0 || -p > x.w); if (on && room2) last = p; x.tab.hidden = !on || !room2; x.tab.style.transform = `translate(calc(${p.toFixed(1)}px - 50%),${((p / G.tw) ** 2 * 26).toFixed(1)}px)` } if (power.lite) draw(still) }
  await deck(root, `<canvas class="cv"></canvas><div class="tape" aria-label="Jump to"></div><div class="secs" aria-label="Filters"></div>${songs}<div class="edge">${soon}<p class="fmt"></p></div>${cover}${name}${keys}${wave}`, {
    scene: (cv) => room(cv, { seed: 701, floor: 0.74, warm: 0.14, glow: [0.5, 0.5] }),
    layout(api) { A = api; const { W, H, small } = api, tall = W < 1120, w = small ? W - 16 : tall ? W - 304 : Math.min(980, W - 460); G = { tw: small ? W - 20 : W * 0.62, ty: small ? 40 : 52, k: small ? 2.4 : 3.4, ww: small ? W / 2 - 16 : W * 0.33, wy: H - (small ? 30 : 34), sag: small ? 10 : 40, amp: small ? 11 : 17 }; const st = small ? 112 : 88; api.$('.songs').classList.add('at'); put(root, { sl: (W - w) / 2, sw: w, st, sh: H - st - (small ? 136 : 184), ww: G.ww * 2 }) },
    built(api) { api.$('.tape').replaceChildren(...api.bins.map((x) => { x.tab = el(`<button aria-label="${api.sort.name} ${x.b}, ${x.n} songs">${label(x)}</button>`); x.w = String(label(x)).length * 11 + 14; x.tab.onclick = () => api.goTo(x.i); return x.tab })); slide() },
    moved: slide, draw(o) { bars = o.bars; draw(o) }, track(t, b) { bars = b },
  })
  still.bars = bars
}
