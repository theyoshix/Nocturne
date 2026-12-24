// Canopy. The library as a tree of light: genres are the boughs, artists the branches, album covers the leaves. Light climbs from the
// trunk to the album that's playing. Click any bough, branch or leaf to hear only that.
import { albums, fitted, genres } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { COLD, halves, hit, touch } from './half.js'
import { chips, ply, power, still } from './kit.js'
import './canopy.css'

export default async function canopy(root) {
  let A, G, boughs = [], hot = null, now, live = new Set(), pics = new Map(), lastF = 0
  function plan() { const span = 4.15, n = albums.length, gap = 1.1, unit = span / (n + gap * (genres.length - 1)); let a = -Math.PI / 2 - span / 2, k = 0; boughs = genres.map((g, i) => { const mine = albums.filter((x) => x.genre === g).sort((x, y) => x.artist.localeCompare(y.artist) || x.year - y.year), from = a, arms = [...Map.groupBy(mine, (x) => x.artist)].map(([name, list]) => { const s = a, leaves = list.map((album) => { const l = { album, a: a + unit / 2, r: k++ % 2 ? 1 : 0.885 }; a += unit; return l }); return { name, leaves, a: (s + a) / 2 } }); const b = { g, i, arms, a: (from + a) / 2, n: mine.length }; a += unit * gap; return b }) }
  const P = (a, r, s) => { const w = s ? Math.sin(s * 0.7 + a * 3) * 0.012 * r : 0; return [G.cx + Math.cos(a + w) * r * G.R, G.cy + Math.sin(a + w) * r * G.R] }
  const limb = (c, a, r, b, q, s) => { const [x, y] = P(a, r, s), [x1, y1] = P(a, r + (q - r) * 0.55, s), [x2, y2] = P(b, r + (q - r) * 0.4, s), [x3, y3] = P(b, q, s); return [x, y, x1, y1, x2, y2, x3, y3] }
  function draw({ now: s0, lv, f, lite }) {
    lastF = f; if (!G) return; const s = lite ? 0 : s0, [c] = fitted(A.$('.cv')), path = []; c.lineCap = 'round'
    const stroke = (p, col, w, al) => { c.strokeStyle = col; c.lineWidth = w; c.globalAlpha = al; c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(...p.slice(2)); c.stroke() }
    c.globalCompositeOperation = 'lighter'; const g = c.createLinearGradient(0, G.floor, 0, G.cy); g.addColorStop(0, '#0000'); g.addColorStop(1, tone.light); c.strokeStyle = g; for (let i = -3; i <= 3; i++) { c.globalAlpha = 0.75; c.lineWidth = 2; c.beginPath(); c.moveTo(G.cx + i * 13, G.floor); c.bezierCurveTo(G.cx + i * 4, G.floor - 40, G.cx + i * 2, G.cy + 40, G.cx, G.cy); c.stroke() }
    for (const b of boughs) { const col = COLD[b.i], any = b.arms.some((m) => m.leaves.some((l) => live.has(l.album))), hb = hot?.b === b && !hot.m, k = lite ? 0.3 : lv[(b.i * 6 + 2) % 48], p1 = limb(c, -Math.PI / 2 + (b.a + Math.PI / 2) * 0.35, 0.02, b.a, 0.36, s); stroke(p1, hb ? WHITE : col, 3 + k * 3, any ? 0.8 : 0.15); stroke(p1, col, 12 + k * 14, any ? 0.12 : 0.02)
      for (const m of b.arms) { const on = m.leaves.some((l) => live.has(l.album)), hm = hb || (hot?.m === m && !hot.l), p2 = limb(c, b.a, 0.36, m.a, 0.64, s); stroke(p2, hm ? WHITE : col, hm ? 3 : 1.9, on ? 0.75 : 0.13)
        for (const l of m.leaves) { const p3 = limb(c, m.a, 0.64, l.a, l.r - 0.03, s), lit = live.has(l.album); stroke(p3, hm || hot?.l === l ? WHITE : col, hm ? 1.8 : 1.1, lit ? 0.6 : 0.1); if (l.album === now) path.push(p1, p2, p3) } } }
    if (path.length) { for (const p of path) { stroke(p, WHITE, 2.4, 0.95); stroke(p, tone.light, 10, 0.2) } for (const [u0, col, r] of lite ? [[f, SPARK, 5]] : [[f, SPARK, 5.5], [(s * 0.3) % 1, WHITE, 3], [(s * 0.3 + 0.5) % 1, WHITE, 3]]) { const q = Math.min(2, Math.floor(u0 * 3)), u = u0 * 3 - q, v = 1 - u, p = path[q]; c.fillStyle = col; c.globalAlpha = 1; c.beginPath(); c.arc(v ** 3 * p[0] + 3 * v * v * u * p[2] + 3 * v * u * u * p[4] + u ** 3 * p[6], v ** 3 * p[1] + 3 * v * v * u * p[3] + 3 * v * u * u * p[5] + u ** 3 * p[7], r, 0, 7); c.fill() } }
    c.globalCompositeOperation = 'source-over'; let last
    const leaf = (l, big) => { const [x, y] = P(l.a, l.r, s), on = live.has(l.album), r = big ? 34 : l.album === now ? G.leaf * 1.45 : G.leaf; let im = pics.get(l.album); if (!im) { im = new Image(); im.onload = again; im.src = l.album.coverUrl; pics.set(l.album, im) } c.globalAlpha = on || big ? 1 : 0.16; if (im.complete && im.naturalWidth) { c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.drawImage(im, x - r, y - r, r * 2, r * 2); c.restore() } c.strokeStyle = l.album === now ? SPARK : big ? WHITE : tone.light; c.lineWidth = l.album === now || big ? 2.5 : 1.1; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke() }
    for (const b of boughs) for (const m of b.arms) for (const l of m.leaves) if (l.album === now || l === hot?.l) last = l === hot?.l ? l : last ?? l; else leaf(l)
    const cur = boughs.flatMap((b) => b.arms.flatMap((m) => m.leaves)).find((l) => l.album === now); if (cur && cur !== hot?.l) leaf(cur); if (hot?.l) leaf(hot.l, true); void last
    c.font = `600 ${A.small ? 12.5 : 18}px 'Saira Semi Condensed'`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; for (const b of boughs) { const [x, y] = P(b.a, 0.37, s); c.globalAlpha = 0.85; c.strokeStyle = '#04121b'; c.lineWidth = 6; c.strokeText(b.g, x, y); c.globalAlpha = 1; c.fillStyle = hot?.b === b ? WHITE : '#dff5ff'; c.fillText(b.g, x, y) }
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }
  const find = (x, y) => { let best = null, d0 = 1e9; const near = (a, r, max, o) => { const [px, py] = P(a, r), d = Math.hypot(px - x, py - y); if (d < max && d < d0) { d0 = d; best = o() } }; for (const b of boughs) { near(b.a, 0.37, 34, () => ({ b, name: b.g, say: `${b.g}: ${b.n} albums`, has: (t) => t.album.genre === b.g })); for (const m of b.arms) { near(m.a, 0.64, 13, () => ({ b, m, name: m.name, say: `${m.name}: ${m.leaves.length} ${b.g} ${m.leaves.length === 1 ? 'album' : 'albums'}`, has: (t) => t.artist === m.name })); for (const l of m.leaves) near(l.a, l.r, 13, () => ({ b, m, l, name: l.album.title, say: `${l.album.title}, ${l.album.artist}, ${l.album.year}`, has: (t) => t.album === l.album })) } } return best }
  await deck(root, `<canvas class="cv"></canvas>${hit}${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2707, floor: 0.82, warm: 0.05, glow: [0.25, 0.4] }),
    layout(api) { A = api; const g = halves(api, root, { tall: 0.44, small: 0.33 }), R = Math.min(g.w / 2 - 24, (g.h - 30) / 1.52); G = { ...g, R, cx: g.x + g.w / 2, cy: g.y + 18 + R, floor: g.y + g.h, leaf: api.small ? 5.5 : R * 0.042 }; if (!boughs.length) plan() },
    built(api) { live = new Set(api.items.map((t) => t.album)); again() }, draw, track(t) { now = t.album },
  })
  touch(root, find, (k) => A.narrow(k.name, k.has), (k) => { hot = k; again() })
}
