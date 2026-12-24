// Lunaris's picture: the one she comes with, or one of your own. Each is framed twice, for her portrait and for the little face.
import ours from './lunaris.webp'
import { backend } from '../backend'
import { crop, partly, type Part } from '../crop'
import { clamp } from '../dom'
import { setPrefs, store } from '../store'

export interface Framed { body: Part; face: Part }
const ALL: Part = { x: 0, y: 0, w: 1, h: 1 }, OURS: Framed = { body: ALL, face: { x: 0.212, y: 0.176, w: 0.356, h: 0.321 } }

/** The one that's chosen. Empty is the one she comes with. */
export const chosen = () => (store.prefs.arts.includes(store.prefs.art) ? store.prefs.art : '')
const from = (name: string) => (name ? backend.art(name) : ours)

/** Puts her picture in an image, or the one she comes with if its file has gone. */
export function dress(img: HTMLImageElement, side: keyof Framed, name = chosen()) {
  const src = from(name)
  img.onerror = name ? () => dress(img, side, '') : null
  if (img.getAttribute('src') !== src) img.src = src
  // One without a see-through background fills its place. The library marks those with an x.
  img.classList.toggle('full', name.endsWith('x'))
  img.style.setProperty('object-view-box', partly((store.prefs.artCrops[name] ?? OURS)[side]))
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
  const face = name ? guess(i.naturalWidth, i.naturalHeight) : OURS.face, was = store.prefs.artCrops[name] ?? { body: ALL, face }
  const keep = (f: Framed) => setPrefs({ artCrops: { ...store.prefs.artCrops, [name]: f }, art: name })
  keep(was)
  crop({ src: i.src, parts: [{ say: 'Portrait', part: was.body, all: ALL }, { say: 'Face', part: was.face, all: face, shape: 1 }], done: ([body, face]) => keep({ body, face }) })
}
export async function addArt() {
  const n = await backend.addArt()
  if (!n) return
  setPrefs({ arts: [...store.prefs.arts.filter((x) => x !== n), n] })
  await frameArt(n)
}
export async function dropArt(name: string) {
  const { [name]: _, ...artCrops } = store.prefs.artCrops
  setPrefs({ arts: store.prefs.arts.filter((x) => x !== name), artCrops, ...(store.prefs.art === name && { art: '' }) })
  await backend.dropArt(name)
}
