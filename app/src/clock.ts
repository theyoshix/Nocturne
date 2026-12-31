// Journeys with a clock: calm by 11 pm, or lively in half an hour. There's a mood to arrive at instead of a last song, and a time to be there.
// It looks at how long the songs that are left will take whenever one starts, gets skipped, paused or jumped around in. If that isn't when it
// should arrive anymore, it plans the rest again. Songs someone put in the queue themselves keep their turn.
import { ask } from './ask'
import { clamp, tell } from './dom'
import { apart, FORMS, nearest, onwards, rough, type Form } from './journey'
import { lib, type Track } from './library'
import type { Item } from './menu'
import { player } from './player'
import { store } from './store'

export type Mood = 'calm' | 'steady' | 'lively'
/** How lively each of them is, and about how fast. */
export const MOODS: Record<Mood, [name: string, energy: number, bpm: number]> = { calm: ['Calm', 20, 76], steady: ['Steady', 50, 108], lively: ['Lively', 82, 132] }
export type Then = 'stay' | 'stop'
/** What happens once it's there. */
export const THENS: Record<Then, string> = { stay: 'Then play on', stop: 'Then stop' }
/** Arriving within so many seconds of the time counts as on time. */
const NEAR = 45
/** Songs of the mood for after it's there, in seconds. */
const AFTER = 3600
/** The longest one there is, in minutes, and the shortest. */
export const MOST = 720, LEAST = 5

/** How long a song takes in the queue, with the way songs run into each other. A mix leaves out some of the end and the start, about this much. */
export const takes = (t: Track) => { const { between, cross, gap } = store.audio; return Math.max(10, t.duration - (between === 'cross' ? cross : between === 'mix' ? 12 : between === 'gap' ? -gap : 0)) }

export interface Trip {
  /** The song it goes on from, if there's one, and how many seconds go by until that's over. */
  start: Track | null; lead: number
  mood: Mood; /** Seconds until it should arrive. */ want: number; form: Form
  /** Where it starts when no song says so. */
  from?: Mood; /** How much of the whole way is behind it already, 0 to 1. */ done?: number
}
interface Route { cost: number; t: Track | null; up: Route | null; s: number; n: number }
const ROUTES = 40, TRIES = 90, /** More than this many aren't looked through: some of them will do. */ POOL = 4000
/** With so many songs to choose from, how many others come before one may come again. Only a long journey through a small library gets there. */
const rested = (n: number) => Math.floor(n * 0.6)
/** The songs after `start` that arrive at a mood on time. Fewer if there aren't enough. */
export function toward(o: Trip, from: Track[]): Track[] {
  const { start, lead, want } = o; let pool = from.filter((t) => t.energy && t !== start && t.duration > 30)
  if (pool.length > POOL) { const k = POOL / pool.length; pool = pool.filter(() => Math.random() < k) }
  if (want - lead <= NEAR || !pool.length) return []
  const [, goal, pace] = MOODS[o.mood], lift = FORMS[o.form][1], done = o.done ?? 0, first = (start?.energy || MOODS[o.from ?? 'steady'][1]) - lift(done)
  const lengths = pool.map(takes).sort((a, b) => a - b), usual = lengths[lengths.length >> 1], short = lengths[Math.floor(lengths.length * 0.04)] - NEAR
  // It's there a little before the time, so what's on by then is the mood and not the last step to it.
  const energy = (f: number) => clamp(first + (goal - first) * Math.min(1, f / 0.85) + lift(done + (1 - done) * clamp(f, 0, 1)), 3, 98)
  const luck = new Map(pool.map((t) => [t, Math.random() * 0.5]))
  const suits = (t: Track, f: number) => ((t.energy - energy(f)) / 12) ** 2 + (t.bpm ? (Math.log2(t.bpm / pace) * 1.2) ** 2 : 0.2) * clamp(f, 0, 1) + (!start || t.genre === start.genre ? 0 : 0.25) + luck.get(t)!
  const rest = rested(pool.length), late = (r: Route) => { const had = new Set<Track>(); for (let q: Route | null = r, n = 0; q?.t && n < rest; q = q.up, n++) had.add(q.t); return had }
  let routes: Route[] = [{ cost: 0, t: null, up: null, s: lead, n: 0 }], best: Route | null = null, least = Infinity, far = routes[0]
  while (routes.length) {
    const f = (routes.reduce((s, r) => s + r.s, 0) / routes.length + usual / 2) / want, next: Route[] = [], gone = late(routes[0]), near = nearest(pool.filter((t) => !gone.has(t)), TRIES, (t) => suits(t, f))
    for (const r of routes) {
      const had = late(r), last = r.t ?? start, before = r.up?.t ?? (r.t ? start : null)
      for (const [t] of near) {
        if (had.has(t)) continue
        const s = r.s + takes(t), left = want - s
        // Nothing's short enough to fill what would be left.
        if (left < -NEAR || (left > NEAR && left < short)) continue
        const cost = r.cost + suits(t, (r.s + takes(t) / 2) / want) + (last ? apart(last, t) * 0.7 + rough(last, t) : 0) + (t.artist === last?.artist || t.artist === before?.artist ? 3 : 0), n = r.n + 1, x: Route = { cost, t, up: r, s, n }
        if (left <= NEAR) { const all = cost / n + (left / 30) ** 2; if (all < least) { least = all; best = x } } else next.push(x)
      }
    }
    routes = next.sort((a, b) => a.cost - b.cost).slice(0, ROUTES)
    if (routes.length) far = routes[0]
  }
  const way: Track[] = []; for (let q: Route | null = best ?? far; q?.t; q = q.up) way.unshift(q.t)
  return way
}

