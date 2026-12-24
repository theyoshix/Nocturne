// Core. One dial holds the whole library. From the middle out: the cover, the song as a circle, a stroke for every song in the order
// you sorted them, and the filters around the rim. It turns as you scroll, and the songs run off its right edge along the curve.
import './core.css'
import { fitted } from '../shared.js'
import { clamp, cover, deck, keys, LIGHT, name, room, songs, soon, SPARK, wave, WHITE } from './lumen.js'
import { el, follow } from '../shared.js'

const TAU = Math.PI * 2, at = (r, a) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`
export default async function core(root) {
  let G, A, turn = 0, spin = 0, dots = []
  const goal = (api) => { const n = api.items.length || 1; return clamp((api.first() + api.box.clientHeight / api.rowH / 2) / n, 0, 1) * TAU }
  function rim(api) {
    const list = api.facets, n = list.length, r = G.R * 0.925, step = TAU / n, out = G.R * 0.985, inn = G.R * 0.865
    const s = api.$('.rim'); s.setAttribute('viewBox', `${-G.R} ${-G.R} ${G.R * 2} ${G.R * 2}`)
    s.innerHTML = list.map((f, i) => { const a = i * step - Math.PI / 2 + 0.012, b = a + step - 0.024, m = (a + b) / 2, under = Math.sin(m) > 0.05; const [p, q, w] = under ? [b, a, 0] : [a, b, 1]; return `<g role="button" tabindex="0" aria-pressed="false" aria-label="${f.name}, ${f.n} songs"><path class="seg" d="M${at(out, a)}A${out} ${out} 0 0 1 ${at(out, b)}L${at(inn, b)}A${inn} ${inn} 0 0 0 ${at(inn, a)}Z"/><path id="arc${i}" d="M${at(r + (under ? 5 : -5), p)}A${r} ${r} 0 0 ${w} ${at(r + (under ? 5 : -5), q)}" fill="none"/><text><textPath href="#arc${i}" startOffset="50%">${f.name}</textPath></text></g>` }).join('')
    list.forEach((f, i) => { f.b = s.children[i]; f.b.onclick = () => api.toggle(f); f.b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); api.toggle(f) } } })
  }
  function labels(api) { const n = api.items.length || 1; dots = api.view === 'songs' ? api.bins.map((x) => { const b = el(`<button aria-label="${api.sort.name} ${x.b}, ${x.n} songs">${api.sort.tag ? api.sort.tag(x.b) : x.b}</button>`); b.onclick = () => api.goTo(x.i); return { b, a: (x.i / n) * TAU, i: x.i } }) : []; let last = -9; const gap = (api.sort.k === 'genre' ? 60 : api.sort.k === 'bpm' ? 40 : 26) / (G.R * 0.79); for (const d of dots) { d.ok = d.a - last > gap && d.a < TAU - gap * 0.7; if (d.ok) last = d.a } api.$('.lb').replaceChildren(...dots.filter((d) => d.ok).map((d) => d.b)); place(api) }
  function place(api) { const r = G.R * 0.79, i = api.first() + 0.6, now = dots.findLast((d) => d.ok && d.i <= i); for (const d of dots) if (d.ok) { const a = d.a - turn; d.b.style.transform = `translate(-50%, -50%) translate(${(Math.cos(a) * r).toFixed(1)}px, ${(Math.sin(a) * r).toFixed(1)}px)`; d.b.ariaCurrent = d === now } }
  A = await deck(root, `<canvas class="dial"></canvas><div class="hub"><div class="jog" title="Turn to move through the songs"></div>${cover}<svg class="rim secs" aria-label="Filters"></svg><div class="lb"></div>${keys}</div><section class="info" aria-label="Now playing">${name}<p class="fmt"></p>${soon}</section>${songs}${wave}`, {
    ownSecs: true, scene: (cv) => room(cv, { seed: 29, floor: 0.9, warm: 0.2, glow: [0.28, 0.5] }),
    layout(api) {
      const { W, H, small } = api, tall = W < 1120; G = small ? { R: 156, cx: W / 2, cy: 164 } : tall ? { R: 248, cx: 262, cy: 258 } : { R: Math.min(H / 2 - 12, W * 0.262), cx: 0, cy: H / 2 }; G.curve = !tall && !small; if (G.curve) G.cx = G.R + 14
      if (G.curve) { G.top = 112; G.left = G.cx + Math.sqrt(Math.max(0, (G.R + 16) ** 2 - (G.cy - G.top - 74) ** 2)) - 16 } else { G.top = G.cy + G.R + (small ? 58 : 8); G.left = small ? 8 : 16 }
      const s = root.style; s.setProperty('--r', `${G.R}px`); s.setProperty('--cx', `${G.cx}px`); s.setProperty('--cy', `${G.cy}px`); s.setProperty('--left', `${G.left}px`); s.setProperty('--top', `${G.top}px`); root.classList.toggle('curve', G.curve); rim(api); for (const f of api.facets) f.b.setAttribute('aria-pressed', 'false'); labels(api)
    },
    built(api) { labels(api); turn = goal(api); place(api) },
    row(n, y) { n.style.setProperty('--in', G.curve ? `${clamp(Math.sqrt(Math.max(0, (G.R + 16) ** 2 - (G.top + 74 + y - G.cy) ** 2)) - (G.left - G.cx) - 4, 0, 400).toFixed(0)}px` : '0px') },
    draw({ now, lv, f, lite, bars }) {
      if (!A || !G) return; const to = goal(A); if (lite) turn = to; else turn += (to - turn) * 0.16; place(A); if (!lite) spin = now * 0.05
      const [c] = fitted(root.querySelector('.dial')), R = G.R, list = A.items, n = list.length, val = { bpm: (t) => (t.bpm - 50) / 90, plays: (t) => t.plays / 175, length: (t) => t.duration / 345 }[A.sort.k] ?? ((t) => 0.15 + Math.min(1, t.plays / 90) * 0.75)
      c.translate(G.cx, G.cy); const circ = (r, a = 0, b = TAU) => { c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.arc(0, 0, r, a, b) }, stroke = (w, col, al) => { c.lineWidth = w; c.strokeStyle = col; c.globalAlpha = al; c.stroke(); c.beginPath() }
      let g = c.createRadialGradient(0, 0, R * 0.2, 0, 0, R); g.addColorStop(0, '#2fb5e866'); g.addColorStop(0.55, '#0b3c5638'); g.addColorStop(1, '#0a2c4058'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); c.globalCompositeOperation = 'lighter'; c.beginPath()
      circ(R - 1); circ(R * 0.855); stroke(6, LIGHT, 0.16); circ(R - 1); circ(R * 0.855); circ(R * 0.735); stroke(1.4, LIGHT, 0.85); circ(R * 0.535); circ(R * 0.36); stroke(5, LIGHT, 0.2); circ(R * 0.535); circ(R * 0.36); stroke(1.6, WHITE, 0.9)
      for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU + spin, l = i % 15 ? 0.012 : 0.03; c.moveTo(Math.cos(a) * R * 0.735, Math.sin(a) * R * 0.735); c.lineTo(Math.cos(a) * R * (0.735 - l), Math.sin(a) * R * (0.735 - l)) } stroke(1.2, LIGHT, 0.7)
      for (const [a, l] of [[0.2, 0.7], [2.3, 0.4], [4.1, 1.1]]) circ(R * 0.517, a - spin * 5, a + l - spin * 5); stroke(R * 0.012, LIGHT, 0.75)
      if (n) { const m = Math.min(420, Math.max(60, Math.min(n, 420))), near = (a) => Math.cos(a) > 0.985; for (const hot of [0, 1]) { for (let i = 0; i < m; i++) { const a = (i / m) * TAU - turn; if (near(a) !== !!hot) continue; const k = 0.553 + 0.155 * clamp(val(list[Math.floor((i / m) * n)]), 0.04, 1); c.moveTo(Math.cos(a) * R * 0.553, Math.sin(a) * R * 0.553); c.lineTo(Math.cos(a) * R * k, Math.sin(a) * R * k) } stroke(hot ? 2.6 : 1.5, hot ? WHITE : LIGHT, hot ? 1 : 0.55) } const p = list.indexOf(A.now); if (p >= 0) { const a = (p / n) * TAU - turn; c.moveTo(Math.cos(a) * R * 0.545, Math.sin(a) * R * 0.545); c.lineTo(Math.cos(a) * R * 0.725, Math.sin(a) * R * 0.725); stroke(3.5, SPARK, 1) } }
      const k = 150; for (const on of [1, 0]) { for (let i = 0; i < k; i++) { const u = i / k; if (u < f !== !!on) continue; const a = u * TAU - Math.PI / 2, v = 0.01 + bars[i * 2] * 0.052 * (lite ? 1 : 0.7 + lv[i % 48] * 0.6); c.moveTo(Math.cos(a) * R * (0.447 - v), Math.sin(a) * R * (0.447 - v)); c.lineTo(Math.cos(a) * R * (0.447 + v), Math.sin(a) * R * (0.447 + v)) } stroke(R * 0.009, on ? WHITE : LIGHT, on ? 1 : 0.38) }
      { const a = f * TAU - Math.PI / 2; c.moveTo(Math.cos(a) * R * 0.38, Math.sin(a) * R * 0.38); c.lineTo(Math.cos(a) * R * 0.515, Math.sin(a) * R * 0.515); stroke(3.5, SPARK, 1) }
      circ(R * 0.795, -0.16, 0.16); stroke(R * 0.115, LIGHT, 0.13); c.moveTo(R * 0.74, 0); c.lineTo(R * 0.55, 0); stroke(1.2, WHITE, 0.9)
      if (G.curve) { circ(R + 13, -0.86, 0.86); stroke(2, WHITE, 0.8) }
    },
    track(t) { if (A) A.now = t; else queueMicrotask(() => { later = t }) },
  })
  var later; A.now ??= later
  const jog = root.querySelector('.jog'), ang = (e) => { const b = jog.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) }, rad = (e) => { const b = jog.getBoundingClientRect(); return Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) / G.R }
  jog.onpointerdown = (e) => { const r = rad(e), wv = root.querySelector('.wave input'); if (r < 0.535) { const go = (v) => { wv.value = (((ang(v) + Math.PI / 2 + TAU) % TAU) / TAU) * 1000; wv.oninput() }; go(e); follow(go); return } let was = ang(e); follow((v) => { const n = ang(v); let d = n - was; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; was = n; A.box.scrollTop -= (d / TAU) * A.items.length * A.rowH }) }
  root.querySelector('.hub').addEventListener('wheel', (e) => { A.box.scrollTop += e.deltaY }, { passive: true })
}
