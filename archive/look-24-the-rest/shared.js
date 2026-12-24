import { sampleLibrary } from '/src/library.ts'
import { canvasUrl, drawCover } from '/src/lib/coverArt.ts'
import { paletteFrom } from '/src/lib/palette.ts'
import { hash, rng } from '/src/lib/random.ts'

const lib = await sampleLibrary()
export const albums = lib.albums
const dress = (a) => {
  const r = rng(hash(a.id))
  // Made up: well-played albums were mostly heard recently.
  a.daysAgo = Math.round(r.range(0, 420) * (a.plays > 40 ? 0.3 : 1))
  a.hires = r.next() < 0.45
  a.format = a.hires ? 'FLAC 24/96' : 'FLAC 16/44'
  for (const t of a.tracks) t.album = a
}
for (const a of albums) { a.plays = lib.plays[a.id]; dress(a) }

/** Sixty more made-up albums, for screens that need a full shelf. */
export async function fillShelf() {
  const r = rng(404)
  const one = ['Glass', 'Chrome', 'Violet', 'Hollow', 'Static', 'Midnight', 'Copper', 'Phantom', 'Liquid', 'Zero', 'Satellite', 'Velvet', 'Carbon', 'Electric', 'Ultra', 'Signal']
  const two = ['Districts', 'Bodies', 'Horizon', 'Tongues', 'Arcade', 'Weather', 'Engines', 'Sermon', 'Mirage', 'Theatre', 'Runners', 'Lagoon', 'Empire', 'Frequencies', 'Skin', 'Transit']
  const who = [...artists, 'Mono Ghost', 'Ada Volt', 'Rook & Wire', 'Seven Moons', 'Hex Parade', 'Yuna Sol']
  const looks = ['sun', 'contour', 'blocks', 'orbit', 'bloom', 'peaks', 'halftone', 'shards', 'arches', 'rain', 'bloom', 'shards']
  const used = new Set(albums.map((a) => a.title))
  for (let i = 0; i < 60; i++) {
    let title
    do title = `${r.pick(one)} ${r.pick(two)}`
    while (used.has(title))
    used.add(title)
    const id = `more-${i}`, artist = r.pick(who), canvas = drawCover(looks[i % looks.length], r.int(0, 359), r.int(1, 1e9))
    const from = r.pick(albums.slice(0, 26))
    const a = { id, title, artist, year: r.int(2004, 2026), genre: r.pick(genres), plays: r.int(0, 60), coverUrl: await canvasUrl(canvas), palette: paletteFrom(canvas), artFrom: 'sample' }
    a.tracks = shuffled(from.tracks, i).map((t, k) => ({ ...t, id: `${id}/${k}`, artist, duration: r.int(95, 340), seed: r.int(1, 1e9) }))
    dress(a)
    albums.push(a); tracks.push(...a.tracks)
  }
  artists.splice(0, artists.length, ...new Set(albums.map((a) => a.artist))); artists.sort()
}
export const tracks = albums.flatMap((a) => a.tracks)
export const genres = [...new Set(albums.map((a) => a.genre))].sort()
export const artists = [...new Set(albums.map((a) => a.artist))].sort()
export const by = (title) => albums.find((a) => a.title === title)

