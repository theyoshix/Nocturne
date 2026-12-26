// What the music's doing right now, for pictures that move with it. Your own songs are gone through before they get there, so the lights can
// go down before a drop and not after it. Stations and episodes can only be listened to as they come, and other programs not at all.
import { backend, type Score } from '../backend'
import { clamp } from '../dom'
import { player } from '../player'
import { store } from '../store'

export interface Mood {
  /** Seconds. It goes slower while nothing's playing, and then it stops. */
  time: number
  /** How loud each of eight steps from the lowest sounds to the highest is, and all of them together, 0 to 1. */
  bands: Float32Array; loud: number; bass: number
  /** Jumps to 1 on every beat and falls away. */
  beat: number
  /** Did a beat land since the last picture? In very fast music it's only every other one. */
  struck: boolean
  /** 1 while the music pulses about three times a second or faster. Anything large that flashed along could bring on a seizure, so then light
   *  has to sink slowly between the beats. `bands` and `bass` already do. */
  calm: number
  /** How far the lights are down before a drop, and how much of it is still ringing after. 0 to 1. */
  dim: number; hit: number
  /** Beats in a second, or nought if there's no telling. */
  pace: number
  /** How far there are words in front of it all, 0 to 1. */
  words: number
}
const ease = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k) }

/** What there is to know about the song that's on, once it's been gone through. */
export const known = { of: 0, score: null as Score | null }
function study() {
  const id = player.mine?.id ?? 0
  if (id === known.of) return
  known.of = id; known.score = null
  if (id) void backend.score(id).then((s) => { if (known.of === id && s.rows.length) known.score = s }, () => {})
}

export function moods(): (dt: number, words: boolean) => Mood {
  const m: Mood = { time: 0, bands: new Float32Array(8), loud: 0, bass: 0, beat: 0, struck: false, calm: 0, dim: 0, hit: 0, pace: 0, words: 0 }
  let clock = 0, trough = 0, crest = 0, up = false, odd = false, rises: number[] = []
  let live: number[] | null = null, asked = 0, top = 0.4, flow = 0
  /** Without a score there's only what can be heard now, evened out so a quiet station moves as much as a loud one. */
  const hear = (): number[] | null => {
    if (player.guest) return null
    if (performance.now() - asked > 45) {
      asked = performance.now()
      void backend.spectrum(8).then((l) => { live = l.map((db, k) => clamp((db + 58 + k * 2.5) / 48, 0, 1)); top = Math.max(top * 0.998, ...live, 0.25) }, () => {})
    }
    return live && live.map((v) => v / top)
  }
  return (dt, words) => {
    study()
    m.words += ((words ? 1 : 0) - m.words) * (1 - Math.exp(-dt * 5))
    const s = known.score, at = player.t - store.prefs.late, on = player.on
    flow += ((on ? 1 : 0) - flow) * (1 - Math.exp(-dt * (on ? 6 : 2.2)))
    m.time += dt * flow
    let want: ArrayLike<number> | null = null, dim = 0, hit = 0, beat = 0
    m.pace = s?.tempo ? s.tempo / 60 : 0
    if (on && s) {
      const f = clamp(at * s.fps, 0, s.rows.length / 8 - 1.001), i = Math.floor(f), k = f - i
      want = Array.from({ length: 8 }, (_, b) => (s.rows[i * 8 + b] * (1 - k) + s.rows[i * 8 + 8 + b] * k) / 255)
      let lo = 0, hi = s.beats.length
      while (lo < hi) { const mid = (lo + hi) >> 1; if (s.beats[mid] <= at) lo = mid + 1; else hi = mid }
      if (lo) beat = Math.exp(-(at - s.beats[lo - 1]) * 6)
      // The lights go down over the last eight beats before it, and all come back at once.
      const lead = s.tempo ? clamp(480 / s.tempo, 2.4, 5) : 3.5
      for (const [t, by] of s.drops) { if (at < t && at > t - lead) dim = Math.max(dim, ease((at - t + lead) / lead) * by); else if (at >= t) hit = Math.max(hit, by * Math.exp(-(at - t) * 0.9)) }
    } else if (on) {
      want = hear()
      // Nothing to go by: it breathes.
      if (!want) want = Array.from({ length: 8 }, (_, b) => 0.34 + 0.2 * Math.sin(m.time * (0.9 + b * 0.23) + b * 1.7))
    }
    // How fast it pulses is heard, and not only read off the tempo, which can be out by half.
    clock += dt
    const now = want ? (Math.max(want[0], want[1]) + Array.from(want).reduce((a, v) => a + v, 0) / 8) / 2 : 0
    if (up) { crest = Math.max(crest, now); if (now < crest - 0.1) { up = false; trough = now } }
    else { trough = Math.min(trough, now); if (now > trough + 0.12) { up = true; crest = now; rises = [...rises.slice(-2), clock] } }
    const fast = on && (m.pace > 2.85 || (rises.length > 2 && clock - rises[0] < 1.05 && rises[2] - rises[0] < 0.7))
    m.calm += ((fast ? 1 : 0) - m.calm) * (1 - Math.exp(-dt * (fast ? 10 : 0.3)))
    const landed = beat > m.beat + 0.02
    if (landed) odd = !odd
    m.struck = landed && (m.calm < 0.5 || odd)
    for (let b = 0; b < 8; b++) { const v = want?.[b] ?? 0, by = v - m.bands[b]; m.bands[b] += by * (1 - Math.exp(-dt * (by > 0 ? 34 : on ? 9 - 8 * m.calm : 3))) }
    m.loud = m.bands.reduce((a, v) => a + v, 0) / 8
    m.bass = Math.max(m.bands[0], m.bands[1])
    m.beat = beat; m.dim += (dim - m.dim) * (1 - Math.exp(-dt * (dim > m.dim ? 8 : 30))); m.hit = hit
    return m
  }
}
