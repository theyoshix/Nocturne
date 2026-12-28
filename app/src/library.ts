// The whole collection as one list, with one sort, one search and one set of filters. Every pane reads and changes this same list, which
// is why picking something in one of them changes all the others.
import { backend, type Learned, type RawAlbum, type RawList, type RawTrack, type Shelf } from './backend'
import { clamp, long, many, tell, time } from './dom'
import { fits, fromRaw, READY, type List, type Smart } from './smart'

export type Album = RawAlbum & { tracks: Track[] }
export type Track = Omit<RawTrack, 'album'> & { album: Album }
export type SortKey = 'title' | 'artist' | 'album' | 'genre' | 'year' | 'bpm' | 'key' | 'energy' | 'range' | 'plays' | 'length' | 'added' | 'rating' | 'played' | 'skips' | 'month'
export type Pick = 'list' | 'genre' | 'artist' | 'album' | 'year' | 'bpm'
export interface Column { k: SortKey; name: string; num?: boolean; get(t: Track): string | number; bin(t: Track): string | number; short?(b: string | number): string; full?(b: string | number): string }

let front = /^(the|a|an) /i
/** Leaves some words out at the start of names when sorting. Takes them as they're typed: "the, a, an". */
export function ignoreWords(typed: string) { const l = typed.split(/[,\s]+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); front = l.length ? new RegExp(`^(${l.join('|')}) `, 'i') : /^$/ }
const word = (s: string) => s.replace(front, '')
const letter = (s: string) => { const c = (word(s)[0] ?? '#').normalize('NFD')[0].toUpperCase(); return /\p{L}/u.test(c) ? c : '#' }
export const genreOf = (t: Track) => t.genre || 'No genre'
/** How a name's compared when searching: small letters, no accents, plain quotes. */
export const plainly = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase()
const said = new WeakMap<Track, string>()
/** Everything a song can be found by. Songs are new objects whenever they've changed, so it's worked out once. */
export const wordsOf = (t: Track) => { let s = said.get(t); if (s === undefined) said.set(t, (s = plainly(`${t.title}\n${t.artist}\n${t.album.title}\n${t.album.artist}\n${t.genre}\n${t.year || t.album.year || ''}`))); return s }
/** What nobody knows about something that isn't a song in the library, such as a station or an episode. */
export const BLANK = { no: 0, disc: 0, duration: 0, genre: '', year: 0, bpm: 0, plays: 0, played: 0, added: 0, format: '', rate: 0, bits: 0, kbps: 0, rating: 0, love: false, skips: 0, level: true, month: 0, key: -1, energy: 0, range: 0, flaw: 0, edge: 0 }

const KEYS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B', 'C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']
export const keyName = (k: number) => (KEYS[k] ? `${KEYS[k]} ${k < 12 ? 'major' : 'minor'}` : '')
export const keyNames = KEYS.map((_, k) => keyName(k))
/** Where a key is on the circle of fifths. A minor key shares its place with the major key that has the same notes. */
export const fifth = (k: number) => ((k < 12 ? k : k - 9) * 7) % 12
/** Whether two keys go together: the same notes, or all but one of them. */
export const suits = (a: number, b: number) => { if (a < 0 || b < 0) return false; const d = Math.abs(fifth(a) - fifth(b)); return d === 0 || ((d === 1 || d === 11) && a < 12 === b < 12) }

