// Tonight and Departures: what's coming, on a real clock.
import { episodeMenu, pastMenu, pickMenu, queueMenu } from '../actions'
import { backend } from '../backend'
import { $, $$, clamp, el, follow, html, icon, rows } from '../dom'
import { cover, genreOf, lib, total } from '../library'
import { onMenu, openMenu } from '../menu'
import { means } from '../pointed'
import { parts, player } from '../player'
import { pods } from '../podcasts'
import { radio, type Past } from '../radio'
import { moves } from '../store'
import { left } from './podcasts'
import { hour } from './radio'
import type { View } from './view'

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const OTHER = 'Other'
/** What other programs have played since Nocturne was opened, the latest first. */
const came: Past[] = []
player.visits.add(({ g }) => { came.unshift({ at: Date.now() / 1000, name: [g.artist, g.title].filter(Boolean).join(' - '), from: g.name, cover: g.cover }); came.length = Math.min(came.length, 50) })

/** Tonight: a lane for each genre that's coming up. The whole strip slides as one piece, so it costs next to nothing. */
export function tonight(box: HTMLElement): View {
  box.append(el`<div class="nms" aria-label="Genres"></div>`, el`<div class="tk"><div class="sl"></div><i class="hd1"></i><b class="nw"></b><span class="ends"></span></div>`)
  const names = $('.nms', box), track = $('.tk', box), slide = $('.sl', box), now = $('.nw', box), head = $('.hd1', box)
  let shape: { h: number; pps: number; x: number; /** Tall and narrow: time runs down, and the genres are lines beside the songs. */ down: boolean } | null = null, key = '', began = 0, from0 = 0, lanes: string[] = []
  const around = () => { const from = Math.max(0, player.i - 2); return { from, q: player.queue.slice(from, player.i + 22) } }
  const sign = () => `${around().q.map((t) => t.id).join()}:${player.i}`

  const lay = () => {
    const { from, q } = around(), g = [...new Set(q.map(genreOf))]
    lanes = (g.length > 6 ? [...g.slice(0, 5).sort(), OTHER] : g.sort())
    while (lanes.length < 3) lanes.push('')
    const lh = Math.floor((shape!.h - 24) / lanes.length), { pps } = shape!, lane = (t: (typeof q)[0]) => { const i = lanes.indexOf(genreOf(t)); return i < 0 ? lanes.length - 1 : i }, mid = (l: number) => (l + 0.5) * lh
    box.style.setProperty('--at-lh', `${lh}px`); box.style.setProperty('--at-lanes', String(lanes.length))
    names.hidden = shape!.down
    names.replaceChildren(...lanes.map((n) => { const b = el`<button ${(!n || n === OTHER) && html`disabled`}>${n}</button>`; b.onclick = () => lib.set('genre', n); if (n && n !== OTHER) means(b, () => ({ is: 'genre', v: n })); if (n && n !== OTHER) onMenu(b, () => pickMenu('genre', n, n, (t) => genreOf(t) === n)); return b }))
    key = sign(); began = Date.now(); from0 = player.t
    let at = -total(player.queue.slice(from, player.i))
    const it = q.map((t, i) => { const o = { t, at, n: from + i, l: lane(t) }; at += t.duration; return o }), end = at * pps, STEP = 300
    if (shape!.down) return fall(it)
    const paths = it.slice(1).map((b, i) => { const a = it[i], x = b.at * pps - 3, y0 = mid(a.l), y1 = mid(b.l); return html`<path class="${a.n === player.i && 'go'}" d="M${x} ${y0}C${x + 26} ${y0} ${x - 26} ${y1} ${x + 5} ${y1}"/>` })
    const marks = []
    for (let k = Math.ceil((began / 1000 - 600) / STEP) * STEP; (k - began / 1000 + from0) * pps < end; k += STEP) { const x = ((k - began / 1000 + from0) * pps).toFixed(1); marks.push(html`<i class="mk" style="left:${x}px"></i><span class="tm" style="left:${x}px">${clock(k * 1000)}</span>`) }
    slide.innerHTML = html`${marks}<svg width="1" height="1">${paths}</svg>`.html
    slide.append(...it.map((o) => {
      const b = el`<button class="bk ${o.n === player.i ? 'live' : o.n < player.i && 'past'}" style="left:${(o.at * pps).toFixed(1)}px;top:${o.l * lh + 2}px;width:${Math.max(4, o.t.duration * pps - 4).toFixed(1)}px;height:${lh - 5}px" title="${o.t.title}, ${o.t.artist}" aria-label="Play ${o.t.title}"><img alt="" src="${cover(o.t.album)}"><b>${o.t.title}</b></button>`
      b.onclick = () => player.jump(o.n)
      onMenu(b, () => queueMenu(o.n)); means(b, () => ({ is: 'song', v: o.t }))
      return b
    }))
    ends()
    pressed()
  }
  const ends = () => ($('.ends', track).textContent = player.repeat === 'off' ? `Ends ${clock(began + (total(player.queue.slice(player.i)) - player.t) * 1000)}` : 'Repeats')
  /** The same songs from top to bottom, each with the time it starts, and a line that changes tracks along with the genre. */
  const fall = (it: { t: (typeof player.queue)[0]; at: number; n: number; l: number }[]) => {
    const { pps } = shape!, x = (l: number) => 11 + l * 13, wide = x(Math.max(...it.map((o) => o.l), 0)) + 12, dot = (o: (typeof it)[0]) => o.at * pps + 15
    const lines = it.slice(1).map((b, i) => { const a = it[i], y = dot(b), xa = x(a.l), xb = x(b.l); return html`<path class="${a.n === player.i && 'go'}" d="M${xa} ${dot(a)}V${y - 26}C${xa} ${y - 10} ${xb} ${y - 16} ${xb} ${y}"/>` })
    slide.innerHTML = html`<svg width="1" height="1">${lines}${it.map((o) => html`<circle class="${o.n === player.i && 'go'}" cx="${x(o.l)}" cy="${dot(o)}" r="4.5"/>`)}</svg>`.html
    slide.append(...it.map((o) => {
      const h = Math.max(4, o.t.duration * pps - 4), b = el`<button class="bk ${o.n === player.i ? 'live' : o.n < player.i && 'past'} ${h < 42 && 'low'}" style="left:${wide}px;top:${(o.at * pps).toFixed(1)}px;height:${h.toFixed(1)}px" title="${o.t.title}, ${o.t.artist}" aria-label="Play ${o.t.title}"><img alt="" src="${cover(o.t.album)}"><span><b>${o.t.title}</b><small>${clock(began + (o.at - from0) * 1000)}, ${genreOf(o.t)}</small></span></button>`
      b.onclick = () => player.jump(o.n)
      onMenu(b, () => queueMenu(o.n)); means(b, () => ({ is: 'song', v: o.t }))
      return b
    }))
    ends()
  }
  const pressed = () => { for (const b of $$('button', names)) b.ariaPressed = String(!!b.textContent && lib.pick.genre === b.textContent) }
  const tick = () => {
    if (!shape) return
    const idle = player.guest ? `${player.guest.g.name} is on. Your own songs wait where you left them.` : player.live ? 'The radio’s on, and what’s next is up to the station. Your own songs wait where you left them.' : player.pod ? 'A podcast’s on. Your own songs wait where you left them.' : !player.track ? 'Play something, and what’s next shows up here.' : ''
    if (idle) { if (key !== idle) { now.hidden = head.hidden = true; slide.replaceChildren(el`<p class="none">${idle}</p>`); $('.ends', track).textContent = ''; slide.style.transform = ''; key = idle } return }
    if (now.hidden) now.hidden = head.hidden = false
    // Laid out again when the queue changes, or when pausing has pushed the clock out of step.
    if (sign() !== key || Math.abs((Date.now() - began) / 1000 - (player.t - from0)) > 20) lay()
    slide.style.transform = `translate${shape.down ? 'Y' : 'X'}(${(shape.x - player.t * shape.pps).toFixed(1)}px)`
    const c = clock(Date.now())
    if (now.textContent !== c) now.textContent = c
  }
  return { tick, track: tick, fresh: pressed, size() { const h = box.offsetHeight, down = box.offsetWidth < 440 && h >= (box.offsetWidth < 300 ? 140 : 260); box.classList.toggle('down', down); box.classList.toggle('slight', box.offsetWidth < 440); const w = track.offsetWidth; shape = { h, down, pps: down ? 0.3 : w > 900 ? 1 : 0.8, x: Math.round((down ? h : w) * 0.16) }; box.style.setProperty('--at-x', `${shape.x}px`); key = ''; tick() } }
}

