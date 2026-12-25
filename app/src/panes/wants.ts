// The want list, as cards. The ones you've got by now are stamped, and go last.
import { ask } from '../ask'
import { wantMenu } from '../actions'
import { backend, type Want } from '../backend'
import { $, el, html, icon } from '../dom'
import { lib } from '../library'
import { onMenu, openMenu } from '../menu'
import { parts, player } from '../player'
import { wants } from '../wants'
import type { View } from './view'

const when = (at: number) => { const d = new Date(at * 1000), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== n.getFullYear() && { year: 'numeric' }) }) }

export function wantsPane(box: HTMLElement): View {
  box.append(el`<div class="tl"><button class="b1">${icon.add} Song…</button><button class="b2">Clear found</button></div>`, el`<div class="pl"></div>`)
  const page = $('.pl', box), clear = $('.b2', box)
  $('.b1', box).onclick = () => void ask('Artist - Title', '', 'Add').then((s) => { if (s) void wants.add({ ...parts(s), album: '', source: '', cover: '' }) })
  clear.onclick = () => void wants.drop(wants.list.filter((w) => w.got !== null).map((w) => w.id))
  const card = (w: Want) => {
    const mine = w.got === null ? undefined : lib.byId.get(w.got), art = mine?.album.cover || w.cover
    const e = el`<button class="pc wn ${w.got !== null && 'got'}" title="${[w.title, w.artist].filter(Boolean).join(', ')}"><span class="mo">${art ? html`<img alt="" loading="lazy" src="${backend.cover(art, 640)}">` : icon.want}${w.got !== null && html`<em>Found</em>`}</span><b>${w.title}</b><small>${w.artist || 'Unknown artist'}</small><small class="src">${w.source ? `${w.source}, ` : ''}${when(w.at)}</small></button>`
    e.onclick = (v) => { if (mine && v.detail > 1) player.play([mine]); else if (v.detail < 2) openMenu(wantMenu(w), e) }
    onMenu(e, () => wantMenu(w))
    return e
  }
  const build = () => {
    if (!box.offsetWidth) return
    const y = page.scrollTop
    clear.hidden = !wants.list.some((w) => w.got !== null)
    page.replaceChildren(...(wants.list.length ? wants.list.map(card) : [el`<p class="none">Heard something you don’t have, on the radio or in another app? Press W while it’s on.</p>`]))
    page.scrollTop = y
  }
  wants.subs.add(build)
  return { size: build, fresh: build }
}