const DAY = 86400, ago = (s: number) => { if (!s) return 'Never'; const d = (Date.now() / 1000 - s) / DAY; return d < 1 ? 'Today' : d < 7 ? 'This week' : d < 31 ? 'This month' : new Date(s * 1000).getFullYear() }
/** What songs can be sorted by. `bin` gathers them into chapters. */
export const COLUMNS: Column[] = [
  { k: 'title', name: 'Title', get: (t) => word(t.title), bin: (t) => letter(t.title) },
  { k: 'artist', name: 'Artist', get: (t) => word(t.artist), bin: (t) => t.artist, short: (b) => letter(String(b)) },
  { k: 'album', name: 'Album', get: (t) => word(t.album.title), bin: (t) => letter(t.album.title) },
  { k: 'genre', name: 'Genre', get: genreOf, bin: genreOf },
  { k: 'year', name: 'Year', num: true, get: (t) => t.year, bin: (t) => t.year, short: (b) => (b ? String(b) : '?'), full: (b) => (b ? String(b) : 'No year') },
  { k: 'bpm', name: 'Tempo', num: true, get: (t) => t.bpm, bin: (t) => Math.floor(t.bpm / 5) * 5, short: (b) => (b ? String(b) : '?'), full: (b) => (b ? `${b} to ${Number(b) + 4} bpm` : 'No tempo') },
  // Keys next to each other on the circle of fifths go well together, so that's the order they're in.
  { k: 'key', name: 'Key', num: true, get: (t) => (t.key < 0 ? -1 : fifth(t.key) * 2 + Number(t.key < 12)), bin: (t) => t.key, short: (b) => (KEYS[Number(b)] ? `${KEYS[Number(b)]}${Number(b) > 11 ? 'm' : ''}` : '?'), full: (b) => keyName(Number(b)) || 'No key' },
  { k: 'energy', name: 'Energy', num: true, get: (t) => t.energy, bin: (t) => (t.energy ? Math.min(90, Math.floor(t.energy / 10) * 10) : -1), short: (b) => (Number(b) < 0 ? '?' : String(b)), full: (b) => (Number(b) < 0 ? 'Not analyzed' : `Energy ${b} to ${b === 90 ? 100 : Number(b) + 9}`) },
  { k: 'range', name: 'Dynamics', num: true, get: (t) => t.range, bin: (t) => t.range, short: (b) => (b ? `DR${b}` : '?'), full: (b) => (b ? `Dynamic range ${b}` : 'Not analyzed') },
  { k: 'plays', name: 'Plays', num: true, get: (t) => t.plays, bin: (t) => (t.plays < 10 ? t.plays : Math.floor(t.plays / 10) * 10), full: (b) => (b === 0 ? 'Never played' : Number(b) < 10 ? many(Number(b), 'play') : `${b} to ${Number(b) + 9} plays`) },
  { k: 'length', name: 'Length', num: true, get: (t) => t.duration, bin: (t) => (t.duration < 600 ? Math.floor(t.duration / 30) * 30 : Math.floor(t.duration / 600) * 600), short: (b) => time(Number(b)), full: (b) => `${time(Number(b))} and up` },
  { k: 'added', name: 'Added', num: true, get: (t) => t.added, bin: (t) => ago(t.added) },
  { k: 'rating', name: 'Stars', num: true, get: (t) => t.rating + Number(t.love) / 2, bin: (t) => t.rating, short: (b) => (b ? `${b}★` : '–'), full: (b) => (b ? many(Number(b), 'star') : 'No stars') },
  { k: 'played', name: 'Last played', num: true, get: (t) => t.played || 0, bin: (t) => ago(t.played || 0) },
  { k: 'month', name: 'Plays, 30 days', num: true, get: (t) => t.month, bin: (t) => t.month, full: (b) => (b ? many(Number(b), 'play') : 'Not lately') },
  { k: 'skips', name: 'Skips', num: true, get: (t) => t.skips, bin: (t) => t.skips, full: (b) => (b ? many(Number(b), 'skip') : 'Never skipped') },
]
/** Big ones first, the first time you ask. */
const DOWN: SortKey[] = ['plays', 'added', 'rating', 'played', 'skips', 'month', 'energy', 'range']
export const column = (k: SortKey) => COLUMNS.find((c) => c.k === k)!
/** What a column says for a song. */
export function value(t: Track, k: SortKey): string {
  switch (k) {
    case 'title': return t.title
    case 'artist': return t.artist
    case 'album': return t.album.title
    case 'genre': return t.genre
    case 'year': return t.year ? String(t.year) : ''
    case 'bpm': return t.bpm ? `${t.bpm} bpm` : ''
    case 'key': return keyName(t.key)
    case 'energy': return t.energy ? String(t.energy) : ''
    case 'range': return t.range ? `DR${t.range}` : ''
    case 'plays': return t.plays ? many(t.plays, 'play') : ''
    case 'length': return time(t.duration)
    case 'added': return new Date(t.added * 1000).toLocaleDateString()
    case 'rating': return '★'.repeat(t.rating)
    case 'played': return t.played ? new Date(t.played * 1000).toLocaleDateString() : ''
    case 'skips': return t.skips ? many(t.skips, 'skip') : ''
    case 'month': return t.month ? many(t.month, 'play') : ''
  }
}
export const total = (l: Track[]) => l.reduce((s, t) => s + t.duration, 0)
export const summary = (l: Track[]) => `${many(l.length, 'song')}, ${long(total(l))}`
export const beat = (t: Track) => (t.bpm ? clamp(Math.floor(t.bpm / 10) * 10, 60, 180) : 0)

