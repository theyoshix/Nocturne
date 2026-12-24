// Chord. Your artists and genres round a ring, joined by ribbons as wide as the songs they share. Point at a name to see what it's tied
// to; click to hear only that. The playing song's ribbon carries the light.
import { artists, fitted, genres } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { COLD, halves, hit, touch } from './half.js'
import { chips, ply, power, still } from './kit.js'
import './chord.css'

const TAU = Math.PI * 2
export default async function chord(root) {
  let A, G, nodes = [], ties = [], hot = null, now, live = new Set(), img = new Image(), lastF = 0
  function plan(api) {
    const n = (l, k) => l.reduce((s, t) => s + (k(t) ? 1 : 0), 0), all = api.all, gapA = 0.028, gapG = 0.05, spanA = TAU * 0.6 - gapA * artists.length, spanG = TAU * 0.4 - gapG * genres.length; let a = Math.PI * 0.4; nodes = []
    for (const k of artists) { const c = n(all, (t) => t.artist === k), w = (c / all.length) * spanA; nodes.push({ kind: 'a', k, c, a, b: a + w, at: a }); a += w + gapA } a += 0.02
    for (const [i, k] of genres.entries()) { const c = n(all, (t) => t.album.genre === k), w = (c / all.length) * spanG; nodes.push({ kind: 'g', k, c, i, a, b: a + w, at: a }); a += w + gapG }
    ties = []; for (const p of nodes.filter((x) => x.kind === 'a')) for (const q of nodes.filter((x) => x.kind === 'g').reverse()) { const c = n(all, (t) => t.artist === p.k && t.album.genre === q.k); if (c) ties.push({ p, q, c, a: p.at, b: (p.at += (c / p.c) * (p.b - p.a)) }) }
    for (const t of [...ties].reverse()) { t.c1 = t.q.at; t.c2 = t.q.at += (t.c / t.q.c) * (t.q.b - t.q.a) }
  }
  /** Level labels down each side, nudged apart, each with a line to its piece of the ring. */
  function seat() { for (const side of [-1, 1]) { const l = nodes.filter((n) => (Math.cos((n.a + n.b) / 2) < 0 ? -1 : 1) === side && !(G.few && n.kind === 'a')).map((n) => { n.side = side; n.y = G.cy + Math.sin((n.a + n.b) / 2) * (G.R + 20); return n }).sort((a, b) => a.y - b.y), gap = G.few ? 15 : 21, lo = G.y + 12, hi = G.y + G.h - 12; l.forEach((n, i) => { n.y = Math.max(n.y, i ? l[i - 1].y + gap : lo) }); for (let i = l.length - 1; i >= 0; i--) l[i].y = Math.min(l[i].y, i < l.length - 1 ? l[i + 1].y - gap : hi); for (const n of l) { const d = n.y - G.cy, r = G.R + 34; n.x = G.cx + side * Math.max(G.few ? 40 : 58, Math.sqrt(Math.max(0, r * r - d * d))) } } }
  function draw({ now: s, lv, f, lite }) {
    lastF = f; if (!G) return; const [c] = fitted(A.$('.cv')), { cx, cy, R } = G, P = (a, r = R) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r], isNow = (t) => now && t.p.k === now.artist && t.q.k === now.album.genre, near = (n) => !hot || hot.n === n || ties.some((t) => (t.p === n && t.q === hot.n) || (t.q === n && t.p === hot.n)); c.globalCompositeOperation = 'lighter'
    for (const t of [...ties].sort((x, y) => isNow(x) - isNow(y))) { const play = isNow(t), on = live.has(t.p.k + t.q.k), lit = hot ? t.p === hot.n || t.q === hot.n : on, k = lite ? 0.3 : lv[(t.q.i * 6 + 3) % 48]; c.beginPath(); c.arc(cx, cy, R, t.a, t.b); c.quadraticCurveTo(cx, cy, ...P(t.c1)); c.arc(cx, cy, R, t.c1, t.c2); c.quadraticCurveTo(cx, cy, ...P(t.a)); c.fillStyle = COLD[t.q.i]; c.globalAlpha = lit ? (hot ? 0.5 : 0.2) + k * 0.16 : 0.035; c.fill(); c.strokeStyle = play ? WHITE : COLD[t.q.i]; c.globalAlpha = lit || play ? 0.8 : 0.1; c.lineWidth = play ? 2.2 : 1; c.stroke()
      if (play) { const [x0, y0] = P((t.a + t.b) / 2), [x1, y1] = P((t.c1 + t.c2) / 2), dots = lite ? [f] : [f, (s * 0.4) % 1, (s * 0.4 + 0.5) % 1]; dots.forEach((u, i) => { const v = 1 - u; c.globalAlpha = 1; c.fillStyle = i ? WHITE : SPARK; c.beginPath(); c.arc(v * v * x0 + 2 * u * v * cx + u * u * x1, v * v * y0 + 2 * u * v * cy + u * u * y1, i ? 3 : 6, 0, 7); c.fill() }) } }
    c.font = `600 ${G.fs}px 'Saira Semi Condensed'`; c.textBaseline = 'middle'
    for (const n of nodes) { const on = near(n), m = (n.a + n.b) / 2, col = n.kind === 'g' ? COLD[n.i] : tone.light, k = lite ? 0.3 : lv[Math.floor((m / TAU) * 96) % 48]; c.globalCompositeOperation = 'lighter'; c.strokeStyle = hot?.n === n ? WHITE : col; c.globalAlpha = on ? 1 : 0.3; c.lineWidth = 7; c.beginPath(); c.arc(cx, cy, R + 6, n.a, n.b); c.stroke(); c.globalAlpha = on ? 0.3 : 0.08; c.lineWidth = 4 + k * 16; c.beginPath(); c.arc(cx, cy, R + 11 + k * 8, n.a, n.b); c.stroke()
      if (n.kind === 'a' && G.few) continue; const mine = now && (n.k === now.artist || n.k === now.album.genre); c.globalCompositeOperation = 'source-over'; c.strokeStyle = col; c.globalAlpha = on ? 0.6 : 0.2; c.lineWidth = 1; c.beginPath(); c.moveTo(...P(m, R + 10)); c.lineTo(...P(m, R + 20)); c.lineTo(n.x - n.side * 4, n.y); c.stroke(); c.save(); c.textAlign = n.side < 0 ? 'right' : 'left'; c.globalAlpha = on ? 1 : 0.45; c.fillStyle = hot?.n === n ? WHITE : mine ? '#ffc09a' : '#e2f6ff'; c.shadowColor = '#04121b'; c.shadowBlur = 5; c.fillText(n.k, n.x, n.y); c.restore() }
    if (img.complete && img.naturalWidth) { const r = R * 0.2; c.globalAlpha = 1; c.save(); c.beginPath(); c.arc(cx, cy, r, 0, 7); c.clip(); c.drawImage(img, cx - r, cy - r, r * 2, r * 2); c.restore(); c.strokeStyle = tone.light; c.lineWidth = 2; c.shadowColor = tone.light; c.shadowBlur = 18; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke(); c.shadowBlur = 0; c.strokeStyle = SPARK; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, r + 5, -Math.PI / 2, -Math.PI / 2 + f * TAU); c.stroke() }
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }
  const find = (x, y) => { const t = nodes.find((n) => n.x !== undefined && Math.abs(y - n.y) < 10 && (x - n.x) * n.side > -4 && (x - n.x) * n.side < 125); if (t) return { n: t, say: `${t.k}: ${t.c} songs` }; const d = Math.hypot(x - G.cx, y - G.cy); if (d < G.R - 6 || d > G.R + 22) return null; let a = Math.atan2(y - G.cy, x - G.cx); while (a < nodes[0].a - 0.02) a += TAU; const n = nodes.find((q) => a >= q.a - 0.02 && a <= q.b + 0.02); return n ? { n, say: `${n.k}: ${n.c} songs` } : null }
  await deck(root, `<canvas class="cv"></canvas>${hit}${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2609, floor: 0.9, warm: 0.05, glow: [0.25, 0.45] }),
    layout(api) { A = api; const g = halves(api, root, { tall: 0.46, small: 0.34 }), lab = api.small ? 18 : 152; G = { ...g, cx: g.x + g.w / 2, cy: g.y + g.h / 2, R: Math.min(g.w / 2 - lab, g.h / 2 - (api.small ? 22 : 34)), fs: api.small ? 12 : 16, few: api.small }; if (!nodes.length) plan(api); seat() },
    built(api) { live = new Set(api.items.map((t) => t.artist + t.album.genre)); again() }, draw, track(t) { now = t; img = new Image(); img.onload = again; img.src = t.album.coverUrl },
  })
  touch(root, find, ({ n }) => A.narrow(n.k, n.kind === 'a' ? (t) => t.artist === n.k : (t) => t.album.genre === n.k), (k) => { hot = k; again() })
}
