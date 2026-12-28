// Songs and Ridge: the same sortable list. Ridge also draws each song's sound as a hill, one in front of the next.
import { act, marked, marks, shift, tap, trackMenu } from '../actions'
import { amongPicked, isPicked, pickAll, pickFrom, picking, pickedSongs, picks, pickTo, unpick } from '../chosen'
import { $, $$, clamp, el, fit, follow, html, icon, long, many, rows } from '../dom'
import { COLUMNS, cover, column, lib, total, value, type SortKey } from '../library'
import { onMenu } from '../menu'
import { means } from '../pointed'
import { player, shapeOf, shapeSubs, wantShapes } from '../player'
import { changed, setPrefs, store } from '../store'
import { ink } from '../theme'
import type { View } from './view'

const WIDTH: Record<SortKey, string> = { title: 'minmax(0,1.5fr)', artist: 'minmax(0,1fr)', album: 'minmax(0,1.1fr)', genre: '110px', year: '50px', bpm: '72px', key: '84px', energy: '64px', range: '84px', plays: '72px', length: '56px', added: '92px', rating: '118px', played: '92px', skips: '64px', month: '116px' }
/** The order columns come in. */
const ORDER: SortKey[] = ['title', 'artist', 'album', 'rating', 'genre', 'year', 'bpm', 'key', 'energy', 'range', 'plays', 'month', 'skips', 'played', 'added', 'length']
/** The columns you picked, as many as there's room for. */
const roomy = (l: SortKey[], room: number) => { let left = room - 80; return l.filter((k) => { left -= (parseInt(WIDTH[k].replace(/^minmax.*/, '')) || 110) + 12; return k === 'title' || left > 0 }) }
const N = 64, hills = new Map<number, number[]>()
/** A song's sound, smoothed into one hill. Flat until it has been read. */
function hill(t: Parameters<typeof shapeOf>[0]) {
  let h = hills.get(t.id)
  if (h) return h
  const s = shapeOf(t)
  if (!s?.length) return null
  const b = Array.from({ length: N }, (_, i) => { const a = Math.floor((i / N) * s.length), z = Math.floor(((i + 1) / N) * s.length); let v = 0; for (let k = a; k < z; k++) v += s[k]; return v / Math.max(1, z - a) / 255 })
  h = b.map((v, i) => (((b[i - 1] ?? 0) + v * 2 + (b[i + 1] ?? 0)) / 4) * Math.sin((Math.PI * (i + 0.5)) / N) ** 0.45)
  hills.set(t.id, h)
  return h
}

