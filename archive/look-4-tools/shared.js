import { sampleLibrary } from '/src/library.ts'
import { hash, rng } from '/src/lib/random.ts'

const lib = await sampleLibrary()
export const albums = lib.albums
for (const a of albums) {
  const r = rng(hash(a.id))
  a.plays = lib.plays[a.id]
  // Made up: well-played albums were mostly heard recently.
  a.daysAgo = Math.round(r.range(0, 420) * (a.plays > 40 ? 0.3 : 1))
  a.hires = r.next() < 0.45
  a.format = a.hires ? 'FLAC 24/96' : 'FLAC 16/44'
}
export const tracks = albums.flatMap((a) => a.tracks.map((t) => Object.assign(t, { album: a })))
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
  return t.content.firstElementChild
}
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
export const icon = {
  prev: svg('M6 5h2v14H6zM20 5v14L9 12z'),
  next: svg('M16 5h2v14h-2zM4 5v14l11-7z'),
  play: svg('M7 4v16l13-8z'),
  pause: svg('M6 4h4v16H6zM14 4h4v16h-4z'),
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
