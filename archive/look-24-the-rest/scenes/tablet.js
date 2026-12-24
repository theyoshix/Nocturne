// Tablet: one thick, clear slab. The song list is on its surface. The cover, what's next and the song's shape hang
// inside the glass at their own distances, behind the songs.
import { albums, buttons, clamp, el, keys, library, player, playing, room, songTable, pose, tools, wave } from './depth.js'
import './tablet.css'

const D = 210, NEXT = 5
export default async function (root) {
  const lib = await library()
  root.append(el(`<div class="d3"><div class="world"><div class="back glass"></div><i class="side l"></i><i class="side r"></i><i class="side t"></i><i class="side b"></i><div class="inside"></div>
    <div class="face"><div class="now"><p data-n="format"></p><h2 data-n="title"></h2><h3 data-n="by"></h3>${buttons}<p class="tm"><span data-n="time"></span> of <span data-n="long"></span></p></div></div></div></div>`))
  const $ = (q) => root.querySelector(q), world = $('.world'), inside = $('.inside'), face = $('.face'), wv = wave(); $('.d3').prepend(room('loft')); wv.classList.add('deepwave')
  world.insertBefore(wv, face); const low = el('<div class="low"></div>'); low.append(tools(lib), songTable(lib, { h: 40, pick: (w) => (w > 760 ? ['title', 'artist', 'album', 'year', 'bpm', 'length'] : w > 620 ? ['title', 'artist', 'album', 'year', 'length'] : w > 480 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) })); face.append(low)

  // On the back of the glass: how many songs you have from each year, around a dial
  const years = new Map(); for (const a of albums) years.set(a.year, (years.get(a.year) ?? 0) + a.tracks.length); const ys = [...years].sort((a, b) => a[0] - b[0]), most = Math.max(...years.values()), P = (r, a) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`
  const dial = el('<svg class="dial" viewBox="-300 -300 600 600" aria-hidden="true"></svg>')
  const mark = () => { const now = player.track?.album.year; dial.innerHTML = `<g fill="none" stroke="#8fe6ff"><circle r="292" opacity=".5"/><circle r="168" opacity=".8" stroke-width="2"/><circle r="156" opacity=".3"/><circle r="280" stroke-width="9" stroke-dasharray="1.5 7.9" opacity=".45"/>${ys.map(([y, n], i) => { const a = (i / ys.length) * Math.PI * 2 - Math.PI / 2; return `<path d="M${P(172, a)}L${P(172 + (n / most) * 84, a)}" stroke-width="${y === now ? 20 : 15}" opacity="${y === now ? 1 : 0.32}"/>` }).join('')}</g>${ys.map(([y], i) => { const a = (i / ys.length) * Math.PI * 2 - Math.PI / 2; return i % 3 && y !== now ? '' : `<text x="${(Math.cos(a) * 140).toFixed(1)}" y="${(Math.sin(a) * 140 + 5).toFixed(1)}" text-anchor="middle" font-size="15" fill="#cfeefa" opacity="${y === now ? 1 : 0.6}">${y}</text>` }).join('')}` }
  $('.back').append(dial)

  // The queue goes back into the glass, one cover behind another
  const covers = Array.from({ length: NEXT }, (_, k) => { const b = el(`<button class="cover" data-k="${k}"><img alt=""></button>`); b.onclick = () => (k ? player.go(k) : player.toggle()); inside.append(b); return b })
  let G = {}
  const hang = () => covers.forEach((b, k) => { const t = player.queue[player.i + k]; b.hidden = !t; if (!t) return; const i = b.firstChild; if (i.src !== t.album.coverUrl) i.src = t.album.coverUrl; b.ariaLabel = b.title = k ? `Skip to ${t.title}, ${t.artist}` : `${t.title}, play or pause`; b.style.cssText = `width:${G.c}px;height:${G.c}px;opacity:${1 - k * 0.13};transform:translate3d(${G.x + G.dx * k}px,${G.y - k * 7}px,${-34 - k * 38}px)` })
  const layout = () => {
    const w = root.clientWidth, h = root.clientHeight, wide = w > 1050, sm = w < 600, W = wide ? Math.min(w - 110, 1500) : w - (sm ? 26 : 66), H = h - (sm ? 26 : 66)
    root.classList.toggle('wide', wide); root.classList.toggle('sm', sm); for (const [k, v] of Object.entries({ W, H, D })) world.style.setProperty('--' + k, v + 'px'); world.style.left = `${(w - W) / 2}px`; world.style.top = `${(h - H) / 2}px`
    G = wide ? { c: Math.min(W * 0.21, H * 0.44), x: 44, y: 46, dx: 48 } : sm ? { c: 128, x: W - 146, y: 26, dx: -14 } : { c: clamp(H * 0.31, 170, 280), x: W - clamp(H * 0.31, 170, 280) - 34, y: 38, dx: -40 }; hang()
  }
  layout(); new ResizeObserver(layout).observe(root); pose(world, 3, root.clientWidth < 600 ? -3 : -8)
  playing(root, () => mark()); let q; player.subs.add(() => { const k = player.queue.slice(player.i, player.i + NEXT).map((t) => t.id).join(); if (k !== q) { q = k; hang() } }); keys(root)
}
