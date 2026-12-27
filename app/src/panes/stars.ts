// Star map: every song's a star. Fast ones are to the right, lively ones towards the top, and each shines in the color of its cover. Songs
// that sound alike end up as neighbors, so a line drawn across the sky is a playlist that gets you from one mood to another.
import { act, newList, trackMenu } from '../actions'
import { $, clamp, el, fit, follow, icon, long, many, tell } from '../dom'
import { keyName, lib, total, type Track } from '../library'
import { onMenu } from '../menu'
import { player } from '../player'
import { aim, aims, pointAt } from '../pointed'
import { ink, shine } from '../theme'
import { unheard } from './browse'
import type { View } from './view'

/** The slowest and fastest there's room for. Anything beyond is at the edge. */
const SLOW = 58, FAST = 190, BEATS = [60, 70, 80, 90, 100, 120, 140, 160, 180], DAWN = 0.1, FAR = 14
/** Songs without a steady beat float in a strip of their own on the left. */
const across = (bpm: number) => DAWN + (1 - DAWN) * clamp(Math.log(bpm / SLOW) / Math.log(FAST / SLOW), 0, 1)
/** The same odd number every time for the same song, so stars that would be on top of each other aren't, and never move. */
const odd = (id: number, by: number) => ((id * by) % 1009) / 1009
interface Star { t: Track; x: number; y: number; r: number }

