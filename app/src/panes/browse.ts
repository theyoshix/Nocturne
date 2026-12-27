// Browser, Cascade, Wall and Tempo: four ways to narrow down the list. Whatever you pick in one shows in all of them.
import { albumMenu, groupMenu, pickMenu } from '../actions'
import { $, $$, clamp, el, fit, html, many, rows } from '../dom'
import { beat, byName, cover, genreOf, lib, type Album, type Track } from '../library'
import { lift } from '../hologram'
import { onMenu } from '../menu'
import { player } from '../player'
import { means, type Means } from '../pointed'
import { store } from '../store'
import { ink } from '../theme'
import type { View } from './view'

const count = <K>(l: Track[], f: (t: Track) => K) => { const m = new Map<K, number>(); for (const t of l) { const k = f(t); m.set(k, (m.get(k) ?? 0) + 1) } return m }
const LINE = 34

interface Name { v: string | Album | null; say: string; n: number }
/** Names with a bar for how much music each one holds. */
function names(box: HTMLElement, kind: 'genre' | 'artist' | 'album', pick: (x: Name) => void, moved?: () => void) {
  let l: Name[] = [], on: Name['v'] = null, most = 1
  const list = rows(box, {
    h: LINE, moved,
    make(i) {
      const x = l[i], a = typeof x.v === 'object' ? x.v : null
      const b = el`<button class="ln" style="--at-n:${x.v ? x.n / most : 0}">${a && html`<img alt="" src="${cover(a)}">`}<b>${x.say}</b><span>${x.n.toLocaleString()}</span></button>`
      b.onclick = () => pick(x)
      if (x.v) { const v = x.v; means(b, () => ({ is: kind, v }) as Means); onMenu(b, () => (typeof v === 'object' ? albumMenu(v) : pickMenu(kind as 'genre' | 'artist', v, x.say, (t) => (kind === 'genre' ? genreOf(t) : t.artist) === v))) }
      return b
    },
    mark(r, i) { r.ariaPressed = String(l[i].v === on) },
  })
  return {
    list,
    set(next: Name[], now: Name['v']) {
      const top = box.scrollTop
      l = next; on = now; most = Math.max(1, ...l.map((x) => (x.v ? x.n : 0)))
      list.set(l.length)
      box.scrollTop = top
      const i = l.findIndex((x) => x.v === on)
      if (i > 0 && (i * LINE < box.scrollTop || (i + 1) * LINE > box.scrollTop + box.clientHeight)) box.scrollTop = i * LINE - 40
      list.paint()
    },
    /** Where the chosen name is, in the box. */
    spot() { const i = l.findIndex((x) => x.v === on); return i < 0 ? null : i * LINE - box.scrollTop },
  }
}
const nameList = (l: Track[], k: 'genre' | 'artist'): Name[] => [...count(l, k === 'genre' ? genreOf : (t) => t.artist)].map(([v, n]) => ({ v, say: v, n })).sort((a, b) => byName(a.say, b.say))
const albumList = (l: Track[]): Name[] => [...count(l, (t) => t.album)].map(([v, n]) => ({ v, say: v.title, n })).sort((a, b) => byName(a.say, b.say))

const PARTS = ['Genres', 'Artists', 'Albums']
/** With no room for three lists side by side, they go under each other, or one at a time with tabs when it isn't tall enough for that either. */
function narrowly(box: HTMLElement, parts: HTMLElement[], again: () => void) {
  const bar = el`<div class="tabs" role="tablist">${PARTS.map((n) => html`<button role="tab">${n}</button>`)}</div>`, tabs = $$('button', bar)
  let mode: '' | 'stack' | 'one' = '', at = 0
  box.prepend(bar)
  const show = () => { tabs.forEach((b, i) => (b.ariaSelected = String(i === at))); parts.forEach((p, i) => (p.hidden = mode === 'one' && i !== at)) }
  tabs.forEach((b, i) => (b.onclick = () => { at = i; show(); again() }))
  return {
    size() { const w = box.offsetWidth, h = box.offsetHeight; mode = w >= 440 ? '' : h >= 400 ? 'stack' : 'one'; box.classList.toggle('stack', mode === 'stack'); box.classList.toggle('one', mode === 'one'); show() },
    /** On to the next list, once something's picked in this one. */
    next(i: number) { if (mode === 'one' && at === i && i < 2) { at = i + 1; show(); again() } },
    get mode() { return mode },
  }
}

