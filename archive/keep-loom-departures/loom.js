// Loom. Every song in view is tied by threads of light to its artist on one side and its genre and year on the other. Follow a thread to
// see what belongs together; click either end to pull just those songs in.
import { el, fitted, genres } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { bare, ply, power, put, still } from './kit.js'
import './loom.css'

export default async function loom(root) {
  let A, G, ends = new Map(), hover = -1, pull = null, now
  const pin = (side, key, name, n, test, big) => { const b = el(`<button class="${big ? 'big' : ''}" aria-label="Only ${name}, ${n} songs"><b>${name}</b><i>${n}</i></button>`); b.onclick = () => A.narrow(name, test); b.onpointerenter = () => { pull = key }; b.onpointerleave = () => { pull = null }; ends.set(key, { b, side }); return b }
  function place() { const o = root.getBoundingClientRect(); for (const e of ends.values()) { const r = e.b.getBoundingClientRect(); e.y = r.top - o.top + r.height / 2; e.x = e.side < 0 ? r.right - o.left : r.left - o.left } }
  function draw({ now: s, lite, lv }) {
    if (!G || A.small || !ends.size) return; const [c] = fitted(A.$('.cv')), box = A.box, top = G.st + box.offsetTop, h = box.clientHeight, rh = A.rowH, a = Math.max(0, Math.floor(A.first())), b = Math.min(A.items.length, Math.ceil(A.first() + h / rh)); c.globalCompositeOperation = 'lighter'
    const lit = new Set(); if (A.view !== 'words') for (let i = a; i < b; i++) {
      const t = A.items[i], y = top + (i + 0.5) * rh - box.scrollTop; if (y < top + 4 || y > top + h - 4) continue; const mark = i === hover || i === A.cur, play = t === now
      for (const [key, q] of [[`a${t.artist}`, 1], [`g${t.album.genre}`, 1], [`y${t.album.year}`, 0.7]]) {
        const e = ends.get(key); if (!e) continue; const hot = mark || pull === key, x0 = e.side < 0 ? G.l : G.r, m = (x0 + e.x) / 2; if (hot) lit.add(key); const g = c.createLinearGradient(x0, 0, e.x, 0); g.addColorStop(0, tone.light); g.addColorStop(1, hot ? WHITE : '#2f9cd0'); c.strokeStyle = g; c.globalAlpha = hot ? 0.95 : (0.2 + (lite ? 0.08 : lv[(i * 3) % 48] * 0.3)) * q; c.lineWidth = hot ? 2.4 : 1.3; c.beginPath(); c.moveTo(x0, y); c.bezierCurveTo(m, y, m, e.y, e.x, e.y); c.stroke()
        if (hot) { c.globalAlpha = 0.16; c.lineWidth = 9; c.stroke() }
        if (!lite && (hot || play)) { const u = (s * 0.55 + i * 0.13) % 1, k = 1 - u, X = k ** 3 * x0 + 3 * k * k * u * m + 3 * k * u * u * m + u ** 3 * e.x, Y = k ** 3 * y + 3 * k * k * u * y + 3 * k * u * u * e.y + u ** 3 * e.y; c.globalAlpha = 1; c.fillStyle = play ? SPARK : WHITE; c.beginPath(); c.arc(X, Y, 3.2, 0, 7); c.fill() }
      }
    }
    for (const [k, e] of ends) { const on = lit.has(k); if (e.on !== on) { e.on = on; e.b.classList.toggle('lit', on) } }
  }
  await deck(root, `<canvas class="cv"></canvas><div class="pins l" aria-label="Artists"></div><div class="pins r"><div class="gs" aria-label="Genres"></div><div class="ys" aria-label="Years"></div></div><div class="secs top" aria-label="Filters"></div>${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2003, floor: 0.88, warm: 0.05, glow: [0.5, 0.5] }),
    layout(api) { A = api; const { W, H, small } = api, wide = W >= 1120, side = small ? 0 : wide ? 170 : 122, gap = small ? 0 : wide ? 150 : 62, sl = small ? 8 : 16 + side + gap; G = { l: sl, r: W - sl, st: small ? 54 : 16 }; api.$('.songs').classList.add('at'); put(root, { side, sl, sw: W - sl * 2, st: G.st, sh: H - G.st - (small ? 146 : 170), pb: 172 })
      if (!ends.size) { const n = (get) => Map.groupBy(api.all, get); api.$('.pins.l').append(...[...n((t) => t.artist)].sort((a, b) => a[0].localeCompare(b[0])).map(([k, l]) => pin(-1, `a${k}`, k, l.length, (t) => t.artist === k))); const g = n((t) => t.album.genre), y = n((t) => t.album.year); api.$('.gs').append(...genres.map((k) => pin(1, `g${k}`, k, g.get(k).length, (t) => t.album.genre === k, true))); api.$('.ys').append(...[...y.keys()].sort().map((k) => pin(1, `y${k}`, String(k), y.get(k).length, (t) => t.album.year === k))) } place() },
    built(api) { const on = new Set(api.items.flatMap((t) => [`a${t.artist}`, `g${t.album.genre}`, `y${t.album.year}`])); for (const [k, e] of ends) e.b.classList.toggle('dim', !on.has(k)); if (power.lite) draw(still) }, moved: () => { if (power.lite) draw(still) }, draw, track(t) { now = t },
  })
  A.box.addEventListener('pointermove', (e) => { const r = e.target.closest('.row'); hover = r ? r.ariaRowIndex - 1 : -1; if (power.lite) draw(still) }); A.box.addEventListener('pointerleave', () => { hover = -1; if (power.lite) draw(still) })
}
