// One material for all of LoFi: rain-specked window glass at night, drawn in the same big pixels as the room behind it.
now.look = 'lofi'; now.tint = 'Medium'
const PX = 3, LIT = [255, 207, 143], TINT = { Clear: 0.6, Medium: 0.76, Dark: 0.86 }
const all = (s, e = document) => [...e.querySelectorAll(s)]
let small = null // the room as it is on the screen, one dot for each big pixel

function shrink() {
  const r = ROOMS.lofi, W = Math.ceil(innerWidth / PX), H = Math.ceil(innerHeight / PX), cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true }), k = Math.max(W / 2560, H / 1440)
  cv.width = W; cv.height = H; c.drawImage($('#room'), (W - 2560 * k) * r.at[0], (H - 1440 * k) * r.at[1], 2560 * k, 1440 * k); small = { W, H, d: c.getImageData(0, 0, W, H).data }
}
const seen = (x, y) => { const i = (clamp(Math.round(y), 0, small.H - 1) * small.W + clamp(Math.round(x), 0, small.W - 1)) * 4; return [small.d[i], small.d[i + 1], small.d[i + 2]] }

/** A pane's glass: its tint, far lights, drops and its lit edge. */
function glass(p, n) {
  let cv = $(':scope > canvas.g', p); if (!cv) { cv = document.createElement('canvas'); cv.className = 'g'; p.prepend(cv) }
  const [c, W, H] = fit(cv, PX), b = p.getBoundingClientRect(), ox = b.x / PX, oy = b.y / PX, r = rnd(n * 97 + 5), dot = (x, y, w, h, f) => { c.fillStyle = f; c.fillRect(Math.round(x), Math.round(y), w, h) }, [A, B] = hues(), t = TINT[now.tint]
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgb(15 16 34 / ${t + 0.04})`); g.addColorStop(1, `rgb(30 20 38 / ${t - 0.05})`); c.fillStyle = g; c.fillRect(0, 0, W, H)
  // Lights far below, out of focus.
  for (let i = 0; i < W / 17; i++) { const x = r() * W, y = H - 2 - r() ** 1.6 * Math.min(H * 0.42, 60), R = 3 + Math.floor(r() * 7), k = r() < 0.55 ? LIT : r() < 0.5 ? A : B, a = 0.07 + r() * 0.1; for (let j = -R; j <= R; j++) { const s = Math.round(Math.sqrt(R * R + R * 0.8 - j * j)); dot(x - s, y + j, s * 2 + 1, 1, rgb(light(k, 0.15), a)); } }
  // Mist along the bottom and the sides, thinning out in steps.
  for (let y = 0; y < H; y++) for (let x = (y % 2); x < W; x += 2) { const e = Math.min(x, W - x, H - y) / 13; if (e < 1 && r() > e + 0.25) dot(x, y, 1, 1, 'rgb(205 215 235 / .07)') }
  // Drops show the room upside down, like real ones do. They gather round the outside, where there's nothing to read.
  const drop = (x, y, s, a = 1) => {
    x = Math.round(x); y = Math.round(y); const k = seen(ox + x + (r() - 0.5) * 30, oy + H - y), top = rgb(dark(k, 0.45), 0.7 * a), low = rgb(light(k, 0.3), 0.75 * a)
    if (s === 1) return dot(x, y, 1, 1, rgb(light(k, 0.25), 0.4 * a)); if (s === 2) { dot(x, y, 2, 1, top); dot(x, y + 1, 2, 1, low); return }
    dot(x + 1, y, 2, 1, top); dot(x, y + 1, 4, 2, top); dot(x, y + 3, 4, 1, low); dot(x + 1, y + 4, 2, 1, low); dot(x + 1, y + 1, 1, 1, `rgb(255 255 255 / ${0.65 * a})`)
  }
  const size = () => { const q = r(); return q < 0.68 ? 1 : q < 0.9 ? 2 : 3 }
  for (let i = 0; i < (W + H) / 3; i++) { const side = r() * (W * 2 + H * 2), d = 2 + r() ** 2 * 6, [x, y] = side < W ? [side, d] : side < W * 2 ? [side - W, H - d - 5] : side < W * 2 + H ? [d, side - W * 2] : [W - d - 4, side - W * 2 - H]; drop(clamp(x, 2, W - 6), clamp(y, 2, H - 7), size()) }
  for (let i = 0; i < (W * H) / 900; i++) drop(4 + r() * (W - 8), 4 + r() * (H - 10), 1, 0.45)
  // The edge, brighter towards the lamps, with its corners stepped.
  const l = lamps(), edge = (x, y, a) => { const R = [58, 52, 74]; for (const m of l) { const d = Math.hypot(b.x + x * PX - m.x, b.y + y * PX - m.y), f = Math.max(0, 1 - d / (m.r * 1.9)) * m.s; for (let i = 0; i < 3; i++) R[i] += m.c[i] * f * 0.6 } c.clearRect(x, y, 1, 1); dot(x, y, 1, 1, rgb(R.map((v) => Math.min(255, v)), a)) }
  for (let x = 2; x < W - 2; x++) { edge(x, 0, 1); edge(x, H - 1, 1) } for (let y = 2; y < H - 2; y++) { edge(0, y, 1); edge(W - 1, y, 1) }
  for (const [x, y] of [[0, 0], [W - 2, 0], [0, H - 2], [W - 2, H - 2]]) { c.clearRect(x, y, 2, 2); edge(x ? W - 2 : 1, y ? H - 2 : 1, 1) }
}

const wins = (n, of) => `<span class="wins">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'y' : ''}"></i>`).join('')}</span>`
const copy = (s) => { const c = document.createElement('canvas'); c.width = c.height = 320; c.getContext('2d').drawImage(s.cover, 0, 0); return c }
const MORE = ['Hollow Engines', 'Copper Weather', 'Neon Stairs', 'Carbon Empire', 'Late Satellites', 'Phantom Arcade', 'Chrome Garden', 'Midnight Transit', 'Electric Theatre', 'Paper Horizon']
const rows = [...SONGS.map((s, i) => ({ ...s, k: i })), ...MORE.map((title, i) => ({ ...SONGS[(i * 5 + 2) % 6], title, len: 140 + ((i * 53) % 170), k: -1 }))]
const box = $('#songs .body'); box.append(el('<div class="row head"><span></span><span>Title</span><span>Artist</span><span>Album</span><span>Plays</span><span>Length</span></div>'))
rows.forEach((s, i) => { const e = el(`<div class="row" data-k="${s.k}"><b>${s.title}</b><span>${s.artist}</span><span>${s.album}</span>${wins([9, 3, 7, 5, 10, 2, 6, 8, 1, 4][i % 10], 10)}<span>${time(s.len)}</span></div>`); e.prepend(copy(s)); if (s.k >= 0) e.onclick = () => go(s.k); box.append(e) })
const LINES = ['Streetlight folding into the rain', 'I left my name on the last train', 'Every window hums a different key', 'Nobody up there is looking for me', 'Count the floors until the noise is gone', 'Wires singing what the wind got wrong', 'Hold the signal, hold it low', 'There is one more place to go']
$('#lyrics .body').append(...LINES.map((t) => el(`<p>${t}</p>`)))
;['Late drive', 'Rain on glass', 'Fast and new', 'Slow Sunday'].forEach((t, i) => { const e = el(`<div class="pl"><b>${t}</b>${wins([5, 8, 3, 6][i], 8)}</div>`); e.prepend(copy(SONGS[(i * 2 + 1 + (i > 2)) % 6])); $('#lists .body').append(e) })

