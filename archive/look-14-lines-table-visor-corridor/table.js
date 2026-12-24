// Table. A projector table with the library standing on it as light: a block for every genre in every year, as tall as the number of
// songs. The song list floats in the light above. Click a block, a year or a genre.
import { fitted, genres } from '../shared.js'
import { clamp, deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { chips, ply, power, put, still } from './kit.js'
import './table.css'

const Y0 = 2004, N = 23, M = genres.length
export default async function table(root) {
  let A, G, all, hit = [], h = [], hot = null, now
  const spot = (u, v, y = 0) => { const s = 1 / (1 + v * 1.05), k = (1 - s) / (1 - 1 / 2.05); return [G.cx + u * G.hw * s, G.y0 - (G.y0 - G.y1) * k - y * s] }
  const count = (list) => { const m = new Int16Array(N * M); for (const t of list) m[genres.indexOf(t.album.genre) * N + t.album.year - Y0]++; return m }
  const poly = (c, p) => { c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...q)); c.closePath() }
  function draw({ lv, lite }) {
    if (!G || !all) return; const [c, w] = fitted(A.$('.cv')); c.globalCompositeOperation = 'lighter'
    const a = spot(-1, 0), b = spot(1, 0), d = spot(1, 1), e = spot(-1, 1)
    let g = c.createLinearGradient(0, G.y1, 0, G.lb); g.addColorStop(0, '#4fcdf73d'); g.addColorStop(1, '#4fcdf714'); c.fillStyle = g; poly(c, [spot(-1, 0.5), [G.ll, G.lb], [G.lr, G.lb], spot(1, 0.5)]); c.fill()
    c.fillStyle = '#1583ad38'; poly(c, [a, b, d, e]); c.fill(); c.strokeStyle = tone.light
    for (const [k, l] of [[0.95, 2], [0.2, 9]]) { c.globalAlpha = k; c.lineWidth = l; poly(c, [spot(-1.03, -0.05), spot(1.03, -0.05), spot(1.03, 1.05), spot(-1.03, 1.05)]); c.stroke() }
    c.globalAlpha = 0.25; c.lineWidth = 1; c.beginPath(); for (let i = 0; i <= N; i++) { const u = -1 + (2 * i) / N; c.moveTo(...spot(u, 0)); c.lineTo(...spot(u, 1)) } for (let j = 0; j <= M; j++) { c.moveTo(...spot(-1, j / M)); c.lineTo(...spot(1, j / M)) } c.stroke()
    const cols = Array.from({ length: N }, (_, i) => i).sort((p, q) => Math.abs(q - 11) - Math.abs(p - 11)); G.box = []
    for (let j = M - 1; j >= 0; j--) for (const i of cols) {
      const n = j * N + i; if (!all[n]) continue; const want = hit[n] * G.k * (lite ? 1 : 0.94 + lv[(i * 2 + j) % 48] * 0.16); h[n] = lite ? want : (h[n] ?? 0) + (want - (h[n] ?? 0)) * 0.12
      const u = -1 + (2 * (i + 0.5)) / N, v = (j + 0.5) / M, p = 0.74 / N, q = 0.3 / M, y = Math.max(2, h[n]), side = u < 0 ? 1 : -1, on = hot && ((hot.i === i && hot.j === j) || (hot.i === i && hot.j < 0) || (hot.j === j && hot.i < 0)), F = [spot(u - p, v - q), spot(u + p, v - q), spot(u + p, v - q, y), spot(u - p, v - q, y)], T = [F[3], F[2], spot(u + p, v + q, y), spot(u - p, v + q, y)], S = [spot(u + side * p, v - q), spot(u + side * p, v + q), spot(u + side * p, v + q, y), spot(u + side * p, v - q, y)]
      const full = all[n] * G.k; G.box.push([i, j, F[0][0], F[1][0], Math.min(T[2][1], spot(u, v + q, full)[1]), F[0][1]])
      c.fillStyle = on ? WHITE : tone.light; c.globalAlpha = hit[n] ? 0.32 : 0.07; poly(c, F); c.fill(); c.globalAlpha = hit[n] ? 0.16 : 0.04; poly(c, S); c.fill(); c.globalAlpha = hit[n] ? 0.75 : 0.12; poly(c, T); c.fill(); c.strokeStyle = on ? WHITE : tone.light; c.globalAlpha = hit[n] ? 0.6 : 0.14; c.lineWidth = 1; poly(c, F); c.stroke()
      if (now && now.i === i && now.j === j) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.strokeStyle = SPARK; c.lineWidth = 2.5; poly(c, T); c.stroke(); poly(c, F); c.stroke(); c.globalCompositeOperation = 'lighter' }
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.font = `600 ${A.small ? 12 : 15}px 'Saira Semi Condensed'`; c.textAlign = 'center'
    for (let i = 0; i < N; i++) if (!A.small || i % 4 === 0) { const [x, y] = spot(-1 + (2 * (i + 0.5)) / N, -0.05); c.fillStyle = hot?.i === i && hot.j < 0 ? '#fff' : '#a9d3e2'; c.fillText(A.W < 1120 ? `’${String(Y0 + i).slice(2)}` : Y0 + i, x, y + 19) }
    if (!A.small) { c.textAlign = 'right'; for (let j = 0; j < M; j++) { const [x, y] = spot(-1.03, (j + 0.5) / M); c.font = `600 ${17 - j * 0.6}px 'Saira Semi Condensed'`; c.fillStyle = hot?.j === j && hot.i < 0 ? '#fff' : '#a9d3e2'; c.fillText(genres[j], x - 8, y + 5) } }
  }
  const find = (e) => { const r = root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, b = G.box?.findLast((q) => x >= q[2] - 1 && x <= q[3] + 1 && y >= q[4] - 3 && y <= q[5] + 2); if (b) return { i: b[0], j: b[1], x, y: b[4] }; if (y > G.y0 + 2) { const i = Math.floor(((x - G.cx) / G.hw + 1) / 2 * N); return i >= 0 && i < N ? { i, j: -1, x, y: y - 14 } : null } for (let j = 0; j < M && !A.small; j++) { const p = spot(-1.03, (j + 0.5) / M); if (x < p[0] && x > p[0] - 100 && Math.abs(y - p[1]) < 11) return { i: -1, j, x, y: y - 14 } } return null }
  const say = (k) => (k.j < 0 ? `${Y0 + k.i}` : k.i < 0 ? genres[k.j] : `${genres[k.j]}, ${Y0 + k.i}`)
  A = await deck(root, `<canvas class="cv"></canvas><div class="pad" role="img" aria-label="Songs by genre and year"></div><p class="tip" hidden></p>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 401, floor: 0.7, warm: 0.12, glow: [0.5, 0.7] }),
    layout(api) { A = api; const { W, H, small } = api, foot = small ? 146 : 166, w = small ? W - 16 : Math.min(W - 32, 900), y0 = H - foot - (small ? 24 : 40), deep = small ? 84 : clamp(H * 0.23, 150, 230), k = small ? 1 : 2.1, lb = y0 - deep - k * 13 - 6; G = { cx: small ? W / 2 : W / 2 + 34, hw: small ? W / 2 - 16 : W / 2 - 118, y0, y1: y0 - deep, k, lb, ll: (W - w) / 2, lr: (W + w) / 2 }; api.$('.songs').classList.add('at'); put(root, { sl: (W - w) / 2, st: 54, sw: w, sh: lb - 54, pt: lb, pb: foot }) },
    built(api) { all ??= count(api.all); hit = count(api.items); if (power.lite) draw(still) }, draw,
    track(t) { now = { i: t.album.year - Y0, j: genres.indexOf(t.album.genre) } },
  })
  const pad = root.querySelector('.pad'), tip = root.querySelector('.tip')
  pad.onpointermove = (e) => { hot = find(e); pad.style.cursor = hot ? 'pointer' : ''; tip.hidden = !hot; if (hot) { const n = hot.j < 0 || hot.i < 0 ? A.all.filter((t) => (hot.i < 0 || t.album.year === Y0 + hot.i) && (hot.j < 0 || t.album.genre === genres[hot.j])).length : all[hot.j * N + hot.i]; tip.textContent = `${say(hot)}: ${n} songs`; tip.style.left = `${clamp(hot.x, 90, A.W - 90)}px`; tip.style.top = `${hot.y - 34}px` } if (power.lite) draw(still) }
  pad.onpointerleave = () => { hot = null; tip.hidden = true; if (power.lite) draw(still) }
  pad.onclick = (e) => { const k = find(e); if (k) A.narrow(say(k), (t) => (k.i < 0 || t.album.year === Y0 + k.i) && (k.j < 0 || t.album.genre === genres[k.j])) }
}
