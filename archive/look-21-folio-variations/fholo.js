// Folio as more of a hologram: the same layout, but the pane is made of points of light in a frame that splits into colours at
// its edges, and every album lights the space around it in its own colours. Painted once, so it costs nothing at rest.
import { el, fit, rng } from './depth.js'
import folio from './folio.js'
import './fvary.css'
export default async (root) => {
  await folio(root, { holo: 1 }); const mid = root.querySelector('.mid'), cv = el('<canvas class="points9" aria-hidden="true"></canvas>'); mid.prepend(cv)
  const paint = () => {
    if (!cv.offsetWidth) return; const [c, w, h] = fit(cv), r = rng(7), e = 14
    // The pane: a lattice of points, brighter towards the edges and the projector below, thin in the middle where you read
    for (let y = e + 4; y < h - e; y += 5) for (let x = e + 4; x < w - e; x += 5) { const near = Math.min(x - e, w - e - x, h - e - y, (y - e) * 1.4), a = 0.05 + 0.34 * Math.exp(-near / 26) + 0.16 * Math.exp(-(h - y) / 90) * Math.exp(-(((x - w / 2) / (w * 0.34)) ** 2)); c.fillStyle = `rgba(150,232,255,${a * r.range(0.4, 1.3)})`; c.fillRect(x, y, 1.3, 1.3) }
    // The frame: three thin lines a hair apart, so its edges break into colour, with gaps and brighter runs
    c.globalCompositeOperation = 'lighter'; const x0 = e, y0 = e, x1 = w - e, y1 = h - e, run = (a, b, side, s, col, t) => { c.fillStyle = col; const L = side % 2 ? y1 - y0 : x1 - x0, p = a * L, q = (b - a) * L; if (side === 0) c.fillRect(x0 + p, y0 + s, q, t); if (side === 2) c.fillRect(x0 + p, y1 - s - t, q, t); if (side === 1) c.fillRect(x1 - s - t, y0 + p, t, q); if (side === 3) c.fillRect(x0 + s, y0 + p, t, q) }
    for (let side = 0; side < 4; side++) { run(0, 1, side, -2.5, '#5a63ffb0', 1.4); run(0, 1, side, 0, '#d8f8ff', 1.3); run(0, 1, side, 2.5, '#28e6d2a0', 1.4); for (const [a, b] of [[0, 0.09], [0.16, 0.2], [0.44, 0.56], [0.8, 0.84], [0.91, 1]]) run(a, b, side, -7, '#eafcff', 2.4) }
    c.fillStyle = '#c9f3ff90'; for (let x = x0 + (x1 - x0) * 0.58; x < x1 - (x1 - x0) * 0.22; x += 7) c.fillRect(x, y0 - 9, 1.2, 5); for (let y = y0 + (y1 - y0) * 0.58; y < y1 - (y1 - y0) * 0.22; y += 7) for (const x of [x0 - 9, x1 + 4]) c.fillRect(x, y, 5, 1.2)
  }
  new ResizeObserver(paint).observe(mid)
}
