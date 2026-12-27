// Booklet: chapters like sleeve notes. The cover stays beside its songs while you read through them.
import { act, albumMenu, groupMenu, marked, marks, tap, trackMenu } from '../actions'
import { amongPicked, isPicked, pickAll, pickFrom, picking, pickedSongs, picks, pickTo, unpick } from '../chosen'
import { $, $$, clamp, el, html, icon, time } from '../dom'
import { COLUMNS, cover, lib, summary, value, type Album, type Track } from '../library'
import { onMenu } from '../menu'
import { means } from '../pointed'
import { player } from '../player'
import type { View } from './view'

interface Chapter { key: unknown; from: number; list: Track[]; album: Album | null; name: string; y: number; h: number }
const ROW = 32, MOST = 60

export function booklet(box: HTMLElement): View {
  box.append(el`<div class="sb" role="group" aria-label="Sort by"></div>`, el`<div class="rd" tabindex="0" aria-label="Songs"><div class="pg"></div></div>`, el`<div class="rl" role="group" aria-label="Jump to"></div>`)
  const by = $('.sb', box), read = $('.rd', box), page = $('.pg', box), rail = $('.rl', box), live = new Map<Chapter, HTMLElement>()
  let chapters: Chapter[] = [], sel = -1, art = 130, /** What a chapter has above its songs. */ head = 58

  const mark = () => { for (const n of $$('.sg', page)) { const i = Number(n.dataset.i); n.classList.toggle('on', lib.items[i] === player.mine); n.classList.toggle('at', i === sel); n.classList.toggle('sel', isPicked(lib.items[i])) } }
  picks.add(() => { if (box.offsetWidth) mark() })
  const build = (c: Chapter) => {
    const covers = [...new Set(c.list.map((t) => t.album))].slice(0, 4), numbers = c.album && (lib.sort.k === 'plays' || lib.sort.k === 'bpm' || lib.sort.k === 'added')
    const e = el`<section class="ch" style="top:${c.y}px;height:${c.h - 26}px">
      <button class="cv ${covers.length > 1 && 'four'}" aria-label="Play ${c.name}">${covers.map((a) => html`<img alt="" src="${cover(a, 640)}">`)}</button>
      <div><h2>${c.name}</h2><p>${c.album ? html`<b>${c.album.artist}</b> ${[c.album.year || '', c.album.genre].filter(Boolean).join(', ')}` : summary(c.list)}</p>
      ${c.list.map((t, i) => html`<div class="sg" data-i="${c.from + i}"><i>${c.album ? t.no || '' : ''}</i><b>${t.title}</b><span>${c.album && (numbers || t.artist === c.album.artist) ? value(t, numbers ? lib.sort.k : 'plays') : t.artist}</span>${art > 140 && marks(t)}<span class="n">${time(t.duration)}</span><button class="plus" tabindex="-1" aria-label="Play ${t.title} next" title="Play next">${icon.add}</button></div>`)}</div></section>`
    $('.cv', e).onclick = () => player.play(lib.items, c.from)
    onMenu($('.cv', e), () => (c.album ? albumMenu(c.album) : groupMenu(c.name, c.list)))
    if (c.album) { const v = c.album; means($('.cv', e), () => ({ is: 'album', v })) }
    $$('.sg', e).forEach((r, i) => means(r, () => ({ is: 'song', v: c.list[i] })))
    page.append(e)
    return e
  }
  const paint = () => {
    const y = read.scrollTop, H = read.clientHeight, shown = (c: Chapter) => c.y + c.h >= y - 60 && c.y <= y + H + 60
    let more = false
    for (const [c, n] of live) if (!shown(c)) { n.remove(); live.delete(c) }
    for (const c of chapters) { if (c.y > y + H + 60) break; if (!live.has(c) && shown(c)) { live.set(c, build(c)); more = true } }
    if (more) mark()
  }
  const go = (i: number, middle = false) => { const c = chapters.findLast((x) => x.from <= i); if (c) read.scrollTop = c.y + (middle ? Math.max(-10, (i - c.from) * ROW - read.clientHeight * 0.4) : -10); paint() }

  const fresh = () => {
    const whole = !!lib.ordered || ['album', 'artist', 'genre', 'year', 'added'].includes(lib.sort.k), w = box.offsetWidth
    const slight = w < 440
    art = slight ? 60 : w < 480 ? 96 : w < 700 ? 140 : 200; head = slight ? 72 : 58
    box.classList.toggle('slight', slight)
    box.style.setProperty('--at-art', `${art}px`)
    box.classList.toggle('starry', art > 140)
    chapters = []; sel = -1
    lib.items.forEach((t, i) => {
      const key = whole ? t.album : lib.sort.bin(t), c = chapters.at(-1)
      // A chapter of thousands would be built all at once, so long ones carry on in another.
      if (c && c.key === key && (whole || c.list.length < MOST)) c.list.push(t)
      else chapters.push({ key, from: i, list: [t], album: whole ? t.album : null, name: whole ? t.album.title : (lib.sort.full?.(key as string) ?? String(key)), y: 0, h: 0 })
    })
    let y = 10
    for (const c of chapters) { c.y = y; c.h = Math.max(art, head + c.list.length * ROW) + 26; y += c.h }
    page.style.height = `${y}px`
    live.clear()
    page.replaceChildren()
    if (!chapters.length) page.append(el`<p class="none">Nothing matches. Clear the search or a pick.</p>`)
    by.replaceChildren(...COLUMNS.map((c) => { const on = lib.sort === c && !lib.ordered, b = el`<button aria-pressed="${String(on)}">${c.name}${on && (lib.down ? ' ↓' : ' ↑')}</button>`; b.onclick = () => lib.order(c.k); return b }))
    const marks = lib.bins.filter((b, i) => b.text !== lib.bins[i - 1]?.text), step = Math.ceil(marks.length / Math.max(4, Math.floor(rail.clientHeight / 19)))
    rail.replaceChildren(...marks.filter((_, i) => i % step === 0).map((b) => { const e = el`<button title="${b.full}">${b.text.slice(0, 4)}</button>`; e.onclick = () => go(b.i); return e }))
    go(Math.max(0, lib.at(player.mine)), true)
  }
  page.onclick = (e) => {
    const t = e.target as Element, s = t.closest<HTMLElement>('.sg')
    if (!s) return
    const i = Number(s.dataset.i)
    if (marked(e, lib.items[i])) return
    sel = i
    if (t.closest('.plus')) { const l = amongPicked(lib.items[sel]); player.nextUp(...(l.length ? l : [lib.items[sel]])) } else if (!picking(e, sel)) tap(e, lib.items, sel)
    mark()
  }
  onMenu(read, (e) => {
    const s = (e.target as Element).closest<HTMLElement>('.sg')
    if (s) sel = Number(s.dataset.i)
    const i = sel, t = lib.items[i]
    if (!t || (!s && e.button === 2)) return null
    if (!isPicked(t)) unpick()
    mark()
    return { ...trackMenu(t, () => player.play(lib.items, i), i), by: $(`[data-i="${i}"]`, page) }
  })
  read.addEventListener('scroll', paint, { passive: true })
  read.onkeydown = (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (e.ctrlKey && e.code === 'KeyA' && lib.items.length) { pickAll(); return e.preventDefault() }
    if (e.key === 'Escape' && pickedSongs().length) { unpick(); return e.preventDefault() }
    if (e.ctrlKey || e.altKey || (e.shiftKey && !d)) return
    if (d) { const was = Math.max(0, sel < 0 ? lib.at(player.mine) : sel); if (e.shiftKey && !pickedSongs().length) pickFrom(was); sel = clamp(was + d, 0, lib.items.length - 1); if (e.shiftKey) pickTo(sel); else unpick(); const n = $(`[data-i="${sel}"]`, page); if (n) n.scrollIntoView({ block: 'nearest' }); else go(sel, true); paint(); mark() } else if (e.key === 'Enter' && lib.items[sel]) { const l = amongPicked(lib.items[sel]); if (l.length) player.play(l); else act(lib.items, sel) }
    else return
    e.preventDefault()
  }
  return { fresh, size: fresh, track: mark, marks() { live.clear(); page.replaceChildren(); paint(); mark() } }
}
