// What's playing and what comes next, as the window sees it. The Rust side does the playing and says how it's going twice a second.
import { backend, EPISODE, type About, type Back, type Episode, type Guest, type Route, type Show, type Signal, type Station } from './backend'
import { clamp, many, tell } from './dom'
import { BLANK, genreOf, lib, type Album, type Track, suits } from './library'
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
/** Songs that keep getting skipped come up less often. */
/** How well two songs' tempos go together. Half or twice as fast is the same to the feet. */
const pace = (a: Track, b: Track) => (a.bpm && b.bpm && [0.5, 1, 2].some((k) => Math.abs(a.bpm * k - b.bpm) <= 8 * Math.max(1, k)) ? 2 : 1)
/** The same for how lively they are. */
const feel = (a: Track, b: Track) => (a.energy && b.energy ? 0.3 + 2 * Math.exp(-(((a.energy - b.energy) / 18) ** 2)) : 1)
const welcome = (t: Track) => (t.plays + 3) / (t.plays + t.skips + 3)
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
  const list = draw(l, favor === 'rated' ? (x) => STARS[x.rating] * (x.love ? 2 : 1) * welcome(x) : favor === 'fresh' ? (x) => 0.2 + Math.min(60, (now - (x.played || 0)) / 86400) : () => 1)
  return apart ? spread(list, t) : list
}

// ---- the radio
/** A station that's on. It gets a new `key` every time, so late news from the one before can be told apart. */
export interface Live { key: number; s: Station; /** The song that's on, if the station says. */ name: string; about: About | null; signal: Signal; track: Track }
/** Only letters and numbers, for telling whether two names are the same. */
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '')
/** Stations send "Artist - Title", nearly always. */
export const parts = (name: string): { title: string; artist: string } => { const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(name); return m ? { title: m[2], artist: m[1] } : { title: name, artist: '' } }
/** The song a station says is on. Some send their own name between songs, or all the time. */
const named = (name: string, s: Station) => (!plain(name) || plain(name) === plain(s.name) ? '' : name)
/** What a station plays, in a few words. */
export const kind = (s: Station) => { const l = s.tags.split(', ').filter(Boolean).slice(0, 3).join(', '); return l ? l.charAt(0).toUpperCase() + l.slice(1) : 'Radio' }
/** What's on, dressed as a song, so everything that shows one can show it. */
function dress(l: Omit<Live, 'track'>): Track {
  const { s, about } = l, { title, artist } = parts(l.name || s.name)
  const album: Album = { id: 0, title: s.name, artist: '', year: 0, genre: '', cover: s.cover, palette: s.palette ?? ['', '', ''], own: false, tracks: [] }
  return { ...BLANK, id: l.key, title: l.name ? title : s.name, artist: l.name ? artist || s.name : kind(s), album, format: about?.codec || s.codec, kbps: about?.kbps || s.kbps }
}
let serial = -1

// ---- podcasts
/** An episode that's on. `done` once it's been heard to the end, or near enough. `bad` if it wouldn't play. */
export interface Pod { show: Show; e: Episode; track: Track; done: boolean; bad: boolean }
export function dressPod(s: Show, e: Episode): Track {
  const album: Album = { id: 0, title: s.name, artist: s.by, year: 0, genre: '', cover: s.cover, palette: s.palette ?? ['', '', ''], own: false, tracks: [] }
  return { ...BLANK, id: EPISODE + e.id, title: e.title, artist: s.name, album, no: e.no, duration: e.secs }
}