/** Browser: genres, artists and album covers. */
export function browse(box: HTMLElement): View {
  box.append(...PARTS.map((n) => el`<section class="ty" aria-label="${n}"><h2>${n}</h2><div class="lt"></div></section>`))
  const [g, a, c] = $$('.lt', box), genres = names(g, 'genre', (x) => lib.set('genre', x.v as string)), artists = names(a, 'artist', (x) => lib.set('artist', x.v as string))
  let albums: Album[] = [], across = 1
  const grid = rows(c, {
    h: 120,
    make(i) {
      const r = el`<div class="sh" style="--at-across:${across}"></div>`
      for (const x of albums.slice(i * across, (i + 1) * across)) { const b = el<HTMLButtonElement>`<button class="al" title="${[x.title, x.artist, x.year || ''].filter(Boolean).join(', ')}"><img alt="" src="${cover(x, across < 3 ? 640 : 128)}"><b>${x.title}</b></button>`; b.onclick = (e) => { lift(x, b, e.detail); lib.set('album', x) }; b.ondblclick = () => player.play(x.tracks); means(b, () => ({ is: 'album', v: x })); onMenu(b, () => albumMenu(x)); r.append(b) }
      return r
    },
    mark(r, i) { [...r.children].forEach((b, k) => { const x = albums[i * across + k]; b.classList.toggle('now', x === player.mine?.album); b.ariaPressed = String(lib.pick.album === x) }) },
  })
  const lay = () => { const w = c.clientWidth - 14; across = Math.max(1, Math.floor((w + 9) / 100)); const top = c.scrollTop; grid.set(Math.ceil(albums.length / across), Math.floor((w - (across - 1) * 9) / across) + 32); c.scrollTop = top; grid.paint() }
  const all = () => { genres.list.paint(); artists.list.paint(); lay() }, slim = narrowly(box, $$('.ty', box), all)
  return {
    track: () => grid.paint(),
    size() { slim.size(); all() },
    fresh() { genres.set(nameList(lib.pool('genre'), 'genre'), (lib.pick.genre as string) ?? null); artists.set(nameList(lib.pool('artist'), 'artist'), (lib.pick.artist as string) ?? null); albums = albumList(lib.pool('album')).map((x) => x.v as Album); lay() },
  }
}

/** Cascade: what you pick in one column shines through onto the next. */
export function cascade(box: HTMLElement): View {
  const KINDS: ('genre' | 'artist' | 'album')[] = ['genre', 'artist', 'album']
  box.append(el`<canvas></canvas>`, ...KINDS.map((k) => el`<div class="cl" role="group" aria-label="${k}s"></div>`))
  const cv = $<HTMLCanvasElement>('canvas', box), cols = $$('.cl', box)
  const lists = cols.map((c, i) => names(c, KINDS[i], (x) => (x.v ? lib.set(KINDS[i], x.v, true) : lib.pick[KINDS[i]] !== undefined && lib.set(KINDS[i], lib.pick[KINDS[i]]!, true), slim.next(i)), () => beams()))
  const all = () => { for (const l of lists) l.list.paint(); beams() }, slim = narrowly(box, cols, all)
  function beams() {
    if (!cv.offsetWidth || !lists || slim?.mode === 'one') return
    const [c, w, h] = fit(cv), o = box.getBoundingClientRect(), at = (n: Element) => { const b = n.getBoundingClientRect(); return { l: b.left - o.left, r: b.right - o.left, t: b.top - o.top, b: b.bottom - o.top } }
    cols.forEach((col, i) => {
      const y = lists[i]?.spot()
      if (y == null) return
      // Under each other, the light falls instead.
      if (slim.mode === 'stack') { const p = at(col), n = cols[i + 1] && at(cols[i + 1]); if (!n) return; const g = c.createLinearGradient(0, p.b, 0, n.t), m = (p.l + p.r) / 2; g.addColorStop(0, ink('beam')); g.addColorStop(1, ink('beam-end')); c.fillStyle = g; c.beginPath(); c.moveTo(m - 24, p.b - 1); c.lineTo(m + 24, p.b - 1); c.lineTo(n.r - 4, n.t + 1); c.lineTo(n.l + 4, n.t + 1); return c.fill() }
      const p = at(col), n = cols[i + 1] ? at(cols[i + 1]) : { l: w, t: 0, b: h }, t = clamp(p.t + y, p.t + 2, p.b - 8), e = clamp(p.t + y + LINE, t + 4, p.b - 2), g = c.createLinearGradient(p.r, 0, n.l, 0)
      g.addColorStop(0, ink('beam')); g.addColorStop(1, ink('beam-end'))
      c.fillStyle = g
      c.beginPath(); c.moveTo(p.r - 1, t); c.lineTo(n.l + 1, n.t + 4); c.lineTo(n.l + 1, n.b - 4); c.lineTo(p.r - 1, e); c.fill()
    })
  }
  return {
    skin: beams, size() { slim.size(); all() },
    fresh() {
      let list = lib.pool(...KINDS)
      KINDS.forEach((k, i) => {
        const l = k === 'album' ? albumList(list) : nameList(list, k as 'genre' | 'artist'), had = (lib.pick[k] as string | Album | undefined) ?? null
        lists[i].set([{ v: null, say: l.length === 1 ? `Just 1 ${k}` : `All ${many(l.length, k)}`, n: list.length }, ...l], had)
        if (had) list = list.filter((t) => (k === 'genre' ? genreOf(t) : k === 'artist' ? t.artist : t.album) === had)
      })
      beams()
    },
  }
}

