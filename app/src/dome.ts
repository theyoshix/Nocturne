// The observatory: a room behind the panes whose own lights take the colors of the cover that's playing. The picture was painted with its
// lights off, and what each set of lamps adds to it is kept as gray, so any color can be poured into that. scripts/relight.py makes both.
import dark from './scenes/observatory.webp'
import lamps from './scenes/observatory-light.webp'
import { el } from './dom'
import { moves } from './store'
import { ink, vivid } from './theme'

const FADE = 700, HOT = 0.5
const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i }

let turn = 0, lit = ''
/** Lights the room, if it isn't in these colors already. The room before fades out over it, and nothing's left running after that. */
export async function dome(box: HTMLElement) {
  const main = vivid(ink('lamp')), other = vivid(ink('lamp-low')), key = `${main} ${other}`, was = box.querySelector('.dome')
  if (was && key === lit) return
  const me = ++turn
  lit = key
  // Neither picture's kept once it has been used: the finished room is all that has to stay in memory.
  const l = await Promise.all([load(dark), load(lamps)]).catch(() => null)
  if (!l || me !== turn) return
  const [room, sheet] = l, W = room.naturalWidth, H = room.naturalHeight, cv = el<HTMLCanvasElement>`<canvas class="dome"></canvas>`, c = cv.getContext('2d')!, one = document.createElement('canvas'), o = one.getContext('2d')!
  cv.width = one.width = W; cv.height = one.height = H
  c.drawImage(room, 0, 0)
  c.globalCompositeOperation = 'lighter'
  for (const [i, color] of [main, other].entries()) {
    o.globalCompositeOperation = 'copy'; o.drawImage(sheet, 0, H * i, W, H, 0, 0, W, H)
    o.globalCompositeOperation = 'multiply'; o.fillStyle = color; o.fillRect(0, 0, W, H)
    c.drawImage(one, 0, 0)
  }
  // The lamps themselves are nearly white.
  c.globalAlpha = HOT; c.drawImage(sheet, 0, H * 2, W, H, 0, 0, W, H)
  one.width = 0
  const before = [...box.children]
  if (!box.querySelector('.dome') || !moves() || document.hidden) return box.replaceChildren(cv)
  box.append(cv)
  const done = () => { for (const b of before) b.remove() }
  cv.animate({ opacity: [0, 1] }, { duration: FADE, easing: 'ease-in-out' }).finished.then(done, done)
}
/** Something else is to be behind the panes now. */
export function leaveDome() { turn++; lit = '' }
