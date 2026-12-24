// The shared parts of the second set of light layouts (Fan, Globe and Pocket), from lumen.js, which is saved as it was: the song list, the playback controls and the room behind them.
// Look rules: everything is drawn in cold blue-white light with the room showing through; bright thin edges; orange only marks
// where the song is right now; no scan lines; songs are always flat on and readable.
import './glow.css'
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { rng } from '/src/lib/random.ts'

export const tone = { light: '#8fe6ff' }
export const WHITE = '#eafbff', SPARK = '#ff9a5c', clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const word = (s) => s.replace(/^The /, ''), letter = (s) => word(s)[0].toUpperCase()
const COLS = [
  { k: 'title', name: 'Title', get: (t) => word(t.title), bin: (t) => letter(t.title) }, { k: 'artist', name: 'Artist', get: (t) => word(t.artist), bin: (t) => letter(t.artist) }, { k: 'album', name: 'Album', get: (t) => word(t.album.title), bin: (t) => letter(t.album.title) },
  { k: 'genre', name: 'Genre', get: (t) => t.album.genre, bin: (t) => t.album.genre }, { k: 'year', name: 'Year', num: 1, get: (t) => t.album.year, bin: (t) => t.album.year }, { k: 'bpm', name: 'Tempo', num: 1, get: (t) => t.bpm, bin: (t) => Math.floor(t.bpm / 10) * 10, tag: (b) => `${b} bpm` },
  { k: 'plays', name: 'Plays', num: 1, get: (t) => t.plays, bin: (t) => Math.floor(t.plays / 20) * 20, tag: (b) => `${b}+` }, { k: 'length', name: 'Length', num: 1, get: (t) => t.duration, bin: (t) => Math.floor(t.duration / 30) * 30, tag: (b) => time(b) },
]


export const songs = `<section class="songs pan" aria-label="Songs"><div class="bar"><div class="tabs" role="tablist"><button role="tab" data-v="songs">Songs</button><button role="tab" data-v="queue">Up next</button><button role="tab" data-v="words">Lyrics</button></div><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"><p class="count" aria-live="polite"></p><button class="wipe" hidden>Clear filters</button><label>Sort <select aria-label="Sort by">${COLS.map((c) => `<option value="${c.k}">${c.name}</option>`).join('')}</select></label></div>
  <div class="acts" hidden><p></p><button data-a="play">${icon.play}Play</button><button data-a="next">${icon.add}Play next</button><button data-a="drop">${icon.close}Remove</button><button data-a="clear">Clear</button></div>
  <div class="head"><span></span>${COLS.map((c) => `<button data-k="${c.k}" class="c-${c.k}">${c.name}<i></i></button>`).join('')}</div>
  <div class="scroll" role="grid" tabindex="0" aria-label="Songs" aria-multiselectable="true"><div class="rows"></div><p class="none">No songs match. Try fewer filters.</p></div><div class="words" hidden></div></section>`
export const ruler = '<div class="map" aria-label="Jump to"><canvas></canvas><div class="mk-now"></div><div class="lb"></div></div>'
export const name = '<div class="nm"><h1></h1><p class="by"></p><p class="ly"></p></div>', soon = '<div class="soon" aria-label="Next songs"></div>', cover = '<button class="pic here" aria-label="Show this song in the list"><img alt=""></button>'
export const keys = `<div class="keys"><button class="rd" aria-label="Previous">${icon.prev}</button><button class="rd pp"></button><button class="rd" aria-label="Next">${icon.next}</button></div>`
export const wave = '<div class="wave"><canvas class="wv"></canvas><input type="range" min="0" max="1000" aria-label="Position"><div class="t"><time></time><time></time></div></div>'