/** The song as a street of houses at night, whose lights go on as it gets to them. */
function street() {
  const [c, W, H] = fit($('.wv canvas'), PX), s = now.song, r = rnd(s.seed * 3 + 1), [A, B] = hues(), at = now.f * W, f = (x, y, w, h, k) => { c.fillStyle = k; c.fillRect(x, y, w, h) }
  const q = rnd(9); for (let x = 0; x < W;) { const w = 5 + Math.floor(q() * 9), h = Math.floor(H * (0.25 + q() * 0.5)); f(x, H - h, w, h, 'rgb(74 62 96 / .42)'); x += w + 1 }
  let top = H
  for (let x = 0; x < W;) {
    const w = Math.min(W - x, 6 + Math.floor(r() * 4) * 2 + 1), v = Math.max(...[0, 0.3, 0.6, 0.9].map((k) => shapeAt(s, (x + w * k) / W))), h = Math.max(4, Math.round(v * (H - 5))), y = H - h, roof = Math.floor(r() * 4)
    f(x, y, w - 1, h, '#110e1d'); f(x, y, w - 1, 1, 'rgb(255 255 255 / .14)'); if (roof === 1) f(x + (w >> 1), y - 3, 1, 3, '#110e1d'); if (roof === 2) f(x + 1, y - 1, w >> 1, 1, '#110e1d')
    for (let j = y + 2; j < H - 1; j += 3) for (let i = x + 1; i < x + w - 2; i += 2) { const z = r(), on = i < at && z < 0.78; f(i, j, 1, 2, on ? rgb(z < 0.5 ? LIT : light(z < 0.66 ? A : B, 0.35)) : 'rgb(150 145 185 / .2)') }
    if (at >= x && at < x + w) top = y
    x += w
  }
  const x = Math.round(at); for (const [R, a] of [[4, 0.14], [3, 0.22], [2, 0.35]]) f(x - R, top - 4 - R, R * 2 + 1, R * 2 + 1, rgb(LIT, a)); f(x - 1, top - 5, 3, 3, '#fff')
}
/** Rain, only while music plays. */
const rain = document.createElement('canvas'); $('#play').prepend(rain)
let wet = 0
function pour() {
  const [c, W, H] = fit(rain, PX), r = rnd(5); c.fillStyle = 'rgb(190 208 240 / .2)'
  for (let i = 0; i < W / 9; i++) { const s = 60 + r() * 60, y = (r() * H + wet * s) % (H + 10) - 8, x = r() * (W + 10) - y * 0.12, l = 3 + Math.floor(r() * 4); c.fillRect(Math.round(x), Math.round(y), 1, l) }
}
function read() {
  $('.tt').children[0].textContent = time(now.t); $('.tt').children[1].textContent = time(now.song.len); street()
  const on = Math.floor(now.f * LINES.length); all('#lyrics p').forEach((p, i) => p.classList.toggle('on', i === on))
}
function dress() { all('.pane').forEach(glass) }
async function fresh() {
  const s = now.song; $('.tx h2').textContent = s.title; $('.tx p').textContent = `${s.artist}, ${s.album}`; $('.art').replaceChildren(copy(s)); all('.row[data-k]').forEach((e) => e.classList.toggle('on', +e.dataset.k === now.k)); all('#covers button').forEach((b, i) => (b.ariaPressed = i === now.k)); $('[data-play]').innerHTML = now.on ? ICON.pause : ICON.play
  read(); await paintRoom(); shrink(); dress()
}
const go = (k) => { now.k = (k + SONGS.length) % SONGS.length; now.t = 40; fresh() }
SONGS.forEach((s, i) => { const b = el('<button aria-label="Cover"></button>'); b.append(copy(s)); b.onclick = () => go(i); $('#covers').append(b) })
Object.keys(TINT).forEach((k) => { const b = el(`<button aria-pressed="${k === now.tint}">${k}</button>`); b.onclick = () => { now.tint = k; all('#tints button').forEach((x) => (x.ariaPressed = x === b)); dress() }; $('#tints').append(b) })
$('#light').onclick = (e) => { now.lit = !now.lit; e.currentTarget.ariaPressed = now.lit; fresh() }
$('[data-go="-1"]').innerHTML = ICON.prev; $('[data-go="1"]').innerHTML = ICON.next; all('[data-go]').forEach((b) => (b.onclick = () => go(now.k + +b.dataset.go)))
let last = 0, timer = 0, tick = 0
const run = () => { clearInterval(timer); if (!now.on) return; last = performance.now(); timer = setInterval(() => { const d = (performance.now() - last) / 1000; last = performance.now(); if (document.hidden) return; now.t += d; wet += d; if (now.t >= now.song.len) return go(now.k + 1); pour(); if (++tick % 8 === 0) read() }, 60) }
$('[data-play]').onclick = (e) => { now.on = !now.on; e.currentTarget.innerHTML = now.on ? ICON.pause : ICON.play; run() }
$('.wv').onpointerdown = (e) => { const b = $('.wv').getBoundingClientRect(), to = (v) => { now.t = clamp((v.clientX - b.x) / b.width, 0, 0.999) * now.song.len; read() }; to(e); $('.wv').setPointerCapture(e.pointerId); $('.wv').onpointermove = to; $('.wv').onpointerup = () => ($('.wv').onpointermove = null) }
addEventListener('resize', () => { shrink(); dress(); read(); pour() })
document.fonts.ready.then(fresh); pour(); run()
