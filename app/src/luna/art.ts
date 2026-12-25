// Lunaris's picture: one of the two she comes with, or one of your own, which can be a model that moves. Each is framed twice, for her portrait and
// for the little face. Moving is up to live.ts; everywhere else a model is a still picture like the rest.
import desk from './lunaris-desk.webp'
import armor from './lunaris.webp'
import { backend } from '../backend'
import { crop, lay, type Part } from '../crop'
import { clamp } from '../dom'
import { setPrefs, store } from '../store'

export interface Framed { body: Part; face: Part }
const ALL: Part = { x: 0, y: 0, w: 1, h: 1 }
/** The one of her in armor, which moves. The other one she comes with, at her desk, is the usual one and has no name. */
export const ARMOR = 'armor'
/** The ones she comes with: the picture, where her face is, how narrow a piece of it still looks right, where that piece is, and what its frames are saved as. */
const OURS: Record<string, { src: string; face: Part; least: number; at: number; key: string }> = {
  '': { src: desk, face: { x: 0.375, y: 0.015, w: 0.31, h: 0.459 }, least: 0.5, at: 0.67, key: 'desk' },
  [ARMOR]: { src: armor, face: { x: 0.229, y: 0.077, w: 0.359, h: 0.153 }, least: 0.82, at: 0.42, key: 'her' },
}
export const BUILT = Object.keys(OURS)
const keyed = (name: string) => OURS[name]?.key ?? name

/** The one that's chosen. */
export const chosen = () => (store.prefs.arts.includes(store.prefs.art) || store.prefs.art in OURS ? store.prefs.art : '')
const from = (name: string) => OURS[name]?.src ?? backend.art(name)
/** Whether a picture can move: the one in armor, and models. The library marks those with an m. */
export const alive = (name = chosen()) => name === ARMOR || name.endsWith('m')
/** How a picture's framed. All of it means it's left to us: see suit. */
export const framed = (name: string): Framed => store.prefs.artCrops[keyed(name)] ?? { body: ALL, face: OURS[name]?.face ?? ALL }
export const loose = (name: string) => { const { x, y, w, h } = framed(name).body; return x < 0.002 && y < 0.002 && w > 0.998 && h > 0.998 }
/** One without a see-through background fills its place. The library marks those with an x. */
const solid = (name: string) => name.endsWith('x')
/** The part of a picture that suits a space: her head, and as much of the rest as there's room for. In a tall, narrow one a little goes at the sides. */
function suit(name: string, img: HTMLImageElement, W: number, H: number): Part {
  if (!loose(name)) return framed(name).body
  const tall = (img.naturalHeight || 1) / (img.naturalWidth || 1), { least, at } = OURS[name] ?? { least: 0.82, at: 0.5 }, w = Math.min(1, Math.max(least, (tall * W) / H))
  return { x: (1 - w) * at, y: 0, w, h: Math.min(1, (w * H) / W / tall) }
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
  const face = OURS[name]?.face ?? guess(i.naturalWidth, i.naturalHeight), was = store.prefs.artCrops[keyed(name)] ?? { body: ALL, face }
  const keep = (f: Framed) => setPrefs({ artCrops: { ...store.prefs.artCrops, [keyed(name)]: f }, art: name })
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
