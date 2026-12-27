// Search everywhere: one box over whatever's on screen, for songs, albums, artists, playlists, stations, looks, settings and everything a key
// can do. A word that's spelled wrong finds the closest one there is.
import { albumMenu, groupMenu, stationMenu, trackMenu } from './actions'
import { backend } from './backend'
import { $, clamp, el, html, icon, many, type PATHS } from './dom'
import { cover, genreOf, lib, plainly, wordsOf, type Track } from './library'
import { onMenu, type Item, type Menu } from './menu'
import { kind, player } from './player'
import { moves } from './store'

type Does = [say: string, run: () => void]
/** Something that can be found. `does` is for Enter and a click, `also` for Shift with either. */
export interface Hit { name: string; sub?: string; /** Other words it goes by. */ words?: string; img?: string; icon?: keyof typeof PATHS; note?: string; does: Does; also?: Does; menu?(): Menu }
export interface Group { name: string; most: number; all(): Hit[] }
interface Found { hit: Hit; score: number }

// ---- how well something fits
/** How many letters are wrong, missing or swapped. `loose` lets the word stop early, for while it's still being typed. */
export function slips(a: string, b: string, most: number, loose = false): number {
  if (!loose && Math.abs(a.length - b.length) > most) return 99
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + Number(a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1)
    }
    if (Math.min(...row) > most) return 99
    two = one; one = row
  }
  return loose ? Math.min(...one) : one[b.length]
}
/** The closest words there are to one that isn't anywhere. */
function closest(w: string, known: Iterable<string>): string[] {
  const most = w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0
  if (!most) return []
  let best = 99, l: string[] = []
  for (const k of known) {
    if (k.length < 3) continue
    let d = slips(w, k, most)
    // Hardly anyone gets the first letter wrong.
    if (d > most) { d = slips(w, k, most, true) + 0.3; if (d > most + 0.3) continue }
    if (k[0] !== w[0]) d += 0.5
    if (d < best) { best = d; l = [k] } else if (d === best && l.length < 6) l.push(k)
  }
  return l
}
/** How well a name fits, and what else is known about it. Nothing if a word isn't in there at all. Each word may have a few spellings. */
function fit(words: string[][], whole: string, name: string, more: string): number {
  let s = name === whole ? 60 : name.startsWith(whole) ? 30 : 0
  for (const any of words) {
    let best = 0
    for (const w of any) {
      const i = name.indexOf(w), k = i < 0 ? more.indexOf(w) : -1
      if (i >= 0) best = Math.max(best, i === 0 || name[i - 1] === ' ' ? 12 : 5)
      else if (k >= 0) best = Math.max(best, k === 0 || /\s/.test(more[k - 1]) ? 4 : 2)
    }
    if (!best) return 0
    s += best
  }
  // Of two that fit, the shorter name has less in it that wasn't asked for.
  return s - Math.min(4, name.length / 20)
}

/** What makes some songs likelier to be the one that's meant. */
const liked = (t: Track) => Math.min(3, Math.log10(1 + t.plays) * 1.5) + Number(t.love)