/** Wall: every album, stacked on the year it came out. Long collections are gathered into runs of years. */
export function wall(box: HTMLElement): View {
  let tiles = new Map<Album, HTMLElement>(), years: { y: number; albums: Album[]; e: HTMLElement }[] = [], of: Album[] | null = null, was = ''
  const now = () => { for (const [a, b] of tiles) b.classList.toggle('now', a === player.mine?.album) }
  const dim = () => {
    const on = new Set(lib.pool('album', 'year').map((t) => t.album)), { album, year } = lib.pick, bin = (a: Album) => (a.year ? Math.floor(a.year / lib.span) * lib.span : 0)
    for (const [a, b] of tiles) { b.classList.toggle('dim', !on.has(a) || (album !== undefined && album !== a) || (year !== undefined && year !== bin(a))); b.ariaPressed = String(album === a) }
    for (const y of years) $('.no', y.e).ariaPressed = String(year === y.y)
    now()
  }
  const lay = () => {
    // In a tall, narrow pane the wall lies on its side: years go down, and their albums run across.
    const side = box.offsetWidth < 440 && box.offsetHeight > box.offsetWidth * 1.2
    const w = side ? box.offsetHeight - 12 : box.offsetWidth - 20, h = side ? box.offsetWidth - 100 : box.offsetHeight - 44, dated = lib.albums.filter((a) => a.year)
    if (w < 50 || h < 30) return
    const lo = Math.min(...dated.map((a) => a.year)), hi = Math.max(...dated.map((a) => a.year)), other = lib.albums.length > dated.length
    const span = dated.length ? ([1, 2, 5, 10, 20, 50].find((s) => (Math.floor(hi / s) - Math.floor(lo / s) + 1 + Number(other)) * (side ? 58 : 36) <= w) ?? 100) : 1
    box.classList.toggle('side', side)
    if (`${w},${h},${side}` === was && of === lib.albums) return dim()
    was = `${w},${h},${side}`; of = lib.albums
    if (span !== lib.span) { lib.span = span; if (lib.pick.year !== undefined) { delete lib.pick.year; queueMicrotask(() => lib.build()) } }
    const bins = new Map<number, Album[]>()
    if (dated.length) for (let y = Math.floor(lo / span) * span; y <= hi; y += span) bins.set(y, [])
    if (other) bins.set(0, [])
    for (const a of lib.albums) bins.get(a.year ? Math.floor(a.year / span) * span : 0)!.push(a)
    // As big as they can be with every album showing, but never too small to recognize: what doesn't fit is counted instead.
    const most = Math.max(1, ...[...bins.values()].map((l) => l.length)), wide = w / bins.size - 4
    let size = 0, across = 1
    for (let n = 1; n <= 8; n++) { const s = Math.min((wide - (n - 1) * 2) / n, h / Math.ceil(most / n) - 2); if (s > size) { size = s; across = n } }
    if (size < 17) { across = Math.max(1, Math.floor((wide + 2) / 19)); size = (wide - (across - 1) * 2) / across }
    size = Math.min(size, wide, 90)
    const room = across * Math.max(1, Math.floor(h / (size + 2)))
    box.style.setProperty('--at-s', `${size.toFixed(1)}px`); box.style.setProperty('--at-across', String(across))
    tiles = new Map()
    years = [...bins].map(([y, albums]) => {
      const say = !y ? '?' : span > 1 ? `${y}` : `’${String(y).slice(2)}`, shown = albums.length > room ? albums.slice(0, room - across) : albums
      const e = el`<div class="yr">${albums.length > shown.length && html`<small title="${many(albums.length, 'album')}">+${albums.length - shown.length}</small>`}<div></div><button class="no" aria-label="${y || 'No year'}" title="${span > 1 && y ? `${y} to ${y + span - 1}` : ''}" ${!albums.length && html`disabled`}>${say}</button></div>`
      $('.no', e).onclick = () => lib.set('year', y)
      if (albums.length) means($('.no', e), () => ({ is: 'songs', v: () => albums.flatMap((a) => a.tracks) }))
      onMenu($('.no', e), () => groupMenu(!y ? 'No year' : span > 1 ? `${y} to ${y + span - 1}` : String(y), albums.flatMap((a) => a.tracks), () => lib.only('year', y)))
      for (const a of shown) { const b = el`<button title="${a.title}, ${a.artist}" aria-label="Only ${a.title}"><img alt="" src="${cover(a)}"></button>`; b.onclick = (e) => { lift(a, b, e.detail); lib.set('album', a) }; b.ondblclick = () => player.play(a.tracks); means(b, () => ({ is: 'album', v: a })); onMenu(b, () => albumMenu(a)); $('div', e).append(b); tiles.set(a, b) }
      return { y, albums, e }
    })
    box.replaceChildren(...years.map((y) => y.e))
    dim()
  }
  return { track: now, size: lay, fresh: lay }
}

