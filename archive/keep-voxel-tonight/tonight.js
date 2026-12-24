// Tonight. Your queue on a real clock. Each genre has a lane, each song is a block as long as it lasts, and everything slides towards
// the playhead. You can see what's on at half past nine and when it will all be over. Lane names filter the list.
import { el, fitted, genres, player, rngBars } from '../shared.js'
import { deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { ply, power, put, still } from './kit.js'
import './tonight.css'

export default async function tonight(root) {
  let A, G, key = '', blocks = [], lastF = 0; const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  function lay() {
    const from = Math.max(0, player.i - 2), q = player.queue.slice(from, player.i + 24), k = `${q.map((t) => t.id).join()}${player.i}${G.pps}`; if (k === key) return; key = k; let at = -player.queue.slice(from, player.i).reduce((s, t) => s + t.duration, 0)
    blocks = q.map((t, i) => { const n = from + i, w = t.duration * G.pps - 4, lane = genres.indexOf(t.album.genre), bars = rngBars(t.seed, 60).map((v, j) => `M${j * 4 + 2} ${(10 - v * 9).toFixed(1)}V${(10 + v * 9).toFixed(1)}`).join(''), b = el(`<button class="blk${n === player.i ? ' live' : n < player.i ? ' past' : ''}" style="width:${w.toFixed(0)}px;top:${lane * G.lh + 2}px;height:${G.lh - 5}px" aria-label="Play ${t.title} by ${t.artist}" title="${t.title}, ${t.artist}"><img alt="" src="${t.album.coverUrl}"><b>${t.title}</b><svg viewBox="0 0 240 20" preserveAspectRatio="none" aria-hidden="true"><path d="${bars}"/></svg></button>`); b.onclick = () => player.play(player.queue, n); const o = { b, at, t, lane, n }; at += t.duration; return o }); A.$('.blks').replaceChildren(...blocks.map((x) => x.b))
    const left = player.queue.slice(player.i).reduce((s, t) => s + t.duration, 0); A.$('.ends').textContent = `Ends ${clock(Date.now() + (left - player.t) * 1000)}`
  }
  function draw({ lv, f, lite }) {
    lastF = f; if (!G || !player.track) return; lay(); const X = (s) => G.head + (s - player.t) * G.pps, [c, w, h] = fitted(A.$('.lanes')), yy = (l) => (l + 0.5) * G.lh; for (const o of blocks) o.b.style.transform = `translateX(${X(o.at).toFixed(1)}px)`
    c.globalCompositeOperation = 'lighter'; c.strokeStyle = tone.light; c.fillStyle = tone.light; for (let l = 0; l < genres.length; l++) { const k = lite ? 0.3 : lv[(l * 6 + 2) % 48]; c.globalAlpha = 0.05 + k * 0.07; c.fillRect(0, l * G.lh + 1, w, G.lh - 3); c.globalAlpha = 0.25; c.fillRect(0, (l + 1) * G.lh - 1, w, 1) }
    const base = Date.now(), step = G.pps > 0.8 ? 120 : 300, first = Math.ceil((base / 1000 - G.head / G.pps) / step) * step; c.font = `500 ${A.small ? 12.5 : 15}px 'Saira Semi Condensed'`; c.textBaseline = 'middle'; c.textAlign = 'center'; for (let s = first; ; s += step) { const x = G.head + (s - base / 1000) * G.pps; if (x > w) break; c.globalAlpha = 0.2; c.fillRect(x, 0, 1, G.lh * 7); if (Math.abs(x - G.head) < 60 || x < 30 || x > w - 150) continue; c.globalAlpha = 0.85; c.fillText(clock(s * 1000), x, h - 11) }
    for (let i = 0; i < blocks.length - 1; i++) { const a = blocks[i], b = blocks[i + 1], x = X(b.at) - 4, y0 = yy(a.lane), y1 = yy(b.lane); if (x < 0 || x > w + 60) continue; const go = a.n === player.i; for (const [q, al] of [[go ? 3 : 2, 0.95], [10, 0.18]]) { c.strokeStyle = go ? WHITE : tone.light; c.globalAlpha = al; c.lineWidth = q; c.beginPath(); c.moveTo(x - 1, y0); c.bezierCurveTo(x + 26, y0, x - 24, y1, x + 5, y1); c.stroke() } }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = SPARK; c.fillRect(G.head - 1.5, 0, 3, G.lh * 7 + 4); c.font = `600 ${A.small ? 13 : 16}px 'Saira Semi Condensed'`; c.textAlign = 'center'; c.fillStyle = '#ffc09a'; c.fillText(clock(base), G.head, h - 11)
  }
  const again = () => { if (power.lite && A) draw({ ...still, f: lastF }) }
  await deck(root, `<section class="plan pan" aria-label="Tonight"><div class="names" aria-label="Genres"></div><div class="track"><div class="blks"></div><canvas class="lanes"></canvas><span class="ends"></span></div></section>${songs}${ply}`, {
    ownSecs: true, scene: (cv) => room(cv, { seed: 3001, floor: 0.88, warm: 0.05, glow: [0.3, 0.2] }),
    layout(api) { const first = !A; A = api; key = ''; const { W, H, small } = api, lh = small ? 27 : W < 1120 ? 40 : 33, g = small ? 8 : 16, nw = small ? 74 : 128, ph = lh * 7 + 24 + 12, st = ph + g + 10; G = { lh, pps: small ? 0.42 : W < 1120 ? 0.85 : 1.02, head: (W - g * 2 - nw) * (small ? 0.2 : 0.17) }; api.$('.songs').classList.add('at'); put(root, { g, nw, ph, lh, sl: g, sw: W - g * 2, st, sh: H - st - (small ? 146 : 170) }); if (first) api.$('.names').append(...genres.map((n) => { const f = api.facets.find((x) => x.name === n), b = el(`<button aria-pressed="false">${n}<i>${f.n}</i></button>`); b.onclick = () => api.toggle(f); f.b = b; return b })) },
    built: again, moved: again, draw, track: () => { key = '' },
  })
}
