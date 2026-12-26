// The model that finds the singing for karaoke. It's a download, so it's only fetched once you've said so.
import { sure } from './ask'
import { backend } from './backend'
import { tell } from './dom'
import { setPrefs, store } from './store'

const size = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`)
class Singer {
  /** `at` is how much of it has come, 0 to 1, or null when it isn't coming. */
  have = false; all = 0; songs = 0; at: number | null = null
  readonly subs = new Set<() => void>()
  constructor() { backend.on('singer', ([n, of]) => { if (this.at !== null && of) { this.at = n / of; this.say() } }) }
  private say() { for (const f of this.subs) f() }
  get size() { return size(this.all) }
  get kept() { return size(this.songs) }
  async look() { const [have, all, songs] = await backend.singer(); this.have = have; this.all = all; this.songs = songs; this.say() }
  async fetch() {
    if (this.at !== null) return
    this.at = 0; this.say()
    // Stopping it isn't a problem, so that says nothing.
    try { await backend.getSinger(); tell('Karaoke is ready.', false) } catch (e) { if (e) tell(String(e)) }
    this.at = null
    await this.look()
  }
  async drop(model: boolean) { await backend.dropSinger(model); if (this.at === null) await this.look() }
  /** Karaoke's been switched on. The first time, asks whether to fetch it. Without it there's still the rougher way. */
  async offer() {
    await this.look()
    if (this.have || this.at !== null || store.prefs.singer) return
    setPrefs({ singer: true })
    if (await sure('Download the vocal model?', `${this.size}, from GitHub. Removes vocals much more cleanly. Also in Settings, under Lyrics.`, 'Download', false)) void this.fetch()
  }
}
export const singer = new Singer()
