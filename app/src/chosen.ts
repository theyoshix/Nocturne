// Songs picked out together, with Ctrl, Shift or Ctrl+A. Every list shows the same ones, because they all show the same songs.
import { lib, type Track } from './library'
import { store } from './store'

const picked = new Set<Track>()
/** Where a stretch picked with Shift starts. */
let from = 0
/** Hears when other songs are picked. */
export const picks = new Set<() => void>()
const say = () => { for (const f of picks) f() }

export const isPicked = (t: Track) => picked.has(t)
/** The picked songs, in the order they're listed. */
export const pickedSongs = () => (picked.size ? lib.items.filter((t) => picked.has(t)) : [])
/** The picked ones, if this is one of several. Otherwise nothing. */
export const amongPicked = (t: Track) => (picked.size > 1 && picked.has(t) ? pickedSongs() : [])
export function unpick() { if (picked.size) { picked.clear(); say() } }
export function pickAll() { for (const t of lib.items) picked.add(t); say() }
/** Everything from where the last pick was to here. */
export function pickTo(i: number, more = false) {
  if (!more) picked.clear()
  from = Math.min(from, lib.items.length - 1)
  for (let k = Math.min(from, i); k <= Math.max(from, i); k++) picked.add(lib.items[k])
  say()
}
/** Where a stretch would start if Shift were held now. */
export const pickFrom = (i: number) => { from = i }
/** Whether a click was for picking, having done it. */
export function picking(e: MouseEvent, i: number): boolean {
  if (e.shiftKey) { pickTo(i, e.ctrlKey); return true }
  if (e.ctrlKey) { const t = lib.items[i]; if (!picked.delete(t)) picked.add(t); from = i; say(); return true }
  from = i
  // When it takes two clicks to play, one is for picking.
  if (store.prefs.taps === 2 && e.detail < 2) { picked.clear(); picked.add(lib.items[i]); say(); return true }
  unpick()
  return false
}
// Songs that aren't listed any more can't stay picked: nobody would see what they're about to change.
lib.subs.add(() => { if (!picked.size) return; const here = new Set(lib.items), n = picked.size; for (const t of picked) if (!here.has(t)) picked.delete(t); if (picked.size !== n) say() })