/** The room: dark, out of focus, with a floor that catches the light. Drawn once per size. */
export function room(cv, { seed = 3, floor = 0.8, warm = 0.3, glow = [0.5, 0.75] } = {}) {
  const w = (cv.width = Math.round(cv.clientWidth * 0.7)), h = (cv.height = Math.round(cv.clientHeight * 0.7)), c = cv.getContext('2d'), r = rng(seed), y = h * floor
  let g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#06121c'); g.addColorStop(floor * 0.98, '#0c2a3c'); g.addColorStop(floor, '#0a1d2a'); g.addColorStop(1, '#03090f'); c.fillStyle = g; c.fillRect(0, 0, w, h)
  g = c.createRadialGradient(w * glow[0], h * glow[1], 0, w * glow[0], h * glow[1], w * 0.55); g.addColorStop(0, '#1b7ea85c'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, 0, w, h)
  c.filter = 'blur(2.5px)' // posts and beams, sharp enough to see through the panels
  for (let x = r.range(-40, 40); x < w; x += r.range(w * 0.07, w * 0.2)) { const t = r.range(8, w * 0.045); g = c.createLinearGradient(x, 0, x + t, 0); g.addColorStop(0, '#2b6c86'); g.addColorStop(0.08, '#0a1a25'); g.addColorStop(1, '#040b11'); c.globalAlpha = r.range(0.45, 0.9); c.fillStyle = g; c.fillRect(x, 0, t, y) }
  for (let k = 0; k < 4; k++) { const v = y * r.range(0.08, 0.9); c.globalAlpha = 0.4; c.fillStyle = '#040b11'; c.fillRect(0, v, w, r.range(5, 16)); c.fillStyle = '#3d8aa6'; c.fillRect(0, v, w, 1) }
  for (let k = 0; k < 46; k++) { const near = r.next(), d = 3 + near * near * w * 0.026, x = r.range(0, w), v = r.range(0, y * 0.94), hot = r.next() < warm; c.filter = `blur(${(1 + near * 2.5).toFixed(1)}px)`; c.globalAlpha = r.range(0.1, 0.32); c.fillStyle = hot ? '#ff9a50' : r.pick(['#58d8ff', '#3a8cff', '#9af0ff']); c.beginPath(); c.arc(x, v, d, 0, 7); c.fill() }
  c.globalAlpha = 0.34; c.filter = 'blur(6px)'; c.save(); c.translate(0, y * 2); c.scale(1, -1); c.drawImage(cv, 0, 0, w, y, 0, 0, w, y); c.restore()
  c.filter = 'none'; c.globalAlpha = 0.5; c.strokeStyle = '#2f7f9c'; c.lineWidth = 0.7; c.beginPath(); for (let k = -14; k <= 14; k++) { c.moveTo(w / 2 + k * w * 0.05, y); c.lineTo(w / 2 + k * w * 0.2, h) } for (let k = 0; k < 5; k++) { const v = y + (h - y) * (k / 5) ** 1.7; c.moveTo(0, v); c.lineTo(w, v) } c.stroke(); c.globalAlpha = 1
}

