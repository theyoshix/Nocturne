// After a while in the tray the window goes altogether, and gives its memory back. Rust looks after the music until the window's wanted
// again (`away.rs`), and then it picks up where it was: the same songs, search, size and chat.
import { backend, type Shape } from './backend'
import { clock } from './clock'
import { lib, type Pick } from './library'
import { luna, type Bit } from './lunaris'
import { player } from './player'
import { pods } from './podcasts'

/** What the window leaves for itself. Albums and playlists go by their numbers. */
interface Bag { size: Shape; q: string; pick: Partial<Record<Pick, string | number>>; talk: Bit[] }

/** Things only the window knows about: a sleep timer, a journey with a clock, an episode that's playing, a download, a question, a half-filled form. */
const busy = () => !!player.sleepAt || !!clock.mood || player.last || (player.on && !!player.pod) || luna.tied || pods.jobs.size > 0 || !!document.querySelector('dialog[open]:not(.prefs)')

/** Everything it takes to go on from here. */
export function pack(size: Shape, talk: Bit[]) {
  const bag: Bag = { size, q: lib.q, pick: Object.fromEntries(Object.entries(lib.pick).map(([k, v]) => [k, typeof v === 'object' ? v.id : v])), talk }
  return { ...player.hand(), shape: size, bag: JSON.stringify(bag) }
}
/** `size` also puts away whatever the window's better off without. */
export function away(size: () => Shape) {
  backend.on('leave', () => {
    if (busy()) return
    backend.leave(pack(size(), luna.packed()))
  })
}
/** Puts back what was left, and says how big the window was. */
export function unpackBag(s: string): Shape {
  let b: Bag
  try { b = JSON.parse(s) as Bag } catch { return 'full' }
  lib.q = b.q
  for (const [k, v] of Object.entries(b.pick) as [Pick, string | number][]) {
    const x = k === 'album' ? lib.albums.find((a) => a.id === v) : k === 'list' ? lib.lists.find((l) => l.id === v) : v
    if (x !== undefined) lib.pick[k] = x
  }
  lib.build()
  luna.talk = b.talk
  return b.size
}
