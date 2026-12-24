// Relay. The rail is your whole library in sorted order. Light leaps along it in the order songs will play, so you can see where the
// music is going next and how far it jumps. The bright part of the rail is what the list is showing.
import { el, fitted, player, time } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { show } from './half.js'
import { chips, ply, power, put, still } from './kit.js'
import './relay.css'

export default async function relay(root) {
  let A, G, key = '', next = [], pos = new Map(), hot = -1, lastF = 0
  const at = (t) => { const i = pos.get(t); return i === undefined ? null : G.y + ((i + 0.5) / A.items.length) * G.h }
  function line() {
    if (!A) return; const n = A.small ? 6 : 9, q = player.queue.slice(player.i, player.i + n), k = q.map((t) => t.id).join() + n; if (k === key) return; key = k; next = q; let wait = 0
    A.$('.legs').replaceChildren(...q.map((t, i) => { const b = el(`<button aria-label="${i ? 'Play' : 'Show'} ${t.title}, ${i ? `number ${i + 1} to play` : 'playing now'}"><img alt="" src="${t.album.coverUrl}"><b>${t.title}</b><i>${i ? `in ${Math.max(1, Math.round((wait - player.t) / 60))} min` : 'now'}</i></button>`); wait += t.duration; b.onclick = () => { if (!i) A.$('.here').click(); else player.play(player.queue, player.i + i) }; b.onpointerenter = () => { hot = i; again() }; b.onpointerleave = () => { hot = -1; again() }; return b }))
  }
  function draw({ now, lv, f, lite }) {
    line(); lastF = f; if (!G || A.small || !A.items.length || A.view !== 'songs') { if (G && !A.small) fitted(A.$('.cv')); return } const [c] = fitted(A.$('.cv')), n = A.items.length, x = G.rail; c.globalCompositeOperation = 'lighter'
    const a = G.y + (A.first() / n) * G.h, b = Math.min(G.y + G.h, G.y + ((A.first() + A.box.clientHeight / A.rowH) / n) * G.h), top = G.st + A.box.offsetTop, low = Math.min(top + A.box.clientHeight, top + n * A.rowH - A.box.scrollTop)
    let g = c.createLinearGradient(x, 0, G.l, 0); g.addColorStop(0, tone.light); g.addColorStop(1, '#0000'); c.fillStyle = g; c.globalAlpha = 0.2; c.beginPath(); c.moveTo(x + 5, a); c.lineTo(G.l, top); c.lineTo(G.l, low); c.lineTo(x + 5, b); c.fill()
    c.fillStyle = tone.light; for (let y = 0, i = 0; y < G.h; y += 3, i++) { const t = A.items[Math.floor((y / G.h) * n)], v = 3 + Math.min(1, t.plays / 110) * 13 * (lite ? 1 : 0.7 + lv[i % 48] * 0.6), q = G.y + y; c.globalAlpha = q >= a - 1 && q <= b + 1 ? 1 : 0.34; c.fillRect(x - v / 2, q, v, 1.5) }
    for (const s of A.bins) { const y = G.y + (s.i / n) * G.h; c.globalAlpha = 0.5; c.fillRect(x - 12, y, 24, 1) }
    const legs = A.$('.legs').children
    next.forEach((t, i) => {
      const y = at(t), lit = i === hot || !i, ly = G.y + (i + 0.5) * (G.h / next.length); if (legs[i]) legs[i].style.opacity = y === null ? 0.4 : 1; if (y === null) return
      c.strokeStyle = lit ? WHITE : tone.light; c.globalAlpha = lit ? 0.9 : 0.4; c.lineWidth = lit ? 1.8 : 1.1; c.beginPath(); c.moveTo(G.leg, ly); c.bezierCurveTo(G.leg + 34, ly, x - 44, y, x - 9, y); c.stroke()
      const t2 = next[i + 1], y2 = t2 && at(t2); if (y2 != null) { const d = Math.abs(y2 - y), w = Math.min(G.arc, 26 + d * 0.42), m = (y + y2) / 2, k = i === 0; g = c.createLinearGradient(0, y, 0, y2 + 0.01); g.addColorStop(0, WHITE); g.addColorStop(1, tone.light); c.strokeStyle = g; const arc = () => { c.beginPath(); c.moveTo(x + 9, y); c.bezierCurveTo(x + 9 + w * 1.3, y, x + 9 + w * 1.3, y2, x + 9, y2); c.stroke() }; const al = k ? 1 : Math.max(0.28, 0.85 - i * 0.08); c.globalAlpha = al; c.lineWidth = k ? 2.8 : 1.7; arc(); c.globalAlpha = al * 0.18; c.lineWidth = k ? 13 : 8; arc()
        const u = k ? f : lite ? -1 : (now * 0.35 + i * 0.17) % 1; if (u >= 0) { const v = 1 - u, X = x + 9 + 3 * u * v * w * 1.3, Y = v ** 3 * y + 3 * v * v * u * y + 3 * v * u * u * y2 + u ** 3 * y2; c.globalAlpha = 1; c.fillStyle = k ? SPARK : WHITE; c.beginPath(); c.arc(X, Y, k ? 6 : 2.6, 0, 7); c.fill(); if (k) { c.globalAlpha = 0.25; c.beginPath(); c.arc(X, Y, 14, 0, 7); c.fill() } } void m }
      c.globalAlpha = 1; c.fillStyle = lit ? WHITE : tone.light; c.beginPath(); c.arc(x, y, i ? 5 : 8, 0, 7); c.fill()
    })
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }
  await deck(root, `<canvas class="cv"></canvas><div class="rail" aria-hidden="true"></div><div class="legs" aria-label="Coming up, in order"></div>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2203, floor: 0.88, warm: 0.05, glow: [0.25, 0.5] }),
    layout(api) { A = api; key = ''; const { W, H, small } = api, wide = W >= 1120, st = small ? 104 : 56, h = H - st - (small ? 146 : 170), leg = wide ? 262 : 168, rail = leg + (wide ? 110 : 62), arc = wide ? 130 : 62, l = small ? 8 : rail + arc + 22; G = { y: st + 8, h: h - 16, leg: leg + 4, rail, arc, l, st }; api.$('.songs').classList.add('at'); put(root, { sl: l, sw: W - l - (small ? 8 : 16), st, sh: h, legw: leg - 16, rx: rail - 14 }) },
    built(api) { pos = new Map(api.view === 'songs' ? api.items.map((t, i) => [t, i]) : []); again() }, moved: again, draw, track: () => { key = '' },
  })
  const r = root.querySelector('.rail'), go = (e) => { const b = r.getBoundingClientRect(); A.box.scrollTop = ((e.clientY - b.top) / b.height) * A.items.length * A.rowH - A.box.clientHeight / 2 }; r.onpointerdown = (e) => { r.setPointerCapture(e.pointerId); go(e); r.onpointermove = go }; r.onpointerup = r.onpointercancel = () => { r.onpointermove = null }
}
