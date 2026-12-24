// Folio: the booklet and the browser in one. Chapters with big covers, trays of genres, artists and albums that open
// above them, and a plain table one press away. Run the mouse across a cover to flick through its songs.
import { albums, clamp, COLS, el, genres, icon, keys, library, long, nextUp, player, playing, songTable, time, total, value } from './depth.js'
import { stage } from './lum.js'
import './folio.css'

const ROW = 33, TOP = 64, GAP = 34
export default async function (root) {
  const lib = await library(), mid = stage(root, 'loft'), pick = { genre: '', artist: '', album: '' }
  mid.append(el('<header class="top9"><input type="search" placeholder="Search" aria-label="Search songs"><button class="tog" aria-expanded="false">Browse</button><div class="chips"></div><div class="mode" role="group" aria-label="View"><button data-v="book" aria-pressed="true">Booklet</button><button data-v="table" aria-pressed="false">Table</button></div></header>'),
    el(`<div class="trays9" hidden>${['Genres', 'Artists', 'Albums'].map((n) => `<section aria-label="${n}"><h2>${n}</h2><div class="lot"></div></section>`).join('')}</div>`), el('<div class="words9" role="group" aria-label="Sort by"></div>'),
    el('<div class="book"><div class="read" tabindex="0" aria-label="Songs"><div class="page"></div></div><div class="rail" role="group" aria-label="Jump to"></div></div>'), songTable(lib, { h: 36, pick: (w) => (w > 1050 ? ['title', 'artist', 'album', 'genre', 'year', 'bpm', 'plays', 'length'] : w > 700 ? ['title', 'artist', 'album', 'year', 'bpm', 'length'] : w > 480 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) }))
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], read = $('.read'), page = $('.page'), rail = $('.rail'), by = $('.words9'), trays = $('.trays9'), tog = $('.tog'), lots = $$('.lot'), live = new Map(); let chap = [], C = 200, per = 1, sel = -1
  $('.table').hidden = true

  // The booklet
  const make = () => {
    const whole = ['album', 'artist', 'genre', 'year'].includes(lib.sort.k), w = root.clientWidth, start = new Map(lib.bins.map((b) => [b.i, b.full])); chap = []
    lib.items.forEach((t, i) => { const k = whole ? t.album : lib.sort.bin(t), c = chap.at(-1); if (c?.k === k) c.list.push(t); else chap.push({ k, from: i, list: [t], album: whole && t.album, name: whole ? t.album.title : start.get(i) ?? '' }) })
    C = w < 600 ? 104 : w > 1050 ? 270 : 236; per = w > 1050 ? 2 : 1; let y = 10; for (const c of chap) { c.lines = Math.ceil(c.list.length / per); c.y = y; c.h = Math.max(C, TOP + c.lines * ROW) + GAP; y += c.h } page.style.height = `${y}px`; root.style.setProperty('--C', `${C}px`); root.style.setProperty('--per', per)
    live.clear(); page.replaceChildren(); if (!chap.length) page.append(el('<p class="none">Nothing matches. Clear the search or a filter.</p>')); paint()
    by.innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${lib.sort === c}">${c.name}${lib.sort === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of by.children) b.onclick = () => lib.order(b.dataset.k)
    let said; const marks = lib.bins.filter((b) => { const s = b.text !== said; said = b.text; return s }), step = Math.ceil(marks.length / 24); rail.replaceChildren(...marks.filter((_, i) => i % step === 0).map((b) => { const e = el(`<button title="${b.full}">${b.text.slice(0, 5)}</button>`); e.onclick = () => go(b.i); return e }))
  }
  const go = (i, third) => { const c = chap.findLast((x) => x.from <= i); if (!c) return; read.scrollTop = c.y + (third ? Math.max(-10, ((i - c.from) % c.lines) * ROW - read.clientHeight * 0.4) : -10); paint() }
  const chapter = (c) => {
    const covers = [...new Set(c.list.map((t) => t.album))].slice(0, 4), e = el(`<section class="chap" style="top:${c.y}px;height:${c.h - GAP}px"><button class="sleeve ${covers.length > 1 ? 'four' : ''}" aria-label="Play ${c.name}">${covers.map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}<i class="cuts">${c.list.length < 40 ? c.list.map(() => '<i></i>').join('') : ''}</i><span class="tell"></span></button><div class="text"><h2>${c.name}</h2><p>${c.album ? `<b>${c.album.artist}</b> ${c.album.year}, ${c.album.genre}, ${c.album.format}` : `${c.list.length} songs, ${long(total(c.list))}`}</p><div class="set" style="grid-template-rows:repeat(${c.lines},${ROW}px)">${c.list.map((t, i) => `<div class="song9" data-i="${c.from + i}"><i>${c.album ? t.no : ''}</i><b>${t.title}</b><span class="who">${c.album ? '' : t.artist}</span><span class="v">${['bpm', 'plays'].includes(lib.sort.k) ? value(t, lib.sort.k) : `${t.bpm} bpm`}</span><span>${time(t.duration)}</span><button class="plus" tabindex="-1" aria-label="Play ${t.title} next" title="Play next">${icon.add}</button></div>`).join('')}</div></div></section>`)
    // Across the cover is across the album: where the pointer is picks the song, a click plays it
    const s = e.querySelector('.sleeve'), tell = s.querySelector('.tell'), cuts = s.querySelector('.cuts').children, songs = e.querySelectorAll('.song9'); let k = -1
    const flick = (n) => { if (n === k) return; for (const l of [songs, cuts]) { l[k]?.classList.remove('peek'); l[n]?.classList.add('peek') } k = n; tell.textContent = c.list[n] ? `${c.album ? `${c.list[n].no}. ` : ''}${c.list[n].title}` : '' }
    s.onpointermove = (x) => { const b = s.getBoundingClientRect(); flick(clamp(Math.floor(((x.clientX - b.left) / b.width) * c.list.length), 0, c.list.length - 1)) }; s.onpointerleave = () => flick(-1); s.onclick = () => player.play(lib.items, c.from + Math.max(0, k)); page.append(e); return e
  }
  const paint = () => { const y = read.scrollTop, H = read.clientHeight, near = (c) => c.y + c.h >= y - 80 && c.y <= y + H + 80; for (const [c, e] of live) if (!near(c)) { e.remove(); live.delete(c) } let add; for (const c of chap) if (near(c) && !live.has(c)) { live.set(c, chapter(c)); add = 1 } if (add) mark() }
  const mark = () => { for (const n of page.querySelectorAll('.song9')) { const i = +n.dataset.i; n.classList.toggle('on', lib.items[i] === player.track); n.classList.toggle('at', i === sel) } }
  page.onclick = (e) => { const s = e.target.closest('.song9'); if (!s) return; sel = +s.dataset.i; if (e.target.closest('.plus')) nextUp(lib.items[sel]); else player.play(lib.items, sel); mark() }
  read.addEventListener('scroll', paint, { passive: true }); read.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { sel = clamp((sel < 0 ? lib.at(player.track) : sel) + d, 0, lib.items.length - 1); const n = page.querySelector(`[data-i="${sel}"]`); n ? n.scrollIntoView({ block: 'nearest' }) : go(sel, true); paint(); mark() } else if (e.key === 'Enter' && lib.items[sel]) player.play(lib.items, sel); else return; e.preventDefault() }

  // The trays
  const count = (l) => l.reduce((s, a) => s + a.tracks.length, 0), ok = (a, skip) => (skip === 'genre' || !pick.genre || a.genre === pick.genre) && (skip === 'artist' || !pick.artist || a.artist === pick.artist)
  const set = (k, v) => { pick[k] = pick[k] === v ? '' : v; if (k !== 'album') pick.album = ''; if (k === 'genre' && pick.artist && !albums.some((a) => ok(a))) pick.artist = ''; sync() }
  const bars = (box, k, names, pool) => { const n = names.map((x) => count(pool.filter((a) => a[k] === x))), most = Math.max(...n), y = box.scrollTop; box.replaceChildren(...names.map((x, i) => { const b = el(`<button class="line9" aria-pressed="${pick[k] === x}" style="--n:${n[i] / most}"><b>${x}</b><span>${n[i]}</span></button>`); b.onclick = () => set(k, x); return b })); box.scrollTop = y }
  const sync = () => {
    const pool = albums.filter((a) => ok(a, 'artist')); bars(lots[0], 'genre', genres, albums.filter((a) => ok(a, 'genre'))); bars(lots[1], 'artist', [...new Set(pool.map((a) => a.artist))].sort(), pool)
    lots[2].replaceChildren(...albums.filter((a) => ok(a)).map((a) => { const b = el(`<button class="alb9" aria-pressed="${pick.album === a.id}" title="${a.title}, ${a.artist}, ${a.year}"><img alt="" src="${a.coverUrl}"><b>${a.title}</b></button>`); b.onclick = () => set('album', a.id); return b }))
    $('.chips').replaceChildren(...Object.entries(pick).filter(([, v]) => v).map(([k, v]) => { const n = k === 'album' ? albums.find((a) => a.id === v).title : v, b = el(`<button aria-label="Remove ${n}">${n}${icon.close}</button>`); b.onclick = () => set(k, v); return b }))
    lib.tests.clear(); if (pick.genre || pick.artist) lib.tests.set('who', (t) => ok(t.album)); if (pick.album) lib.tests.set('album', (t) => t.album.id === pick.album); lib.build()
  }
  const open = (v = trays.hidden) => { trays.hidden = !v; tog.ariaExpanded = v }; tog.onclick = () => open()
  for (const b of $$('[data-v]')) b.onclick = () => { for (const x of $$('[data-v]')) x.ariaPressed = x === b; const t = b.dataset.v === 'table'; $('.table').hidden = !t; $('.book').hidden = by.hidden = t; if (!t) { make(); go(Math.max(0, lib.at(player.track)), true) } }
  const find = $('[type=search]'); find.oninput = () => { lib.find(find.value); read.scrollTop = 0; paint() }
  const fresh = () => { sel = -1; make(); go(Math.max(0, lib.at(player.track)), true) }; lib.subs.add(fresh); let was = 0; new ResizeObserver(() => { if (read.clientWidth && was !== read.clientWidth) { was = read.clientWidth; fresh() } else paint() }).observe(read); sync(); playing(root, mark); keys(root, (e) => e.key === 'b' && (open(), true))
}
