// Star map: the collection as a sky, and journeys through it. Where the stars go is worked out in galaxy.ts, and the songs of a journey in
// journey.ts. This draws them, and listens for the mouse and the keys.
import { act, newList, trackMenu } from '../actions'
import { clock, clockTime, MOODS, THENS, timing, type Mood, type Then } from '../clock'
import { $, $$, clamp, el, fit, follow, html, icon, long, many, tell } from '../dom'
import { chart, PARTS, sunSize, type MapKind, type Sky, type Sun } from '../galaxy'
import { FORMS, journey, LENGTHS, onwards, type Form } from '../journey'
import { cover, keyName, lib, total, type Album, type Track } from '../library'
import { onMenu, openMenu, type Item } from '../menu'
import { player } from '../player'
import { aim, aims, pointAt } from '../pointed'
import { moves, setPrefs, store } from '../store'
import { hue, ink, shine } from '../theme'
import { unheard } from './browse'
import type { View } from './view'

const TAU = Math.PI * 2, TOP = 46, MAPS: Record<MapKind, string> = { systems: 'Systems', yours: 'Yours' }
const font = (size: number, bold: boolean) => `${bold ? 600 : 500} ${size}px 'Saira Semi Condensed', sans-serif`
/** The same color, gone. Fading to plain `transparent` goes through gray on the way. */
const clear = (c: string) => `color-mix(in srgb, ${c} 1%, transparent)`
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

