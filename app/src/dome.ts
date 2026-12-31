// The rooms behind the panes whose own lights take the colors of the cover that's playing. A picture's painted with its
// lights off, and what each set of lamps adds to it is kept as gray, so any color can be poured into that. scripts/relight.py makes both.
import deepBright from './scenes/deep-bright.webp'
import deepLight from './scenes/deep-light.webp'
import deep from './scenes/deep.webp'
import lofi from './scenes/lofi.webp'
import lofiLight from './scenes/lofi-light.webp'
import observatory from './scenes/observatory.webp'
import observatoryLight from './scenes/observatory-light.webp'
import orbitLight from './scenes/orbit-light.webp'
import orbit from './scenes/orbit.webp'
import { el } from './dom'
import { keepsake } from './luna/who'
import { moves } from './store'
import { changes, coverLit, current, ink, SHADOW, vivid } from './theme'

const FADE = 700, HOT = 0.5
const ROOMS = { dome: [observatory, observatoryLight], lofi: [lofi, lofiLight], orbit: [orbit, orbitLight], deep: [deep, deepLight] }
/** Rooms with a picture of their own for when the cover doesn't light them. It has its light in it already. */
const BRIGHT: Partial<Record<keyof typeof ROOMS, string>> = { deep: deepBright }
export type Room = keyof typeof ROOMS
export const isRoom = (s: string): s is Room => s in ROOMS
/** Where a keepsake sits in the observatory, by the husky's bed: its middle, its foot, and the most it can take up. All of it's in parts of the picture. */
const PLACE = { x: 0.2625, y: 0.89, w: 0.066, h: 0.142 }
const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i }

/** Hears when the room's been painted. */
export const onRoom = new Set<() => void>()
let turn = 0, lit = ''
/** Lights the room, if it isn't in these colors already. The room before fades out over it, and nothing's left running after that. */
export async function dome(box: HTMLElement, which: Room) {
  // Lamps in a color someone chose go on as well.
  const own = changes()[current()], day = !coverLit() && !own?.lamp && !own?.['lamp-low'] ? BRIGHT[which] : undefined, [dark, lamps] = ROOMS[which], gift = which === 'dome' ? keepsake : ''
  const main = vivid(ink('lamp')), other = vivid(ink('lamp-low')), key = `${day ? 'day' : `${main} ${other}`} ${which} ${gift}`, was = box.querySelector('.dome')
  if (was && key === lit) return
  const me = ++turn
  lit = key
  // Neither picture's kept once it has been used: the finished room is all that has to stay in memory.
  const [l, toy] = await Promise.all([Promise.all([load(day ?? dark), day ? null : load(lamps)]).catch(() => null), gift ? load(gift).catch(() => null) : null])
  if (!l || me !== turn) return
  const [room, sheet] = l, W = room.naturalWidth, H = room.naturalHeight, cv = el<HTMLCanvasElement>`<canvas class="dome ${which}"></canvas>`, c = cv.getContext('2d')!, one = document.createElement('canvas'), o = one.getContext('2d')!
  cv.width = one.width = W; cv.height = one.height = H
  c.drawImage(room, 0, 0)
  if (toy) {
    const k = Math.min((PLACE.w * W) / toy.naturalWidth, (PLACE.h * H) / toy.naturalHeight), w = toy.naturalWidth * k, h = toy.naturalHeight * k, x = PLACE.x * W - w / 2, y = PLACE.y * H
    // Its own shape, black and flat on the floor, is its shadow. Drawing it tiny and then stretching it is what makes it soft.
    // Both are in the room before the lamps go on, so those shine on them too.
    const t = document.createElement('canvas'), s = t.getContext('2d')!
    t.width = 22; t.height = 9
    s.drawImage(toy, 3, 2, 16, 5); s.globalCompositeOperation = 'source-in'; s.fillStyle = SHADOW; s.fillRect(0, 0, 22, 9)
    c.imageSmoothingQuality = 'high'; c.globalAlpha = 0.75; c.drawImage(t, x - w * 0.18, y - h * 0.17, w * 1.36, h * 0.28); c.globalAlpha = 1
    c.drawImage(toy, x, y - h, w, h)
  }
  if (sheet) {
    c.globalCompositeOperation = 'lighter'
    for (const [i, color] of [main, other].entries()) {
      o.globalCompositeOperation = 'copy'; o.drawImage(sheet, 0, H * i, W, H, 0, 0, W, H)
      o.globalCompositeOperation = 'multiply'; o.fillStyle = color; o.fillRect(0, 0, W, H)
      c.drawImage(one, 0, 0)
    }
    // The lamps themselves are nearly white.
    c.globalAlpha = HOT; c.drawImage(sheet, 0, H * 2, W, H, 0, 0, W, H)
  }
  one.width = 0
  const before = [...box.children]
  if (!box.querySelector('.dome') || !moves() || document.hidden) { box.replaceChildren(cv); return onRoom.forEach((f) => f()) }
  box.append(cv); onRoom.forEach((f) => f())
  const done = () => { for (const b of before) b.remove() }
  cv.animate({ opacity: [0, 1] }, { duration: FADE, easing: 'ease-in-out' }).finished.then(done, done)
}
/** Something else is to be behind the panes now. */
export function leaveDome() { turn++; lit = '' }
