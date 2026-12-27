// Any of the Theater's scenes in a pane. It draws only while music's playing and it can be seen, half as often when you're in another program, and lets go of
// the graphics card as soon as it's out of sight.
import { $, el, icon, tell } from '../dom'
import { ACTS } from '../keys'
import { onMenu, type Item } from '../menu'
import { perched } from '../luna/perch'
import { who } from '../luna/who'
import { player } from '../player'
import { changed, setPrefs, store } from '../store'
import type { Scene, Stage } from '../theater'
import { moods } from '../theater/mood'
import { SCENES, sceneIds, sceneOr, type SceneId } from '../visual'
import { gallery } from '../visual/gallery'
import type { View } from './view'

export function visual(box: HTMLElement): View {
  box.append(el`<div class="vis"></div>`, el`<div class="vis-bar"><button class="pick" title="Visualizers" aria-expanded="false">${icon.look}<span></span></button><button class="big" aria-label="Theater" title="Theater">${icon.hall}</button></div>`)
  const view = $('.vis', box), pick = $('.pick', box), want = () => sceneOr(store.prefs.vis, 'spectrum')
  let scene: Scene | null = null, turn = 0, raf = 0, last = 0, still = 0, on: SceneId | '' = '', mood = moods(), /** The gallery's in front of it. */ hushed = false
  const seen = () => !document.body.classList.contains('inhall') && box.isConnected && !document.hidden && view.offsetWidth > 0 && view.checkVisibility({ visibilityProperty: true })
  const drop = () => { shelf.stop(); quit() }
  const quit = () => { turn++; scene?.off(); scene = null; on = ''; view.replaceChildren(); cancelAnimationFrame(raf); raf = 0 }
  const loop = (now: number) => {
    raf = 0
    if (!seen()) return drop()
    if (hushed) return
    const dt = (now - last) / 1000
    if (dt < Math.max(document.hasFocus() ? 0.0125 : 0.029, scene?.every ?? 0)) return ask()
    last = now
    const s = Math.min(dt, 0.1)
    scene?.draw(mood(s, false), s)
    still = player.on ? 0 : still + dt
    if (still < 2) ask(); else dream()
  }
  let nods = 0
  const dream = () => { clearTimeout(nods); const ms = scene?.rest?.() ?? 0; if (ms) nods = window.setTimeout(() => { if (scene && seen() && !raf && !hushed && !player.on) { scene.draw(mood(0.001, false), 0.001); dream() } }, ms) }
  /** Whatever's being made right now. */
  let making: Promise<void> = Promise.resolve()
  const ask = () => { raf ||= requestAnimationFrame(loop) }
  const wake = () => { if (!seen() || hushed) return; if (on !== want()) return void (making = put()); still = 0; if (!raf && scene) { last = performance.now() - 17; ask() } }
  const stage: Stage = { wake, lost: () => setTimeout(() => { quit(); wake() }, 600), elsewhere: (second) => perched.now[+second] || (store.prefs.roams && !!who.small) }
  async function put() {
    quit()
    const me = turn, id = (on = want())
    $('span', pick).textContent = SCENES[id].name
    mood = moods()
    try { const s = await SCENES[id].make(view, stage); if (me !== turn) return s.off(); scene = s; for (const w of ['size', 'skin', 'song'] as const) s.fresh(w); s.draw(mood(0.017, false), 0.017); wake() }
    catch (e) { if (me === turn) { console.error(e); view.replaceChildren(el`<p class="none">${SCENES[id].name} won’t run here.</p>`) } }
  }
  const scenes = (): Item[] => sceneIds().map((id) => ({ say: SCENES[id].name, on: id === want(), run: () => { if (id !== store.prefs.vis) setPrefs({ vis: id }) } }))
  const pickOne = async (id: SceneId) => { if (id === on) return; if (id !== store.prefs.vis) setPrefs({ vis: id }); await making }
  const shelf = gallery(box, view, { now: want, pick: pickOne, hush(quiet) { hushed = quiet; if (!quiet && scene && seen()) { scene.fresh('size'); scene.draw(mood(0.001, false), 0.001); wake() } }, open: (is) => pick.setAttribute('aria-expanded', String(is)), back: () => pick.focus({ preventScroll: true }) })
  const big = () => { setPrefs({ hall: want() }); if (ACTS.hall) ACTS.hall.run(); else tell('Couldn’t open the Theater.') }
  pick.onclick = () => { if (seen()) shelf.toggle() }; box.addEventListener('pointerenter', shelf.ready, { once: true })
  $('.big', box).onclick = big; view.ondblclick = big
  onMenu(view, () => ({ items: [...scenes(), '-', ...(scene?.menu?.() ?? []), '-', { say: 'Theater', note: 'F', run: big }] }))
  changed.add((kind, k) => { if (kind !== 'prefs') return; if (k === 'roams') return wake(); if (!k.startsWith('vis')) return; scene?.fresh('skin'); wake() })
  // Whoever's on a pane, or out on other windows, isn't in the picture too.
  perched.subs.add(wake)
  document.addEventListener('visibilitychange', wake); addEventListener('focus', wake)
  return {
    rest: drop,
    // Drawn right away, because a canvas that's changed size is empty until it is.
    size() { if (scene && seen() && !hushed) { scene.fresh('size'); scene.draw(mood(0.001, false), 0.001) } wake() }, track() { scene?.fresh('song'); if (scene) scene.fresh('skin'); wake() }, tick: wake, skin() { scene?.fresh('skin'); wake() } }
}