export function everywhere(o: { groups: Group[]; /** Brings the songs on screen, whatever they've been narrowed to. */ show(): void }) {
  let box: HTMLDialogElement | null = null
  // Every word there is, worked out again only once the collection has changed.
  let of: Track[] | null = null, known = new Set<string>(), hay = ''
  const learn = () => {
    if (of === lib.all) return
    of = lib.all; known = new Set()
    for (const t of of) for (const w of wordsOf(t).split(/[\s/&,()[\]-]+/)) if (w) known.add(w)
    hay = [...known].join(' ')
  }
  const show = (f: () => void) => () => { o.show(); f() }

  /** Songs, and what they belong to. */
  function songs(words: string[][], whole: string, said: string): { name: string; list: Found[]; most: number; all?: Hit }[] {
    const s: Found[] = []
    for (const t of lib.all) {
      const all = wordsOf(t)
      if (!words.every((any) => any.some((w) => all.includes(w)))) continue
      const n = fit(words, whole, plainly(t.title), all)
      if (n) s.push({ hit: null as unknown as Hit, score: n + liked(t) }), (s.at(-1) as Found & { t: Track }).t = t
    }
    s.sort((a, b) => b.score - a.score)
    for (const x of s.slice(0, 6) as (Found & { t: Track })[]) {
      const { t } = x
      x.hit = { name: t.title, sub: `${t.artist}, ${t.album.title}`, img: cover(t.album), does: ['Play', () => player.cut([t])], also: ['Play next', () => player.nextUp(t)], menu: () => trackMenu(t, () => player.cut([t])) }
    }
    const best = (l: Found[]) => l.filter((x) => x.score > 0).sort((a, b) => b.score - a.score)
    const albums = best(lib.albums.map((a) => ({ hit: { name: a.title, sub: [a.artist, a.year || ''].filter(Boolean).join(', '), img: cover(a), does: ['Play', () => player.play(a.tracks)], also: ['Show', show(() => lib.only('album', a))], menu: () => albumMenu(a) }, score: fit(words, whole, plainly(a.title), `${plainly(a.artist)} ${a.year || ''} ${plainly(a.genre)}`) })))
    const by = (name: (t: Track) => string, k: 'artist' | 'genre', pic: keyof typeof PATHS): Found[] => {
      const m = new Map<string, Track[]>()
      for (const t of lib.all) { const n = name(t); let l = m.get(n); if (!l) m.set(n, (l = [])); l.push(t) }
      return best([...m].map(([n, l]) => { const go = show(() => lib.only(k, n)); return { hit: { name: n, sub: many(l.length, 'song'), icon: pic, does: ['Show', go], also: ['Play', () => player.play(l)], menu: () => groupMenu(n, l, go) }, score: fit(words, whole, plainly(n), '') } }))
    }
    return [
      { name: 'Songs', list: s, most: 6, ...(s.length > 6 && { all: { name: `Show all ${s.length.toLocaleString()} songs`, icon: 'find', does: ['Show', show(() => { lib.pick = {}; lib.find(said) })] } satisfies Hit }) },
      { name: 'Albums', list: albums, most: 4 }, { name: 'Artists', list: by((t) => t.artist, 'artist', 'user'), most: 3 }, { name: 'Genres', list: by(genreOf, 'genre', 'albums'), most: 2 },
    ]
  }

  function find(q: string): { name: string; hits: Hit[] }[] {
    const whole = plainly(q).trim(), typed = whole.split(/\s+/).filter(Boolean)
    if (!typed.length) return start()
    learn()
    const rest = o.groups.map((g) => ({ g, l: g.all().map((hit) => ({ hit, name: plainly(hit.name), more: plainly(`${hit.sub ?? ''} ${hit.words ?? ''} ${g.name}`) })) }))
    const others = new Set(rest.flatMap(({ l }) => l.flatMap((x) => `${x.name} ${x.more}`.split(/\s+/)))), there = [...others].join(' ')
    const words = typed.map((w) => (hay.includes(w) || there.includes(w) ? [w] : [w, ...closest(w, known), ...closest(w, others)]))
    const mended = words.some((l) => l.length > 1), said = mended ? words.map((l) => l[1] ?? l[0]).join(' ') : whole
    const l: { name: string; list: Found[]; most: number; all?: Hit }[] = [
      ...songs(words, said, said),
      ...rest.map(({ g, l }) => ({ name: g.name, most: g.most, list: l.map((x) => ({ hit: x.hit, score: fit(words, said, x.name, x.more) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score) })),
    ].filter((x) => x.list.length)
    // The kind with the best find comes first.
    return l.sort((a, b) => b.list[0].score - a.list[0].score).map((x) => ({ name: x.name, hits: [...x.list.slice(0, x.most).map((y) => y.hit), ...(x.all ? [x.all] : [])] }))
  }
  /** Before anything's typed: what you've been listening to, and the ways everything can be laid out. */
  function start(): { name: string; hits: Hit[] }[] {
    const recent = lib.albums.map((a) => ({ a, at: a.tracks.reduce((n, t) => Math.max(n, t.played || 0), 0) })).filter((x) => x.at).sort((x, y) => y.at - x.at).slice(0, 5)
    const kept = player.kept.slice(0, 3)
    return [
      { name: 'Played lately', hits: recent.map(({ a }): Hit => ({ name: a.title, sub: a.artist, img: cover(a), does: ['Play', () => player.play(a.tracks)], also: ['Show', show(() => lib.only('album', a))], menu: () => albumMenu(a) })) },
      { name: 'Stations', hits: kept.map(stationHit) },
      ...o.groups.filter((g) => g.name === 'Arrangements').map((g) => ({ name: g.name, hits: g.all() })),
    ].filter((g) => g.hits.length)
  }

  /** A name with the letters that were typed lit up. */
  const lit = (name: string, words: string[]) => {
    const n = plainly(name), at = n.length === name.length ? words.map((w) => [n.indexOf(w), w.length]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0]) : []
    const out: unknown[] = []; let p = 0
    for (const [i, len] of at) { if (i < p) continue; out.push(name.slice(p, i), html`<i>${name.slice(i, i + len)}</i>`); p = i + len }
    return html`${[...out, name.slice(p)].map((x) => html`${x as string}`)}`
  }

  return function open() {
    if (box) return $<HTMLInputElement>('input', box).select()
    const d = (box = el<HTMLDialogElement>`<dialog class="every" aria-label="Search"><label class="look">${icon.find}<input type="search" placeholder="Search everything" aria-label="Search everything" role="combobox" aria-expanded="true" aria-controls="every-list" spellcheck="false" maxlength="80"></label><div class="all" id="every-list" role="listbox"></div><footer></footer></dialog>`)
    const q = $<HTMLInputElement>('input', d), all = $('.all', d), foot = $('footer', d)
    let hits: Hit[] = [], rows: HTMLElement[] = [], at = 0, going = false

    const shut = (then?: () => void) => {
      if (going) return
      going = true
      const end = () => { d.close(); d.remove(); box = null; then?.() }
      if (!moves()) return end()
      d.animate([{}, { opacity: 0, translate: '0 -8px' }], { duration: 90, fill: 'forwards' })
      setTimeout(end, 80)
    }
    /** Whatever's picked from a menu may open something of its own, so the box makes way first. */
    const away = (l: Item[]): Item[] => l.map((i) => (i === '-' || 'stars' in i ? i : 'more' in i ? { ...i, more: () => away(i.more()) } : { ...i, run: () => shut(() => i.run()) }))
    const run = (h: Hit | undefined, other = false) => { const f = other ? h?.also : h?.does; if (f) shut(f[1]) }
    const mark = (i: number, look = true) => {
      rows[at]?.classList.remove('at'); rows[at]?.setAttribute('aria-selected', 'false')
      at = clamp(i, 0, Math.max(0, rows.length - 1))
      const r = rows[at], h = hits[at]
      r?.classList.add('at'); r?.setAttribute('aria-selected', 'true')
      if (r) q.setAttribute('aria-activedescendant', r.id); else q.removeAttribute('aria-activedescendant')
      // The first one brings its heading along.
      if (look) if (at === 0) all.scrollTop = 0; else r?.scrollIntoView({ block: 'nearest' })
      foot.replaceChildren(...(h ? [el`<span><kbd>Enter</kbd>${h.does[0]}</span>`, ...(h.also ? [el`<span><kbd>Shift Enter</kbd>${h.also[0]}</span>`] : []), ...(h.menu ? [el`<span><kbd>Right-click</kbd>More</span>`] : [])] : []))
    }
    const draw = () => {
      const l = find(q.value), words = plainly(q.value).split(/\s+/).filter(Boolean)
      hits = l.flatMap((g) => g.hits); rows = []
      all.replaceChildren(...l.flatMap((g) => [el`<h3>${g.name}</h3>`, ...g.hits.map((h) => {
        const i = rows.length, r = el`<div class="hit-r" id="every-${i}" role="option" aria-selected="false">${h.img ? html`<img alt="" src="${h.img}">` : html`<u>${icon[h.icon ?? 'find']}</u>`}<span><b>${lit(h.name, words)}</b>${h.sub && html`<small>${h.sub}</small>`}</span>${h.note && html`<em>${h.note}</em>`}</div>`
        r.onclick = (e) => run(h, e.shiftKey)
        // Only when the mouse itself moves, not when the list moves under it.
        r.onpointermove = () => { if (at !== i) mark(i, false) }
        if (h.menu) onMenu(r, () => { mark(i, false); const m = h.menu!(); return { ...m, items: away(m.items) } })
        rows.push(r)
        return r
      })]), ...(l.length ? [] : [el`<p class="none">${q.value.trim() ? 'Nothing by that name.' : 'Type to search.'}</p>`]))
      at = 0; mark(0)
    }
    let typing = 0
    q.oninput = () => { clearTimeout(typing); typing = window.setTimeout(draw, lib.all.length > 5000 ? 90 : 0) }
    d.onkeydown = (e) => {
      // The mouse's menu takes the keys while it's open.
      if ((e.target as Element).closest('.menu')) return
      const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[e.key]
      if (e.ctrlKey && e.code === 'KeyF') q.select()
      else if (e.key === 'Tab') mark(at + (e.shiftKey ? -1 : 1))
      else if (by) mark(at + by)
      else if (e.key === 'Enter') { if (typing) { clearTimeout(typing); typing = 0; const was = at; if (was === 0) draw() } run(hits[at], e.shiftKey) }
      else return
      e.preventDefault()
    }
    d.addEventListener('cancel', (e) => { e.preventDefault(); if (q.value) { q.value = ''; draw() } else shut() })
    d.addEventListener('pointerdown', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut() } })
    document.body.append(d)
    d.showModal(); q.focus(); draw()
    if (moves()) d.animate([{ opacity: 0, translate: '0 -14px', scale: '.98' }, {}], { duration: 170, easing: 'cubic-bezier(.2, 0, .1, 1)' })
  }
}
export const stationHit = (s: (typeof player.kept)[0]): Hit => ({ name: s.name, sub: kind(s), icon: 'radio', ...(s.cover && { img: backend.cover(s.cover, 128) }), words: s.tags, does: ['Play', () => player.tune(s)], menu: () => stationMenu(s) })
