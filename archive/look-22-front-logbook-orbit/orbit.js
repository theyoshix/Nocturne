// Folio in orbit: the same Folio, somewhere worth looking at. The room is a ship's observation deck, and the planet outside is made
// from the cover of whatever's playing. It's painted once for each album and then left alone.
import { player, rng } from './depth.js'
import folio from './folio.js'
import './orbit.css'

export default async (root) => {
  root.classList.add('folio'); await folio(root); const old = root.querySelector('.room'), cv = document.createElement('canvas'); cv.className = 'room sky6'; old.replaceWith(cv); let of, job = 0
  const paint = async (force) => {
    const a = player.track?.album; if (!a || (a === of && force !== true)) return; of = a; const mine = ++job, art = new Image(); art.src = a.coverUrl; await art.decode().catch(() => {}); if (mine !== job) return
    const w = (cv.width = root.clientWidth), h = (cv.height = root.clientHeight), c = cv.getContext('2d'), r = rng(5), [p, q = p] = a.palette, tint = (x, k, z) => { c.fillStyle = `color-mix(in srgb, ${x} ${k}%, ${z})`; return c.fillStyle }
    c.fillStyle = '#01040a'; c.fillRect(0, 0, w, h); const wash = (x, y, s, k) => { const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, k); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, 0, w, h) }; c.globalAlpha = 0.34; wash(w * 0.8, h * 0.12, w * 0.7, tint(q, 45, '#0b2a55')); wash(w * 0.15, h * 0.25, w * 0.5, tint(p, 35, '#08213f')); c.globalAlpha = 1
    for (let i = 0; i < (w * h) / 900; i++) { const b = r.next() ** 5; c.fillStyle = `rgba(${r.next() < 0.3 ? '190,215,255' : '235,245,255'},${0.2 + b * 0.8})`; const s = 0.7 + b * 1.7; c.fillRect(r.range(0, w), r.range(0, h * 0.85), s, s) }
    // The planet: the cover pulled into bands and wrapped on a ball, lit from the upper right
    const R = Math.max(w * 0.72, h * 0.62), X = w * 0.36, Y = h * 0.36 + R, skin = document.createElement('canvas'), S = (skin.width = skin.height = 700), k = skin.getContext('2d'); k.filter = 'blur(2px) saturate(1.2)'; k.drawImage(art, -20, -20, S + 40, S + 40); k.filter = 'none'; const flat = k.getImageData(0, 0, S, S), out = k.createImageData(S, S), T = -0.38, ct = Math.cos(T), st = Math.sin(T), waves = Array.from({ length: 9 }, () => [r.range(2, 26), r.range(3, 14), r.range(0, 6)])
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = (i / S) * 2 - 1, y = (j / S) * 2 - 1, d = x * x + y * y; if (d > 1) continue; const z = Math.sqrt(1 - d), u = x * ct - y * st, v = x * st + y * ct; let lon = Math.atan2(u, z) / 3.1416 + 0.5, lat = Math.asin(v) / 3.1416 + 0.5; let n = 0; for (const [f, g, o] of waves) n += Math.sin(lon * f * 4 + o + Math.sin(lat * g * 5 + o) * 1.6) / f; lat += n * 0.03; lon += n * 0.09; const m = (((Math.floor(lat * S * 3.1) % S) + S) % S) * S + (((Math.floor(lon * S * 0.45) % S) + S) % S), light = Math.max(0, x * 0.5 - y * 0.72 + z * 0.42), s = 0.03 + light ** 1.25 * 1.05, e = (j * S + i) * 4; for (let b = 0; b < 3; b++) out.data[e + b] = flat.data[m * 4 + b] * s + [4, 12, 20][b] * light; out.data[e + 3] = 255 }
    k.clearRect(0, 0, S, S); k.putImageData(out, 0, 0); const air = `color-mix(in srgb, ${p} 35%, #a8ecff)`; c.save(); c.shadowColor = '#7fd8ff'; c.shadowBlur = 46; c.fillStyle = '#0a2033'; c.beginPath(); c.arc(X, Y, R - 1, 0, 7); c.fill(); c.restore(); c.save(); c.beginPath(); c.arc(X, Y, R, 0, 7); c.clip(); c.imageSmoothingQuality = 'high'; c.drawImage(skin, X - R, Y - R, R * 2, R * 2); c.restore()
    const rim = c.createLinearGradient(X - R * 0.7, 0, X + R * 0.95, 0); rim.addColorStop(0, '#0000'); rim.addColorStop(0.35, tint(air, 60, '#0000')); rim.addColorStop(0.75, '#f2fdff'); rim.addColorStop(1, '#0000'); for (const [lw, al] of [[14, 0.16], [6, 0.34], [2, 0.95]]) { c.globalAlpha = al; c.strokeStyle = rim; c.lineWidth = lw; c.beginPath(); c.arc(X, Y, R, Math.PI * 1.08, Math.PI * 1.96); c.stroke() } c.globalAlpha = 1
    // Its ring, seen nearly edge on
    c.save(); c.translate(X, Y - R * 0.18); c.rotate(-0.34); c.scale(1, 0.13); for (let i = 0; i < 46; i++) { c.globalAlpha = r.range(0.04, 0.4); c.strokeStyle = tint(i % 3 ? air : q, 70, '#dff6ff'); c.lineWidth = r.range(1, 5); c.beginPath(); c.arc(0, 0, R * (1.24 + i * 0.0085), Math.PI * 1.0, Math.PI * 2.04); c.globalAlpha *= 0.8; c.stroke() } c.restore(); c.globalAlpha = 1
    // The deck you're standing on: window ribs, a sill, and a little of the planet's light on them
    const rib = (x, t) => { const l = c.createLinearGradient(x - t, 0, x + t, 0); l.addColorStop(0, '#0a1a26'); l.addColorStop(0.75, '#02070c'); l.addColorStop(1, tint(air, 55, '#02070c')); c.fillStyle = l; c.beginPath(); c.moveTo(x - t * 0.6, 0); c.lineTo(x + t * 0.6, 0); c.lineTo(x + t, h); c.lineTo(x - t, h); c.fill() }; for (const x of w < 600 ? [0, w] : [0, w * 0.335, w * 0.665, w]) rib(x, w < 600 ? 5 : 9)
  }
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => paint(true), of ? 200 : 0) }).observe(root); player.subs.add(() => paint())
}
