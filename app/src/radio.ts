// Radio: the stations on your dial, finding more, and the names of songs they've played. Nothing in here goes online unless you search,
// play something, or have a list of stations on screen, whose logos are fetched as they come into view.
import { backend, type Look, type Station } from './backend'
import { ask, sure } from './ask'
import { tell } from './dom'
import { lib, type Track } from './library'
import { parts, plain, player } from './player'

const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)
/** A song a station said it was playing. */
export interface Past { at: number; name: string; from: string; cover: string }
export interface Asked { q: string; tag: string; country: string }

/** What to offer before anything's been typed: what to show, and the directory's word for it. */
export const GENRES: [string, string][] = ['Synthwave', 'Electronic', 'Ambient', 'Chillout', 'House', 'Techno', 'Trance', 'Drum and bass', 'Lofi', 'Jazz', 'Blues', 'Soul', 'Funk', 'Hip hop', 'Reggae', 'Rock', 'Metal', 'Punk', 'Indie', 'Pop', '80s', '90s', 'Country', 'Folk', 'Classical', 'Soundtrack', 'News', 'Talk'].map((g) => [g, g.toLowerCase()])
/** Countries, by the two letters everyone uses for them. Their names come from Windows' own list, in your language. */
const PLACES = 'AR AM AU AT AZ BY BE BO BA BR BG CA CL CN CO CR HR CU CY CZ DK DO EC EG SV EE FI FR GE DE GH GR GT HN HK HU IS IN ID IE IL IT JM JP KZ KE KR LV LB LT LU MY MT MX MD ME MA NL NZ NI NG MK NO PK PA PY PE PH PL PT PR RO RU SA RS SG SK SI ZA ES LK SE CH TW TZ TH TN TR UG UA AE GB US UY UZ VE VN'.split(' ')
const names = new Intl.DisplayNames(undefined, { type: 'region' })
export const place = (code: string) => { try { return code ? (names.of(code) ?? code) : '' } catch { return code } }
/** Yours first, then the rest in order. */
export const places = () => { const own = new Intl.Locale(navigator.language).region ?? ''; return [...(PLACES.includes(own) ? [own] : []), ...PLACES.filter((c) => c !== own).sort((a, b) => place(a).localeCompare(place(b)))] }
/** How it's sent, and from where. */
export const sent = (s: Station) => [place(s.country), [s.codec, s.kbps ? `${s.kbps} kbps` : ''].filter(Boolean).join(' ')].filter(Boolean).join(', ')

// ---- logos: a few at a time, each asked for once
const looks = new Map<string, Promise<Look | null>>(), line: (() => void)[] = []
let going = 0
/** Hands the turn to whoever's next in line. */
const free = () => { const next = line.shift(); if (next) next(); else going-- }
/** `wanted` is asked when its turn comes, because the list may have been scrolled on by then. */
export async function logo(s: Station, wanted: () => boolean): Promise<Look | null> {
  if (s.cover && s.palette) return { cover: s.cover, palette: s.palette }
  if (!s.logo || looks.has(s.logo)) return looks.get(s.logo) ?? null
  if (going < 4) going++; else await new Promise<void>((f) => line.push(f))
  // Whoever asked may still be putting it on the page.
  await null
  if (looks.has(s.logo) || !wanted()) { free(); return looks.get(s.logo) ?? null }
  const l = backend.logo(s.logo, null).catch(() => null).finally(free)
  looks.set(s.logo, l)
  return l
}
/** One for keeps: drawn, if the station has none that works. */
const face = async (s: Station): Promise<Look> => (s.cover && s.palette ? { cover: s.cover, palette: s.palette } : (await backend.logo(s.logo, s.name))!)

class Radio {
  subs = new Set<(what: 'kept' | 'found' | 'log') => void>()
  /** Songs that were heard, the latest first. */
  log: Past[] = []
  asked: Asked | null = null
  found: Station[] = []
  more = false
  busy = false
  why = ''
  private turn = 0
  /** How many the directory has been asked for so far. */
  private from = 0
  private own: Map<string, Track> | null = null
  private say(what: 'kept' | 'found' | 'log') { for (const f of this.subs) f(what) }

