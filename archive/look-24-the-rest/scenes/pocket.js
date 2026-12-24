// Pocket. A phone made of nothing but light: one tall slab standing in a projector's beam, with its controls floating just off its
// edges. The light takes its colour from the cover, so the whole thing changes with the song.
import './pocket.css'
import { fitted } from '../shared.js'
import { cover, deck, keys, name, room, ruler, songs, soon, tone, wave } from './glow.js'

export default async function pocket(root) {
  let G
  await deck(root, `<div class="wash"></div><canvas class="ray"></canvas><section class="phone pan"><div class="face">${cover}${name}<p class="fmt"></p></div>${wave}${songs}</section>${keys}<div class="secs" aria-label="Filters"></div>${ruler}${soon}`, {
    tint: true, scene: (cv) => room(cv, { seed: 19, floor: 0.83, warm: 0.5, glow: [0.5, 0.9] }),
    layout(api) { const { W, H, small } = api, tall = W < 1120, w = small ? W - 50 : tall ? Math.min(540, W * 0.61) : 700, h = H - (small ? 104 : 78), left = small ? 8 : (W - w) / 2, top = small ? 48 : 16; G = { w, h, left, top }; for (const [k, v] of Object.entries({ w, h, left, top, face: small ? 104 : tall ? 188 : 210 })) root.style.setProperty(`--${k}`, `${v}px`) },
    draw({ lv, lite, now }) {
      if (!G) return; const [c, w, h] = fitted(root.querySelector('.ray')), y = h - 14, cx = w / 2, beat = lite ? 0.4 : lv[1]; c.globalCompositeOperation = 'lighter'
      const g = c.createLinearGradient(0, y, 0, G.top); g.addColorStop(0, tone.light); g.addColorStop(0.16, tone.light); g.addColorStop(1, '#0000'); c.fillStyle = g
      for (let i = 0; i < 22; i++) { const u = (i + 0.5) / 22 - 0.5, sway = lite ? 0 : Math.sin(now * 0.5 + i * 1.7) * 6, v = lite ? 0.4 : lv[(i * 5) % 48]; c.globalAlpha = 0.02 + v * 0.085; c.beginPath(); c.moveTo(cx + u * 130 - 2, y); c.lineTo(cx + u * G.w * 1.75 - 16 + sway, G.top); c.lineTo(cx + u * G.w * 1.75 + 16 + sway, G.top); c.lineTo(cx + u * 130 + 2, y); c.fill() }
      c.strokeStyle = tone.light; for (const [r, a, l] of [[74, 0.95, 2.4], [92, 0.6, 1.2], [120 + beat * 26, 0.35, 1.2], [160 + beat * 50, 0.18, 1]]) { c.globalAlpha = a; c.lineWidth = l; c.beginPath(); c.ellipse(cx, y, r, r * 0.12, 0, 0, 7); c.stroke() } c.fillStyle = '#fff'; c.globalAlpha = 0.75; c.beginPath(); c.ellipse(cx, y, 40, 4, 0, 0, 7); c.fill()
      const r = Math.min(w * 0.46, h * 0.52); c.translate(cx, G.top + G.h * 0.42); c.globalAlpha = 0.3; c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, r, 0, 7); c.moveTo(r * 1.09, 0); c.arc(0, 0, r * 1.09, 0, 7); c.stroke(); c.globalAlpha = 0.55; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 160; i++) { const a = (i / 160) * Math.PI * 2, v = 0.012 + (lite ? 0.02 : lv[i < 80 ? i % 48 : (159 - i) % 48] * 0.075); c.moveTo(Math.cos(a) * r * 1.01, Math.sin(a) * r * 1.01); c.lineTo(Math.cos(a) * r * (1.01 + v), Math.sin(a) * r * (1.01 + v)) } c.stroke()
    },
  })
}
