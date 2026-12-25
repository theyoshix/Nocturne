// A visualizer in a pane. It draws only while music's playing and it can be seen, half as often when you're in another program, and lets go of
// the graphics card as soon as it's out of sight.
import { $, $$, el, html, icon, tell } from '../dom'
import { ACTS } from '../keys'
import { onMenu, type Item } from '../menu'
import { player } from '../player'
import { changed, setPrefs, store } from '../store'
import type { Scene, Stage } from '../theater'
import { moods } from '../theater/mood'
import { VISUAL_IDS, VISUALS, type VisualId } from '../visual'
import type { View } from './view'

export function visual(box: HTMLElement): View {
  box.append(el`<div class="vis"></div>`, el`<div class="vis-bar"><div role="radiogroup" aria-label="Visualizer">${VISUAL_IDS.map((id) => html`<button role="radio" data-v="${id}">${VISUALS[id].name}</button>`)}</div><button class="big" aria-label="Theater" title="Theater">${icon.hall}</button></div>`)
  const view = $('.vis', box)
  let scene: Scene | null = null, turn = 0, raf = 0, last = 0, still = 0, on: VisualId | '' = '', mood = moods()
  const seen = () => !document.body.classList.contains('inhall') && box.isConnected && !document.hidden && view.offsetWidth > 0 && view.checkVisibility({ visibilityProperty: true })
  const drop = () => { turn++; scene?.off(); scene = null; on = ''; view.replaceChildren(); cancelAnimationFrame(raf); raf = 0 }
  const loop = (now: number) => {
    raf = 0
    if (!seen()) return drop()
    const dt = (now - last) / 1000
    if (dt < Math.max(document.hasFocus() ? 0.0125 : 0.029, scene?.every ?? 0)) return ask()
    last = now
    const s = Math.min(dt, 0.1)
    scene?.draw(mood(s, false), s)
    still = player.on ? 0 : still + dt
    if (still < 2) ask()
  }
  const ask = () => { raf ||= requestAnimationFrame(loop) }
  const wake = () => { if (!seen()) return; if (on !== store.prefs.vis) return void put(); still = 0; if (!raf && scene) { last = performance.now() - 17; ask() } }
  const stage: Stage = { wake, lost: () => setTimeout(() => { drop(); wake() }, 600) }
  async function put() {
    drop()
    const me = turn, id = (on = store.prefs.vis in VISUALS ? store.prefs.vis : 'spectrum')
    for (const b of $$('[data-v]', box)) b.ariaChecked = String(b.dataset.v === id)
    mood = moods()
    try { const s = await VISUALS[id].make(view, stage); if (me !== turn) return s.off(); scene = s; for (const w of ['size', 'skin', 'song'] as const) s.fresh(w); s.draw(mood(0.017, false), 0.017); wake() }
    catch (e) { if (me === turn) { console.error(e); view.replaceChildren(el`<p class="none">${VISUALS[id].name} won’t run here.</p>`) } }
  }
  const choose = (id: VisualId) => { if (id !== store.prefs.vis) setPrefs({ vis: id }) }
  const big = () => { setPrefs({ hall: store.prefs.vis }); if (ACTS.hall) ACTS.hall.run(); else tell('Couldn’t open the Theater.') }
  for (const b of $$('[data-v]', box)) b.onclick = () => choose(b.dataset.v as VisualId)
  $('.big', box).onclick = big; view.ondblclick = big
  onMenu(view, () => ({ items: [...VISUAL_IDS.map((id): Item => ({ say: VISUALS[id].name, on: id === store.prefs.vis, run: () => choose(id) })), '-', ...(scene?.menu?.() ?? []), '-', { say: 'Theater', note: 'F', run: big }] }))
  changed.add((kind, k) => { if (kind !== 'prefs' || !k.startsWith('vis')) return; scene?.fresh('skin'); wake() })
  document.addEventListener('visibilitychange', wake); addEventListener('focus', wake)
  return {
    rest: drop,
    // Drawn right away, because a canvas that's changed size is empty until it is.
    size() { if (scene && seen()) { scene.fresh('size'); scene.draw(mood(0.001, false), 0.001) } wake() }, track() { scene?.fresh('song'); if (scene) scene.fresh('skin'); wake() }, tick: wake, skin() { scene?.fresh('skin'); wake() } }
}
