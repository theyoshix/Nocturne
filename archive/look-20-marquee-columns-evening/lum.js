// Shared by the light set. These are holograms: light, not glass. So nothing has thickness, everything faces you, and
// nothing is ever darker than the room behind it. The mouse never moves the panes; it acts on what's in them.
import { el, player, room, strip, time, verse } from './depth.js'
import './lum.css'

/** Runs f at most every `ms`, always ending on the latest call: enough for the eye, and far less redrawing. */
export const calm = (f, ms = 60) => { let id = 0, due = 0, a; return (...x) => { a = x; const go = () => { id = 0; due = performance.now() + ms; f(...a) }, left = due - performance.now(); if (id) return; left <= 0 ? go() : (id = setTimeout(go, left)) } }

/** A dark room, the light in it, and the player along the bottom. `mid` is where a scene puts itself. */
export function stage(root, kind) {
  root.append(el('<div class="d3 lum"><main class="mid"></main></div>')); const d = root.firstElementChild, bar = strip(); d.prepend(room(kind)); d.append(bar)
  const size = () => { root.classList.toggle('sm', root.clientWidth < 600); root.classList.toggle('wide', root.clientWidth > 1050) }; size(); new ResizeObserver(size).observe(root)
  // Point at the song's shape to see what's there before you jump to it
  const wv = bar.querySelector('.wv'), tip = el('<div class="there" hidden><i></i><p><b></b><span></span></p></div>'); wv.append(tip)
  wv.addEventListener('pointermove', (e) => { const t = player.track; if (!t) return; const b = wv.getBoundingClientRect(), f = Math.max(0, Math.min(0.999, (e.clientX - b.left) / b.width)), v = verse(t); tip.hidden = false; tip.style.left = `${f * 100}%`; tip.classList.toggle('end', f > 0.6); tip.querySelector('b').textContent = time(f * t.duration); tip.querySelector('span').textContent = v[Math.floor(f * v.length)] }); wv.addEventListener('pointerleave', () => (tip.hidden = true))
  return d.querySelector('.mid')
}