/** Departures: what's leaving next, and in how long. With the radio on it's arrivals: what's been on, and when. With a podcast on, it's what else there is to hear. The letters roll over when it changes. */
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
export function board(box: HTMLElement): View {
  let was: string | null = null, n = 5, turn = 0
  // What's next is a list of its own, that scrolls. `ahead` says when each song starts, counted from the end of this one.
  const line = el`<div class="qu" tabindex="0" role="listbox" aria-label="Up next"></div>`, ROW = 55
  let from: unknown = null, place = 0, at = -1, ahead: number[] = [], quiet = false
  const song = (k: number) => player.queue[player.i + 1 + k]
  const when = (k: number) => { const s = (player.track?.duration ?? 0) - player.t + ahead[k]; return s < 60 ? (k ? '1 min' : 'Next') : s < 5940 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h` }
  const list = rows(line, {
    h: ROW,
    make(k) {
      const t = song(k), r = el`<div class="dp" role="option" title="${t.title}, ${t.artist}"><u></u><img alt="" src="${cover(t.album)}"><span><b class="f">${t.title}</b><small>${t.artist}</small></span><button class="x" tabindex="-1" aria-label="Remove ${t.title} from the queue" title="Remove">${icon.close}</button></div>`
      r.onclick = (e) => { if (quiet) return; if ((e.target as Element).closest('.x')) player.remove(player.i + 1 + k); else player.jump(player.i + 1 + k) }
      r.onpointerdown = (e) => carry(e, r, k)
      onMenu(r, () => queueMenu(player.i + 1 + k)); means(r, () => ({ is: 'song', v: t }))
      return r
    },
    mark(r, k) { r.classList.toggle('at', k === at); r.ariaSelected = String(k === at); const u = r.firstElementChild!, say = when(k); if (u.textContent !== say) u.textContent = say },
  })
  /** Dragging a song to another place in the queue. */
  function carry(e: PointerEvent, r: HTMLElement, k: number) {
    if (e.button || (e.target as Element).closest('.x')) return
    const mark = el`<i class="drop-at"></i>`, t = song(k)
    let to = k, moved = false
    follow((m) => {
      if (!moved) { if (Math.abs(m.clientY - e.clientY) < 6) return; moved = true; r.classList.add('held'); $('.long', line).append(mark) }
      const b = line.getBoundingClientRect()
      if (m.clientY < b.top + 24) line.scrollTop -= 12; else if (m.clientY > b.bottom - 24) line.scrollTop += 12
      to = clamp(Math.round((m.clientY - b.top + line.scrollTop) / ROW), 0, list.n)
      mark.style.top = `${to * ROW - 4}px`
    }, () => {
      mark.remove(); r.classList.remove('held')
      if (!moved) return
      quiet = true; setTimeout(() => (quiet = false))
      // The queue may have moved on in the meantime.
      if (song(k) === t) player.move(player.i + 1 + k, player.i + 1 + (to > k ? to - 1 : to))
    })
  }
  line.onkeydown = (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key], k = at
    if (e.ctrlKey || e.shiftKey || !list.n) return
    if (d && e.altKey) { const to = clamp(k + d, 0, list.n - 1); if (k >= 0 && to !== k) { at = to; player.move(player.i + 1 + k, player.i + 1 + to); list.show(at) } }
    else if (e.altKey) return
    else if (d) { at = clamp(k + d, 0, list.n - 1); list.show(at) }
    else if (e.key === 'Enter' && song(k)) { at = -1; player.jump(player.i + 1 + k) }
    else if (e.key === 'Delete' && song(k)) { at = Math.min(k, list.n - 2); player.remove(player.i + 1 + k) }
    else return
    e.preventDefault()
  }
  onMenu(line, (e) => (e.button !== 2 && song(at) ? { ...queueMenu(player.i + 1 + at)!, by: line.querySelector('.at') } : null))
  const flip = () => {
    if (!moves()) return
    const it = $$('.f', box).map((e) => [e, e.textContent ?? ''] as const), me = ++turn, s = performance.now()
    const step = () => {
      if (me !== turn) return
      const k = (performance.now() - s) / 260
      for (const [e, w] of it) e.textContent = k >= 1 ? w : [...w].map((ch, i) => (ch === ' ' || i / w.length < k * 1.2 - 0.2 ? ch : ABC[Math.floor(Math.random() * 36)])).join('')
      if (k < 1) requestAnimationFrame(step)
    }
    step()
  }
  const tick = () => {
    if (player.guest) return arrivals(came, 'guest', 'Songs show up here as they’re played.')
    if (player.live) return arrivals(radio.log, 'radio', 'Songs show up here as the station names them. Not every station does.')
    if (player.pod) return shelf()
    const key = `queue:${player.i}`, first = was === null || !was.startsWith('queue')
    if (key === was && from === player.queue) return list.paint()
    const next = player.queue.length - player.i - 1, there = player.i, on = from === player.queue ? there - place : 0
    was = key; from = player.queue; place = there
    // The song that's marked, and where you'd scrolled to, stay put while the ones before them leave.
    if (at >= 0) at = Math.max(-1, at - on)
    let sum = 0
    ahead = player.queue.slice(there + 1).map((t) => { const s = sum; sum += t.duration; return s })
    if (at >= next) at = next - 1
    if (!next) { box.classList.remove('list'); return box.replaceChildren(el`<p class="none">Nothing after this one. Press + on a song to add it.</p>`) }
    box.classList.add('list')
    if (line.parentElement !== box) box.replaceChildren(line)
    const y = first || !line.scrollTop ? 0 : line.scrollTop - on * ROW
    list.set(next); line.scrollTop = y; list.paint()
    flip()
  }
  const arrivals = (from: Past[], of: string, none: string) => {
    const l = from.slice(0, n), key = `${of}:${l.map((p) => p.at + p.cover).join()}`
    if (key === was) return
    was = key; box.classList.remove('list')
    box.replaceChildren(...(l.length ? l.map((p) => { const { title, artist } = parts(p.name), b = el`<button class="past" title="${p.name}"><u>${hour(p.at)}</u><img alt="" src="${p.cover && backend.cover(p.cover, 128)}" ${!p.cover && html`hidden`}><span><b class="f">${title}</b><small>${artist || p.from}</small></span></button>`; b.onclick = () => openMenu(pastMenu(p, of === 'radio'), b); onMenu(b, () => pastMenu(p, of === 'radio')); return b }) : [el`<p class="none">${none}</p>`]))
    flip()
  }
  const shelf = () => {
    const l = pods.ahead.slice(0, n), key = `pods:${l.map((e) => `${e.id}${left(e)}${e.got}`).join()}`
    if (key === was) return
    was = key; box.classList.remove('list')
    const mins = (e: (typeof l)[0]) => { const m = Math.max(1, Math.round((e.secs - e.place) / 60)); return !e.secs ? '' : m < 100 ? `${m} min` : `${(m / 60).toFixed(1)} h` }
    box.replaceChildren(...(l.length ? l.map((e) => { const s = pods.show(e.show)!, b = el`<button class="past" aria-label="Play ${e.title}" title="${e.title}"><u>${mins(e)}</u><img alt="" src="${s.cover && backend.cover(s.cover, 128)}" ${!s.cover && html`hidden`}><span><b class="f">${e.title}</b><small>${s.name}</small></span></button>`; b.onclick = () => pods.play(e); onMenu(b, () => episodeMenu(pods.wait.find((x) => x.id === e.id) ?? e)); return b }) : [el`<p class="none">Nothing else to hear for now.</p>`]))
    flip()
  }
  pods.subs.add((what) => { if (what === 'shows' && player.pod && box.offsetWidth) tick() })
  return { tick, track: tick, size() { n = clamp(Math.floor(box.offsetHeight / 50), 1, 14); was = null; turn++; tick() } }
}
