// A pirate station. Put something on Preview, then throw the fader to air it.
import { albums, by, el, everyFrame, fillShelf, fitted, levels, long, player, playlists, power, seekWave, time, total, transport } from '../shared.js'

const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src })
const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }

export default async (root) => {
  await fillShelf()
  const feeds = [
    ...playlists().map((l) => ({ ...l, kind: `${l.tracks.length} tracks, ${long(total(l.tracks))}` })),
    ...['Afterimage', 'Overcast Disco', 'Glasswork', 'Small Gravity'].map((t) => { const a = by(t); return { name: a.title, col: a.palette[0], tracks: a.tracks, kind: a.artist } }),
  ]
  for (const f of feeds) f.imgs = await Promise.all([...new Set(f.tracks.map((t) => t.album.coverUrl))].slice(0, 5).map(load))
  let air = feeds[5], pre = feeds[1], base = 0, pos = 0, kind = 'Glitch', auto = null, flash = 0
  root.innerHTML = `<section class="rackw">
      <div class="tv prog"><canvas></canvas><header><b>On air</b><span></span></header></div>
      <div class="tv prev"><canvas></canvas><header><b>Preview</b><span></span></header></div>
      ${feeds.map((f, i) => `<button class="tv src s${i + 1}" data-i="${i}" style="--k:${f.col}" aria-label="Put ${f.name} on preview"><canvas></canvas><header><b>${i + 1}</b><span>${f.name}</span></header></button>`).join('')}
    </section>
    <footer class="desk2"><div class="sig" aria-hidden="true">ON AIR</div>
      <div class="play"><div class="tt"><b></b><span></span></div><div class="ro"></div></div>
      <div class="cuts"><div class="seg">${['Glitch', 'Blend', 'Slam'].map((k) => `<button>${k}</button>`).join('')}</div><div class="go2"><button data-c="cut"><b>Cut</b> <kbd>Space</kbd></button><button data-c="auto"><b>Auto</b> <kbd>Enter</kbd></button></div></div>
      <div class="fader"><canvas></canvas><input type="range" min="0" max="1000" value="0" aria-label="Fader from what's on air to preview"><span>Throw it all the way across to go live</span></div></footer>`
  const $ = (s) => root.querySelector(s), fader = $('.fader input')
  $('.ro').append(transport(), seekWave())
  const cvs = [...root.querySelectorAll('.src canvas')], prog = $('.prog canvas'), prev = $('.prev canvas')

  const label = () => {
    root.style.setProperty('--c', air.col); root.style.setProperty('--p', pre.col)
    $('.prog span').textContent = air.name; $('.prev span').textContent = `${pre.name}, ${pre.kind}`
    root.querySelectorAll('.src').forEach((b, i) => { b.classList.toggle('live', feeds[i] === air); b.classList.toggle('next', feeds[i] === pre) })
    root.querySelectorAll('.cuts .seg button').forEach((b) => (b.ariaPressed = String(b.textContent === kind)))
  }
  const take = () => { [air, pre] = [pre, air]; flash = 1; player.play(air.tracks); label() }
  const mix = () => Math.abs(pos - base)
  const slide = (v) => { pos = v; fader.value = v * 1000; if (mix() >= 0.995) { base = pos = Math.round(v); take() } if (power.lite) frame(0) }
  const cut = () => { cancelAnimationFrame(auto); auto = null; take(); if (mix()) { pos = base; fader.value = pos * 1000 } if (power.lite) frame(0) }
  const run = () => {
    if (auto) return
    if (power.lite) return cut()
    const from = pos, to = 1 - base, t0 = performance.now(), ms = kind === 'Slam' ? 350 : 1700
    const step = (t) => { const k = Math.min(1, Math.max(0, t - t0) / ms); slide(from + (to - from) * k); auto = k < 1 ? requestAnimationFrame(step) : null }
    auto = requestAnimationFrame(step)
  }
  fader.oninput = () => { cancelAnimationFrame(auto); auto = null; slide(fader.value / 1000) }
  // Let go half way and it stays mixed, like a real desk.
  $('.rackw').onclick = (e) => { const b = e.target.closest('.src'); if (!b) return; const f = feeds[b.dataset.i]; if (f !== air) { pre = f; label(); if (power.lite) frame(0) } }
  $('.rackw').ondblclick = (e) => { if (e.target.closest('.src') && pre === feeds[e.target.closest('.src').dataset.i]) cut() }
  $('.cuts .seg').onclick = (e) => { if (e.target.matches('button')) { kind = e.target.textContent; label() } }
  $('.go2').onclick = (e) => ({ cut, auto: run })[e.target.closest('button')?.dataset.c]?.()
  // After a mouse click, hand Space and Enter back to the desk.
  root.addEventListener('click', (e) => { if (e.detail) e.target.closest('button')?.blur() })
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.repeat) return
    if (feeds[e.key - 1]) root.querySelectorAll('.src')[e.key - 1].click()
    if (e.target.matches('button, a')) return
    if (e.key === ' ') { e.preventDefault(); cut() }
    if (e.key === 'Enter') run()
  })

  // ---- what's on the screens
  const picture = (c, w, h, f, t, i, lv, only) => {
    // A feed drifts over its covers, with a burst of static between them.
    const every = 5 + (i % 3), k = t / every + i * 0.37, img = f === air && only ? only : f.imgs[Math.floor(k) % f.imgs.length], p = k % 1
    const z = 1.4 + 0.22 * Math.sin(t * 0.3 + i) + lv * 0.08, s = Math.max(w, h) * z
    c.drawImage(img, (w - s) / 2 + Math.sin(t * 0.21 + i * 2) * s * 0.06, (h - s) / 2 + Math.cos(t * 0.17 + i) * s * 0.06, s, s)
    const burst = p < 0.05 && f.imgs.length > 1 && !only ? 1 : 0
    if (burst || lv > 0.72) for (let y = 0; y < h; y += h / 14) { const n = noise(y + Math.floor(t * 14) + i); if (n > 0.6) c.drawImage(c.canvas, 0, (y * c.canvas.height) / h, c.canvas.width, c.canvas.height / 14, (n - 0.8) * w * (burst ? 1.2 : 0.3), y, w, h / 14) }
    if (burst) for (let q = 0; q < 260; q++) { c.fillStyle = `rgb(255 255 255 / ${noise(q + t) * 0.7})`; c.fillRect(noise(q * 3 + t * 9) * w, noise(q * 7 + t * 5) * h, w * 0.05, 2) }
  }
  const lines = (c, w, h, t) => { c.fillStyle = '#00000048'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.5); c.fillStyle = '#ffffff12'; c.fillRect(0, ((t * 70) % (h * 1.4)) - h * 0.2, w, h * 0.14) }
  const covers = new Map(albums.map((a) => [a.id, null]))
  const frame = (t0) => {
    const t = t0 || 3.3, lv = levels(40, t)
    feeds.forEach((f, i) => { const [c, w, h] = fitted(cvs[i]); if (!w) return; picture(c, w, h, f, t, i, 0); lines(c, w, h, t + i) })
    { const [c, w, h] = fitted(prev); if (w) { picture(c, w, h, pre, t, 11, 0); lines(c, w, h, t) } }
    const [c, w, h] = fitted(prog), m = mix(), a = player.track.album
    if (covers.get(a.id) === null) { covers.set(a.id, undefined); load(a.coverUrl).then((i) => { covers.set(a.id, i); if (power.lite) frame(0) }) }
    if (!w) return
    picture(c, w, h, air, t, 20, player.on ? lv[1] : 0, covers.get(a.id))
    if (m > 0) {
      if (kind === 'Blend') { c.globalAlpha = m; picture(c, w, h, pre, t, 11, 0); c.globalAlpha = 1 }
      else if (kind === 'Slam') { c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(w * m * 1.4, 0); c.lineTo(w * m * 1.4 - w * 0.4, h); c.lineTo(0, h); c.clip(); picture(c, w, h, pre, t, 11, 0); c.restore(); c.strokeStyle = pre.col; c.lineWidth = 14; c.beginPath(); c.moveTo(w * m * 1.4, 0); c.lineTo(w * m * 1.4 - w * 0.4, h); c.stroke() }
      else for (let q = 0; q < 26; q++) if (noise(q * 5.3 + Math.floor(t * 9) * 0.13) < m) { c.save(); c.beginPath(); c.rect(0, (q * h) / 26, w, h / 26 + 1); c.clip(); c.translate((noise(q + Math.floor(t * 20)) - 0.5) * 90 * Math.sin(m * Math.PI), 0); picture(c, w, h, pre, t, 11, 0); c.restore() }
    }
    // the spectrum, burned into the picture
    const n = lv.length
    c.globalCompositeOperation = 'difference'; c.fillStyle = '#fff'
    lv.forEach((v, i) => c.fillRect((i * w) / n + 1, h - v * h * 0.4, w / n - 3, v * h * 0.4))
    c.globalCompositeOperation = 'source-over'
    lines(c, w, h, t)
    if (flash > 0.02 && t0) { c.fillStyle = `rgb(255 255 255 / ${flash})`; c.fillRect(0, 0, w, h); flash *= 0.82 }
    const [d, fw, fh] = fitted($('.fader canvas')), bars = Math.floor(fw / 14)
    for (let i = 0; i < bars; i++) { const x = i / bars, near = base ? x : 1 - x; d.fillStyle = near > m === true ? air.col : pre.col; d.globalAlpha = 0.35 + 0.65 * lv[i % n]; const bh = fh * (0.25 + 0.75 * lv[(i * 3) % n]); d.fillRect(i * 14 + 1, (fh - bh) / 2, 10, bh) }
    d.globalAlpha = 1
  }

  let was
  const now = () => { const t = player.track; if (was !== t) { was = t; $('.tt b').textContent = t.title; $('.tt span').textContent = `${t.artist}, ${t.album.title}`; if (power.lite) frame(0) } root.classList.toggle('off', !player.on) }
  player.play(air.tracks); player.t = 39
  player.subs.add(now); now(); label(); everyFrame(frame)
}
