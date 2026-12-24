// Globe. Every album in the list is a cover on a turning sphere, joined by one thread in the order you sorted them, so scrolling the
// songs walks the globe along the thread. Drag to spin it, click a cover to see just that album.
import './globe.css'
import { albums, el, fitted, follow } from '../shared.js'
import { clamp, cover, deck, keys, name, room, songs, soon, SPARK, tone, wave, WHITE } from './glow.js'

const TAU = Math.PI * 2
export default async function globe(root) {
  let G, A, line = [], yaw = 0, pitch = 0, dx = 0, dy = 0, gap = 1, front = null, moved = false
  const place = () => { const m = line.length; gap = Math.sqrt((4 * Math.PI) / Math.max(8, m)); line.forEach((a, i) => { a.th = Math.acos(1 - (2 * (i + 0.5)) / m); a.ph = (a.th * TAU) / gap }) }
  const spot = (th, ph) => { const x = Math.sin(th) * Math.sin(ph + yaw), z = Math.sin(th) * Math.cos(ph + yaw), y = -Math.cos(th), c = Math.cos(pitch), s = Math.sin(pitch); return [x, y * c - z * s, y * s + z * c] }
  const aim = () => { const i = Math.floor(A.first()), n = A.box.clientHeight / A.rowH, k = A.cur >= i && A.cur < i + n ? A.cur : i + 1; return A.items[clamp(k, 0, A.items.length - 1)]?.album }
  for (const a of albums) a.ball = null
  const ball = (a) => { if (a.ball) return a.ball; const b = el(`<button class="ball" aria-label="Show only ${a.title}, ${a.artist}" title="${a.title}, ${a.artist}"><img alt="" draggable="false" src="${a.coverUrl}"></button>`); b.onclick = () => { if (!moved) A.narrow(a.title, (t) => t.album === a) }; return (a.ball = b) }
  const fresh = (api) => { line = [...new Set(api.items.map((t) => t.album))]; place(); dx = dy = 0; root.querySelector('.balls').replaceChildren(...line.map((a) => { a.ball ?? 0; return ball(a) })) }
  A = await deck(root, `<canvas class="wire"></canvas><div class="spin" title="Drag to turn the globe"></div><div class="balls" aria-label="Albums in this list"></div><section class="cap" aria-hidden="true"><b></b><span></span></section><div class="secs" aria-label="Filters"></div>${songs}<section class="ply" aria-label="Now playing">${cover}${name}${keys}<p class="fmt"></p>${soon}${wave}</section>`, {
    scene: (cv) => room(cv, { seed: 93, floor: 0.88, warm: 0.3, glow: [0.32, 0.45] }),
    layout(api) { const { W, H, small } = api, tall = W < 1120; G = small ? { R: 112, cx: W / 2, cy: 194 } : tall ? { R: (H * 0.45 - 30) / 2.42, cx: ((H * 0.45 - 30) / 2.42) * 1.21 + 14, cy: (H * 0.45 - 30) / 2 + 14 } : { R: Math.min((H - 232) / 2.44, W * 0.215), cx: W * 0.265, cy: (H - 176) / 2 + 26 }; const left = small ? 8 : tall ? 16 : W * 0.535, top = small ? 336 : tall ? H * 0.45 : 56; G.left = left; G.top = top; G.tall = tall; for (const [k, v] of Object.entries({ r: G.R, cx: G.cx, cy: G.cy, left, top })) root.style.setProperty(`--${k}`, `${v}px`) },
    built: fresh,
    draw({ lv, lite, now }) {
      if (!A || !G) return; const to = aim(); if (to && !G.held) { const wy = -to.ph + dx, wp = clamp(to.th - Math.PI / 2, -1.2, 1.2) + dy, k = lite ? 1 : 0.09; if (Math.abs(wy - yaw) > TAU * 1.5) yaw = wy + Math.sign(yaw - wy) * TAU; yaw += (wy - yaw) * k; pitch += (wp - pitch) * k }
      if (front !== to && to) { front?.ball?.classList.remove('front'); front = to; to.ball?.classList.add('front'); root.querySelector('.cap b').textContent = to.title; root.querySelector('.cap span').textContent = `${to.artist}, ${to.year}` }
      const [c] = fitted(root.querySelector('.wire')), { R, cx, cy } = G; c.translate(cx, cy); const g = c.createRadialGradient(-R * 0.3, -R * 0.4, 0, 0, 0, R * 1.05); g.addColorStop(0, '#4fcdf72e'); g.addColorStop(0.75, '#0b3c5640'); g.addColorStop(1, '#4fcdf760'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); c.globalCompositeOperation = 'lighter'
      const path = (pts) => { for (const back of [1, 0]) { c.beginPath(); let pen = false; for (const [x, y, z] of pts) { if (z < 0 !== !!back) { pen = false; continue } c[pen ? 'lineTo' : 'moveTo'](x * R, y * R); pen = true } c.globalAlpha = path.a * (back ? 0.3 : 1); c.stroke() } }
      c.strokeStyle = tone.light; c.lineWidth = 1; path.a = 0.34; for (let k = 0; k < 12; k++) path(Array.from({ length: 33 }, (_, i) => spot((i / 32) * Math.PI, (k / 12) * TAU))); for (let k = 1; k < 8; k++) path(Array.from({ length: 49 }, (_, i) => spot((k / 8) * Math.PI, (i / 48) * TAU)))
      if (line.length > 1) { const a = line[0].th, b = line.at(-1).th, n = Math.min(700, line.length * 9); c.strokeStyle = WHITE; c.lineWidth = 1.6; path.a = 0.75; path(Array.from({ length: n }, (_, i) => { const th = a + ((b - a) * i) / (n - 1); return spot(th, (th * TAU) / gap) })) }
      c.strokeStyle = tone.light; for (const [r, w, al] of [[1, 2, 0.95], [1, 9, 0.16], [1.13, 1.2, 0.7], [1.19, 1, 0.35]]) { c.globalAlpha = al; c.lineWidth = w; c.beginPath(); c.arc(0, 0, R * r, 0, 7); c.stroke() }
      c.globalAlpha = 0.85; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 120; i++) { const a = (i / 120) * TAU - Math.PI / 2, v = lite ? 0.02 : lv[i < 60 ? i % 48 : (119 - i) % 48] * 0.075; c.moveTo(Math.cos(a) * R * 1.13, Math.sin(a) * R * 1.13); c.lineTo(Math.cos(a) * R * (1.135 + v), Math.sin(a) * R * (1.135 + v)) } c.stroke()
      c.lineWidth = 4; c.globalAlpha = 0.8; c.beginPath(); const sp = lite ? 0 : now * 0.12; for (const [a, l] of [[0.4, 0.5], [2.6, 0.9], [4.7, 0.3]]) { c.moveTo(Math.cos(a - sp) * R * 1.19, Math.sin(a - sp) * R * 1.19); c.arc(0, 0, R * 1.19, a - sp, a + l - sp) } c.stroke()
      const size = clamp(R * 0.3 * Math.sqrt(60 / Math.max(24, line.length)), 34, 92)
      for (const a of line) { const [x, y, z] = spot(a.th, a.ph), k = 0.62 + z * 0.38, big = a === front ? 1.55 : 1, b = a.ball; b.style.transform = `translate(${(x * R).toFixed(1)}px,${(y * R).toFixed(1)}px) translate(-50%,-50%) scale(${((size * k * big) / 100).toFixed(3)}) `; const o = z < -0.1 ? 0.16 : clamp(0.34 + z * 0.75, 0, 1), dim = z < 0; if (a.o !== o.toFixed(2)) b.style.opacity = a.o = o.toFixed(2); b.style.zIndex = Math.round(z * 100) + (a === front ? 300 : 100); if (a.dim !== dim) { a.dim = dim; b.inert = dim; b.style.pointerEvents = dim ? 'none' : 'auto' } b.classList.toggle('now', a === A.now) }
      if (front && !G.tall) { const [x, y, z] = spot(front.th, front.ph); if (z > 0) { const i = A.items.findIndex((t) => t.album === front), fy = clamp(G.top + 92 + (Math.max(i, A.first()) - A.first()) * A.rowH + 20 - cy, G.top + 100 - cy, 400), ex = G.left - cx; c.globalAlpha = 0.95; c.strokeStyle = WHITE; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x * R + size * 0.75, y * R); c.lineTo(R * 1.13, y * R + (fy - y * R) * 0.6); c.lineTo(R * 1.13 + 20, fy); c.lineTo(ex, fy); c.stroke(); c.fillStyle = SPARK; c.beginPath(); c.arc(ex, fy, 4, 0, 7); c.fill() } }
    },
    track(t) { later = t.album; if (A) A.now = t.album },
  })
  var later; A.now ??= later
  const spin = (e) => { let x = e.clientX, y = e.clientY; moved = false; G.held = true; follow((v) => { const a = v.clientX - x, b = v.clientY - y; if (Math.abs(a) + Math.abs(b) > 3) moved = true; x = v.clientX; y = v.clientY; yaw += a / G.R; pitch = clamp(pitch + b / G.R, -1.4, 1.4); if (power()) A.box.dispatchEvent(new Event('scroll')) }, () => { G.held = false; const to = aim(); if (moved && to) { dx = yaw + to.ph; dy = pitch - clamp(to.th - Math.PI / 2, -1.2, 1.2) } setTimeout(() => { moved = false }) }) }, power = () => document.body.classList.contains('lite')
  root.querySelector('.spin').onpointerdown = spin; root.querySelector('.balls').onpointerdown = spin
  let top = A.box.scrollTop; A.box.addEventListener('scroll', () => { if (A.box.scrollTop !== top) { top = A.box.scrollTop; dx = dy = 0 } })
}
