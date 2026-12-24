// Beam. The song that's playing is the projector: light rises off its waveform and draws everything above it. The songs are on the
// nearest sheet; the albums they come from stand in a line beside it, going away from you, each with its own track list.
import './beam.css'
import { albums, el, fitted, icon, player, rngBars, time } from '../shared.js'
import { clamp, cover, deck, keys, name, room, ruler, songs, soon, wave, WHITE } from './lumen.js'

export default async function beam(root) {
  let line = [], mid = 0, want = 0, G, was
  const slab = (a, api) => {
    if (a.slab) return a.slab
    const bars = rngBars(a.tracks[0].seed, 40).map((v, i) => `M${i * 5 + 2} 40V${(40 - v * 36).toFixed(1)}`).join('')
    const n = el(`<article class="slab pan"><button class="pick" aria-label="Show only ${a.title}, ${a.artist}"><img alt="" draggable="false" src="${a.coverUrl}"></button><button class="rd play" aria-label="Play ${a.title}">${icon.play}</button><h2>${a.title}</h2><p>${a.artist}, ${a.year}</p><ol></ol><svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path d="${bars}"/></svg></article>`)
    n.querySelector('.pick').onclick = () => api.narrow(a.title, (t) => t.album === a); n.querySelector('.play').onclick = () => player.play(a.tracks)
    n.querySelector('ol').append(...a.tracks.map((t, i) => { const b = el(`<li><button><b>${t.title}</b><i>${time(t.duration)}</i></button></li>`); b.firstChild.onclick = () => player.play(a.tracks, i); b.t = t; return b })); return (a.slab = n)
  }
  function stand(api) {
    if (!G) return
    const box = api.$('.slabs'), keep = new Set()
    for (let i = Math.max(0, Math.ceil(mid - 1.2)); i < Math.min(line.length, mid + 8); i++) {
      const a = line[i], n = slab(a, api), d = i - mid, off = d < 0 ? 1 + d : 1; keep.add(n); if (!n.isConnected) { box.append(n); lit(n) }
      n.style.transform = `translate3d(${(G.x + (d < 0 ? d * 190 : Math.min(d, 1) * (G.sw + 24) + Math.max(0, d - 1) * G.step)).toFixed(1)}px,0,${(-Math.max(0, d) * G.deep + Math.min(0, d) * -120).toFixed(1)}px) rotateY(${(-8 - clamp(d, 0, 1) * 36).toFixed(1)}deg)`
      n.style.opacity = clamp(off * (1 - Math.max(0, d) * 0.05), 0, 1).toFixed(2); n.style.zIndex = 20 - i + Math.floor(mid); n.inert = d < -0.4 || d > 5.5; n.classList.toggle('front', Math.abs(d) < 0.5)
    }
    for (const n of [...box.children]) if (!keep.has(n)) n.remove()
  }
  const lit = (n) => { for (const l of n.querySelectorAll('li')) l.classList.toggle('on', l.t === was) }
  function aim(api) { const i = Math.floor(api.first()), rowsIn = api.box.clientHeight / api.rowH, at = api.cur >= i && api.cur < i + rowsIn ? api.cur : i + 1, a = api.items[clamp(at, 0, api.items.length - 1)]?.album; want = Math.max(0, line.indexOf(a)) }
  let A
  A = await deck(root, `<canvas class="beams"></canvas><div class="slabs" aria-label="Albums in this list"></div><div class="secs" aria-label="Filters"></div>${ruler}${songs}<section class="ply" aria-label="Now playing">${cover}${name}${keys}<p class="fmt"></p>${soon}${wave}</section>`, {
    scene: (cv) => room(cv, { seed: 11, floor: 0.84, warm: 0.42, glow: [0.5, 0.95] }),
    layout(api) {
      const { W, H, small } = api, tall = W < 1120, left = small ? 8 : 92, w = small ? W - 50 : tall ? W * 0.62 : W * 0.57, top = small ? 48 : 58, ph = small ? 150 : 164, h = H - top - ph - (small ? 6 : 22), sw = tall ? 200 : 262
      G = { x: left + w + (tall ? 4 : 18), sw, step: sw * 1.02, deep: 95 }
      for (const [k, v] of Object.entries({ left, w, top, h, ph, sw })) root.style.setProperty(`--${k}`, `${v}px`); stand(api)
    },
    built(api) { line = [...new Set(api.items.map((t) => t.album))]; aim(api); if (Math.abs(want - mid) > 6) mid = want + 1.5; stand(api) },
    moved(api) { aim(api) },
    track(t) { was = t; for (const a of albums) if (a.slab) lit(a.slab) },
    draw({ lv, lite }) {
      if (!A) return
      if (lite) mid = want; if (Math.abs(want - mid) > 0.002) { mid += (want - mid) * 0.12; stand(A) } else if (lite) stand(A)
      const [c, w, h] = fitted(root.querySelector('.beams')), y = h - 46, n = 30, g = c.createLinearGradient(0, y, 0, 0); g.addColorStop(0, '#7fe0ff'); g.addColorStop(0.12, '#46c4f2a8'); g.addColorStop(0.5, '#2a9fd838'); g.addColorStop(1, '#2a9fd800')
      c.globalCompositeOperation = 'lighter'; c.fillStyle = g
      for (let i = 0; i < n; i++) { const x = 40 + ((w - 80) * (i + 0.5)) / n, half = (w / n) * (0.1 + (i % 3) * 0.13), up = w / 2 + (x - w / 2) * 1.28, v = lite ? 0.5 : 0.25 + lv[(i * 7) % 48] * 0.95; c.globalAlpha = 0.06 + v * 0.2; c.beginPath(); c.moveTo(x - half, y); c.lineTo(up - half * 2.6, 0); c.lineTo(up + half * 2.6, 0); c.lineTo(x + half, y); c.fill() }
      c.globalAlpha = 0.8; const line_ = c.createLinearGradient(0, 0, w, 0); line_.addColorStop(0, '#0000'); line_.addColorStop(0.5, WHITE); line_.addColorStop(1, '#0000'); c.fillStyle = line_; c.fillRect(0, y - 0.7, w, 1.4)
    },
  })
  mid = want; stand(A)
}
