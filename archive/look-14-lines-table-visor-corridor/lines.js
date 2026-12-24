// Lines. A transit map of the library: genres are the lines, albums the stations, and it runs left to right through the years.
import { albums, el, fitted, genres } from '../shared.js'
import { clamp, deck, room, songs, SPARK, WHITE } from './glow.js'
import { lineup, ply, power, put, still } from './kit.js'
import './lines.css'

const HUE = [195, 150, 255, 225, 300, 335, 172], SWAPS = [[2006, 1], [2008, 4], [2010, 2], [2012, 5], [2014, 0], [2016, 3], [2018, 1], [2021, 4], [2023, 2]], Y0 = 2004, N = 23
export default async function lines(root) {
  let A, G, now, on = new Set(albums)
  const ink = genres.map((_, i) => `oklch(0.83 0.12 ${HUE[i % 7]})`), order = genres.map((_, i) => i), steps = genres.map((_, g) => [[-1e9, g]])
  for (const [y, n] of SWAPS) { const [a, b] = [order[n], order[n + 1]]; order[n] = b; order[n + 1] = a; steps[a].push([y, n + 1]); steps[b].push([y, n]) }
  const X = (y) => G.pad + (y - Y0 + 0.5) * G.dx, lane = (n) => G.top + n * G.dy
  const yAt = (g, x) => { let y = lane(steps[g][0][1]); for (const [year, n] of steps[g].slice(1)) { const s = X(year) - G.dx / 2 - G.dy / 2; if (x > s) y += (lane(n) - y) * clamp((x - s) / G.dy, 0, 1) } return y }
  const genreOf = new Map(genres.map((g, i) => [g, i]))
  function lay(api) {
    const map = api.$('.city'), cells = Map.groupBy(albums, (a) => `${a.genre}${a.year}`); map.querySelectorAll('.st, .yr, .ln').forEach((n) => n.remove())
    for (const [i, g] of genres.entries()) { const f = api.facets.find((x) => x.name === g), b = el(`<button class="ln" style="--k:${ink[i]};top:${lane(i)}px">${g}<i>${f.n}</i></button>`); b.onclick = () => api.toggle(f); f.b = b; map.append(b) }
    for (let y = Y0; y < Y0 + N; y++) { const b = el(`<button class="yr" style="left:${X(y)}px" aria-label="Only ${y}">${G.dx < 40 ? `’${String(y).slice(2)}` : y}</button>`); b.onclick = () => api.narrow(String(y), (t) => t.album.year === y); map.append(b) }
    for (const l of cells.values()) l.forEach((a, k) => { const g = genreOf.get(a.genre), x = X(a.year) + (k - (l.length - 1) / 2) * Math.min(G.sz + 3, (G.dx - 4) / l.length + 6); a.at = [x, yAt(g, x)]; const b = (a.st = el(`<button class="st" style="--k:${ink[g]};left:${x.toFixed(1)}px;top:${a.at[1].toFixed(1)}px" aria-label="${a.title}, ${a.artist}, ${a.year}"><img alt="" src="${a.coverUrl}"><span class="${a.year > 2018 ? 'l' : ''}"><b>${a.title}</b>${a.artist}, ${a.genre}, ${a.year}</span></button>`)); b.onclick = () => api.narrow(a.title, (t) => t.album === a); map.append(b) })
  }
  function draw({ now: s, lite, lv }) {
    if (!G) return; const [c, w] = fitted(A.$('.city canvas')); c.lineJoin = 'round'
    genres.forEach((g, i) => {
      const lit = A.facets.find((f) => f.name === g).lit, xs = [G.pad - 8, ...steps[i].slice(1).flatMap(([y]) => { const m = X(y) - G.dx / 2; return [m - G.dy / 2, m + G.dy / 2] }), w - 10]
      c.strokeStyle = c.fillStyle = ink[i]; c.beginPath(); xs.forEach((x, k) => c[k ? 'lineTo' : 'moveTo'](x, yAt(i, x))); c.globalAlpha = lit ? 0.16 : 0.04; c.lineWidth = 15; c.stroke(); c.globalAlpha = lit ? 0.95 : 0.2; c.lineWidth = 4; c.stroke()
      if (!lite && lit) for (let k = 0; k < 3; k++) { const x = G.pad + ((s * 46 + k * (w / 3) + i * 97) % (w - G.pad - 14)); c.globalAlpha = 0.95; c.fillStyle = WHITE; c.beginPath(); for (let q = 0; q < 5; q++) c.roundRect(x - q * 7 - 3, yAt(i, x - q * 7) - 2.5, 6, 5, 2); c.fill() }
    })
    if (now?.at) { const [x, y] = now.at; c.strokeStyle = SPARK; c.lineWidth = 2.5; c.globalAlpha = 1; c.beginPath(); c.arc(x, y, G.sz * 0.78 + lv[1] * 5, 0, 7); c.stroke() }
  }
  const mark = (api) => { on = new Set(lineup(api)); const gs = new Set([...on].map((a) => a.genre)); for (const f of api.facets) f.lit = gs.has(f.name); for (const a of albums) if (a.st) { a.st.classList.toggle('dim', !on.has(a)); a.st.classList.toggle('now', a === now) } if (power.lite) draw(still) }
  await deck(root, `<div class="city" aria-label="Map of albums"><div><canvas></canvas></div></div>${songs}${ply}`, {
    ownSecs: true, scene: (cv) => room(cv, { seed: 307, floor: 0.86, warm: 0.12, glow: [0.5, 0.2] }),
    layout(api) { A = api; const { W, H, small } = api, h = small ? 262 : clamp(H * 0.385, 300, 400), w = Math.max(W - 32, 820), pad = 132; G = { w, h, pad, dx: (w - pad - 16) / N, top: 28, dy: (h - 72) / 6, sz: small ? 25 : Math.min(36, (h - 72) / 6 - 8) }; put(root, { mh: h, mw: w, sz: G.sz, sl: small ? 8 : 16, st: h + 14, sw: W - (small ? 16 : 32), sh: H - h - (small ? 162 : 180) }); api.$('.songs').classList.add('at'); lay(api); mark(api) },
    built: mark, draw, track(t) { now = t.album; if (A) mark(A); const m = root.querySelector('.city'); if (now.at) m.scrollLeft = now.at[0] - m.clientWidth / 2 },
  })
}
