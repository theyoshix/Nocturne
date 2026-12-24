// Podcasts: the shows you follow, what there is to hear, finding more, and downloads. Nothing in here goes online unless you search, follow
// or look for new episodes, download one, or have shows on screen whose pictures haven't been fetched yet. Looking for new episodes can
// also happen by itself, if you've switched that on.
import { backend, type Episode, type Fetch, type Found, type Look, type Peek, type Show } from './backend'
import { sure } from './ask'
import { many, tell } from './dom'
import { player, type Pod } from './player'
import { changed, store } from './store'

const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)
/** What to offer before you follow anything, by Apple's numbers for them. */
export const KINDS: [string, string][] = [['Comedy', '1303'], ['News', '1489'], ['True crime', '1488'], ['Technology', '1318'], ['Science', '1533'], ['History', '1487'], ['Society', '1324'], ['Music', '1310'], ['Business', '1321'], ['Arts', '1301'], ['Education', '1304'], ['Health', '1512'], ['Sports', '1545'], ['TV and film', '1309'], ['Fiction', '1483'], ['Leisure', '1502']]
export const SPEEDS = [0.8, 1, 1.1, 1.2, 1.3, 1.5, 1.7, 2, 2.5, 3]
export const times = (v: number) => `${+v.toFixed(2)}×`
/** How often it looks by itself, in seconds. */
const EVERY = 6 * 3600
export interface Asked { q: string; kind: string }
/** The show that's open: one you follow, or one you're only looking at. */
export interface Open { id: number | null; url: string; name: string; by: string; about: string; home: string; art: string; cover: string; list: Episode[] | null; why: string }
export type What = 'shows' | 'found' | 'open' | 'job'

// ---- pictures: a few at a time, each asked for once
const looks = new Map<string, Promise<Look | null>>(), line: (() => void)[] = []
let going = 0
const free = () => { const next = line.shift(); if (next) next(); else going-- }
/** `wanted` is asked when its turn comes, because the list may have been scrolled on by then. */
export async function art(url: string, wanted: () => boolean): Promise<Look | null> {
  if (!url || looks.has(url)) return looks.get(url) ?? null
  if (going < 4) going++; else await new Promise<void>((f) => line.push(f))
  // Whoever asked may still be putting it on the page.
  await null
  if (looks.has(url) || !wanted()) { free(); return looks.get(url) ?? null }
  const l = backend.logo(url, null).catch(() => null).finally(free)
  looks.set(url, l)
  return l
}

class Pods {
  subs = new Set<(what: What) => void>()
  shows: Show[] = []
  /** What there is to hear, in the order to hear it. */
  wait: Episode[] = []
  /** Downloads that aren't finished. */
  jobs = new Map<number, Fetch>()
  /** How many shows have been asked for new episodes, out of how many. */
  looking: [number, number] | null = null
  asked: Asked | null = null
  found: Found[] = []
  busy = false
  why = ''
  open: Open | null = null
  /** Shows being followed right now, by address. */
  joining = new Set<string>()
  private turn = 0
  private page = 0
  /** An episode to play once it's here, unless something else was picked since. */
  private next: { id: number; picks: number; at?: number } | null = null
  private timer = 0
  private say(what: What) { for (const f of this.subs) f(what) }

  show(id: number) { return this.shows.find((s) => s.id === id) }
  follows(url: string) { return this.shows.find((s) => s.url === url) }
  on(e: Episode) { return player.pod?.e.id === e.id }
  speed(s: Show) { return s.speed ?? store.prefs.podSpeed }
  /** What there is to hear, without the one that's on. */
  get ahead() { return this.wait.filter((e) => !this.on(e) && this.show(e.show)) }

