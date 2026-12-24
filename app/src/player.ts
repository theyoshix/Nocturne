// What's playing and what comes next, as the window sees it. The Rust side does the playing and says how it's going twice a second.
import { backend, EPISODE, type About, type Episode, type Route, type Show, type Signal, type Station } from './backend'
import { clamp, tell } from './dom'
import { genreOf, lib, type Album, type Track } from './library'
import { changed, store } from './store'

type Repeat = 'off' | 'all' | 'one'
/** A mixed order where some come sooner than others: twice the weight is twice as likely to be next. */
const draw = (l: Track[], weight: (t: Track) => number) => l.map((t) => ({ t, k: Math.random() ** (1 / weight(t)) })).sort((a, b) => b.k - a.k).map((x) => x.t)
/** Swaps songs along so the same artist doesn't come twice in a row, as long as there's anyone else near. */
function spread(l: Track[], after?: Track) {
  for (let i = 0; i < l.length; i++) {
    const was = (l[i - 1] ?? after)?.artist
    if (l[i].artist !== was) continue
    for (let k = i + 1; k < Math.min(l.length, i + 60); k++) if (l[k].artist !== was) { [l[i], l[k]] = [l[k], l[i]]; break }
  }
  return l
}
const STARS = [1, 0.25, 0.5, 1.2, 2.2, 3.5]
/** The rest of a list, in the order to play it after song t, the way shuffling is set up. */
function mixed(l: Track[], t?: Track, at = 0): Track[] {
  const { shuffle, favor, spread: apart } = store.prefs
  if (shuffle === 'albums') {
    // The album that's on carries on, then the others come one by one. What was before it on the album comes last.
    const groups = new Map<Album, Track[]>(), own = t?.album, late = l.slice(0, at).filter((x) => x.album === own), first = l.slice(at).filter((x) => x.album === own)
    for (const x of l) if (x.album !== own) groups.set(x.album, [...(groups.get(x.album) ?? []), x])
    return [...first, ...draw([...groups.values()].map((g) => g[0]), () => 1).flatMap((x) => groups.get(x.album)!), ...late]
  }
  const now = Date.now() / 1000
  const list = draw(l, favor === 'rated' ? (x) => STARS[x.rating] * (x.love ? 2 : 1) : favor === 'fresh' ? (x) => 0.2 + Math.min(60, (now - (x.played || 0)) / 86400) : () => 1)
  return apart ? spread(list, t) : list
}

// ---- the radio
/** A station that's on. It gets a new `key` every time, so late news from the one before can be told apart. */
export interface Live { key: number; s: Station; /** The song that's on, if the station says. */ name: string; about: About | null; signal: Signal; track: Track }
/** Only letters and numbers, for telling whether two names are the same. */
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '')
/** Stations send "Artist - Title", nearly always. */
export const parts = (name: string): { title: string; artist: string } => { const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(name); return m ? { title: m[2], artist: m[1] } : { title: name, artist: '' } }
/** What a station plays, in a few words. */
export const kind = (s: Station) => { const l = s.tags.split(', ').filter(Boolean).slice(0, 3).join(', '); return l ? l.charAt(0).toUpperCase() + l.slice(1) : 'Radio' }
/** What's on, dressed as a song, so everything that shows one can show it. */
function dress(l: Omit<Live, 'track'>): Track {
  const { s, about } = l, { title, artist } = parts(l.name || s.name)
  const album: Album = { id: 0, title: s.name, artist: '', year: 0, genre: '', cover: s.cover, palette: s.palette ?? ['', '', ''], own: false, tracks: [] }
  return { id: l.key, title: l.name ? title : s.name, artist: l.name ? artist || s.name : kind(s), album, no: 0, disc: 0, duration: 0, genre: '', year: 0, bpm: 0, plays: 0, played: 0, added: 0, format: about?.codec || s.codec, rate: 0, bits: 0, kbps: about?.kbps || s.kbps, rating: 0, love: false, skips: 0, level: true }
}
let serial = -1

