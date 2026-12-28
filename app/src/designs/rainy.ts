// What's outside Lunaris's window: a street at night, in pixels as big as the room's.
import { css, lighter, tone } from '../theme/tones'
import { covers, dice, glint, step, type Design, type Now } from './paint'

/** The song's a street of houses, as tall as it's loud. Their windows light up as it gets to them. */
interface House { x: number; w: number; v: number; roof: number; seed: number }
let street: House[] = [], streetOf = ''
/** Measured in big pixels. */
function houses(n: Now): House[] {
  const W = Math.floor(n.wave.w / step()), key = `${n.seed} ${W} ${n.loud(0.31)} ${n.loud(0.62)}`; if (key === streetOf) return street
  const r = dice(n.seed * 3 + 1), l: House[] = []
  for (let x = 0; x < W;) { const b = Math.min(W - x, 7 + Math.floor(r() * 4) * 2); l.push({ x, w: b, v: n.peak(x / W, (x + b) / W), roof: Math.floor(r() * 4), seed: Math.floor(r() * 1e6) }); x += b }
  streetOf = key; return (street = l)
}
export const rainy: Design = {
  name: 'Rainy window', on: 'dark',
  draw(n) {
    const { c, w, h, art, wave: v, a, b, e, f } = n, P = step(), g = (q: number) => Math.round(q / P) * P, house = css(tone('house')), lit = tone('lit'), px = (x: number, y: number, l: number, t: number, k: string) => { c.fillStyle = k; c.fillRect(x, y, l, t) }
    // The panes around it may be glass already.
    if (!n.glass) { const s = c.createLinearGradient(0, 0, 0, h); s.addColorStop(0, css(tone('dusk'), 0.95)); s.addColorStop(1, css(tone('dusk-low'), 0.92)); c.fillStyle = s; c.fillRect(0, 0, w, h) }
    const x0 = g(v.x), foot = g(v.y + v.h), W = Math.floor(v.w / P), H = Math.floor(v.h / P), r = dice(9), far = css(lighter(tone('dusk-low'), 0.3), 0.42)
    for (let x = 0; x < W;) { const q = 5 + Math.floor(r() * 9), t = Math.floor(H * (0.25 + r() * 0.5)); px(x0 + x * P, foot - t * P, q * P, t * P, far); x += q + 1 }
    const l = houses(n), at = f * W, on = [css(lit), css(lighter(a, 0.35)), css(lighter(b, 0.35))], off = css(lighter(tone('dusk'), 0.62), 0.24); let top = 0
    for (const o of l) {
      const t = Math.max(3, Math.round(Math.max(0.12, o.v) * (H - 5) * (0.25 + 0.75 * e))), z = dice(o.seed + 1), x = x0 + o.x * P, y = foot - t * P
      px(x, y, (o.w - 1) * P, t * P, house); px(x, y, (o.w - 1) * P, P, glint(0.14)); if (o.roof === 1) px(x + (o.w >> 1) * P, y - 3 * P, P, 3 * P, house); if (o.roof === 2) px(x + P, y - P, (o.w >> 1) * P, P, house)
      for (let j = 2; j < t - 1; j += 3) for (let i = 1; i < o.w - 2; i += 2) { const q = z(); px(x + i * P, y + j * P, P, Math.min(2, t - j) * P, o.x + i < at && q < 0.78 ? on[q < 0.5 ? 0 : q < 0.66 ? 1 : 2] : off) }
      if (at >= o.x) top = t
    }
    if (!n.live) { const x = x0 + Math.min(W - 1, Math.round(at)) * P, y = foot - (top + 4) * P; for (const [R, q] of [[4, 0.12], [3, 0.2], [2, 0.34]]) px(x - R * P, y - R * P, (R * 2 + 1) * P, (R * 2 + 1) * P, css(lit, q)); px(x - P, y - P, 3 * P, 3 * P, glint(1)) }
    const s = art.w - P * 2, x = art.x + P, y = art.y + P; px(x - P, y, s + P * 2, s, house); px(x, y - P, s, s + P * 2, house); covers(n, x, y, s)
  },
  live({ c, w, h, art, turned }) {
    const P = step(), r = dice(5); c.save(); c.beginPath(); c.rect(0, 0, w, h); c.rect(art.x, art.y, art.w, art.w); c.clip('evenodd'); c.fillStyle = css(lighter(tone('dusk'), 0.78), 0.2)
    for (let i = 0; i < w / P / 9; i++) { const s = 60 + r() * 60, y = ((r() * h) / P + turned * s) % (h / P + 10) - 8, x = r() * (w / P + 10) - y * 0.12, l = 3 + Math.floor(r() * 4); c.fillRect(Math.round(x) * P, Math.round(y) * P, P, l * P) } c.restore()
  },
}
