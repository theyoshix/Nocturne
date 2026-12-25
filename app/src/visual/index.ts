// The visualizers: pictures of the sound itself. They're Theater scenes, and there's a pane for them too. Going from one to the other, the same
// picture moves over and goes on: whoever lets go of one leaves it here for a moment, and whoever wants the same one next gets it.
import { el } from '../dom'
import type { Scene, Stage } from '../theater'

type Make = (b: HTMLElement, s: Stage) => Scene
interface Left { id: string; box: HTMLElement; scene: Scene; stage: Stage; gone: number; /** The graphics card lost it. */ dead?: boolean }
let left: Left | null = null
const clear = () => { if (left) { clearTimeout(left.gone); left.scene.off(); left = null } }
const shared = (id: string, get: () => Promise<Make>) => async (into: HTMLElement, stage: Stage): Promise<Scene> => {
  let it: Omit<Left, 'gone'>
  if (left?.id === id) { clearTimeout(left.gone); it = left; left = null; into.append(it.box) }
  else {
    const make = await get(), box = el`<div class="vis-in"></div>`
    // Whoever has it now is asked, and not whoever had it made.
    it = { id, box, stage, scene: null! }
    into.append(box)
    try { it.scene = make(box, { wake: () => it.stage.wake(), lost: () => { it.dead = true; if (left?.scene === it.scene) clear(); else it.stage.lost() } }) } catch (e) { box.remove(); throw e }
  }
  const { scene, box } = it
  it.stage = stage
  return { ...scene, off() { it.stage = { wake() {}, lost() {} }; box.remove(); if (it.dead) return scene.off(); clear(); left = Object.assign(it, { gone: window.setTimeout(clear, 1500) }) } }
}
export const VISUALS = {
  spectrum: { name: 'Spectrum', make: shared('spectrum', async () => (await import('./spectrum')).spectrum) },
  scope: { name: 'Scope', make: shared('scope', async () => (await import('./scope')).scope) },
  tunnel: { name: 'Tunnel', make: shared('tunnel', async () => (await import('./tunnel')).tunnel) },
}
export type VisualId = keyof typeof VISUALS
export const VISUAL_IDS = Object.keys(VISUALS) as VisualId[]