export function songs(box: HTMLElement, ridge = false): View {
  box.append(
    el`<div class="tl"><input type="search" placeholder="Search" aria-label="Search songs"><div class="chips"></div><span class="cnt"></span></div>`,
    el`<div class="hd"></div>`,
    el`<div class="bd"><div class="ls" tabindex="0" role="listbox" aria-label="Songs"></div>${ridge && html`<canvas class="hl"></canvas>`}</div>`,
  )
  const find = $<HTMLInputElement>('input', box), chips = $('.chips', box), count = $('.cnt', box), head = $('.hd', box), body = $('.ls', box), cv = box.querySelector('canvas'), WIDE = ridge ? 40 : 36
  /** How tall a song is. In a narrow pane the artist goes under the title. */
  let H = WIDE, slight = false, cols: SortKey[] = [], at = 0
  const list = rows(body, {
    h: H,
    make(i) {
      const t = lib.items[i]
      const r = el`<div class="rw" role="option"><img alt="" src="${cover(t.album)}">${cols.map((c) => html`<span class="c-${c}" ${c === 'plays' && html`style="--at-w:${Math.min(10, Math.ceil(Math.log2(t.plays + 1) * 1.3))}"`}>${c === 'rating' ? marks(t) : slight && c === 'title' ? html`<b>${t.title}</b><small>${t.artist}</small>` : value(t, c)}</span>`)}${ridge && html`<i class="hs"></i>`}<button class="plus" tabindex="-1" aria-label="Play ${t.title} next" title="Play next">${icon.add}</button>${ridge && html`<u></u>`}</div>`
      r.onclick = (e) => {
        if (quiet || marked(e, t)) return
        at = i
        if ((e.target as Element).closest('.plus')) { const l = amongPicked(t); player.nextUp(...(l.length ? l : [t])); r.classList.add('did'); setTimeout(() => r.classList.remove('did'), 700) } else if (!picking(e, i)) tap(e, lib.items, i)
        list.paint()
      }
      r.onpointerdown = (e) => carry(e, r, i)
      means(r, () => ({ is: 'song', v: t }))
      onMenu(r, () => { at = i; if (!isPicked(t)) unpick(); list.paint(); return trackMenu(t, () => player.play(lib.items, i), i) })
      return r
    },
    mark(r, i) { r.classList.toggle('on', lib.items[i] === player.mine); r.classList.toggle('at', i === at); const p = isPicked(lib.items[i]); r.classList.toggle('sel', p); r.ariaSelected = String(p) },
    moved: () => draw(),
  })

  /** On a playlist in its own order, songs can be dragged to another place. */
  let quiet = false
  function carry(e: PointerEvent, r: HTMLElement, i: number) {
    if (e.button || !lib.ordered || lib.ordered.smart || lib.q || (e.target as Element).closest('button')) return
    const line = el`<i class="drop-at"></i>`
    let to = i, moved = false
    follow((m) => {
      if (!moved) { if (Math.abs(m.clientY - e.clientY) < 6) return; moved = true; r.classList.add('held'); $('.long', body).append(line) }
      const b = body.getBoundingClientRect()
      if (m.clientY < b.top + 24) body.scrollTop -= 12; else if (m.clientY > b.bottom - 24) body.scrollTop += 12
      to = clamp(Math.round((m.clientY - b.top + body.scrollTop) / H), 0, lib.items.length)
      line.style.top = `${to * H - 1}px`
    }, () => {
      line.remove(); r.classList.remove('held')
      if (!moved) return
      quiet = true; setTimeout(() => (quiet = false))
      const end = to > i ? to - 1 : to
      if (end !== i) { at = end; shift(i, end) }
    })
  }

  function draw() {
    if (!cv?.offsetWidth) return
    const [c, w, h] = fit(cv), top = body.scrollTop, a = Math.max(0, Math.floor(top / H) - 1), b = Math.min(lib.items.length, Math.ceil((top + h) / H) + 1), amp = H * (slight ? 0.8 : 1.45)
    wantShapes('ridge', lib.items.slice(a, b))
    c.lineJoin = 'round'
    for (let i = a; i < b; i++) {
      const t = lib.items[i], y = (i + 1) * H - top - 3, on = t === player.mine, s = hill(t)
      c.beginPath(); c.moveTo(0, y)
      if (s) for (let q = 0; q < N; q++) c.lineTo(((q + 0.5) / N) * w, y - s[q] * amp)
      c.lineTo(w, y)
      if (s) { const g = c.createLinearGradient(0, y - amp, 0, y); g.addColorStop(0, on ? ink('hill-now') : ink('hill')); g.addColorStop(1, ink('hill-foot')); c.fillStyle = g; c.fill() }
      c.strokeStyle = on ? ink('hill-now-line') : ink('hill-line'); c.lineWidth = on ? 2.4 : 1.3; c.stroke()
    }
  }
  if (ridge) shapeSubs.add((id) => { if (cv?.offsetWidth && lib.items.slice(Math.floor(body.scrollTop / H), Math.ceil((body.scrollTop + body.clientHeight) / H)).some((t) => t.id === id)) draw() })

  const titles = () => {
    const l = lib.pick.list, own = l ? el`<button aria-pressed="${String(lib.own)}" title="In the playlist’s own order">No.</button>` : el`<i></i>`
    own.onclick = () => l && lib.inOrder()
    head.replaceChildren(own, ...cols.map((k) => { const on = lib.sort.k === k && !lib.ordered, b = el`<button class="c-${k}" aria-pressed="${String(on)}">${column(k).name}${on && (lib.down ? ' ↓' : ' ↑')}</button>`; b.onclick = () => lib.order(k); return b }), el`<i></i>`)
  }
  /** How many songs there are, or how many are picked. */
  const tally = () => { const p = pickedSongs(), l = p.length ? p : lib.items; count.classList.toggle('some', !!p.length); count.textContent = (p.length ? `${p.length.toLocaleString()} selected` : many(l.length, 'song')) + (box.offsetWidth > 620 ? `, ${long(total(l))}` : '') }
  picks.add(() => { if (box.offsetWidth) { tally(); list.paint() } })
  /** What was on screen before, to tell a list that was changed from another one. */
  let was: unknown
  const fresh = () => {
    titles()
    const y = body.scrollTop, same = lib.ordered && was === lib.ordered.id
    was = lib.ordered?.id
    list.set(lib.items.length, H)
    if (same) { at = clamp(at, 0, Math.max(0, lib.items.length - 1)); body.scrollTop = y; list.paint() } else { at = Math.max(0, lib.at(player.mine)); list.show(at, true) }
    if (!lib.items.length) $('.long', body).append(el`<p class="none">${lib.pick.list && !lib.q && lib.picked().length === 1 ? 'Nothing on this playlist yet.' : 'Nothing matches. Clear the search or a pick.'}</p>`)
    chips.replaceChildren(...lib.picked().map(({ k, v, say }) => { const b = el`<button aria-label="Stop showing only ${say}">${say} ×</button>`; b.onclick = () => lib.set(k, v); return b }))
    tally()
    if (document.activeElement !== find) find.value = lib.q
    draw()
  }
  const size = () => {
    const w = box.offsetWidth, room = w * (ridge ? 0.62 : 1), thin = w < (ridge ? 480 : 340)
    const want: SortKey[] = thin ? ['title', 'length'] : store.prefs.columns.length ? roomy(store.prefs.columns, room) : room > 1340 ? ['title', 'artist', 'album', 'rating', 'genre', 'year', 'bpm', 'key', 'energy', 'plays', 'added', 'length'] : room > 1160 ? ['title', 'artist', 'album', 'rating', 'genre', 'year', 'bpm', 'plays', 'added', 'length'] : room > 900 ? ['title', 'artist', 'album', 'rating', 'genre', 'year', 'plays', 'length'] : room > 700 ? ['title', 'artist', 'album', 'rating', 'year', 'length'] : room > 440 ? ['title', 'artist', 'album', 'length'] : room > 250 ? ['title', 'artist', 'length'] : ['title', 'length']
    const changed = want.join() !== cols.join() || thin !== slight
    cols = want; slight = thin; H = thin ? 50 : WIDE
    box.classList.toggle('slight', thin)
    box.style.setProperty('--at-cols', cols.map((c) => WIDTH[c]).join(' ') + (ridge && !thin ? ` ${Math.round(w * 0.36)}px` : ''))
    if (cv) cv.style.width = `${thin ? body.clientWidth : Math.round(w * 0.36)}px`
    if (changed) fresh(); else list.paint()
  }
  onMenu(head, () => ({ title: 'Columns', items: [
    ...ORDER.slice(1).map((k) => ({ say: column(k).name, on: cols.includes(k), run: () => { const now = cols.includes(k) ? cols.filter((x) => x !== k) : [...cols, k]; setPrefs({ columns: ORDER.filter((x) => x === 'title' || now.includes(x)) }) } })), '-',
    { say: 'Automatic', on: !store.prefs.columns.length, run: () => setPrefs({ columns: [] }) },
    { say: 'Sort by', more: () => COLUMNS.map((c) => ({ say: c.name, on: lib.sort === c && !lib.ordered, run: () => lib.order(c.k) })) },
  ] }))
  changed.add((kind, k) => { if (kind === 'prefs' && k === 'columns' && box.offsetWidth) size() })
  // The menu key, which asks for whichever song the arrow keys are on.
  onMenu(body, (e) => { const i = at, t = lib.items[i]; return e.button !== 2 && t ? { ...trackMenu(t, () => player.play(lib.items, i), i), by: body.querySelector('.rw.at') } : null })
  let typing = 0
  find.oninput = () => { clearTimeout(typing); typing = window.setTimeout(() => lib.find(find.value), lib.all.length > 5000 ? 140 : 0) }
  find.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); at = 0; body.focus(); list.show(0) } }
  body.onkeydown = (e) => {
    const page = Math.max(1, Math.floor(body.clientHeight / H) - 1), d = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e9, End: 1e9 }[e.key]
    if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { const to = at + Number(d); if (lib.ordered && !lib.q && lib.items[to]) { const i = at; at = to; shift(i, to) } }
    else if (e.ctrlKey && e.code === 'KeyA' && lib.items.length) pickAll()
    else if (e.key === 'Escape' && pickedSongs().length) unpick()
    else if (e.ctrlKey || e.altKey) return
    else if (d && lib.items.length) { if (e.shiftKey && !pickedSongs().length) pickFrom(at); at = clamp(at + d, 0, lib.items.length - 1); if (e.shiftKey) pickTo(at); else unpick(); list.show(at) }
    else if (e.shiftKey) return
    else if (e.key === 'Enter' && lib.items[at]) { const l = amongPicked(lib.items[at]); if (l.length) player.play(l); else act(lib.items, at) }
    else return
    e.preventDefault()
  }
  return {
    fresh, size, skin: draw, track: () => list.paint(), learned: () => list.paint(true), marks: () => { list.paint(true); draw() },
    tick: ridge ? () => { const u = $$('.on u', body)[0]; if (u && player.track) u.style.left = `calc(100% - ${slight ? 0 : 44}px - ${(cv!.offsetWidth * (1 - player.t / (player.track.duration || 1))).toFixed(1)}px)` } : undefined,
  }
}
export const ridge = (box: HTMLElement) => songs(box, true)