  // ---- keeping up with what's changed
  private async again() {
    try {
      const [s, w] = await Promise.all([backend.shows(), backend.waiting()]), id = this.open?.id
      this.shows = s; this.wait = w
      const p = player.pod, on = p && this.show(p.show.id)
      if (p && on && (on.name !== p.show.name || on.speed !== p.show.speed || on.cover !== p.show.cover)) player.repod(on, p.e)
      this.say('shows')
      if (id) { const l = await backend.episodes(id), x = this.show(id); if (this.open?.id === id) { if (x) { this.open = { ...this.open, ...x, list: l }; this.say('open') } else this.close() } }
    } catch (e) { oops(e) }
  }
  /** One episode's different. The counts are fetched again, a moment later so that several at once only do it once. */
  private put(e: Episode) {
    const swap = (l: Episode[]) => l.map((x) => (x.id === e.id ? e : x))
    this.wait = swap(this.wait)
    if (this.open?.list) this.open = { ...this.open, list: swap(this.open.list) }
    const p = player.pod
    if (p?.e.id === e.id) p.e = e
    this.soon()
  }
  private later = 0
  private soon() { clearTimeout(this.later); this.later = window.setTimeout(() => void this.again(), 150) }

  // ---- finding
  async find(a: Asked) {
    const me = ++this.turn
    this.asked = a; this.busy = true; this.why = ''; this.found = []; this.open = null; this.page++
    this.say('found')
    try { const l = await backend.findShows({ ...a, country: new Intl.Locale(navigator.language).region ?? 'US' }); if (me !== this.turn) return; this.found = l } catch (e) { if (me !== this.turn) return; this.why = String(e) }
    this.busy = false
    this.say('found')
  }
  forget() { this.turn++; this.asked = null; this.found = []; this.busy = false; this.why = ''; this.say('found') }

  // ---- one show
  /** Opens a show you follow. */
  see(s: Show) {
    const me = ++this.page
    this.open = { ...s, list: this.open?.id === s.id ? this.open.list : null, why: '' }
    this.say('open')
    backend.episodes(s.id).then((list) => { if (me === this.page && this.open) { this.open = { ...this.open, list }; this.say('open') } }, (e) => this.lost(me, e))
  }
  private lost(me: number, e: unknown) { if (me === this.page && this.open) { this.open = { ...this.open, list: [], why: String(e) }; this.say('open') } }
  /** Has a look at one from its feed, before you follow it. */
  peek(url: string, f?: Found) {
    const s = this.follows(url)
    if (s) return this.see(s)
    const me = ++this.page
    this.open = { id: null, url, name: f?.name ?? url, by: f?.by ?? '', about: '', home: '', art: f?.art ?? '', cover: '', list: null, why: '' }
    this.say('open')
    backend.peekShow(url).then((p: Peek) => {
      if (me !== this.page) return
      const had = p.id !== null && this.show(p.id)
      if (had) return this.see(had)
      this.open = { ...p, id: null, cover: '', list: p.episodes, why: '' }
      this.say('open')
    }, (e) => this.lost(me, e))
  }
  close() { this.page++; this.open = null; this.say('open') }
  async follow(url: string, name: string) {
    if (this.joining.has(url)) return
    this.joining.add(url); this.say('found'); this.say('open')
    // Its page can still be loading, and then turn out to go by another address.
    const page = this.page, on = this.open?.url === url
    try {
      const s = await backend.followShow(url), here = on ? page === this.page : this.open?.url === url
      this.shows = [...this.shows.filter((x) => x.id !== s.id), s]
      if (here) this.see(s)
      tell(`Following “${s.name}”.`, false)
      this.auto()
    } catch (e) { tell(`Couldn’t follow ${name}: ${e}.`) }
    this.joining.delete(url)
    this.say('found'); this.say('open')
    await this.again()
  }
  async drop(s: Show) {
    if (!await sure(`Stop following “${s.name}”?`, `${s.got ? `${many(s.got, 'downloaded episode')} ${s.got === 1 ? 'is' : 'are'} deleted, and Nocturne` : 'Nocturne'} forgets what you’ve heard of it. You can follow it again whenever you like.`, 'Stop following')) return
    if (player.pod?.show.id === s.id) player.leave(player.on && player.queue.length > 0)
    try { await backend.dropShow(s.id) } catch (e) { oops(e) }
    if (this.open?.id === s.id) this.close()
    await this.again()
  }

