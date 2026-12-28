// History: what's been heard, as a lunar calendar. Every day is a moon, and how much of it is lit is how long there was music.
import { albumMenu, awayMenu, newList, pickMenu, tap, trackMenu } from '../actions'
import { backend, type Day, type Listen, type Tally, type Top } from '../backend'
import { $, $$, clamp, el, fit, html, icon, long, many, rows, tell } from '../dom'
import { lib, type Track } from '../library'
import { onMenu, openMenu, type Item, type Menu } from '../menu'
import { changed, setOptions, store } from '../store'
import { ink } from '../theme'
import type { View } from './view'

type Tab = 'songs' | 'artists' | 'albums' | 'time'
/** A stretch of days. The last one isn't part of it. */
interface Span { from: string; to: string; say: string }
const two = (n: number) => String(n).padStart(2, '0'), key = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const at = (y: number, m: number, d = 1) => new Date(y, m, d), day = (s: string) => { const [y, m, d] = s.split('-').map(Number); return at(y, m - 1, d) }
const hour = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }), clock = (s: number) => new Date(s * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
/** The numbers along the top, and one row at least. */
const TOP = 22, ROW = 17

/** A moon with this much of it lit, from nought to one. */
function moon(c: CanvasRenderingContext2D, x: number, y: number, r: number, lit: number) {
  c.fillStyle = ink('moon-dark'); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill()
  if (!lit) return
  // Where the light ends is half an ellipse. It bends one way for a crescent, and the other past half.
  const k = r * (1 - 2 * lit)
  c.fillStyle = ink('moon')
  if (lit === 1) { c.shadowColor = ink('moon-glow'); c.shadowBlur = r * 1.3 }
  c.beginPath(); c.arc(x, y, r, -Math.PI / 2, Math.PI / 2); c.ellipse(x, y, Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, k > 0); c.fill()
  c.shadowBlur = 0
}

export function history(box: HTMLElement): View {
  box.append(
    el`<div class="tl"><button class="span" aria-haspopup="menu"><b></b><i></i></button><div class="chips"></div><span class="full"></span><button class="mk off" title="Save these songs as a playlist">${icon.add}<span>Playlist</span></button></div>`,
    el`<div class="cal"><div class="ms"></div><div class="sky"><canvas></canvas><button class="cur"></button></div></div>`,
    el`<div class="sum"><div class="dial"><canvas></canvas><p><b></b><small></small></p></div><dl></dl><div class="src"></div></div>`,
    el`<div class="most"><div class="seg" role="group" aria-label="What to list">${[['songs', 'Songs'], ['artists', 'Artists'], ['albums', 'Albums'], ['time', 'Timeline']].map(([k, say]) => html`<button data-t="${k}">${say}</button>`)}</div><div class="ls" tabindex="0" role="listbox"></div></div>`,
    el`<p class="none">Nothing yet. Tonight’s moon fills up as you listen.</p>`,
  )
  const span = $('.span', box), chips = $('.chips', box), full = $('.full', box), mk = $<HTMLButtonElement>('.mk', box), months = $('.ms', box), sky = $('.sky', box), cv = $<HTMLCanvasElement>('canvas', sky), cur = $<HTMLButtonElement>('.cur', sky), dial = $<HTMLCanvasElement>('.dial canvas', box), none = $('.none', box), list = $('.ls', box)
  let days = new Map<string, Day>(), first = '', whole = 7200, view: 'last' | 'all' | number = 'last', pick: Span | null = null, tab: Tab = 'songs', sum: Tally | null = null
  let log: Listen[] = [], more = false, busy = false, asked = 0, me = 0, n = 12, px = 20, py = 24, spot = ''

  // ---- which days
  const now = () => new Date(), tomorrow = () => { const t = now(); return key(at(t.getFullYear(), t.getMonth(), t.getDate() + 1)) }
  /** The months on show, the first of each. */
  const shown = (): Date[] => { const t = now(), [y, m] = typeof view === 'number' ? [view, 0] : [t.getFullYear(), t.getMonth() - 11]; return Array.from({ length: 12 }, (_, i) => at(y, m + i)).slice(12 - n) }
  const all = (): Span => { const t = now(); return typeof view === 'number' ? { from: `${view}-01-01`, to: `${view + 1}-01-01`, say: String(view) } : view === 'all' ? { from: '1970-01-01', to: tomorrow(), say: 'All time' } : { from: key(at(t.getFullYear(), t.getMonth() - 11)), to: tomorrow(), say: 'Last 12 months' } }
  const month = (d: Date): Span => ({ from: key(d), to: key(at(d.getFullYear(), d.getMonth() + 1)), say: d.toLocaleDateString([], { month: 'long', year: 'numeric' }) })
  const one = (s: string): Span => { const d = day(s); return { from: s, to: key(at(d.getFullYear(), d.getMonth(), d.getDate() + 1)), say: d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', ...(d.getFullYear() !== now().getFullYear() && { year: 'numeric' }) }) } }
  const span1 = () => pick ?? all(), single = () => !!pick && one(pick.from).to === pick.to
  const heard = (s: string) => { const d = days.get(s); return d && d.secs >= 60 ? `${long(d.secs)}, ${many(d.plays, 'play')}` : 'nothing' }

  // ---- drawing. Only when something's changed
  const draw = () => {
    if (!cv.offsetWidth) return
    const [c, w] = fit(cv), today = key(now()), r = Math.min(px, py) * 0.42, l = shown()
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = "500 15px 'Saira Semi Condensed', sans-serif"; c.fillStyle = ink('dim')
    for (let i = 1; i <= 31; i++) if (px >= 21 || i === 1 || i % 5 === 0) c.fillText(String(i), (i - 0.5) * px, TOP / 2)
    l.forEach((m, k) => {
      const y = TOP + (k + 0.5) * py, mine = month(m)
      if (pick?.from === mine.from && pick.to === mine.to) { c.fillStyle = ink('hover-strong'); c.fillRect(0, TOP + k * py + 1, w, py - 2) }
      for (let i = 1, end = at(m.getFullYear(), m.getMonth() + 1, 0).getDate(); i <= end; i++) {
        const s = `${m.getFullYear()}-${two(m.getMonth() + 1)}-${two(i)}`, x = (i - 0.5) * px, d = days.get(s)
        // Days before any of this was written down, and days still to come, are only a dot.
        if (!first || s < first || s > today) { c.fillStyle = ink('moon-dark'); c.beginPath(); c.arc(x, y, Math.max(1.5, r * 0.18), 0, 7); c.fill() } else moon(c, x, y, r, d ? clamp(0.08 + (d.secs / whole) * 0.92, 0, 1) : 0)
        if (s === today) { c.strokeStyle = ink('spark'); c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + 2.5, 0, 7); c.stroke() }
        if (single() && pick!.from === s) { c.strokeStyle = ink('text'); c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + (s === today ? 5.5 : 3), 0, 7); c.stroke() }
      }
    })
  }
  /** The hours of the day, all the way round, with midnight at the top. */
  const ring = () => {
    if (!dial.offsetWidth || !sum) return
    const [c, w, h] = fit(dial), R = Math.min(w / 2 - 34, h / 2 - 20), r0 = R * 0.68, most = Math.max(1, ...sum.hours), X = w / 2, Y = h / 2, arc = (i: number, a: number, b: number) => { const s = (i / 24) * Math.PI * 2 - Math.PI / 2 - Math.PI / 24 + 0.025, e = s + Math.PI / 12 - 0.05; c.beginPath(); c.arc(X, Y, b, s, e); c.arc(X, Y, a, e, s, true); c.fill() }
    sum.hours.forEach((v, i) => { c.fillStyle = ink('hour-off'); arc(i, r0, R); if (v) { c.fillStyle = ink('hour'); arc(i, r0, r0 + Math.max(2.5, (R - r0) * (v / most))) } })
    c.fillStyle = ink('dim'); c.font = "500 15px 'Saira Semi Condensed', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(hour(0), X, Y - R - 11); c.fillText(hour(12), X, Y + R + 11); c.textAlign = 'left'; c.fillText(hour(6), X + R + 5, Y); c.textAlign = 'right'; c.fillText(hour(18), X - R - 5, Y)
  }

  // ---- what's listed
  type Line = { sep: string } | { l: Listen } | { t: Top; i: number }
  let lines: Line[] = []
  const songs = () => (sum?.songs ?? []).flatMap((t) => (t.id !== null && lib.byId.get(t.id)) || [])
  const albumOf = (t: Top) => lib.albums.find((a) => a.id === t.id)
  const byArtist = (name: string) => (t: Track) => t.artist === name
  const drop = (l: Listen): Item => ({ say: 'Remove from history', icon: 'close', run: () => void backend.forget(l.id).then(() => load(true), (e) => tell(`Couldn’t do that: ${e}.`)) })
  const menu = (x: Line): Menu | null => {
    if ('sep' in x) return null
    if ('l' in x) { const t = x.l.track === null ? undefined : lib.byId.get(x.l.track), m = t ? trackMenu(t, () => tapped([t], 0)) : awayMenu(x.l.title, x.l.artist, x.l.source, x.l.cover); return { ...m, items: [...m.items, '-', drop(x.l)] } }
    const t = x.t
    if (tab === 'artists') return lib.all.some(byArtist(t.name)) ? pickMenu('artist', t.name, t.name, byArtist(t.name)) : null
    if (tab === 'albums') { const a = albumOf(t); return a ? albumMenu(a) : null }
    const s = t.id === null ? undefined : lib.byId.get(t.id), l = songs()
    return s ? trackMenu(s, () => tapped(l, l.indexOf(s))) : awayMenu(t.name, t.by, '', t.cover)
  }
  const tapped = (l: Track[], i: number) => tap({ detail: store.prefs.taps } as MouseEvent, l, i)
  const press = (x: Line, e: MouseEvent) => {
    if ('sep' in x) return
    const id = 'l' in x ? x.l.track : tab === 'songs' ? x.t.id : null, s = id === null ? undefined : lib.byId.get(id)
    if ('t' in x && tab === 'artists') { if (lib.all.some(byArtist(x.t.name))) lib.only('artist', x.t.name) }
    else if ('t' in x && tab === 'albums') { const a = albumOf(x.t); if (a) lib.only('album', a) }
    else if (s) { const l = 'l' in x ? [s] : songs(); tap(e, l, l.indexOf(s)) } else { const m = menu(x); if (m) openMenu(m, e.currentTarget as HTMLElement) }
  }
  let cursor = 0
  const view1 = rows(list, {
    h: 50,
    make(i) {
      const x = lines[i]
      if ('sep' in x) return el`<p class="sep"><b>${one(x.sep).say}</b><small>${heard(x.sep)}</small></p>`
      const { cover, ...o } = 'l' in x ? { cover: x.l.cover, u: clock(x.l.at), b: x.l.title, s: [x.l.artist, x.l.source].filter(Boolean).join(', '), n: x.l.done ? '' : x.l.secs < 20 ? 'skipped' : `${long(Math.max(60, x.l.secs))}`, part: 0 } : { cover: x.t.cover, u: String(x.i + 1), b: x.t.name, s: x.t.by || long(x.t.secs), n: many(x.t.plays, 'play'), part: x.t.plays / Math.max(1, (lines[0] as { t: Top }).t.plays) }
      const r = el`<button class="hr ${'l' in x && 'when'} ${'l' in x && !x.l.done && 'part'}" role="option" tabindex="-1" title="${[o.b, o.s].filter(Boolean).join(', ')}" style="--at-n:${o.part.toFixed(3)}"><u>${o.u}</u><img alt="" src="${cover && backend.cover(cover, 128)}" ${!cover && html`hidden`}><span><b>${o.b}</b><small>${o.s}</small></span><em>${o.n}</em></button>`, pic = $<HTMLImageElement>('img', r)
      pic.onerror = () => (pic.hidden = true)
      r.onclick = (e) => { cursor = i; press(x, e); view1.paint() }
      onMenu(r, () => { cursor = i; view1.paint(); return menu(x) })
      return r
    },
    mark(r, i) { r.classList.toggle('at', i === cursor && document.activeElement === list); r.ariaSelected = String(i === cursor) },
    moved: () => { if (tab === 'time' && more && !busy && list.scrollTop + list.clientHeight > lines.length * 50 - 600) void page() },
  })
  list.onfocus = list.onblur = () => view1.paint()
  list.onkeydown = (e) => {
    const step = Math.max(1, Math.floor(list.clientHeight / 50) - 1), by = { ArrowDown: 1, ArrowUp: -1, PageDown: step, PageUp: -step, Home: -1e9, End: 1e9 }[e.key]
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (by) { let to = clamp(cursor + by, 0, Math.max(0, lines.length - 1)); if (lines[to] && 'sep' in lines[to]) to = clamp(to + (by > 0 ? 1 : -1), 0, lines.length - 1); cursor = to; view1.show(cursor) }
    else if (e.key === 'Enter' && lines[cursor]) $('.hr.at', list)?.dispatchEvent(new MouseEvent('click', { detail: store.prefs.taps }))
    else return
    e.preventDefault()
  }
  onMenu(list, (e) => (e.button !== 2 && lines[cursor] ? menu(lines[cursor]) : null))
  /** Listens under a line for each day, unless it's only the one. */
  const dated = (): Line[] => { let was = ''; return log.flatMap((l): Line[] => { const d = key(new Date(l.at * 1000)); if (single() || d === was) return [{ l }]; was = d; return [{ sep: d }, { l }] }) }
  const fill = (keep = false) => {
    for (const b of $$('[data-t]', box)) b.ariaPressed = String(b.dataset.t === tab)
    const y = list.scrollTop, l = tab === 'time' ? dated() : (sum?.[tab] ?? []).map((t, i) => ({ t, i }))
    lines = l; cursor = clamp(keep ? cursor : 0, 0, Math.max(0, l.length - 1))
    list.classList.toggle('dated', tab === 'time')
    view1.set(l.length)
    list.scrollTop = keep ? y : 0; view1.paint()
    if (!l.length && sum) $('.long', list).append(el`<p class="none">${tab === 'time' && busy ? 'Looking…' : 'Nothing was heard.'}</p>`)
  }
  async function page(fresh = false) {
    const turn = me, s = span1()
    busy = true
    const l = await backend.listens(s.from, s.to, fresh ? 0 : log.length).catch(() => [])
    if (turn !== me) return
    busy = false; more = l.length === 200
    log = fresh ? l : [...log, ...l]
    fill(!fresh || list.scrollTop > 0)
  }

  // ---- the words
  const say = () => {
    const s = all(), t = sum
    $('b', span).textContent = s.say
    chips.replaceChildren(...(pick ? [(() => { const b = el`<button aria-label="Stop showing only ${pick.say}">${pick.say} ×</button>`; b.onclick = () => choose(null); return b })()] : []), ...(store.options.history ? [] : [(() => { const b = el`<button>History is off. Turn on</button>`; b.onclick = () => void setOptions({ history: true }); return b })()]))
    full.textContent = first ? `Full moon: ${Math.round(whole / 3600)} h` : ''
    mk.disabled = !songs().length
    months.replaceChildren(...shown().map((m, i) => { const x = month(m), b = el`<button title="${x.say}" aria-pressed="${String(pick?.from === x.from && pick.to === x.to)}">${m.toLocaleDateString([], { month: 'short' })}${(!i || !m.getMonth()) && html` <small>’${two(m.getFullYear() % 100)}</small>`}</button>`; b.onclick = () => choose(b.ariaPressed === 'true' ? null : x); return b }))
    none.hidden = days.size > 0
    box.classList.toggle('void', !days.size)
    if (!t) return
    $('.dial b', box).textContent = t.secs < 3600 ? `${Math.round(t.secs / 60)} min` : `${Math.floor(t.secs / 3600).toLocaleString()} h`; $('.dial small', box).textContent = t.secs < 3600 || t.secs >= 360000 ? '' : `${Math.round((t.secs % 3600) / 60)} min`
    const on = [...days.values()].filter((d) => d.day >= span1().from && d.day < span1().to && d.secs >= 60).length
    $('dl', box).innerHTML = html`${[['Plays', t.plays.toLocaleString()], ['New songs', t.fresh.toLocaleString()], ['Skips', t.skips.toLocaleString()], ...(single() ? [] : [['Days', on.toLocaleString()], ['Daily average', on ? long(t.secs / on) : '']])].map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}`.html
    // Where it came from, if it wasn't all your own.
    $('.src', box).innerHTML = t.sources.length > 1 ? html`${t.sources.slice(0, 5).map(([k, v]) => html`<p title="${k || 'Your music'}, ${long(v)}"><i style="width:${((v / t.secs) * 100).toFixed(1)}%"></i><span>${k || 'Your music'}</span><small>${long(v)}</small></p>`)}`.html : ''
  }
  const place = (s: string) => {
    const l = shown(), d = day(s), k = l.findIndex((m) => m.getFullYear() === d.getFullYear() && m.getMonth() === d.getMonth())
    cur.hidden = k < 0
    if (k < 0) return
    spot = s
    const who = one(s).say, what = s > key(now()) ? '' : first && s >= first ? heard(s) : ''
    cur.style.cssText = `left:${(d.getDate() - 1) * px}px;top:${TOP + k * py}px;width:${px}px;height:${py}px`
    cur.title = what ? `${who}: ${what}` : who; cur.ariaLabel = cur.title; cur.ariaPressed = String(single() && pick!.from === s)
  }
  const choose = (s: Span | null) => { pick = s; log = []; list.scrollTop = 0; if (tab === 'time') busy = true; say(); draw(); if (s) place(s.from); void sums() }

  // ---- asking
  async function sums() {
    const turn = ++me, s = span1()
    const t = await backend.tally(s.from, s.to).catch(() => null)
    if (turn !== me || !t) return
    const same = JSON.stringify(t) === JSON.stringify(sum)
    sum = t
    if (tab === 'time') { if (!log.length || !list.scrollTop) void page(true) } else if (!same) fill(list.scrollTop > 0)
    if (!same || tab === 'time') { say(); ring() }
  }
  async function load(force = false) {
    if (!box.offsetWidth || (!force && performance.now() - asked < 1500)) return
    asked = performance.now()
    const l = await backend.days().catch(() => null)
    if (!l) return
    const was = JSON.stringify([...days.values()])
    if (!force && days.size && was === JSON.stringify(l)) return
    days = new Map(l.map((d) => [d.day, d])); first = l[0]?.day ?? ''
    // A full moon is one of your longer days: nine in ten are shorter.
    const long1 = l.map((d) => d.secs).filter((v) => v > 600).sort((a, b) => a - b)
    whole = clamp(Math.ceil((long1[Math.floor(long1.length * 0.9)] ?? 0) / 3600), 2, 10) * 3600
    say(); draw(); place(spot || key(now()))
    await sums()
  }

  // ---- doing
  span.onclick = () => {
    const t = now().getFullYear(), from = first ? day(first).getFullYear() : t, to = (v: typeof view) => () => { view = v; pick = null; spot = ''; choose(null); place(typeof v === 'number' ? `${v}-01-01` : key(now())) }
    openMenu({ items: [{ say: 'Last 12 months', on: view === 'last', run: to('last') }, { say: 'All time', on: view === 'all', run: to('all') }, '-', ...Array.from({ length: t - from + 1 }, (_, i): Item => ({ say: String(t - i), on: view === t - i, run: to(t - i) }))] }, span)
  }
  mk.onclick = () => void newList(songs(), span1().say)
  cv.onpointermove = (e) => { const b = cv.getBoundingClientRect(), k = cv.offsetWidth / b.width, x = Math.floor(((e.clientX - b.left) * k) / px), y = Math.floor(((e.clientY - b.top) * k - TOP) / py), m = shown()[y]; if (m && x >= 0 && x < at(m.getFullYear(), m.getMonth() + 1, 0).getDate()) place(key(at(m.getFullYear(), m.getMonth(), x + 1))) }
  cur.onclick = () => { if (!first || spot < first || spot > key(now())) return; choose(cur.ariaPressed === 'true' ? null : one(spot)); place(spot) }
  cur.onkeydown = (e) => {
    const d = day(spot), by = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key]
    if (e.key === 'Escape' && pick) { e.preventDefault(); return choose(null) }
    if (!by || e.ctrlKey || e.altKey || e.shiftKey) return
    e.preventDefault()
    const m = at(d.getFullYear(), d.getMonth() + by[0]), to = by[0] ? at(m.getFullYear(), m.getMonth(), Math.min(d.getDate(), at(m.getFullYear(), m.getMonth() + 1, 0).getDate())) : at(d.getFullYear(), d.getMonth(), d.getDate() + by[1]), l = shown()
    if (to >= l[0] && to < at(l.at(-1)!.getFullYear(), l.at(-1)!.getMonth() + 1)) place(key(to))
  }
  for (const b of $$('[data-t]', box)) b.onclick = () => { tab = b.dataset.t as Tab; log = []; busy = tab === 'time'; fill(); if (busy) void page(true) }
  onMenu(cv, () => null)
  onMenu(cur, () => { const s = one(spot), l = days.has(spot); return { title: s.say, items: [{ say: 'Show this day', off: !l, run: () => choose(s) }, { say: 'Show this month', run: () => choose(month(at(day(spot).getFullYear(), day(spot).getMonth()))) }] } })
  changed.add((kind, k) => { if (kind === 'options' && k === 'history' && box.offsetWidth) say() })
  forgot.add(() => { days = new Map(); first = ''; pick = null; log = []; sum = null; void load(true).then(() => { say(); draw(); fill() }) })

  const size = () => {
    const w = box.offsetWidth, h = box.offsetHeight
    if (!w) return
    const thin = w < 820, side = thin ? 0 : clamp(Math.round(w * 0.36), 290, 460), wide = w - side - 20 - 62, bar = 46
    px = wide / 31
    // The calendar gives way first, then the hours, then the list.
    const room = h - bar - TOP - 14, tall = Math.min(44, Math.max(px * 1.5, ROW + 2)), fits = (rest: number) => Math.min(tall, (room - rest) / 12)
    let mode = ''
    py = fits(thin ? 340 : 206)
    if (py < ROW) { mode = 'flat'; py = fits(thin ? 150 : 0) }
    if (py < ROW && thin) { mode = 'flat bare'; py = fits(0) }
    n = py < ROW ? clamp(Math.floor(room / ROW), 1, 12) : 12
    if (py < ROW) py = Math.min(tall, room / n)
    box.className = `in k-history ${thin ? 'thin' : ''} ${mode} ${w < 520 ? 'slight' : ''}`
    box.style.setProperty('--at-side', `${side}px`); box.style.setProperty('--at-py', `${py}px`); box.style.setProperty('--at-top', `${TOP}px`)
    cv.style.height = `${Math.ceil(TOP + py * n + 4)}px`
    say(); draw(); place(spot || key(now())); ring(); view1.paint()
    if (!asked) void load(true)
  }
  return { size, skin() { draw(); ring() }, fresh() { fill(true) }, track: () => void load(), tick() { if (performance.now() - asked > 30000) void load() } }
}
/** Told when the whole history's been cleared. */
export const forgot = new Set<() => void>()
