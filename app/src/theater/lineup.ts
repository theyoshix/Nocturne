// What a scene has to show: the queue, or the stations you keep. An episode or another program's song is there by itself.
import { backend } from '../backend'
import { cover, type Track } from '../library'
import { kind, player } from '../player'

export interface Entry { title: string; artist: string; /** Its album and year, if there's any telling. */ from: string; genre: string; src: string; palette: readonly string[]; /** Plays it, or pauses it if it's what's on. */ go(): void }
const entry = (t: Track, go: () => void): Entry => ({ title: t.title, artist: t.artist, from: [t.album.title, t.year || ''].filter((x) => x && x !== t.title).join(', '), genre: t.genre ?? '', src: t.album.cover && cover(t.album, 640), palette: t.album.palette ?? [], go })

/** How many there are, which one's on, and a way to look one up. */
export function lineup(): [n: number, i: number, at: (k: number) => Entry] {
  const live = player.live, l = player.kept, on = live ? l.findIndex((s) => s.url === live.s.url) : -1, flip = () => player.toggle()
  if (on >= 0) return [l.length, on, (k) => (k === on ? entry(live!.track, flip) : { title: l[k].name, artist: kind(l[k]), from: '', genre: l[k].tags, src: l[k].cover && backend.cover(l[k].cover, 640), palette: l[k].palette ?? [], go: () => player.tune(l[k]) })]
  if (player.aside) return [1, 0, () => entry(player.aside!.track, flip)]
  const q = player.queue
  return [q.length, player.i, (k) => entry(q[k], k === player.i ? flip : () => player.play(q, k))]
}