// ---- other programs
/** What another program's playing. It's shown while Nocturne itself is quiet. `mine` is your own copy of the song, if you have one. */
export interface Visit { g: Guest; mine?: Track; track: Track }
function dressGuest(g: Guest, id: number): Visit {
  const mine = g.own === null ? undefined : lib.byId.get(g.own)
  const album: Album = { id: 0, title: g.album, artist: g.artist, year: 0, genre: '', cover: g.cover, palette: g.palette ?? ['', '', ''], own: false, tracks: [] }
  return { g, mine, track: { ...BLANK, id, title: g.title, artist: g.artist || g.name, album, duration: g.length, genre: mine?.genre ?? '', year: mine?.year ?? 0, bpm: mine?.bpm ?? 0, key: mine?.key ?? -1, energy: mine?.energy ?? 0 } }
}
/** How long another program can be paused before Nocturne goes back to its own music. */
const PATIENCE = 5 * 60000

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
  /** What another program's playing, and what was here underneath it. */
  guest: Visit | null = null
  /** Who the music's been turned down for, while they talk. */
  dip: string | null = null
  private under: { live: Live | null; pod: Pod | null; t: number } | null = null
  /** The latest from other programs, whether it's shown or not, and one you've sent away until it's gone quiet. */
  private outside: Guest | null = null
  private shunned = ''
  private going = 0
  private beat = 0
  private sought = 0
  /** Hears each song another program plays. */
  visits = new Set<(v: Visit) => void>()
  /** How far the waiting song had got. */
  private rest = 0
  /** Whether to stop after this song. */
  last = false
  /** When to stop, on the clock, or nought. The last minute fades away. */
  sleepAt = 0
  /** Karaoke: how much of the singing's left in, 0 to 1. */
  voice = 1
  private lull = 1
  /** Where the volume was before it was muted: here, and in another program. */
  private hush = [0, 0]
  /** `song` when it changes, `tick` twice a second and whenever anything else does. */
  subs = new Set<(song: boolean) => void>()
  private at = 0
  private since = 0
  /** When it was last paused. A song that had started just before that can still be announced after it. */
  private halted = -1e9
  private get begun() { return this.on || performance.now() - this.halted > 1000 }
  /** The list as it was before shuffling. */
  private source: Track[] = []
  private saved = 0
  private quiet = 0

  /** What's on instead of your own songs, if anything. */
  get aside(): Visit | Live | Pod | null { return this.guest ?? this.live ?? this.pod }
  get track(): Track | undefined { return this.aside?.track ?? this.queue[this.i] }
  /** The song in your library that's on, whoever's playing it. */
  get mine(): Track | undefined { return this.guest ? this.guest.mine : this.aside ? undefined : this.queue[this.i] }
  /** What Nocturne itself has on, whatever else is playing. */
  get ours(): { track: Track | undefined; on: boolean; t: number } { const u = this.under; return u ? { track: (u.live ?? u.pod)?.track ?? this.queue[this.i], on: false, t: u.t } : { track: this.track, on: this.on, t: this.t } }
  /** How fast an episode goes. Songs always go as they were made. */
  get speed() { return this.pod ? (this.pod.show.speed ?? store.prefs.podSpeed) : 1 }
  /** How well a station's coming in. */
  get signal(): Signal { return !this.live || !this.on ? 'off' : this.live.signal === 'off' ? 'tuning' : this.live.signal }
  /** Seconds into the song. Between reports it's worked out from the clock. */
  get t() { const s = (performance.now() - this.since) / 1000; return clamp(this.at + (this.on ? (this.guest ? s : Math.min(1.2, s)) * this.speed : 0), 0, this.track?.duration || Infinity) }
  private set(at: number) { this.at = at; this.since = performance.now() }
  private say(song = false) {
    // Once an added song's on, it has had its turn.
    if (song && !this.aside) { const k = this.asked.indexOf(this.queue[this.i]); if (k >= 0) this.asked.splice(k, 1) }
    for (const f of this.subs) f(song)
  }
  private ids() { return this.queue.map((t) => t.id) }
  private keep(all: boolean) { if (all) backend.save('queue', JSON.stringify({ ids: this.ids(), source: this.shuffle ? this.source.map((t) => t.id) : [], asked: this.asked.map((t) => t.id) })); this.saved = performance.now(); backend.save('place', JSON.stringify({ i: this.i, t: this.aside ? this.rest : this.t })) }

  // ---- other programs
  /** Another program started, stopped or moved on. It's only shown while there's nothing playing here. */
  private visit(g: Guest | null) {
    this.outside = g
    if (!g?.on || g.app !== this.shunned) this.shunned = ''
    if (this.on && !this.guest) return
    if (!g) { if (this.guest) { this.part(); this.say(true) } return }
    const was = this.guest
    if (!was && (!g.on || this.shunned)) return
    if (!was) { if (!this.aside) this.rest = this.t; else this.mark(); this.under = { live: this.live, pod: this.pod, t: this.t }; this.live = this.pod = null }
    const same = was?.g.app === g.app && was.g.title === g.title && was.g.artist === g.artist && was.g.album === g.album
    const dressed = same && was!.g.cover === g.cover && was!.g.length === g.length && was!.g.of === g.of
    this.guest = dressed ? { ...was!, g } : dressGuest(g, same ? was!.track.id : --serial)
    if (was?.g.app !== g.app) this.loud = null
    if (this.loud === null) this.gauge()
    this.on = g.on
    // Just after you've moved it, where you put it is truer than what it says.
    if (!same || performance.now() - this.quiet > 1000) this.set(g.at)
    clearTimeout(this.going)
    if (!g.on) this.going = window.setTimeout(() => { this.part(); this.say(true) }, PATIENCE)
    this.pulse()
    if (!same) for (const f of this.visits) f(this.guest)
    this.say(!dressed)
  }
  /** The other program goes, and what was here before it comes back, paused. */
  private part(hush = false) {
    if (!this.guest) return
    if (hush && this.on) this.press('pause')
    clearTimeout(this.going)
    const u = this.under!
    this.guest = this.under = null; this.live = u.live; this.pod = u.pod
    this.on = false; this.set(u.t); this.pulse()
  }
  /** Sends the other program away, without stopping it. It's back once it's been quiet and starts again. */
  dismiss() { if (!this.guest) return; this.shunned = this.on ? this.guest.g.app : ''; this.part(); this.say(true) }
  private press(what: 'play' | 'pause' | 'next' | 'prev' | 'seek', at?: number) { void backend.guestDo(what, at).catch((e) => { tell(`${String(e).replace(/^./, (c) => c.toUpperCase())}.`); void backend.guest().then((g) => this.visit(g)) }) }
  /** Nothing reports how far along another program is, so while it's on, this keeps things moving. */
  private pulse() {
    clearInterval(this.beat)
    if (this.guest && this.on) this.beat = window.setInterval(() => { this.nod(); if (!document.hidden) this.say() }, 500)
  }
  /** Gone quiet here. Is there something on elsewhere? */
  private around() { if (!this.on && !this.guest && this.outside?.on) void backend.guest().then((g) => this.visit(g), () => {}) }

  /** Tunes in to a station. */
  tune(s: Station, play = true) {
    this.part(true)
    if (!this.aside) this.rest = this.t
    this.unhear(); this.picks++
    const l = { key: --serial, s, name: '', about: null, signal: 'off' as const }
    this.live = { ...l, track: dress(l) }
    this.on = play
    this.set(0)
    this.quiet = performance.now()
    backend.tune(l.key, s, play)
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
    if (this.guest) { this.part(true); this.picks++; this.say(true); if (play && this.track) this.toggle(true); return }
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
    this.part(true)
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
  private cue(play: boolean) { const p = this.pod!; backend.episode(p.e.id, this.at, play, this.speed).catch((e) => { if (this.pod !== p) return; p.bad = true; this.on = false; this.say(); tell(`Can’t play “${p.e.title}”: ${e}.`) }) }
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

  // ---- songs added by hand, and taking things back
  /** Songs someone put in the queue themselves. They stay next when something else is played. */
  private asked: Track[] = []
  /** The queue as it was, before each of the last few changes to it. `whole` if what was playing changed too. */
  private before: { queue: Track[]; source: Track[]; asked: Track[]; i: number; t: number; on: boolean; shuffle: boolean; whole: boolean; at: number }[] = []
  /** The same for what was taken back. */
  private after: Player['before'] = []
  private told = ''
  /** The added songs that haven't had their turn, in the order they'll come. */
  get waiting(): Track[] {
    if (!this.asked.length) return []
    const left = [...this.asked]
    return this.queue.slice(this.i + 1).filter((t) => { const k = left.indexOf(t); if (k >= 0) left.splice(k, 1); return k >= 0 })
  }
  get undoable() { return this.before.length > 0 }
  /** When the queue was last changed, and when a change was last taken back. */
  get undoAt() { return this.before.at(-1)?.at ?? 0 } get redoAt() { return this.after.at(-1)?.at ?? 0 }
  private now(whole: boolean): Player['before'][number] {
    return { queue: this.queue, source: this.source, asked: [...this.asked], i: this.i, t: this.aside ? this.rest : this.t, on: this.on && !this.aside, shuffle: this.shuffle, whole, at: performance.now() }
  }
  private note(whole = false) {
    if (!this.queue.length) return
    this.before.push(this.now(whole)); this.after = []
    if (this.before.length > 10) this.before.shift()
  }
  /** Puts the queue back to how it was. If another song was playing then, that's back as well, where it was. */
  undo() { this.back(this.before, this.after) }
  redo() { this.back(this.after, this.before) }
  private back(from: Player['before'], to: Player['before']) {
    const p = from.pop()
    if (!p) return
    const map = (l: Track[]) => l.flatMap((t) => lib.byId.get(t.id) ?? []), now = this.queue[this.i]?.id, was = p.queue[p.i]?.id
    const queue = map(p.queue), lost = p.queue.length - queue.length, place = (id?: number) => queue.findIndex((t, k) => t.id === id && k >= p.i - lost)
    const here = p.whole ? -1 : place(now)
    if (!queue.length) return
    to.push(this.now(p.whole))
    if (here < 0) { this.part(true); this.aloud(); this.picks++ }
    this.queue = queue; this.source = map(p.source); this.asked = map(p.asked)
    if (this.shuffle !== p.shuffle) { this.shuffle = p.shuffle; backend.save('shuffle', String(p.shuffle)) }
    if (here >= 0) { this.i = here; return this.changed() }
    const back = place(was)
    this.i = Math.max(0, back); this.on = p.on; this.set(back >= 0 ? p.t : 0); this.quiet = performance.now()
    backend.queue(this.ids(), this.i, this.at, this.on)
    this.keep(true); this.say(true)
  }

  /** Plays a list from song i. Songs added by hand come right after it, unless they shouldn't be kept. */
  play(list: Track[], i = 0, keep = true) {
    if (!list[i]) return
    const kept = keep ? this.waiting : []
    this.note(true)
    this.part(true); this.aloud(); this.picks++
    // The one that was clicked has its turn now, and none of them needs another later in the list.
    const k = kept.indexOf(list[i])
    if (k >= 0) kept.splice(k, 1)
    const has = new Set(kept), after = kept.length ? list.slice(i + 1).filter((t) => !has.has(t)) : list.slice(i + 1), start = list.slice(0, i + 1)
    this.source = [...start, ...kept, ...after]
    if (this.shuffle) { this.queue = [list[i], ...kept, ...mixed([...start.slice(0, -1).filter((t) => !has.has(t)), ...after], kept.at(-1) ?? list[i], i)]; this.i = 0 } else { this.queue = [...this.source]; this.i = i }
    this.asked = kept
    this.on = true
    this.set(0)
    this.quiet = performance.now()
    backend.queue(this.ids(), this.i, 0, true)
    this.keep(true)
    this.say(true)
    this.feed()
    // Said once for the same songs, not at every click.
    const those = kept.map((t) => t.id).join()
    if (those && those !== this.told) tell(`${many(kept.length, 'added song')} still up next.`, false, { say: 'Undo', run: () => this.undo() })
    this.told = those
  }
  /** Goes to a song already in the queue. */
  jump(i: number) {
    if (!this.queue[i]) return
    this.part(true)
    const away = !!this.aside
    this.aloud(); this.picks++
    this.i = i; this.on = true; this.set(0); this.quiet = performance.now()
    if (away) backend.queue(this.ids(), i, 0, true); else backend.jump(i)
    this.say(true); this.feed()
  }
  /** Puts songs right after this one. */
  nextUp(...l: Track[]) {
    if (!this.track) return this.play(l)
    this.note(); this.asked = [...l, ...this.asked]
    this.queue = [...this.queue.slice(0, this.i + 1), ...l, ...this.queue.slice(this.i + 1)]; this.source = this.source.concat(l)
    this.changed()
  }
  /** Goes to these songs right now, and on with the queue after them. */
  cut(l: Track[]) {
    if (!l.length) return
    if (!this.queue[this.i]) return this.play(l)
    this.note(true)
    const at = this.i + 1
    this.queue = [...this.queue.slice(0, at), ...l, ...this.queue.slice(at)]; this.source = this.source.concat(l)
    this.jumpTo(at)
  }
  private jumpTo(i: number) { this.part(true); this.aloud(); this.picks++; this.i = i; this.on = true; this.set(0); this.quiet = performance.now(); backend.queue(this.ids(), i, 0, true); this.keep(true); this.say(true); this.feed() }
  /** A few songs livelier than this one, or calmer. Says why if there are none. */
  steer(by: 1 | -1): string {
    const now = this.mine, heard = lib.all.filter((t) => t.energy > 0)
    if (!heard.length) return 'Your songs haven’t been analyzed yet.'
    const from = now?.energy || 50, late = new Set(this.queue.slice(Math.max(0, this.i - 15), this.i + 1))
    const l = heard.filter((t) => (t.energy - from) * by >= 8 && !late.has(t))
    if (!l.length) return by > 0 ? 'That’s as heavy as it gets.' : 'That’s as calm as it gets.'
    // A clear step, not all the way to the other end, and rather in the same genre.
    const goal = from + by * 22
    this.cut(spread(draw(l, (t) => (0.05 + Math.exp(-(((t.energy - goal) / 14) ** 2))) * (now && genreOf(t) === genreOf(now) ? 2 : 1) * welcome(t)).slice(0, 6), now))
    return ''
  }
  /** These come after this song from now on, and nothing else does. `mine` unless Nocturne only put its own songs right. */
  ahead(l: Track[], mine = true) {
    if (!this.queue[this.i]) return this.play(l)
    if (mine) this.note()
    this.queue = [...this.queue.slice(0, this.i + 1), ...l]; this.source = [...this.queue]; this.asked = this.asked.filter((t) => l.includes(t))
    this.changed()
  }
  /** Puts songs after everything else. `mine` unless Nocturne picked them. */
  add(l: Track[], mine = true) { if (!this.track) return this.play(l); if (mine) { this.note(); this.asked = this.asked.concat(l) } this.queue = this.queue.concat(l); this.source = this.source.concat(l); this.changed() }
  /** Takes out a song that hasn't had its turn yet. */
  remove(n: number) {
    if (n <= this.i || !this.queue[n]) return
    this.note()
    const t = this.queue[n], without = (l: Track[], k: number) => (k < 0 ? l : l.filter((_, x) => x !== k))
    this.queue = without(this.queue, n); this.source = without(this.source, this.source.lastIndexOf(t)); this.asked = without(this.asked, this.asked.indexOf(t))
    this.changed()
  }
  /** Moves a song that hasn't had its turn to another place after this one. Someone wants it there, so it counts as added. */
  move(n: number, to: number) {
    const l = [...this.queue]
    if (n <= this.i || !l[n]) return
    to = clamp(to, this.i + 1, l.length - 1)
    if (to === n) return
    this.note()
    const [t] = l.splice(n, 1)
    l.splice(to, 0, t); this.queue = l
    if (!this.asked.includes(t)) this.asked.push(t)
    this.changed()
  }
  private changed() { backend.queue(this.ids(), this.i, null, this.on && !this.guest); this.keep(true); this.say() }
  toggle(on = !this.on) {
    if (this.guest) { this.set(this.t); this.on = on; this.pulse(); this.say(); return this.press(on ? 'play' : 'pause') }
    if (!this.track) { if (lib.items.length) this.play(lib.items); return }
    if (this.live) {
      // Pausing hangs up. Carrying on picks up what's on by then, which is likely another song.
      this.set(on ? 0 : this.t); this.on = on; backend.play(on)
      if (on) return this.redress({ name: '' })
      this.say(); return this.around()
    }
    // One that wouldn't play gets another try: its file may be back.
    if (on && this.pod?.bad) { this.pod.bad = false; this.on = true; this.cue(true); this.say(); return this.around() }
    this.set(this.t); this.on = on; this.since = performance.now(); if (!on) this.halted = this.since; backend.play(on); this.keep(false); this.mark(); this.say()
    this.around()
  }
  go(by: number) {
    if (this.guest) return this.press(by > 0 ? 'next' : 'prev')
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
  seek(t: number) {
    if (!this.track || this.live || (this.guest && !this.guest.g.seek)) return
    this.set(clamp(t, 0, Math.max(0, this.track.duration - 0.2))); this.quiet = performance.now(); this.say()
    if (!this.guest) return backend.seek(this.at)
    // Another program gets where you ended up, not every place on the way.
    clearTimeout(this.sought); this.sought = window.setTimeout(() => { if (this.guest) this.press('seek', this.t) }, 150)
  }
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
  mute() { const v = this.level, k = this.guest ? 1 : 0; if (!this.dial) return; if (v) { this.hush[k] = v; this.volume(0) } else this.volume(this.hush[k] || 70) }
  /** How loud another program is in Windows' mixer. None if it isn't in there. */
  private loud: number | null = null
  private turned = 0
  private turning = 0
  /** How loud it is, whoever's playing, and whether that can be changed from here. */
  get level() { return this.guest ? (this.loud ?? 100) : this.vol }
  get dial() { return !this.guest || this.loud !== null }
  private gauge() {
    const app = this.guest?.g.app
    if (app) void backend.guestVolume(app).then((v) => { const n = v === null ? null : Math.round(v * 100); if (this.guest?.g.app !== app || performance.now() - this.turned < 800 || n === this.loud) return; this.loud = n; this.say() }, () => {})
  }
  /** Adds a few more songs when the queue's about to run out, if it's set to. */
  private feed() {
    const t = this.queue[this.i]
    if (store.prefs.dj === 'off' || !t || this.aside || this.last || this.repeat !== 'off' || this.queue.length - this.i > 3) return
    const l = this.more(this.queue, t)
    if (l.length) this.add(l, false)
  }
  /** A few songs that would go well after these, the way you've asked for them. */
  private more(after: Track[], t: Track): Track[] {
    const { dj } = store.prefs, had = new Set(after.slice(-300)), near = (a: number, b: number, by: number) => a && b && Math.abs(a - b) <= by
    const pool = lib.all.filter((x) => !had.has(x) && (dj !== 'loved' || x.love || x.rating > 3))
    const like = (x: Track) => (genreOf(x) === genreOf(t) ? 9 : 1) * (x.artist === t.artist ? 2 : 1) * (near(x.year, t.year, 4) ? 2 : 1) * pace(x, t) * feel(x, t) * (suits(x.key, t.key) ? 1.3 : 1) * STARS[x.rating] * (x.love ? 1.6 : 1) * welcome(x)
    return spread(draw(pool, dj === 'like' ? like : welcome).slice(0, 12), after.at(-1))
  }

  // ---- while there's no window
  /** What Rust needs to carry on alone: the queue, some songs for when that runs out, what's on, and the volume. */
  hand() {
    const u = this.under, live = u ? u.live : this.live, pod = u ? u.pod : this.pod, { dj, curve, step } = store.prefs, l = [...this.queue]
    if (dj !== 'off' && this.repeat === 'off' && l.length) for (let n = 0; n < 5; n++) { const m = this.more(l, l.at(-1)!); if (!m.length) break; l.push(...m) }
    const more = l.slice(this.queue.length).map((t) => t.id)
    this.keep(true)
    return { ids: this.ids(), source: this.shuffle ? this.source.map((t) => t.id) : [], more, dj: more.length > 0, all: this.repeat === 'all', id: live?.key ?? (pod?.track ?? this.queue[this.i])?.id ?? 0, i: this.i, at: u ? u.t : this.t, vol: this.vol, hush: this.hush[0], step, ear: curve === 'ear', shun: this.shunned }
  }
  /** Takes over what's been playing in the meantime, without the music noticing. */
  private adopt({ live: l, hush }: Back, all: boolean, s: Station | null, pod: { show: Show; e: Episode } | null) {
    this.hush[0] = hush; this.route = l.route
    if (l.id >= EPISODE) { if (pod) this.hear(pod.show, pod.e, l.on, l.on ? l.at : undefined); return }
    this.on = l.on; this.set(l.at)
    if (l.id < 0) {
      if (!s) return
      serial = Math.min(serial, l.id)
      const x = { key: l.id, s, name: named(l.name, s), about: l.about, signal: l.signal ?? 'off' as const }
      this.live = { ...x, track: dress(x) }
      return
    }
    if (all) this.i = clamp(l.i, 0, Math.max(0, this.queue.length - 1))
    // Songs have gone from the library since, so the numbers are off.
    else if (this.track) this.changed()
  }
  /** What's on by the time the window's ready, which can be the next song already. */
  meet({ live: l, vol }: Back) {
    if (vol !== this.vol) { this.vol = vol; this.say() }
    if (this.guest || l.id !== (this.live?.key ?? this.pod?.track.id ?? this.queue[l.i]?.id)) return
    const other = !this.aside && l.i !== this.i
    if (other) this.i = l.i
    this.on = l.on; this.set(l.at); this.say(other); this.feed()
  }

  volume(v: number) {
    v = clamp(Math.round(v), 0, 100)
    if (!this.guest) { this.vol = v; this.push(); backend.save('volume', String(v)); return this.say() }
    if (this.loud === null) return
    this.loud = v; this.turned = performance.now()
    this.turning ||= window.setTimeout(() => { this.turning = 0; if (this.guest && this.loud !== null) void backend.guestVolume(this.guest.g.app, this.loud / 100).catch(() => {}) }, 40)
    this.say()
  }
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
  restore(saved: Record<string, string>, shows: Show[], waiting: Episode[], back: Back | null) {
    const read = <T>(k: string, or: T): T => { try { return k in saved ? (JSON.parse(saved[k]) as T) : or } catch { return or } }
    this.shuffle = saved['ui.shuffle'] === 'true'
    const r = saved['ui.repeat'] as Repeat
    if (['off', 'all', 'one'].includes(r)) { this.repeat = r; backend.repeat(r) }
    this.vol = clamp(Number(saved['ui.volume'] ?? 70) || 0, 0, 100)
    this.push()
    const q = read<{ ids: number[]; source: number[]; asked?: number[] }>('ui.queue', { ids: [], source: [] }), p = read('ui.place', { i: 0, t: 0 }), on = q.ids[p.i], { start } = store.prefs, air = read<{ s: Station | null; on: boolean }>('ui.air', { s: null, on: false }), ep = read<{ show: Show | null; e: Episode | null; on: boolean }>('ui.episode', { show: null, e: null, on: false })
    this.station = air.s
    // As they are now, if they're still there. An episode's place is kept with it, and more often than this is.
    const show = shows.find((s) => s.id === ep.show?.id), e = show && ep.e ? (waiting.find((x) => x.id === ep.e!.id) ?? ep.e) : null
    if (show && e) this.episode = { show, e }
    if (start === 'empty' && !back) return
    const find = (l: number[]) => l.flatMap((id) => lib.byId.get(id) ?? [])
    this.queue = find(q.ids); this.source = find(q.source.length ? q.source : q.ids); this.asked = find(q.asked ?? [])
    this.i = Math.max(0, this.queue.findIndex((t) => t.id === on))
    const live = air.on && !!air.s, pod = !live && ep.on && !!show && !!e && (e.got || !!back)
    if (back) { this.rest = p.t; return this.adopt(back, this.queue.length === q.ids.length, live ? air.s : null, pod ? { show, e } : null) }
    if (this.track) { this.set(this.track.id === on ? p.t : 0); this.on = start === 'play' && !live && !pod; if (!live && !pod) backend.queue(this.ids(), this.i, this.at, this.on) }
    if (live) this.tune(air.s!, start === 'play')
    if (pod) this.hear(show, e, start === 'play')
  }
  /** After the collection was read again: the same songs, as they are now. */
  refresh() {
    const now = this.queue[this.i]?.id, was = this.queue.length, map = (l: Track[]) => l.flatMap((t) => lib.byId.get(t.id) ?? [])
    const i = this.i
    this.queue = map(this.queue); this.source = map(this.source); this.asked = map(this.asked)
    if (this.guest) this.guest = dressGuest(this.guest.g, this.guest.track.id)
    this.i = Math.max(0, this.queue.findIndex((t, k) => t.id === now && k >= i - (was - this.queue.length)))
    if (this.queue.length !== was) { if (!this.aside && this.queue[this.i]?.id !== now) { this.on = false; backend.play(false) } this.changed() }
    this.say(true)
  }

  listen() {
    backend.on('song', ({ id, i, at }) => { const on = this.begun; if (this.pod?.track.id === id) { this.on = on; this.set(at); return this.say() } if (this.aside || this.queue[i]?.id !== id) return; const other = i !== this.i; this.i = i; this.on = on; this.set(at); this.say(other); if (other) { this.keep(false); this.feed() } })
    // A report sent just before a jump would make the position flicker back.
    backend.on('at', (at) => { if (!this.on || performance.now() - this.quiet < 400) return; this.set(at); this.nod(); this.say(); if (performance.now() - this.saved > 10000) this.keep(false); if (this.pod && performance.now() - this.spotted > 5000) this.mark() })
    backend.on('heard', ({ id, at, name }) => {
      if (this.live?.key !== id) return
      this.set(at)
      const n = named(name, this.live.s)
      if (n === this.live.name) return this.say()
      this.redress({ name: n })
      if (n) for (const f of this.heard) f(this.live)
    })
    backend.on('signal', ([id, s]) => { if (this.live?.key === id) { this.live.signal = s; this.say() } })
    // A station played from its address alone goes by that until it says what it's called.
    backend.on('about', ([id, a]) => { const l = this.live; if (l?.key === id) this.redress({ about: a, ...(a.name && !l.s.uuid && l.s.url.includes(l.s.name) && { s: { name: a.name, tags: l.s.tags || a.genre } }) }) })
    // Stopping after this song leaves the next one ready.
    backend.on('ended', () => { if (this.guest) return; setTimeout(() => this.around()); const p = this.pod; if (p) return this.finish(p); this.on = false; this.set(0); if (this.live) { if (this.last) this.stopAfter(false); return this.say(true) } this.i = this.last && this.queue[this.i + 1] ? this.i + 1 : 0; if (this.last) { this.last = false; backend.last(false) } backend.queue(this.ids(), 0, 0, false); this.say(true) })
    backend.on('stopped', (e) => { this.set(this.t); this.on = false; this.say(); tell(`Can’t play${this.live ? ` ${this.live.s.name}` : this.pod ? ` “${this.pod.e.title}”` : ''}: ${e}${/[.?!]$/.test(e) ? '' : '.'}`) })
    backend.on('unplayable', ([id, e]) => { if (this.pod?.track.id === id) { this.pod.bad = true; tell(`Can’t play “${this.pod.e.title}”: ${e}.`) } else tell(`Skipped “${lib.byId.get(id)?.title ?? 'a song'}”: ${e}.`) })
    backend.on('route', (r) => { this.route = r; this.say() })
    backend.on('loved', ([id, on]) => lib.loved(id, on))
    backend.on('played', (id) => { const t = lib.byId.get(id); if (t) { t.plays++; t.month++; t.played = Date.now() / 1000; lib.again() } })
    backend.on('place', (at) => { if (!this.guest) this.seek(at) })
    backend.on('guest', (g) => this.visit(g))
    // It can be turned up or down in Windows as well.
    addEventListener('focus', () => this.gauge())
    backend.on('ducked', (who) => { this.dip = who; this.say() })
    void backend.guest().then((g) => this.visit(g), () => {})
    changed.add((kind, k) => { if (kind === 'prefs' && k === 'curve') this.push(); if (kind === 'prefs' && k === 'dj') this.feed(); if (kind === 'prefs' && k === 'podSpeed' && this.pod && this.pod.show.speed === null) { backend.speed(this.speed); this.say() } })
    addEventListener('pagehide', () => { this.keep(false); this.mark() })
  }
  /** The episode that was on has run out. */
  private finish(p: Pod) {
    this.on = false
    // One that wouldn't play stays where it was, for another try.
    if (p.bad) { if (this.last) this.stopAfter(false); return this.say(true) }
    // It ends early if the file does, so where it got to doesn't matter.
    if (!p.done) { p.done = true; p.e = { ...p.e, place: 0, heard: true, fresh: false }; for (const f of this.spots) f(p) }
    this.set(0)
    const last = this.last
    if (last) this.stopAfter(false)
    if (!last && this.over(p)) return
    // Ready to be heard again.
    this.cue(false)
    this.say(true)
  }
}
export const player = new Player()
/** Who and what it's from, for under a title. */
export const byline = (t: Track) => (player.aside?.track === t ? [...new Set([t.artist, t.album.title])].filter((x) => x && x !== t.title).join(', ') : `${t.artist}, ${t.album.title}`)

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