  // ---- new episodes
  /** Asks every show for new episodes, or only one. */
  async look(s?: Show, quiet = false) {
    if (this.looking || !this.shows.length) return
    this.looking = [0, s ? 1 : this.shows.length]
    this.say('shows')
    let n: number | null = null
    try { n = await backend.lookShows(s?.id ?? null) } catch (e) { if (!quiet) oops(e) }
    this.looking = null
    await this.again()
    if (quiet || n === null) return
    const l = this.shows.filter((x) => x.trouble && (!s || x.id === s.id)), lost = l.length === 1 ? ` Couldn’t look at “${l[0].name}”: ${l[0].trouble}.` : l.length ? ` ${many(l.length, 'show')} couldn’t be reached: ${l.slice(0, 3).map((x) => x.name).join(', ')}${l.length > 3 ? ' and more' : ''}.` : ''
    tell(`${n ? many(n, 'new episode') : 'Nothing new'}.${lost}`, !!lost && !n)
  }
  /** Sets the one timer there is, for when the shows are next due a look. None at all unless it's switched on. */
  private auto() {
    clearTimeout(this.timer)
    if (!store.prefs.podLook || !this.shows.length) return
    const oldest = Math.min(...this.shows.map((s) => s.looked)), left = oldest + EVERY - Date.now() / 1000
    // Never right at the start, and not over and over if one can't be reached.
    this.timer = window.setTimeout(() => { this.tried = Date.now(); void this.look(undefined, true).then(() => this.auto()) }, Math.max(20, left, (this.tried - Date.now()) / 1000 + (this.tried ? 3600 : 0)) * 1000)
  }
  private tried = 0

  // ---- hearing and downloading
  /** Plays an episode, or pauses it if it's on. One that isn't here yet is downloaded first. */
  play(e: Episode, at?: number) {
    if (this.on(e) && at === undefined) return player.toggle()
    if (this.on(e)) { player.seek(at!); if (!player.on) player.toggle(true); return }
    const s = this.show(e.show)
    if (!s) return
    if (e.got) { this.next = null; return player.hear(s, e, true, at) }
    this.next = { id: e.id, picks: player.picks, at }
    if (this.jobs.get(e.id)?.state !== 'coming') { backend.fetchEpisode(e.id, true); tell(`Downloading “${e.title}”. It plays as soon as it’s here.`, false) } else tell(`“${e.title}” plays as soon as it’s here.`, false)
  }
  /** Whether it's going to play once it's here. */
  due(e: Episode) { return this.next?.id === e.id && this.next.picks === player.picks }
  fetch(...l: Episode[]) { for (const e of l) if (!e.got && !this.jobs.has(e.id)) backend.fetchEpisode(e.id, false) }
  stop(e: Episode) { if (this.next?.id === e.id) this.next = null; backend.stopFetch(e.id) }
  async bin(e: Episode) {
    if (this.on(e)) player.leave(player.on && player.queue.length > 0)
    try { this.put(await backend.dropEpisode(e.id)) } catch (x) { oops(x) }
  }
  async mark(l: Episode[], heard: boolean) {
    const ids = l.filter((e) => e.heard !== heard || e.place || e.fresh).map((e) => e.id)
    if (!ids.length) return
    try { await backend.markEpisodes(ids, heard) } catch (e) { return oops(e) }
    const p = player.pod
    if (p && ids.includes(p.e.id)) p.e = { ...p.e, heard, place: 0, fresh: false }
    if (heard && store.prefs.podTidy) for (const e of l) if (e.got && !this.on(e)) await this.bin(e)
    await this.again()
  }
  /** How fast a show goes. Null goes back to the usual speed. */
  async pace(s: Show, v: number | null) {
    try { await backend.showSpeed(s.id, v) } catch (e) { return oops(e) }
    this.shows = this.shows.map((x) => (x.id === s.id ? { ...x, speed: v } : x))
    const p = player.pod, now = this.show(s.id)
    if (p && now && p.show.id === s.id) player.repod(now, p.e)
    this.say('shows'); if (this.open?.id === s.id) this.say('open')
  }
  /** One step faster or slower, for keys. */
  step(by: number) {
    const p = player.pod
    if (!p) return
    const now = player.speed, to = by > 0 ? SPEEDS.find((v) => v > now + 0.01) : SPEEDS.findLast((v) => v < now - 0.01)
    if (to) { void this.pace(p.show, to); tell(`${times(to)} speed.`, false) }
  }
  /** Brings a show to the front, from anywhere. */
  front(s: Show) { this.bring(); this.see(s) }
  /** Puts the Podcasts pane on screen, if it isn't. */
  bring = () => {}
  /** From the podcast to your songs and back. False if there's nothing to go to. */
  swap(): boolean {
    if (player.pod) { player.leave(player.on); return true }
    const was = player.episode, e = (was && this.wait.find((x) => x.id === was.e.id)) ?? this.wait.find((x) => x.got)
    if (e) this.play(e)
    return !!e
  }
  /** What comes after an episode: another of the same show, your songs, or quiet. */
  private after(p: Pod): boolean {
    const { podAfter, podTidy } = store.prefs, e = p.e, s = this.show(p.show.id) ?? p.show
    const next = podAfter === 'next' ? this.wait.filter((x) => x.show === s.id && x.id !== e.id && x.got && !x.heard).sort((a, b) => a.at - b.at || a.id - b.id)[0] : undefined
    if (next) player.hear(s, next)
    else if (podAfter === 'songs' && player.queue.length) player.leave(true)
    else if (podTidy) player.leave(false)
    else return false
    if (podTidy) void backend.dropEpisode(e.id).then((x) => this.put(x), oops)
    return true
  }

