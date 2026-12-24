// Pulse. Every song is a line of 32 pads with its own rhythm, like a drum machine as tall as your library. The beat of the song that's
// playing sweeps across all of them at once.
import { fitted, player } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { chips, ply, power, put, still } from './kit.js'
import './half.css'
import './pulse.css'

const N = 32, beats = new Map()
/** A made-up rhythm for each song: louder on the beats, busier when it's faster. */
const beat = (t) => { let b = beats.get(t.id); if (!b) { let s = (t.seed % 2147483646) + 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, half = Array.from({ length: 16 }, (_, i) => { const p = i % 4 === 0 ? 0.88 : i % 2 === 0 ? 0.3 + t.bpm / 400 : t.bpm / 520; return r() < p ? 0.45 + r() * 0.55 : 0 }); b = [...half, ...half.map((v, i) => (i > 11 && r() < 0.5 ? 0.3 + r() * 0.7 : v))]; beats.set(t.id, b) } return b }
export default async function pulse(root) {
  let A, G, lastF = 0, seenT = 0, seenAt = 0
  /** The player only reports its place a few times a second, so the beat fills in between. */
  const place = () => { const n = performance.now(); if (player.t !== seenT) { seenT = player.t; seenAt = n } return player.t + (player.on ? Math.min(1, (n - seenAt) / 1000) : 0) }
  function draw({ lv, f, lite }) {
    lastF = f; if (!G) return; const cv = A.$('.pads'), [c, w, h] = fitted(cv); if (A.view === 'words' || !A.items.length) return; const T = player.track, top = A.box.scrollTop, rh = A.rowH, x0 = w * G.from, x1 = w - (A.small ? 6 : 46), pw = (x1 - x0) / N, step = lite ? -1 : ((place() * T.bpm) / 60) * 4, col = Math.floor(step) % N, a = Math.max(0, Math.floor(top / rh)), b = Math.min(A.items.length, Math.ceil((top + h) / rh))
    if (!lite) { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0000'); g.addColorStop(0.5, tone.light); g.addColorStop(1, '#0000'); c.fillStyle = g; c.globalAlpha = 0.2; c.fillRect(x0 + col * pw - 1, 0, pw + 1, h) }
    for (let i = a; i < b; i++) {
      const t = A.items[i], y = i * rh - top, on = t === T && (A.view !== 'queue' || i === 0), cur = i === A.cur, p = beat(t), ph = rh - (on ? 8 : 16), n = A.small ? 16 : N, W = (x1 - x0) / n
      for (let k = 0; k < n; k++) { const v = p[k], age = lite ? 9 : (((step - k) % n) + n) % n, fl = v ? Math.exp(-age * 0.55) : 0, x = x0 + k * W, gap = k % 4 === 0 ? 2.5 : 1; c.fillStyle = tone.light; c.globalAlpha = 0.09; c.fillRect(x + gap, y + (rh - ph) / 2, W - gap - 1, ph); if (!v) continue; const H = ph * (0.35 + v * 0.65) * (on && !lite ? 0.85 + lv[k % 48] * 0.3 : 1); c.globalAlpha = Math.min(1, (on ? 0.8 : cur ? 0.7 : 0.26 + v * 0.22) + fl); c.fillStyle = on && age < 1 && !lite ? SPARK : fl > 0.5 || cur ? WHITE : tone.light; c.fillRect(x + gap, y + (rh - H) / 2 - fl * 2, W - gap - 1, H + fl * 4) }
      if (on && lite) { c.globalAlpha = 1; c.fillStyle = SPARK; c.fillRect(x0 + f * (x1 - x0) - 1.5, y + 2, 3, rh - 4) }
    }
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }, fit = (api) => { const cv = api.$('.pads'); cv.style.top = `${api.box.offsetTop}px`; cv.style.height = `${api.box.offsetHeight}px` }
  await deck(root, `${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2411, floor: 0.86, warm: 0.08, glow: [0.75, 0.4] }),
    layout(api) { A = api; const { W, H, small } = api; if (!api.$('.pads')) { const cv = document.createElement('canvas'); cv.className = 'pads'; api.box.before(cv) } G = { from: small ? 0.62 : W < 1120 ? 0.6 : 0.52 }; api.$('.songs').classList.add('at'); const st = small ? 48 : 56; put(root, { sl: small ? 8 : 16, sw: W - (small ? 16 : 32), st, sh: H - st - (small ? 146 : 170) }); fit(api) },
    built(api) { fit(api); again() }, moved: again, draw,
  })
}
