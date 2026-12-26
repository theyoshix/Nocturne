// The sound that's playing, as visualizers need it: how loud each pitch is, and the wave itself. Both are evened out over a few seconds, so
// a quiet song fills the picture as well as a loud one.
import { backend } from '../backend'
import { clamp } from '../dom'
import { player } from '../player'

/** How many moments of left and right there are. */
export const WAVE = 2048
/** Can what's on be heard from here? Other programs' sound doesn't come through Nocturne. */
export const audible = () => !player.guest

export function listener() {
  let asking = false, raw: Float32Array | null = null, n = 0, top = -30, peak = 0.3, wait: number[] = [], fall: number[] = []
  const me = {
    /** A pair for each pitch, 0 to 1: how loud it is, and the highest it's been lately. */
    bands: new Float32Array(0),
    /** Left, right, left, right. About -1 to 1. */
    wave: new Float32Array(WAVE * 2),
    /** Called for every picture. What it gets is from the last time, so nothing waits. `calm` is the mood's. */
    hear(count: number, dt: number, calm: number) {
      if (count !== n) { n = count; raw = null; me.bands = new Float32Array(n * 2); wait = Array<number>(n).fill(0); fall = [...wait] }
      const on = player.on && audible()
      if (on && !asking) { asking = true; void backend.sound(n).then((v) => { if (v.length === n + WAVE * 2) raw = v }, () => {}).finally(() => (asking = false)) }
      if (!on) raw = null
      const at = (i: number) => (raw ? raw[i] + (i / n) * 20 : -120)
      let high = -120, loud = 0
      for (let i = 0; i < n; i++) high = Math.max(high, at(i))
      top = Math.max(high, top - dt * 1.6, -58)
      for (let i = 0; i < n; i++) {
        const want = clamp(1 + (at(i) - top) / 46, 0, 1) ** 1.25, k = i * 2, had = me.bands[k]
        me.bands[k] = want > had ? had + (want - had) * (1 - Math.exp(-dt * (45 - 38 * calm))) : had + (want - had) * (1 - Math.exp(-dt * (11 - 10.5 * calm)))
        // A peak hangs for a moment, and then it drops like anything else.
        if (me.bands[k] >= me.bands[k + 1]) { me.bands[k + 1] = me.bands[k]; wait[i] = 0.45; fall[i] = 0 }
        else if ((wait[i] -= dt) < 0) { fall[i] += dt * 1.5; me.bands[k + 1] = Math.max(me.bands[k], me.bands[k + 1] - fall[i] * dt) }
      }
      if (raw) for (let i = n; i < raw.length; i++) loud = Math.max(loud, Math.abs(raw[i]))
      peak = Math.max(loud, peak * Math.exp(-dt * 0.35), 0.04)
      for (let i = 0; i < WAVE * 2; i++) me.wave[i] = raw ? raw[n + i] / peak : me.wave[i] * Math.exp(-dt * 9)
    },
  }
  return me
}