// ---- podcasts
/** An episode that's on. `done` once it's been heard to the end, or near enough. `bad` if it wouldn't play. */
export interface Pod { show: Show; e: Episode; track: Track; done: boolean; bad: boolean }
export function dressPod(s: Show, e: Episode): Track {
  const album: Album = { id: 0, title: s.name, artist: s.by, year: 0, genre: '', cover: s.cover, palette: s.palette ?? ['', '', ''], own: false, tracks: [] }
  return { id: EPISODE + e.id, title: e.title, artist: s.name, album, no: e.no, disc: 0, duration: e.secs, genre: '', year: 0, bpm: 0, plays: 0, played: 0, added: 0, format: '', rate: 0, bits: 0, kbps: 0, rating: 0, love: false, skips: 0, level: true }
}
/** How long before the end an episode counts as heard: what's left by then is thanks and advertising. */
const tail = (secs: number) => clamp(secs * 0.03, 3, 45)

class Player {
  queue: Track[] = []
  i = 0
  on = false
  vol = 70
  repeat: Repeat = 'off'
  shuffle = false
  route: Route | null = null
  /** The station that's on. The queue waits underneath, to go back to. */
  live: Live | null = null
  /** The last station there was, and the ones on the dial. */
  station: Station | null = null
  kept: Station[] = []
  /** Hears each song a station names. */
  heard = new Set<(l: Live) => void>()
  /** The episode that's on, and the last one there was. The queue waits underneath this as well. */
  pod: Pod | null = null
  episode: { show: Show; e: Episode } | null = null
  /** Goes up whenever someone picks something to play. */
  picks = 0
  /** Hears how far into an episode you are, every so often. */
  spots = new Set<(p: Pod) => void>()
  /** Asked what comes after an episode. False if that's nothing. */
  over: (p: Pod) => boolean = () => false
  /** How far the waiting song had got. */
  private rest = 0
  /** Whether to stop after this song. */
  last = false
  /** When to stop, on the clock, or nought. The last minute fades away. */
  sleepAt = 0
  private lull = 1
  private hush = 0
  /** `song` when it changes, `tick` twice a second and whenever anything else does. */
  subs = new Set<(song: boolean) => void>()
  private at = 0
  private since = 0
  /** The list as it was before shuffling. */
  private source: Track[] = []
  private saved = 0
  private quiet = 0

  /** What's on instead of your own songs, if anything. */
  get aside(): Live | Pod | null { return this.live ?? this.pod }
  get track(): Track | undefined { return this.aside?.track ?? this.queue[this.i] }
  /** How fast an episode goes. Songs always go as they were made. */
  get speed() { return this.pod ? (this.pod.show.speed ?? store.prefs.podSpeed) : 1 }
  /** How well a station's coming in. */
  get signal(): Signal { return !this.live || !this.on ? 'off' : this.live.signal === 'off' ? 'tuning' : this.live.signal }
  /** Seconds into the song. Between reports it's worked out from the clock. */
  get t() { return clamp(this.at + (this.on ? Math.min(1.2, (performance.now() - this.since) / 1000) * this.speed : 0), 0, this.track?.duration || Infinity) }
  private set(at: number) { this.at = at; this.since = performance.now() }
  private say(song = false) { for (const f of this.subs) f(song) }
  private ids() { return this.queue.map((t) => t.id) }
  private keep(all: boolean) { if (all) backend.save('queue', JSON.stringify({ ids: this.ids(), source: this.shuffle ? this.source.map((t) => t.id) : [] })); this.saved = performance.now(); backend.save('place', JSON.stringify({ i: this.i, t: this.aside ? this.rest : this.t })) }

  /** Tunes in to a station. */
  tune(s: Station, play = true) {
    if (!this.aside) this.rest = this.t
    this.unhear(); this.picks++
    const l = { key: --serial, s, name: '', about: null, signal: 'off' as const }
    this.live = { ...l, track: dress(l) }
    this.on = play
    this.set(0)
    this.quiet = performance.now()
    backend.tune(l.key, s.url, s.uuid, play)
    this.air(s)
    this.say(true)
  }
  /** Something about the station that's on has changed. */
  redress(v: Partial<Pick<Live, 'name' | 'about'>> & { s?: Partial<Station> }) {
    if (!this.live) return
    const l = { ...this.live, ...v, s: { ...this.live.s, ...v.s } }
    this.live = { ...l, track: dress(l) }
    if (v.s) this.air(l.s)
    this.say(true)
  }
  /** Back to your own songs, where they were. */
  leave(play = true) {
    if (!this.aside) return
    this.aloud(); this.picks++
    this.on = play && !!this.track
    this.set(this.track ? this.rest : 0)
    this.quiet = performance.now()
    backend.queue(this.ids(), this.i, this.at, this.on)
    this.say(true)
    this.feed()
  }
  /** Remembers which station's on. */
  private air(s: Station | null) { if (s) this.station = s; else this.live = null; backend.save('air', JSON.stringify({ s: this.station, on: !!s })) }