const abc = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
export const byName = (a: string, b: string) => abc.compare(word(a), word(b))
const ORDER: Pick[] = ['list', 'genre', 'artist', 'album', 'year', 'bpm'], CHAIN: Pick[] = ['genre', 'artist', 'album']
export type Picked = string | number | Album | List
const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)

interface Bin { b: string | number; i: number; n: number; text: string; full: string }

class Library {
  all: Track[] = []
  albums: Album[] = []
  byId = new Map<number, Track>()
  items: Track[] = []
  bins: Bin[] = []
  sort = column('album')
  down = false
  q = ''
  pick: Partial<Record<Pick, Picked>> = {}
  /** Years are picked in runs this long, so a wall of sixty years still fits. */
  span = 1
  /** Hear about a different list (`subs`), or a different collection (`fresh`, which comes first). */
  subs = new Set<() => void>()
  fresh = new Set<() => void>()
  /** Hear about a star or a heart. */
  marked = new Set<() => void>()
  lists: List[] = []
  /** Whether a playlist that's picked is shown in its own order. */
  own = true
  private place = new Map<Track, number>()

  fill(s: Shelf) {
    const albums = new Map(s.albums.map((a) => [a.id, { ...a, tracks: [] as Track[] }]))
    this.all = s.tracks.flatMap((t) => { const album = albums.get(t.album); if (!album) return []; const x = { ...t, album }; album.tracks.push(x); return [x] })
    for (const a of albums.values()) a.tracks.sort((x, y) => x.disc - y.disc || x.no - y.no || abc.compare(x.title, y.title))
    this.albums = [...albums.values()].sort((a, b) => byName(a.title, b.title))
    this.byId = new Map(this.all.map((t) => [t.id, t]))
    this.worked.clear()
    // Picks pointing at the old collection: find the same album in the new one, and drop what's no longer there.
    const al = this.pick.album as Album | undefined
    if (al) { const now = albums.get(al.id); if (now) this.pick.album = now; else delete this.pick.album }
    if (this.all.length && !this.pool().length && !this.pick.list) this.pick = {}
    for (const f of this.fresh) f()
    this.build()
    for (const f of this.listed) f()
  }
  private test(k: Pick, v: Picked): (t: Track) => boolean {
    switch (k) {
      case 'list': { const on = new Set(this.songs(v as List)); return (t) => on.has(t) }
      case 'genre': return (t) => genreOf(t) === v
      case 'artist': return (t) => t.artist === v
      case 'album': return (t) => t.album === v
      case 'year': return (t) => (t.album.year ? Math.floor(t.album.year / this.span) * this.span : 0) === v
      case 'bpm': return (t) => beat(t) === v
    }
  }
  /** Songs that fit the picks, leaving some kinds of pick out. */
  pool(...skip: Pick[]) { const f = ORDER.filter((k) => this.pick[k] !== undefined && !skip.includes(k)).map((k) => this.test(k, this.pick[k]!)); return f.length ? this.all.filter((t) => f.every((x) => x(t))) : this.all }
  /** Picks something, or lets go of it if it was picked. Older picks that would leave nothing to show are dropped. */
  set(k: Pick, v: Picked, down = false) {
    const off = this.pick[k] === v
    if (k === 'list') this.own = true
    delete this.pick[k]
    if (down) for (const x of CHAIN.slice(CHAIN.indexOf(k) + 1)) delete this.pick[x]
    if (!off) { this.pick[k] = v; for (const x of [...ORDER].reverse()) if (x !== k && !this.pool().length) delete this.pick[x] }
    this.build()
  }
  only(k: Pick, v: Picked) { this.pick = {}; this.q = ''; this.set(k, v) }
  picked() { return ORDER.filter((k) => this.pick[k] !== undefined).map((k) => { const v = this.pick[k]!; return { k, v, say: k === 'album' ? (v as Album).title : k === 'list' ? (v as List).name : k === 'bpm' ? (v ? `${v} bpm` : 'No tempo') : k === 'year' ? (!v ? 'No year' : this.span > 1 ? `${v} to ${Number(v) + this.span - 1}` : String(v)) : String(v) } }) }