  // ---- lists from and for other apps
  async read() {
    try {
      const r = await backend.readShows()
      if (!r) return
      const [added, had, lost] = r
      tell([added ? `Now following ${many(added, 'more podcast')}.` : 'Nothing new on that list.', had && `You already had ${had}.`, lost && `${lost} couldn’t be reached.`].filter(Boolean).join(' '), false)
    } catch (e) { oops(e) }
    this.looking = null
    await this.again(); this.auto()
  }
  async write() { try { const n = await backend.writeShows(); if (n) tell(`Saved a list of ${many(n, 'podcast')}.`, false) } catch (e) { oops(e) } }

  start(shows: Show[], waiting: Episode[]) {
    this.shows = shows; this.wait = waiting
    player.over = (p) => this.after(p)
    player.spots.add((p) => {
      if (p.done) void backend.markEpisodes([p.e.id], true).catch(oops); else backend.spot(p.e.id, p.e.place)
      // Drawn as it goes, without asking for everything again.
      const swap = (l: Episode[]) => l.map((x) => (x.id === p.e.id ? { ...p.e, got: x.got } : x))
      this.wait = this.wait.some((x) => x.id === p.e.id) ? swap(this.wait) : [p.e, ...this.wait]
      if (p.done) this.wait = this.wait.filter((x) => x.id !== p.e.id)
      if (this.open?.list) this.open.list = swap(this.open.list)
      this.shows = this.shows.map((s) => (s.id !== p.show.id ? s : { ...s, strip: s.strip.map((x) => (x[0] === p.e.id ? [x[0], x[1], x[1] ? Math.min(1, p.e.place / x[1]) : 0, (p.e.heard ? 1 : 0) | (x[3] & 4)] : x)) }))
      this.say('job')
      if (p.done) this.soon()
    })
    backend.on('fetch', (f) => {
      if (f.state === 'waiting' || f.state === 'coming') { this.jobs.set(f.id, f); return this.say('job') }
      this.jobs.delete(f.id)
      const next = this.next?.id === f.id ? this.next : null
      if (next) this.next = null
      if (f.state === 'failed') tell(`That download didn’t work: ${f.note}.`)
      if (f.e) {
        this.put(f.e)
        const s = this.show(f.e.show)
        if (next && s && next.picks === player.picks) player.hear(s, f.e, true, next.at)
      }
      this.say('job')
    })
    backend.on('looked', (n) => { this.looking = n[0] < n[1] ? n : null; this.say('shows') })
    changed.add((kind, k) => { if (kind !== 'prefs') return; if (k === 'podLook') this.auto(); if (k === 'podSpeed') this.say('shows') })
    this.auto()
  }
}
export const pods = new Pods()
