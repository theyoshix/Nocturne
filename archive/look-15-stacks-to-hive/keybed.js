// Keys. A keyboard of light. Each white key is a letter, year or step of whatever you sorted by; the black keys are your genres. Press
// one to go there or to filter. The keys glow with the music.
import { el, genres } from '../shared.js'
import { deck, room, songs } from './glow.js'
import { binOf, label } from './hue.js'
import { ply, put } from './kit.js'
import './keybed.css'

export default async function keyboard(root) {
  let A, at = -1, white = [], black = []
  const mark = (api) => { if (!white.length) return; const b = api.view === 'songs' ? binOf(api, Math.floor(api.first() + 0.3)) : -1; if (b === at) return; at = b; white.forEach((n, i) => { n.ariaCurrent = i === b }) }
  await deck(root, `${ply}${songs}<div class="piano"><div class="bed"><div class="white" aria-label="Jump to"></div><div class="black" aria-label="Genres"></div></div></div>`, {
    ownSecs: true, scene: (cv) => room(cv, { seed: 1801, floor: 0.7, warm: 0.12, glow: [0.5, 0.95] }),
    layout(api) { const first = !A; A = api; const { H, small } = api, ph = small ? 150 : 210, top = small ? 150 : 172; api.$('.songs').classList.add('at'); put(root, { ph, sl: small ? 8 : 16, sw: api.W - (small ? 16 : 32), st: top, sh: H - top - ph - 12 }); if (first) { black = genres.map((g) => { const f = api.facets.find((x) => x.name === g), b = el(`<button><span>${g}</span><i>${f.n}</i></button>`); b.onclick = () => api.toggle(f); f.b = b; return b }); api.$('.black').append(...black) } },
    built(api) { at = -2; white = api.bins.map((x) => { const b = el(`<button aria-label="${api.sort.name} ${x.b}, ${x.n} songs"><span>${api.bins.length > 20 && /^\d{4}$/.test(label(api, x)) ? `’${label(api, x).slice(2)}` : label(api, x)}</span></button>`); b.onclick = () => api.goTo(x.i); return b }); api.$('.white').replaceChildren(...white); mark(api) }, moved: mark,
    draw({ lv, lite, now }) { const n = white.length; for (let i = 0; i < n; i++) { const v = lite ? 0.12 : lv[Math.floor((i / n) * 48)] ** 1.6; white[i].style.setProperty('--v', v.toFixed(2)) } for (let i = 0; i < black.length; i++) black[i].style.setProperty('--v', lite ? 0.1 : (lv[(i * 5 + 3) % 48] ** 1.6).toFixed(2)) },
  })
}
