// Paints slime, once, into a picture that's then left alone. How far every pixel is from the edge gives the slime its shape, and which way it
// faces there: that's enough to light it like something wet, with a pale outline, darker folds and white glints.
import { ink, parts, type Token } from '../theme'

export interface Drip { x: number; r: number; /** How far down its tip is. */ to: number }
/** `edge` is how far down the slime comes between its drips. `drops` have already let go. All of it in CSS pixels. */
export interface Goo { w: number; h: number; edge(x: number): number; drips: Drip[]; drops?: Drip[]; /** How thick it looks. */ deep: number; scale?: number; /** Colors from here, if not from the page. */ on?: HTMLElement }

type Rgb = number[]
const melt = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const rise = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
const colors = (on?: HTMLElement): Rgb[] => (['slime-a', 'slime-mid', 'slime-b', 'slime-rim', 'slime-shine'] as Token[]).map((t) => {
  if (!on) return parts(ink(t))
  const e = document.createElement('i'); e.style.color = `var(--${t})`; on.append(e)
  const c = parts(getComputedStyle(e).color); e.remove(); return c
})

export function paint({ w, h, edge, drips, drops = [], deep, scale = 1, on }: Goo): HTMLCanvasElement {
  const s = devicePixelRatio * scale, W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s)), d = new Float32Array(W * H), k = deep * 1.5
  for (let i = 0; i < W; i++) { const e = edge((i + 0.5) / s), lean = (edge((i + 0.5) / s + 1) - e), by = 1 / Math.hypot(1, lean); for (let j = 0; j < H; j++) d[j * W + i] = ((j + 0.5) / s - e) * by }
  for (const { x, r, to } of drips) {
    const tip = to - r, side = r * 1.7 + k, a = Math.max(0, Math.floor((x - side) * s)), b = Math.min(W, Math.ceil((x + side) * s)), low = Math.min(H, Math.ceil((to + k) * s)), root = edge(x), sway = Math.sin(x * 0.7) * r * 0.22
    for (let j = 0; j < low; j++) {
      // A heavy end, a thin neck, and wider again where it comes out of the rest.
      const y = (j + 0.5) / s, up = Math.max(0, tip - y), from = Math.max(0, y - root), wide = r * (0.44 + 0.56 * Math.exp(-((up / (r * 2)) ** 2)) + 0.75 * Math.exp(-from / (r * 0.7))), mid = x + sway * Math.sin(up / (r * 2.4)), under = Math.max(0, y - tip)
      for (let i = a; i < b; i++) { const q = j * W + i, v = Math.hypot((i + 0.5) / s - mid, under) - wide; if (v < d[q] + k) d[q] = melt(d[q], v, k) }
    }
  }
  for (const { x, r, to } of drops) {
    const y0 = to - r
    for (let j = Math.max(0, Math.floor((y0 - r * 3) * s)); j < Math.min(H, Math.ceil((to + 2) * s)); j++) {
      // Round below and drawn out to a point above.
      const y = (j + 0.5) / s - y0, wide = y < 0 ? Math.max(0.02, Math.cos(Math.min(1, -y / (r * 2)) * Math.PI * 0.5) ** 1.25) : 1
      for (let i = Math.max(0, Math.floor((x - r - 2) * s)); i < Math.min(W, Math.ceil((x + r + 2) * s)); i++) { const q = j * W + i, X = Math.abs((i + 0.5) / s - x); d[q] = Math.min(d[q], y < 0 ? (y < -r * 2 ? 9 : (X - r * wide) * 0.85) : Math.hypot(X, y) - r) }
    }
  }
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!, pic = c.createImageData((cv.width = W), (cv.height = H)), o = pic.data, [A, M, B, rim, shine] = colors(on), n = Math.max(1, Math.round(s * Math.min(2, deep * 0.22)))
  Object.assign(cv.style, { width: `${w}px`, height: `${h}px` })
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const q = j * W + i, v = d[q] * s
    if (v > 1) continue
    const l = Math.max(0, i - n), r = Math.min(W - 1, i + n), u = Math.max(0, j - n), b = Math.min(H - 1, j + n)
    const e = 1 - Math.min(1, Math.max(0, -d[q] / deep)), gx = ((d[j * W + r] - d[j * W + l]) * s) / (r - l || 1), gy = ((d[b * W + i] - d[u * W + i]) * s) / (b - u || 1)
    let x = gx * e, y = gy * e, z = Math.sqrt(Math.max(0, 1 - e * e)) + 0.12
    const len = Math.hypot(x, y, z); x /= len; y /= len; z /= len
    // Its own color: the top one for most of the way, and the last one only at the tips.
    const t = (j + 0.5) / H, t1 = rise(0.1, 0.5, t), t2 = rise(0.36, 0.86, t)
    const up = Math.max(0, x * -0.48 + y * -0.67 + z * 0.57), under = Math.max(0, x * 0.5 + y * 0.8 + z * 0.33) ** 3
    const lit = 0.4 + 0.72 * up, line = rise(0.45, 1, e) * (0.3 + 0.55 * Math.max(0, -x * 0.7 - y * 0.35 + 0.35)), glint = rise(0.9, 0.945, x * -0.44 + y * -0.5 + z * 0.745), wet = rise(0.975, 0.998, x * -0.62 + y * 0.05 + z * 0.78) * 0.4, white = Math.min(1, glint * 0.95 + wet)
    for (let m = 0; m < 3; m++) {
      const own = (A[m] + (M[m] - A[m]) * t1) * (1 - t2) + B[m] * t2
      let p = own * lit + (own * 0.35 + rim[m] * 0.4) * under
      p += (rim[m] - p) * line; p += (shine[m] - p) * white
      o[q * 4 + m] = p
    }
    o[q * 4 + 3] = 255 * Math.min(1, Math.max(0, 0.5 - v))
  }
  c.putImageData(pic, 0, 0)
  return cv
}
