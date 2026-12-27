// Playlists: yours, and the ones that keep themselves up to date.
import { listMenu, newList, readList, sayList } from '../actions'
import { $, $$, el, html, icon, many } from '../dom'
import { cover, lib } from '../library'
import { onMenu } from '../menu'
import { means } from '../pointed'
import { player } from '../player'
import type { List } from '../smart'
import { editSmart } from '../smartedit'
import type { View } from './view'

export function lists(box: HTMLElement): View {
  box.append(el`<div class="tl"><button class="b1">${icon.add} Playlist</button><button class="b2">${icon.add} Smart<span> one</span></button><button class="b3">From a file…</button></div>`, el`<div class="pl"></div>`)
  const page = $('.pl', box)
  $('.b1', box).onclick = () => void newList([]).then((l) => l && lib.only('list', l))
  $('.b2', box).onclick = () => editSmart()
  $('.b3', box).onclick = () => void readList()
  const card = (l: List) => {
    const songs = lib.songs(l), covers = [...new Set(songs.map((t) => t.album))].slice(0, 4)
    const e = el`<button class="pc" title="${sayList(l)}"><span class="mo ${covers.length > 3 && 'four'}">${(covers.length > 3 ? covers : covers.slice(0, 1)).map((a) => html`<img alt="" loading="lazy" src="${cover(a, covers.length > 3 ? 128 : 640)}">`)}${l.smart && html`<i title="Keeps itself up to date">${icon.spark}</i>`}</span><b>${l.name}</b><small>${songs.length ? many(songs.length, 'song') : 'Empty'}</small></button>`
    e.onclick = (v) => { if (v.detail < 2) lib.set('list', l) }
    e.ondblclick = () => { if (lib.pick.list !== l) lib.only('list', l); if (songs.length) player.play(songs) }
    onMenu(e, () => listMenu(l))
    means(e, () => ({ is: 'songs', v: () => lib.songs(l) }))
    return e
  }
  let now: List[] = []
  const mark = () => $$('.pc', page).forEach((e, i) => (e.ariaPressed = String(lib.pick.list === now[i])))
  const build = () => {
    if (!box.offsetWidth) return
    const mine = lib.lists.filter((l) => l.id > 0), ready = lib.lists.filter((l) => l.id < 0 && (l === lib.pick.list || lib.songs(l).length > 0)), y = page.scrollTop
    now = [...mine, ...ready]
    page.replaceChildren(...(mine.length ? mine.map(card) : [el`<p class="none">Right-click any song or album to start a playlist with it. A smart one follows rules, like “four stars, not played lately”.</p>`]), ...(ready.length ? [el`<h2>Made for you</h2>`] : []), ...ready.map(card))
    page.scrollTop = y
    mark()
  }
  lib.listed.add(build)
  return { size: build, fresh: mark }
}
