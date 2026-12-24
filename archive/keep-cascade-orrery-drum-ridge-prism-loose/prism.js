// Prism. A six-sided solid of light with a different way into the library on each face: songs, albums, artists, genres, years, tempo.
// Pick something on any face and it turns back to the songs.
import { albums, el, genres } from '../shared.js'
import { deck, room, songs, tone } from './glow.js'
import { bare, ply, power, put } from './kit.js'
import { fitted } from '../shared.js'
import './prism.css'

const FACES = ['Songs', 'Albums', 'Artists', 'Genres', 'Years', 'Tempo']
export default async function prism(root) {
  let A, G, turn = 0
  const face = (k) => ((k % 6) + 6) % 6
  function go(k) { const d = ((k - face(turn) + 9) % 6) - 3; turn += d; root.style.setProperty('--turn', `${turn * -60}deg`); show() }
  function show() { const f = face(turn); A.$$('.face').forEach((n, i) => { n.classList.toggle('front', i === f); n.querySelector('.in').inert = i !== f; n.querySelector('.turn').hidden = i === f }); A.$$('.names button').forEach((b, i) => { b.ariaPressed = i === f }) }
  const pick = (name, test) => { A.narrow(name, test); go(0) }
  function fill(api) {
    const on = new Map(); const add = (k) => on.set(k, (on.get(k) ?? 0) + 1); for (const t of api.items) { add(t.album); add(`a${t.artist}`); add(`g${t.album.genre}`); add(`y${t.album.year}`); add(`t${Math.floor(t.bpm / 10) * 10}`) }
    const put2 = (i, nodes) => api.$$('.face .in')[i].replaceChildren(...nodes), bar = (cls, key, name, n, top, test) => { const b = el(`<button class="${cls}" style="--n:${(n / top).toFixed(3)};--m:${((on.get(key) ?? 0) / top).toFixed(3)}" aria-label="Only ${name}, ${n} songs"><b>${name}</b><i>${n}</i></button>`); b.onclick = () => pick(name, test); return b }
    const count = (get) => { const m = Map.groupBy(api.all, get), top = Math.max(...[...m.values()].map((l) => l.length)); return { m, top } }
    put2(1, [...albums].sort((a, b) => a.title.localeCompare(b.title)).map((a) => { const b = el(`<button class="cd ${on.has(a) ? '' : 'dim'}" aria-label="Only ${a.title}"><img alt="" loading="lazy" src="${a.coverUrl}"><span>${a.title}</span></button>`); b.onclick = () => pick(a.title, (t) => t.album === a); return b }))
    const ar = count((t) => t.artist); put2(2, [...ar.m].sort((a, b) => a[0].localeCompare(b[0])).map(([n, l]) => bar('ro', `a${n}`, n, l.length, ar.top, (t) => t.artist === n)))
    const ge = count((t) => t.album.genre); put2(3, genres.map((g) => bar('ro big', `g${g}`, g, ge.m.get(g).length, ge.top, (t) => t.album.genre === g)))
    const ye = count((t) => t.album.year); put2(4, [...ye.m].sort((a, b) => a[0] - b[0]).map(([y, l]) => bar('up', `y${y}`, String(y), l.length, ye.top, (t) => t.album.year === y)))
    const te = count((t) => Math.floor(t.bpm / 10) * 10); put2(5, [...te.m].sort((a, b) => a[0] - b[0]).map(([v, l]) => bar('up', `t${v}`, `${v} bpm`, l.length, te.top, (t) => Math.floor(t.bpm / 10) * 10 === v)))
    show()
  }
  await deck(root, `<canvas class="cv"></canvas><div class="names" aria-label="Turn to">${FACES.map((n) => `<button aria-pressed="false">${n}</button>`).join('')}</div><div class="secs" hidden></div><div class="case"><div class="solid">${FACES.map((n, i) => `<section class="face ${i ? 'pan' : ''}" style="--i:${i}" aria-label="${n}"><div class="in">${i ? '' : songs}</div><button class="turn" aria-label="Turn to ${n}" tabindex="-1"><span>${n}</span></button></section>`).join('')}</div></div>${ply}`, {
    ownSecs: true, scene: (cv) => room(cv, { seed: 1009, floor: 0.82, warm: 0.14, glow: [0.5, 0.5] }),
    layout(api) { const first = !A; A = api; const { W, H, small } = api, w = small ? W - 16 : W < 1120 ? W * 0.66 : 720, top = small ? 48 : 58, h = H - top - (small ? 150 : 178); G = { w, h, top }; put(root, { fw: w, fh: h, ft: top, ap: w * 0.866 }); if (first) { api.$$('.names button').forEach((b, i) => { b.onclick = () => go(i) }); api.$$('.turn').forEach((b, i) => { b.onclick = () => go(i) }) } },
    built(api) { fill(api); if (api.filtered && face(turn)) go(0) },
    draw({ lv, lite }) { if (!G) return; const [c, W, H] = fitted(A.$('.cv')), y = G.top + G.h + 8, cx = W / 2; c.globalCompositeOperation = 'lighter'; c.strokeStyle = tone.light; for (const [r, a, l] of [[0.62, 0.8, 2], [0.7, 0.35, 1], [0.82 + (lite ? 0 : lv[1] * 0.12), 0.2, 1.5]]) { c.globalAlpha = a; c.lineWidth = l; c.beginPath(); c.ellipse(cx, y - 2, G.w * r, 17 * r, 0, 0, 7); c.stroke() } const g = c.createLinearGradient(0, y, 0, y - G.h); g.addColorStop(0, '#4fcdf755'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(cx - G.w * 0.62, y); c.lineTo(cx - G.w, G.top); c.lineTo(cx + G.w, G.top); c.lineTo(cx + G.w * 0.62, y); c.fill() },
  })
}