export function stars(box: HTMLElement): View {
  box.append(
    el`<div class="map"><canvas></canvas><canvas class="over"></canvas><p class="none"></p>
      <div class="sky" tabindex="0" role="application" aria-label="Star map. Arrow keys go from star to star, Enter plays."></div>
      <div class="tools"><div class="seg">${Object.entries(MAPS).map(([k, say]) => html`<button data-k="${k}">${say}</button>`)}</div><span class="asks" role="status" hidden></span><button class="timer" hidden>Mood and time</button><i class="gap"></i><button class="trip">${icon.trail}<span>Journey</span></button><button class="zo" aria-label="Zoom out" title="Zoom out">${icon.min}</button><button class="zi" aria-label="Zoom in" title="Zoom in">${icon.add}</button></div>
      <div class="who" role="status" hidden></div></div>`,
    el`<div class="deck" hidden><div class="opts"><div class="seg lasts">${Object.entries(LENGTHS).map(([k, say]) => html`<button data-k="${k}">${say}</button>`)}</div><div class="seg goes">${Object.entries(FORMS).map(([k, [say]]) => html`<button data-k="${k}">${say}</button>`)}</div><div class="seg moods">${Object.entries(MOODS).map(([k, [say]]) => html`<button data-k="${k}">${say}</button>`)}</div><button class="when" aria-haspopup="menu"></button><button class="then" aria-haspopup="menu"></button><button class="pick" aria-haspopup="menu"></button><b></b><button class="go">Play</button><button class="next">Add to queue</button><button class="keep">Save…</button><button class="no" aria-label="Close" title="Close">${icon.close}</button></div><div class="run"><canvas></canvas></div></div>`,
  )
  const cv = $<HTMLCanvasElement>('canvas', box), over = $<HTMLCanvasElement>('.over', box), sky = $('.sky', box), none = $('.none', box), who = $('.who', box), tools = $('.tools', box), deck = $('.deck', box), run = $('.run', box), ask = $('.asks', box), trip = $('.trip', box), timer = $('.timer', box), go1 = $('.go', deck)
  let map: Sky = chart('systems', [], 1), all: Track[] = [], lit = new Set<Track>(), made = '', z = 1, cx = 0, cy = 0, W = 0, H = 0, F = 1, mid = 0, at: Track | null = null, sun: Sun | null = null
  // A journey: the stops you chose, everything on the way, and songs that were swapped for others.
  let stops: Track[] = [], way: Track[] = [], shun = new Set<Track>(), asking = false, thread: [number, number] | null = null
  // One with a clock: a mood instead of a last song, and when to be there.
  let timed = false, mood: Mood = 'calm', due = 0
  // Stars on their way from another map, and how much of the line's been drawn.
  let was: Map<Track, [number, number]> | null = null, k = 1, grown = 1, raf = 0, last = 0
  const P = () => store.prefs, kind = () => P().starMap, FAR = () => Math.max(8, 5 / F)
  const X = (x: number) => W / 2 + (x - cx) * F * z, Y = (y: number) => mid + (y - cy) * F * z
  const spot = (t: Track): [number, number] => { const p = map.at.get(t) ?? [0, 0], a = k < 1 ? was?.get(t) : undefined; if (!a) return [X(p[0]), Y(p[1])]; const f = ease(k); return [a[0] + (X(p[0]) - a[0]) * f, a[1] + (Y(p[1]) - a[1]) * f] }

  // ---- working it out
  const measure = () => {
    W = sky.offsetWidth; H = sky.offsetHeight
    const side = kind() === 'yours' ? Math.min(96, W * 0.16) : 12, foot = kind() === 'yours' ? 30 : 12, top = kind() === 'yours' ? TOP + 16 : TOP
    F = Math.max(0.01, Math.min((W - side * 2) / 2 / map.w, (H - top - foot) / 2 / map.h)); mid = top + (H - top - foot) / 2; hold()
  }
  /** Only when something about it's different. The shape goes by the whole pane and in three steps, so opening a journey or dragging an edge moves nothing. */
  const plot = (fly = false) => {
    all = lib.albums.flatMap((a) => a.tracks); lit = new Set(lib.items)
    const w = box.offsetWidth, h = box.offsetHeight, ratio = w / Math.max(1, h), wide = ratio > 2.3 ? 2.2 : ratio > 1.25 ? 1.6 : ratio > 0.8 ? 1 : 0.7
    const key = `${kind()} ${wide} ${all.length} ${all.reduce((n, t) => (n * 31 + t.id + t.energy + (kind() === 'yours' ? t.plays * 7 + t.rating + Number(t.love) : 0)) % 1e9, 7)}`
    if (key !== made || all.some((t) => !map.at.has(t))) {
      const old = fly && moves() && all.length < 6000 ? new Map(all.flatMap((t) => (map.at.has(t) ? [[t, spot(t)] as const] : []))) : null
      made = key; map = chart(kind(), all, wide); measure()
      if (old) { was = old; k = 0; go() }
    }
    const now = (t: Track | null) => (t && lib.byId.get(t.id)) ?? null
    at = now(at); sun = null; stops = stops.flatMap((t) => now(t) ?? []); way = way.flatMap((t) => now(t) ?? []); shun = new Set([...shun].flatMap((t) => now(t) ?? []))
    if (timed) { stops = way.slice(0, 1); if (!way.length) leave() }
    none.hidden = !!all.length; none.textContent = 'No songs yet.'; sky.hidden = tools.hidden = !all.length
    if (!timed && stops.length < 2 && way.length) leave()
  }
  const go = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step) } }
  const step = (t: number) => {
    raf = 0; const d = Math.min(200, t - last); last = t
    if (k < 1) { k = Math.min(1, k + d / 900); if (k === 1) was = null; draw() } else if (grown < 1) { grown = Math.min(1, grown + d / 900); top() }
    if (k < 1 || grown < 1) raf = requestAnimationFrame(step)
  }
  let later = 0
  const soon = (f: () => void) => { later ||= requestAnimationFrame(() => { later = 0; f() }) }

  // ---- drawing
  /** Covers for the suns, asked for as they come into view. */
  const pics = new Map<string, HTMLImageElement>()
  const pic = (a: Album) => { if (!a.cover) return null; let i = pics.get(a.cover); if (!i) { i = new Image(); i.onload = () => soon(draw); i.src = cover(a); pics.set(a.cover, i) } return i.complete && i.naturalWidth ? i : null }
  const disc = (c: CanvasRenderingContext2D, a: Album, x: number, y: number, r: number) => { c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = shine(a.palette[0]); c.fill(); const i = r > 5 ? pic(a) : null; if (i) { c.clip(); c.drawImage(i, x - r, y - r, r * 2, r * 2) } c.restore() }
  const say = (c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, bold = false) => { c.font = font(size, bold); c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = ink('menu'); c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y) }
  const size = (t: Track) => 1.5 + Math.min(1.6, Math.sqrt(t.plays) / 4) + (t.love ? 0.9 : 0) + t.rating * 0.12
  const grow = () => clamp(Math.sqrt(1500 / Math.max(1, all.length)), 0.45, 1.7) * z ** 0.5
  /** On an orbit there's only so much room. */
  const star = () => (kind() === 'systems' ? clamp(F * z * 1.25, 0.5, grow()) : grow())
  const arc = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, width = 1) => { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke() }
  const draw = () => {
    if (!cv.offsetWidth) return
    const [c, w, h] = fit(cv)
    if (!all.length) return void fit(over)
    const text = ink('text'), dim = ink('dim'), grid = ink('chart-grid'), D = k < 1 ? clamp((k - 0.6) / 0.4, 0, 1) : 1, S = F * z, quiet = way.length > 0
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = D
    if (kind() === 'systems') regions(c, w, h, S, D, quiet, grid); else slices(c, D, grid, dim, text)
    const trail = new Set(way), now = player.mine, g = star(), off = ink('star-off')
    for (const t of all) {
      if (t === now || trail.has(t)) continue
      const [x, y] = spot(t); if (x < -9 || x > w + 9 || y < -9 || y > h + 9) continue
      const on = lit.has(t), r = on ? size(t) * g : 1.3 * g
      c.globalAlpha = quiet ? 0.35 : 1; c.fillStyle = on ? shine(t.album.palette[0]) : off; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill()
      // The ones you love have a glint.
      if (on && t.love) { const q = r * 2.9, e = r * 0.5; c.beginPath(); c.moveTo(x, y - q); c.lineTo(x + e, y); c.lineTo(x, y + q); c.lineTo(x - e, y); c.closePath(); c.moveTo(x - q, y); c.lineTo(x, y - e); c.lineTo(x + q, y); c.lineTo(x, y + e); c.fill() }
    }
    c.globalAlpha = D; names(c, w, h, S, text, dim); c.globalAlpha = 1
    top()
  }
  const regions = (c: CanvasRenderingContext2D, w: number, h: number, S: number, D: number, quiet: boolean, grid: string) => {
    for (const g of map.regions) { const x = X(g.x), y = Y(g.y), r = g.r * S * 1.12, f = c.createRadialGradient(x, y, r * 0.2, x, y, r), color = hue(g.f); if (x < -r || x > w + r || y < -r || y > h + r) continue; f.addColorStop(0, color); f.addColorStop(1, clear(color)); c.globalAlpha = D * 0.24; c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }
    c.globalAlpha = D; c.strokeStyle = grid; c.lineWidth = 1.2; c.beginPath()
    for (const [a, b] of map.lanes) { const x = X(a.x), y = Y(a.y), x2 = X(b.x), y2 = Y(b.y); c.moveTo(x, y); c.quadraticCurveTo((x + x2) / 2 + (y2 - y) * 0.13, (y + y2) / 2 - (x2 - x) * 0.13, x2, y2) }
    c.stroke()
    for (const s of map.suns) {
      const x = X(s.x), y = Y(s.y), R = s.r * S, r = sunSize * S, near = sun === s
      if (x < -R || x > w + R || y < -R || y > h + R) continue
      const gap = s.rings.length > 1 ? (s.rings[1].o - s.rings[0].o) * S : 9
      s.rings.forEach((q, i) => { if (gap < 2 && i < s.rings.length - 1) return; const on = at?.album === q.album; c.globalAlpha = D * (on || near ? 0.95 : quiet ? 0.2 : 0.42); arc(c, x, y, q.o * S, shine(q.album.palette[0]), on ? 2 : 1) })
      c.globalAlpha = D * (near ? 0.5 : 0.2); c.fillStyle = hue(s.region.f); c.beginPath(); c.arc(x, y, r * 1.3, 0, TAU); c.fill()
      c.globalAlpha = D * (quiet && !near ? 0.5 : 1); disc(c, s.album, x, y, r)
    }
  }
  const slices = (c: CanvasRenderingContext2D, D: number, grid: string, dim: string, text: string) => {
    const x = X(0), y = Y(0), rx = map.w * F * z, ry = map.h * F * z, edge = (q: number): [number, number] => [x + Math.cos(q * TAU - TAU / 4) * rx, y + Math.sin(q * TAU - TAU / 4) * ry]
    for (const g of map.regions) {
      c.beginPath(); if (map.regions.length > 1) c.moveTo(x, y); for (let q = 0; q <= 40; q++) c.lineTo(...edge(g.a + (g.b - g.a) * (q / 40))); c.closePath()
      const f = c.createRadialGradient(x, y, 0, x, y, rx); f.addColorStop(0, clear(hue(g.f))); f.addColorStop(1, hue(g.f)); c.globalAlpha = D * 0.2; c.fillStyle = f; c.fill(); c.globalAlpha = D; c.strokeStyle = grid; c.lineWidth = 1; c.stroke()
    }
    c.setLineDash([3, 6]); for (const [d] of PARTS) { c.beginPath(); c.ellipse(x, y, rx * d, ry * d, 0, 0, TAU); c.strokeStyle = dim; c.globalAlpha = D * 0.6; c.stroke() } c.setLineDash([]); c.globalAlpha = D
    let old: [number, number] = [-999, -999]
    for (const g of map.regions) { const [px, py] = edge((g.a + g.b) / 2), side = Math.abs(px - x) < rx * 0.18 ? 0 : px < x ? -1 : 1; const ly = py + (side ? 0 : py < y ? -13 : 14); if (Math.abs(ly - old[1]) < 15 && Math.abs(px - old[0]) < 80) continue; old = [px, ly]; c.textAlign = side ? (side < 0 ? 'right' : 'left') : 'center'; say(c, short(g.name, side ? 13 : 20), px + side * 9, ly, 16, text, true) }
    c.textAlign = 'center'
  }
  const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
  /** Names go on last, the most important first, and only where there's room. */
  const names = (c: CanvasRenderingContext2D, w: number, h: number, S: number, text: string, dim: string) => {
    const taken: number[][] = []
    const put = (s: string, x: number, y: number, size: number, color: string, bold = false) => {
      if (x < 0 || x > w || y < 0 || y > h) return
      c.font = font(size, bold); const half = c.measureText(s).width / 2 + 4, b = [x - half, y - size * 0.6, x + half, y + size * 0.6]
      if (b[0] < 2 || b[2] > w - 2 || b[1] < TOP - 6 || b[3] > h - 2 || taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return
      taken.push(b); say(c, s, x, y, size, color, bold)
    }
    if (kind() === 'yours') for (const [d, name] of PARTS) put(name, X(0), Y(map.h * d) - 10, 15, dim)
    else {
      const big = clamp(15 + z * 3, 17, 28), near = z > 2.2
      for (const g of map.regions) put(short(g.name, 26), X(g.x), Math.max(Y(g.y - g.r) + 6, TOP + 6), big, hue(g.f), true)
      const n = clamp(12 + z * 2.4, 15, 23); for (const s of map.suns) if (s.r * S > (map.suns.length > 80 ? 22 : 13)) put(short(s.name, 28), X(s.x), Y(s.y) + (near ? sunSize * S + n * 0.75 : s.r * S + 8), n, text, near)
    }
    if (z > 2.5 && (kind() === 'yours' ? all.length / z ** 2 < 120 : S * 9.5 > 26)) { const g = star(); for (const t of all) { const [x, y] = spot(t); if (lit.has(t)) put(short(t.title, 28), x, y + size(t) * g + 10, 15, text) } }
  }
  /** What's pointed at, what's playing, and the journey. It's on a sheet of its own, so moving the mouse doesn't draw thousands of stars again. */
  const top = () => {
    if (!over.offsetWidth) return
    const [c, w, h] = fit(over), now = player.mine && map.at.has(player.mine) ? player.mine : null, accent = ink('accent'), text = ink('text')
    if (!all.length) return
    c.lineJoin = c.lineCap = 'round'
    // What's pointed at in another pane shines, and the rest of the sky steps back.
    const shown = aim && aim.from !== box ? all.filter((t) => aim!.songs.has(t)) : []
    box.classList.toggle('aims', !!shown.length)
    if (shown.length) { const g = clamp(z ** 0.45 * clamp(Math.sqrt(600 / shown.length), 0.45, 1.25), 0.45, 3); for (const t of shown) { const [x, y] = spot(t), r = size(t) * g; c.fillStyle = shine(t.album.palette[0]); c.globalAlpha = 0.24; c.beginPath(); c.arc(x, y, r * 4, 0, TAU); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(x, y, r * 1.7, 0, TAU); c.fill() } }
    // An album's a constellation, where it isn't an orbit.
    if (at && kind() === 'yours' && !way.length) { const l = at.album.tracks; if (l.length > 1 && l.length < 60) { c.strokeStyle = ink('line'); c.lineWidth = 1.4; c.beginPath(); l.forEach((t, i) => (i ? c.lineTo(...spot(t)) : c.moveTo(...spot(t)))); c.stroke() } }
    if (way.length) {
      const l = way.map(spot), upto = (way.length - 1) * ease(grown), dot = clamp(Math.min(W, H) / 40, 5, 9)
      curve(c, l, upto); c.strokeStyle = accent; c.globalAlpha = 0.2; c.lineWidth = 11; c.stroke(); c.globalAlpha = 1; c.lineWidth = 2.6; c.stroke()
      way.forEach((t, i) => { if (i > upto + 0.01) return; const [x, y] = l[i], end = stops.includes(t), r = dot * (end ? 1.7 : 1); disc(c, t.album, x, y, r); arc(c, x, y, r, end ? text : accent, end ? 2.6 : 1.6) })
    } else for (const t of stops) arc(c, ...spot(t), 13, accent, 3)
    if (thread && at) { c.strokeStyle = accent; c.lineWidth = 2.6; c.beginPath(); c.moveTo(...spot(stops[0] ?? at)); c.lineTo(...(at !== stops[0] ? spot(at) : thread)); c.stroke() }
    if (now) { const [x, y] = spot(now); c.fillStyle = ink('spark'); c.beginPath(); c.arc(x, y, 4, 0, TAU); c.fill(); arc(c, x, y, way.includes(now) ? clamp(Math.min(W, H) / 40, 5, 9) * (stops.includes(now) ? 1.7 : 1) + 4 : 10, ink('spark'), 2) }
    if (at) arc(c, ...spot(at), 12, ink('hover-edge'), 2)
    who.hidden = !at
    if (at) {
      const t = at, key = `${t.id} ${t.energy}`
      if (who.dataset.of !== key) { who.dataset.of = key; who.replaceChildren(...(t.album.cover ? [el`<img alt="" src="${cover(t.album)}">`] : []), el`<div><b>${t.title}</b><span>${t.artist}</span><small>${t.energy ? [t.bpm ? `${t.bpm} bpm` : 'No beat', keyName(t.key), `energy ${t.energy}`].filter(Boolean).join(', ') : 'Not analyzed'}</small></div>`) }
      const [x, y] = spot(t), ww = who.offsetWidth, hh = who.offsetHeight
      who.style.translate = `${clamp(x + 22 + ww > w ? x - 22 - ww : x + 22, 4, Math.max(4, w - ww - 4))}px ${clamp(y - hh / 2, 4, Math.max(4, h - hh - 4))}px`
    }
    chartWay()
  }
  /** A smooth line through every point, as far along as `upto`. */
  const curve = (c: CanvasRenderingContext2D, l: [number, number][], upto: number) => {
    c.beginPath(); c.moveTo(...l[0])
    for (let i = 0; i < l.length - 1 && i < upto; i++) {
      const a = l[Math.max(0, i - 1)], b = l[i], d = l[i + 1], e = l[Math.min(l.length - 1, i + 2)], m = clamp(upto - i, 0, 1), f = (v: 0 | 1, t: number) => { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[v] + (t3 - 2 * t2 + t) * 0.38 * (d[v] - a[v]) + (3 * t2 - 2 * t3) * d[v] + (t3 - t2) * 0.38 * (e[v] - b[v]) }
      for (let q = 1; q <= 14 * m; q++) c.lineTo(f(0, q / 14), f(1, q / 14))
      if (m < 1) c.lineTo(f(0, m), f(1, m))
    }
  }

  // ---- a journey
  const mark = () => {
    $$('.tools .seg button', box).forEach((b) => (b.ariaPressed = String(b.dataset.k === kind()))); trip.ariaPressed = String(asking || way.length > 0)
    ask.hidden = timer.hidden = !asking; deck.classList.toggle('timed', timed); slim(); ask.textContent = stops.length ? 'Pick where it ends' : 'Pick where it starts'
    $$('.lasts button', deck).forEach((b) => (b.ariaPressed = String(Number(b.dataset.k) === P().tripLength))); $$('.goes button', deck).forEach((b) => (b.ariaPressed = String(b.dataset.k === P().tripForm)))
    if (timed) {
      const { form, then } = running() ? clock : { form: P().tripForm, then: P().tripThen }
      $$('.moods button', deck).forEach((b) => (b.ariaPressed = String(b.dataset.k === mood))); $$('.goes button', deck).forEach((b) => (b.ariaPressed = String(b.dataset.k === form)))
      $('.when', deck).textContent = `By ${clockTime(due)}`; $('.then', deck).textContent = THENS[then]
      go1.textContent = running() ? 'End' : 'Play'
      $('.pick', deck).textContent = `${MOODS[mood][0]} by ${clockTime(due)}`
      return
    }
    go1.textContent = 'Play'
    $('.pick', deck).textContent = `${LENGTHS[P().tripLength]}, ${FORMS[P().tripForm][0].toLowerCase()}`
  }
  const running = () => timed && !!clock.mood
  /** With more to choose from it needs more room. */
  const slim = () => box.classList.toggle('thin', box.offsetWidth < (timed ? 1120 : 860))
  /** The way there with a clock, or the one that's on already. */
  const tick = () => {
    asking = false; timed = true
    if (clock.mood) { mood = clock.mood; due = clock.due; way = [...clock.way] } else {
      // The first one is in an hour or a little more, on the quarter.
      if (due < Date.now() + 300000) due = Math.ceil((Date.now() + 3600000) / 900000) * 900000
      way = clock.plan(mood, due, P().tripForm, undefined, shun).filter((t) => map.at.has(t))
    }
    if (!way.some((t) => t.energy)) { leave(); return tell(unheard(), false) }
    const opens = deck.hidden
    stops = way.slice(0, 1); grown = moves() && !clock.mood ? 0 : 1; mark()
    $('b', deck).textContent = `${many(way.length, 'song')}, ${long(total(way))}`
    if (opens) { deck.hidden = false; measure() }
    buttons(); draw(); if (grown < 1) go()
  }
  /** Something about it is to be different: right away if it's on, or else in the plan. */
  const alter = (v: { mood?: Mood; due?: number; form?: Form; then?: Then }) => {
    if (v.form) setPrefs({ tripForm: v.form }); if (v.then) setPrefs({ tripThen: v.then })
    if (clock.mood) return clock.change(v)
    mood = v.mood ?? mood; due = v.due ?? due
    if (v.then) mark(); else tick()
  }
  const leave = () => { timed = false; stops = []; way = []; shun.clear(); asking = false; thread = null; if (!deck.hidden) { deck.hidden = true; measure() } mark(); draw() }
  const travel = () => {
    way = journey(stops, all.filter((t) => lit.has(t) && !shun.has(t)), P().tripLength, P().tripForm)
    asking = false; grown = moves() ? 0 : 1; mark()
    $('b', deck).textContent = `${many(way.length, 'song')}, ${long(total(way))}`
    if (deck.hidden) { deck.hidden = false; measure() }
    buttons(); draw(); if (grown < 1) go()
  }
  /** Adds a song to where the journey goes. In one that's already going somewhere, it's put where it's least of a detour. */
  const stop = (t: Track) => {
    if (!t.energy) return tell(unheard(), false)
    if (way.length) {
      if (stops.includes(t)) { if (stops.length > 2) { stops = stops.filter((s) => s !== t); travel() } return }
      const i = way.indexOf(t); let best = 1
      if (i >= 0) best = stops.findIndex((s) => way.indexOf(s) > i); else { const d = (a: Track, b: Track) => Math.abs(a.energy - b.energy) / 25 + (a.bpm && b.bpm ? Math.abs(Math.log2(a.bpm / b.bpm)) * 3 : 0.4); let least = Infinity; for (let q = 1; q < stops.length; q++) { const v = d(stops[q - 1], t) + d(t, stops[q]) - d(stops[q - 1], stops[q]); if (v < least) { least = v; best = q } } }
      stops = [...stops.slice(0, best), t, ...stops.slice(best)]; return travel()
    }
    if (stops.includes(t)) return
    stops = [...stops, t]; asking = stops.length < 2; if (asking) { mark(); top() } else travel()
  }
  timer.onclick = tick
  clock.subs.add(() => { if (!timed) return; if (clock.mood) { if (cv.offsetWidth) tick() } else leave() })
  trip.onclick = () => { if (asking || way.length) return leave(); if (clock.mood) return tick(); const now = player.mine; stops = now?.energy && map.at.has(now) ? [now] : []; asking = true; mark(); top(); sky.focus({ preventScroll: true }) }
  $$('.lasts button', deck).forEach((b) => (b.onclick = () => { setPrefs({ tripLength: Number(b.dataset.k) }); travel() }))
  $$('.goes button', deck).forEach((b) => (b.onclick = () => { if (timed) return alter({ form: b.dataset.k as Form }); setPrefs({ tripForm: b.dataset.k as Form }); travel() }))
  $$('.moods button', deck).forEach((b) => (b.onclick = () => alter({ mood: b.dataset.k as Mood })))
  const whens = () => timing(due, (at) => alter({ due: at })), thens = () => Object.entries(THENS).map(([v, say]): Item => ({ say, on: v === (running() ? clock.then : P().tripThen), run: () => alter({ then: v as Then }) }))
  $('.when', deck).onclick = (e) => openMenu({ items: whens() }, $('.when', deck), e.detail === 0); $('.then', deck).onclick = (e) => openMenu({ items: thens() }, $('.then', deck), e.detail === 0)
  $('.pick', deck).onclick = (e) => openMenu({ items: timed ? [...Object.entries(MOODS).map(([v, [say]]): Item => ({ say, on: v === mood, run: () => alter({ mood: v as Mood }) })), '-', { say: 'Arrive', note: clockTime(due), more: whens }, { say: 'Shape', note: FORMS[running() ? clock.form : P().tripForm][0], more: () => Object.entries(FORMS).map(([v, [say]]): Item => ({ say, on: v === (running() ? clock.form : P().tripForm), run: () => alter({ form: v as Form }) })) }, { say: 'Then', note: THENS[running() ? clock.then : P().tripThen], more: thens }] : [...Object.entries(LENGTHS).map(([v, say]): Item => ({ say, on: Number(v) === P().tripLength, run: () => { setPrefs({ tripLength: Number(v) }); travel() } })), '-', ...Object.entries(FORMS).map(([v, [say]]): Item => ({ say, on: v === P().tripForm, run: () => { setPrefs({ tripForm: v as Form }); travel() } })), ...(box.classList.contains('tiny') ? ['-' as const, { say: 'Add to queue', run: queue }, { say: 'Save…', run: save }] : [])] }, $('.pick', deck), e.detail === 0)
  go1.onclick = () => { if (running()) return clock.end(); if (timed) return clock.start(way, mood, due, P().tripForm, P().tripThen); if (player.shuffle) player.setShuffle(false); player.play([...way]); top() }
  const queue = () => { player.add([...way]); tell(`${many(way.length, 'song')} added to the queue.`, false) }, save = () => void newList([...way], `${way[0].artist} to ${way.at(-1)!.artist}`)
  $('.next', deck).onclick = queue; $('.keep', deck).onclick = save
  $('.no', deck).onclick = leave
  const height = (t: Track, h: number) => 16 + (1 - t.energy / 100) * (h - 56)
  /** Every song on the way, as high up as it's lively, with its tempo underneath. */
  const buttons = () => {
    $$('button, small', run).forEach((e) => e.remove())
    const w = run.offsetWidth, h = run.offsetHeight, n = way.length; if (!w || !n) return
    const wide = clamp((w / n) * 0.8, 14, 38), each = Math.ceil((n * 36) / w)
    way.forEach((t, i) => {
      const x = ((i + 0.5) / n) * w, b = el<HTMLButtonElement>`<button class="${stops.includes(t) && 'end'}" aria-label="${t.title}, ${t.artist}" style="left:${x}px;top:${height(t, h)}px;width:${wide}px;height:${wide}px;background-color:${shine(t.album.palette[0])}${t.album.cover && `;background-image:url('${cover(t.album)}')`}"></button>`
      b.onpointerenter = b.onfocus = () => { at = t; top() }; b.onpointerleave = b.onblur = () => { at = null; top() }; b.onclick = () => act([...way], i)
      onMenu(b, () => menu(t, () => act([...way], i)))
      run.append(b); if (t.bpm && i % each === 0) run.append(el`<small style="left:${x}px">${t.bpm}</small>`)
    })
  }
  const chartWay = () => {
    if (deck.hidden || !run.offsetWidth) return
    const [c, w, h] = fit($<HTMLCanvasElement>('canvas', run)), n = way.length, l = way.map((t, i): [number, number] => [((i + 0.5) / n) * w, height(t, h)]), line = () => { c.beginPath(); l.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))) }
    line(); c.lineTo(l[n - 1][0], h - 20); c.lineTo(l[0][0], h - 20); c.closePath(); c.fillStyle = ink('chart-fill'); c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1
    line(); c.strokeStyle = ink('accent'); c.lineWidth = 2; c.stroke()
    $$('button', run).forEach((b, i) => { b.classList.toggle('now', way[i] === player.mine); b.classList.toggle('at', way[i] === at) })
  }

  // ---- getting around
  const hold = () => { const m = (1 - 1 / z) / F / 2; cx = clamp(cx, -W * m, W * m); cy = clamp(cy, -H * m, H * m) }
  const zoom = (by: number, px = W / 2, py = mid) => { const x = (px - W / 2) / F / z + cx, y = (py - mid) / F / z + cy, old = z; z = clamp(z * by, 1, FAR()); if (z === old) return; cx = x - (px - W / 2) / F / z; cy = y - (py - mid) / F / z; hold(); soon(draw) }
  const reach = (px: number, py: number, within: number) => { let best: Track | null = null, d = within * within; for (const t of all) { if (!lit.has(t)) continue; const [x, y] = spot(t), q = (x - px) ** 2 + (y - py) ** 2; if (q < d) { d = q; best = t } } return best }
  const under = (px: number, py: number) => (kind() === 'systems' ? map.suns.find((s) => (X(s.x) - px) ** 2 + (Y(s.y) - py) ** 2 < Math.max(9, sunSize * F * z) ** 2) : null) ?? null
  const visit = (s: Sun) => { z = clamp((Math.min(W, H - TOP) * 0.42) / (s.r * F), 1, FAR()); cx = s.x; cy = s.y; hold(); draw() }
  const play = (t: Track) => { const l = onwards(t, all.filter((x) => lit.has(x))); act(l, 0) }
  const choose = (t: Track) => (!timed && (asking || way.length) ? stop(t) : play(t))
  const see = (t: Track | null, s: Sun | null) => { if (t === at && s === sun) return; const orbits = kind() === 'systems' && (s !== sun || t?.album !== at?.album); at = t; sun = s; sky.style.cursor = t || s ? 'pointer' : ''; pointAt(sky, t ? { is: 'song', v: t } : s ? { is: 'songs', v: () => s.rings.flatMap((r) => r.songs) } : null); soon(orbits ? draw : top) }
  $('.zi', box).onclick = () => zoom(1.7); $('.zo', box).onclick = () => zoom(1 / 1.7)
  $$('.tools .seg button', box).forEach((b) => (b.onclick = () => { if (b.dataset.k === kind()) return; z = 1; cx = cy = 0; at = null; setPrefs({ starMap: b.dataset.k as MapKind }); mark(); plot(true); measure(); draw() }))
  sky.addEventListener('wheel', (e) => { if (e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY) }, { passive: false })
  sky.onpointermove = (e) => { if (e.buttons || k < 1) return; const t = reach(e.offsetX, e.offsetY, 16); see(t, t ? null : under(e.offsetX, e.offsetY)) }
  sky.onpointerleave = () => { if (!thread) see(null, null) }
  sky.onpointerdown = (e) => {
    if (e.button || k < 1) return
    const o = sky.getBoundingClientRect(), x = e.clientX - o.left, y = e.clientY - o.top, [fx, fy] = [cx, cy], t = reach(x, y, 16), s = t ? null : under(x, y)
    // With the whole sky in view there's nowhere to move it, so a drag from one star to another is a journey.
    const pulls = t && !way.length && (z === 1 || e.shiftKey)
    let moved = false
    follow((m) => {
      const mx = m.clientX - o.left, my = m.clientY - o.top
      if (!moved) { if (Math.hypot(mx - x, my - y) < 6) return; moved = true; if (pulls) { stops = [t]; asking = false; mark() } }
      if (pulls) { thread = [clamp(mx, 0, W), clamp(my, 0, H)]; at = reach(mx, my, 24) ?? t; soon(top) } else { cx = fx - (mx - x) / F / z; cy = fy - (my - y) / F / z; hold(); soon(draw) }
    }, () => {
      thread = null
      if (!moved) { if (t) { if (e.detail < 2) choose(t) } else if (s) visit(s) } else if (pulls) { const to = at; if (to && to !== t) { if (!t.energy) { stops = []; tell(unheard(), false); top() } else { stop(to); if (!way.length) leave() } } else leave() }
    })
  }
  sky.ondblclick = (e) => { if (z > 1 && !reach(e.offsetX, e.offsetY, 16) && !under(e.offsetX, e.offsetY)) { z = 1; hold(); draw() } }

  const menu = (t: Track, start: () => void) => {
    const m = trackMenu(t, start), now = player.mine, i = way.indexOf(t), more: Item[] = []
    if (timed) { if (!clock.mood && way.indexOf(t) > 0) more.push({ say: 'Swap song', icon: 'trail', run: () => { shun.add(t); tick() } }) }
    else if (way.length) { if (stops.includes(t)) { if (stops.length > 2) more.push({ say: 'Remove stop', icon: 'trail', run: () => stop(t) }) } else if (i >= 0) more.push({ say: 'Swap song', icon: 'trail', run: () => { shun.add(t); travel() } }); else more.push({ say: 'Go through here', icon: 'trail', run: () => stop(t) }) }
    else if (now && now !== t && now.energy && t.energy && map.at.has(now)) more.push({ say: 'Journey here', icon: 'trail', run: () => { stops = [now]; stop(t) } })
    return more.length ? { ...m, items: [...m.items, ...more] } : m
  }
  onMenu(sky, (e) => { const t = e.button === 2 ? reach(e.offsetX, e.offsetY, 16) : at; return t ? { ...menu(t, () => play(t)), by: e.button === 2 ? undefined : who } : null })
  sky.onkeydown = (e) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
    if (e.ctrlKey || e.altKey) return
    if (d) {
      const f = at ?? (player.mine && map.at.has(player.mine) ? player.mine : reach(W / 2, mid, 1e9))
      if (at && f) { const [fx, fy] = spot(f); let least = 1e9; for (const t of all) { if (!lit.has(t) || t === f) continue; const [x, y] = spot(t), dx = x - fx, dy = y - fy, go = dx * d[0] + dy * d[1], off = Math.abs(dx * d[1] + dy * d[0]); if (go > 0.5 && off < go * 1.7 && go + off * 1.5 < least) { least = go + off * 1.5; at = t } } } else at = f
      if (at) { const [x, y] = spot(at); if (x < 20 || x > W - 20 || y < TOP || y > H - 20) [cx, cy] = map.at.get(at)!; hold(); soon(draw) }
    } else if (e.key === 'Enter' && at) choose(at)
    else if (e.key === '+' || e.key === '=') zoom(1.7)
    else if (e.key === '-') zoom(1 / 1.7)
    else if (e.key === 'Escape' && (asking || way.length)) leave()
    else if (e.key === 'Escape' && z > 1) { z = 1; hold(); draw() }
    else return
    e.preventDefault(); e.stopPropagation()
  }
  aims.add(() => { if (cv.offsetWidth) soon(top) })
  const fresh = () => { plot(); mark(); draw() }
  return { fresh, learned: fresh, marks: fresh, track() { if (timed && !clock.mood && !player.aside) tick(); else top() }, size() { slim(); box.classList.toggle('tiny', box.offsetWidth < 560); box.classList.toggle('low', box.offsetHeight < 380); plot(); measure(); buttons(); draw() }, skin() { buttons(); draw() } }
}
