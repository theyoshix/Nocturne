// Whose place it is: Lunaris's, or that of a mascot somebody added. A mascot is a `.mascot` file (scripts/mascot.py makes them) with a name,
// pictures, a background, looks and a way of talking. Changing over starts the page afresh, so everything else only has to ask `who`. The
// music doesn't notice: it's looked after the way it is while the window's away.
import desk from './lunaris-desk.webp'
import peek from './lunaris-peek.webp'
import room from './lunaris-room.webp'
import bare from './lunaris-bare.webp'
import pajamas from './lunaris-pajamas.webp'
import pajamasBare from './lunaris-pajamas-bare.webp'
import small from './lunaris-sitting.webp'
import socks from './lunaris-socks.webp'
import armor from './lunaris.webp'
import { pack } from '../away'
import { backend, type Mascot } from '../backend'
import type { Part } from '../crop'
import { icon, svg } from '../dom'
import { player } from '../player'
import { pour } from '../slime'
import { changed, setPrefs, store } from '../store'
import { cozy } from './sitting'
import { addLook, current, dress, LOOKS, type LookId } from '../theme'

/** A picture: where the face is, how narrow a piece of it still looks right, where that piece is, and what its frames are saved as. */
export interface Own { say: string; src: string; face: Part; least: number; at: number; key: string; /** Nothing in it is see-through. */ solid?: boolean }
/** The armored one, which moves. The first picture has no name. */
export const ARMOR = 'armor'
/** The pose that's sitting down, which isn't a picture but parts of one that moves: see sitting.ts. No file can be called that. */
export const SIT = '~'
/** The parts of them sitting down in other clothes: where they are, and what file. */
type Outfits = Partial<Record<'socks' | 'bare' | 'pajamas' | 'pajamas-bare', { small: string; smallFile: string }>>
const LUNARIS = {
  id: '', name: 'Lunaris', room, slime: false,
  about: 'You’re warm, cheerful and well-spoken. You’re a Miqo’te catgirl, and now and then you show it with one light gesture in asterisks. Most replies have none.',
  own: {
    '': { say: 'At her desk', src: desk, face: { x: 0.375, y: 0.015, w: 0.31, h: 0.459 }, least: 0.5, at: 0.67, key: 'desk' },
    [ARMOR]: { say: 'In armor', src: armor, face: { x: 0.229, y: 0.077, w: 0.359, h: 0.153 }, least: 0.82, at: 0.42, key: 'her' },
  } as Record<string, Own>,
  /** How they hold on to the slim window: what it's called, what file it is, and the picture. */
  poses: [{ say: 'Peeking', file: '', src: peek }, { say: 'Sitting', file: SIT, src: '' }],
  /** The parts of them sitting down, if there are any. */
  small: small as string | null, smallFile: '',
  outfits: { socks: { small: socks, smallFile: 'socks' }, bare: { small: bare, smallFile: 'bare' }, pajamas: { small: pajamas, smallFile: 'pajamas' }, 'pajamas-bare': { small: pajamasBare, smallFile: 'pajamas-bare' } } as Outfits,
}
export let who: typeof LUNARIS = LUNARIS
/** Everyone there is. */
export let cast: { id: string; name: string; src: string; face: Part; solid: boolean; small: string | null; smallFile: string; outfits: Outfits }[] = []
/** What a mascot has left in the observatory: a picture, or nothing. */
export let keepsake = ''
/** Who else is out: somebody who can sit, and isn't already here. */
export const pals = () => cast.filter((m) => m.id !== who.id && m.small)
export const pal = () => pals().find((m) => m.id === store.prefs.pal) ?? null

const say = (v: unknown, or: string, most = 60) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, most) : or), num = (v: unknown, or: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : or)
const list = <T>(v: T[] | undefined) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const part = (p: Partial<Part> | undefined): Part => ({ x: num(p?.x, 0), y: num(p?.y, 0), w: num(p?.w, 1) || 1, h: num(p?.h, 1) || 1 })

