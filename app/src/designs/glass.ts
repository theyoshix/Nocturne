// The observatory's instruments. They're drawn on the look's own panes.
import { ink } from '../theme'
import { css, lighter, SHINE, tone } from '../theme/tones'
import { clamp, covers, dice, dim, disc, dot, glint, glow, mix, ring, spoke, TAU, type Design, type Now } from './paint'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const TOP = -TAU / 4

/** The cover's a sun, the song goes round it, and the next ones wait further out. */
export const orrery: Design = {
  name: 'Orrery', on: 'glass', round: true, hits: [],
  draw(n) {
    const { c, art, wave: v, gap, f, e } = n, a = lighter(n.a, 0.25), b = lighter(n.b, 0.25), x = art.x + art.w / 2, y = art.y + art.h / 2, S = art.w
    // Beside the names there may be room for the outer orbits. If not, they go round the middle when it's big enough.
    const near = !gap && S > 190, r = S * (near ? 0.27 : 0.35), r1 = r + 4 + S * 0.03, len = S * (near ? 0.07 : 0.1)
    glow(c, x, y, r * 1.9, n.a, 0.3)
    const m = Math.round(clamp(S * 0.75, 50, 200))
    for (const on of [false, true]) { c.beginPath(); for (let i = 0; i < m; i++) if (i / m < f === on) spoke(c, x, y, (i / m) * TAU + TOP, r1 + 2, r1 + 3 + n.loud(i / m) * len); c.strokeStyle = css(on ? a : b, on ? 1 : 0.4); c.lineWidth = on ? 2.2 : 1.4; c.stroke() }
    ring(c, x, y, r1, css(b, 0.5)); ring(c, x, y, r1, css(a), 2.2, TOP, f * TAU + TOP)
    // Where each of the next ones is: distance, angle and size.
    const at: [number, number, number][] = [[x, y, r]]
    const orbit = (R: number, A: number, d: number) => { at.push([x + Math.cos(A) * R, y + Math.sin(A) * R, d]); ring(c, x, y, R, css(b, 0.36), 1.1); c.strokeStyle = css(b, 0.26); c.lineWidth = 1; c.beginPath(); const q = Math.min(900, Math.round(R * 0.7)); for (let j = 0; j < q; j++) spoke(c, x, y, (j / q) * TAU, R, R + (j % 10 ? 3 : 7)); c.stroke() }
    if (n.next.length && gap) {
      c.save(); c.beginPath(); c.rect(gap.x, 0, gap.w, v.y - 4); c.clip(); const mid = gap.y + gap.h / 2
      for (let i = 0; i < 3; i++) { const R = gap.x + gap.w * (0.2 + i * 0.3) - x, to = clamp((mid - y + (i % 2 ? 1 : -1) * gap.h * 0.12 + (0.5 - f) * gap.h * 0.2) / R, -1, 1); orbit(R, Math.asin(to), Math.min(27, gap.h * 0.36) * (1 - i * 0.16)) }
      c.restore()
    } else if (n.next.length && near) for (let i = 0; i < 3; i++) orbit(S * (0.395 + i * 0.04), 0.75 + i * 1.7 - f * 0.6, S * (0.05 - i * 0.007))
    const far = at.at(-1)!, spot = (i: number) => at[i] ?? [far[0] + 40, far[1], 0]
    this.hits = []
    if (e < 1) { c.globalAlpha = 1 - e; disc(c, n.was, x, y, r * (1 - e * 0.3)); c.globalAlpha = 1 }
    for (let i = Math.min(n.next.length, at.length - 1); i >= 0; i--) {
      const from = spot(i + 1), to = spot(i), alone = !i && at.length === 1, [px, py, pr] = to.map((q, j) => mix(alone ? q : from[j], q, e)), img = i ? n.next[i - 1].img : n.cover
      if (alone) c.globalAlpha = e
      if (i) { glow(c, px, py, pr * 1.8, a, 0.4); this.hits.push([to[0], to[1], to[2]]) }
      disc(c, img, px, py, pr); ring(c, px, py, pr, css(i ? lighter(b, 0.3) : a, 0.95), i ? 1.4 : 2); c.globalAlpha = 1
    }
    this.hits.reverse()
    const g = c.createLinearGradient(x - r, y - r, x + r * 0.4, y + r * 0.6); g.addColorStop(0, glint(0.32)); g.addColorStop(0.42, glint(0.05)); g.addColorStop(0.43, glint(0)); dot(c, x, y, r - 1, g)
    const planet = (hx: number, hy: number, d: number) => { glow(c, hx, hy, d * 4.2, a, 0.9); dot(c, hx, hy, d, ink('text')) }
    if (!n.live) planet(x + Math.cos(f * TAU + TOP) * r1, y + Math.sin(f * TAU + TOP) * r1, 2 + S * 0.014)
    // The same orbit again, laid out flat along the bottom, to find a place on.
    const bend = Math.min(10, v.h * 0.2), on = (q: number) => v.y + v.h - 3 - 4 * q * (1 - q) * bend, k = Math.floor(v.w / 5), tall = v.h - bend - 6
    for (const done of [false, true]) { c.beginPath(); for (let i = 0; i < k; i++) { const q = i / k; if (q < f !== done) continue; const X = v.x + q * v.w, Y = on(q); c.moveTo(X, Y - 3); c.lineTo(X, Y - 4 - n.loud(q) * tall) } c.strokeStyle = css(done ? a : b, done ? 1 : 0.42); c.lineWidth = done ? 2.4 : 1.6; c.stroke() }
    const path = (to: number, col: string, lw: number) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let i = 0; i <= 60; i++) { const q = (i / 60) * to; c.lineTo(v.x + q * v.w, on(q)) } c.stroke() }
    path(1, css(b, 0.5), 1); path(f, css(a), 2.4); if (!n.live) planet(v.x + f * v.w, on(f), 5)
  },
}

