// Orrery. The song that's playing is the sun, each genre is an orbit and each artist a planet, sized by how many songs you have.
import { el, fitted, genres } from '../shared.js'
import { cover, deck, room, songs, SPARK, tone } from './glow.js'
import { bare, chips, power, put, still } from './kit.js'
import './orrery.css'

export default async function orrery(root) {
  let A, G, worlds = [], held = false, turn = 0, last = 0, now
  const ring = (r, a) => { const x = Math.cos(a) * r * G.rx, y = Math.sin(a) * r * G.ry; return [G.cx + x * G.c - y * G.s, G.cy + x * G.s + y * G.c] }
  function draw({ now: s, lite, lv }) {
    if (!G || !worlds.length) return; if (!lite && !held) turn += Math.min(0.05, s - last) * 0.022; last = s
    const [c] = fitted(A.$('.cv')); c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(G.cx, G.cy, 0, G.cx, G.cy, G.rx * 0.5); g.addColorStop(0, '#8fe6ff66'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(G.cx - G.rx, G.cy - G.rx, G.rx * 2, G.rx * 2)
    c.strokeStyle = c.fillStyle = tone.light
    genres.forEach((_, i) => { const r = G.r(i), lit = worlds.some((w) => w.g === i && w.on); for (const [a, l] of lit ? [[0.75, 1.5], [0.1, 9]] : [[0.18, 1]]) { c.globalAlpha = a; c.lineWidth = l; c.beginPath(); c.ellipse(G.cx, G.cy, r * G.rx, r * G.ry, G.rot, 0, 7); c.stroke() } })
    c.globalAlpha = 0.7; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 96; i++) { const a = (i / 96) * 6.2832, v = lite ? 0.3 : lv[i < 48 ? i : 95 - i], q = G.sun / 2 + 7; c.moveTo(G.cx + Math.cos(a) * q, G.cy + Math.sin(a) * q); c.lineTo(G.cx + Math.cos(a) * (q + 3 + v * 20), G.cy + Math.sin(a) * (q + 3 + v * 20)) } c.stroke()
    for (const w of worlds) {
      const a = w.a + turn * (1.7 - w.g * 0.16), [x, y] = ring(G.r(w.g), a), deep = Math.sin(a), z = w.size * (0.86 + deep * 0.16); w.b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; w.b.style.zIndex = 20 + Math.round(deep * 10)
      if (w.on) { c.globalAlpha = 0.5; c.lineWidth = 1; for (let m = 0; m < w.discs; m++) { const t = (m / w.discs) * 6.283 + (lite ? 0 : s * 0.3), q = z / 2 + 7; c.beginPath(); c.arc(x + Math.cos(t) * q, y + Math.sin(t) * q * 0.6, 1.8, 0, 7); c.fill() } }
      w.x = x; w.y = y; w.z = z
      if (w.name === now) { c.globalAlpha = 1; c.strokeStyle = SPARK; c.lineWidth = 2; c.beginPath(); c.arc(x, y, z / 2 + 4, 0, 7); c.stroke(); c.strokeStyle = tone.light }
    }
  }
  /** Names go under their planet, or over it, or away, so that no two ever cover each other. */
  function tag() { if (!worlds[0]?.b || worlds[0].x === undefined || A.small) return; const q = G.sun / 2 + 14, taken = [[G.cx - q, G.cy - q, G.cx + q, G.cy + q], ...worlds.map((w) => [w.x - w.z / 2, w.y - w.z / 2, w.x + w.z / 2, w.y + w.z / 2])]; for (const w of [...worlds].sort((a, b) => b.on - a.on || b.n - a.n)) { const h = w.name.length * 3.9 + 5, at = [0, 1].find((up) => { const t = up ? w.y - w.size / 2 - 25 : w.y + w.size / 2 + 7, r = [w.x - h, t, w.x + h, t + 18]; if (r[0] < G.left || r[2] > A.W || taken.some((k) => k[0] < r[2] && k[2] > r[0] && k[1] < r[3] && k[3] > r[1])) return false; taken.push(r); return true }); w.b.classList.toggle('up', at === 1); w.b.classList.toggle('mute', at === undefined) } }
  setInterval(tag, 400)
  await deck(root, `<canvas class="cv"></canvas>${cover}<div class="sky" aria-label="Artists"></div>${chips}${songs}${bare}`, {
    scene: (cv) => room(cv, { seed: 503, floor: 0.9, warm: 0.12, glow: [0.74, 0.42] }),
    layout(api) {
      A = api; const { W, H, small } = api, wide = W >= 1120, top = 52, foot = small ? 146 : 168, oh = wide ? H - foot - top : H * (small ? 0.36 : 0.42), rot = wide ? -0.32 : -0.1; G = { left: wide ? W * 0.48 + 28 : 4, cx: wide ? W * 0.745 : W / 2, cy: top + oh / 2, rx: wide ? W * 0.222 : W / 2 - (small ? 26 : 74), ry: oh / 2 - (wide ? 74 : 30), rot, c: Math.cos(rot), s: Math.sin(rot), sun: small ? 54 : wide ? 104 : 84, r: (i) => (small ? 0.34 : 0.36) + (i / (genres.length - 1)) * (small ? 0.66 : 0.64) }
      api.$('.songs').classList.add('at'); put(root, { cx: G.cx, cy: G.cy, sun: G.sun, ...(wide ? { sl: 24, st: 56, sw: W * 0.48, sh: H - foot - 62 } : { sl: small ? 8 : 16, st: top + oh + 8, sw: W - (small ? 16 : 32), sh: H - foot - top - oh - 12 }) })
      const by = Map.groupBy(api.all, (t) => t.artist), room2 = genres.map(() => []); worlds = [...by].map(([name, l]) => { const g = [...Map.groupBy(l, (t) => genres.indexOf(t.album.genre))].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0][0], w = { name, g, n: l.length, on: true, discs: new Set(l.map((t) => t.album)).size, size: (small ? 9 : 14) + Math.sqrt(l.length) * (small ? 1.6 : 3.2) }; room2[g].push(w); return w })
      room2.forEach((l, g) => l.forEach((w, k) => { w.a = (k / l.length) * 6.2832 + g * 2.4 }))
      api.$('.sky').replaceChildren(...worlds.map((w) => { w.b = el(`<button class="pl" style="--d:${w.size.toFixed(0)}px" aria-label="Only ${w.name}, ${w.n} songs"><i></i><span>${w.name}</span></button>`); w.b.onclick = () => api.narrow(w.name, (t) => t.artist === w.name); w.b.onpointerenter = () => { held = true }; w.b.onpointerleave = () => { held = false }; return w.b }))
    },
    built(api) { const on = new Set(api.items.map((t) => t.artist)); for (const w of worlds) { w.on = on.has(w.name); w.b.classList.toggle('dim', !w.on) } if (power.lite) draw(still) }, draw, track(t) { now = t.artist },
  })
}
