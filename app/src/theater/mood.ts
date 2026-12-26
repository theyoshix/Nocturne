// What the music's doing right now, for pictures that move with it. Your own songs are gone through before they get there, so the lights can
// go down before a drop and not after it. A station's sound gets here a few seconds early, which does for its beats and for many drops.
// Episodes can only be listened to as they come, and other programs not at all.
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

/** What there is to know about the song that's on, once it's been gone through, or about the station. `from` is when the rows start, and
 *  `power` how loud a station is right now for what it is. Songs don't have one. */
export const known = { of: 0, score: null as Score | null, from: 0, power: null as number | null,
  /** Where it is, in the score's own time. For a station that's since it was called, whatever song it's on. */
  get at() { return this.power === null ? player.t : air.t } }

/** A station's clock, and when it was last asked about. */
const air = { key: 0, t: 0, base: 0, told: false, tick: 0, asked: 0, busy: false, off: 0 }
function follow() {
  const l = player.guest || !player.on || player.live?.signal !== 'on' ? null : player.live, now = performance.now()
  if (!l || l.key !== air.key) { if (known.power !== null) { known.score = null; known.power = null; known.from = 0 } air.key = l?.key ?? 0; air.told = false; air.asked = 0; air.off = 0 }
  if (!l) return
  const gone = (now - air.tick) / 1000, right = player.t + air.base
  air.tick = now
  // When the next song starts, its time starts over a moment before or after its place is known. Until both are, the clock just runs on.
  // Small corrections are spread out and never go backward, or a beat that's just been would land again.
  if (air.told) { air.t += gone; const by = right - air.t; if (Math.abs(by) < 0.7) { air.t += Math.max(by * (1 - Math.exp(-gone * 4)), -gone * 0.6); air.off = 0 } else if (air.off > 3) { air.t = right; air.off = 0 } else air.off += gone }
  if (air.busy || now - air.asked < (air.off ? 120 : 400)) return
  air.asked = now; air.busy = true
  void backend.pulse().then((b) => {
    air.busy = false
    if (!b || air.key !== l.key) return
    air.base = b.base
    if (!air.told) { air.told = true; air.t = player.t + b.base; air.tick = performance.now() }
    const was = known.power === null ? null : known.score, t = air.t, news = b.score.beats.map((x) => x + b.from), gap = b.score.tempo ? 60 / b.score.tempo : 0.5
    // What's just been or is about to be stays put, so no beat lands twice.
    let beats = (was?.beats ?? []).filter((x) => x < t + 0.12)
    const last = beats[beats.length - 1] ?? -1
    beats.push(...news.filter((x) => x > last + gap * 0.5 && (x > t - 1)))
    // They go four at a time, so whoever counts them to dance doesn't trip.
    if (beats.length > 64) { const k = beats.findIndex((x) => x > t - 8); if (k >= 4) beats = beats.slice(k - (k % 4)) }
    const old = was?.drops ?? [], drops = old.filter((d) => d[0] < t + 0.4 && d[0] > t - 12)
    for (const [x, by] of b.score.drops) {
      const at = x + b.from
      // One that's only noticed once it's over isn't one.
      if (at > t + 0.4 && !drops.some((d) => Math.abs(d[0] - at) < 8)) drops.push([at, by, old.find((d) => Math.abs(d[0] - at) < 1)?.[2] ?? t])
    }
    known.score = { ...b.score, beats, drops }; known.from = b.from; known.power = b.power
  }, () => { air.busy = false })
}
/** Finds out about the song that's on. For whoever moves to the music without a scene of their own. */
export const learn = () => study()
function study() {
  follow()
  const id = player.mine?.id ?? 0
  if (id === known.of) return
  known.of = id
  if (known.power !== null) return
  known.score = null; known.from = 0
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
    const s = known.score, at = known.at - store.prefs.late, on = player.on
    flow += ((on ? 1 : 0) - flow) * (1 - Math.exp(-dt * (on ? 6 : 2.2)))
    m.time += dt * flow
    let want: ArrayLike<number> | null = null, dim = 0, hit = 0, beat = 0
    m.pace = s?.tempo ? s.tempo / 60 : 0
    if (on && s) {
      const f = clamp((at - known.from) * s.fps, 0, s.rows.length / 8 - 1.001), i = Math.floor(f), k = f - i
      want = Array.from({ length: 8 }, (_, b) => (s.rows[i * 8 + b] * (1 - k) + s.rows[i * 8 + 8 + b] * k) / 255)
      let lo = 0, hi = s.beats.length
      while (lo < hi) { const mid = (lo + hi) >> 1; if (s.beats[mid] <= at) lo = mid + 1; else hi = mid }
      if (lo) beat = Math.exp(-(at - s.beats[lo - 1]) * 6)
      // The lights go down over the last eight beats before it, and all come back at once. With a station it can be known later than that,
      // and then they don't go down as far.
      const lead = s.tempo ? clamp(480 / s.tempo, 2.4, 5) : 3.5
      for (const [t, by, seen] of s.drops) { const l = seen === undefined ? lead : clamp(t - seen, 0.4, lead), deep = seen === undefined ? 1 : Math.min(1, l / 2.4); if (at < t && at > t - l) dim = Math.max(dim, ease((at - t + l) / l) * by * deep); else if (at >= t) hit = Math.max(hit, by * Math.exp(-(at - t) * 0.9)) }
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