/** The cover through a telescope, over an engraved barrel that turns under its mark. */
const reach = (n: Now) => clamp(n.wave.w / 18, 24, 90)
export const eyepiece: Design = {
  name: 'Eyepiece', on: 'glass', round: true,
  drag: (n) => -reach(n) / (TAU / 4) / (n.wave.w / 2),
  draw(n) {
    const { c, art, wave: v, e } = n, a = lighter(n.a, 0.25), b = lighter(n.b, 0.25), x = art.x + art.w / 2, y = art.y + art.h / 2, r = art.w / 2 - 3, wide = clamp(r * 0.09, 4, 10), ri = r - wide, deep = tone('lens')
    glow(c, x, y, r * 1.5, n.a, 0.3); c.save(); c.beginPath(); c.arc(x, y, ri, 0, TAU); c.clip(); covers(n, x - ri, y - ri, ri * 2)
    // A new song comes into focus.
    if (e < 1) for (const m of [1, 2, 3]) { c.globalAlpha = 0.45 * (1 - e); const o = (1 - e) * r * 0.11 * m; if (n.cover?.naturalWidth) c.drawImage(n.cover, x - r - o, y - r - o, (r + o) * 2, (r + o) * 2) }
    c.globalAlpha = 1; const g = c.createRadialGradient(x, y, r * 0.62, x, y, r); g.addColorStop(0, dim(0)); g.addColorStop(1, dim(0.7)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2)
    c.strokeStyle = glint(0.55); c.lineWidth = 1; c.beginPath(); for (let q = 0; q < 4; q++) { const A = (q * TAU) / 4; spoke(c, x, y, A, r * 0.64, r); if (r > 50) for (let m = 0; m < 5; m++) { const l = r * (0.64 + m * 0.065), ox = Math.cos(A) * l, oy = Math.sin(A) * l, k = m % 2 ? 3 : 5; c.moveTo(x + ox - Math.sin(A) * k, y + oy + Math.cos(A) * k); c.lineTo(x + ox + Math.sin(A) * k, y + oy - Math.cos(A) * k) } } c.stroke(); c.restore()
    ring(c, x, y, r - wide / 2, css(deep, 0.92), wide); ring(c, x, y, r, css(b, 0.7)); ring(c, x, y, ri, css(b, 0.7)); ring(c, x, y, r - wide / 2, css(a), wide * 0.6, TOP, n.f * TAU + TOP)
    const X = v.x, W = v.w, cx = X + W / 2, R = W / 2, span = reach(n), side = c.createLinearGradient(X, 0, X + W, 0); for (const [o, l] of [[0, 0.95], [0.5, 0.45], [1, 0.95]]) side.addColorStop(o, css(deep, l)); c.fillStyle = side; c.fillRect(X, v.y, W, v.h)
    const say = v.h > 44, low = v.y + v.h - 3, tall = v.h - (say ? 28 : 12), len = n.live ? 1e9 : n.len, now = n.live ? 5e8 : n.t
    c.font = '600 16px "Saira Semi Condensed"'; c.textAlign = 'center'; c.textBaseline = 'top'
    for (let t = Math.max(0, Math.ceil((now - span) * 2) / 2); t <= Math.min(len, now + span); t += 0.5) {
      const q = ((t - now) / span) * (TAU / 4), near = Math.cos(q), X1 = cx + Math.sin(q) * R; if (near < 0.1) continue
      const h = 2 + n.loud(n.live ? (t % 97) / 97 : t / len) * tall; c.fillStyle = t <= now ? css(a, near) : css(b, near * 0.6); c.fillRect(X1 - 1.4 * near, low - h, 2.8 * near, h)
      if (n.live) continue
      if (t % 5 === 0) { c.fillStyle = css(SHINE, near * 0.8); c.fillRect(X1 - 0.7, v.y + 1, 1.4, t % 10 ? 5 : 9) }
      if (say && t % 10 === 0 && near > 0.4 && Math.abs(X1 - cx) > 12) { c.fillStyle = css(SHINE, near ** 2); c.fillText(clock(t), X1, v.y + 9) }
    }
    c.fillStyle = css(b, 0.75); c.fillRect(X, v.y, W, 1); glow(c, cx, v.y + v.h / 2, v.h * 0.6, a, 0.4); c.fillStyle = glint(1); c.fillRect(cx - 1.2, v.y, 2.4, v.h); c.beginPath(); c.moveTo(cx - 7, v.y); c.lineTo(cx + 7, v.y); c.lineTo(cx, v.y + 9); c.fill()
  },
}

