// The want list: songs you heard on the radio or in another app, and don't have yet. Each is ticked off by itself once it's in your library.
import { backend, type Want } from './backend'
import { many, tell } from './dom'
import { lib } from './library'
import { parts, plain, player } from './player'
import { radio } from './radio'

export type Wish = Pick<Want, 'title' | 'artist' | 'album' | 'source' | 'cover'>
/** Where music's sold as files you keep. Nothing's looked up until you pick one, and then it opens in your browser. */
export const STORES: [string, (q: string) => string][] = [['Bandcamp', (q) => `https://bandcamp.com/search?item_type=t&q=${q}`], ['Qobuz', (q) => `https://www.qobuz.com/us-en/search/tracks/${q}`]]

class Wants {
  list: Want[] = []
  subs = new Set<() => void>()
  private put(l: Want[]) { this.list = l; for (const f of this.subs) f(); for (const f of lib.marked) f() }
  private async ask(l: Promise<Want[]>) { try { this.put(await l); return true } catch (e) { tell(`Couldn’t do that: ${e}.`); return false } }
  start() {
    void this.ask(backend.wants())
    backend.on('got', (l) => {
      if (!l.length) return
      void this.ask(backend.wants())
      const ids = l.map((w) => w.got!)
      tell(l.length === 1 ? `“${l[0].title}” was on your want list. You have it now.` : `${many(l.length, 'song')} from your want list turned up.`, false, { say: 'Play', run: () => player.play(ids.flatMap((id) => lib.byId.get(id) ?? [])) })
    })
  }
  has(title: string, artist: string) { const t = plain(title), a = plain(artist); return this.list.find((w) => plain(w.title) === t && plain(w.artist) === a) }
  /** What's on that you don't have, from a station or from another program. */
  on(): Wish | null {
    const g = player.guest, l = player.live
    if (g) return g.mine ? null : { title: g.g.title, artist: g.g.artist, album: g.g.album, source: g.g.name, cover: g.g.cover }
    if (!l?.name || radio.copy(l.name)) return null
    return { ...parts(l.name), album: '', source: l.s.name, cover: l.s.cover }
  }
  async add(w: Wish) { if (await this.ask(backend.want(w))) { const x = this.has(w.title, w.artist); tell(`“${w.title}” is on your want list.`, false, x && { say: 'Undo', run: () => void this.drop([x.id]) }) } }
  drop(ids: number[]) { return this.ask(backend.unwant(ids)) }
  flip(w: Wish) { const had = this.has(w.title, w.artist); return had ? this.drop([had.id]) : this.add(w) }
}
export const wants = new Wants()
