// Playing on the phone. The phone's own audio player does the work, so songs keep going with the screen off, and the lock screen can control them.
import { tell } from '../dom'
import { cover, lib, type Track } from '../library'
import { tint } from '../theme'
import { post } from './far'

const au = new Audio()
const media = 'mediaSession' in navigator ? navigator.mediaSession : null
/** What counts as a play, from the PC's settings. */
export const rules = { part: 0.5, secs: 240 }

class Play {
  queue: Track[] = []
  i = 0
  shuffle = false
  repeat: 'off' | 'all' | 'one' = 'off'
  /** Hear about another song, or playing and pausing. */
  subs = new Set<() => void>()
  /** Hear about time passing. */
  ticks = new Set<() => void>()
  /** The order before it was shuffled. */
  private plain: Track[] = []
  private heard = 0
  private counted = false
  private last = 0
  private here = 0
  private failed = 0
  /** Where to begin, once it's loaded. */
  private from = 0

  get track(): Track | undefined { return this.queue[this.i] }
  get on() { return !au.paused }
  get t() { return this.from || au.currentTime }
  get long() { return this.track?.duration || 0 }

  constructor() {
    au.preload = 'auto'
    au.onplay = au.onpause = () => { if (media) media.playbackState = this.on ? 'playing' : 'paused'; this.last = au.currentTime; this.say() }
    au.onloadedmetadata = () => { if (this.from) { au.currentTime = this.from; this.from = 0 } this.place() }
    au.onplaying = () => { this.failed = 0; this.place() }
    au.onseeked = () => { this.last = au.currentTime; this.place() }
    au.ontimeupdate = () => {
      const d = au.currentTime - this.last
      this.last = au.currentTime
      if (d > 0 && d < 3) this.heard += d
      // The PC stays awake while somebody's listening from here.
      if (this.on && Date.now() - this.here > 45_000) { this.here = Date.now(); void post('/api/here').catch(() => {}) }
      for (const f of this.ticks) f()
    }
    au.onended = () => { if (this.repeat === 'one') { this.report(); au.currentTime = 0; void au.play() } else if (this.i + 1 < this.queue.length || this.repeat === 'all') this.go(1); else { this.report(); this.say() } }
    au.onerror = () => void this.trouble()
    if (media) {
      const on = (what: MediaSessionAction, f: MediaSessionActionHandler) => { try { media.setActionHandler(what, f) } catch { /* not on this phone */ } }
      on('play', () => this.toggle(true)); on('pause', () => this.toggle(false)); on('nexttrack', () => this.go(1)); on('previoustrack', () => this.go(-1))
      on('seekto', (e) => { if (e.seekTime !== undefined) this.seek(e.seekTime) })
    }
    addEventListener('pagehide', () => { this.report(); this.keep() })
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.keep() })
  }
  private say() { for (const f of this.subs) f() }
  /** Is it the PC that's gone, or only this song? */
  private async trouble() {
    if (!this.track) return
    const there = await fetch('/api/here', { method: 'POST' }).then((r) => r.ok, () => false)
    this.say()
    if (!there) return tell('Can’t reach your PC.')
    tell(`Couldn’t play ${this.track.title}.`)
    if (++this.failed < 4 && this.i + 1 < this.queue.length) this.go(1)
  }
  private place() { if (media && this.long && Number.isFinite(au.currentTime)) try { media.setPositionState({ duration: this.long, position: Math.min(this.long, au.currentTime), playbackRate: 1 }) } catch { /* it's between songs */ } }
  /** Tells the PC how much of the song was heard, for play counts and the history. */
  private report() {
    const t = this.track, secs = this.heard, done = !this.counted && !!t && secs >= Math.min(rules.part * t.duration, rules.secs)
    this.heard = 0
    if (!t || secs < 5) return
    if (done) { this.counted = true; t.plays++; t.month++; t.played = Date.now() / 1000 }
    void post('/api/heard', { id: t.id, secs, done }).catch(() => {})
  }
  private load(play: boolean, from = 0) {
    const t = this.track
    if (!t) return
    this.counted = false; this.last = 0; this.from = from
    au.src = `/song/${t.id}`
    if (play) au.play().catch(() => {})
    tint(t.album.palette)
    if (media) media.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album.title, artwork: [{ src: cover(t.album, 640), sizes: '640x640', type: 'image/jpeg' }] })
    this.say()
  }
  private mix(l: Track[], first: Track | undefined) { const rest = l.filter((t) => t !== first); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]] } return first ? [first, ...rest] : rest }
  /** Plays a list from one of its songs, or all of it shuffled. */
  start(l: Track[], at: Track | null) {
    this.report()
    if (!at) this.shuffle = true
    this.plain = [...l]
    this.queue = this.shuffle ? this.mix(l, at ?? undefined) : [...l]
    this.i = this.shuffle ? 0 : Math.max(0, l.indexOf(at!))
    this.load(true); this.keep()
  }
  to(i: number) { this.report(); this.i = i; this.load(true); this.keep() }
  go(by: number) {
    // Back starts the song over first, once it's under way.
    if (by < 0 && (this.t > 4 || (!this.i && this.repeat !== 'all'))) return this.seek(0)
    const n = this.queue.length
    if (n) this.to((this.i + by + n) % n)
  }
  toggle(on = !this.on) { if (!this.track) return; if (!on) return au.pause(); if (au.error || !au.src) this.load(true, this.t); else au.play().catch(() => {}) }
  seek(t: number) { if (au.readyState) au.currentTime = t; else this.from = t; for (const f of this.ticks) f() }
  setShuffle() {
    const t = this.track
    this.shuffle = !this.shuffle
    if (t) { this.queue = this.shuffle ? this.mix(this.plain, t) : [...this.plain]; this.i = Math.max(0, this.queue.indexOf(t)) }
    this.say(); this.keep()
  }
  setRepeat() { this.repeat = ({ off: 'all', all: 'one', one: 'off' } as const)[this.repeat]; this.say(); this.keep() }
  /** Next up, or at the end. */
  add(t: Track, next: boolean) { if (!this.track) return this.start([t], t); this.queue.splice(next ? this.i + 1 : this.queue.length, 0, t); this.plain.push(t); this.say(); this.keep(); tell(next ? 'Playing next.' : 'Added to the queue.') }
  /** Remembered for when the page is opened again. */
  private keep() { try { localStorage.setItem('play', JSON.stringify({ ids: this.queue.map((t) => t.id), plain: this.plain.map((t) => t.id), i: this.i, t: this.t, shuffle: this.shuffle, repeat: this.repeat })) } catch { /* no room */ } }
  back() {
    try {
      const k = JSON.parse(localStorage.getItem('play') ?? 'null') as { ids: number[]; plain: number[]; i: number; t: number; shuffle: boolean; repeat: Play['repeat'] } | null
      if (!k) return
      const was = k.ids[k.i], of = (l: number[]) => l.flatMap((id) => lib.byId.get(id) ?? [])
      this.queue = of(k.ids); this.plain = of(k.plain); this.shuffle = k.shuffle; this.repeat = k.repeat; this.i = Math.max(0, this.queue.findIndex((t) => t.id === was))
      this.load(false, k.t)
    } catch { /* nothing worth keeping */ }
  }
  /** The library was read again: the same songs, from the new one. */
  renew() { const now = this.track?.id, of = (l: Track[]) => l.flatMap((t) => lib.byId.get(t.id) ?? []); this.queue = of(this.queue); this.plain = of(this.plain); const i = this.queue.findIndex((t) => t.id === now); if (i >= 0) this.i = i; else this.i = Math.min(this.i, Math.max(0, this.queue.length - 1)); this.say() }
}
export const play = new Play()
