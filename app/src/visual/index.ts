// Every scene there is, for the Theater and for the Visualizer pane. Going from one to the other, the same picture moves over and goes on:
// whoever lets go of one leaves it here for a moment, and whoever wants the same one next gets it.
import { el } from '../dom'
import { who } from '../luna/who'
import type { Scene, Stage } from '../theater'

type Make = (b: HTMLElement, s: Stage) => Scene
interface Left { id: string; box: HTMLElement; scene: Scene; stage: Stage; gone: number; /** The graphics card lost it. */ dead?: boolean }
let left: Left | null = null
const clear = () => { if (left) { clearTimeout(left.gone); left.scene.off(); left = null } }
const shared = (id: string, get: () => Promise<Make>) => async (into: HTMLElement, stage: Stage): Promise<Scene> => {
  let it: Omit<Left, 'gone'>
  if (left?.id === id) { clearTimeout(left.gone); it = left; left = null; into.append(it.box); if (into.closest('.hall')) it.scene.enter?.() }
  else {
    const make = await get(), box = el`<div class="vis-in"></div>`
    // Whoever has it now is asked, and not whoever had it made.
    it = { id, box, stage, scene: null! }
    into.append(box)
    try { it.scene = make(box, { wake: () => it.stage.wake(), lost: () => { it.dead = true; if (left?.scene === it.scene) clear(); else it.stage.lost() }, elsewhere: (second) => !!it.stage.elsewhere?.(second) }) } catch (e) { box.remove(); throw e }
  }
  const { scene, box } = it
  it.stage = stage
  // Everything else is asked of the scene itself, because some of it changes with its size.
  return Object.assign(Object.create(scene) as Scene, { off() { it.stage = { wake() {}, lost() {} }; box.remove(); if (it.dead) return scene.off(); clear(); left = Object.assign(it, { gone: window.setTimeout(clear, 1500) }) } })
}
export const SCENES = {
  cover: { name: 'Cover', make: shared('cover', async () => (await import('../theater/cover')).cover) },
  strip: { name: 'The Strip', make: shared('strip', async () => (await import('../theater/strip')).strip) },
  stage: { name: 'On stage', make: shared('stage', async () => (await import('../theater/stage')).stage) },
  voxel: { name: 'Voxel', make: shared('voxel', async () => (await import('../theater/voxel')).voxel) },
  holo: { name: 'Holograms', make: shared('holo', async () => (await import('../theater/holo')).holo) },
  spectrum: { name: 'Spectrum', make: shared('spectrum', async () => (await import('./spectrum')).spectrum) },
  scope: { name: 'Scope', make: shared('scope', async () => (await import('./scope')).scope) },
  tunnel: { name: 'Tunnel', make: shared('tunnel', async () => (await import('./tunnel')).tunnel) },
  slime: { name: 'Slime', make: shared('slime', async () => (await import('../slime/scene')).slime) },
}
export type SceneId = keyof typeof SCENES
/** Slime is only for a mascot that's made of it, and the stage for one that can sit on it. */
export const sceneIds = () => (Object.keys(SCENES) as SceneId[]).filter((id) => (id !== 'slime' || who.slime) && (id !== 'stage' || !!who.small))
/** The one that's asked for, or another if it isn't there. */
export const sceneOr = (id: SceneId, or: SceneId) => (sceneIds().includes(id) ? id : or)
