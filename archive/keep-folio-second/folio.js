// Folio: the booklet and the browser in one. Chapters with big covers, trays of genres, artists and albums that open
// above them, and a plain table one press away. Run the mouse across a cover to flick through its songs, along the letters
// to see what's there, or over a genre to light up where it is. Drag songs or whole albums into the queue.
import { albums, clamp, COLS, el, genres, icon, keys, library, long, nextUp, player, playing, songTable, time, total, value } from './depth.js'
import { stage } from './lum.js'
import './folio.css'

const TOP = 64
export default async function (root) {
  const lib = await library(), mid = stage(root, 'loft'), pick = { genre: '', artist: '', album: '' }
  mid.append(el('<header class="top9"><input type="search" placeholder="Search" aria-label="Search songs"><button class="tog" aria-expanded="false">Browse</button><div class="chips"></div><button class="tog up9" aria-expanded="false">Up next</button><div class="mode" role="group" aria-label="View"><button data-v="book" aria-pressed="true">Booklet</button><button data-v="table" aria-pressed="false">Table</button></div></header>'),
    el(`<div class="trays9" hidden>${['Genres', 'Artists', 'Albums'].map((n) => `<section aria-label="${n}"><h2>${n}</h2><div class="lot"></div></section>`).join('')}</div>`),
    el('<div class="rest9"><div class="view9"></div><aside class="next9" aria-label="Up next" hidden><header><h2>Up next</h2><span></span></header><div class="q9" tabindex="0"></div></aside></div>'))
  mid.querySelector('.view9').append(el('<div class="words9" role="group" aria-label="Sort by"></div>'), el('<div class="book"><div class="read" tabindex="0" aria-label="Songs"><div class="page"></div></div><div class="rail" role="group" aria-label="Jump to"></div><div class="spot9 lit" hidden></div></div>'), songTable(lib, { h: 36, pick: (w) => (w > 1050 ? ['title', 'artist', 'album', 'genre', 'year', 'bpm', 'plays', 'length'] : w > 700 ? ['title', 'artist', 'album', 'year', 'bpm', 'length'] : w > 480 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) }))
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], read = $('.read'), page = $('.page'), rail = $('.rail'), by = $('.words9'), trays = $('.trays9'), tog = $('.tog'), lots = $$('.lot'), live = new Map(); const side = $('.next9'), up = $('.up9'), q9 = $('.q9'), spot = $('.spot9'); let chap = [], C = 200, per = 1, sel = -1, ROW = 33, GAP = 34, over = null
  $('.table').hidden = true

  // The booklet
  const make = () => {
    const slim = !trays.hidden || !side.hidden; ROW = trays.hidden ? 33 : 28; GAP = trays.hidden ? 34 : 22; const whole = ['album', 'artist', 'genre', 'year'].includes(lib.sort.k), w = root.clientWidth, start = new Map(lib.bins.map((b) => [b.i, b.full])); chap = []
    lib.items.forEach((t, i) => { const k = whole ? t.album : lib.sort.bin(t), c = chap.at(-1); if (c?.k === k) c.list.push(t); else chap.push({ k, from: i, list: [t], album: whole && t.album, name: whole ? t.album.title : start.get(i) ?? '' }) })
    C = w < 600 ? 104 : w > 1050 ? (trays.hidden ? 270 : 206) : slim ? (whole || side.hidden ? 172 : 104) : 236; per = w > 1050 ? 2 : 1; let y = 10; for (const c of chap) { c.lines = Math.ceil(c.list.length / per); c.y = y; c.h = Math.max(C, TOP + c.lines * ROW) + GAP; y += c.h } page.style.height = `${y}px`; root.style.setProperty('--C', `${C}px`); root.style.setProperty('--per', per); root.classList.toggle('tight9', !side.hidden && w <= 1050)
    live.clear(); page.replaceChildren(); if (!chap.length) page.append(el('<p class="none">Nothing matches. Clear the search or a filter.</p>')); paint()
    by.innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${lib.sort === c}">${c.name}${lib.sort === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of by.children) b.onclick = () => lib.order(b.dataset.k)
    let said; const marks = lib.bins.filter((b) => { const s = b.text !== said; said = b.text; return s }); spots = marks; const step = Math.ceil(marks.length / 24); rail.replaceChildren(...marks.filter((_, i) => i % step === 0).map((b) => { const e = el(`<button data-i="${b.i}" aria-label="${b.full}">${b.text.slice(0, 5)}</button>`); e.onclick = () => go(b.i); e.onpointerenter = () => look(b, e); return e })); shine()
  }
  // Point at a letter to see what's there before you go
  let spots = []; const look = (b, e) => { const to = spots[spots.indexOf(b) + 1]?.i ?? lib.items.length, l = lib.items.slice(b.i, to), a = [...new Set(l.map((t) => t.album))]; spot.innerHTML = `<b>${b.full}</b><span>${l.length} song${l.length > 1 ? 's' : ''}</span><div>${a.slice(0, 6).map((x) => `<img alt="" src="${x.coverUrl}">`).join('')}</div><p>${a.slice(0, 3).map((x) => x.title).join(', ')}${a.length > 3 ? `, ${a.length - 3} more` : ''}</p>`; spot.hidden = false; const r = e.getBoundingClientRect(), k = rail.getBoundingClientRect(); spot.style.top = `${clamp(r.top + r.height / 2 - k.top - spot.offsetHeight / 2, 4, k.height - spot.offsetHeight - 4)}px` }; rail.onpointerleave = () => (spot.hidden = true)
  // Point at a genre or artist and everything of theirs lights up: chapters, covers, and the letters where they are
  const shine = () => { root.classList.toggle('dim9', !!over); const is = (t) => t.album[over[0]] === over[1]; for (const [c, e] of live) e.classList.toggle('hit', !!over && c.list.some(is)); for (const b of lots[2].children) b.classList.toggle('hit', !!over && albums.find((a) => a.id === b.dataset.a)[over[0]] === over[1]); rail.childNodes.forEach((e, i, l) => { const n = +e.dataset.i, m = +(l[i + 1]?.dataset.i ?? lib.items.length); e.classList.toggle('hit', !!over && lib.items.slice(n, m).some(is)) }) }
  const go = (i, third) => { const c = chap.findLast((x) => x.from <= i); if (!c) return; read.scrollTop = c.y + (third ? Math.max(-10, ((i - c.from) % c.lines) * ROW - read.clientHeight * 0.4) : -10); paint() }
  const chapter = (c) => {
    const covers = [...new Set(c.list.map((t) => t.album))].slice(0, 4), e = el(`<section class="chap" style="top:${c.y}px;height:${c.h - GAP}px"><button class="sleeve ${covers.length > 1 ? 'four' : ''}" aria-label="Play ${c.name}">${covers.map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}<i class="cuts">${c.list.length < 40 ? c.list.map(() => '<i></i>').join('') : ''}</i><span class="tell"></span></button><div class="text"><h2>${c.name}${!c.album && lib.sort.k === 'bpm' ? ' bpm' : ''}</h2><p>${c.album ? `<b>${c.album.artist}</b> ${c.album.year}, ${c.album.genre}, ${c.album.format}` : `${c.list.length} songs, ${long(total(c.list))}`}</p><div class="set ${c.album ? 'one' : ''}" style="grid-template-rows:repeat(${c.lines},${ROW}px)">${c.list.map((t, i) => `<div class="song9" data-i="${c.from + i}"><i>${c.album ? t.no : ''}</i><b>${t.title}</b><span class="who">${c.album ? '' : t.artist}</span><span class="v">${['bpm', 'plays'].includes(lib.sort.k) ? value(t, lib.sort.k) : `${t.bpm} bpm`}</span><span>${time(t.duration)}</span><button class="plus" tabindex="-1" aria-label="Play ${t.title} next" title="Play next">${icon.add}</button></div>`).join('')}</div></div></section>`)
    // Across the cover is across the album: where the pointer is picks the song, a click plays it
    const s = e.querySelector('.sleeve'), tell = s.querySelector('.tell'), cuts = s.querySelector('.cuts').children, songs = e.querySelectorAll('.song9'); let k = -1
    const flick = (n) => { if (n === k) return; for (const l of [songs, cuts]) { l[k]?.classList.remove('peek'); l[n]?.classList.add('peek') } k = n; tell.textContent = c.list[n] ? `${c.album ? `${c.list[n].no}. ` : ''}${c.list[n].title}` : '' }
    s.onpointermove = (x) => { const b = s.getBoundingClientRect(); flick(clamp(Math.floor(((x.clientX - b.left) / b.width) * c.list.length), 0, c.list.length - 1)) }; s.onpointerleave = () => flick(-1); s.onclick = () => player.play(lib.items, c.from + Math.max(0, k)); page.append(e); return e
  }
  const paint = () => { const y = read.scrollTop, H = read.clientHeight, near = (c) => c.y + c.h >= y - 80 && c.y <= y + H + 80; for (const [c, e] of live) if (!near(c)) { e.remove(); live.delete(c) } let add; for (const c of chap) if (near(c) && !live.has(c)) { live.set(c, chapter(c)); add = 1 } if (add) { mark(); if (over) shine() } }
  const mark = () => { for (const n of page.querySelectorAll('.song9')) { const i = +n.dataset.i; n.classList.toggle('on', lib.items[i] === player.track); n.classList.toggle('at', i === sel) } }
  page.onclick = (e) => { const s = e.target.closest('.song9'); if (!s) return; sel = +s.dataset.i; if (e.target.closest('.plus')) nextUp(lib.items[sel]); else player.play(lib.items, sel); mark() }
  read.addEventListener('scroll', paint, { passive: true }); read.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { sel = clamp((sel < 0 ? lib.at(player.track) : sel) + d, 0, lib.items.length - 1); const n = page.querySelector(`[data-i="${sel}"]`); n ? n.scrollIntoView({ block: 'nearest' }) : go(sel, true); paint(); mark() } else if (e.key === 'Enter' && lib.items[sel]) player.play(lib.items, sel); else return; e.preventDefault() }

  // The trays
  const count = (l) => l.reduce((s, a) => s + a.tracks.length, 0), ok = (a, skip) => (skip === 'genre' || !pick.genre || a.genre === pick.genre) && (skip === 'artist' || !pick.artist || a.artist === pick.artist)
  const set = (k, v) => { pick[k] = pick[k] === v ? '' : v; if (k !== 'album') pick.album = ''; if (k === 'genre' && pick.artist && !albums.some((a) => ok(a))) pick.artist = ''; sync() }
  const bars = (box, k, names, pool) => { const n = names.map((x) => count(pool.filter((a) => a[k] === x))), most = Math.max(...n), y = box.scrollTop; box.replaceChildren(...names.map((x, i) => { const b = el(`<button class="line9" aria-pressed="${pick[k] === x}" style="--n:${n[i] / most}"><b>${x}</b><span>${n[i]}</span></button>`); b.onclick = () => set(k, x); b.onpointerenter = () => { over = [k, x]; shine() }; b.onpointerleave = () => { over = null; shine() }; return b })); box.scrollTop = y }
  const sync = () => {
    const pool = albums.filter((a) => ok(a, 'artist')); bars(lots[0], 'genre', genres, albums.filter((a) => ok(a, 'genre'))); bars(lots[1], 'artist', [...new Set(pool.map((a) => a.artist))].sort(), pool)
    lots[2].replaceChildren(...albums.filter((a) => ok(a)).map((a) => { const b = el(`<button class="alb9" data-a="${a.id}" aria-pressed="${pick.album === a.id}" title="${a.title}, ${a.artist}, ${a.year}"><img alt="" src="${a.coverUrl}"><b>${a.title}</b></button>`); b.onclick = () => set('album', a.id); return b }))
    $('.chips').replaceChildren(...Object.entries(pick).filter(([, v]) => v).map(([k, v]) => { const n = k === 'album' ? albums.find((a) => a.id === v).title : v, b = el(`<button aria-label="Remove ${n}">${n}${icon.close}</button>`); b.onclick = () => set(k, v); return b }))
    lib.tests.clear(); if (pick.genre || pick.artist) lib.tests.set('who', (t) => ok(t.album)); if (pick.album) lib.tests.set('album', (t) => t.album.id === pick.album); lib.build()
  }
  const open = (v = trays.hidden) => { trays.hidden = !v; tog.ariaExpanded = v; relay() }; tog.onclick = () => open()
  for (const b of $$('[data-v]')) b.onclick = () => { for (const x of $$('[data-v]')) x.ariaPressed = x === b; const t = b.dataset.v === 'table'; root.classList.toggle('flat9', t); $('.table').hidden = !t; $('.book').hidden = by.hidden = t; if (!t) { make(); go(Math.max(0, lib.at(player.track)), true) } }
  lots[2].addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { lots[2].scrollLeft += e.deltaY; e.preventDefault() } }, { passive: false })

  // The queue. Click to skip to a song, drag to reorder, or drop songs and albums in from the booklet
  let drawn = ''; const queue = (force) => {
    const l = player.queue, n = player.i + 1, key = `${n}:${l.length}:${l.slice(n, n + 60).map((t) => t.id)}`; if (!force && key === drawn) return; drawn = key; const left = l.slice(n); up.textContent = 'Up next'; $('.next9 header span').textContent = left.length ? `${left.length} song${left.length > 1 ? 's' : ''}, ${long(total(left))}` : ''; if (side.hidden) return
    const y = q9.scrollTop; q9.innerHTML = left.slice(0, 60).map((t, i) => `<div class="qs9" data-q="${n + i}"><img alt="" src="${t.album.coverUrl}"><span><b>${t.title}</b>${t.artist}</span><button aria-label="Remove ${t.title}" title="Remove">${icon.close}</button></div>`).join('') + (left.length > 60 ? `<p>and ${left.length - 60} more</p>` : left.length ? '' : '<p>Nothing queued. Drag songs or covers here.</p>'); q9.scrollTop = y }
  q9.onclick = (e) => { const s = e.target.closest('.qs9'); if (!s) return; const i = +s.dataset.q; if (e.target.closest('button')) player.queue.splice(i, 1); else { player.i = i; player.t = 0; player.on = true } player.tell() }
  const sideOpen = (v = side.hidden) => { side.hidden = !v; up.ariaExpanded = v; queue(true) }; up.onclick = () => sideOpen(); player.subs.add(() => queue())

  // Dragging: a small chip of light follows the pointer, and a line shows where the songs will land
  const carry = el('<div class="carry9 lit" hidden><img alt=""><b></b><span></span></div>'), line = el('<i class="drop9"></i>'); mid.parentNode.append(carry); root.addEventListener('dragstart', (e) => e.preventDefault())
  mid.addEventListener('pointerdown', (e) => {
    if (e.button || e.pointerType !== 'mouse' || e.target.closest('.plus, .qs9 button')) return; const song = e.target.closest('.song9'), art = e.target.closest('.sleeve'), row = e.target.closest('.qs9'); if (!song && !art && !row) return
    const from = row ? +row.dataset.q : -1, list = row ? [player.queue[from]] : song ? [lib.items[+song.dataset.i]] : chap.find((c) => live.get(c)?.contains(art)).list, was = !side.hidden; let on = false, to = -1
    const move = (m) => {
      if (!on) { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 7) return; on = true; if (!was) sideOpen(true); carry.hidden = false; carry.firstChild.src = list[0].album.coverUrl; carry.children[1].textContent = list.length > 1 ? list[0].album.title : list[0].title; carry.lastChild.textContent = list.length > 1 ? `${list.length} songs` : list[0].artist; root.classList.add('drag9') }
      const b = mid.parentNode.getBoundingClientRect(); carry.style.transform = `translate(${m.clientX - b.left + 12}px,${m.clientY - b.top + 10}px)`; const s = side.getBoundingClientRect(); to = -1; line.remove(); if (m.clientX < s.left || m.clientX > s.right || m.clientY < s.top || m.clientY > s.bottom) return
      const rows = [...q9.querySelectorAll('.qs9')], at = rows.find((r) => { const k = r.getBoundingClientRect(); return m.clientY < k.top + k.height / 2 }); to = at ? +at.dataset.q : player.i + 1 + rows.length; at ? at.before(line) : rows.length ? rows.at(-1).after(line) : q9.prepend(line)
    }
    const end = (m) => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (!on) return; line.remove(); carry.hidden = true; root.classList.remove('drag9'); const eat = (c) => { c.stopPropagation(); c.preventDefault() }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 0)
      if (m.type === 'pointerup' && to > 0) { if (from >= 0) { player.queue.splice(from, 1); if (from < to) to-- } player.queue.splice(to, 0, ...list); player.tell() } else if (!was) sideOpen(false) }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  })
  const find = $('[type=search]'); find.oninput = () => { lib.find(find.value); read.scrollTop = 0; paint() }
  const relay = () => { const y = read.scrollTop + 40, c = chap.find((x) => x.y + x.h > y); make(); if (c) go(c.from) }
  const fresh = () => { sel = -1; make(); go(Math.max(0, lib.at(player.track)), true) }; lib.subs.add(fresh); let was = 0; new ResizeObserver(() => { if (read.clientWidth && was !== read.clientWidth) { const first = !was; was = read.clientWidth; first ? fresh() : relay() } else paint() }).observe(read); sync(); playing(root, mark); keys(root, (e) => (e.key === 'b' ? (open(), true) : e.key === 'q' && (sideOpen(), true)))
}
