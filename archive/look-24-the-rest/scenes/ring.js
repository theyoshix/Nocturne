// A round table top whose rim is the song's shape. Click or turn it to move through the song.
import { clamp, fit, player, rngBars, SPARK, time } from './depth.js'
export function songRing(disc) {
  disc.innerHTML = '<canvas></canvas><div class="ring" role="slider" tabindex="0" aria-label="Position in song" aria-valuemin="0" aria-valuemax="100"></div>'
  const [cv, ring] = disc.children, N = 180; let of, shape, was
  const draw = (force) => {
    const t = player.track; if (!t || !cv.offsetWidth) return; const f = player.t / t.duration, now = Math.round(f * 720); if (force !== true && of === t && was === now) return; if (of !== t) { of = t; shape = rngBars(t.seed, N) } was = now
    const [c, w] = fit(cv), R = w / 2, at = (i) => (i / N) * Math.PI * 2 + Math.PI / 2, ray = (a, r1, r2, s, l) => { c.strokeStyle = s; c.lineWidth = R * l; c.beginPath(); c.moveTo(Math.cos(a) * R * r1, Math.sin(a) * R * r1); c.lineTo(Math.cos(a) * R * r2, Math.sin(a) * R * r2); c.stroke() }; c.translate(R, R)
    for (let i = 0; i < N; i++) { const v = 0.015 + shape[i] * 0.075; ray(at(i), 0.87 - v, 0.87 + v, i / N < f ? '#e4f8ff' : '#6fc8e680', 0.016) } ray(at(f * N), 0.74, 0.99, SPARK, 0.018); ring.ariaValueNow = Math.round(f * 100); ring.ariaValueText = `${time(player.t)} of ${time(t.duration)}`
  }
  const turn = (e) => { const R = ring.offsetWidth / 2, a = (Math.atan2(e.offsetY - R, e.offsetX - R) - Math.PI / 2) / (Math.PI * 2); player.seek(clamp(((a % 1) + 1) % 1, 0, 0.999)) }
  ring.onpointerdown = (e) => { ring.setPointerCapture(e.pointerId); turn(e) }; ring.onpointermove = (e) => { if (ring.hasPointerCapture(e.pointerId)) turn(e) }
  ring.onkeydown = (e) => { const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d) { player.seek(clamp((player.t + d) / player.track.duration, 0, 0.999)); e.preventDefault(); e.stopPropagation() } }
  player.subs.add(draw); return { draw }
}