  /** Lets go of whatever's on instead of your songs. */
  private aloud() { if (this.live) this.air(null); this.unhear() }

  /** Plays an episode, from where you were in it unless you say. */
  hear(show: Show, e: Episode, play = true, at = e.place) {
    if (!this.aside) this.rest = this.t
    if (this.live) this.air(null)
    this.unhear(); this.picks++
    const p: Pod = { show, e, track: dressPod(show, e), done: false, bad: false }
    this.pod = p; this.episode = { show, e }
    this.on = play
    this.set(clamp(at, 0, Math.max(0, e.secs - 1)))
    this.quiet = performance.now()
    this.cue(play)
    this.saveEpisode()
    this.say(true)
  }
  private cue(play: boolean) { const p = this.pod!; backend.episode(p.e.id, this.at, play, this.speed).catch((e) => { if (this.pod !== p) return; this.on = false; this.say(); tell(`Can’t play “${p.e.title}”: ${e}.`) }) }
  private saveEpisode() { backend.save('episode', JSON.stringify({ ...this.episode, show: this.episode && { ...this.episode.show, strip: [], about: '' }, on: !!this.pod })) }
  /** Something about the episode that's on, or its show, has changed. */
  repod(show: Show, e: Episode) {
    if (!this.pod) return
    const speed = this.speed, at = this.t
    this.pod = { ...this.pod, show, e, track: dressPod(show, e) }; this.episode = { show, e }
    if (this.speed !== speed) { this.set(at); this.quiet = performance.now(); backend.speed(this.speed) }
    this.say(true)
  }
  private unhear() { if (!this.pod) return; this.mark(); this.pod = null; this.saveEpisode() }
  /** Writes down where you are in the episode that's on. */
  private mark() {
    const p = this.pod
    if (!p || p.bad) return
    this.spotted = performance.now()
    const near = p.e.secs > 0 && p.e.secs - this.t < tail(p.e.secs)
    // Going back into one that was done with starts it again.
    if (p.done && near) return
    p.done = near; p.e = { ...p.e, place: near ? 0 : this.t, heard: near || p.e.heard, fresh: false }
    for (const f of this.spots) f(p)
  }
  private spotted = 0