export async function deck(root, html, opt = {}) {
  await fillShelf(); root.classList.add('glow')
  const lists = playlists(), all = albums.flatMap((a) => a.tracks), seen = new Set(), span = { Ambient: [60, 84], Classical: [62, 110], Techno: [120, 140], Electronic: [100, 128], Synthwave: [84, 118], Jazz: [78, 124], Indie: [90, 132] }
  for (const a of albums) a.tracks.forEach((t, i) => { const [lo, hi] = span[a.genre] ?? [80, 130]; t.no = i + 1; t.bpm = lo + (t.seed % (hi - lo + 1)); t.plays = Math.round(a.plays * (0.3 + (t.seed % 71) / 70)) }) // tempo and plays per song are made up
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length]); player.i = 0; player.t = 61; player.on = true
  root.innerHTML = '<canvas class="room"></canvas>' + html
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], box = $('.scroll'), rows = $('.rows'), map = $('.map'), find = $('.bar input'), acts = $('.acts'), pp = $('.pp'), seek = $('.wave input'), sel = new Set()
  let view = 'songs', sort = COLS[2], down = false, picked = new Set(), only = null, items = [], cur = 0, anchor = 0, live = new Map(), bins = [], rowH = 40, small = false
  const facets = [...genres.map((g) => ({ name: g, kind: 'genre', test: (t) => t.album.genre === g })), { name: 'High-res', kind: 'hires', test: (t) => t.album.hires }, ...lists.map((l) => { const has = new Set(l.tracks); return { name: l.name, kind: 'list', test: (t) => has.has(t) } }), ...(opt.facets?.(all) ?? [])]
  for (const f of facets) f.n = all.filter(f.test).length
  const toggle = (f) => { picked.has(f) ? picked.delete(f) : picked.add(f); view = 'songs'; build() }
  const api = { $, $$, all, facets, box, toggle, COLS, get items() { return items }, get bins() { return bins }, get sort() { return sort }, get view() { return view }, get rowH() { return rowH }, get small() { return small }, get cur() { return cur }, get filtered() { return !!(picked.size || only || find.value.trim()) }, narrow: (...a) => narrow(...a), goTo: (i) => goTo(i), first: () => box.scrollTop / rowH }
  if ($('.secs') && !opt.ownSecs) $('.secs').append(...facets.slice(0, genres.length + 1 + lists.length).map((f) => { f.b = el(`<button aria-pressed="false">${f.name}<i>${f.n}</i></button>`); f.b.onclick = () => toggle(f); return f.b }))
  const narrow = (name, test) => { only = { name, test }; find.value = ''; view = 'songs'; build() }
  function build(keep) {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q), kinds = Map.groupBy(picked, (f) => f.kind), old = keep && items[cur]
    if (view === 'queue') items = player.queue.slice(player.i)
    else { const cmp = (a, b) => { const x = sort.get(a), y = sort.get(b); return (sort.num ? x - y : x.localeCompare(y)) * (down ? -1 : 1) || word(a.album.title).localeCompare(word(b.album.title)) || a.album.id.localeCompare(b.album.id) || a.no - b.no }; items = all.filter((t) => [...kinds.values()].every((g) => g.some((f) => f.test(t))) && (!only || only.test(t)) && (!q || hit(t.title) || hit(t.artist) || hit(t.album.title))).sort(cmp) }
    for (const s of [...sel]) if (!items.includes(s)) sel.delete(s); cur = anchor = old ? Math.max(0, items.indexOf(old)) : 0
    $('.only')?.remove(); if (only) { const b = el(`<button class="only" aria-pressed="true" aria-label="Stop filtering by ${only.name}">${only.name}${icon.close}</button>`); b.onclick = () => { only = null; build() }; $('.count').before(b) }
    for (const f of facets) f.b?.setAttribute('aria-pressed', picked.has(f)); $('.wipe').hidden = !picked.size
    for (const b of $$('.tabs button')) b.ariaSelected = b.dataset.v === view; for (const b of $$('.head button')) { const on = view === 'songs' && b.dataset.k === sort.k; b.ariaSort = on ? (down ? 'descending' : 'ascending') : 'none'; b.disabled = view === 'queue' }
    $('.bar select').value = sort.k; root.dataset.sort = view === 'songs' ? sort.k : ''; root.dataset.extra = ['genre', 'bpm', 'plays'].includes(sort.k) ? sort.k : 'year'; $('.count').innerHTML = `${items.length.toLocaleString('en')} songs<span>, ${long(total(items))}</span>`; root.classList.toggle('empty', !items.length)
    bins = []; if (view === 'songs') for (const [i, t] of items.entries()) { const b = sort.bin(t); if (bins.at(-1)?.b !== b) bins.push({ b, i, n: 0 }); bins.at(-1).n++ }
    root.dataset.view = view; $('.words').hidden = view !== 'words'
    measure(); if (!keep) box.scrollTop = 0; paint(true); chosen(); ruler(); opt.built?.(api)
  }
  const goTo = (i) => { cur = anchor = i; box.scrollTop = i * rowH; paint() }
  function measure() { rowH = small ? 54 : 40; root.style.setProperty('--row', `${rowH}px`); rows.style.height = `${items.length * rowH}px` }
  const make = (t, i) => {
    const bars = rngBars(t.seed, 36).map((v, k) => `M${k * 3 + 1} ${(12 - v * 11).toFixed(1)}V${(12 + v * 11).toFixed(1)}`).join('')
    const r = el(`<div class="row" role="row" id="r${i}" aria-rowindex="${i + 1}" style="top:${i * rowH}px"><button class="go" tabindex="-1" aria-label="Play ${t.title}"><img alt="" draggable="false" src="${t.album.coverUrl}">${icon.play}</button><span class="c-title"><b>${t.title}</b><small>${t.artist}</small></span><span class="c-artist"><button tabindex="-1">${t.artist}</button></span><span class="c-album"><button tabindex="-1">${t.album.title}</button></span><span class="c-genre">${t.album.genre}</span><span class="c-year">${t.album.year}</span><span class="c-bpm">${t.bpm}</span><span class="c-plays">${t.plays}</span><span class="c-length">${time(t.duration)}</span><svg class="c-wave" viewBox="0 0 108 24" aria-hidden="true"><path d="${bars}"/></svg><button class="rd add" tabindex="-1" aria-label="Play ${t.title} next">${icon.add}</button></div>`)
    r.querySelector('.go').onclick = (e) => { e.stopPropagation(); play(i) }; r.querySelector('.c-artist button').onclick = (e) => { e.stopPropagation(); narrow(t.artist, (x) => x.artist === t.artist) }; r.querySelector('.c-album button').onclick = (e) => { e.stopPropagation(); narrow(t.album.title, (x) => x.album === t.album) }
    r.onclick = (e) => { const more = e.ctrlKey || e.metaKey; if (small && !e.shiftKey && !more) play(i); else pick(i, e.shiftKey, more) }; r.ondblclick = () => play(i); r.querySelector('.add').onclick = (e) => { e.stopPropagation(); player.queue.splice(player.i + 1, 0, t); player.tell(); ping() }; return r
  }
  function paint(fresh) {
    if (fresh) { live.clear(); rows.replaceChildren() } const a = Math.max(0, Math.floor(box.scrollTop / rowH) - 3), b = Math.min(items.length, Math.ceil((box.scrollTop + box.clientHeight) / rowH) + 3)
    for (const [i, n] of live) if (i < a || i >= b) { n.remove(); live.delete(i) }
    for (let i = a; i < b; i++) { let n = live.get(i); if (!n) { n = make(items[i], i); live.set(i, n); rows.append(n) } n.classList.toggle('on', items[i] === player.track && (view !== 'queue' || i === 0)); n.ariaSelected = sel.has(items[i]); n.classList.toggle('cur', i === cur); opt.row?.(n, i * rowH - box.scrollTop + rowH / 2) }
    if (live.has(cur)) box.setAttribute('aria-activedescendant', `r${cur}`); mark(); opt.moved?.(api)
  }
  box.addEventListener('scroll', () => paint(), { passive: true })

  // ---- choosing and playing
  const play = (i) => { if (view === 'queue') player.play(player.queue, player.i + i); else player.play(items, i) }
  function pick(i, range, more) { if (!more && !range) sel.clear(); if (range) for (let k = Math.min(i, anchor); k <= Math.max(i, anchor); k++) sel.add(items[k]); else { sel.has(items[i]) && more ? sel.delete(items[i]) : sel.add(items[i]); anchor = i } cur = i; paint(); chosen() }
  function chosen() { const l = items.filter((t) => sel.has(t)); acts.hidden = !l.length; acts.firstChild.textContent = `${l.length} selected, ${long(total(l))}`; $('[data-a=drop]').hidden = view !== 'queue' }
  const reveal = () => { const y = cur * rowH, h = box.clientHeight; if (y < box.scrollTop) box.scrollTop = y; else if (y + rowH > box.scrollTop + h) box.scrollTop = y + rowH - h }
  /** Back to the song that's playing, dropping any filter that hides it. */
  const locate = () => { if (view === 'queue') { box.scrollTop = 0; return } if (!items.includes(player.track)) { picked.clear(); only = null; find.value = ''; view = 'songs'; build() } cur = anchor = items.indexOf(player.track); box.scrollTop = (cur - 2) * rowH; paint() }
  $('.here').onclick = locate;
  acts.onclick = (e) => { const a = e.target.closest('button')?.dataset.a, l = items.filter((t) => sel.has(t)); if (!a) return; if (a === 'play') player.play(l); if (a === 'next') { player.queue.splice(player.i + 1, 0, ...l); player.tell(); ping() } if (a === 'drop') player.queue = player.queue.filter((t, i) => i <= player.i || !sel.has(t)); sel.clear(); view === 'queue' ? build(true) : (paint(), chosen()); box.focus({ preventScroll: true }) }
  let typed = '', typedAt = 0
  box.onkeydown = (e) => {
    if (e.target !== box) return; const page = Math.floor(box.clientHeight / rowH) - 1, to = { ArrowDown: cur + 1, ArrowUp: cur - 1, PageDown: cur + page, PageUp: cur - page, Home: 0, End: items.length - 1 }[e.key]
    if (to !== undefined && items.length) { e.preventDefault(); pick(clamp(to, 0, items.length - 1), e.shiftKey, false); reveal(); paint(); return }
    if (e.key === 'Enter' && items.length) { play(cur); return } if (e.key === ' ') { e.preventDefault(); player.toggle(); return } if (e.key === 'Escape') { sel.clear(); paint(); chosen(); return }
    if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); for (const t of items) sel.add(t); paint(); chosen(); return }
    if (e.key.length === 1 && e.key !== '/' && !e.ctrlKey && !e.metaKey && !e.altKey) { const n = performance.now(); typed = n - typedAt > 900 ? e.key : typed + e.key; typedAt = n; const get = sort.num ? (t) => t.title : (t) => String(sort.get(t)), i = items.findIndex((t) => get(t).toLowerCase().startsWith(typed.toLowerCase())); if (i >= 0) { pick(i); box.scrollTop = i * rowH; paint() } }
  }
  addEventListener('keydown', (e) => { if (e.key === '/' && !e.target.matches('input')) { e.preventDefault(); find.focus() } if (e.key === 'Escape' && e.target === find) { find.value = ''; build(); box.focus() } if (e.key === 'ArrowDown' && e.target === find) { e.preventDefault(); box.focus() } })
  find.oninput = () => { view = 'songs'; build() }; for (const b of $$('.tabs button')) b.onclick = () => { view = b.dataset.v; build() }
  const order = (c) => { if (sort === c) down = !down; else { sort = c; down = c.k === 'plays' } view = 'songs'; build() }
  for (const b of $$('.head button')) b.onclick = () => order(COLS.find((c) => c.k === b.dataset.k)); $('.bar select').onchange = (e) => order(COLS.find((c) => c.k === e.target.value))

  // ---- the ruler on the right: every song in order, drawn as long as what you sorted by
  function ruler() {
    if (!map) return
    const [c, w, h] = fitted($('.map canvas')), n = items.length, val = { bpm: (t) => (t.bpm - 50) / 90, plays: (t) => t.plays / 175, length: (t) => t.duration / 345 }[sort.k] ?? ((t) => 0.12 + Math.min(1, t.plays / 90) * 0.7)
    map.classList.toggle('no', view !== 'songs' || !n); if (view !== 'songs' || !n) { $('.lb').replaceChildren(); return }
    c.fillStyle = tone.light; for (let y = 1; y < h; y += 4) { const i = Math.floor((y / h) * n); c.globalAlpha = 0.6; c.fillRect(0, y, 4 + val(items[i]) * (w - 6), 1.4) } c.globalAlpha = 1
    let last = -99; $('.lb').replaceChildren(...bins.map((x) => { const y = (x.i / n) * h; x.el = el(`<button style="top:${y.toFixed(1)}px" aria-label="${sort.name} ${x.b}, ${x.n} songs">${small ? String(x.b).slice(-2) : (sort.tag ? sort.tag(x.b) : x.b)}</button>`); x.y = y; x.el.onclick = () => goTo(x.i); const ok = y - last > 21; if (ok) last = y; x.el.classList.toggle('off', !ok); return x.el })); mark()
  }
  function mark() { if (!map || !items.length) return; const h = map.clientHeight, s = $('.mk-now'), H = items.length * rowH, first = Math.ceil(box.scrollTop / rowH - 0.4); s.style.top = `${(box.scrollTop / H) * h}px`; s.style.height = `${Math.max(5, Math.min(1, box.clientHeight / H) * h)}px`; const now = bins.findLast((x) => x.i <= first); for (const x of bins) if (x.el) x.el.ariaCurrent = x === now }
  const scrub = (e) => { const b = map.getBoundingClientRect(); box.scrollTop = clamp((e.clientY - b.top) / b.height, 0, 1) * items.length * rowH - box.clientHeight / 2 }
  if (map) map.onpointerdown = (e) => { if (e.target.closest('.lb button')) return; map.setPointerCapture(e.pointerId); scrub(e); map.onpointermove = scrub }; if (map) map.onpointerup = map.onpointercancel = () => { map.onpointermove = null }

  $('.wipe').onclick = () => { picked.clear(); build(); box.focus({ preventScroll: true }) }

  // ---- now playing
  let was, bars = [], said, px = 0, py = 0, sx = 0, sy = 0
  const ping = () => $('.soon')?.animate([{ filter: `drop-shadow(0 0 14px ${tone.light}) brightness(1.8)` }, { filter: 'none' }], 700)
  /** The light takes its colour from the cover, always at the same brightness so text stays readable. Orange and yellow are skipped (Cecil: "too much into orange"): the cover's next colour is used, or blue. */
  const probe = el('<i hidden></i>'); root.append(probe)
  const tint = (t) => { const hue = (p) => { probe.style.color = `oklch(from ${p} l c h)`; const [, c, h] = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number); return c > 0.04 && (h > 125 || h < 5) }, p = t.album.palette.find(hue) ?? '#2fb5e8', mix = (l, c) => `oklch(from ${p} ${l} min(c * 1.6, ${c}) h)`; for (const [k, v] of [['light', mix(0.88, 0.1)], ['mid', mix(0.78, 0.13)], ['deep', mix(0.68, 0.14)]]) root.style.setProperty(`--${k}`, v); probe.style.color = mix(0.88, 0.1); tone.light = getComputedStyle(probe).color; ruler() }
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) { was = t; if (opt.tint) tint(t); bars = rngBars(t.seed, 300); $('.pic img').src = t.album.coverUrl; $('h1').textContent = t.title; $('.by').textContent = `${t.artist}, ${t.album.title}`; if ($('.fmt')) $('.fmt').textContent = t.album.format; $('.words').innerHTML = verse(t).map((v) => `<p>${v}</p>`).join(''); if (view === 'queue') build(true); else paint(); opt.track?.(t, bars) }
    const S = $('.soon'), next = player.queue.slice(player.i + 1, player.i + 6), key = next.map((s) => s.id).join(); if (key !== S.dataset.k) { S.dataset.k = key; S.replaceChildren(...next.map((s, i) => { const b = el(`<button aria-label="Play ${s.title}, up next" title="${s.title}, ${s.artist}"><img alt="" src="${s.album.coverUrl}"></button>`); b.onclick = () => player.play(player.queue, player.i + 1 + i); return b })); if (view === 'queue') build(true) }
    const v = verse(t), k = Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length)); if (v[k] + view + t.id !== said) { said = v[k] + view + t.id; $('.ly').textContent = v[k]; $$('.words p').forEach((p, i) => p.classList.toggle('on', i === k)); if (view === 'words') { const w = $('.words'), on = $('.words .on'); w.scrollTop = on.offsetTop - w.clientHeight / 2 } }
    const [a, b] = $$('.t time'); a.textContent = time(player.t); b.textContent = time(t.duration); seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } again()
  }
  const again = () => { if (power.lite && was) draw(performance.now() / 1000) }
  function draw(now) {
    if (!was) return; const lite = power.lite, lv = levels(48, now), f = player.t / was.duration, W = $('.wv')
    if (W?.clientWidth) { const [c, w, h] = fitted(W), n = Math.floor(w / 5); for (const on of [0, 1]) { c.beginPath(); for (let i = 0; i < n; i++) { const u = i / n; if (u < f !== !!on) continue; const v = Math.max(1.5, bars[Math.floor(u * 300)] * h * 0.44 * (lite ? 1 : 0.78 + lv[i % 48] * 0.4)); c.rect(i * 5, h / 2 - v, 2.4, v * 2) } c.fillStyle = on ? WHITE : tone.light; c.globalAlpha = on ? 1 : 0.42; c.fill() } c.globalAlpha = 1; c.fillStyle = SPARK; c.fillRect(f * w - 1.5, 0, 3, h) }
    if (!lite && Math.abs(px - sx) + Math.abs(py - sy) > 0.002) { sx += (px - sx) * 0.07; sy += (py - sy) * 0.07; root.style.setProperty('--px', sx.toFixed(3)); root.style.setProperty('--py', sy.toFixed(3)) }
    opt.draw?.({ now, lv, f, lite, bars })
  }
  function layout() { const W = root.clientWidth, H = root.clientHeight; small = W < 640; api.W = W; api.H = H; root.classList.toggle('small', small); root.classList.toggle('tall', !small && W < 1120); opt.layout?.(api); const w = $('.songs').clientWidth; root.dataset.cols = small ? 'small' : w < 600 ? 'few' : w < 900 ? 'mid' : 'all'; opt.scene?.($('.room')); measure(); paint(true); ruler(); again() }
  root.onpointermove = (e) => { px = e.clientX / root.clientWidth - 0.5; py = e.clientY / root.clientHeight - 0.5 }
  seek.oninput = () => player.seek(seek.value / 1000); { const [p, , n] = $$('.keys button'); p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }
  await document.fonts.ready; layout(); build(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); locate(); everyFrame(draw); box.focus({ preventScroll: true }); return api
}
