// River. Your library flowing through the years, one band of light for each genre, as wide as the music you have from then. Albums float
// on it. Filter or search and the river narrows to what's left; click a band to go to that genre and year.
import { albums, fitted, genres } from '../shared.js'
import { clamp, deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { COLD, hit, over, touch } from './half.js'
import { chips, ply, power, put, still } from './kit.js'
import './river.css'

export default async function river(root) {
  let A, G, now, hot = null, ys = [], want = [], v = [], pics = new Map(), scale = 1, wantScale = 1
  const X = (i) => G.x + 34 + (i / (ys.length - 1)) * (G.w - 68)
  const soft = (r) => r.map((n, i) => ((r[i - 1] ?? n) + n * 2 + (r[i + 1] ?? n)) / 4)
  function count(api) { const m = genres.map(() => ys.map(() => 0)); if (api.view === 'songs') for (const t of api.items) m[genres.indexOf(t.album.genre)][ys.indexOf(t.album.year)]++; want = m.map(soft); const top = Math.max(1, ...ys.map((_, i) => want.reduce((s, r) => s + r[i], 0))); wantScale = (G.h - 58) / top; if (!v.length || power.lite) { v = want.map((r) => [...r]); scale = wantScale } }
  const stack = () => { const mid = G.y + (G.h - 22) / 2, edge = ys.map((_, i) => mid - (v.reduce((s, r) => s + r[i], 0) * scale) / 2); const out = [edge.slice()]; for (const r of v) out.push(edge.map((_, i) => (edge[i] += r[i] * scale))); return out }
  const run = (c, line, back) => { const n = ys.length; for (let q = 0; q < n; q++) { const i = back ? n - 1 - q : q, j = back ? i + 1 : i - 1; if (!q) { c.lineTo(X(i), line[i]); continue } const m = (X(i) + X(j)) / 2; c.bezierCurveTo(m, line[j], m, line[i], X(i), line[i]) } }
  function draw({ now: s, lv, lite }) {
    if (!G || !v.length) return; if (!lite) { v.forEach((r, g) => r.forEach((n, i) => { r[i] += (want[g][i] - n) * 0.12 })); scale += (wantScale - scale) * 0.12 }
    const [c] = fitted(A.$('.cv')), e = stack(), taken = []; c.lineJoin = 'round'
    v.forEach((r, g) => { const a = e[g], b = e[g + 1], lit = hot?.g === g, col = COLD[g]; if (Math.max(...r) * scale < 0.6) return; c.globalCompositeOperation = 'lighter'; const k = lite ? 0.3 : lv[(g * 6 + 2) % 48]; c.beginPath(); c.moveTo(X(0), a[0]); run(c, a); run(c, b, true); c.closePath(); c.fillStyle = col; c.globalAlpha = (lit ? 0.5 : 0.24) + k * 0.14; c.fill(); c.strokeStyle = lit ? WHITE : col; c.globalAlpha = 0.9; c.lineWidth = lit ? 2.2 : 1.4; c.beginPath(); run(c, a); c.stroke()
      c.setLineDash([26, 60]); for (const u of [0.25, 0.5, 0.75]) { c.lineDashOffset = lite ? g * 31 + u * 90 : -s * (26 + u * 22) - g * 31 - u * 90; c.globalAlpha = 0.4 + k * 0.5; c.lineWidth = 1.3; c.beginPath(); run(c, a.map((y, i) => y + (b[i] - y) * u)); c.stroke() } c.setLineDash([]) })
    c.globalCompositeOperation = 'source-over'; const inlist = new Set(A.view === 'songs' ? A.items.map((t) => t.album) : [])
    c.font = `600 ${A.small ? 13 : 17}px 'Saira Semi Condensed'`; const tags = []; v.forEach((r, g) => { const tw = c.measureText(genres[g]).width, best = r.map((n, i) => [n, i]).filter(([n, i]) => n * scale > 17 && X(i) - tw / 2 > 8 && X(i) + tw / 2 < G.w - 8).sort((p, q) => q[0] - p[0]).map(([, i]) => [X(i), (e[g][i] + e[g + 1][i]) / 2, tw / 2 + 6, g]).find(([x, y, w]) => !tags.some((t) => Math.abs(t[0] - x) < t[2] + w && Math.abs(t[1] - y) < 24)); if (best) tags.push(best) })
    for (const a of [now, ...albums]) { if (!a || !inlist.has(a)) continue; const g = genres.indexOf(a.genre), i = ys.indexOf(a.year), t = e[g][i], th = e[g + 1][i] - t, sd = Number.parseInt(a.id.replace(/\D/g, '') || '7') || a.title.length * 17, r = clamp(th * 0.42, 5, a === now ? 22 : A.small ? 9 : 16), x = clamp(X(i) + (((sd * 37) % 41) - 20) * 0.6, G.x + 22, G.x + G.w - 22), y = t + th / 2 + (lite ? 0 : Math.sin(s * 0.9 + sd) * Math.min(3, th * 0.08)); if ((a !== now && tags.some((q) => Math.abs(q[0] - x) < q[2] + r && Math.abs(q[1] - y) < 9 + r)) || taken.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 1)) continue; taken.push([x, y, r]); let im = pics.get(a); if (!im) { im = new Image(); im.src = a.coverUrl; im.onload = again; pics.set(a, im) } c.globalAlpha = 1; if (im.complete && im.naturalWidth) { c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.drawImage(im, x - r, y - r, r * 2, r * 2); c.restore() } c.strokeStyle = a === now ? SPARK : WHITE; c.globalAlpha = a === now ? 1 : 0.7; c.lineWidth = a === now ? 2.6 : 1; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke() }
    c.font = `600 ${A.small ? 13 : 17}px 'Saira Semi Condensed'`; c.textBaseline = 'middle'; c.textAlign = 'center'; c.lineWidth = 5; c.lineJoin = 'round'; for (const [x, y, , g] of tags) { c.globalAlpha = 0.75; c.strokeStyle = '#04121b'; c.strokeText(genres[g], x, y); c.globalAlpha = 1; c.fillStyle = WHITE; c.fillText(genres[g], x, y) }
    c.font = `500 ${A.small ? 12 : 15}px 'Saira Semi Condensed'`; c.textAlign = 'center'; const each = A.small ? 5 : A.W < 1120 ? 2 : 1; ys.forEach((y, i) => { if (i % each) return; c.globalAlpha = hot?.i === i ? 1 : 0.75; c.fillStyle = hot?.i === i ? WHITE : '#c4e4f0'; c.fillText(A.small || A.W < 1120 ? `’${String(y).slice(2)}` : y, X(i), G.y + G.h - 8) }); c.textAlign = 'left'
    if (hot) { c.globalCompositeOperation = 'lighter'; c.fillStyle = tone.light; c.globalAlpha = 0.16; const w = (G.w - 68) / (ys.length - 1); c.fillRect(X(hot.i) - w / 2, G.y, w, G.h - 20) }
  }
  const again = () => { if (power.lite && A) draw(still) }
  const find = (x, y) => { if (!v.length) return null; const i = clamp(Math.round(((x - G.x - 34) / (G.w - 68)) * (ys.length - 1)), 0, ys.length - 1), e = stack(), g = v.findIndex((_, k) => y >= e[k][i] && y < e[k + 1][i]), has = (t) => (g < 0 || t.album.genre === genres[g]) && t.album.year === ys[i]; if (g < 0 && y < G.y + G.h - 22) return null; const n = A.all.filter(has).length; return n ? { g, i, has, name: `${g < 0 ? '' : `${genres[g]}, `}${ys[i]}`, say: `${g < 0 ? '' : `${genres[g]}, `}${ys[i]}: ${n} songs` } : null }
  await deck(root, `<canvas class="cv"></canvas>${hit}${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 2503, floor: 0.9, warm: 0.04, glow: [0.5, 0.25] }),
    layout(api) { A = api; ys = [...new Set(albums.map((a) => a.year))].sort(); const { W, H, small } = api, y = small ? 46 : 52, h = small ? 200 : W < 1120 ? 320 : Math.min(300, H * 0.35), st = y + h + 8; G = { x: 0, y, w: W, h }; over(root, G); api.$('.songs').classList.add('at'); put(root, { sl: small ? 8 : 16, sw: W - (small ? 16 : 32), st, sh: H - st - (small ? 146 : 170) }); if (api.items.length) { count(api); v = want.map((r) => [...r]); scale = wantScale } },
    built(api) { count(api); again() }, draw, track(t) { now = t.album },
  })
  touch(root, find, (k) => A.narrow(k.name, k.has), (k) => { hot = k; again() })
}