  /** Plays a list from song i. */
  play(list: Track[], i = 0) {
    if (!list[i]) return
    this.aloud(); this.picks++
    this.source = [...list]
    if (this.shuffle && list !== this.queue) { this.queue = [list[i], ...mixed(list.filter((_, k) => k !== i), list[i], i)]; this.i = 0 } else { this.queue = [...list]; this.i = i }
    this.on = true
    this.set(0)
    this.quiet = performance.now()
    backend.queue(this.ids(), this.i, 0, true)
    this.keep(true)
    this.say(true)
    this.feed()
  }
  /** Goes to a song already in the queue. */
  jump(i: number) {
    if (!this.queue[i]) return
    const away = !!this.aside
    this.aloud(); this.picks++
    this.i = i; this.on = true; this.set(0); this.quiet = performance.now()
    if (away) backend.queue(this.ids(), i, 0, true); else backend.jump(i)
    this.say(true); this.feed()
  }
  /** Puts songs right after this one. */
  nextUp(...l: Track[]) {
    if (!this.track) return this.play(l)
    this.queue = [...this.queue.slice(0, this.i + 1), ...l, ...this.queue.slice(this.i + 1)]; this.source = this.source.concat(l)
    this.changed()
  }
  /** Puts songs after everything else. */
  add(l: Track[]) { if (!this.track) return this.play(l); this.queue = this.queue.concat(l); this.source = this.source.concat(l); this.changed() }
  /** Takes out a song that hasn't had its turn yet. */
  remove(n: number) {
    if (n <= this.i || !this.queue[n]) return
    const [t] = this.queue.splice(n, 1), k = this.source.lastIndexOf(t)
    if (k >= 0) this.source.splice(k, 1)
    this.changed()
  }
  private changed() { backend.queue(this.ids(), this.i, null, this.on); this.keep(true); this.say() }
  toggle(on = !this.on) {
    if (!this.track) { if (lib.items.length) this.play(lib.items); return }
    if (this.live) {
      // Pausing hangs up. Carrying on picks up what's on by then, which is likely another song.
      this.set(on ? 0 : this.t); this.on = on; backend.play(on)
      return on ? this.redress({ name: '' }) : this.say()
    }
    this.set(this.t); this.on = on; this.since = performance.now(); backend.play(on); this.keep(false); this.mark(); this.say()
  }
  go(by: number) {
    // In an episode, next and previous are what you'd use them for: past the advert, and back to what you missed.
    if (this.pod) return this.seek(this.t + (by > 0 ? store.prefs.podAhead : -store.prefs.podBack))
    if (this.live) {
      const l = this.kept, k = l.findIndex((x) => x.url === this.live!.s.url), n = l.length
      if (n > 1 || (n && k < 0)) this.tune(l[k < 0 ? (by > 0 ? 0 : n - 1) : (k + by + n) % n])
      return
    }
    if (by < 0 && this.t > 3) return this.seek(0)
    const n = this.i + by, l = this.queue.length
    if (this.queue[n]) this.jump(n)
    else if (this.repeat === 'all' && l) this.jump((n + l) % l)
    else if (by < 0) this.seek(0)
  }
  /** To a second in the song. */
  seek(t: number) { if (!this.track || this.live) return; this.set(clamp(t, 0, Math.max(0, this.track.duration - 0.2))); this.quiet = performance.now(); backend.seek(this.at); this.say() }
  /** Stops once this song is over. */
  stopAfter(on: boolean) { this.last = on; backend.last(on); this.say() }
  /** Stops in so many minutes. Nought means don't. */
  sleep(minutes: number) { this.sleepAt = minutes ? Date.now() + minutes * 60000 : 0; this.lull = 1; this.push(); this.say() }
  /** Heard twice a second while playing, even with the window put away, which a timer isn't. */
  private nod() {
    if (!this.sleepAt) return
    const left = this.sleepAt - Date.now()
    if (left > 60000) return
    if (left > 0) { this.lull = left / 60000; return this.push() }
    this.sleepAt = 0
    this.toggle(false)
    // Back to how loud it was, once it's quiet.
    setTimeout(() => { this.lull = 1; this.push() }, 1500)
  }
  private push() { const v = this.vol / 100; backend.volume((store.prefs.curve === 'ear' ? v * v : v) * this.lull) }
  mute() { if (this.vol) { this.hush = this.vol; this.volume(0) } else this.volume(this.hush || 70) }
  /** Adds a few more songs when the queue's about to run out, if it's set to. */
  private feed() {
    const { dj } = store.prefs, t = this.queue[this.i]
    if (dj === 'off' || !t || this.aside || this.last || this.repeat !== 'off' || this.queue.length - this.i > 3) return
    const had = new Set(this.queue.slice(-300)), near = (a: number, b: number, by: number) => a && b && Math.abs(a - b) <= by
    const pool = lib.all.filter((x) => !had.has(x) && (dj !== 'loved' || x.love || x.rating > 3))
    const like = (x: Track) => (genreOf(x) === genreOf(t) ? 9 : 1) * (x.artist === t.artist ? 2 : 1) * (near(x.year, t.year, 4) ? 2 : 1) * (near(x.bpm, t.bpm, 8) ? 2 : 1) * STARS[x.rating] * (x.love ? 1.6 : 1)
    const l = spread(draw(pool, dj === 'like' ? like : () => 1).slice(0, 12), this.queue.at(-1))
    if (l.length) this.add(l)
  }
  volume(v: number) { this.vol = clamp(Math.round(v), 0, 100); this.push(); backend.save('volume', String(this.vol)); this.say() }
  setRepeat(r: Repeat) { this.repeat = r; backend.repeat(r); backend.save('repeat', r); this.say() }
  setShuffle(on: boolean) {
    this.shuffle = on; backend.save('shuffle', String(on))
    const t = this.queue[this.i]
    if (!t) return this.say()
    if (on) { this.source = [...this.queue]; this.queue = [...this.queue.slice(0, this.i + 1), ...mixed(this.queue.slice(this.i + 1), t)] }
    else if (this.source.includes(t)) { this.queue = [...this.source]; this.i = this.queue.indexOf(t) }
    this.changed()
  }