/** The next time a clock shows this: 23:00, 07:30, 11 pm, or 7:30, which is in the morning or the evening, whichever's sooner. Null if it isn't a time. */
export function next(s: string, now = Date.now()): number | null {
  const v = s.trim().toLowerCase().replace(/\./g, ''), m = /^(\d\d?)(?:[:h](\d\d))?\s*(am|pm)?$/.exec(v === 'midnight' ? '0:00' : v === 'noon' ? '12:00' : v)
  if (!m || +m[1] > 24 || +(m[2] ?? 0) > 59 || (m[3] && (+m[1] > 12 || !+m[1]))) return null
  const at = (h: number) => { const d = new Date(now); d.setHours(h, +(m[2] ?? 0), 0, 0); if (d.getTime() <= now) d.setDate(d.getDate() + 1); return d.getTime() }
  if (m[3]) return at((+m[1] % 12) + (m[3] === 'pm' ? 12 : 0))
  // More than 12, or a nought in front, can only be meant one way.
  return m[1][0] !== '0' && +m[1] < 13 ? Math.min(at(+m[1] % 12), at((+m[1] % 12) + 12)) : at(+m[1] % 24)
}
export const clockTime = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Times to be there by: in a while, on the hour, or any other. */
export function timing(now: number, pick: (at: number) => void): Item[] {
  const n = Date.now(), hour = new Date(n); hour.setMinutes(0, 0, 0)
  const at = (t: number): Item => ({ say: clockTime(t), on: t === now, run: () => pick(t) })
  return [
    ...[15, 30, 45, 60, 90, 120].map((m): Item => ({ say: m < 60 ? `In ${m} minutes` : m === 60 ? 'In an hour' : `In ${m / 60} hours`, run: () => pick(Date.now() + m * 60000) })), '-',
    ...[1, 2, 3, 4, 5, 6].map((h) => hour.getTime() + h * 3600000).filter((t) => t - n > LEAST * 60000).map(at), '-',
    { say: 'Another time…', run: async () => {
      const s = await ask('Arrive at', clockTime(now), 'Set'), t = s && next(s)
      if (!s) return
      if (!t) return tell('That isn’t a time. Try 11 pm or 23:00.')
      if (t - Date.now() > MOST * 60000 || t - Date.now() < LEAST * 60000) return tell(`It has to be ${LEAST} minutes to ${MOST / 60} hours from now.`)
      pick(t)
    } },
  ]
}

