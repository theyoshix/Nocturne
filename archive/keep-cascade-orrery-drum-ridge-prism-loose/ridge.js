// Ridge. Every song is drawn as its own waveform, one mountain ridge in front of the next, so you can see what a track is like before
// you play it. The one that's playing stands across the top.
import { fitted, rngBars } from '../shared.js'
import { cover, deck, keys, name, room, songs, soon, SPARK, tone, wave, WHITE } from './glow.js'
import { power, put, still } from './kit.js'
import './ridge.css'

const N = 72, shapes = new Map(), shape = (t) => { let s = shapes.get(t.id); if (!s) { const b = rngBars(t.seed, N); s = b.map((v, i) => ((b[i - 1] ?? 0) + v * 2 + (b[i + 1] ?? 0)) / 4 * Math.sin((Math.PI * (i + 0.5)) / N) ** 0.45); shapes.set(t.id, s) } return s }
export default async function ridge(root) {
  let A, G, was, bars = []
  function draw({ lv, f, lite }) {
    if (!G || !A.items.length) return; const cv = A.$('.hills'); if (A.view !== 'words') {
      const [c, w, h] = fitted(cv), top = A.box.scrollTop, rh = A.rowH, a = Math.max(0, Math.floor(top / rh) - 1), b = Math.min(A.items.length, Math.ceil((top + h) / rh) + 2), x0 = w * G.from, x1 = w - (A.small ? 8 : 46), amp = rh * 1.5; c.lineJoin = 'round'
      for (let i = a; i < b; i++) {
        const t = A.items[i], y = (i + 1) * rh - top - 3, on = t === was && (A.view !== 'queue' || i === 0), cur = i === A.cur, s = shape(t), k = (on && !lite ? 0.85 + lv[2] * 0.6 : 1) * amp
        c.beginPath(); c.moveTo(x0, y); for (let q = 0; q < N; q++) { const x = x0 + ((q + 0.5) / N) * (x1 - x0); c.lineTo(x, y - s[q] * k * (on && !lite ? 0.8 + lv[q % 48] * 0.5 : 1)) } c.lineTo(x1, y)
        const g = c.createLinearGradient(0, y - amp, 0, y); g.addColorStop(0, on || cur ? '#1b6d92' : '#0c3a51'); g.addColorStop(1, '#071a26'); c.globalAlpha = 0.94; c.fillStyle = g; c.fill(); c.globalAlpha = on || cur ? 1 : 0.72; c.strokeStyle = on || cur ? WHITE : tone.light; c.lineWidth = on || cur ? 2.4 : 1.4; c.stroke()
        if (on) { const x = x0 + f * (x1 - x0); c.fillStyle = SPARK; c.globalAlpha = 1; c.fillRect(x - 1.5, y - rh, 3, rh) }
      }
    }
    if (!bars.length) return; const [c, w, h] = fitted(A.$('.range')), M = 300; c.globalCompositeOperation = 'lighter'
    for (let k = 4; k >= 0; k--) { c.beginPath(); c.moveTo(0, h); for (let i = 0; i < M; i++) { const v = (bars[(i + k * 3) % M] * 2 + bars[(i + 1) % M] + bars[Math.max(0, i - 1)]) / 4; c.lineTo((i / (M - 1)) * w, h - 4 - k * 9 - v * (h - 46) * (1 - k * 0.09) * (lite ? 0.85 : 0.72 + lv[(i >> 2) % 48] * 0.34)) } c.lineTo(w, h); c.globalAlpha = k ? 0.32 - k * 0.05 : 0.95; c.strokeStyle = tone.light; c.lineWidth = k ? 1 : 1.8; c.stroke(); if (!k) { c.globalAlpha = 0.16; c.fillStyle = tone.light; c.fill(); } }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = SPARK; c.fillRect(f * w - 1.5, h * 0.5, 3, h)
  }
  await deck(root, `<header class="hero"><canvas class="range"></canvas>${wave}${cover}${name}${keys}<p class="fmt"></p>${soon}</header><div class="secs" aria-label="Filters"></div>${songs}`, {
    scene: (cv) => room(cv, { seed: 907, floor: 0.9, warm: 0.08, glow: [0.6, 0.15] }),
    layout(api) { A = api; const { W, H, small } = api, hero = small ? 190 : 216; if (!api.$('.hills')) { const cv = document.createElement('canvas'); cv.className = 'hills'; api.box.before(cv) } G = { from: small ? 0.66 : W < 1120 ? 0.66 : 0.6 }; api.$('.songs').classList.add('at'); put(root, { hero, sl: small ? 8 : 16, sw: W - (small ? 16 : 32), st: hero + 50, sh: H - hero - (small ? 58 : 66) }); const cv = api.$('.hills'); cv.style.top = `${api.box.offsetTop}px`; cv.style.height = `${api.box.offsetHeight}px` },
    built(api) { const cv = api.$('.hills'); cv.style.top = `${api.box.offsetTop}px`; cv.style.height = `${api.box.offsetHeight}px`; if (power.lite) draw({ ...still, f: G.f ?? 0 }) }, moved: () => { if (power.lite) draw({ ...still, f: G?.f ?? 0 }) },
    draw(o) { if (G) G.f = o.f; draw(o) }, track(t, b) { was = t; bars = b },
  })
}