export const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const long = (s) => (s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`)
export const total = (list) => list.reduce((s, t) => s + t.duration, 0)
export const shuffled = (list, seed) => {
  const r = rng(seed), out = [...list]
  for (let i = out.length - 1; i > 0; i--) { const j = r.int(0, i); [out[i], out[j]] = [out[j], out[i]] }
  return out
}

export const rngBars = (seed, n) => { const r = rng(seed), a = r.range(5, 12), b = r.range(17, 31); return Array.from({ length: n }, (_, i) => Math.min(0.99, (0.2 + 0.8 * Math.abs(Math.sin((i / n) * a) * Math.cos((i / n) * b))) * r.range(0.6, 1))) }

/** One element from HTML. */
export const el = (html) => {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  const node = t.content.firstElementChild
  node.remove()
  return node
}
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
export const icon = {
  prev: svg('M6 5h2v14H6zM20 5v14L9 12z'),
  next: svg('M16 5h2v14h-2zM4 5v14l11-7z'),
  play: svg('M7 4v16l13-8z'),
  pause: svg('M6 4h4v16H6zM14 4h4v16h-4z'),
  close: svg('M5 3l7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z'),
  grow: svg('M3 3h8v3H6v5H3zM21 21h-8v-3h5v-5h3z'),
  add: svg('M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z'),
}

/** Pretend playback: the clock runs, but there's no sound. */
export const player = {
  queue: [], i: 0, t: 0, on: false, vol: 70, subs: new Set(),
  get track() { return this.queue[this.i] },
  tell() { for (const f of this.subs) f() },
  play(list, i = 0) { if (!list.length) return; this.queue = [...list]; this.i = i; this.t = 0; this.on = true; this.tell() },
  /** Swap what comes next, letting the current track finish. */
  after(list) { this.queue = [...(this.track ? [this.track] : []), ...list]; this.i = 0; this.tell() },
  add(list) { this.queue.push(...list); this.tell() },
  toggle() { this.on = !this.on; this.tell() },
  go(by) {
    if (by < 0 && this.t > 3) this.t = 0
    else if (this.queue[this.i + by]) { this.i += by; this.t = 0 }
    else if (by > 0) this.on = false
    this.tell()
  },
  seek(f) { this.t = f * (this.track?.duration ?? 0); this.tell() },
}
setInterval(() => {
  if (!player.on || !player.track) return
  player.t += 0.5
  if (player.t >= player.track.duration) player.go(1)
  else player.tell()
}, 500)

export function playerBar() {
  const bar = el(`<footer class="bar">
    <img alt=""><div class="what"><b></b><span></span></div>
    <div class="btns"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div>
    <input class="seek" type="range" min="0" max="1000" aria-label="Position"><span class="clock"></span></footer>`)
  const [prev, pp, next] = bar.querySelectorAll('button')
  const seek = bar.querySelector('.seek')
  prev.onclick = () => player.go(-1)
  pp.onclick = () => player.toggle()
  next.onclick = () => player.go(1)
  seek.oninput = () => player.seek(seek.value / 1000)
  let shown
  const draw = () => {
    const t = player.track
    if (!t) return
    if (shown !== t) { shown = t; bar.querySelector('img').src = t.album.coverUrl; bar.querySelector('b').textContent = t.title; bar.querySelector('.what span').textContent = `${t.artist}, ${t.album.title}` }
    const state = player.on ? 'Pause' : 'Play'
    if (pp.ariaLabel !== state) { pp.ariaLabel = state; pp.innerHTML = player.on ? icon.pause : icon.play }
    seek.value = (player.t / t.duration) * 1000
    seek.style.setProperty('--f', `${(player.t / t.duration) * 100}%`)
    bar.querySelector('.clock').textContent = `${time(player.t)} / ${time(t.duration)}`
  }
  player.subs.add(draw)
  draw()
  return bar
}

/** Overdrive or Lite. The mockups start in Overdrive, because motion is part of what's being judged. */
export const power = {
  lite: sessionStorage.getItem('mock-lite') === '1',
  set(v) { this.lite = v; sessionStorage.setItem('mock-lite', v ? '1' : ''); for (const f of frames) f(0); if (!v) run() },
}
const frames = new Set()
let next = 0
const run = () => { cancelAnimationFrame(next); next = requestAnimationFrame(loop) } // only ever one loop
const loop = (now) => {
  if (power.lite) return
  run()
  for (const f of frames) f(now / 1000)
}
/** Draws every frame in Overdrive, and just once in Lite. */
export const everyFrame = (f) => { frames.add(f); f(0); if (frames.size === 1) run() }

/** A pretend spectrum that moves like music. */
let hush = 1
export const levels = (n, t) => {
  hush += ((player.on ? 1 : 0.06) - hush) * 0.08
  const beat = Math.exp(-((t * 2.05) % 1) * 4)
  return Array.from({ length: n }, (_, i) => {
    const x = i / n
    return Math.min(1, hush * (1 - x * 0.5) * (0.12 + 0.62 * Math.abs(Math.sin(i * 0.9 + t * 2.1) * Math.cos(i * 0.37 - t * 1.3)) + 0.4 * beat * Math.max(0, 1 - x * 3.2) + 0.1 * Math.abs(Math.sin(i * 3.1 + t * 9))))
  })
}

/** Fits a canvas to its box and hands back its context, already scaled. */
export const fitted = (cv) => {
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(devicePixelRatio, 2)
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k) }
  const c = cv.getContext('2d')
  c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h)
  return [c, w, h]
}

/** The current track's shape, which is also the seek bar. */
export function seekWave() {
  const box = el('<div class="sw"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position"></div>')
  const cv = box.firstChild, input = box.lastChild
  let shape, of
  const draw = () => {
    const t = player.track
    if (!t || !cv.clientWidth) return
    if (of !== t) { of = t; shape = rngBars(t.seed, 500) }
    const [c, w, h] = fitted(cv), f = player.t / t.duration, n = Math.floor(w / 5), [a, b] = t.album.palette
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, b); g.addColorStop(Math.max(0.01, f), a)
    for (let i = 0; i < n; i++) { const v = Math.max(3, shape[Math.floor((i / n) * 500)] * h); c.fillStyle = i / n < f ? g : '#ffffff3d'; c.fillRect(i * 5, (h - v) / 2, 3, v) }
    c.fillStyle = '#fff'; c.fillRect(f * w - 1, 0, 3, h)
    input.value = f * 1000
    input.ariaValueText = `${time(player.t)} of ${time(t.duration)}`
  }
  input.oninput = () => player.seek(input.value / 1000)
  player.subs.add(draw)
  new ResizeObserver(draw).observe(box)
  return box
}

/** Previous, play and next. */
export function transport() {
  const box = el(`<div class="tp"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div>`)
  const [prev, pp, next] = box.children
  prev.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); next.onclick = () => player.go(1)
  const draw = () => { const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } }
  player.subs.add(draw); draw()
  return box
}

/** A made-up game to play over. */
export const gameScene = (cv) => {
  const W = (cv.width = cv.parentNode.clientWidth), H = (cv.height = cv.parentNode.clientHeight), c = cv.getContext('2d'), r = rng(8)
  const g = c.createLinearGradient(0, 0, 0, H * 0.7); ['#16233f', '#6a4d78', '#ff9d6b'].forEach((s, i) => g.addColorStop(i / 2, s))
  c.fillStyle = g; c.fillRect(0, 0, W, H)
  c.fillStyle = '#ffe3b8'; c.beginPath(); c.arc(W * 0.7, H * 0.42, H * 0.09, 0, 7); c.fill()
  ;['#6d5a78', '#46415f', '#292b45', '#12172a'].forEach((f, k) => { c.fillStyle = f; c.beginPath(); c.moveTo(0, H); let y = H * (0.5 + k * 0.12); const mid = y; for (let x = 0; x <= W + 40; x += 34) { y = Math.max(mid - 46, Math.min(mid + 46, y + r.range(-26, 26))); c.lineTo(x, y) } c.lineTo(W, H); c.fill() })
}

/** Follow a pointer from press to release. */
export const follow = (move, done) => {
  const up = (e) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); done?.(e) }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}

/** Lets a box be dragged about its parent. Anything in `not` still takes clicks. */
export const movable = (box, { not = 'button,input,select,[data-hit]', grab } = {}) => {
  box.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest(not)) return
    e.preventDefault(); grab?.()
    const s = { x: box.offsetLeft - e.clientX, y: box.offsetTop - e.clientY }, P = box.parentNode
    follow((v) => {
      box.style.left = `${Math.max(70 - box.offsetWidth, Math.min(P.clientWidth - 70, s.x + v.clientX))}px`
      box.style.top = `${Math.max(50 - box.offsetHeight, Math.min(P.clientHeight - 50, s.y + v.clientY))}px`
      box.style.right = box.style.bottom = 'auto'
    })
  })
}

/** Made-up words, so there's something to sing along to. */
const WORDS = ['Streetlight folding into the rain', 'I left my name on the last train', 'Every window hums a different key', 'Nobody up there is looking for me', 'Count the floors until the noise is gone', 'Wires singing what the wind got wrong', 'Hold the signal, hold it low', 'There is one more place to go', 'Paint the static on my skin', 'Let the slow blue morning in', 'We were louder than the sea', 'Say it back in time to me']
export const verse = (t) => { const first = (t.seed % WORDS.length) & ~1; return WORDS.map((_, i) => WORDS[(first + i) % WORDS.length]) }

export const playlists = () => [['Late writing', 'Ambient', '#35e0c2'], ['Neon miles', 'Synthwave', '#ff4fc8'], ['Raid night', 'Techno', '#ff5a4f'], ['Slow Sunday', 'Jazz', '#ffb52e']].map(([name, genre, col], i) => ({ name, col, tracks: shuffled(tracks.filter((t) => t.album.genre === genre), i + 2).slice(0, 24) }))

/** What's playing, along the bottom. Also hands the album's colours to `root`. */
export function dock(root) {
  const box = el('<footer class="dock"><img class="art" alt=""><div class="nm"><b></b><span></span></div></footer>')
  box.append(transport(), seekWave())
  let was
  const draw = () => {
    const t = player.track
    if (!t || was === t) return
    was = t
    const [c, d, e] = t.album.palette
    root.style.setProperty('--c', c); root.style.setProperty('--d', d); root.style.setProperty('--e', e)
    box.querySelector('img').src = t.album.coverUrl; box.querySelector('b').textContent = t.title; box.querySelector('span').textContent = `${t.artist}, ${t.album.title}`
  }
  player.subs.add(draw); draw()
  return box
}

/** Packs items into a box, each with area to match its `v`. Sets x, y, w and h, as square as it can. */
export const squarify = (items, x, y, w, h) => {
  let left = [...items].sort((a, b) => b.v - a.v), sum = left.reduce((s, i) => s + i.v, 0)
  const worst = (row, s, side, k) => { const d = (s * k) / side; return Math.max(...row.map((i) => { const l = (i.v * k) / d; return Math.max(l / d, d / l) })) }
  while (left.length) {
    const side = Math.min(w, h), k = (w * h) / sum
    let n = 1, s = left[0].v, best = worst(left.slice(0, 1), s, side, k)
    while (n < left.length) { const q = worst(left.slice(0, n + 1), s + left[n].v, side, k); if (q > best) break; best = q; s += left[n++].v }
    const d = (s * k) / side
    let at = 0
    for (const i of left.slice(0, n)) { const l = (i.v * k) / d; Object.assign(i, w >= h ? { x, y: y + at, w: d, h: l } : { x: x + at, y, w: l, h: d }); at += l }
    if (w >= h) { x += d; w -= d } else { y += d; h -= d }
    left = left.slice(n); sum -= s
  }
  return items
}
