// Projector, arc: the panes are hinged edge to edge in one curve that wraps around you, so nothing overlaps. The table
// is the player: its ring is the song, and the buttons sit in the middle of it.
import { buttons, el, keys, library, player, playing, room, songTable, pose, time, tools, verse } from './depth.js'
import { songRing } from './ring.js'
import './arc.css'

const P = 1400, A = 24, rad = Math.PI / 180
export default async function (root) {
  const lib = await library()
  root.append(el(`<div class="d3"><div class="world"><div class="disc"></div><section class="p6 songs6 glass" aria-label="Songs"></section><section class="p6 now6 glass" aria-label="Album"><img data-n="cover" alt=""><h2 data-n="album"></h2><p data-n="artist"></p></section><section class="p6 words6 glass" aria-label="Lyrics"></section><section class="p6 next6 glass" aria-label="Up next"></section></div><div class="hub"><b data-n="title"></b><span data-n="by"></span>${buttons}<p><span data-n="time"></span> of <span data-n="long"></span></p></div></div>`))
  const $ = (q) => root.querySelector(q), world = $('.world'), disc = $('.disc'), words = $('.words6'), next = $('.next6'); $('.d3').prepend(room('den')); $('.songs6').append(tools(lib), songTable(lib, { h: 38, pick: (w) => (w > 760 ? ['title', 'artist', 'album', 'year', 'length'] : w > 520 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) }))
  const ring = songRing(disc); let q, of, line
  const see = () => { const on = words.children[line]; if (on) words.scrollTop = on.offsetTop - words.clientHeight / 2 + on.offsetHeight / 2 }
  const tell = () => {
    const t = player.track; if (!t) return; const up = player.queue.slice(player.i + 1, player.i + 26), k = up.map((x) => x.id).join()
    if (k !== q) { q = k; next.replaceChildren(el('<h2>Up next</h2>'), ...up.map((x, n) => { const b = el(`<button class="nx6"><img alt="" src="${x.album.coverUrl}"><span><b>${x.title}</b>${x.artist}</span><i>${time(x.duration)}</i></button>`); b.onclick = () => player.go(n + 1); return b })) }
    const v = verse(t), n = Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length)); if (of !== t) { of = t; line = -1; words.replaceChildren(...v.map((s, i) => { const b = el(`<button>${s}</button>`); b.onclick = () => player.seek((i + 0.01) / v.length); return b })) } if (n !== line) { line = n; [...words.children].forEach((b, i) => b.classList.toggle('said', i === n)); see() }
  }
  const layout = () => {
    const w = root.clientWidth, h = root.clientHeight, sm = w < 600, wide = w > 1050, cx = w / 2, g = 10, foot = sm ? 200 : 214; root.classList.toggle('sm', sm); world.style.cssText += `;width:${w}px;height:${h}px`
    const box = (e, x, y, W, H, turn = '', o = '50% 50%') => { e.style.cssText = `left:${x}px;top:${y}px;width:${W}px;height:${H}px;transform-origin:${o};transform:${turn || 'none'}` }
    // How wide a hinged wing must be to end just inside the window, given where its hinge is
    const wing = (a) => (P * (cx - 10 - a)) / (P * Math.cos(A * rad) + (cx - 10) * Math.sin(A * rad)), left = (e, a, y, H) => { const W = wing(a); box(e, cx - a - W, y, W, H, `rotateY(${A}deg)`, '100% 50%') }, right = (e, a, y, H) => box(e, cx + a, y, wing(a), H, `rotateY(${-A}deg)`, '0 50%')
    if (wide) { const W = Math.min(w * 0.5, 900), H = h - 40 - foot, a = W / 2 + g; box($('.songs6'), cx - W / 2, 40, W, H); left($('.now6'), a, 40, H * 0.62 - g / 2); left(words, a, 40 + H * 0.62 + g / 2, H * 0.38 - g / 2); right(next, a, 40, H) }
    else { const W = w * (sm ? 0.34 : 0.33), H = sm ? 170 : 214, y = sm ? 30 : 44, a = W / 2 + g / 2, L = w - (sm ? 24 : 74); left($('.now6'), a, y, H); box(words, cx - W / 2, y, W, H); right(next, a, y, H); box($('.songs6'), (w - L) / 2, y + H + 22, L, h - y - H - 22 - foot) }
    const d = sm ? w * 0.98 : 600; disc.style.cssText = `width:${d}px;height:${d}px;left:${cx - d / 2}px;top:${h - (sm ? 96 : 104) - d / 2}px`; ring.draw(true); see()
  }
  playing(root); player.subs.add(tell); layout(); tell(); new ResizeObserver(layout).observe(root); pose(world, 0, 0); keys(root)
}
