// Stacks. Everything still to come stands behind the list in rows, one slab for each letter, year or genre. Scrolling brings the next
// slab forward; the one you've finished drops away in front of you.
import { el } from '../shared.js'
import { clamp, deck, room, songs } from './glow.js'
import { binOf, label } from './hue.js'
import { chips, ply, put } from './kit.js'
import './stacks.css'

export default async function stacks(root) {
  let slabs = new Map(), G, at = -1
  function make(api, x) { const albums = [...new Set(api.items.slice(x.i, x.i + x.n).map((t) => t.album))].slice(0, 14), n = el(`<button class="lay pan" aria-label="Go to ${label(api, x)}, ${x.n} songs"><b>${label(api, x)}</b><i>${x.n} ${x.n === 1 ? 'song' : 'songs'}</i><span>${albums.map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}</span></button>`); n.onclick = () => api.goTo(x.i); return n }
  function stand(api) {
    if (!G) return; const bins = api.view === 'songs' ? api.bins : [], now = binOf(api, Math.floor(api.first() + 0.3)), keep = new Set(); if (at === now && slabs.size) return; at = now
    for (let i = Math.max(0, now - 1); i <= Math.min(bins.length - 1, now + G.n + 1); i++) {
      const d = i - now; let n = slabs.get(i); const fresh = !n; if (fresh) { n = make(api, bins[i]); slabs.set(i, n) } keep.add(i)
      const y = d < 0 ? G.fall : -(G.gap * d * (1 - d * 0.035)); n.style.transform = `translateY(${y.toFixed(0)}px) scale(${d < 0 ? 1.12 : (1 - d * 0.052).toFixed(3)})`; n.style.opacity = d < 0 || d > G.n ? 0 : 1; n.style.setProperty('--f', clamp(1.1 - d * 0.1, 0.3, 1)); n.style.zIndex = d < 0 ? 30 : 20 - d; n.inert = d < 1 || d > G.n; if (fresh) api.$('.pile').append(n)
    }
    for (const [i, n] of slabs) if (!keep.has(i)) { n.remove(); slabs.delete(i) }
    api.$('.here-now').textContent = bins[now] ? label(api, bins[now]) : ''
  }
  const clear = () => { slabs.forEach((n) => n.remove()); slabs.clear(); at = -1 }
  await deck(root, `<div class="pile" aria-label="Coming up"></div>${chips}${songs}<div class="here-now" aria-hidden="true"></div>${ply}`, {
    scene: (cv) => room(cv, { seed: 1201, floor: 0.84, warm: 0.1, glow: [0.5, 0.25] }),
    layout(api) { const { W, H, small } = api, wide = W >= 1120, w = small ? W - 16 : wide ? 980 : W - 90, n = small ? 3 : wide ? 5 : 7, gap = small ? 40 : 47, st = (small ? 52 : 58) + n * gap * 0.84 + 6; G = { n, gap, fall: H * 0.5 }; api.$('.songs').classList.add('at'); put(root, { sl: (W - w) / 2, sw: w, st, sh: H - st - (small ? 146 : 170) }); clear(); stand(api) },
    built(api) { clear(); stand(api) }, moved: stand,
  })
}