  build() {
    const s = this.sort, flip = this.down ? -1 : 1, words = plainly(this.q).split(/\s+/).filter(Boolean)
    let list = this.pool()
    if (words.length) list = list.filter((t) => { const all = wordsOf(t); return words.every((w) => all.includes(w)) })
    if (this.ordered) { const on = new Set(list); this.items = this.songs(this.ordered).filter((t) => on.has(t)); this.bins = this.items.length ? [{ b: '', i: 0, n: this.items.length, text: '', full: '' }] : []; this.place = new Map(this.items.map((t, i) => [t, i] as const).reverse()); for (const f of this.subs) f(); return }
    // Albums know their order already, so most of the sorting is comparing numbers.
    const at = new Map(this.albums.map((a, i) => [a, i])), key = new Map(s.k === 'album' ? [] : list.map((t) => [t, s.get(t)]))
    this.items = this.sorted(list, s, flip, at, key)
    this.bins = []
    this.place.clear()
    this.items.forEach((t, i) => {
      this.place.set(t, i)
      const b = s.bin(t), last = this.bins.at(-1)
      if (last?.b === b) last.n++
      else this.bins.push({ b, i, n: 1, text: s.short?.(b) ?? String(b), full: s.full?.(b) ?? String(b) })
    })
    for (const f of this.subs) f()
  }
  private sorted(list: Track[], s: Column, flip: number, at = new Map(this.albums.map((a, i) => [a, i])), key = new Map(s.k === 'album' ? [] : list.map((t) => [t, s.get(t)]))) {
    return [...list].sort((a, b) => {
      const x = key.get(a), y = key.get(b), d = s.k === 'album' ? 0 : s.num ? (x as number) - (y as number) : abc.compare(x as string, y as string)
      return d * flip || (at.get(a.album)! - at.get(b.album)!) * (s.k === 'album' ? flip : 1) || a.disc - b.disc || a.no - b.no || abc.compare(a.title, b.title)
    })
  }
  order(k: SortKey, down = this.sort.k === k && !this.ordered ? !this.down : DOWN.includes(k)) { this.own = false; this.sort = column(k); this.down = down; backend.save('sort', JSON.stringify([k, down])); this.build() }
  find(q: string) { this.q = q; this.build() }
  /** Where a song is in the list, or -1. */
  at(t: Track | undefined) { return t ? (this.place.get(t) ?? -1) : -1 }