/** Why there's nothing to show of what's worked out from the sound. */
export const unheard = () => (lib.all.some((t) => !t.energy) ? (store.options.study ? 'Songs are still being analyzed.' : 'Turn on Song analysis in Settings > Library.') : 'No steady beat in any of these.')

/** Tempo: how many songs there are at each speed. Every point is a pick. */
export function tempo(box: HTMLElement): View {
  const speeds = Array.from({ length: 13 }, (_, i) => 60 + i * 10)
  box.append(el`<canvas></canvas>`, el`<div class="bins"></div>`, el`<p class="none"></p>`)
  const cv = $<HTMLCanvasElement>('canvas', box), none = $('.none', box), bins = speeds.map((b) => { const e = el<HTMLButtonElement>`<button aria-label="${b} beats a minute"><span>${b}</span></button>`; e.onclick = () => lib.set('bpm', b); means(e, () => ({ is: 'songs', v: () => lib.all.filter((t) => beat(t) === b) })); onMenu(e, () => pickMenu('bpm', b, `${b} bpm`, (t) => beat(t) === b)); return e })
  $('.bins', box).append(...bins)
  let v = speeds.map(() => 0)
  const draw = () => {
    if (!cv.offsetWidth || !none.hidden) return
    const [c, w, h] = fit(cv), top = Math.max(1, ...v), n = v.length, X = (i: number) => ((i + 0.5) / n) * w, Y = (k: number) => h - 26 - (k / top) * (h - 44)
    c.strokeStyle = ink('chart-grid'); c.lineWidth = 1; c.beginPath()
    for (let x = 0; x <= w; x += w / n) { c.moveTo(x, 0); c.lineTo(x, h - 24) }
    for (let y = 4; y < h - 24; y += 16) { c.moveTo(0, y); c.lineTo(w, y) }
    c.stroke(); c.beginPath()
    v.forEach((k, i) => (i ? c.lineTo(X(i), Y(k)) : c.moveTo(X(i), Y(k))))
    c.lineWidth = 2.4; c.strokeStyle = ink('chart-line'); c.stroke()
    c.lineTo(X(n - 1), h - 25); c.lineTo(X(0), h - 25); c.fillStyle = ink('chart-fill'); c.fill()
    v.forEach((k, i) => { const on = lib.pick.bpm === speeds[i]; c.fillStyle = on ? ink('spark') : ink('chart-line'); c.beginPath(); c.arc(X(i), Y(k), on ? 6 : 3.6, 0, 7); c.fill() })
  }
  const label = () => bins.forEach((e, i) => { $('span', e).hidden = box.offsetWidth < 430 && i % 2 === 1 })
  const fresh = () => {
      const m = count(lib.pool('bpm'), beat)
      v = speeds.map((b) => m.get(b) ?? 0)
      none.textContent = unheard()
      none.hidden = v.some(Boolean); $('.bins', box).hidden = cv.hidden = !none.hidden
      bins.forEach((e, i) => { e.ariaPressed = String(lib.pick.bpm === speeds[i]); e.disabled = !v[i]; e.title = many(v[i], 'song') })
      draw()
  }
  return { skin: draw, size() { label(); draw() }, fresh, learned: fresh }
}
