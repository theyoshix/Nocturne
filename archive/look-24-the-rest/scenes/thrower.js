// Projector table: a low table throws up four panes at different distances. The one you're using stands in front, flat
// and readable. Pick another and it changes places with it. The table's ring is the song, and turning it seeks.
import { buttons, clamp, el, fit, keys, library, player, playing, rngBars, room, songTable, SPARK, pose, time, tools, verse } from './depth.js'
import './thrower.css'

const PANES = [['songs', 'Songs'], ['now', 'Cover'], ['next', 'Up next'], ['words', 'Lyrics']]
export default async function (root) {
  const lib = await library()
  root.append(el(`<div class="d3"><div class="world"><div class="disc"><canvas></canvas><div class="ring" role="slider" tabindex="0" aria-label="Position in song" aria-valuemin="0" aria-valuemax="100"></div></div>
    ${PANES.map(([k, n]) => `<section class="thrown glass" data-k="${k}" aria-label="${n}"><div class="in3"></div><button class="fetch" aria-label="Bring ${n} to the front"></button></section>`).join('')}</div>
    <footer><div class="txt"><b data-n="title"></b><span data-n="by"></span><span><i data-n="time"></i> of <i data-n="long"></i></span></div>${buttons}<div class="pucks">${PANES.map(([k, n]) => `<button data-p="${k}">${n}</button>`).join('')}</div></footer></div>`))
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], world = $('.world'), pane = Object.fromEntries($$('.thrown').map((p) => [p.dataset.k, p])), body = (k) => pane[k].querySelector('.in3'); $('.d3').prepend(room('den'))
  body('songs').append(tools(lib), songTable(lib, { h: 40, pick: (w) => (w > 760 ? ['title', 'artist', 'album', 'year', 'bpm', 'length'] : w > 560 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) }))
  body('now').innerHTML = '<img data-n="cover" alt=""><h2 data-n="album"></h2><p data-n="artist"></p><p data-n="format"></p>'

  let spot = ['songs', 'now', 'next', 'words'], S = []
  const stand = () => { spot.forEach((k, i) => { const s = S[i], p = pane[k]; p.style.width = `${s.w}px`; p.style.height = `${s.h}px`; p.style.transform = `translate3d(${s.x}px,${s.y}px,${s.z}px) rotateY(${s.r}deg)`; p.classList.toggle('front', !i); p.querySelector('.fetch').hidden = !i; body(k).inert = !!i }); for (const b of $$('[data-p]')) b.ariaPressed = b.dataset.p === spot[0] }
  const fetch3 = (k) => { const i = spot.indexOf(k); if (i > 0) { [spot[0], spot[i]] = [spot[i], spot[0]]; stand(); reveal() } if (k === 'songs') root.querySelector('.body').focus({ preventScroll: true }) }
  for (const [k] of PANES) { pane[k].querySelector('.fetch').onclick = () => fetch3(k); $(`[data-p=${k}]`).onclick = () => fetch3(k) }

  // Up next, and the words in time with the song
  let q, line, lineOf
  const reveal = () => { const on = body('words').querySelector('.said'); if (on) body('words').scrollTop = on.offsetTop - body('words').clientHeight * 0.4 }
  const follow3 = () => {
    const t = player.track; if (!t) return; const up = player.queue.slice(player.i + 1, player.i + 26), k = up.map((x) => x.id).join()
    if (k !== q) { q = k; body('next').replaceChildren(el('<h2>Up next</h2>'), ...up.map((x, n) => { const b = el(`<button class="nx"><img alt="" src="${x.album.coverUrl}"><span><b>${x.title}</b>${x.artist}</span><i>${time(x.duration)}</i></button>`); b.onclick = () => player.go(n + 1); return b })); if (!up.length) body('next').append(el('<p>Nothing queued. Use + on a song to add it.</p>')) }
    const v = verse(t), n = Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length)); if (lineOf !== t) { lineOf = t; line = -1; body('words').replaceChildren(...v.map((s, i) => { const b = el(`<button>${s}</button>`); b.onclick = () => player.seek((i + 0.01) / v.length); return b })) } if (n !== line) { line = n; [...body('words').children].forEach((b, i) => b.classList.toggle('said', i === n)); reveal() }
    table()
  }

  // The table top: the song's shape around the ring, starting at the front and going clockwise
  const cv = $('.disc canvas'), ring = $('.ring'); let of, shape, was
  const table = (force) => {
    const t = player.track, f = player.t / t.duration, N = 200, now = Math.round(f * 1000); if (!force && of === t && was === now) return; if (of !== t) { of = t; shape = rngBars(t.seed, N) } was = now
    const [c, w] = fit(cv), R = w / 2; c.translate(R, R); c.lineWidth = R * 0.013; ring.ariaValueNow = Math.round(f * 100); ring.ariaValueText = `${time(player.t)} of ${time(t.duration)}`
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 + Math.PI / 2, v = 0.02 + shape[i] * 0.085; c.strokeStyle = i / N < f ? '#e4f8ff' : '#6fc8e673'; c.beginPath(); c.moveTo(Math.cos(a) * R * (0.86 - v), Math.sin(a) * R * (0.86 - v)); c.lineTo(Math.cos(a) * R * (0.86 + v), Math.sin(a) * R * (0.86 + v)); c.stroke() }
    c.strokeStyle = SPARK; c.lineWidth = R * 0.012; const a = f * Math.PI * 2 + Math.PI / 2; c.beginPath(); c.moveTo(Math.cos(a) * R * 0.74, Math.sin(a) * R * 0.74); c.lineTo(Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98); c.stroke()
  }
  const turn = (e) => { const R = ring.offsetWidth / 2; let a = Math.atan2(e.offsetY - R, e.offsetX - R) - Math.PI / 2; a = ((a / (Math.PI * 2)) % 1 + 1) % 1; player.seek(clamp(a, 0, 0.999)) }
  ring.onpointerdown = (e) => { ring.setPointerCapture(e.pointerId); turn(e) }; ring.onpointermove = (e) => { if (ring.hasPointerCapture(e.pointerId)) turn(e) }
  ring.onkeydown = (e) => { const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d) { player.seek(clamp((player.t + d) / player.track.duration, 0, 0.999)); e.preventDefault(); e.stopPropagation() } }

  const layout = () => {
    const w = root.clientWidth, h = root.clientHeight, sm = w < 600, wide = w > 1050, cx = w / 2, cy = h / 2
    // Where a pane should appear on screen, and how far back it stands
    const put = (x, y, W, H, z, r) => { const k = 1400 / (1400 - z); return { x: cx + (x - cx) / k, y: cy + (y - cy) / k, w: W / k, h: H / k, z, r } }
    root.classList.toggle('sm', sm); world.style.cssText += `;left:0;top:0;width:${w}px;height:${h}px`
    const foot = sm ? 176 : 158, W = wide ? Math.min(w * 0.5, 860) : w - (sm ? 24 : 110), x = (w - W) / 2, side = x - 24
    S = wide ? [put(x, 34, W, h - 34 - foot, 0, 0), put(26, 60, side, h * 0.62, -220, 24), put(x + W, 40, side, h * 0.4, -200, -24), put(x + W - 20, h * 0.4 + 56, side - 10, h * 0.32, -420, -20)]
      : sm ? [put(x, 236, W, h - 236 - foot, 0, 0), put(10, 74, 200, 196, -160, 20), put(210, 74, 200, 196, -160, -20), put(cx - 120, 8, 240, 130, -460, 0)]
      : [put(x, 288, W, h - 288 - foot, 0, 0), put(18, 62, w * 0.33, 262, -170, 22), put(w * 0.67 - 18, 62, w * 0.33, 262, -170, -22), put(w * 0.33, 22, w * 0.34, 246, -430, 0)]
    const d = Math.min(w * (sm ? 1.25 : 1.02), 1240); $('.disc').style.cssText = `width:${d}px;height:${d}px;left:${(w - d) / 2}px;top:${h - (sm ? 96 : 128) - d / 2}px`; stand(); table(true); reveal()
  }
  playing(root); player.subs.add(follow3); layout(); follow3(); new ResizeObserver(layout).observe(root); pose(world, 0, 0); keys(root, (e) => PANES[+e.key - 1] && (fetch3(PANES[+e.key - 1][0]), true))
}
