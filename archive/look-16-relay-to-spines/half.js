// Shared by the fifth set of light layouts: a drawing on one side with the list on the other, and pointing at things in a drawing.
import { clamp } from './glow.js'
import { put } from './kit.js'
import './half.css'

export const hit = '<div class="hit"></div><div class="tip" role="status" hidden></div>'
export const COLD = ['#8fe6ff', '#5b9dff', '#7af0dc', '#a9a2ff', '#35bfff', '#d3ecff', '#6f86ff']
/** Puts the list beside the drawing (or under it, when narrow) and returns the drawing's rectangle. */
export function halves(api, root, { part = 0.5, tall = 0.42, small = 0.32 } = {}) {
  const { W, H } = api, wide = W >= 1120, foot = api.small ? 146 : 170, y = api.small ? 48 : 54; api.$('.songs').classList.add('at'); let G
  if (wide) { const x = W * part + 6; put(root, { sl: x, sw: W - x - 16, st: 56, sh: H - 56 - foot }); G = { x: 12, y, w: W * part - 18, h: H - foot - y - 2, wide } }
  else { const h = H * (api.small ? small : tall), g = api.small ? 8 : 16; put(root, { sl: g, sw: W - g * 2, st: y + h + 8, sh: H - y - h - 8 - foot }); G = { x: 8, y, w: W - 16, h, wide } }
  over(root, G); return G
}
export const over = (root, G) => put(root, { hx: G.x, hy: G.y, hw: G.w, hh: G.h })
/** find(x, y) gives { say, ... } for what's under the pointer; hot() hears about it, go() gets clicks. */
export function touch(root, find, go, hot) {
  const h = root.querySelector('.hit'), tip = root.querySelector('.tip'), at = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  h.onpointermove = (e) => { const [x, y] = at(e), k = find(x, y); tip.hidden = !k; h.style.cursor = k ? 'pointer' : ''; if (k) { tip.textContent = k.say; tip.style.left = `${clamp(x, 110, root.clientWidth - 110)}px`; tip.style.top = `${Math.max(30, y - 16)}px` } hot(k) }
  h.onpointerleave = () => { tip.hidden = true; hot(null) }; h.onclick = (e) => { const k = find(...at(e)); if (k) go(k) }
}
/** Puts song i a few rows down from the top of the list. */
export const show = (api, i) => { if (i < 0) return; api.goTo(i); api.box.scrollTop = (i - 2) * api.rowH }