export function stars(box: HTMLElement): View {
  box.append(
    el`<canvas></canvas>`, el`<canvas class="over"></canvas>`, el`<p class="none"></p>`,
    el`<div class="sky" tabindex="0" role="application" aria-label="Star map. Arrow keys go from star to star, Enter plays."></div>`, el`<p class="left"></p>`,
    el`<div class="tools"><button class="line" aria-pressed="false" title="Draw a path: a playlist along the line">${icon.trail}<span>Path</span></button><button class="in" aria-label="Zoom in" title="Zoom in">${icon.add}</button><button class="out" aria-label="Zoom out" title="Zoom out">${icon.min}</button></div>`,
    el`<div class="who" role="status" hidden></div>`, el`<div class="way" hidden><b></b><button class="go">Play</button><button class="next">Add to queue</button><button class="keep">Save…</button><button class="no" aria-label="Forget this path" title="Forget this path">${icon.close}</button></div>`,
  )
  const cv = $<HTMLCanvasElement>('canvas', box), over = $<HTMLCanvasElement>('.over', box), sky = $('.sky', box), none = $('.none', box), left = $('.left', box), who = $('.who', box), way = $('.way', box), pen = $('.line', box)
  let all: Star[] = [], lit = new Set<Track>(), z = 1, ox = 0, oy = 0, at: Star | null = null, path: [number, number][] = [], picked: Star[] = [], raf = 0, low = 1, high = 100
  const W = () => sky.offsetWidth, H = () => sky.offsetHeight, X = (x: number) => 14 + (x - ox) * z * (W() - 28), Y = (y: number) => 14 + (y - oy) * z * (H() - 46)
  const from = (px: number, py: number): [number, number] => [(px - 14) / z / (W() - 28) + ox, (py - 14) / z / (H() - 46) + oy]

  /** Where every star goes. The sky's as tall as the library is varied, so it's filled whether your music's all calm or all loud. */
  const chart = () => {
    const l = lib.all.filter((t) => t.energy), e = l.map((t) => t.energy).sort((a, b) => a - b)
    low = e[Math.floor(e.length * 0.01)] ?? 1; high = e[Math.floor(e.length * 0.99)] ?? 100
    if (high - low < 40) { const m = clamp((low + high) / 2, 21, 80); low = m - 20; high = m + 20 }
    all = l.map((t) => ({ t, x: t.bpm ? across(t.bpm + odd(t.id, 379) - 0.5) : odd(t.id, 131) * (DAWN - 0.03), y: clamp(1 - (t.energy + odd(t.id, 577) - 0.5 - low) / (high - low), 0, 1), r: 1.5 + Math.min(1.6, Math.sqrt(t.plays) / 4) + (t.love ? 0.9 : 0) + t.rating * 0.12 }))
    lit = new Set(lib.items)
    if (at) at = all.find((s) => s.t === at!.t) ?? null
    picked = picked.flatMap((s) => all.find((x) => x.t === s.t) ?? [])
    const wait = lib.all.length - l.length
    none.hidden = !!l.length; none.textContent = unheard()
    left.textContent = l.length && wait ? `${many(wait, 'song')} not analyzed yet` : ''
    sky.hidden = $('.tools', box).hidden = !l.length
  }
  const draw = () => {
    if (!cv.offsetWidth) return
    const [c, w, h] = fit(cv)
    if (!all.length) return top()
    c.font = "500 15px 'Saira Semi Condensed', sans-serif"; c.textAlign = 'center'; c.lineWidth = 1; c.strokeStyle = ink('chart-grid'); c.fillStyle = ink('dim')
    let last = -99
    for (const b of BEATS) { const x = X(across(b)); if (x < 24 || x > w - 14) continue; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h - 26); c.stroke(); if (x - last > 38) { c.fillText(String(b), x, h - 9); last = x } }
    const edge = X(DAWN - 0.015)
    if (edge > 40) { c.textAlign = 'left'; c.fillText(edge > 74 ? 'No beat' : '–', 10, h - 9) }
    c.textAlign = 'left'; if (Y(0) > 0) c.fillText('Lively', 10, 24); if (Y(1) < h - 20) c.fillText('Calm', 10, h - 34)
    // Thousands of stars are smaller ones, or they'd run together.
    const grow = z ** 0.45 * clamp(Math.sqrt(3000 / all.length), 0.4, 1), now = player.mine, dull: Star[] = []
    const dot = (s: Star, x: number, y: number, r: number) => {
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill()
      // The ones you love have a glint.
      if (s.t.love) { const g = r * 3.1; c.beginPath(); c.moveTo(x, y - g); c.lineTo(x + r * 0.5, y); c.lineTo(x, y + g); c.lineTo(x - r * 0.5, y); c.closePath(); c.moveTo(x - g, y); c.lineTo(x, y - r * 0.5); c.lineTo(x + g, y); c.lineTo(x, y + r * 0.5); c.fill() }
    }
    c.fillStyle = ink('star-off')
    for (const s of all) { const x = X(s.x), y = Y(s.y); if (x < -9 || x > w + 9 || y < -9 || y > h - 20) continue; if (lit.has(s.t) && s.t !== now) dull.push(s); else if (s.t !== now) { c.beginPath(); c.arc(x, y, 1.3 * grow, 0, 7); c.fill() } }
    for (const s of dull) { c.fillStyle = shine(s.t.album.palette[0]); dot(s, X(s.x), Y(s.y), s.r * grow) }
    top()
  }
  /** What's pointed at, what's playing, and the path. It's on a sheet of its own, so moving the mouse doesn't draw thousands of stars again. */
  const top = () => {
    const [c, w, h] = fit(over), now = player.mine && all.find((s) => s.t === player.mine)
    if (!all.length) return
    c.lineJoin = c.lineCap = 'round'
    // What's pointed at in another pane shines, and the rest of the sky steps back.
    const lit1 = aim && aim.from !== box ? all.filter((s) => aim!.songs.has(s.t)) : []
    box.classList.toggle('aims', !!lit1.length)
    if (lit1.length) {
      const grow = clamp(z ** 0.45 * clamp(Math.sqrt(600 / lit1.length), 0.45, 1.25), 0.45, 3)
      if (aim!.albums.size === 1 && lit1.length > 1 && lit1.length < 60) { c.strokeStyle = ink('line'); c.lineWidth = 1.4; c.beginPath(); [...lit1].sort((a, b) => a.t.disc - b.t.disc || a.t.no - b.t.no).forEach((s, i) => (i ? c.lineTo(X(s.x), Y(s.y)) : c.moveTo(X(s.x), Y(s.y)))); c.stroke() }
      for (const s of lit1) { const x = X(s.x), y = Y(s.y); c.fillStyle = shine(s.t.album.palette[0]); c.globalAlpha = 0.24; c.beginPath(); c.arc(x, y, s.r * grow * 4, 0, 7); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(x, y, s.r * grow * 1.7, 0, 7); c.fill() }
    }
    if (at) {
      // An album's a constellation.
      const l = all.filter((s) => s.t.album === at!.t.album).sort((a, b) => a.t.disc - b.t.disc || a.t.no - b.t.no)
      if (l.length > 1 && l.length < 60) { c.strokeStyle = ink('line'); c.lineWidth = 1.4; c.beginPath(); l.forEach((s, i) => (i ? c.lineTo(X(s.x), Y(s.y)) : c.moveTo(X(s.x), Y(s.y)))); c.stroke() }
    }
    if (path.length > 1) { c.strokeStyle = ink('chart-fill'); c.lineWidth = 12; c.beginPath(); path.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke() }
    if (picked.length) {
      c.strokeStyle = ink('accent'); c.lineWidth = 1.8; c.beginPath(); picked.forEach((s, i) => (i ? c.lineTo(X(s.x), Y(s.y)) : c.moveTo(X(s.x), Y(s.y)))); c.stroke()
      c.fillStyle = ink('text'); for (const s of picked) { c.beginPath(); c.arc(X(s.x), Y(s.y), 4, 0, 7); c.fill() }
    }
    if (now) { const x = X(now.x), y = Y(now.y); c.fillStyle = c.strokeStyle = ink('spark'); c.lineWidth = 2; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); c.beginPath(); c.arc(x, y, 10, 0, 7); c.stroke() }
    if (at) { c.strokeStyle = ink('hover-edge'); c.lineWidth = 2; c.beginPath(); c.arc(X(at.x), Y(at.y), 7, 0, 7); c.stroke() }
    who.hidden = !at
    if (at && !who.hidden) {
      const t = at.t, key = `${t.id}`
      if (who.dataset.of !== key) { who.dataset.of = key; who.replaceChildren(el`<b>${t.title}</b>`, el`<span>${t.artist}</span>`, el`<small>${[t.bpm ? `${t.bpm} bpm` : 'No beat', keyName(t.key), `energy ${t.energy}`].filter(Boolean).join(', ')}</small>`) }
      const x = X(at.x), y = Y(at.y), ww = who.offsetWidth, hh = who.offsetHeight
      who.style.translate = `${clamp(x + 16 + ww > w ? x - 16 - ww : x + 16, 4, Math.max(4, w - ww - 4))}px ${clamp(y - hh / 2, 4, Math.max(4, h - hh - 30))}px`
    }
  }
  const soon = (f: () => void) => { raf ||= requestAnimationFrame(() => { raf = 0; f() }) }

  const reach = (px: number, py: number, within: number, skip?: Set<Star>) => { let best: Star | null = null, d = within * within; for (const s of all) { if (!lit.has(s.t) || skip?.has(s)) continue; const k = (X(s.x) - px) ** 2 + (Y(s.y) - py) ** 2; if (k < d) { d = k; best = s } } return best }
  /** A song, and then whichever's nearest to the last one, and so on: what a radio that starts from it would play. */
  const onwards = (s: Star, n = 40) => { const had = new Set([s]), l = [s]; for (let now = s; l.length < n; ) { const next = reach(X(now.x), Y(now.y), 1e9, had); if (!next) break; had.add(next); l.push(next); now = next } return l.map((x) => x.t) }
  const play = (s: Star) => act(onwards(s), 0)

  // ---- getting around
  const hold = () => { const m = 1 - 1 / z; ox = clamp(ox, 0, m); oy = clamp(oy, 0, m) }
  const zoom = (k: number, px = W() / 2, py = H() / 2) => { const [x, y] = from(px, py), was = z; z = clamp(z * k, 1, FAR); if (z === was) return; ox = x - (px - 14) / z / (W() - 28); oy = y - (py - 14) / z / (H() - 46); hold(); soon(draw) }
  $('.in', box).onclick = () => zoom(1.7); $('.out', box).onclick = () => zoom(1 / 1.7)
  sky.addEventListener('wheel', (e) => { if (e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY) }, { passive: false })
  pen.onclick = () => (pen.ariaPressed = String(pen.ariaPressed !== 'true'))
  sky.onpointermove = (e) => { if (e.buttons) return; const s = reach(e.offsetX, e.offsetY, 18); if (s !== at) { at = s; sky.style.cursor = s ? 'pointer' : ''; pointAt(sky, s && { is: 'song', v: s.t }); soon(top) } }
  sky.onpointerleave = () => { if (at) { at = null; soon(top) } }
  sky.onpointerdown = (e) => {
    if (e.button) return
    // With the whole sky in view there's nowhere to move it, so a drag always draws.
    const o = sky.getBoundingClientRect(), x = e.clientX - o.left, y = e.clientY - o.top, drawing = pen.ariaPressed === 'true' || e.shiftKey || z === 1, [sx, sy] = [ox, oy], s = reach(x, y, 18)
    let moved = false
    follow((m) => {
      const mx = m.clientX - o.left, my = m.clientY - o.top
      if (!moved) { if (Math.hypot(mx - x, my - y) < 6) return; moved = true; if (drawing) { forget(); path = [from(x, y)]; at = null } }
      if (drawing) { path.push(from(clamp(mx, 0, W()), clamp(my, 0, H()))); soon(top) } else { ox = sx - (mx - x) / z / (W() - 28); oy = sy - (my - y) / z / (H() - 46); hold(); soon(draw) }
    }, () => { if (!moved) { if (s && (e.detail < 2)) { at = s; play(s) } } else if (drawing) along() })
  }
  sky.ondblclick = (e) => { if (z > 1 && !reach(e.offsetX, e.offsetY, 18)) { z = 1; hold(); draw() } }

  // ---- a path through the sky
  const forget = () => { path = []; picked = []; way.hidden = true }
  /** The songs along the line, in the order it passes them. */
  const along = () => {
    const l = path.map(([x, y]) => [X(x), Y(y)]), had = new Set<Star>()
    picked = []
    let due = 0
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], [bx, by] = l[i], d = Math.hypot(bx - ax, by - ay)
      for (; due <= d; due += 24) { const k = d ? due / d : 0, s = reach(ax + (bx - ax) * k, ay + (by - ay) * k, 44, had); if (s) { had.add(s); picked.push(s) } }
      due -= d
    }
    if (picked.length < 2) { forget(); top(); return tell('No songs along that line.', false) }
    pen.ariaPressed = 'false'
    const t = picked.map((s) => s.t)
    $('b', way).textContent = `${many(t.length, 'song')}, ${long(total(t))}`
    way.hidden = false
    top()
  }
  const walk = () => picked.map((s) => s.t)
  $('.go', way).onclick = () => { player.play(walk()); forget(); top() }
  $('.next', way).onclick = () => { const l = walk(); player.add(l); tell(`${many(l.length, 'song')} added to the queue.`, false); forget(); top() }
  $('.keep', way).onclick = () => { const l = walk(), a = l[0], b = l.at(-1)!; void newList(l, a.energy === b.energy ? 'Star path' : a.energy < b.energy ? 'Build up' : 'Wind down') }
  $('.no', way).onclick = () => { forget(); top() }

  onMenu(sky, (e) => { const s = e.button === 2 ? reach(e.offsetX, e.offsetY, 18) : at; return s ? { ...trackMenu(s.t, () => player.play(onwards(s))), by: e.button === 2 ? undefined : who } : null })
  sky.onkeydown = (e) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
    if (e.ctrlKey || e.altKey) return
    if (d) {
      const f = at ?? all.find((s) => s.t === player.mine) ?? reach(W() / 2, H() / 2, 1e9), fx = f ? X(f.x) : 0, fy = f ? Y(f.y) : 0
      let best: Star | null = null, least = 1e9
      if (at) for (const s of all) { if (!lit.has(s.t) || s === f) continue; const dx = X(s.x) - fx, dy = Y(s.y) - fy, go = dx * d[0] + dy * d[1], off = Math.abs(dx * d[1] + dy * d[0]); if (go > 0.5 && off < go * 1.7 && go + off * 1.5 < least) { least = go + off * 1.5; best = s } } else best = f
      if (best) { at = best; const x = X(at.x), y = Y(at.y); if (x < 20 || x > W() - 20 || y < 20 || y > H() - 40) { ox = at.x - 0.5 / z; oy = at.y - 0.5 / z; hold(); soon(draw) } else soon(top) }
    } else if (e.key === 'Enter' && at) play(at)
    else if (e.key === '+' || e.key === '=') zoom(1.7)
    else if (e.key === '-') zoom(1 / 1.7)
    else if (e.key === 'Escape' && (path.length || z > 1)) { if (path.length) forget(); else { z = 1; hold() } draw() }
    else return
    e.preventDefault(); e.stopPropagation()
  }
  aims.add(() => { if (cv.offsetWidth) soon(top) })
  const fresh = () => { chart(); draw() }
  return { fresh, learned: fresh, marks: fresh, track: top, size: draw, skin: draw }
}
