// Linked panes: whatever the mouse points at in one pane is lit up in the others. An artist's albums on the Wall, their stars on the Star map,
// their songs in Tonight. Nothing's drawn but the change itself.
import { $$ } from './dom'
import { genreOf, lib, type Album, type Track } from './library'
import { changed, store } from './store'

/** What something on screen stands for. A name or a song is lit when it's among what's pointed at. */
export type Means = { is: 'song'; v: Track } | { is: 'album'; v: Album } | { is: 'artist' | 'genre'; v: string } | { is: 'songs'; v: () => Track[] }
interface Aim { from: Element | null; is: Means['is']; songs: Set<Track>; albums: Set<Album>; artists: Set<string>; genres: Set<string> }

const meant = new WeakMap<Element, () => Means | null>()
/** Says what something stands for. */
export const means = (e: HTMLElement, f: () => Means | null) => { meant.set(e, f); e.dataset.means = '' }

export let aim: Aim | null = null
/** For panes with drawings: hear that something else is pointed at. */
export const aims = new Set<() => void>()

const songsOf = (m: Means): Track[] => (m.is === 'song' ? [m.v] : m.is === 'album' ? m.v.tracks : m.is === 'songs' ? m.v() : lib.all.filter((t) => (m.is === 'artist' ? t.artist : genreOf(t)) === m.v))
const has = (a: Aim, m: Means) => (m.is === 'song' ? a.songs.has(m.v) : m.is === 'album' ? a.albums.has(m.v) : m.is === 'artist' ? a.artists.has(m.v) : m.is === 'genre' && a.genres.has(m.v))

let shining: Element[] = [], dimmed: Element[] = []
const show = () => {
  for (const e of shining) e.classList.remove('shines')
  for (const e of dimmed) e.classList.remove('aims')
  shining = []; dimmed = []
  if (aim) for (const p of $$('.mp:not([hidden]) > .in')) {
    let any = false
    for (const e of $$('[data-means]', p)) {
      const m = meant.get(e)?.()
      // Where it's pointed at, only other kinds of things light up: an artist's albums, but not the artist.
      if (!m || (p === aim.from && m.is === aim.is) || !has(aim, m)) continue
      e.classList.add('shines'); shining.push(e); any = true
    }
    if (any) { p.classList.add('aims'); dimmed.push(p) }
  }
  for (const f of aims) f()
}

let wait = 0, now: unknown = null
/** Points at something, or at nothing. It waits a moment, so sweeping across a list doesn't light up everything on the way. */
export function pointAt(from: Element | null, m: Means | null) {
  if (!store.prefs.linked) m = null
  const v = m && (m.is === 'songs' ? from : m.v)
  if (v === now) return
  now = v
  clearTimeout(wait)
  wait = window.setTimeout(() => {
    if (!m && !aim) return
    const l = m ? songsOf(m) : []
    aim = m && l.length ? { from: from?.closest('.mp > .in') ?? null, is: m.is, songs: new Set(l), albums: new Set(l.map((t) => t.album)), artists: new Set(l.map((t) => t.artist)), genres: new Set(l.map(genreOf)) } : null
    show()
  }, m ? 90 : 140)
}

document.addEventListener('pointerover', (e) => {
  if (!store.prefs.linked || e.buttons || e.pointerType === 'touch') return
  // Some drawings say for themselves what's pointed at.
  const e1 = (e.target as Element).closest?.('[data-means]')
  pointAt(e1 ?? null, (e1 && meant.get(e1)?.()) || null)
})
document.documentElement.addEventListener('pointerleave', () => pointAt(null, null))
document.addEventListener('pointerdown', () => pointAt(null, null))
// Lists are made anew when something's picked, and what's under the mouse then is heard of again.
lib.subs.add(() => pointAt(null, null))
changed.add((kind, k) => { if (kind === 'prefs' && k === 'linked') pointAt(null, null) })
