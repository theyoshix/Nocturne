// The mini window: the whole player, small. The cover, the controls and the shape of the song on top, and what's next or the words below.
import { backend } from './backend'
import { $, $$, el, icon } from './dom'
import { cover } from './library'
import { openMenu, type Do } from './menu'
import { lyrics, play } from './panes/playing'
import { board } from './panes/tonight'
import type { View } from './panes/view'
import { player } from './player'
import { drags } from './slim'
import { onColors } from './theme'

export function mini(root: HTMLElement, full: () => void, swap: () => void, menu: () => (Do | '-')[], first: string | undefined) {
  const box = el`<section class="tiny" aria-label="Now playing" hidden><img class="wash" alt="" hidden><div class="k-mini"></div>
    <nav><div role="tablist"><button role="tab" data-t="next">Up next</button><button role="tab" data-t="lyrics">Lyrics</button></div><button class="ib sw" aria-label="Slim" title="Slim">${icon.slim}</button><button class="ib big" aria-label="Full window" title="Full window">${icon.grow}</button></nav>
    <div class="low"><div class="in k-board"></div><div class="in k-lyrics"></div></div></section>`
  root.append(box)
  const wash = $<HTMLImageElement>('.wash', box), low = { next: $('.k-board', box), lyrics: $('.k-lyrics', box) }
  let tab: keyof typeof low = first === 'lyrics' ? 'lyrics' : 'next', views: { top: View; next: View; lyrics: View } | null = null
  const each = (...what: (keyof View)[]) => { if (box.hidden || !views) return; for (const w of what) { views.top[w]?.(); views[tab][w]?.() } }
  const pick = (t: typeof tab) => {
    tab = t
    for (const b of $$('[data-t]', box)) { b.ariaSelected = String(b.dataset.t === t); b.tabIndex = b.dataset.t === t ? 0 : -1 }
    low.next.hidden = t !== 'next'; low.lyrics.hidden = t !== 'lyrics'
    each('size', 'track', 'tick')
  }
  for (const b of $$('[data-t]', box)) b.onclick = () => { pick(b.dataset.t as typeof tab); backend.save('mini', tab) }
  $('[role=tablist]', box).onkeydown = (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.stopPropagation(); e.preventDefault(); const t = tab === 'next' ? 'lyrics' : 'next'; pick(t); $(`[data-t=${t}]`, box).focus() }
  $('.sw', box).onclick = swap
  $('.big', box).onclick = full
  drags(box, full, '.low')
  box.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openMenu({ items: menu() }, { x: e.clientX, y: e.clientY }, e.button !== 2) }
  const dressed = () => { const t = player.track; $('[data-t=next]', box).textContent = player.live || player.guest ? 'Just played' : 'Up next'; wash.hidden = !t?.album.cover; if (!wash.hidden) wash.src = cover(t!.album) }
  player.subs.add((song) => { if (box.hidden) return; if (song) { dressed(); each('track') } each('tick') })
  onColors(() => each('skin'))
  return { show(on: boolean) {
    box.hidden = !on
    if (!on) return
    // Made the first time it's wanted.
    if (!views) {
      const top = $('.k-mini', box)
      views = { top: play(top), next: board(low.next), lyrics: lyrics(low.lyrics) }
      new ResizeObserver(() => each('size')).observe(box)
    }
    dressed(); pick(tab)
  } }
}
