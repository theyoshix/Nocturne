// Still pictures of four directions, not working screens. ?s=<name> picks one;
// &bare hides the tabs (for screenshots).
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/500.css'
import '@fontsource/tektur/700.css'
import '@fontsource/limelight/400.css'
import { sampleLibrary } from '/src/library.ts'
import { rng } from '/src/lib/random.ts'
import lunaris from './lunaris.png'

const W = 1600
const H = 900
const stage = document.getElementById('stage')
const load = (src) => new Promise((ok, no) => Object.assign(new Image(), { onload() { ok(this) }, onerror: no, src }))
await Promise.all(['700 40px Tektur', '500 40px Tektur', '40px Limelight', '600 20px "Saira Semi Condensed"'].map((f) => document.fonts.load(f)))
const { albums, plays } = await sampleLibrary()
for (const a of albums) { a.img = await load(a.coverUrl); a.plays = plays[a.id] }
const by = (t) => albums.find((a) => a.title === t)

const add = (html, style = '', cls = '') => {
  const el = document.createElement('div')
  el.className = `abs ${cls}`
  el.style.cssText = style
  el.innerHTML = html
  stage.append(el)
  return el
}
const canvas = (w = W, h = H, cls = 'bg') => {
  const el = document.createElement('canvas')
  el.width = w * 1.5
  el.height = h * 1.5
  el.style.cssText = `width:${w}px;height:${h}px`
  el.className = cls
  const c = el.getContext('2d')
  c.scale(1.5, 1.5)
  return [c, el]
}
const lg = (c, x0, y0, x1, y1, ...stops) => {
  const g = c.createLinearGradient(x0, y0, x1, y1)
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s))
  return g
}
const rg = (c, x, y, r, ...stops) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s))
  return g
}
const ctl = (style = '') => `<div class="ctl" style="${style}"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg><div class="p"><svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></div><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></div>`
const bump = (i, n, r) => Math.min(1, (0.25 + 0.75 * Math.abs(Math.sin(i / n * 9) * Math.cos(i / n * 23))) * r.range(0.55, 1))