  // ---- the dial
  kept(s: Station) { return player.kept.find((x) => x.url === s.url) }
  on(s: Station) { return player.live?.s.url === s.url }
  /** Tunes in, or pauses if it's already on. */
  play(s: Station) {
    if (this.on(s)) return player.toggle()
    player.tune(this.kept(s) ?? s)
    if (!player.live!.s.cover) void face(s).then((l) => { if (this.on(s)) player.redress({ s: l }) }, () => {})
  }
  private put(l: Station[]) { player.kept = l; this.say('kept') }
  /** Puts a station on the dial, or changes one that's there. */
  async keep(s: Station) {
    try {
      const k = await backend.keepStation({ ...s, ...(await face(s)) }), had = player.kept.some((x) => x.id === k.id)
      this.put(had ? player.kept.map((x) => (x.id === k.id ? k : x)) : [...player.kept, k])
      if (this.on(k)) player.redress({ s: k })
    } catch (e) { oops(e) }
  }
  async drop(s: Station) {
    const k = this.kept(s)
    if (!k) return
    try { await backend.dropStation(k.id); this.put(player.kept.filter((x) => x !== k)); if (this.on(k)) player.redress({ s: { id: 0 } }) } catch (e) { oops(e) }
  }
  heart(s: Station) { return this.kept(s) ? this.drop(s) : this.keep(s) }
  rename(s: Station) { void ask('Rename this station', s.name).then((name) => { if (name) void this.keep({ ...s, name }) }) }
  move(s: Station, by: number) {
    const l = [...player.kept], i = l.findIndex((x) => x.url === s.url), to = i + by
    if (i < 0 || !l[to]) return
    ;[l[i], l[to]] = [l[to], l[i]]
    this.put(l)
    void backend.orderStations(l.map((x) => x.id)).catch(oops)
  }
  /** From the radio to your songs and back. False if there's no station to go to. */
  swap(): boolean {
    if (player.live) { player.leave(player.on); return true }
    const s = player.station ?? player.kept[0]
    if (s) player.tune(this.kept(s) ?? s)
    return !!s
  }

  // ---- finding
  async find(a: Asked, more = false) {
    const me = ++this.turn, from = more ? this.from : 0
    this.asked = a; this.busy = true; this.why = ''
    if (!more) { this.found = []; this.more = false }
    this.say('found')
    try {
      const [l, rest] = await backend.findStations({ ...a, from })
      if (me !== this.turn) return
      const had = new Set(this.found.map((s) => s.url))
      this.found = [...this.found, ...l.filter((s) => !had.has(s.url))]; this.more = rest; this.from = from + 60
    } catch (e) { if (me !== this.turn) return; this.why = String(e) }
    this.busy = false
    this.say('found')
  }
  forget() { this.turn++; this.asked = null; this.found = []; this.busy = this.more = false; this.why = ''; this.say('found') }

  // ---- what's been on
  start(kept: Station[], log: string | undefined) {
    player.kept = kept
    try { this.log = JSON.parse(log ?? '[]') as Past[] } catch { /* a list that can't be read is just forgotten */ }
    player.heard.add((l) => {
      if (this.log[0]?.name === l.name && this.log[0].from === l.s.name) return
      this.log = [{ at: Date.now() / 1000, name: l.name, from: l.s.name, cover: l.s.cover }, ...this.log].slice(0, 200)
      backend.save('heard', JSON.stringify(this.log)); this.say('log')
    })
    lib.fresh.add(() => (this.own = null))
  }
  /** Your own copy of a song that was on the radio. */
  copy(name: string): Track | undefined {
    this.own ??= new Map(lib.all.map((t) => [`${plain(t.artist)}/${plain(t.title)}`, t]))
    const { title, artist } = parts(name)
    return this.own.get(`${plain(artist)}/${plain(title)}`)
  }
  clear() { void sure('Forget what the radio played?', 'The names on the list go. Nothing else does.', 'Forget them').then((yes) => { if (yes) { this.log = []; backend.save('heard', '[]'); this.say('log') } }) }
}
export const radio = new Radio()

/** Whether something typed is an address rather than words to look for. */
export const isAddress = (s: string) => /^https?:\/\/\S+$/i.test(s.trim()) || /^[\w-]+(\.[\w-]+)+(:\d+)?\/\S*$/.test(s.trim()) || /^[\w-]+(\.[\w-]+)+:\d+$/.test(s.trim())
export const fromAddress = (s: string): Station => { const url = s.trim().includes('://') ? s.trim() : `http://${s.trim()}`; return { id: 0, uuid: '', name: /\/\/([^/:]+)/.exec(url)?.[1] ?? url, url, home: '', logo: '', tags: '', country: '', codec: '', kbps: 0, clicks: 0, cover: '', palette: null } }