  /** Picks up where the last run left off, playing or not, as you've chosen. */
  restore(saved: Record<string, string>, shows: Show[], waiting: Episode[]) {
    const read = <T>(k: string, or: T): T => { try { return k in saved ? (JSON.parse(saved[k]) as T) : or } catch { return or } }
    this.shuffle = saved['ui.shuffle'] === 'true'
    const r = saved['ui.repeat'] as Repeat
    if (['off', 'all', 'one'].includes(r)) { this.repeat = r; backend.repeat(r) }
    this.vol = clamp(Number(saved['ui.volume'] ?? 70) || 0, 0, 100)
    this.push()
    const q = read<{ ids: number[]; source: number[] }>('ui.queue', { ids: [], source: [] }), p = read('ui.place', { i: 0, t: 0 }), on = q.ids[p.i], { start } = store.prefs, air = read<{ s: Station | null; on: boolean }>('ui.air', { s: null, on: false }), ep = read<{ show: Show | null; e: Episode | null; on: boolean }>('ui.episode', { show: null, e: null, on: false })
    this.station = air.s
    // As they are now, if they're still there. An episode's place is kept with it, and more often than this is.
    const show = shows.find((s) => s.id === ep.show?.id), e = show && ep.e ? (waiting.find((x) => x.id === ep.e!.id) ?? ep.e) : null
    if (show && e) this.episode = { show, e }
    if (start === 'empty') return
    const find = (l: number[]) => l.flatMap((id) => lib.byId.get(id) ?? [])
    this.queue = find(q.ids); this.source = find(q.source.length ? q.source : q.ids)
    this.i = Math.max(0, this.queue.findIndex((t) => t.id === on))
    const live = air.on && !!air.s, pod = !live && ep.on && !!show && !!e
    if (this.track) { this.set(this.track.id === on ? p.t : 0); this.on = start === 'play' && !live && !pod; if (!live && !pod) backend.queue(this.ids(), this.i, this.at, this.on) }
    if (live) this.tune(air.s!, start === 'play')
    if (pod) this.hear(show, e, start === 'play')
  }
  /** After the collection was read again: the same songs, as they are now. */
  refresh() {
    const now = this.queue[this.i]?.id, was = this.queue.length, map = (l: Track[]) => l.flatMap((t) => lib.byId.get(t.id) ?? [])
    const i = this.i
    this.queue = map(this.queue); this.source = map(this.source)
    this.i = Math.max(0, this.queue.findIndex((t, k) => t.id === now && k >= i - (was - this.queue.length)))
    if (this.queue.length !== was) { if (!this.aside && this.queue[this.i]?.id !== now) { this.on = false; backend.play(false) } this.changed() }
    this.say(true)
  }

