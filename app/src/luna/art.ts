// Lunaris's picture: the one she comes with, or one of your own, which can be a model that moves. Each is framed twice, for her portrait and
// for the little face. Moving is up to live.ts; everywhere else a model is a still picture like the rest.
import ours from './lunaris.webp'
import { backend } from '../backend'
import { crop, lay, type Part } from '../crop'
import { clamp } from '../dom'
import { setPrefs, store } from '../store'

export interface Framed { body: Part; face: Part }
const ALL: Part = { x: 0, y: 0, w: 1, h: 1 }, OURS: Framed = { body: ALL, face: { x: 0.229, y: 0.077, w: 0.359, h: 0.153 } }

/** The one that's chosen. Empty is the one she comes with. */
export const chosen = () => (store.prefs.arts.includes(store.prefs.art) ? store.prefs.art : '')
const from = (name: string) => (name ? backend.art(name) : ours)
/** Whether a picture can move: the one she comes with, and models. The library marks those with an m. */
export const alive = (name = chosen()) => !name || name.endsWith('m')
/** How a picture's framed. All of it means it's left to us: see suit. */
export const framed = (name: string): Framed => store.prefs.artCrops[name || 'her'] ?? (name ? { body: ALL, face: ALL } : OURS)
export const loose = (name: string) => { const { x, y, w, h } = framed(name).body; return x < 0.002 && y < 0.002 && w > 0.998 && h > 0.998 }
/** One without a see-through background fills its place. The library marks those with an x. */
const solid = (name: string) => name.endsWith('x')
/** The part of a picture that suits a space: her head, and as much of the rest as there's room for. In a tall, narrow one a little goes at the sides. */
function suit(name: string, img: HTMLImageElement, W: number, H: number): Part {
  if (!loose(name)) return framed(name).body
  const tall = (img.naturalHeight || 1) / (img.naturalWidth || 1), w = Math.min(1, Math.max(0.82, (tall * W) / H))
  // The hand she holds up would pull her off to the side.
  return { x: (1 - w) * (name ? 0.5 : 0.42), y: 0, w, h: Math.min(1, (w * H) / W / tall) }
}
/** Stands her in a box, as big as fits. */
export function place(box: HTMLElement, img: HTMLImageElement, name = chosen()) {
  const W = box.clientWidth, H = box.clientHeight, p = suit(name, img, W, H), ours = loose(name)
  // What you've framed yourself is followed, but in a narrow space it may lose a little at the sides.
  lay(img, p, H / W, solid(name), ours ? 1 : 1.35)
  if (ours) img.style.clipPath = ''
  // Where she doesn't quite fit, she fades out rather than being cut off.
  box.classList.toggle('tight', ours && !solid(name) && p.w < 0.98)
}

/** Puts her picture in an image, or the one she comes with if its file has gone. The shape is the image's height for its width. */
export function dress(img: HTMLImageElement, side: keyof Framed, name = chosen(), shape = 4 / 3) {
  const src = from(name)
  img.onerror = name ? () => dress(img, side, '', shape) : null
  if (img.getAttribute('src') !== src) img.src = src
  const cut = () => (side === 'face' ? lay(img, framed(name).face) : lay(img, suit(name, img, 1, shape), shape, solid(name)))
  img.onload = cut
  if (img.complete) cut()
}

/** Where a face usually is: near the top, and a smaller part of a taller picture. */
function guess(w: number, h: number): Part {
  const s = Math.min(h * clamp(0.5 - (0.17 * h) / w, 0.14, 0.34), w)
  return { x: (1 - s / w) / 2, y: Math.min((s * 0.4) / h, 1 - s / h), w: s / w, h: s / h }
}
/** Asks which part of a picture is her portrait and which is her face. */
export async function frameArt(name: string) {
  const i = new Image()
  i.src = from(name)
  await i.decode().catch(() => { throw 'that picture’s file is missing or damaged' })
  const face = name ? guess(i.naturalWidth, i.naturalHeight) : OURS.face, was = store.prefs.artCrops[name || 'her'] ?? { body: ALL, face }
  const keep = (f: Framed) => setPrefs({ artCrops: { ...store.prefs.artCrops, [name || 'her']: f }, art: name })
  keep(was)
  crop({ src: i.src, parts: [{ say: 'Portrait', part: was.body, all: ALL }, { say: 'Face', part: was.face, all: face, shape: 1 }], done: ([body, face]) => keep({ body, face }) })
}
export async function addArt() {
  const n = await backend.addArt()
  if (!n) return
  // A model gets a picture of itself, which is all that's needed wherever it doesn't move. If that can't be made, it can't be played either.
  if (alive(n)) try { await backend.keepStill(n, await (await import('./live')).portrait(n)) } catch (e) { await backend.dropArt(n).catch(() => {}); throw typeof e === 'string' ? e : 'that isn’t a Vis Anima model this can play' }
  setPrefs({ arts: [...store.prefs.arts.filter((x) => x !== n), n] })
  await frameArt(n)
}
export async function dropArt(name: string) {
  const { [name]: _, ...artCrops } = store.prefs.artCrops
  setPrefs({ arts: store.prefs.arts.filter((x) => x !== name), artCrops, ...(store.prefs.art === name && { art: '' }) })
  await backend.dropArt(name)
}
