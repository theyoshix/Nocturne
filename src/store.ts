import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import * as engine from './audio/engine'
import { TIERS, tierIndex, type Album } from './library'
import { deleteArt, saveArt, type ArtSlot } from './lib/db'
import { inspectImage } from './lib/images'
import { importMusic, type Found } from './lib/importer'
import { hueOf, type Palette } from './lib/palette'

export type Size = 'small' | 'wide' | 'medium' | 'large'
export type Sort = 'plays' | 'title' | 'artist' | 'year' | 'colour'
export type Power = 'overdrive' | 'lite'
export interface CustomArt {
  cover?: string
  palette?: Palette
  figure?: string
}
export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

const SAVE_KEY = 'music-player-prototype'
interface Saved {
  plays: Record<string, number>
  sizes: Record<string, Size>
  pins: string[]
  sort: Sort
  grow: boolean
  volume: number
  /** null: follow Windows, Lite when its animations are off. */
  power: Power | null
}
const saved: Partial<Saved> = (() => {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}')
  } catch {
    return {}
  }
})()

interface State extends Saved {
  ready: boolean
  albums: Album[]
  art: Record<string, CustomArt>
  view: 'board' | 'list'
  query: string
  openId: string | null
  /** The tile under the pointer or keyboard focus. */
  litId: string | null
  current: { albumId: string; index: number } | null
  playing: boolean
  menu: { id: string; x: number; y: number } | null
  toasts: Toast[]
  levelUp: { id: string; tier: number; key: number } | null
  importing: string | null
}

export const useStore = create<State>()(() => ({
  ready: false,
  albums: [],
  art: {},
  view: 'board',
  query: '',
  openId: null,
  litId: null,
  current: null,
  playing: false,
  menu: null,
  toasts: [],
  levelUp: null,
  importing: null,
  plays: saved.plays ?? {},
  sizes: saved.sizes ?? {},
  pins: saved.pins ?? [],
  sort: saved.sort ?? 'plays',
  grow: saved.grow ?? true,
  volume: saved.volume ?? 0.7,
  power: saved.power ?? null,
}))

const set = useStore.setState
const get = useStore.getState

let lastSaved = ''
useStore.subscribe(({ plays, sizes, pins, sort, grow, volume, power }) => {
  const next = JSON.stringify({ plays, sizes, pins, sort, grow, volume, power })
  if (next !== lastSaved) localStorage.setItem(SAVE_KEY, (lastSaved = next))
})
engine.setVolume(get().volume)

// --- Reading ---

export const albumById = (id: string | null | undefined) => (id ? get().albums.find((a) => a.id === id) : undefined)
export const coverOf = (album: Album, art?: CustomArt) => art?.cover ?? album.coverUrl
export const paletteOf = (album: Album, art?: CustomArt) => art?.palette ?? album.palette

/** Pinned first, then by the chosen order; and each tile's size. */
export function arrange(s: Pick<State, 'albums' | 'art' | 'plays' | 'sizes' | 'pins' | 'sort' | 'grow' | 'query'>) {
  const q = s.query.trim().toLowerCase()
  const plays = (a: Album) => s.plays[a.id] ?? 0
  const order: Record<Sort, (a: Album, b: Album) => number> = {
    plays: (a, b) => plays(b) - plays(a),
    title: (a, b) => a.title.localeCompare(b.title),
    artist: (a, b) => a.artist.localeCompare(b.artist) || (a.year ?? 0) - (b.year ?? 0),
    year: (a, b) => (b.year ?? 0) - (a.year ?? 0),
    colour: (a, b) => hueOf(paletteOf(a, s.art[a.id])) - hueOf(paletteOf(b, s.art[b.id])),
  }
  const rank = new Map([...s.albums].sort(order.plays).map((a, i) => [a.id, i]))
  const auto = (a: Album): Size => {
    const r = rank.get(a.id)!
    if (!s.grow || !plays(a)) return 'small'
    return r === 0 ? 'large' : r <= 4 ? 'medium' : r <= 9 ? 'wide' : 'small'
  }
  return s.albums
    .filter((a) => !q || [a.title, a.artist, a.genre, ...a.tracks.map((t) => t.title)].some((t) => t.toLowerCase().includes(q)))
    .sort((a, b) => Number(s.pins.includes(b.id)) - Number(s.pins.includes(a.id)) || order[s.sort](a, b))
    .map((album) => ({ album, size: s.sizes[album.id] ?? auto(album) }))
}