class Clock {
  mood: Mood | null = null; due = 0; form: Form = 'straight'; then: Then = 'stay'
  /** The songs up to when it arrives, the one it started from included. */
  way: Track[] = []
  subs = new Set<() => void>()
  private began = 0; private on = false; private at = 0; private when = 0; private busy = false; private stops = false; private timer = 0; private queue: Track[] = []
  constructor() { player.subs.add((song) => this.look(song)) }
  private say() { for (const f of this.subs) f() }
  /** Short, for beside the song. */
  get says() { return !this.mood ? '' : `${MOODS[this.mood][0]} by ${clockTime(this.due)}` }
  /** Minutes until it's there. */
  get left() { return Math.max(0, Math.round((this.due - Date.now()) / 60000)) }

  /** Where it goes on from: the song that's on, or the last one somebody added after it. What they added after the whole journey stays after it. */
  private here(): { start: Track | null; lead: number; kept: Track[]; later: Track[] } {
    const t = player.mine, all = t ? player.waiting : [], left = player.queue.slice(player.i + 1), k = this.mood ? left.findLastIndex((x) => this.way.includes(x) && !all.includes(x)) : left.length
    const later = k < 0 ? [] : all.filter((x) => left.lastIndexOf(x) > k), kept = all.filter((x) => !later.includes(x))
    return { start: kept.at(-1) ?? t ?? null, lead: t ? Math.max(0, takes(t) - player.t) + kept.reduce((s, x) => s + takes(x), 0) : 0, kept, later }
  }
  /** What it would play from here, without starting it. `mine` if that goes on from what's playing. */
  plan(mood: Mood, due: number, form: Form, from?: Mood, shun?: Set<Track>): Track[] {
    // With nothing on, the way to lively starts out calm.
    if (!player.mine && mood === 'lively') from ??= 'calm'
    const h = from ? { start: null, lead: 0, kept: [], later: [] } : this.here(), late = new Set(player.queue.slice(Math.max(0, player.i - 15), player.i + 1))
    const now = !from && player.mine ? [player.mine, ...h.kept] : []
    return [...now, ...toward({ ...h, mood, form, from, want: (due - Date.now()) / 1000 }, lib.all.filter((t) => !late.has(t) && !h.kept.includes(t) && !shun?.has(t)))]
  }
  /** Sets off with songs from `plan`. The one that's on keeps playing if it's the first of them. */
  start(way: Track[], mood: Mood, due: number, form: Form, then: Then) {
    if (!way.length) return
    this.busy = true
    if (player.repeat === 'one') player.setRepeat('off')
    // It's the order that makes it a journey.
    if (player.shuffle) player.setShuffle(false)
    this.stops = false
    if (player.last) player.stopAfter(false)
    const all = [...way, ...this.after(way, mood, then)]
    if (way[0] === player.mine) { player.ahead(all.slice(1)); if (!player.on) player.toggle(true) } else player.play(all, 0, false)
    Object.assign(this, { mood, due, form, then, way, began: Date.now(), busy: false, on: player.on, at: player.t, when: performance.now(), queue: player.queue })
    this.alarm()
    // The plan may have been looked at for a while.
    if (Math.abs((this.rest() ?? 0) - (due - Date.now()) / 1000) > NEAR + 15) this.again()
    this.last(); this.say()
  }
  /** Another mood, time, shape or ending for the one that's on. */
  change(v: { mood?: Mood; due?: number; form?: Form; then?: Then }) {
    if (!this.mood) return
    Object.assign(this, v)
    if (this.stops && this.then === 'stay') { this.stops = false; player.stopAfter(false) }
    if (v.mood || v.due || v.form) this.began = Date.now()
    this.alarm(); this.again(); this.say()
  }
  /** Paused, nothing says that the time has come. So this does, once. */
  private alarm() { clearTimeout(this.timer); if (this.mood) this.timer = window.setTimeout(() => { if (this.mood && !player.on) this.end() }, Math.max(0, this.due - Date.now()) + 1000) }
  /** It's over. The queue stays as it is. */
  end() { if (!this.mood) return; this.mood = null; this.way = []; clearTimeout(this.timer); if (this.stops) { this.stops = false; player.stopAfter(false) } this.say() }
  private after(way: Track[], mood: Mood, then: Then): Track[] {
    if (then === 'stop' || !way.length) return []
    const used = new Set([...way, ...player.queue.slice(0, player.i + 1)]), goal = MOODS[mood][1], out: Track[] = []; let s = 0
    for (const t of onwards(way.at(-1)!, lib.all.filter((t) => !used.has(t)), 25, (t) => ((t.energy - goal) / 10) ** 2).slice(1)) { if (s > AFTER) break; s += takes(t); out.push(t) }
    return out
  }
  /** Plans what's after this song again. */
  private again() {
    if (!this.mood || !player.mine) return
    const { start, lead, kept, later } = this.here(), now = Date.now(), gone = player.queue.slice(0, player.i + 1), been = this.way.filter((t) => gone.includes(t)), had = new Set([...gone.slice(-15), ...been.slice(-Math.max(1, rested(lib.all.length))), ...kept, ...later])
    const more = toward({ start, lead, mood: this.mood, form: this.form, want: (this.due - now) / 1000, done: clamp((now - this.began) / (this.due - this.began), 0, 1) }, lib.all.filter((t) => !had.has(t)))
    const ahead = [...kept, ...more]
    this.way = [...this.way.filter((t) => gone.includes(t) && t !== player.mine), player.mine, ...ahead]
    this.busy = true
    // Going back takes the whole journey back, not one of its corrections.
    player.ahead([...ahead, ...later, ...this.after(this.way, this.mood, this.then).filter((t) => !later.includes(t))], false)
    this.busy = false; this.queue = player.queue
    this.last()
  }
  /** With nothing left of it but this song, stopping after that is all there is to do. */
  private last() {
    if (this.then !== 'stop' || !this.mood) return
    const now = this.way.at(-1) === player.mine
    if (now !== this.stops) { this.stops = now; this.busy = true; player.stopAfter(now); this.busy = false }
  }
  /** Seconds until the last of its songs is over, going by the queue as it is. Null if most of what's left of it isn't in there anymore. */
  private rest(): number | null {
    const mine = player.mine, left = player.queue.slice(player.i + 1)
    if (!mine) return null
    const gone = new Set(player.queue.slice(0, player.i + 1)), ours = new Set(this.way.filter((t) => !gone.has(t))), here = left.filter((t) => ours.has(t)).length, end = left.lastIndexOf(this.way.at(-1)!), k = end >= 0 ? end : left.findLastIndex((t) => ours.has(t))
    return (ours.size ? here < ours.size / 2 : !this.way.includes(mine)) ? null : Math.max(0, takes(mine) - player.t) + left.slice(0, k + 1).reduce((s, t) => s + takes(t), 0)
  }
  /** Something about what's playing changed, or half a second went by. */
  private look(song: boolean) {
    if (!this.mood || this.busy) return
    const now = performance.now(), back = player.on && !this.on, jumped = Math.abs(player.t - this.at - (this.on ? (now - this.when) / 1000 : 0)) > 5
    const was = this.on, other = player.queue !== this.queue
    this.on = player.on; this.at = player.t; this.when = now; this.queue = player.queue
    // The radio or a podcast is a pause like any other.
    if (player.aside) { this.on = false; return }
    if (Date.now() >= this.due) {
      // Nobody wants to be cut off for being back late.
      if (this.then === 'stop' && was && player.on && !player.last) player.stopAfter(true)
      this.stops = false; this.mood = null; this.way = []
      return this.say()
    }
    // Its last song is over, and that was to be the end.
    if (this.stops && !player.on && !player.last) { this.stops = false; return this.end() }
    if (player.shuffle) return this.end()
    if (!player.on || !(song || back || jumped || other)) return
    const rest = this.rest()
    // Something else was put on, so that's what they want now.
    if (rest === null) return this.end()
    const want = (this.due - Date.now()) / 1000
    if (Math.abs(rest - want) > NEAR + 15 && want > 90) { this.again(); this.say() } else { this.last(); if (song) this.say() }
  }
}
export const clock = new Clock()
