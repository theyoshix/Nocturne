// Every scene as a picture to click on, inside the pane that shows them or over the Theater. What's on shrinks into its own picture when this opens, still moving, and the one
// that's picked grows until it's the pane. The pictures are of the scenes themselves, with covers that belong to nobody.
import { $, $$, el, icon } from '../dom'
import { moves } from '../store'
import { SCENES, sceneIds, type SceneId } from './index'

export const PICTURES: Record<string, string> = Object.fromEntries(Object.entries(import.meta.glob<string>('./previews/*.webp', { eager: true, query: '?url', import: 'default' })).map(([f, src]) => [f.replace(/^.*\/|\.webp$/g, ''), src]))
const EASE = 'cubic-bezier(.2, 0, .1, 1)', LONG = 380

/** `view` is where the scene is, `now` which one's on, and `pick` changes to another and says when that's there. `hush` stops the scene from
 *  drawing while nobody sees it, or has it go on. */
export function gallery(box: HTMLElement, view: HTMLElement, on: { now(): SceneId; pick(id: SceneId): Promise<void>; hush(quiet: boolean): void; open(is: boolean): void; /** Where the keyboard goes back to. */ back(): void }) {
  const g = el`<div class="gal" role="listbox" aria-label="Visualizers" hidden><header><b>Visualizers</b><button class="ib" aria-label="Close" title="Close">${icon.close}</button></header><div class="tiles"></div></div>`, tiles = $('.tiles', g)
  /** Has the pictures ready before they're wanted, so opening doesn't wait on them. */
  let warm: HTMLImageElement[] = []
  const ready = () => { if (!warm.length) warm = sceneIds().map((id) => { const i = new Image(); i.src = PICTURES[id] ?? ''; i.decode().catch(() => {}); return i }) }
  let open = false, turn = 0, moving: Animation[] = []
  view.after(g)
  const all = () => $$<HTMLButtonElement>('button', tiles), mine = () => all().find((b) => b.dataset.id === on.now())
  const still = () => { for (const a of moving) a.cancel(); moving = []; $$('.gal-fly', box).forEach((f) => f.remove()); view.style.zIndex = '' }
  /** Where a tile is, as what the view has to do to be there: moved, made smaller, and cut to its shape. */
  const into = (tile: HTMLElement) => {
    const a = view.getBoundingClientRect(), b = $('img', tile).getBoundingClientRect(), k = Math.max(b.width / a.width, b.height / a.height), x = (a.width - b.width / k) / 2, y = (a.height - b.height / k) / 2
    return { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${k})`, clipPath: `inset(${y}px ${x}px round ${6 / k}px)` }
  }
  const FULL = { transform: 'none', clipPath: 'inset(0px 0px round 0px)' }
  /** Whether enough of a tile's in sight to go there. */
  const there = (t: HTMLElement | undefined) => { if (!t) return false; const a = tiles.getBoundingClientRect(), b = t.getBoundingClientRect(); return b.bottom > a.top + 20 && b.top < a.bottom - 20 }

  async function show() {
    const me = ++turn
    still(); open = true; g.hidden = false; box.classList.add('picking'); on.open(true)
    tiles.replaceChildren(...sceneIds().map((id) => {
      const b = el`<button class="tile" role="option"><img alt="" draggable="false"><span></span></button>` as HTMLButtonElement
      $<HTMLImageElement>('img', b).src = PICTURES[id] ?? ''; $('span', b).textContent = SCENES[id].name; b.dataset.id = id; b.ariaSelected = String(id === on.now()); b.onclick = () => choose(b)
      return b
    }))
    const t = mine() ?? all()[0]
    t?.scrollIntoView({ block: 'nearest' }); t?.focus({ preventScroll: true })
    if (!moves()) return on.hush(true)
    // Everything's in place behind the scene, and every move is set up but held, before any of it goes. The first time takes the graphics card a moment.
    const to = t && there(t) ? into(t) : null
    view.style.zIndex = '2'
    moving = all().filter((b) => b !== t).map((b, i) => b.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: 60 + Math.min(i, 9) * 28, easing: EASE, fill: 'backwards' }))
    moving.push($('header', g).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 120, fill: 'backwards' }))
    const a = view.animate(to ? [{ ...FULL, opacity: 1 }, { ...to, opacity: 1, offset: 0.8 }, { ...to, opacity: 0 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: LONG * 1.25, easing: EASE })
    moving.push(a)
    for (const m of moving) m.pause()
    a.finished.then(() => { if (me === turn) { view.style.zIndex = ''; on.hush(true) } }, () => {})
    const drawn = Promise.all($$<HTMLImageElement>('img', tiles).map((i) => i.decode().catch(() => {}))).then(async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame) })
    await Promise.race([drawn, new Promise((r) => setTimeout(r, 300))])
    if (me === turn) for (const m of moving) m.play()
  }
  const gone = () => { still(); g.hidden = true; tiles.replaceChildren(); box.classList.remove('picking') }
  /** Back to what was on. */
  function hide(quick = false) {
    if (!open) return
    const me = ++turn, t = mine(), held = g.contains(document.activeElement)
    open = false; on.open(false); on.hush(false); still()
    if (held) on.back()
    if (quick || !moves()) return gone()
    view.style.zIndex = '2'
    const a = view.animate(t && there(t) ? [{ ...into(t), opacity: 0 }, { ...into(t), opacity: 1, offset: 0.12 }, { ...FULL, opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }], { duration: LONG, easing: EASE })
    moving.push(a)
    a.finished.then(() => { if (me === turn) gone() }, () => {})
  }
  async function choose(b: HTMLElement) {
    const id = b.dataset.id as SceneId
    if (!open) return
    if (id === on.now()) return hide()
    const me = ++turn, held = g.contains(document.activeElement)
    open = false; on.open(false); still()
    if (held) on.back()
    const from = $('img', b).getBoundingClientRect(), room = box.getBoundingClientRect(), change = () => { on.hush(false); return on.pick(id) }
    if (!moves()) { gone(); return void change() }
    // The picture goes ahead, and the scene itself starts behind it. Making one can take a moment, and nothing should stand still in the middle of a move.
    const fly = el`<img class="gal-fly" alt="">` as HTMLImageElement
    fly.src = PICTURES[id] ?? ''; box.append(fly)
    const grow = fly.animate([{ left: `${from.left - room.left}px`, top: `${from.top - room.top}px`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: '6px' }, { left: '0px', top: '0px', width: `${room.width}px`, height: `${room.height}px`, borderRadius: '0px' }], { duration: LONG, easing: EASE, fill: 'forwards' })
    moving.push(grow, ...[...g.children].map((c) => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LONG * 0.8, fill: 'forwards' })))
    try { await grow.finished } catch { return }
    if (me !== turn) return
    g.hidden = true; tiles.replaceChildren()
    await Promise.race([change(), new Promise((r) => setTimeout(r, 1500))])
    if (me !== turn) return
    const fade = fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' })
    moving.push(fade)
    try { await fade.finished } catch { return }
    if (me === turn) gone()
  }

  $('header button', g).onclick = () => hide()
  g.addEventListener('keydown', (e) => {
    const l = all(), i = l.indexOf(document.activeElement as HTMLButtonElement), wide = l.filter((b) => b.offsetTop === l[0].offsetTop).length
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + wide, ArrowUp: i - wide, Home: 0, End: l.length - 1 }[e.key]
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide() }
    else if (to !== undefined && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); const b = l[to]; b?.focus({ preventScroll: true }); b?.scrollIntoView({ block: 'nearest', behavior: moves() ? 'smooth' : 'auto' }) }
  })
  return { ready, toggle: () => (open ? hide() : show()), /** At once, for when the pane goes away. */ stop() { turn++; if (open) { open = false; on.open(false); on.hush(false) } gone() }, get open() { return open } }
}
