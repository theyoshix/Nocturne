// Helix. The song list as a strand of DNA. Every row is a rung: its cover rides one strand and its length rides the other, and the whole
// thing turns with the music and as you scroll.
import { fitted } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { chips, ply, power, put, still } from './kit.js'
import './half.css'
import './helix.css'

export default async function helix(root) {
  let A, G, now = null, pics = new Map(), hover = -1, lastF = 0
  const pic = (a) => { let m = pics.get(a); if (!m) { m = new Image(); m.onload = again; m.src = a.coverUrl; pics.set(a, m) } return m }
  function draw({ now: s, lv, f, lite }) {
    lastF = f; if (!G) return; const [c] = fitted(A.$('.cv')); if (A.view === 'words' || !A.items.length) return; const rh = A.rowH, off = G.st + A.box.offsetTop - A.box.scrollTop, y0 = G.st, y1 = G.st + G.sh, { cx, R } = G, turn = (lite ? 0 : s * 0.35) + A.box.scrollTop * 0.0016, ang = (y) => ((y - off) / rh) * 0.52 + turn, wide = R > 70
    c.save(); c.beginPath(); c.rect(0, y0, G.l, y1 - y0); c.clip(); c.globalCompositeOperation = 'lighter'
    const strand = (p, front) => { for (let y = y0 - 8; y < y1 + 8; y += 5) { const a = ang(y) + p, z = Math.sin(a), z2 = Math.sin(ang(y + 5) + p); if (z > 0 !== front) continue; const v = lite ? 0.35 : lv[Math.floor(((y - y0) / (y1 - y0)) * 47) & 47] ?? 0.3; c.strokeStyle = tone.light; for (const [w, al] of [[2 + (z + 1) * 1.8, 0.35 + (z + 1) * 0.32], [9 + v * 14, 0.05 + v * 0.14]]) { c.globalAlpha = al; c.lineWidth = w; c.beginPath(); c.moveTo(cx + Math.cos(a) * R, y); c.lineTo(cx + Math.cos(ang(y + 5.5) + p) * R, y + 5.5); c.stroke() } void z2 } }
    strand(0, false); strand(Math.PI, false)
    const a = Math.floor((y0 - off) / rh) - 1, b = Math.ceil((y1 - off) / rh) + 1
    for (let i = a; i < b; i++) {
      const t = A.items[i], y = off + (i + 0.5) * rh, q = ang(y), x = cx + Math.cos(q) * R, x2 = cx - Math.cos(q) * R, z = Math.sin(q), play = t && t === now, lit = play || i === hover || (t && i === A.cur)
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = lit ? WHITE : tone.light; c.globalAlpha = t ? (lit ? 0.95 : 0.34 + Math.abs(z) * 0.2) : 0.14; c.lineWidth = lit ? 2.6 : 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y); c.stroke(); if (!t) continue
      if (play) { const u = x2 + (x - x2) * f; c.fillStyle = SPARK; c.globalAlpha = 1; c.beginPath(); c.arc(u, y, 5, 0, 7); c.fill() }
      const inlist = y > off + A.box.scrollTop && y < y1 - 14; if (inlist) { const r = Math.max(x, x2) + (x > x2 ? 17 : 8); c.strokeStyle = lit ? WHITE : tone.light; c.globalAlpha = lit ? 0.9 : 0.2; c.lineWidth = lit ? 1.8 : 1; c.beginPath(); c.moveTo(r, y); c.lineTo(G.l, y); c.stroke() }
      const L = 3 + (t.duration / 345) * 7; c.fillStyle = lit ? WHITE : tone.light; c.globalAlpha = 0.55 - z * 0.4; c.beginPath(); c.arc(x2, y, L * (1 - z * 0.25), 0, 7); c.fill()
      const im = pic(t.album), k = (wide ? 17 : 12) * (0.86 + z * 0.24) * (play && !lite ? 1 + lv[1] * 0.25 : 1); c.globalCompositeOperation = 'source-over'; c.globalAlpha = lit ? 1 : 0.72 + z * 0.28; if (im.complete && im.naturalWidth) { c.save(); c.beginPath(); c.arc(x, y, k, 0, 7); c.clip(); c.drawImage(im, x - k, y - k, k * 2, k * 2); c.restore() } c.strokeStyle = play ? SPARK : lit ? WHITE : tone.light; c.lineWidth = lit ? 2.6 : 1.3; c.beginPath(); c.arc(x, y, k, 0, 7); c.stroke()
    }
    c.globalCompositeOperation = 'lighter'; strand(0, true); strand(Math.PI, true); c.restore()
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }
  await deck(root, `<canvas class="cv"></canvas>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2309, floor: 0.88, warm: 0.06, glow: [0.16, 0.5] }),
    layout(api) { A = api; const { W, H, small } = api, l = small ? 92 : W >= 1120 ? 400 : 230, st = small ? 48 : 56, sh = H - st - (small ? 146 : 170); G = { l, st, sh, cx: small ? 42 : l / 2 - 4, R: small ? 26 : W >= 1120 ? 138 : 76 }; api.$('.songs').classList.add('at'); put(root, { sl: l, sw: W - l - (small ? 8 : 16), st, sh }) },
    built: () => again(), moved: () => again(), draw, track(t) { now = t },
  })
  A.box.addEventListener('pointermove', (e) => { const r = e.target.closest('.row'); hover = r ? r.ariaRowIndex - 1 : -1; again() }); A.box.addEventListener('pointerleave', () => { hover = -1; again() })
}
