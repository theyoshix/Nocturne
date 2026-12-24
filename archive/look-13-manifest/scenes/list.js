// Manifest. Starts from the songs: one long list you can sort, search, filter and read. Whatever you sort by turns into a map
// above the list (years, letters, tempos) and you click it to jump. The colour comes from the cover that's playing.
import './list.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), hex = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`
const lum = (c) => { const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
/** A cover's strongest colour, lifted until dark text on it is easy to read. */
const inkOf = (a) => { const s = (c) => Math.max(...c) - Math.min(...c), pal = a.palette.map(rgb); let c = pal.reduce((p, q) => (s(q) > s(p) ? q : p)); const top = Math.max(...c, 0.2); c = c.map((v) => v / top); while (lum(c) < 0.36) c = c.map((v) => v + (1 - v) * 0.06); return c }
const letter = (s) => { const c = s.replace(/^The /, '')[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#' }, word = (s) => s.replace(/^The /, '')
const COLS = [
  { k: 'title', name: 'Title', get: (t) => word(t.title), bin: (t) => letter(t.title) },
  { k: 'artist', name: 'Artist', get: (t) => word(t.artist), bin: (t) => letter(t.artist) },
  { k: 'album', name: 'Album', get: (t) => word(t.album.title), bin: (t) => letter(t.album.title) },
  { k: 'genre', name: 'Genre', get: (t) => t.album.genre, bin: (t) => t.album.genre },
  { k: 'year', name: 'Year', num: 1, get: (t) => t.album.year, bin: (t) => t.album.year },
  { k: 'bpm', name: 'Tempo', num: 1, get: (t) => t.bpm, bin: (t) => Math.floor(t.bpm / 5) * 5, bar: (t) => (t.bpm - 55) / 90 },
  { k: 'plays', name: 'Plays', num: 1, get: (t) => t.plays, bin: (t) => Math.floor(t.plays / 5) * 5, bar: (t) => t.plays / 75 },
  { k: 'length', name: 'Length', num: 1, get: (t) => t.duration, bin: (t) => Math.floor(t.duration / 15) * 15, tag: (b) => time(b), bar: (t) => t.duration / 345 },
]

export default async function manifest(root) {
  await fillShelf()
  const lists = playlists(), all = albums.flatMap((a) => a.tracks), seen = new Set(), span = { Ambient: [60, 84], Classical: [62, 110], Techno: [120, 140], Electronic: [100, 128], Synthwave: [84, 118], Jazz: [78, 124], Indie: [90, 132] }
  for (const a of albums) { a.ink = inkOf(a); a.tracks.forEach((t, i) => { const [lo, hi] = span[a.genre] ?? [80, 130]; t.no = i + 1; t.bpm = lo + (t.seed % (hi - lo + 1)); t.plays = Math.round(a.plays * (0.3 + (t.seed % 71) / 70)) }) } // tempo and plays per song are made up
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length]); player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<section class="now" aria-label="Now playing"><button class="cv" aria-label="Show this song in the list"><img alt=""></button><div class="nm"><h1></h1><p class="by"></p><p class="ly"></p></div><div class="wave"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position"></div><p class="tm"></p><div class="keys"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div></section>
    <div class="bar"><div class="tabs" role="tablist"><button role="tab" data-v="songs">Songs</button><button role="tab" data-v="queue">Up next</button></div><input type="search" placeholder="Search songs, artists, albums" aria-label="Search"><label class="by-sel">Sort <select aria-label="Sort by">${COLS.map((c) => `<option value="${c.k}">${c.name}</option>`).join('')}</select></label><p class="count" aria-live="polite"></p><div class="size" role="group" aria-label="Text size"><button data-s="0" aria-label="Small text">A</button><button data-s="1" aria-label="Medium text">A</button><button data-s="2" aria-label="Large text">A</button></div></div>
    <div class="chips" aria-label="Filters"></div><div class="map" aria-label="Jump to"></div>
    <div class="head" role="row"><span></span>${COLS.map((c) => `<button data-k="${c.k}" class="c-${c.k}">${c.name}<i></i></button>`).join('')}</div>
    <div class="scroll" role="grid" tabindex="0" aria-label="Songs" aria-multiselectable="true"><div class="rows"></div><p class="none">No songs match. Try fewer filters.</p></div>
    <div class="acts" hidden><p></p><button data-a="play">${icon.play}Play</button><button data-a="next">${icon.add}Play next</button><button data-a="drop">${icon.close}Remove</button><button data-a="clear">Clear selection</button></div>`
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], box = $('.scroll'), rows = $('.rows'), map = $('.map'), find = $('.bar input'), acts = $('.acts'), pp = $('.pp'), seek = $('.wave input'), sel = new Set()
  let view = 'songs', sort = COLS[2], down = false, picked = new Set(), only = null, items = [], blocks = [], cur = 0, anchor = 0, size = 1, live = new Map(), covers = new Map(), bins = [], rowH = 44, small = false

  // ---- filters
  const facets = [...genres.map((g) => ({ name: g, test: (t) => t.album.genre === g, kind: 'genre' })), { name: 'High-res', test: (t) => t.album.hires }, ...lists.map((l) => { const has = new Set(l.tracks); return { name: l.name, test: (t) => has.has(t) } })]
  $('.chips').append(...facets.map((f) => { f.b = el(`<button aria-pressed="false">${f.name}<i>${all.filter(f.test).length}</i></button>`); f.b.onclick = () => { picked.has(f) ? picked.delete(f) : picked.add(f); f.b.ariaPressed = picked.has(f); if (view !== 'songs') view = 'songs'; build() }; return f.b }))
  const narrow = (name, test) => { only = { name, test }; find.value = ''; view = 'songs'; build() }

  // ---- which songs, in which order
  function build(keep) {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q), g = [...picked].filter((f) => f.kind), rest = [...picked].filter((f) => !f.kind); const was_ = keep && items[cur]
    if (view === 'queue') items = player.queue.slice(player.i)
    else { const cmp = (a, b) => { const x = sort.get(a), y = sort.get(b); return (sort.num ? x - y : x.localeCompare(y)) * (down ? -1 : 1) || word(a.album.title).localeCompare(word(b.album.title)) || a.album.id.localeCompare(b.album.id) || a.no - b.no }; items = all.filter((t) => (!g.length || g.some((f) => f.test(t))) && rest.every((f) => f.test(t)) && (!only || only.test(t)) && (!q || hit(t.title) || hit(t.artist) || hit(t.album.title))).sort(cmp) }
    for (const s of [...sel]) if (!items.includes(s)) sel.delete(s); cur = was_ ? Math.max(0, items.indexOf(was_)) : 0; anchor = cur
    $('.only')?.remove(); if (only) { const b = el(`<button class="only" aria-pressed="true" aria-label="Stop filtering by ${only.name}">${only.name}${icon.close}</button>`); b.onclick = () => { only = null; build() }; $('.chips').prepend(b) }
    for (const b of $$('.tabs button')) b.ariaSelected = b.dataset.v === view; root.dataset.view = view; for (const b of $$('.head button')) { const on = view === 'songs' && b.dataset.k === sort.k; b.ariaSort = on ? (down ? 'descending' : 'ascending') : 'none'; b.disabled = view === 'queue' } $('.by-sel select').value = sort.k; root.dataset.sort = view === 'songs' ? sort.k : ''
    $('.count').textContent = `${items.length.toLocaleString('en')} songs, ${long(total(items))}`; root.classList.toggle('empty', !items.length)
    bins = []; if (view === 'songs') for (const [i, t] of items.entries()) { const b = sort.bin(t); if (bins.at(-1)?.b !== b) bins.push({ b, i, n: 0, a: new Map() }); const x = bins.at(-1); x.n++; x.a.set(t.album, (x.a.get(t.album) ?? 0) + 1) }
    const most = Math.max(...bins.map((x) => x.n), 1); map.replaceChildren(...bins.map((x) => { let at = 0; const stops = [...x.a].map(([a, n]) => { const p = at; at += (n / x.n) * 100; return `${hex(a.ink)} ${p.toFixed(1)}% ${at.toFixed(1)}%` }), tag = sort.tag ? sort.tag(x.b) : x.b; x.el = el(`<button aria-label="${sort.name} ${tag}, ${x.n} songs" title="${x.n} songs"><span style="height:${(12 + (x.n / most) * 88).toFixed(0)}%;background:linear-gradient(0deg,${stops.join(',')})"></span><b>${tag}</b></button>`); x.el.onclick = () => { cur = anchor = x.i; box.scrollTop = Math.max(0, topOf(x.i) - (blocks.length ? 8 : 0)); paint() }; return x.el }))
    measure(); if (!keep) box.scrollTop = 0; paint(true); chosen()
  }
  /** By album, each cover stands beside its songs. Otherwise it's plain rows. */
  function measure() {
    small = root.clientWidth < 640; root.classList.toggle('small', small); root.classList.toggle('mid', root.clientWidth < 1120 && !small); rowH = [36, 44, 54][size] + (small ? 14 : 0); find.placeholder = root.clientWidth < 1120 && !small ? 'Search' : 'Search songs, artists, albums'; root.style.setProperty('--row', `${rowH}px`); blocks = []; let y = 0
    if (view === 'songs' && sort.k === 'album') { const art = small ? 76 : 158; for (let i = 0; i < items.length;) { let n = 1; while (items[i + n]?.album === items[i].album) n++; const h = Math.max(n * rowH, art + (small ? 0 : 56)) + 26; blocks.push({ i, n, y: y + 8, h, a: items[i].album }); y += h; i += n } rows.style.height = `${y}px` } else rows.style.height = `${items.length * rowH}px`
    root.classList.toggle('blocks', !!blocks.length)
  }
  const blockAt = (i) => { let a = 0, b = blocks.length - 1; while (a < b) { const m = (a + b + 1) >> 1; blocks[m].i <= i ? (a = m) : (b = m - 1) } return blocks[a] }
  const topOf = (i) => { if (!blocks.length) return i * rowH; const b = blockAt(i); return b.y + (i - b.i) * rowH }
  const make = (t, i) => {
    const r = el(`<div class="row" role="row" id="r${i}" aria-rowindex="${i + 1}"><button class="go" tabindex="-1" aria-label="Play ${t.title}"><img alt="" draggable="false" src="${t.album.coverUrl}"><em>${view === 'queue' ? i || '' : t.no}</em>${icon.play}</button><span class="c-title"><b>${t.title}</b><small>${t.artist}</small></span><span class="c-artist"><button tabindex="-1">${t.artist}</button></span><span class="c-album"><button tabindex="-1">${t.album.title}</button></span><span class="c-genre">${t.album.genre}</span><span class="c-year">${t.album.year}</span><span class="c-bpm">${t.bpm}</span><span class="c-plays">${t.plays}</span><span class="c-length">${time(t.duration)}</span></div>`)
    if (sort.bar && view === 'songs') r.querySelector(`.c-${sort.k}`).style.setProperty('--v', clamp(sort.bar(t), 0.02, 1))
    r.querySelector('.go').onclick = (e) => { e.stopPropagation(); play(i) }; r.querySelector('.c-artist button').onclick = (e) => { e.stopPropagation(); narrow(t.artist, (x) => x.artist === t.artist) }; r.querySelector('.c-album button').onclick = (e) => { e.stopPropagation(); narrow(t.album.title, (x) => x.album === t.album) }
    r.onclick = (e) => { const more = e.ctrlKey || e.metaKey; if (small && !e.shiftKey && !more) play(i); else pick(i, e.shiftKey, more) }; r.ondblclick = () => play(i); return r
  }
  function paint(fresh) {
    if (fresh) { live.clear(); covers.clear(); rows.replaceChildren() } const y0 = box.scrollTop - 200, y1 = box.scrollTop + box.clientHeight + 200, want = new Set(), wantC = new Set()
    const range = (a, b) => { for (let i = a; i < b; i++) want.add(i) }
    if (blocks.length) { for (const b of blocks) { if (b.y + b.h < y0) continue; if (b.y > y1) break; wantC.add(b); range(b.i + clamp(Math.floor((y0 - b.y) / rowH), 0, b.n), b.i + clamp(Math.ceil((y1 - b.y) / rowH), 0, b.n)) } } else range(Math.max(0, Math.floor(y0 / rowH)), Math.min(items.length, Math.ceil(y1 / rowH)))
    for (const [i, n] of live) if (!want.has(i)) { n.remove(); live.delete(i) } for (const [b, n] of covers) if (!wantC.has(b)) { n.remove(); covers.delete(b) }
    for (const i of want) { let n = live.get(i); if (!n) { n = make(items[i], i); n.style.top = `${topOf(i)}px`; live.set(i, n); rows.append(n) } n.classList.toggle('on', items[i] === player.track && (view !== 'queue' || i === 0)); n.ariaSelected = sel.has(items[i]); n.classList.toggle('cur', i === cur) }
    for (const b of wantC) if (!covers.has(b)) { const n = el(`<div class="al" style="top:${b.y}px"><button aria-label="Play ${b.a.title}"><img alt="" draggable="false" src="${b.a.coverUrl}">${icon.play}</button><b>${b.a.title}</b><span>${b.a.artist}, ${b.a.year}</span></div>`); n.firstChild.onclick = () => player.play(b.a.tracks); covers.set(b, n); rows.append(n) }
    if (live.has(cur)) box.setAttribute('aria-activedescendant', `r${cur}`); const first = blocks.length ? blocks.find((b) => b.y + b.h > box.scrollTop + 20)?.i ?? 0 : Math.floor(box.scrollTop / rowH); let now; for (const x of bins) if (x.i <= first) now = x; for (const x of bins) x.el.ariaCurrent = x === now
  }
  box.addEventListener('scroll', () => paint(), { passive: true })

  // ---- choosing and playing
  const play = (i) => { if (view === 'queue') player.play(player.queue, player.i + i); else player.play(items, i) }
  function pick(i, range, more) { if (!more && !range) sel.clear(); if (range) for (let k = Math.min(i, anchor); k <= Math.max(i, anchor); k++) sel.add(items[k]); else { sel.has(items[i]) && more ? sel.delete(items[i]) : sel.add(items[i]); anchor = i } cur = i; paint(); chosen() }
  function chosen() { const l = items.filter((t) => sel.has(t)); acts.hidden = !l.length; acts.firstChild.textContent = `${l.length} selected, ${long(total(l))}`; acts.querySelector('[data-a=drop]').hidden = view !== 'queue' }
  const reveal = () => { const y = topOf(cur), h = box.clientHeight; if (y < box.scrollTop) box.scrollTop = y - 8; else if (y + rowH > box.scrollTop + h) box.scrollTop = y + rowH - h + 8 }
  /** Back to the song that's playing, dropping any filter that hides it. */
  const locate = () => { if (view === 'queue') { box.scrollTop = 0; return } if (!items.includes(player.track)) { for (const f of picked) f.b.ariaPressed = false; picked.clear(); only = null; find.value = ''; build() } cur = anchor = items.indexOf(player.track); const b = blocks.length && blockAt(cur); box.scrollTop = Math.max(0, b && topOf(cur) - b.y < box.clientHeight - rowH * 2 ? b.y - 8 : topOf(cur) - box.clientHeight / 3); paint() }
  $('.cv').onclick = locate
  acts.onclick = (e) => { const a = e.target.closest('button')?.dataset.a, l = items.filter((t) => sel.has(t)); if (!a) return; if (a === 'play') player.play(l); if (a === 'next') { player.queue.splice(player.i + 1, 0, ...l); player.tell() } if (a === 'drop') { player.queue = player.queue.filter((t, i) => i <= player.i || !sel.has(t)) } sel.clear(); view === 'queue' ? build(true) : (paint(), chosen()); box.focus({ preventScroll: true }) }
  let typed = '', typedAt = 0
  box.onkeydown = (e) => {
    if (e.target !== box) return; const page = Math.floor(box.clientHeight / rowH) - 1, to = { ArrowDown: cur + 1, ArrowUp: cur - 1, PageDown: cur + page, PageUp: cur - page, Home: 0, End: items.length - 1 }[e.key]
    if (to !== undefined && items.length) { e.preventDefault(); const i = clamp(to, 0, items.length - 1); if (e.ctrlKey && !e.shiftKey) { cur = i; paint() } else pick(i, e.shiftKey, false); reveal(); paint(); return }
    if (e.key === 'Enter') { play(cur); return } if (e.key === ' ') { e.preventDefault(); player.toggle(); return } if (e.key === 'Escape') { sel.clear(); paint(); chosen(); return }
    if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); for (const t of items) sel.add(t); paint(); chosen(); return }
    if (e.key.length === 1 && e.key !== '/' && !e.ctrlKey && !e.metaKey && !e.altKey) { const n = performance.now(); typed = n - typedAt > 900 ? e.key : typed + e.key; typedAt = n; const get = sort.num ? (t) => t.title : (t) => String(sort.get(t)), i = items.findIndex((t) => get(t).toLowerCase().startsWith(typed.toLowerCase())); if (i >= 0) { pick(i); box.scrollTop = Math.max(0, topOf(i) - rowH); paint() } }
  }
  addEventListener('keydown', (e) => { if (e.key === '/' && !e.target.matches('input')) { e.preventDefault(); find.focus() } if (e.key === 'Escape' && e.target === find) { find.value = ''; build(); box.focus() } if (e.key === 'ArrowDown' && e.target === find) { e.preventDefault(); box.focus() } })
  find.oninput = () => { view = 'songs'; build() }; for (const b of $$('.tabs button')) b.onclick = () => { view = b.dataset.v; build() }
  const order = (c) => { if (sort === c) down = !down; else { sort = c; down = c.k === 'plays' } build(); }
  for (const b of $$('.head button')) b.onclick = () => order(COLS.find((c) => c.k === b.dataset.k)); $('.by-sel select').onchange = (e) => order(COLS.find((c) => c.k === e.target.value))
  const resize = (s) => { size = s; for (const b of $$('.size button')) b.ariaPressed = +b.dataset.s === s; root.dataset.size = s; const i = cur; measure(); paint(true); cur = i; reveal() }
  for (const b of $$('.size button')) b.onclick = () => resize(+b.dataset.s)

  // ---- the panel at the top
  let was, bars = [], said
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) { was = t; bars = rngBars(t.seed, 220); $('.cv img').src = t.album.coverUrl; $('h1').textContent = t.title; $('.by').textContent = `${t.artist}, ${t.album.title}`; root.style.setProperty('--ink', hex(t.album.ink)); if (view === 'queue') build(true); else paint() }
    const v = verse(t), w = v[Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length))]; if (w !== said) $('.ly').textContent = said = w; $('.tm').textContent = `${time(player.t)} of ${time(t.duration)}, ${t.album.format}`
    seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } if (power.lite) draw(performance.now() / 1000)
  }
  seek.oninput = () => player.seek(seek.value / 1000); { const [p, , n] = $$('.keys button'); p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }
  function draw(t) { if (!was) return; const [c, w, h] = fitted($('.wave canvas')), n = Math.floor(w / 5), lv = levels(40, t), f = player.t / was.duration; c.fillStyle = '#0b1319'; for (let i = 0; i < n; i++) { const p = i / n, v = Math.max(2, bars[Math.floor(p * 220)] * h * (power.lite ? 0.95 : 0.8 + lv[i % 40] * 0.18)); c.globalAlpha = p < f ? 1 : 0.36; c.fillRect(i * 5, h - v, 3, v) } c.globalAlpha = 1; c.fillRect(f * w - 1.5, 0, 3, h) }
  await document.fonts.ready; size = 1; root.dataset.size = 1; $$('.size button')[1].ariaPressed = true; build(); player.subs.add(tell); tell(); new ResizeObserver(() => { measure(); paint(true) }).observe(root); everyFrame(draw); locate(); box.focus({ preventScroll: true })
}