// --- Power ---

const system = matchMedia('(prefers-reduced-motion: reduce)')
const watchSystem = (f: () => void) => {
  system.addEventListener('change', f)
  return () => system.removeEventListener('change', f)
}
/** Lite: the same shapes, but nothing is drawn per frame. For playing beside a game. */
export function useLite() {
  const windows = useSyncExternalStore(watchSystem, () => system.matches)
  const power = useStore((s) => s.power)
  return power === null ? windows : power === 'lite'
}
export const liteFromWindows = () => get().power === null && system.matches
export const setPower = (power: Power) => set({ power })

// --- Toasts ---

let toastId = 0
export function toast(text: string, action?: Toast['action']) {
  const id = ++toastId
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action }] }))
  setTimeout(() => dismiss(id), action ? 9000 : 5000)
}
export const dismiss = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))

// --- Playing ---

/** Seconds of the current track actually heard, for counting a play. */
let heard = 0
let counted = false

export function playTrack(albumId: string, index: number) {
  const album = albumById(albumId)
  if (!album?.tracks[index]) return
  heard = 0
  counted = false
  set({ current: { albumId, index }, playing: true })
  void engine.play(album.tracks[index], album.genre)
}

export function toggle() {
  const { current, playing } = get()
  if (!current) {
    const first = arrange(get())[0]
    if (first) playTrack(first.album.id, 0)
    return
  }
  set({ playing: !playing })
  if (playing) engine.pause()
  else void engine.resume()
}

/** Plays the album, or pauses it if it's the one playing. */
export function toggleAlbum(id: string) {
  if (get().current?.albumId === id) toggle()
  else playTrack(id, 0)
}

export function step(by: 1 | -1) {
  const { current } = get()
  if (!current) return
  if (by < 0 && (engine.position() > 4 || current.index === 0)) {
    engine.seek(0)
    return
  }
  const album = albumById(current.albumId)!
  if (current.index + by < album.tracks.length) return playTrack(album.id, current.index + by)
  // The album is over: on to the next one on the board.
  const list = arrange(get())
  const at = list.findIndex((x) => x.album.id === album.id)
  playTrack(list[(at + 1) % list.length].album.id, 0)
}

export function setVolume(volume: number) {
  set({ volume })
  engine.setVolume(volume)
}

engine.events.onEnded = () => step(1)
engine.events.onError = (message) => {
  set({ playing: false })
  toast(message)
}
engine.events.onDuration = (track, seconds) =>
  set((s) => ({
    albums: s.albums.map((a) =>
      a.tracks.some((t) => t === track && Math.abs(t.duration - seconds) > 1)
        ? { ...a, tracks: a.tracks.map((t) => (t === track ? Object.assign(t, { duration: seconds }) : t)) }
        : a,
    ),
  }))

// A play counts once you've heard half the track, or four minutes of it.
engine.events.onHeard = (seconds) => {
  const { playing, current } = get()
  if (!playing || !current || counted) return
  heard += seconds
  const duration = albumById(current.albumId)?.tracks[current.index]?.duration
  if (duration && heard >= Math.min(duration / 2, 240)) {
    counted = true
    addPlays(current.albumId, 1)
  }
}

export function addPlays(id: string, count: number) {
  const before = get().plays[id] ?? 0
  const after = Math.max(0, before + count)
  const tier = tierIndex(after)
  set((s) => ({ plays: { ...s.plays, [id]: after } }))
  if (tier > tierIndex(before)) {
    set({ levelUp: { id, tier, key: Date.now() } })
    toast(`${albumById(id)?.title} is now ${TIERS[tier].name}`)
  }
}

// --- Board ---

