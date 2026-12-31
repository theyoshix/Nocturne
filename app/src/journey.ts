// Journeys: a playlist that gets from one song to another. Every song in between suits where the way is by then, and follows well from the
// one before it. It goes by what's known from listening to them (src-tauri/src/audio/ears.rs), and nothing's looked up.
import { clamp } from './dom'
import { stretch } from './galaxy'
import { fifth, type Track } from './library'
import { store } from './store'

export type Form = 'straight' | 'climb' | 'dip' | 'waves'
/** How much livelier or calmer it gets on the way than a straight line would be. */
export const FORMS: Record<Form, [name: string, lift: (f: number) => number]> = {
  straight: ['Straight', () => 0], climb: ['Climb', (f) => 34 * Math.sin(Math.PI * f ** 1.5)], dip: ['Dip', (f) => -34 * Math.sin(Math.PI * f)], waves: ['Waves', (f) => 20 * Math.sin(f * Math.PI * 4)],
}
export const LENGTHS: Record<number, string> = { 30: '30 min', 60: '1 h', 120: '2 h' }

/** Songs without a beat go with anything, but not as well. */
const tempo = (a: number, b: number) => (a && b ? stretch(a, b) : a === b ? 0 : 0.14)
/** How many steps apart two keys are around the circle of fifths. */
const steps = (a: Track, b: Track) => { if (a.key < 0 || b.key < 0) return 2; const d = Math.abs(fifth(a.key) - fifth(b.key)), n = Math.min(d, 12 - d); return n + (n && a.key < 12 !== b.key < 12 ? 0.5 : 0) }
/** How far apart two songs sound. */
export const apart = (a: Track, b: Track) => (tempo(a.bpm, b.bpm) * 6) ** 2 + ((a.energy - b.energy) / 22) ** 2 + steps(a, b) * 0.42

/** Whether two tempos are close enough to be mixed on the beat. Half or twice as fast is fine too. The same as `APART` in blend.rs. */
export const meets = (a: number, b: number) => { const d = Math.abs(Math.log2(a / b)); return !!a && !!b && Math.min(d, Math.abs(d - 1)) <= Math.log2(1.06) }
/** With Mix on, a journey would rather go through songs that can be. */
export const rough = (a: Track, b: Track) => (store.audio.between === 'mix' && !meets(a.bpm, b.bpm) ? 1.5 : 0)

/** How many routes are kept at every step, and how many songs are tried for the next one. */
const ROUTES = 36, TRIES = 70
interface Route { cost: number; t: Track | null; up: Route | null }

/** The way through every stop, about as long as asked. `from` is what it can pick from. */
export function journey(stops: Track[], from: Track[], minutes: number, form: Form): Track[] {
  if (stops.length < 2) return [...stops]
  const pool = from.filter((t) => t.energy && !stops.includes(t)), secs = [...pool, ...stops].map((t) => t.duration).sort((a, b) => a - b), usual = secs[secs.length >> 1] || 210
  const n = clamp(Math.round((minutes * 60) / usual), stops.length, pool.length + stops.length), legs = stops.length - 1, lift = FORMS[form][1], out = [stops[0]], used = new Set<Track>()
  for (let g = 0; g < legs; g++) {
    const a = stops[g], b = stops[g + 1], first = Math.round((g * (n - 1)) / legs), many = Math.round(((g + 1) * (n - 1)) / legs) - first
    let best: Route[] = [{ cost: 0, t: null, up: null }]
    for (let i = 1; i < many; i++) {
      const f = i / many, energy = clamp(a.energy + (b.energy - a.energy) * f + lift((first + i) / (n - 1)), 3, 98), bpm = a.bpm && b.bpm ? a.bpm * (b.bpm / a.bpm) ** f : 0
      const suit = nearest(pool, TRIES, (t) => (used.has(t) ? Infinity : ((t.energy - energy) / 14) ** 2 + (bpm ? (tempo(t.bpm, bpm) * 5) ** 2 : 0) + (t.genre === a.genre || t.genre === b.genre ? 0 : 0.25)))
      const next: Route[] = []
      for (const r of best) {
        const had = new Set<Track>(); for (let q: Route | null = r; q?.t; q = q.up) had.add(q.t)
        const last = r.t ?? a, before = r.up?.t ?? (r.t ? a : out.at(-2))
        for (const [t, cost] of suit) if (!had.has(t)) next.push({ t, up: r, cost: r.cost + cost + apart(last, t) + rough(last, t) + (t.artist === last.artist || t.artist === before?.artist ? 3 : 0) + (t.genre === last.genre ? 0 : 0.5) + (i === many - 1 ? apart(t, b) + rough(t, b) + (t.artist === b.artist ? 3 : 0) : 0) })
      }
      if (!next.length) break
      best = next.sort((p, q) => p.cost - q.cost).slice(0, ROUTES)
    }
    const way: Track[] = []; for (let q: Route | null = best[0]; q?.t; q = q.up) way.unshift(q.t)
    for (const t of way) used.add(t)
    out.push(...way, b)
  }
  return out
}
/** The `n` with the lowest cost, best first, without sorting all of them. */
export function nearest(l: Track[], n: number, cost: (t: Track) => number): [Track, number][] {
  const out: [Track, number][] = []
  for (const t of l) { const c = cost(t); if (c === Infinity || (out.length === n && c >= out[n - 1][1])) continue; let i = out.length; while (i && out[i - 1][1] > c) i--; out.splice(i, 0, [t, c]); if (out.length > n) out.pop() }
  return out
}
/** A song, then whichever sounds most like the last one, and so on: what a radio that starts from it would play. `lean` makes a song less likely, for
 *  going somewhere in particular. */
export function onwards(t: Track, from: Track[], n = 40, lean: (x: Track) => number = () => 0): Track[] {
  const l = [t], had = new Set(l), pool = from.filter((x) => x.energy)
  while (t.energy && l.length < n) { const now = l.at(-1)!, next = nearest(pool, 1, (x) => (had.has(x) ? Infinity : apart(now, x) + (x.artist === now.artist ? 1 : 0) + lean(x)))[0]; if (!next) break; had.add(next[0]); l.push(next[0]) }
  return l
}
