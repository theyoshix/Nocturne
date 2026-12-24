// Index. The song list flows down and across in columns, like the index of a book, so several times as many songs are in view. Each new
// letter, year or genre is marked where it starts, and the bar along the bottom shows how far through you are.
import { el } from '../shared.js'
import { clamp, deck, room, songs } from './glow.js'
import { ink, label, wash } from './hue.js'
import { chips, ply, put } from './kit.js'
import './index.css'

export default async function index(root) {
  let A, G, starts = new Map()
  const mark = (api) => { if (!api.bins.length || !G) return; const n = Math.max(1, api.items.length), a = api.first() / n, b = (api.first() + G.k * G.per) / n, m = api.$('.span i'); m.style.left = `${clamp(a, 0, 1) * 100}%`; m.style.width = `${(clamp(b, 0, 1) - clamp(a, 0, 1)) * 100}%` }
  await deck(root, `${wash}${chips}${songs}<div class="span" aria-label="Jump to"><i></i></div>${ply}`, {
    scene: (cv) => room(cv, { seed: 1709, floor: 0.86, warm: 0.05, glow: [0.5, 0.3] }),
    layout(api) { A = api; ink(root, 'royal'); const { W, H, small } = api, rh = small ? 54 : 40, sh = H - (small ? 226 : 262), room2 = sh - (small ? 92 : 66), per = Math.floor(room2 / rh), k = small ? 1 : Math.max(2, Math.floor((W - 60) / 330)); G = { k, per, rh }; api.$('.songs').classList.add('at'); put(root, { sl: small ? 8 : 16, sw: W - (small ? 16 : 32), st: 54, sh, ch: per * rh }); root.style.setProperty('--k', k) },
    row(n, y) {
      if (!G) return; const i = n.ariaRowIndex - 1, first = Math.round(A.first()), r = i - first, inside = r >= 0 && r < G.k * G.per, col = Math.floor(r / G.per), to = (r % G.per) * G.rh + G.rh / 2; n.style.visibility = inside ? '' : 'hidden'; if (inside) n.style.transform = `translate(calc(${col} * (100% + 14px)),${(to - y).toFixed(1)}px)`
      const s = starts.get(i); if (s !== n.dataset.s) { if (s === undefined) delete n.dataset.s; else n.dataset.s = s }
    },
    built(api) { const n = Math.max(1, api.items.length); starts = new Map(api.bins.map((x) => [x.i, label(api, x)])); let last = -99; const w = api.$('.span').clientWidth; api.$('.span').replaceChildren(el('<i></i>'), ...api.bins.map((x) => { const p = (x.i / n) * w, t = label(api, x).replace(' bpm', ''), b = el(`<button style="left:${((x.i / n) * 100).toFixed(2)}%;width:${((x.n / n) * 100).toFixed(2)}%" aria-label="${api.sort.name} ${x.b}, ${x.n} songs">${p - last > t.length * 9 + 8 ? t : ''}</button>`); if (b.textContent) last = p; b.onclick = () => api.goTo(x.i); return b })); api.box.dispatchEvent(new Event('scroll')); mark(api) }, moved: mark,
  })
}
