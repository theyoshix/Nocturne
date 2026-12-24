// Lens. Your whole library is laid out behind the glass in tiny print, in the order you sorted it. The list is a magnifier over it:
// scroll and the library slides past underneath, or click anything in the small print to go there.
import { albums, fitted } from '../shared.js'
import { clamp, deck, room, songs, SPARK, tone, WHITE } from './glow.js'
import { label } from './hue.js'
import { chips, ply, power, put, still } from './kit.js'
import './lens.css'

export default async function lens(root) {
  let A, G, x = 0, hot = -1, now, pics = new Map()
  const colOf = (i) => Math.floor(i / G.per), slot = (e) => { const r = A.$('.print').getBoundingClientRect(), c = Math.floor((e.clientX - r.left - G.mid + x) / G.cw + 0.5), k = Math.floor((e.clientY - r.top) / G.ch), i = c * G.per + k; return c >= 0 && k < G.per && i < A.items.length ? i : -1 }
  function draw({ lite, lv }) {
    if (!G) return; const it = A.items, mid = A.first() + A.box.clientHeight / A.rowH / 2, to = (mid / G.per - 0.5) * G.cw; x = lite ? to : x + (to - x) * 0.14
    const [c, W, H] = fitted(A.$('.print canvas')), a = Math.max(0, Math.floor((x - G.mid) / G.cw)), b = Math.min(colOf(Math.max(0, it.length - 1)), Math.ceil((x + W - G.mid) / G.cw)); c.font = `500 ${G.fs}px 'Saira Semi Condensed'`; c.textBaseline = 'middle'
    if (!A.small) { c.save(); c.beginPath(); c.rect(0, 0, W, H); c.roundRect(G.l - 30, G.t - G.pt - 30, G.r - G.l + 60, G.e - G.t + 60, 44); c.clip('evenodd') }
    const f0 = Math.ceil(A.first() - 0.3), f1 = f0 + Math.floor(A.box.clientHeight / A.rowH), starts = new Map(A.bins.map((q) => [q.i, q]))
    for (let col = a; col <= b; col++) {
      const px = G.mid - x + (col - 0.5) * G.cw; if (px > G.l - 6 && px + G.cw < G.r + 6) continue; const near = clamp(1.05 - Math.abs(px + G.cw / 2 - G.mid) / (W * 0.85), 0.45, 1)
      for (let k = 0; k < G.per; k++) { const i = col * G.per + k, t = it[i]; if (!t) break; const y = (k + 0.5) * G.ch, on = t === now, h = i === hot, bin = starts.get(i)
        if (h || (i >= f0 && i < f1)) { c.globalAlpha = h ? 1 : 0.35; c.fillStyle = tone.light; c.fillRect(px, y - G.ch / 2, G.cw - 10, G.ch) }
        const im = pics.get(t.album); c.globalAlpha = near; if (im?.complete) c.drawImage(im, px + 2, y - G.ch / 2 + 1, G.ch - 2, G.ch - 2)
        c.fillStyle = h ? '#04121b' : on ? SPARK : bin ? WHITE : '#a9d3e2'; c.globalAlpha = h || on ? 1 : near; c.fillText(t.title, px + G.ch + 5, y + 0.5, G.cw - G.ch - (bin ? 46 : 20)); if (bin) { c.globalAlpha = near; c.fillStyle = tone.light; c.textAlign = 'right'; c.font = `600 ${G.fs + 3}px 'Saira Semi Condensed'`; c.fillText(label(A, bin).slice(0, 5), px + G.cw - 14, y); c.textAlign = 'left'; c.font = `500 ${G.fs}px 'Saira Semi Condensed'` } } }
    if (A.small) return; c.restore(); const [g] = fitted(A.$('.cv')); g.globalCompositeOperation = 'lighter'; g.strokeStyle = tone.light; const { l, r, t, e } = G, p = 26 + (lite ? 0 : lv[1] * 8); for (const [q, al, w] of [[7, 0.9, 3], [7, 0.2, 14], [p, 0.35, 1]]) { g.globalAlpha = al; g.lineWidth = w; g.beginPath(); g.roundRect(l - q, t - q, r - l + q * 2, e - t + q * 2, 26 + q); g.stroke() } g.globalAlpha = 0.8; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 60; i++) { const y = t + ((i + 0.5) / 60) * (e - t), v = 5 + (lite ? 0.3 : lv[i % 48]) * 15; g.moveTo(l - 11, y); g.lineTo(l - 11 - v, y); g.moveTo(r + 11, y); g.lineTo(r + 11 + v, y) } g.stroke()
  }
  await deck(root, `<div class="print" title=""><canvas></canvas></div><canvas class="cv"></canvas>${chips}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 1601, floor: 0.88, warm: 0.05, glow: [0.5, 0.45] }),
    layout(api) { A = api; if (!pics.size) for (const a of albums) { const im = new Image(); im.src = a.coverUrl; pics.set(a, im) } const { W, H, small } = api, foot = small ? 146 : 168, w = small ? W - 16 : W < 1120 ? W * 0.62 : 700, top = small ? 48 : 54, ph = small ? 168 : H - foot - top, ch = small ? 14 : 17, st = small ? top + ph + 8 : top + 34, sh = H - st - foot - (small ? 0 : 32); G = { pt: top, per: Math.floor(ph / ch), ch, cw: small ? 138 : 178, fs: small ? 11.5 : 13.5, mid: W / 2, l: small ? 1e5 : (W - w) / 2, r: small ? -1e5 : (W + w) / 2, t: st, e: st + sh }; api.$('.songs').classList.add('at'); put(root, { pt: top, ph, sl: (W - w) / 2, sw: w, st, sh }) },
    built: () => { if (power.lite) draw(still) }, moved: () => { if (power.lite) draw(still) }, draw, track(t) { now = t },
  })
  const p = root.querySelector('.print'); p.onpointermove = (e) => { hot = slot(e); p.style.cursor = hot >= 0 ? 'pointer' : ''; p.title = hot >= 0 ? `${A.items[hot].title}, ${A.items[hot].artist}` : ''; if (power.lite) draw(still) }; p.onpointerleave = () => { hot = -1; if (power.lite) draw(still) }
  p.onclick = (e) => { const i = slot(e); if (i >= 0) { A.goTo(i); A.box.scrollTop = (i - 3) * A.rowH } }; p.onwheel = (e) => { A.box.scrollTop += e.deltaY }
}