  listen() {
    backend.on('song', ({ id, i, at }) => { if (this.pod?.track.id === id) { this.on = true; this.set(at); return this.say() } if (this.aside || this.queue[i]?.id !== id) return; const other = i !== this.i; this.i = i; this.on = true; this.set(at); this.say(other); if (other) { this.keep(false); this.feed() } })
    // A report sent just before a jump would make the position flicker back.
    backend.on('at', (at) => { if (!this.on || performance.now() - this.quiet < 400) return; this.set(at); this.nod(); this.say(); if (performance.now() - this.saved > 10000) this.keep(false); if (this.pod && performance.now() - this.spotted > 5000) this.mark() })
    backend.on('heard', ({ id, at, name }) => {
      if (this.live?.key !== id) return
      this.set(at)
      // Some send their own name between songs, or all the time.
      const n = !plain(name) || plain(name) === plain(this.live.s.name) ? '' : name
      if (n === this.live.name) return this.say()
      this.redress({ name: n })
      if (n) for (const f of this.heard) f(this.live)
    })
    backend.on('signal', ([id, s]) => { if (this.live?.key === id) { this.live.signal = s; this.say() } })
    // A station played from its address alone goes by that until it says what it's called.
    backend.on('about', ([id, a]) => { const l = this.live; if (l?.key === id) this.redress({ about: a, ...(a.name && !l.s.uuid && l.s.url.includes(l.s.name) && { s: { name: a.name, tags: l.s.tags || a.genre } }) }) })
    // Stopping after this song leaves the next one ready.
    backend.on('ended', () => { const p = this.pod; if (p) return this.finish(p); this.on = false; this.set(0); if (this.live) { if (this.last) this.stopAfter(false); return this.say(true) } this.i = this.last && this.queue[this.i + 1] ? this.i + 1 : 0; if (this.last) { this.last = false; backend.last(false) } backend.queue(this.ids(), 0, 0, false); this.say(true) })
    backend.on('stopped', (e) => { this.set(this.t); this.on = false; this.say(); tell(`Can’t play${this.live ? ` ${this.live.s.name}` : this.pod ? ` “${this.pod.e.title}”` : ''}: ${e}${/[.?!]$/.test(e) ? '' : '.'}`) })
    backend.on('unplayable', ([id, e]) => { if (this.pod?.track.id === id) { this.pod.bad = true; tell(`Can’t play “${this.pod.e.title}”: ${e}.`) } else tell(`Skipped “${lib.byId.get(id)?.title ?? 'a song'}”: ${e}.`) })
    backend.on('route', (r) => { this.route = r; this.say() })
    backend.on('played', (id) => { const t = lib.byId.get(id); if (t) { t.plays++; t.played = Date.now() / 1000; lib.again() } })
    backend.on('place', (at) => this.seek(at))
    changed.add((kind, k) => { if (kind === 'prefs' && k === 'curve') this.push(); if (kind === 'prefs' && k === 'dj') this.feed(); if (kind === 'prefs' && k === 'podSpeed' && this.pod && this.pod.show.speed === null) { backend.speed(this.speed); this.say() } })
    addEventListener('pagehide', () => { this.keep(false); this.mark() })
  }
  /** The episode that was on has run out. */
  private finish(p: Pod) {
    this.on = false
    // It ends early if the file does, so where it got to doesn't matter.
    if (!p.bad && !p.done) { p.done = true; p.e = { ...p.e, place: 0, heard: true, fresh: false }; for (const f of this.spots) f(p) }
    this.set(0)
    const last = this.last
    if (last) this.stopAfter(false)
    if (!p.bad && !last && this.over(p)) return
    // Ready to be heard again.
    this.cue(false)
    this.say(true)
  }
}
export const player = new Player()
/** Who and what it's from, for under a title. */
export const byline = (t: Track) => (player.aside?.track === t ? [...new Set([t.artist, t.album.title])].filter((x) => x !== t.title).join(', ') : `${t.artist}, ${t.album.title}`)

/** What the buttons either side of play do now, in words. */
export const hops = (): [back: string, on: string] => (player.pod ? [`Back ${store.prefs.podBack} seconds`, `Ahead ${store.prefs.podAhead} seconds`] : player.live ? ['Station before', 'Next station'] : ['Previous song', 'Next song'])

/** Songs' sound shapes, 400 steps each. Asked for once, then kept. */
const shapes = new Map<number, Uint8Array>()
export const shapeSubs = new Set<(id: number) => void>()
backend.on('shape', ([id, s]) => { shapes.set(id, new Uint8Array(s)); for (const f of shapeSubs) f(id) })
export const shapeOf = (t: Track) => shapes.get(t.id)
let waiting = 0
const wanted = new Map<string, Track[]>()
/** Each place that draws shapes says which it needs. The playing song goes first. */
export function wantShapes(who: string, l: Track[]) {
  wanted.set(who, l)
  clearTimeout(waiting)
  waiting = window.setTimeout(() => { const ids = [...new Set([...(wanted.get('play') ?? []), ...[...wanted.values()].flat()].map((t) => t.id))].filter((id) => id > 0 && !shapes.has(id)); if (ids.length) backend.shapes(ids) }, 160)
}