const seated = (m: Mascot) => {
  const at = (f: unknown) => (typeof f === 'string' ? { small: backend.mascot(m.id, f), smallFile: f } : undefined)
  return { ...(at(m.sitting) ?? { small: null, smallFile: '' }), outfits: { socks: at(m.outfits?.socks), bare: at(m.outfits?.bare) } }
}
/** Whether it's late enough for what's worn at night, by the PC's clock. sitting.rs goes by the same hours. */
export const late = () => { const h = new Date().getHours(); return h >= 21 || h < 7 }
/** The Strip's no place for socks: while it's open they wear their boots everywhere, whatever's chosen, and take them off once they're back and can be seen. */
let strip = false, home = 0
export const out = (on: boolean) => {
  clearTimeout(home)
  if (on === strip) return
  const go = () => { strip = on; if (store.prefs.outfit !== 'boots') for (const f of changed) f('prefs', 'outfit') }
  if (on) go(); else home = window.setTimeout(go, 700)
}
type Worn = 'boots' | keyof Outfits
/** What's worn right now. Pajamas don't go with boots, so in those nothing changes for The Strip. */
export const worn = (): Worn => {
  const { outfit, clothes } = store.prefs, bare = outfit === 'auto' ? late() : outfit === 'bare'
  return clothes === 'pajamas' ? (bare ? 'pajamas-bare' : 'pajamas') : strip ? 'boots' : outfit === 'auto' ? (bare ? 'bare' : 'socks') : outfit
}
/** Somebody without pajamas wears what they would otherwise. */
const own = (m: { outfits: Outfits }, w: Worn): Worn => (w === 'boots' || !cozy(w) || m.outfits[w] ? w : strip || store.prefs.outfit === 'boots' ? 'boots' : w === 'pajamas' ? 'socks' : 'bare')
/** How somebody sits where it doesn't rain: which parts, and whether the umbrella's put away. Without other clothes it's only that. */
export const dressed = (m: { small: string | null; smallFile: string; outfits: Outfits }, as: Worn = worn()) => { const w = own(m, as), dry = w !== 'boots', { small, smallFile } = (w !== 'boots' && m.outfits[w]) || m; return { small, smallFile, dry } }
/** And where it does: in boots, or in pajamas. */
export const rained = (m: typeof who | ReturnType<typeof pal>) => (m && store.prefs.clothes === 'pajamas' && m.outfits[worn() as keyof Outfits]?.small) || m?.small || null

/** Before anything's drawn: puts the one that's chosen in place. */
export function adopt(all: Mascot[]) {
  const pictures = (m: Mascot) => list(m.pictures).map((p, i): Own => ({ say: say(p.name, `Picture ${i + 1}`), src: backend.mascot(m.id, p.file), face: part(p.face), least: num(p.least, 0.82) || 0.82, at: num(p.at, 0.5), key: `${m.id}.${p.file}`, solid: p.solid === true }))
  all = all.filter((m) => pictures(m).length)
  cast = [{ id: '', name: LUNARIS.name, src: desk, face: LUNARIS.own[''].face, solid: false, small, smallFile: '', outfits: LUNARIS.outfits }, ...all.map((m) => { const p = pictures(m)[0]; return { id: m.id, name: say(m.name, m.id), src: p.src, face: p.face, solid: !!p.solid, ...seated(m) } })]
  const m = all.find((x) => x.id === store.prefs.mascot), k = [m, ...all].find((x) => typeof x?.keepsake === 'string' && x.keepsake)
  // There's one place for it, so whoever's here goes first.
  keepsake = k ? backend.mascot(k.id, k.keepsake!) : ''
  if (!m) return
  who = {
    id: m.id, name: say(m.name, m.id), about: say(m.about, '', 2000), room: m.room ? backend.mascot(m.id, m.room) : room, slime: list(m.looks).some((l) => l.drip),
    own: Object.fromEntries(pictures(m).map((p, i) => [i ? `${m.id}.${i}` : '', p])),
    poses: [...list(m.poses).map((p, i) => ({ say: say(p.name, `Pose ${i + 1}`), file: p.file, src: backend.mascot(m.id, p.file) })), ...(typeof m.sitting === 'string' ? [{ say: 'Sitting', file: SIT, src: '' }] : [])],
    ...seated(m),
  }
  if (typeof m.icon === 'string' && /^[MLHVCSQTAZ\s\d.,-]+$/i.test(m.icon)) icon.lunaris = svg(m.icon)
  list(m.looks).forEach((l, i) => addLook(`${m.id}.${i}`, l, say(l.name, who.name), typeof l.picture === 'string' ? backend.mascot(m.id, l.picture) : undefined))
}
/** How the one that's here holds on, or null if they don't. */
export const pose = () => who.poses.find((p) => p.file === store.prefs.pose) ?? who.poses[0] ?? null
/** Has them hold on to the slim window or sit on it, or on whatever window they've been put on. They can only be in one place.
 *  Somebody else who's out sits next to them. On windows they look at the clock themselves, since they're out while the page is gone. */
