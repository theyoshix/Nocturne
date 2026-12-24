// Kin: rest on a song and light runs out from it to everything it's related to: the artist's albums on one side, songs at
// the same tempo, from the same year and in the same genre on the other. Follow a thread to land somewhere new.
import { albums, clamp, el, keys, library, player, playing, songTable, tools } from './depth.js'
import { stage } from './lum.js'
import './kin.css'

export default async function (root) {
  const lib = await library(), mid = stage(root, 'den'); mid.append(el('<svg class="threads" aria-hidden="true"></svg>'), el('<div class="three"><aside class="near l7"></aside><section class="core7 lit"></section><aside class="near r7"></aside></div>'))
  const $ = (q) => root.querySelector(q), svg = $('.threads'), L = $('.l7'), R = $('.r7'), table = songTable(lib, { h: 38, pick: (w) => (w > 700 ? ['title', 'artist', 'album', 'year', 'length'] : w > 560 ? ['title', 'artist', 'length'] : ['title', 'length']) }), body = table.querySelector('.body'); $('.core7').append(tools(lib), table)
  let of, wait = 0
  const close = (t, f, n) => lib.all.filter((x) => x.album !== t.album && x.artist !== t.artist).map((x) => [f(x), x]).filter(([d]) => d < 1e6).sort((a, b) => a[0] - b[0] || b[1].plays - a[1].plays).filter(([, x], i, l) => l.findIndex(([, y]) => y.artist === x.artist) === i).slice(0, n).map(([, x]) => x)
  const hop = (t) => { if (lib.at(t) < 0) { lib.q = ''; $('[type=search]').value = ''; $('.tools select').value = ''; lib.tests.clear(); lib.build() } player.play(lib.items, lib.at(t)); table.jump(lib.at(t)); show(t) }
  const show = (t) => {
    if (!t) return; of = t; const song = (x, say) => { const b = el(`<button class="kin7"><img alt="" src="${x.album.coverUrl}"><span><b>${x.title}</b>${x.artist}${say ? `, ${say}` : ''}</span></button>`); b.onclick = () => hop(x); return b }, few = root.clientHeight < 760 ? 2 : 3, sm = root.clientWidth < 600
    const mine = albums.filter((a) => a.artist === t.artist), rows = sm ? 3 : few + 2
    L.replaceChildren(el(`<h2>More from ${t.artist}</h2>`), ...mine.slice(0, rows).map((a) => { const b = el(`<button class="alb7" ${a === t.album ? 'aria-current="true"' : ''}><img alt="" src="${a.coverUrl}"><span><b>${a.title}</b>${a.year}</span></button>`); b.onclick = () => hop(a === t.album ? t : a.tracks[0]); return b }))
    R.replaceChildren(el(`<h2>${t.bpm} beats a minute</h2>`), ...close(t, (x) => Math.abs(x.bpm - t.bpm), sm ? 2 : few).map((x) => song(x)), el(`<h2>From ${t.album.year}</h2>`), ...close(t, (x) => (x.album.year === t.album.year ? 0 : 1e9), sm ? 1 : 2).map((x) => song(x)), el(`<h2>More ${t.album.genre}</h2>`), ...close(t, (x) => (x.album.genre === t.album.genre ? -x.plays : 1e9), sm ? 1 : 2).map((x) => song(x))); tie()
  }
  // The threads, from the song's row to each thing beside it
  const tie = () => {
    const i = lib.at(of), b = mid.getBoundingClientRect(), c = body.getBoundingClientRect(), y0 = clamp(c.top + (i + 0.5) * 38 - body.scrollTop, c.top + 6, c.bottom - 6) - b.top, core = $('.core7').getBoundingClientRect(); for (const r of table.querySelectorAll('.row')) r.classList.toggle('from', r.style.top === `${i * 38}px`)
    const line = (e, side) => { const r = e.getBoundingClientRect(), x1 = (side ? core.right : core.left) - b.left, x2 = (side ? r.left : r.right) - b.left, y = r.top + r.height / 2 - b.top, m = (x1 + x2) / 2; return `<path d="M${x1} ${y0}C${m} ${y0} ${m} ${y} ${x2} ${y}"/>` }
    svg.innerHTML = i < 0 ? '' : [...L.querySelectorAll('button')].map((e) => line(e, 0)).join('') + [...R.querySelectorAll('button')].map((e) => line(e, 1)).join('') + `<circle cx="${core.left - b.left}" cy="${y0}" r="4"/><circle cx="${core.right - b.left}" cy="${y0}" r="4"/>`
  }
  // Moving sideways means you're on your way to a thread's end, so the song it came from stays put
  let px = 0, py = 0, side = 0
  body.addEventListener('pointermove', (e) => { side = side * 0.7 + (Math.abs(e.clientX - px) - Math.abs(e.clientY - py) * 1.2); px = e.clientX; py = e.clientY; clearTimeout(wait); const r = e.target.closest('.row'), t = r && lib.items[Math.round(parseFloat(r.style.top) / 38)]; if (!t || t === of) return; wait = setTimeout(() => show(t), side > 3 ? 420 : 70) }); body.addEventListener('pointerleave', () => clearTimeout(wait))
  body.addEventListener('keydown', () => { const r = table.querySelector('.row.at'); if (r) show(lib.items[Math.round(parseFloat(r.style.top) / 38)]) })
  body.addEventListener('scroll', () => of && tie(), { passive: true }); lib.subs.add(() => of && tie()); new ResizeObserver(() => show(of ?? player.track)).observe(mid); playing(root, (t) => { if (!body.matches(':hover')) show(t) }); keys(root); requestAnimationFrame(() => show(player.track))
}
