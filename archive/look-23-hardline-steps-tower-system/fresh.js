// Shared by the set that starts over: only the library and the plumbing come from depth.js. Each scene has its own colours and shapes.
import { el, fit, player, rngBars } from './depth.js'
export * from './depth.js'
export const mount = (root, html) => { const d = el(`<div class="d3 new">${html}</div>`); root.append(d); const size = () => { const w = root.clientWidth; root.classList.toggle('wide', w > 1050); root.classList.toggle('sm', w < 600) }; size(); new ResizeObserver(size).observe(root); return d }
/** A seek bar. `paint(c, w, h, f, shape)` draws the song's shape with f of it played. */
export const seek = (paint) => {
  const box = el('<div class="wv"><canvas></canvas><input type="range" min="0" max="1000" data-do="seek" aria-label="Position in song"></div>'), cv = box.firstChild; let last
  const draw = (force) => { const t = player.track; if (!t || !cv.offsetWidth) return; const key = t.id + Math.round((player.t / t.duration) * cv.offsetWidth); if (force !== true && key === last) return; last = key; const [c, w, h] = fit(cv); paint(c, w, h, player.t / t.duration, rngBars(t.seed, 300), t) }
  player.subs.add(draw); new ResizeObserver(() => draw(true)).observe(box); return box
}
/** The colours of an album as hue, lifted or lowered to a lightness that reads. */
export const shade = (css, l, s = 0.15) => `oklch(from ${css} ${l} max(c, ${s}) h)`
