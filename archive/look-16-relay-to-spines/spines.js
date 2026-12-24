// Spines. Every album in the list as a thin upright slice of its cover, shoulder to shoulder in sorted order. They open like a fan where
// you point, or where the list is, and close again as you move on. Click one to go to it.
import { el, fitted } from '../shared.js'
import { clamp, deck, room, songs, SPARK, tone } from './glow.js'
import { looking } from './hue.js'
import { chips, lineup, ply, power, put, still } from './kit.js'
import './half.css'
import './spines.css'

export default async function spines(root) {
  let A, G, line = [], at = 0, want = 0, over = null, now, start = new Map(), xs = []
  const spine = (a) => { if (a.spine) return a.spine; const b = el(`<button class="sp" aria-label="Go to ${a.title}, ${a.artist}"><img alt="" src="${a.coverUrl}"><span><b>${a.title}</b><i>${a.artist}, ${a.year}</i></span></button>`); b.onclick = () => A.goTo(start.get(a)); return (a.spine = b) }
  function fan() {
    const n = line.length; if (!n || !G) return; const raw = line.map((_, i) => 1 + G.open * Math.exp(-((i - at) ** 2) / 1.3)), sum = raw.reduce((s, v) => s + v, 0), max = 1 + G.open, unit = Math.min(G.w / sum, (G.h * 1.02) / max), wide = unit * sum; let x = (G.w - wide) / 2; xs = []
    line.forEach((a, i) => { const w = raw[i] * unit, b = a.spine, d = Math.abs(i - at); b.style.transform = `translateX(${x.toFixed(1)}px)`; b.style.width = `${Math.max(1, w - (w > 8 ? 2 : 0.5)).toFixed(1)}px`; b.style.setProperty('--o', Math.max(0, 1 - d * 1.6).toFixed(2)); b.classList.toggle('thin', w < 12); b.classList.toggle('open', d < 0.5); b.classList.toggle('named', d < 0.32); xs.push([x, w]); x += w })
  }
  function draw({ lv, lite }) {
    if (!G || !line.length) return; const to = over ?? want; if (lite) at = to; else at += (to - at) * 0.16; if (lite || Math.abs(to - at) > 0.002 || xs.length !== line.length) fan()
    const [c] = fitted(A.$('.cv')); c.globalCompositeOperation = 'lighter'; const y = G.y + G.h + 5; c.fillStyle = tone.light; line.forEach((a, i) => { const [x, w] = xs[i], v = lite ? 0.3 : lv[Math.floor((i / line.length) * 48)], play = a === now; c.fillStyle = play ? SPARK : tone.light; c.globalAlpha = play ? 1 : 0.35 + v * 0.6; c.fillRect(G.x + x, y, Math.max(1, w - 2), 2 + v * 10) }); c.globalAlpha = 0.16; const g = c.createLinearGradient(0, y, 0, y + 34); g.addColorStop(0, tone.light); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(G.x, y, G.w, 34)
  }
  const again = () => { if (power.lite && A) draw(still) }
  const moved = (api) => { if (api.view !== 'songs' || !api.items.length) return; want = Math.max(0, line.indexOf(api.items[looking(api)].album)); again() }
  await deck(root, `<canvas class="cv"></canvas><div class="shelf" aria-label="Albums in this list"></div>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 3109, floor: 0.88, warm: 0.04, glow: [0.5, 0.2] }),
    layout(api) { A = api; const { W, H, small } = api, h = small ? 150 : W < 1120 ? 250 : Math.min(240, H * 0.28), y = small ? 50 : 58, g = small ? 8 : 16, st = y + h + 26; G = { x: g, y, w: W - g * 2, h, open: small ? 30 : W < 1120 ? 25 : 19 }; api.$('.songs').classList.add('at'); put(root, { g, sy: y, bh: h, sl: g, sw: W - g * 2, st, sh: H - st - (small ? 146 : 170) }); xs = [] },
    built(api) { line = api.view === 'songs' ? lineup(api) : line; start = new Map(); api.items.forEach((t, i) => { if (!start.has(t.album)) start.set(t.album, i) }); api.$('.shelf').replaceChildren(...line.map(spine)); xs = []; over = null; at = clamp(at, 0, Math.max(0, line.length - 1)); moved(api) }, moved, draw, track(t) { now = t.album },
  })
  const s = root.querySelector('.shelf'); s.onpointermove = (e) => { const r = s.getBoundingClientRect(), a = xs[0]?.[0] ?? 0, z = xs.at(-1) ? xs.at(-1)[0] + xs.at(-1)[1] : r.width; over = clamp(((e.clientX - r.left - a) / (z - a)) * line.length - 0.5, 0, line.length - 1); again() }; s.onpointerleave = () => { over = null; again() }
}