  // ---- playlists
  /** The playlist being shown in its own order, if there is one. */
  get ordered() { return this.own ? (this.pick.list as List | undefined) : undefined }
  /** Back to a playlist's own order. */
  inOrder() { this.own = true; this.build() }
  /** The songs on a playlist, in its order. Files that have gone missing are passed over, and come back if they do. */
  songs(l: List): Track[] {
    if (!l.smart) return l.ids.flatMap((id) => this.byId.get(id) ?? [])
    const had = this.worked.get(l)
    if (had) return had
    const list = this.gather(l.smart)
    this.worked.set(l, list)
    return list
  }
  gather(s: Smart): Track[] {
    const l = this.all.filter(fits(s))
    if (s.by === 'random') { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } } else l.splice(0, l.length, ...this.sorted(l, column(s.by) ?? column('artist'), s.down ? -1 : 1))
    return s.most ? l.slice(0, s.most) : l
  }
  /** Smart playlists, once worked out. Forgotten when songs change. */
  private worked = new Map<List, Track[]>()
  /** Works smart playlists out again. One that's on screen stays as it is until you next touch it, so it never moves while you read it. */
  again() { this.worked.clear(); for (const f of this.listed) f() }
  // ---- what's worked out from the sound
  /** Hear that more is known about some songs. */
  learned = new Set<() => void>()
  private news = 0
  /** Songs come in one after another for a while, so that's only passed on every few seconds. The list itself stays as it is while you read it. */
  learn({ id, ...l }: Learned) {
    const t = this.byId.get(id)
    if (!t) return
    Object.assign(t, l)
    this.news ||= window.setTimeout(() => { this.news = 0; this.worked.clear(); for (const f of this.learned) f() }, 2500)
  }
  /** Hear about playlists. */
  listed = new Set<() => void>()
  setLists(l: RawList[]) {
    const now = this.pick.list as List | undefined
    this.lists = [...READY, ...l.map(fromRaw).sort((a, b) => abc.compare(a.name, b.name))]
    this.worked.clear()
    if (now) { const x = this.lists.find((y) => y.id === now.id); if (x) this.pick.list = x; else delete this.pick.list; this.build() }
    for (const f of this.listed) f()
  }
  async keepList(l: { id: number | null; name: string; smart: Smart | null; ids: number[] }): Promise<List | undefined> {
    try { const x = await backend.keepList({ id: l.id, name: l.name, rules: l.smart && JSON.stringify(l.smart), ids: l.smart ? [] : l.ids }); this.setLists([...this.raw().filter((y) => y.id !== x.id), x]); return this.lists.find((y) => y.id === x.id) } catch (e) { oops(e) }
  }
  async dropList(l: List) { try { await backend.dropList(l.id); this.setLists(this.raw().filter((y) => y.id !== l.id)) } catch (e) { oops(e) } }
  raw(): RawList[] { return this.lists.filter((l) => l.id > 0).map((l) => ({ id: l.id, name: l.name, ids: l.ids, rules: l.smart && JSON.stringify(l.smart) })) }

  // ---- stars and hearts
  rate(l: Track[], stars: number) { for (const t of l) t.rating = stars; backend.rate(l.map((t) => t.id), stars); this.mark() }
  /** A heart from a phone, which the PC has already written down. */
  loved(id: number, on: boolean) { const t = this.byId.get(id); if (t) { t.love = on; this.mark() } }
  /** Hear about a heart that's been given. */
  fond = new Set<() => void>()
  love(l: Track[], on: boolean) { for (const t of l) t.love = on; if (on) for (const f of this.fond) f(); backend.love(l.map((t) => t.id), on); this.mark() }
  /** Songs stay where they are until the list is next sorted, so nothing jumps from under the mouse. */
  private mark() { this.worked.clear(); for (const f of this.marked) f(); for (const f of this.listed) f() }
  /** An album that changed on its own, such as its cover. */
  swap(a: RawAlbum) { const had = this.albums.find((x) => x.id === a.id); if (had) { Object.assign(had, a); for (const f of this.fresh) f(); this.build() } }
}
export const lib = new Library()
export const cover = (a: Album, size: 128 | 640 = 128) => backend.cover(a.cover, size)