/** Every song's a constellation of its own. */
export const chart: Design = {
  name: 'Star chart', on: 'glass',
  draw(n) {
    const { c, art, wave: v, f, w, h, e } = n, a = lighter(n.a, 0.3), b = lighter(n.b, 0.3), r = dice(n.seed * 7 + 3), k = clamp(v.h / 110, 0.5, 1), count = Math.round(clamp(v.w / 36, 14, 46))
    for (let i = 0; i < clamp((w * h) / 1800, 60, 260); i++) { const m = r(); dot(c, r() * w, r() * h, 0.5 + m * 0.9, css(tone('text'), 0.12 + m * 0.36)) }
    glow(c, v.x + v.w * 0.28, v.y + v.h * 0.6, v.h * 1.8, n.a, 0.26); glow(c, v.x + v.w * 0.74, v.y + v.h * 0.35, v.h * 1.7, n.b, 0.24)
    c.strokeStyle = css(b, 0.22); c.lineWidth = 1; c.beginPath(); const lift = 8 * k; for (let i = 0; i <= 4; i++) { const y = v.y + (v.h * i) / 4; c.moveTo(v.x, y + lift); c.quadraticCurveTo(v.x + v.w / 2, y - lift, v.x + v.w, y + lift) } const cols = Math.round(clamp(v.w / 80, 5, 20)); for (let i = 0; i <= cols; i++) { const x = v.x + (v.w * i) / cols, o = (i - cols / 2) * 3 * k; c.moveTo(clamp(x - o, v.x, v.x + v.w), v.y); c.lineTo(clamp(x + o, v.x, v.x + v.w), v.y + v.h) } c.stroke()
    // Its loud moments, joined up. The same every time.
    const l = Array.from({ length: count + 1 }, (_, i) => { const q = i / count, loud = n.peak(q, q + 1 / count); return [v.x + q * v.w, v.y + clamp(0.9 - loud * 0.74 + (r() - 0.5) * 0.2 + (i % 2 ? 0.12 : 0), 0.06, 0.94) * v.h, loud] })
    const side = l.flatMap((p, i) => (i % 4 === 2 ? [[i, clamp(p[0] + (r() - 0.3) * 50 * k, v.x, v.x + v.w), v.y + clamp((p[1] - v.y) / v.h + (p[1] > v.y + v.h / 2 ? -0.42 : 0.42) * (0.6 + r() * 0.4), 0.04, 0.96) * v.h, 0.3 + r() * 0.4]] : []))
    const i0 = Math.min(count - 1, Math.floor(f * count)), q = f * count - i0, hx = mix(l[i0][0], l[i0 + 1][0], q), hy = mix(l[i0][1], l[i0 + 1][1], q)
    c.save(); c.beginPath(); c.rect(v.x - 20, 0, v.w * e + 40, h); c.clip()
    const line = (pts: number[][], col: string, lw: number) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (const p of pts) c.lineTo(p[0], p[1]); c.stroke() }
    line(l, css(b, 0.55), 1.3); for (const [i, X, Y] of side) line([l[i], [X, Y]], css(b, i / count < f ? 0.75 : 0.35), 1)
    const done = [...l.slice(0, i0 + 1), [hx, hy]]; line(done, css(a, 0.28), 7 * k); line(done, css(lighter(a, 0.25)), 2.4 * k + 0.4)
    const star = (x: number, y: number, m: number, lit: boolean) => { if (lit) glow(c, x, y, (9 + m * 13) * k, a, 0.75); dot(c, x, y, (1.5 + m * 2.5) * k + 0.4, lit ? ink('text') : css(b, 0.8)) }
    l.forEach((p, i) => star(p[0], p[1], p[2], i / count <= f)); for (const [i, X, Y, m] of side) star(X, Y, m * 0.7, i / count <= f)
    c.restore()
    if (!n.live) { glow(c, hx, hy, 34 * k, a, 1); c.fillStyle = ink('text'); for (const [L, T] of [[24, 1.6], [1.6, 24]]) { c.beginPath(); c.moveTo(hx - L * k, hy); c.lineTo(hx, hy - T * k); c.lineTo(hx + L * k, hy); c.lineTo(hx, hy + T * k); c.fill() } dot(c, hx, hy, 4.5 * k + 0.5, ink('text')) }
    // The cover's a photographic plate, held at its corners.
    const m = clamp(art.w * 0.05, 4, 10), x0 = art.x + m, y0 = art.y + m, s = art.w - m * 2, t = s * 0.14; covers(n, x0, y0, s); c.strokeStyle = glint(0.45); c.lineWidth = 1; c.strokeRect(x0 + 0.5, y0 + 0.5, s - 1, s - 1)
    c.strokeStyle = css(a); c.lineWidth = 2; c.beginPath(); for (const [X, Y, dx, dy] of [[art.x + 1, art.y + 1, 1, 1], [art.x + art.w - 1, art.y + 1, -1, 1], [art.x + 1, art.y + art.w - 1, 1, -1], [art.x + art.w - 1, art.y + art.w - 1, -1, -1]]) { c.moveTo(X + dx * t, Y); c.lineTo(X, Y); c.lineTo(X, Y + dy * t) } c.stroke()
  },
}
