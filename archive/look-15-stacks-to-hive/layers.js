// Layers. The album you're looking at, pulled apart in the air like an exploded diagram: one disc of light for each song, its waveform
// around the rim, and a line out to its name. Click a name or a disc to play from there.
import { el, fitted, player, rngBars, time } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { looking } from './hue.js'
import { chips, ply, power, put, still } from './kit.js'
import './layers.css'

export default async function layers(root) {
  let A, G, on, img = new Image(), rims = [], born = 0, hot = -1
  const spot = (i, k = 1) => { const n = on.tracks.length, gap = Math.min(G.h * 0.105, (G.h - G.ry * 2 - 20) / Math.max(1, n - 1)); return G.cy + (i - (n - 1) / 2) * gap * k }
  function open(a) { if (!a || a === on) return; on = a; born = performance.now(); img = new Image(); img.onload = () => { if (power.lite) draw(still) }; img.src = a.coverUrl; rims = a.tracks.map((t) => rngBars(t.seed, 96)); A.$('.cap b').textContent = a.title; A.$('.cap span').textContent = `${a.artist}, ${a.year}, ${a.genre}`; A.$('.tags').replaceChildren(...a.tracks.map((t, i) => { const b = el(`<button><b>${t.title}</b><i>${time(t.duration)}</i></button>`); b.onclick = () => player.play(a.tracks, i); b.onpointerenter = () => { hot = i }; b.onpointerleave = () => { hot = -1 }; return b })) }
  function draw({ now, lv, f, lite }) {
    if (!G || !on) return; const [c] = fitted(A.$('.cv')), { cx, rx, ry } = G, k = lite ? 1 : 1 - (1 - Math.min(1, (performance.now() - born) / 700)) ** 3, tags = A.$('.tags').children; c.globalCompositeOperation = 'lighter'
    const n = on.tracks.length, top = spot(0, k), low = spot(n - 1, k); c.strokeStyle = tone.light; c.globalAlpha = 0.4; c.setLineDash([4, 6]); c.beginPath(); for (const s of [-1, 0, 1]) { c.moveTo(cx + s * rx, top); c.lineTo(cx + s * rx, low + (s ? 0 : ry + 26)) } c.stroke(); c.setLineDash([])
    for (let i = n - 1; i >= 0; i--) {
      const t = on.tracks[i], y = spot(i, k), play = t === player.track, lit = play || i === hot, bars = rims[i], spin = lite ? 0 : now * (0.12 + (i % 3) * 0.05) * (i % 2 ? 1 : -1)
      c.fillStyle = tone.light; c.globalAlpha = lit ? 0.3 : 0.07; c.beginPath(); c.ellipse(cx, y, rx * 0.92, ry * 0.92, 0, 0, 7); c.ellipse(cx, y, rx * 0.2, ry * 0.2, 0, 0, 7, true); c.fill()
      c.strokeStyle = lit ? WHITE : tone.light; for (const [r, a, w] of [[0.92, lit ? 1 : 0.7, lit ? 2.4 : 1.3], [0.62, 0.28, 1], [0.42, 0.22, 1], [0.2, 0.7, 1.2]]) { c.globalAlpha = a; c.lineWidth = w; c.beginPath(); c.ellipse(cx, y, rx * r, ry * r, 0, 0, 7); c.stroke() }
      c.globalAlpha = lit ? 0.95 : 0.42; c.lineWidth = 1.6; c.beginPath(); for (let q = 0; q < 96; q++) { const a = (q / 96) * 6.2832 + spin, v = bars[q] * (play && !lite ? 0.6 + lv[q % 48] * 0.9 : 0.75) * 0.26, x = Math.cos(a), z = Math.sin(a); c.moveTo(cx + x * rx * 0.94, y + z * ry * 0.94); c.lineTo(cx + x * rx * (0.95 + v * 0.6), y + z * ry * (0.95 + v * 0.6) - v * 26) } c.stroke()
      if (play) { const a = f * 6.2832 - Math.PI / 2; c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = SPARK; c.beginPath(); c.arc(cx + Math.cos(a) * rx * 0.92, y + Math.sin(a) * ry * 0.92, 5.5, 0, 7); c.fill(); c.globalCompositeOperation = 'lighter' }
      const b = tags[i]; if (b) { const ty = G.ty + (i + 0.5) * Math.min(G.row, G.h / n); b.style.transform = `translate(${G.tx}px,${ty.toFixed(1)}px) translateY(-50%)`; b.classList.toggle('on', play); b.classList.toggle('hot', i === hot); c.globalAlpha = lit ? 1 : 0.4; c.strokeStyle = lit ? WHITE : tone.light; c.lineWidth = lit ? 1.8 : 1; c.beginPath(); c.moveTo(cx + rx * 0.98, y); c.lineTo(cx + rx + 26, y); c.lineTo(G.tx - 22, ty); c.lineTo(G.tx - 4, ty); c.stroke() }
    }
    if (img.complete && img.naturalWidth) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.9 * k; c.save(); c.translate(cx, top); c.scale(1, ry / rx); c.beginPath(); c.arc(0, 0, rx * 0.86, 0, 7); c.arc(0, 0, rx * 0.12, 0, 7, true); c.clip(); c.drawImage(img, -rx * 0.86, -rx * 0.86, rx * 1.72, rx * 1.72); c.restore() }
  }
  const moved = (api) => { if (api.items.length && api.$('.tags')) { open(api.items[looking(api)].album); if (power.lite) draw(still) } }
  await deck(root, `<canvas class="cv"></canvas><section class="cap"><b></b><span></span></section><div class="tags" aria-label="Songs on this album"></div>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 1409, floor: 0.8, warm: 0.08, glow: [0.24, 0.5] }),
    layout(api) { A = api; const { W, H, small } = api, wide = W >= 1120, foot = small ? 146 : 170, top = small ? 88 : 112, h = wide ? H - foot - top - 6 : H * (small ? 0.29 : 0.37), rx = small ? 74 : wide ? Math.min(180, W * 0.115) : 148, ry = rx * 0.3; const row = small ? 21 : wide ? 46 : 34; G = { h, cx: rx * 1.18 + (small ? 6 : 24), cy: top + h / 2, rx, ry, row, tx: rx * 2.36 + (small ? 46 : 92), ty: top + Math.max(0, h - 0) * 0 }; api.$('.songs').classList.add('at'); const st = wide ? 56 : top + h + 10; put(root, { cap: small ? 48 : 54, tw: (wide ? W * 0.5 : W - 10) - G.tx, sl: wide ? W * 0.5 + 6 : small ? 8 : 16, sw: wide ? W * 0.5 - 28 : W - (small ? 16 : 32), st, sh: H - st - foot }) },
    built: moved, moved, draw, track: () => { if (power.lite && A) draw(still) },
  })
}