export const hold = (slim: boolean, glide: boolean) => {
  const p = pose(), too = pal(), free = store.prefs.roams && !!who.small, on = slim && store.prefs.peek && !free, sits = p?.file === SIT
  backend.peek(on && !!p && !sits, glide, who.id, sits ? '' : (p?.file ?? ''))
  const where = free ? 'free' : on && sits ? 'slim' : ''
  const pj = store.prefs.clothes === 'pajamas', auto = store.prefs.outfit === 'auto' && (pj || !strip), day: Worn = auto ? (pj ? 'pajamas' : 'socks') : worn(), night = (m: typeof who | typeof too) => (auto && m ? dressed(m, pj ? 'pajamas-bare' : 'bare').smallFile : null)
  const a = dressed(who, day), b = too && dressed(too, day)
  backend.sit(0, where, store.prefs.sitSize, who.id, a.smallFile, night(who), a.dry, glide)
  backend.sit(1, b ? where : '', store.prefs.sitSize, too?.id ?? '', b?.smallFile ?? '', night(too), !!b?.dry, glide)
}

/** Changes over to another one, with their looks and background. Lunaris brings back what you had before. */
export async function become(id: string) {
  const m = id ? (await backend.mascots()).find((x) => x.id === id) : null, { '': _, ...wallCrops } = store.prefs.wallCrops, was = store.prefs.mascot ? store.prefs.before : { look: current(), scene: store.prefs.scene, hall: store.prefs.hall }
  // An episode needs somebody to keep its place.
  if (player.on && player.pod) player.toggle()
  const look = m ? (list(m.looks).length ? `${m.id}.0` : was.look) : was.look
  const first = list(m?.looks)[0]
  // Slime comes in over everything, and runs off again once they're here: see main.ts.
  if (m && first?.drip) { addLook(look, first, m.name); await pour(true, (e) => dress(e, look as LookId)); sessionStorage.setItem('poured', '1') }
  // Whoever was out with them trades places.
  setPrefs({ pal: store.prefs.pal === id ? who.id : store.prefs.pal, hall: first?.drip ? 'slime' : (was.hall ?? 'cover'), mascot: m?.id ?? '', art: '', pose: store.prefs.pose === SIT ? SIT : '', wallCrops, before: was, scene: m?.room ? 'look' : was.scene })
  backend.save('look', look in LOOKS || m ? look : ('hologram' satisfies LookId))
  await backend.swap(pack('full', []))
  location.reload()
}
/** Adds one from a file, and has them come in. */
export async function addMascot() { const id = await backend.addMascot(); if (id) await become(id) }