export const setSize = (id: string, size: Size | null) =>
  set((s) => {
    const sizes = { ...s.sizes }
    if (size) sizes[id] = size
    else delete sizes[id]
    return { sizes }
  })

export const togglePin = (id: string) =>
  set((s) => ({ pins: s.pins.includes(id) ? s.pins.filter((p) => p !== id) : [...s.pins, id] }))

// --- Your own art ---

export async function applyArt(id: string, slot: ArtSlot, blob: Blob, palette?: Palette) {
  const old = get().art[id]?.[slot]
  const url = URL.createObjectURL(blob)
  set((s) => ({ art: { ...s.art, [id]: { ...s.art[id], [slot]: url, ...(slot === 'cover' && { palette }) } } }))
  if (old) URL.revokeObjectURL(old)
}

/** Slot omitted: a see-through image becomes the cut-out, anything else the cover. */
export async function addArt(id: string, blob: Blob, slot?: ArtSlot) {
  const album = albumById(id)
  if (!album) return
  try {
    const { palette, cutout } = await inspectImage(blob)
    const to = slot ?? (cutout ? 'figure' : 'cover')
    await saveArt(id, to, blob)
    await applyArt(id, to, blob, palette)
    if (slot === 'figure' && !cutout) {
      toast("That image has no see-through background, so it'll show as a rectangle.", { label: 'Use as cover', run: () => void moveArt(id, blob, 'figure', 'cover') })
    } else if (!slot) {
      const other = to === 'figure' ? 'cover' : 'figure'
      toast(to === 'figure' ? `Cut-out added to ${album.title}` : `New cover for ${album.title}`, {
        label: other === 'cover' ? 'Use as cover' : 'Use as cut-out',
        run: () => void moveArt(id, blob, to, other),
      })
    }
  } catch (e) {
    console.warn(e)
    toast("That image couldn't be used. Try a PNG, JPEG, WebP or GIF.")
  }
}

async function moveArt(id: string, blob: Blob, from: ArtSlot, to: ArtSlot) {
  await removeArt(id, from)
  await addArt(id, blob, to)
}

export async function removeArt(id: string, slot: ArtSlot) {
  await deleteArt(id, slot)
  const old = get().art[id]?.[slot]
  set((s) => {
    const { [slot]: _gone, ...rest } = s.art[id] ?? {}
    if (slot === 'cover') delete rest.palette
    return { art: { ...s.art, [id]: rest } }
  })
  if (old?.startsWith('blob:')) URL.revokeObjectURL(old)
}

export function pickArt(id: string, slot: ArtSlot) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = () => input.files?.[0] && void addArt(id, input.files[0], slot)
  input.click()
}

// --- Your own music ---

export async function addMusic(found: Found[]) {
  if (get().importing) return toast('Still reading the last folder. Try again in a moment.')
  set({ importing: 'Reading music…' })
  try {
    const { albums, failed } = await importMusic(found, (done, total) => set({ importing: `Reading ${done + 1} of ${total}` }))
    if (!albums.length) return toast('No music files found there.')
    set((s) => {
      const playingId = s.current?.albumId
      // Read again: the new copy wins, except for what's playing right now.
      const fresh = albums.filter((a) => a.id !== playingId)
      const ids = new Set(fresh.map((a) => a.id))
      return { albums: [...fresh, ...s.albums.filter((a) => !ids.has(a.id))], openId: albums.length === 1 ? albums[0].id : s.openId }
    })
    const tracks = albums.reduce((n, a) => n + a.tracks.length, 0)
    toast(`Added ${albums.length} ${albums.length === 1 ? 'album' : 'albums'}, ${tracks} tracks${failed ? `. ${failed} files couldn't be read` : ''}`, {
      label: 'Show only mine',
      run: hideSamples,
    })
  } catch (e) {
    console.warn(e)
    toast("That music couldn't be read.")
  } finally {
    set({ importing: null })
  }
}

export function hideSamples() {
  if (get().current?.albumId.startsWith('sample-')) {
    engine.pause()
    set({ current: null, playing: false })
  }
  set((s) => ({ albums: s.albums.filter((a) => !a.id.startsWith('sample-')) }))
}
