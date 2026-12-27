// What's behind the panes. Painted once per look, picture or song, never animated.
import { wall, type Part } from './crop'
import { dome, isRoom, leaveDome } from './dome'
import { el } from './dom'
import { cover } from './library'
import { player } from './player'
import { store } from './store'
import { ink, shape } from './theme'

const random = (seed: number) => { let s = seed; return (a: number, b: number) => { s = (s * 1664525 + 1013904223) % 4294967296; return a + (s / 4294967296) * (b - a) } }

/** An empty room at dusk with tall windows, in the look's own colors. */
function room(): HTMLElement {
  const cv = document.createElement('canvas'), W = (cv.width = 1200), H = (cv.height = 900), c = cv.getContext('2d')!, r = random(91), floor = H * 0.63
  const wash = (x: number, y: number, s: number, color: string, a = 1) => { const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, color); g.addColorStop(1, 'transparent'); c.globalAlpha = a; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1 }
  const down = (y0: number, y1: number, a: string, b: string) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g }
  const dark = ink('room-dark')
  c.fillStyle = dark; c.fillRect(0, 0, W, H)
  wash(W * 0.5, floor, 820, ink('room-wall'))
  c.filter = 'blur(3px)'
  for (let i = 0; i < 9; i++) { c.fillStyle = down(60, floor, ink('room-sky'), ink('room-dusk')); c.fillRect(i * 140 - 30, 60, 122, floor - 74) }
  c.fillStyle = ink('room-sky')
  for (let x = 0; x < W; ) { const w = r(26, 80), h = r(40, 190); c.fillRect(x, floor - 14 - h, w, h); x += w }
  c.fillStyle = dark
  for (let i = 0; i < 10; i++) c.fillRect(i * 140 - 48, 40, 18, floor)
  c.fillRect(0, 255, W, 9); c.fillRect(0, floor - 14, W, H)
  c.fillStyle = down(floor, H, ink('room-floor'), dark); c.fillRect(0, floor - 4, W, H)
  c.strokeStyle = dark; c.globalAlpha = 0.55; c.lineWidth = 3
  for (let i = -16; i <= 16; i++) { c.beginPath(); c.moveTo(W / 2 + i * 60, floor); c.lineTo(W / 2 + i * 260, H); c.stroke() }
  c.filter = 'none'
  c.fillStyle = ink('accent')
  for (let i = 0; i < 14; i++) { c.globalAlpha = r(0.05, 0.16); c.beginPath(); c.arc(r(0, W), r(H * 0.1, H * 0.6), r(8, 26), 0, 7); c.fill() }
  return cv
}

let turn = 0
/** A picture. It's blurred once, into a canvas, so showing it costs no more than any other picture. What was there stays until it's ready. */
function picture(box: HTMLElement, src: string, softer: number, part: Part = { x: 0, y: 0, w: 1, h: 1 }) {
  const me = ++turn, { wallBlur, wallDim, wallFit, wallAt } = store.prefs, img = new Image()
  img.onload = () => {
    if (me !== turn) return
    const blur = wallBlur / 100 + softer, W = img.naturalWidth * part.w, H = img.naturalHeight * part.h, k = Math.min(1, (blur ? 1100 : 3840) / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k)
    const cv = el<HTMLCanvasElement>`<canvas class="pic ${wallFit === 'fit' && 'fit'}"></canvas>`, c = cv.getContext('2d')!, far = blur * w * 0.1
    cv.width = w; cv.height = h; cv.style.objectPosition = wallAt
    // Drawn a little past its edges, or the blur would let what's behind show through there.
    if (far) c.filter = `blur(${far}px)`
    c.drawImage(img, img.naturalWidth * part.x, img.naturalHeight * part.y, W, H, -far * 2, -far * 2, w + far * 4, h + far * 4)
    const dim = el`<div class="dimmer"></div>`
    dim.style.opacity = String(wallDim / 100)
    box.replaceChildren(cv, dim)
  }
  img.onerror = () => { if (me === turn) box.replaceChildren() }
  img.src = src
}

export function backdrop(box: HTMLElement) {
  const kind = shape().backdrop, album = player.track?.album
  // Whatever else was on its way isn't wanted anymore.
  if (isRoom(kind)) { turn++; return void dome(box, kind) }
  leaveDome()
  if (kind === 'picture') return picture(box, wall(store.prefs.wall), 0, store.prefs.wallCrops[store.prefs.wall])
  if (kind === 'cover' && album?.cover) return picture(box, cover(album, 640), 0.15)
  turn++
  box.replaceChildren(...(kind === 'room' ? [room()] : kind === 'words' ? [el`<div class="wd" aria-hidden="true"></div>`] : kind === 'haze' ? [el`<i class="hz"></i>`] : []))
  if (kind === 'words') words(box)
}
/** What's behind the panes and follows the song: its cover, or its name, huge. */
export function words(box: HTMLElement) {
  if (shape().backdrop === 'cover') return backdrop(box)
  const w = box.querySelector('.wd')
  if (w) w.replaceChildren(...Array.from({ length: 9 }, () => el`<div>${`${player.track?.title ?? 'Nocturne'} `.repeat(6)}</div>`))
}

/** Light from a projector on the floor to the foot of each pane, seen only in the gaps between them. */
export function rays(cv: HTMLCanvasElement, w: number, h: number, panes: { x: number; y: number; w: number; h: number; held: boolean }[]) {
  cv.hidden = !shape().rays || !panes.length
  if (cv.hidden) return
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
  const c = cv.getContext('2d')!, x = w / 2, y = h + 2
  c.clearRect(0, 0, w, h)
  for (const p of panes) {
    const e = p.y + p.h, g = c.createLinearGradient(x, y, p.x + p.w / 2, e)
    g.addColorStop(0, ink('ray')); g.addColorStop(1, ink('ray-end'))
    c.fillStyle = g
    for (let k = p.held ? 3 : 1; k--; ) { c.beginPath(); c.moveTo(x - 8, y); c.lineTo(p.x + 4, e); c.lineTo(p.x + p.w - 4, e); c.lineTo(x + 8, y); c.fill() }
  }
  c.strokeStyle = ink('ring'); c.lineWidth = 1.8
  for (const [r, a] of [[60, 0.9], [84, 0.5], [112, 0.25]]) { c.globalAlpha = a; c.beginPath(); c.ellipse(x, y, r, r * 0.12, 0, 0, 7); c.stroke() }
  c.globalAlpha = 1
}