const scenes = {
  'Takeover: techno': () => {
    const a = by('Afterimage')
    const [c, el] = canvas()
    stage.append(el)
    const r = rng(5)
    c.fillStyle = lg(c, 0, 0, 0, H, '#0b0118', '#3a0a63', '#c0158f')
    c.fillRect(0, 0, W, H)
    const cx = 965, cy = 430
    for (let i = 9; i >= 0; i--) { c.fillStyle = `hsl(${312 - i * 5} 95% ${64 - i * 4.2}% / ${i ? 0.2 : 1})`; c.beginPath(); c.arc(cx, cy, 250 + i * 46, 0, 7); c.fill() }
    c.fillStyle = lg(c, 0, cy - 250, 0, cy + 250, '#ffe3f8', '#ff4fc8', '#a312e0')
    c.beginPath(); c.arc(cx, cy, 250, 0, 7); c.fill()
    // spectrum rays
    for (let i = 0; i < 180; i++) {
      const t = (i / 180) * Math.PI * 2, v = bump(Math.min(i, 180 - i), 90, r)
      c.strokeStyle = v > 0.6 ? '#fff' : '#ff7ddb'
      c.lineWidth = 4
      c.beginPath(); c.moveTo(cx + Math.cos(t) * 272, cy + Math.sin(t) * 272); c.lineTo(cx + Math.cos(t) * (276 + v * 130), cy + Math.sin(t) * (276 + v * 130)); c.stroke()
    }
    // the floor: the cover's stripes, running to the front
    for (let i = 0; i < 13; i++) { const y = 560 + i * i * 2.1; c.fillStyle = '#12021f'; c.fillRect(0, y, W, 5 + i * 2.6) }
    c.fillStyle = lg(c, 0, 640, 0, H, '#12021f00', '#0b0118f5'); c.fillRect(0, 640, W, 260)
    // title, sliced
    c.font = '700 262px Tektur'
    const slice = (y0, y1, dx, fill) => { c.save(); c.beginPath(); c.rect(0, y0, W, y1 - y0); c.clip(); c.fillStyle = fill; c.fillText('AFTER', 40 + dx, 330); c.fillText('IMAGE', 40 + dx, 556); c.restore() }
    c.globalCompositeOperation = 'screen'
    slice(0, H, 12, '#00c8ff66'); slice(0, H, -12, '#ff2d7a77')
    c.globalCompositeOperation = 'source-over'
    slice(0, 236, 0, '#fff'); slice(236, 268, 38, '#fff'); slice(268, 446, 0, '#fff'); slice(446, 470, -30, '#fff'); slice(470, H, 0, '#fff')
    // waveform as the horizon
    for (let i = 0; i < 300; i++) { const v = bump(i, 300, r) * 64; c.fillStyle = i < 118 ? '#fff' : '#ffffff55'; c.fillRect(48 + i * 5.02, 768 - v / 2, 3, v) }
    c.fillStyle = '#ff4fc8'; c.fillRect(48 + 118 * 5.02, 722, 4, 92)
    add(`<div class="tk" style="font-size:33px;font-weight:700">Quiet Harbour</div><div style="font-size:21px">Kasei District, 2025</div>`, 'left:48px;top:606px')
    add(ctl('--p:1'), 'left:48px;bottom:14px').querySelector('.p').style.cssText = 'background:#fff;color:#4b0b7a'
    add('<div style="font-size:19px">0:54 / 2:17 &nbsp; FLAC 24/96 &nbsp; Exclusive</div>', 'right:48px;bottom:38px')
    add(a.tracks.map((t, i) => `<div style="padding:5px 14px;font-size:20px;${i ? 'color:#ffffffd0' : 'background:#fff;color:#4b0b7a;font-weight:600'}">${t.title}</div>`).join(''), 'right:48px;top:70px;text-align:right')
  },

  'Takeover: jazz': () => {
    const a = by('Night Market')
    const [c, el] = canvas()
    stage.append(el)
    const r = rng(12)
    c.fillStyle = lg(c, 0, 0, W, H, '#1a0d05', '#3d1c08', '#120a12'); c.fillRect(0, 0, W, H)
    c.globalCompositeOperation = 'screen'
    for (let i = 0; i < 95; i++) {
      const x = r.next() * W, y = r.range(200, 860), s = r.range(14, 105), h = r.pick([28, 38, 12, 175])
      c.fillStyle = `hsl(${h} 90% 56% / ${r.range(0.08, 0.3)})`; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill()
      c.strokeStyle = `hsl(${h} 95% 70% / 0.25)`; c.lineWidth = 2; c.stroke()
    }
    // strings of lanterns
    for (const [y0, n] of [[70, 11], [150, 8]]) {
      c.strokeStyle = '#ffcf8f66'; c.lineWidth = 2; c.beginPath()
      const at = (t) => [t * W, y0 + Math.sin(t * Math.PI) * 120]
      for (let t = 0; t <= 1.01; t += 0.02) c.lineTo(...at(t)); c.stroke()
      for (let i = 0; i < n; i++) { const [x, y] = at((i + 0.5) / n); c.fillStyle = rg(c, x, y + 26, 100, '#ffb84dcc', '#ff7a1a33', '#0000'); c.fillRect(x - 100, y - 74, 200, 200); c.fillStyle = '#ffd98a'; c.beginPath(); c.ellipse(x, y + 26, 19, 24, 0, 0, 7); c.fill() }
    }
    for (let i = 0; i < 420; i++) { const x = r.next() * W, y = r.next() * H, l = r.range(20, 100); c.strokeStyle = `rgb(255 225 180 / ${r.range(0.05, 0.3)})`; c.lineWidth = r.range(1, 2.4); c.beginPath(); c.moveTo(x, y); c.lineTo(x - l * 0.15, y + l); c.stroke() }
    c.globalCompositeOperation = 'source-over'
    c.fillStyle = lg(c, 0, 420, 0, H, '#0a050200', '#0a0502ee'); c.fillRect(0, 420, W, 480)
    c.font = '196px Limelight'; c.textAlign = 'center'
    c.shadowColor = '#ff8a1f'; c.shadowBlur = 70; c.fillStyle = '#ffe9c4'; c.fillText('Night Market', 800, 452); c.shadowBlur = 0
    // the waveform as a slow smoke line
    for (let k = 0; k < 7; k++) { c.strokeStyle = `rgb(255 ${190 + k * 8} ${110 + k * 18} / ${0.75 - k * 0.09})`; c.lineWidth = 2.6; c.beginPath(); for (let x = 180; x <= 1420; x += 4) { const e = Math.sin(((x - 180) / 1240) * Math.PI); c.lineTo(x, 586 + e * (32 + k * 5) * Math.sin(x / 47 + k * 0.35) * Math.cos(x / 131)) } c.stroke() }
    c.fillStyle = '#ffe9c4'; c.beginPath(); c.arc(760, 586, 9, 0, 7); c.fill()
    add('<span style="font:30px Limelight;color:#ffd9a0">Brass Meridian</span>', 'left:0;right:0;top:474px;text-align:center')
    add(ctl(), 'left:692px;top:618px;color:#ffe9c4').querySelector('.p').style.cssText = 'background:#ffb84d;color:#1a0d05;border-radius:50%'
    add('<b style="font-size:22px">Warm Avenue</b><br>2023, Jazz', 'left:180px;top:630px;color:#ffe9c4')
    add('1:48 / 4:05', 'right:180px;top:644px;color:#ffe9c4;font-size:20px')
    const list = [a, ...albums.filter((x) => x !== a)].slice(0, 10)
    add(list.map((x, i) => `<div class="cov" style="background-image:url(${x.coverUrl});${i ? '' : 'outline:3px solid #ffb84d;outline-offset:4px'}"></div>`).join(''), '', 'strip')
  },

  'The city': () => {
    const [c, el] = canvas()
    stage.append(el)
    const r = rng(77)
    const ground = 716
    c.fillStyle = lg(c, 0, 0, 0, ground, '#03040f', '#12103a', '#5b1a63', '#ff5b7d'); c.fillRect(0, 0, W, ground)
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgb(255 255 255 / ${r.range(0.2, 0.8)})`; c.fillRect(r.next() * W, r.next() * 330, 1.7, 1.7) }
    c.fillStyle = rg(c, 1270, 150, 240, '#f4e9ff55', '#b69cff18', '#0000'); c.fillRect(1000, 0, 560, 420)
    c.fillStyle = '#f1e8ff'; c.beginPath(); c.arc(1270, 150, 62, 0, 7); c.fill()
    // far skyline
    for (const [col, lo, hi, win] of [['#2a1550', 200, 400, '#ff9ec744'], ['#170d36', 120, 300, '#7de3ff55']]) {
      for (let x = -20; x < W;) { const w = r.range(34, 92), h = r.range(lo, hi); c.fillStyle = col; c.fillRect(x, ground - h, w, h); if (r.next() < 0.3) c.fillRect(x + w / 2, ground - h - 44, 2.5, 44); c.fillStyle = win; for (let yy = ground - h + 10; yy < ground - 8; yy += 11) for (let xx = x + 6; xx < x + w - 7; xx += 9) if (r.next() < 0.26) c.fillRect(xx, yy, 4, 5); x += w + r.range(-4, 9) }
    }
    const haze = lg(c, 0, 330, 0, ground, '#ff5b7d00', '#ff5b9d55'); c.fillStyle = haze; c.fillRect(0, 330, W, ground - 330)

    const tower = (t, x, w, play) => {
      const h = 215 + Math.min(1, t.plays / 137) ** 0.8 * 385, y = ground - h, d = w * 0.2, [a, b] = t.palette
      // side
      c.fillStyle = '#07060f'; c.beginPath(); c.moveTo(x + w, y); c.lineTo(x + w + d, y - d * 0.45); c.lineTo(x + w + d, ground); c.lineTo(x + w, ground); c.fill()
      c.fillStyle = '#1b1830'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + d, y - d * 0.45); c.lineTo(x + w + d, y - d * 0.45); c.lineTo(x + w, y); c.fill()
      c.fillStyle = lg(c, 0, y, 0, ground, '#1c1933', '#0a0915'); c.fillRect(x, y, w, h)
      const s = w - 16, top = y + 12 + s + 40
      // windows; on the playing tower they are the spectrum
      const cols = Math.floor((w - 16) / 13), rows = Math.floor((ground - 12 - top) / 14)
      for (let i = 0; i < cols; i++) { const lv = bump(i, cols, r) * 1.05; for (let j = 0; j < rows; j++) { const lit = play ? (rows - j) / rows < lv : r.next() < 0.33; c.fillStyle = lit ? (play ? (j < rows * 0.35 ? b : a) : r.pick([a + 'cc', '#ffe6ad99', a + '77'])) : '#ffffff0a'; c.fillRect(x + 10 + i * 13, top + j * 14, 8, 8) } }
      for (let j = 0; j < (ground - y) / 15; j++) if (r.next() < 0.5) { c.fillStyle = a + '66'; c.fillRect(x + w + d * 0.35, y + 14 + j * 15, d * 0.3, 6) }
      // billboard
      c.save(); c.shadowColor = a; c.shadowBlur = play ? 90 : 34; c.fillStyle = a; c.fillRect(x + 6, y + 10, s + 4, s + 4); c.restore()
      c.drawImage(t.img, x + 8, y + 12, s, s)
      // neon name
      let f = 21; c.font = `700 ${f}px Tektur`; while (c.measureText(t.title).width > s && f > 11) c.font = `700 ${--f}px Tektur`
      c.save(); c.shadowColor = a; c.shadowBlur = 16; c.fillStyle = '#fff'; c.fillText(t.title, x + 9, y + 12 + s + 27); c.restore()
      c.fillStyle = a; c.fillRect(x, y - 2, w, 3)
      if (t.plays > 90) { c.fillRect(x + w / 2, y - 70, 3, 60); c.fillStyle = rg(c, x + w / 2 + 1, y - 70, 26, '#fff', a, '#0000'); c.fillRect(x + w / 2 - 28, y - 98, 58, 58) }
    }
    const order = ['Topographies', 'Glasswork', 'Afterimage', 'Winter Engines', 'Night Market', 'Moonlit Protocol', 'Neon Umbrella', 'Paper Suns', 'Halogen Hearts', 'Low Tide Radio', 'Small Gravity']
    const wide = [112, 132, 152, 104, 128, 166, 118, 140, 112, 128, 118]
    let x = 18
    const spots = order.map((t, i) => { const at = x; x += wide[i] + 25; return at })
    // light beams from the one playing
    const px = spots[5] + 83
    c.globalCompositeOperation = 'screen'
    for (const k of [-0.55, -0.22, 0.18, 0.5]) { c.fillStyle = lg(c, px, 130, px + k * 900, -100, '#b06cffaa', '#b06cff00'); c.beginPath(); c.moveTo(px - 6, 130); c.lineTo(px + k * 700 - 60, -40); c.lineTo(px + k * 700 + 60, -40); c.lineTo(px + 6, 130); c.fill() }
    c.globalCompositeOperation = 'source-over'
    order.forEach((t, i) => tower(by(t), spots[i], wide[i], i === 5))
    // wet street: the city, upside down
    c.fillStyle = '#05040c'; c.fillRect(0, ground, W, H - ground)
    c.save(); c.beginPath(); c.rect(0, ground, W, H - ground); c.clip(); c.globalAlpha = 0.55; c.filter = 'blur(5px)'
    c.translate(0, ground * 2); c.scale(1, -1); c.drawImage(el, 0, 0, W * 1.5, ground * 1.5, 0, 0, W, ground); c.restore()
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgb(5 4 12 / ${r.range(0.2, 0.6)})`; c.fillRect(0, ground + r.next() * 184, W, r.range(1, 5)) }
    // traffic: the seek line
    c.fillStyle = '#ffffff30'; c.fillRect(0, 752, W, 3); c.save(); c.shadowColor = '#b06cff'; c.shadowBlur = 22; c.fillStyle = '#d9b3ff'; c.fillRect(0, 750, 642, 6); c.fillStyle = '#fff'; c.fillRect(636, 742, 26, 20); c.restore()
    c.fillStyle = lg(c, 0, 770, 0, H, '#05040c00', '#05040cdd'); c.fillRect(0, 770, W, 130)
    const m = by('Moonlit Protocol')
    add(`<div class="tk" style="font-size:30px;font-weight:700">${m.tracks[0].title}</div><div style="font-size:19px">Lunaris, Moonlit Protocol</div>`, 'left:40px;bottom:30px')
    add(ctl(), 'left:706px;bottom:24px').querySelector('.p').style.cssText = 'background:#b06cff;color:#0a0518'
    add('1:22 / 3:12', 'right:40px;bottom:44px;font-size:20px')
    add(['Everything', 'Techno', 'Synthwave', 'Jazz', 'Ambient', 'Indie'].map((g, i) => `<span style="margin-right:26px;${i ? 'color:#ffffffc0' : 'color:#fff;border-bottom:3px solid #ff5b9d'}">${g}</span>`).join(''), 'left:40px;top:58px;font-size:20px')
  },

  'The booth': async () => {
    const a = by('Moonlit Protocol'), art = by('Overcast Disco'), her = await load(lunaris)
    stage.style.setProperty('--a', '#ff4fae')
    const [c, el] = canvas()
    stage.append(el)
    const r = rng(31)
    c.fillStyle = '#05030b'; c.fillRect(0, 0, W, H)
    // LED wall showing the cover
    const nx = 100, ny = 42, small = document.createElement('canvas')
    small.width = nx; small.height = ny
    const s = small.getContext('2d', { willReadFrequently: true })
    s.drawImage(art.img, 0, 180, 640, 290, 0, 0, nx, ny)
    const px = s.getImageData(0, 0, nx, ny).data
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = (y * nx + x) * 4, near = Math.min(1, Math.hypot(x - 50, (y - 17) * 1.4) / 30)
      const eq = (ny - y) / ny < bump(Math.abs(x - 50), 50, rng(x + 3)) * 0.62
      const k = (0.6 + near * 0.55) * (eq ? 1.35 : 0.72)
      c.fillStyle = `rgb(${px[i] * k * 1.25} ${px[i + 1] * k} ${px[i + 2] * k * 1.35})`
      c.beginPath(); c.arc(8 + x * 16, 8 + y * 16, 6, 0, 7); c.fill()
    }
    c.fillStyle = rg(c, 800, 300, 420, '#05030bdd', '#05030b88', '#05030b00'); c.fillRect(300, 0, 1000, 760)
    c.globalCompositeOperation = 'screen'
    for (const [x, k, col] of [[150, 0.75, '#ff4fae'], [420, 0.3, '#7c4dff'], [1180, -0.3, '#39d7ff'], [1450, -0.75, '#ff4fae'], [800, 0.05, '#ffffff']]) { c.fillStyle = lg(c, x, 0, x + k * 700, 760, col + 'b0', col + '00'); c.beginPath(); c.moveTo(x - 9, 0); c.lineTo(x + k * 700 - 120, 760); c.lineTo(x + k * 700 + 120, 760); c.lineTo(x + 9, 0); c.fill() }
    c.globalCompositeOperation = 'source-over'
    c.fillStyle = lg(c, 0, 560, 0, H, '#05030b00', '#05030b'); c.fillRect(0, 560, W, 340)
    const h = 1350, w = (her.width / her.height) * h
    c.save(); c.shadowColor = '#ff4fae'; c.shadowBlur = 80; c.drawImage(her, 800 - w * 0.47, 40, w, h); c.restore()
    // the console
    const disc = (x, t) => `<div class="disc3" style="left:${x}px;top:-46px"><i style="background:repeating-radial-gradient(circle,transparent 0 3px,#0006 3px 5px),conic-gradient(${t.palette[0]},${t.palette[2]},${t.palette[1]},${t.palette[0]});border:3px solid ${t.palette[0]}"></i><i class="cov" style="inset:24%;background-image:url(${t.coverUrl})"></i><i style="inset:46%;background:#000"></i></div>`
    const wave = (col, seed) => { const q = rng(seed); return `<div style="display:flex;align-items:center;gap:2px;height:44px">${Array.from({ length: 74 }, (_, i) => `<i style="width:3px;height:${10 + bump(i, 74, q) * 90}%;background:${col}"></i>`).join('')}</div>` }
    add(`<div class="top"></div>${disc(105, art)}${disc(745, by('Neon Umbrella'))}<div class="abs" style="left:440px;width:300px;top:28px;text-align:center"><div style="background:#000;border:1px solid #fff3;padding:7px 14px">${wave('#ff4fae', 4)}${wave('#39d7ff', 9)}</div><div style="display:flex;justify-content:center;gap:17px;margin-top:16px">${[10, 60, 130, -40, 80].map((d) => `<i style="width:33px;height:33px;border-radius:50%;background:conic-gradient(from ${d}deg,#fff 0 6%,#4a4566 6%)"></i>`).join('')}</div></div><div class="front"><div style="display:flex;justify-content:space-between;align-items:center;padding:14px 38px"><div><div class="tk" style="font-size:27px;font-weight:700">Silver Parade</div><div>The Quiet Arcade, Overcast Disco</div></div>${ctl('')}<div style="text-align:right"><div>Mixing in next</div><div class="tk" style="font-size:22px">Neon Umbrella</div></div></div></div>`, '', 'console').querySelector('.p').style.cssText = 'background:#ff4fae;color:#12020c'
    add('That was the last slow one. I\'m bringing in <b>Kasei District</b> next, same tempo, more rain.', 'left:1040px;top:150px;width:400px', 'bubble')
    add('<div style="font-size:19px;margin-bottom:3px">Ask Lunaris</div><span style="border-color:#ff4fae">Something for writing</span><span>More like this one</span><span>Albums I forgot about</span><span>Wake me up</span>', 'left:60px;top:150px;width:260px', 'reqs')
  },
}

const names = Object.keys(scenes)
const q = new URLSearchParams(location.search)
const now = names[Number(q.get('s') ?? 0)] ?? names[0]
document.querySelector('nav').innerHTML = names.map((n, i) => `<a href="?s=${i}" class="${n === now ? 'on' : ''}">${n}</a>`).join('')
if (q.has('bare')) document.body.classList.add('bare')
const fit = () => { const k = Math.min(innerWidth / W, innerHeight / H); stage.style.transform = `translate(${(innerWidth - W * k) / 2}px, ${(innerHeight - H * k) / 2}px) scale(${k})` }
fit()
addEventListener('resize', fit)
await scenes[now]()
document.title = `${now} (ready)`
