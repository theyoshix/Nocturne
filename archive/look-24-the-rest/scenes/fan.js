// Fan. The library stands around you as slabs, one for each step of whatever you sorted by: a letter, a year, a tempo. The one you
// face is the real song list; its neighbours turn towards you on both sides, and walk past as you scroll.
import './fan.css'
import { el, player, time } from '../shared.js'
import { clamp, cover, deck, keys, name, room, songs, soon, wave } from './glow.js'

export default async function fan(root) {
  let G, slabs = new Map(), at = -1, stamp = ''
  const label = (api, x) => (api.sort.tag ? api.sort.tag(x.b) : x.b)
  function make(api, x, k) {
    const list = api.items.slice(x.i, x.i + 14), n = el(`<article class="side pan"><button class="go-to" aria-label="Go to ${label(api, x)}, ${x.n} songs"><b>${label(api, x)}</b><i>${x.n} ${x.n === 1 ? 'song' : 'songs'}</i></button><ol></ol></article>`)
    n.querySelector('.go-to').onclick = () => api.goTo(x.i)
    n.querySelector('ol').append(...list.map((t, i) => { const b = el(`<li><button title="${t.title}, ${t.artist}"><img alt="" src="${t.album.coverUrl}"><span><b>${t.title}</b><small>${t.artist}</small></span><i>${time(t.duration)}</i></button></li>`); b.firstChild.onclick = () => player.play(api.items, x.i + i); return b }))
    n.dataset.k = k; return n
  }
  function stand(api) {
    if (!G) return
    const box = api.$('.arc'), bins = api.view === 'songs' ? api.bins : [], first = api.first() + 0.5, now = Math.max(0, bins.findLastIndex((x) => x.i <= first)), keep = new Set()
    if (!api.small) for (let i = Math.max(0, now - 5); i <= Math.min(bins.length - 1, now + 5); i++) {
      const d = i - now, a = Math.abs(d), s = Math.sign(d); let n = slabs.get(i); const fresh = !n
      if (fresh) { n = make(api, bins[i], i); slabs.set(i, n) } keep.add(n)
      const turn = s * -(26 + a * 9), x = G.mid + s * (d ? G.half + G.gap + (a - 1) * G.step : 0), put = `translate3d(${(x - G.sw / 2).toFixed(0)}px,0,${d ? 30 - a * a * 26 : -260}px) rotateY(${d ? turn : 0}deg)`
      n.style.transform = put; n.style.opacity = d && a < 5 ? 1 : 0; n.style.setProperty('--f', clamp(1.15 - a * 0.15, 0.5, 1)); n.classList.toggle('r', d > 0); n.style.zIndex = 10 - a; n.inert = !d; if (!n.isConnected) box.append(n)
    }
    for (const [i, n] of slabs) if (!keep.has(n)) { n.remove(); slabs.delete(i) }
    if (at !== now) { at = now; mark(api) }
  }
  function mark(api) { const l = api.$('.lb').children; for (let i = 0; i < l.length; i++) l[i].ariaCurrent = i === at; const c = l[at]; if (c) { const b = api.$('.lb'); b.scrollLeft = c.offsetLeft - b.clientWidth / 2 + c.offsetWidth / 2 } const x = api.bins[at]; api.$('.big').textContent = api.view === 'songs' && x ? label(api, x) : '' }
  await deck(root, `<div class="secs" aria-label="Filters"></div><div class="big" aria-hidden="true"></div><div class="arc" aria-label="Neighbouring groups"></div>${songs}<div class="lb" aria-label="Jump to"></div><section class="ply" aria-label="Now playing">${cover}${name}${keys}<p class="fmt"></p>${soon}${wave}</section>`, {
    scene: (cv) => room(cv, { seed: 71, floor: 0.8, warm: 0.22, glow: [0.5, 0.42] }),
    layout(api) { const { W, H, small } = api, tall = W < 1120, w = small ? W - 16 : tall ? W * 0.6 : Math.min(720, W * 0.47), sw = tall ? 216 : 270; G = { mid: W / 2, half: w / 2, sw, gap: tall ? sw * 0.42 : sw * 0.5, step: tall ? 120 : 176 }; for (const [k, v] of Object.entries({ w, sw, top: small ? 50 : 56, ph: small ? 146 : 156 })) root.style.setProperty(`--${k}`, `${v}px`); root.style.setProperty('--h', `${H - (small ? 246 : 262)}px`); slabs.forEach((n) => n.remove()); slabs.clear(); stand(api) },
    built(api) { slabs.forEach((n) => n.remove()); slabs.clear(); at = -1; api.$('.lb').replaceChildren(...(api.view === 'songs' ? api.bins.map((x) => { const b = el(`<button aria-label="${api.sort.name} ${x.b}, ${x.n} songs">${label(api, x)}</button>`); b.onclick = () => api.goTo(x.i); return b }) : [])); stand(api) },
    moved: stand,
  })
}
