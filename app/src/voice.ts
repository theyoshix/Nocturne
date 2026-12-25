// Voice control, on the window's side: the key while Nocturne's in front, what it says on screen, and doing what was asked for when that
// takes more than a button (`order`). The listening is in `hark.rs`.
import { backend } from './backend'
import { tell } from './dom'
import { combo, keyOf } from './keys'
import { genreOf, lib, type Track } from './library'
import { player } from './player'
import { radio } from './radio'

const nice = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** Songs by a name that was asked for. An artist's are in the order of their albums. */
function named(kind: string, id: string): Track[] {
  switch (kind) {
    case 'song': return [lib.byId.get(Number(id)) ?? []].flat()
    case 'album': return lib.albums.find((a) => a.id === Number(id))?.tracks ?? []
    case 'list': { const l = lib.lists.find((x) => x.id === Number(id)); return l ? lib.songs(l) : [] }
    case 'genre': return lib.all.filter((t) => genreOf(t) === id)
    case 'artist': return lib.albums.flatMap((a) => (a.artist === id ? a.tracks : a.tracks.filter((t) => t.artist === id)))
  }
  return []
}

/** Does what was said, if it isn't something a button does. Says whether it was. */
export function order(what: string): boolean {
  const [verb, kind = '', ...rest] = what.split(':'), id = rest.join(':')
  switch (verb) {
    case 'say': case 'queue': {
      if (kind === 'station') { const s = player.kept.find((x) => x.id === Number(id)); if (s) player.tune(s); return true }
      const l = named(kind, id)
      if (!l.length) tell('There’s nothing in there.')
      else if (verb === 'queue') player.add(l)
      // One song doesn't cost you the queue. An artist or genre starts anywhere if you're shuffling.
      else if (kind === 'song') player.cut(l)
      else player.play(l, player.shuffle && kind !== 'album' ? Math.floor(Math.random() * l.length) : 0)
      return true
    }
    case 'steer': { const no = player.steer(kind === '1' ? 1 : -1); if (no) tell(no, false); return true }
    case 'vol': player.volume(Number(kind)); return true
    case 'shuffle': if (!kind) return false; player.setShuffle(kind === '1'); return true
    case 'heart': if (player.live) { if (!radio.kept(player.live.s)) void radio.heart(player.live.s) } else if (player.mine && !player.mine.love) lib.love([player.mine], true); return true
    case 'again': if (!player.live) { player.seek(0); if (!player.on) player.toggle(true) } return true
  }
  return false
}

/** Starts listening for the key, and for what comes of it. */
export function talking() {
  let held = false
  const let_go = () => { if (held) { held = false; backend.listen(false) } }
  addEventListener('keydown', (e) => {
    if (combo(e) !== keyOf('talk') || (e.target as Element).closest('input:not([type=range]), select, textarea') || document.querySelector('dialog[open]')) return
    e.preventDefault()
    if (e.repeat || held) return
    held = true; backend.listen(true)
  })
  addEventListener('keyup', (e) => { if (keyOf('talk').split('+').at(-1) === e.code) let_go() })
  addEventListener('blur', let_go)
  backend.on('hark', (h) => {
    if (h === 'on') tell('Listening…', false)
    else if (h === 'brief') tell('Hold the key while you talk.', false)
    else if (h === 'lost') tell('Didn’t catch that.', false)
    else if ('heard' in h) tell(`“${nice(h.heard)}”`, false)
    else tell(`Can’t listen: ${h.failed}.`)
  })
}
