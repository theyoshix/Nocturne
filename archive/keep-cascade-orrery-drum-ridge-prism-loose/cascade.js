// Cascade. The library as planes standing one behind another: genre, artist, album, songs. Whatever you pick shines through onto the
// next plane and narrows it.
import { el, fitted } from '../shared.js'
import { deck, room, songs, tone } from './glow.js'
import { ply, power, put, still } from './kit.js'
import './cascade.css'

const KEYS = [['genre', 'genres', (t) => t.album.genre], ['artist', 'artists', (t) => t.artist], ['album', 'albums', (t) => t.album]], text = (v) => v?.title ?? v
export default async function cascade(root) {
  let A, had, pick = {}
  const said = () => KEYS.map(([k]) => text(pick[k])).filter(Boolean).join(', ')
  const choose = (k, v) => { const n = KEYS.findIndex((x) => x[0] === k); pick[k] = v; for (const [l] of KEYS.slice(n + 1)) pick[l] = null; had = k; const name = said(); if (name) A.narrow(name, ((p) => (t) => KEYS.every(([l, , get]) => !p[l] || get(t) === p[l]))({ ...pick })); else A.$('.only')?.click() }
  function fill(api) {
    if (said() && api.$('.only')?.textContent !== said()) pick = {}
    let list = api.all
    KEYS.forEach(([k, many, get], n) => {
      const col = api.$$('.col')[n], groups = [...Map.groupBy(list, get)].sort((a, b) => text(a[0]).localeCompare(text(b[0]))), top = Math.max(...groups.map((g) => g[1].length))
      const one = (v, name, count) => { const b = el(`<button aria-pressed="${(pick[k] ?? null) === v}" style="--n:${v ? count / top : 0}">${v?.coverUrl ? `<img alt="" src="${v.coverUrl}">` : ''}<span><b>${name}</b>${v?.artist ? `<small>${v.artist}, ${v.year}</small>` : ''}</span><i>${count}</i></button>`); b.onclick = () => choose(k, pick[k] === v ? null : v); return b }
      col.replaceChildren(one(null, `All ${groups.length} ${groups.length === 1 ? many.slice(0, -1) : many}`, list.length), ...groups.map(([v, l]) => one(v, text(v), l.length)))
      const on = col.querySelector('[aria-pressed=true]'); if (on && (on.offsetTop < col.scrollTop || on.offsetTop + on.offsetHeight > col.scrollTop + col.clientHeight)) col.scrollTop = on.offsetTop - 60
      if (had === k) { had = null; on?.focus({ preventScroll: true }) }
      if (pick[k]) list = list.filter((t) => get(t) === pick[k])
    })
    if (power.lite) beams(still)
  }
  function beams({ lv }) {
    if (!A) return; const [c] = fitted(A.$('.cv')), o = root.getBoundingClientRect(), cols = A.$$('.col'), box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left - o.left, r: b.right - o.left, t: b.top - o.top, b: b.bottom - o.top } }
    c.globalCompositeOperation = 'lighter'
    cols.forEach((col, i) => {
      const on = col.querySelector('[aria-pressed=true]'); if (!on) return; const p = box(col), b = box(on), n = box(cols[i + 1] ?? A.$('.songs')), t = Math.min(p.b - 8, Math.max(p.t + 4, b.t)), e = Math.max(t + 4, Math.min(p.b - 4, b.b)), down = i === 2 && !A.wide
      const g = down ? c.createLinearGradient(0, p.b, 0, n.t) : c.createLinearGradient(p.r, 0, n.l, 0); g.addColorStop(0, tone.light); g.addColorStop(1, 'rgb(47 181 232 / .25)'); c.fillStyle = g; c.globalAlpha = 0.3 + lv[1] * 0.25; c.beginPath()
      if (down) { c.moveTo(p.l, p.b); c.lineTo(p.r, p.b); c.lineTo(n.r, n.t); c.lineTo(n.l, n.t) } else { c.moveTo(p.r, t); c.lineTo(n.l, n.t + 6); c.lineTo(n.l, n.b - 6); c.lineTo(p.r, e) } c.fill()
    })
  }
  await deck(root, `<canvas class="cv"></canvas><div class="planes">${KEYS.map(([k, many]) => `<div class="col pan" data-k="${k}" role="group" aria-label="${many}"></div>`).join('')}</div>${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 211, floor: 0.82, warm: 0.12, glow: [0.7, 0.4] }),
    layout(api) { A = api; const { W, H, small } = api, wide = W >= 1120; api.wide = wide; api.$('.songs').classList.add('at'); put(root, wide ? { ph: H - 200, sl: W * 0.525, st: 24, sw: W * 0.475 - 24, sh: H - 196 } : { ph: H * (small ? 0.27 : 0.34), sl: small ? 8 : 16, st: H * (small ? 0.27 : 0.34) + (small ? 26 : 46), sw: W - (small ? 16 : 32), sh: H * (small ? 0.73 : 0.66) - (small ? 172 : 214) }) },
    built: fill, draw: beams, moved: () => { if (power.lite) beams(still) },
  })
}
