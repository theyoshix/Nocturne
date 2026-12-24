// Tablet, booklet: the songs are laid out like a record's sleeve notes. Every album (or letter, tempo and so on) is a
// chapter: its cover is set inside the glass and stays beside its songs while you read through them.
import { block, clamp, COLS, el, icon, keys, library, long, nextUp, player, playing, strip, pose, time, total, value } from './depth.js'
import './booklet.css'

const ROW = 34, TOP = 66, GAP = 30
export default async function (root) {
  const lib = await library(), { world, face } = block(root, 'loft', 130)
  face.append(el(`<header class="bar4"><input type="search" placeholder="Search" aria-label="Search songs"><div class="by4" role="group" aria-label="Sort by"></div></header>`), el('<div class="read" tabindex="0" aria-label="Songs"><div class="page"></div></div>'), el('<div class="rail" role="group" aria-label="Jump to"></div>'), strip())
  world.insertBefore(el('<div class="sunk"><div class="slide"></div></div>'), face)
  const $ = (q) => root.querySelector(q), read = $('.read'), page = $('.page'), slide = $('.slide'), rail = $('.rail'), by = $('.by4'), live = new Map()
  let chap = [], C = 200, per = 1
  const make = () => {
    const whole = ['album', 'artist', 'genre', 'year'].includes(lib.sort.k); chap = []
    lib.items.forEach((t, i) => { const k = whole ? t.album : lib.sort.bin(t), c = chap.at(-1); if (c?.k === k) c.list.push(t); else chap.push({ k, from: i, list: [t], album: whole && t.album, name: whole ? t.album.title : lib.bins.find((b) => b.i === i)?.full ?? '' }) })
    C = root.clientWidth < 600 ? 92 : root.clientWidth > 1050 ? 236 : 210; per = root.clientWidth > 1050 ? 2 : 1; let y = 12; for (const c of chap) { c.lines = Math.ceil(c.list.length / per); c.y = y; c.h = Math.max(C + 4, TOP + c.lines * ROW) + GAP; y += c.h } page.style.height = `${y}px`; root.style.setProperty('--C', `${C}px`); page.style.setProperty('--per', per)
    live.clear(); page.replaceChildren(); slide.replaceChildren(); if (!chap.length) page.append(el('<p class="none">Nothing matches. Clear the search.</p>')); paint()
    by.innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${lib.sort === c}">${c.name}${lib.sort === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of by.children) b.onclick = () => lib.order(b.dataset.k)
    let said; const marks = lib.bins.filter((b) => { const s = b.text !== said; said = b.text; return s }), step = Math.ceil(marks.length / 26); rail.replaceChildren(...marks.filter((_, i) => i % step === 0).map((b) => { const e = el(`<button title="${b.full}">${b.text.slice(0, 5)}</button>`); e.onclick = () => go(b.i); return e }))
  }
  const go = (i, third) => { const c = chap.findLast((x) => x.from <= i); if (!c) return; read.scrollTop = c.y + (third ? clamp(Math.floor((i - c.from) % c.lines) * ROW - read.clientHeight * 0.4, -12, 1e9) : -12); paint() }
  const chapter = (c) => {
    const e = el(`<section class="chap" style="top:${c.y}px;height:${c.h - GAP}px"><h2>${c.name}</h2><p>${c.album ? `<b>${c.album.artist}</b> ${c.album.year}, ${c.album.genre}, ${c.album.format}` : `${c.list.length} songs, ${long(total(c.list))}`}</p><div class="set" style="grid-template-rows:repeat(${c.lines},${ROW}px)">${c.list.map((t, i) => `<div class="song4" data-i="${c.from + i}"><i>${c.album ? t.no : ''}</i><b>${t.title}</b><span class="who">${c.album ? '' : t.artist}</span><span>${['bpm', 'plays'].includes(lib.sort.k) ? value(t, lib.sort.k) : `${t.bpm} bpm`}</span><span>${time(t.duration)}</span><button class="plus" tabindex="-1" aria-label="Play ${t.title} next" title="Play next">${icon.add}</button></div>`).join('')}</div></section>`)
    const covers = [...new Set(c.list.map((t) => t.album))].slice(0, 4), art = el(`<button class="sleeve ${covers.length > 1 ? 'four' : ''}" style="width:${C}px;height:${C}px" aria-label="Play ${c.name}">${covers.map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}</button>`); art.onclick = () => player.play(lib.items, c.from); page.append(e); slide.append(art); return { e, art }
  }
  const paint = () => {
    const y = read.scrollTop, H = read.clientHeight; for (const [c, n] of live) if (c.y + c.h < y - 80 || c.y > y + H + 80) { n.e.remove(); n.art.remove(); live.delete(c) }
    for (const c of chap) if (c.y + c.h >= y - 80 && c.y <= y + H + 80) { if (!live.has(c)) { live.set(c, chapter(c)); mark() } live.get(c).art.style.transform = `translateY(${(clamp(y + 12, c.y, c.y + c.h - GAP - C) - y).toFixed(1)}px)` }
  }
  let sel = -1; const mark = () => { for (const n of page.querySelectorAll('.song4')) { const i = +n.dataset.i; n.classList.toggle('on', lib.items[i] === player.track); n.classList.toggle('at', i === sel) } }
  page.onclick = (e) => { const s = e.target.closest('.song4'); if (!s) return; const i = +s.dataset.i; sel = i; if (e.target.closest('.plus')) nextUp(lib.items[i]); else player.play(lib.items, i); mark() }
  read.addEventListener('scroll', paint, { passive: true }); read.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { sel = clamp((sel < 0 ? lib.at(player.track) : sel) + d, 0, lib.items.length - 1); const n = page.querySelector(`[data-i="${sel}"]`); n ? n.scrollIntoView({ block: 'nearest' }) : go(sel, true); paint(); mark() } else if (e.key === 'Enter' && lib.items[sel]) player.play(lib.items, sel); else return; e.preventDefault() }
  root.addEventListener('wheel', (e) => { if (!e.target.closest('.read, .by4')) read.scrollTop += e.deltaY }, { passive: true })
  const find = $('[type=search]'); find.oninput = () => { lib.find(find.value); read.scrollTop = 0; paint() }
  const fresh = () => { sel = -1; make(); go(Math.max(0, lib.at(player.track)), true) }; lib.subs.add(fresh); new ResizeObserver(fresh).observe(read); playing(root, mark); pose(world, 2, root.clientWidth < 600 ? -2 : -5); keys(root)
}
