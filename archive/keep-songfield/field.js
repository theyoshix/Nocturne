// Songfield. The whole library is one hologram: every song is a beam of light, and each way of sorting builds a different shape.
// The list floats in front of it. Scroll and the hologram turns to match; touch a beam and the list goes there.
// The light itself comes from Holograms (light.js), which stays as it is.
import './field.css'
import { albums, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { projector } from './light.js'

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`, ease = (v) => v * v * (3 - 2 * v)
/** A cover's strongest colour, cooled a little so it reads as projected light. */
const lightOf = (a) => { const s = (c) => Math.max(...c) - Math.min(...c), c = a.palette.map(rgb).reduce((p, q) => (s(q) > s(p) ? q : p)), top = Math.max(...c, 0.2); return c.map((v, i) => (v / top) * 0.74 + [0.35, 0.72, 1][i] * 0.26) }
const word = (s) => s.replace(/^The /, ''), letter = (s) => word(s)[0].toUpperCase(), SOLID = { Ambient: 1, Classical: 4, Electronic: 3, Indie: 6, Jazz: 2, Synthwave: 7, Techno: 5 }
const COLS = [
  { k: 'title', name: 'Title', get: (t) => word(t.title), bin: (t) => letter(t.title) }, { k: 'artist', name: 'Artist', get: (t) => word(t.artist), bin: (t) => letter(t.artist) }, { k: 'album', name: 'Album', get: (t) => word(t.album.title), bin: (t) => letter(t.album.title) },
  { k: 'genre', name: 'Genre', get: (t) => t.album.genre, bin: (t) => t.album.genre }, { k: 'year', name: 'Year', num: 1, get: (t) => t.album.year, bin: (t) => t.album.year }, { k: 'bpm', name: 'Tempo', num: 1, get: (t) => t.bpm, bin: (t) => Math.floor(t.bpm / 10) * 10, tag: (b) => `${b} bpm` },
  { k: 'plays', name: 'Plays', num: 1, get: (t) => t.plays, bin: (t) => Math.floor(t.plays / 20) * 20, tag: (b) => `${b}+ plays` }, { k: 'length', name: 'Length', num: 1, get: (t) => t.duration, bin: (t) => Math.floor(t.duration / 30) * 30, tag: (b) => time(b) },
]
/** Where each song's beam stands, per sort: angle, radius, foot, top, and how far it leans outwards. i of n songs; j of c in group b of g. */
const SHAPE = {
  album: ({ b, g, j }) => [(b / g) * TAU, 1, 0.02 + j * 0.05, 0.055 + j * 0.05, 0], // a tower per album
  title: ({ b, g, j, c }) => [((b + 0.5) / g) * TAU + ((j % 3) - 1) * 0.045, 0.42 + 0.66 * (j / c), Math.sin((j / c) * Math.PI) * 0.3, Math.sin((j / c) * Math.PI) * 0.3 + 0.07, 0.03], // a petal per letter
  genre: ({ t, b, g, j, c }) => { const a = (b / g) * TAU, r = 0.25 * Math.sqrt(j / c), q = j * 2.4, x = Math.sin(a) * 0.8 + Math.sin(q) * r, z = Math.cos(a) * 0.8 + Math.cos(q) * r; return [Math.atan2(x, z), Math.hypot(x, z), 0, 0.05 + (1 - j / c) * 0.2 + t.plays / 600, 0] }, // an island per genre
  year: ({ t, i, n }) => [(i / n) * TAU * 0.95, 1 - (i / n) * 0.22, (i / n) * 0.42, (i / n) * 0.42 + 0.05 + t.plays / 500, 0], // a ramp that climbs through the years
  bpm: ({ t, i, n }) => [(i / n) * TAU * 0.97, 0.98, 0, 0.06 + (t.bpm - 55) / 210, 0], // every beam jumps at its own tempo
  plays: ({ t, i, n }) => [i * 2.39996, 0.36 + 0.7 * Math.sqrt(i / n), 0, 0.03 + t.plays / 230, 0], // your favourites crowd the middle
  length: ({ t, i, n }) => [(i / n) * TAU * 0.98, 0.5, 0.02, 0.05, (t.duration / 345) * 0.6], // rays as long as the song
  queue: ({ i, n }) => [(i / Math.max(n, 16)) * TAU * 0.9, 0.95 - (i / Math.max(n, 16)) * 0.2, 0.02, 0.36 - Math.min(0.24, i * 0.014), 0],
}
SHAPE.artist = SHAPE.title
/** Shapes that pack their beams tightly get dimmer ones, so the colours survive. */
const DIM = { bpm: 0.42, year: 0.55, length: 0.5, genre: 0.72, plays: 0.8 }

export default async function field(root) {
  await fillShelf()
  const lists = playlists(), all = albums.flatMap((a) => a.tracks), seen = new Set(), span = { Ambient: [60, 84], Classical: [62, 110], Techno: [120, 140], Electronic: [100, 128], Synthwave: [84, 118], Jazz: [78, 124], Indie: [90, 132] }
  for (const a of albums) { a.light = lightOf(a); a.tracks.forEach((t, i) => { const [lo, hi] = span[a.genre] ?? [80, 130]; t.no = i + 1; t.bpm = lo + (t.seed % (hi - lo + 1)); t.plays = Math.round(a.plays * (0.3 + (t.seed % 71) / 70)) }) } // tempo and plays per song are made up
  all.forEach((t, i) => { t.ix = i; t.r = (t.seed % 997) / 997 })
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length]); player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<canvas class="light" aria-hidden="true"></canvas>
    <header><div class="tabs" role="tablist"><button role="tab" data-v="songs">Songs</button><button role="tab" data-v="queue">Up next</button></div><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"><p class="count" aria-live="polite"></p><label>Sort <select aria-label="Sort by">${COLS.map((c) => `<option value="${c.k}">${c.name}</option>`).join('')}</select></label><button class="grow" aria-pressed="false">Taller list</button></header>
    <section class="dais" aria-label="Now playing"><div class="nm"><h1></h1><p class="by"></p><p class="ly"></p></div><div class="keys"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button><button class="here">Show in list</button></div><div class="map" aria-label="Jump to"></div><div class="tip" hidden></div></section>
    <div class="wave"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position"><span class="t0"></span><span class="t1"></span></div>
    <div class="mid-row"><div class="chips" aria-label="Filters"></div><div class="acts" hidden><p></p><button data-a="play">${icon.play}Play</button><button data-a="next">${icon.add}Play next</button><button data-a="drop">${icon.close}Remove</button><button data-a="clear">Clear</button></div></div>
    <div class="sheet"><div class="head"><span></span>${COLS.map((c) => `<button data-k="${c.k}" class="c-${c.k}">${c.name}<i></i></button>`).join('')}</div>
    <div class="scroll" role="grid" tabindex="0" aria-label="Songs" aria-multiselectable="true"><div class="rows"></div><p class="none">No songs match. Try fewer filters.</p></div></div>`
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], box = $('.scroll'), rows = $('.rows'), map = $('.map'), find = $('header input'), acts = $('.acts'), pp = $('.pp'), seek = $('.wave input'), stage = $('.dais'), tip = $('.tip'), cv = $('.light'), sel = new Set()
  const throwLight = await projector(cv)
  let view = 'songs', sort = COLS[2], down = false, picked = new Set(), only = null, items = [], cur = 0, anchor = 0, live = new Map(), bins = [], rowH = 46, small = false, touched = null, lineTo = null

  // ---- which songs, in which order
  const facets = [...genres.map((g) => ({ name: g, test: (t) => t.album.genre === g, kind: 'genre' })), { name: 'High-res', test: (t) => t.album.hires }, ...lists.map((l) => { const has = new Set(l.tracks); return { name: l.name, test: (t) => has.has(t) } })]
  $('.chips').append(...facets.map((f) => { f.b = el(`<button aria-pressed="false">${f.name}<i>${all.filter(f.test).length}</i></button>`); f.b.onclick = () => { picked.has(f) ? picked.delete(f) : picked.add(f); f.b.ariaPressed = picked.has(f); view = 'songs'; build() }; return f.b }))
  const narrow = (name, test) => { only = { name, test }; find.value = ''; view = 'songs'; build() }
  function build(keep) {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q), g = [...picked].filter((f) => f.kind), rest = [...picked].filter((f) => !f.kind), old = keep && items[cur]
    if (view === 'queue') items = player.queue.slice(player.i)
    else { const cmp = (a, b) => { const x = sort.get(a), y = sort.get(b); return (sort.num ? x - y : x.localeCompare(y)) * (down ? -1 : 1) || word(a.album.title).localeCompare(word(b.album.title)) || a.album.id.localeCompare(b.album.id) || a.no - b.no }; items = all.filter((t) => (!g.length || g.some((f) => f.test(t))) && rest.every((f) => f.test(t)) && (!only || only.test(t)) && (!q || hit(t.title) || hit(t.artist) || hit(t.album.title))).sort(cmp) }
    for (const s of [...sel]) if (!items.includes(s)) sel.delete(s); cur = anchor = old ? Math.max(0, items.indexOf(old)) : 0
    $('.only')?.remove(); if (only) { const b = el(`<button class="only" aria-pressed="true" aria-label="Stop filtering by ${only.name}">${only.name}${icon.close}</button>`); b.onclick = () => { only = null; build() }; $('.chips').prepend(b) }
    for (const b of $$('.tabs button')) b.ariaSelected = b.dataset.v === view; for (const b of $$('.head button')) { const on = view === 'songs' && b.dataset.k === sort.k; b.ariaSort = on ? (down ? 'descending' : 'ascending') : 'none'; b.disabled = view === 'queue' }
    $('header select').value = sort.k; root.dataset.sort = view === 'songs' ? sort.k : ''; root.dataset.extra = ['genre', 'bpm', 'plays'].includes(sort.k) ? sort.k : 'year'; $('.count').textContent = `${items.length.toLocaleString('en')} songs, ${long(total(items))}`; root.classList.toggle('empty', !items.length)
    bins = []; if (view === 'songs') for (const [i, t] of items.entries()) { const b = sort.bin(t); if (bins.at(-1)?.b !== b) bins.push({ b, i, n: 0 }); bins.at(-1).n++ }
    map.replaceChildren(...bins.map((x) => { x.el = el(`<button>${sort.tag ? sort.tag(x.b) : x.b}</button>`); x.el.setAttribute('aria-label', `${sort.name} ${x.b}, ${x.n} songs`); x.el.onclick = () => goTo(x.i); return x.el }))
    measure(); if (!keep) box.scrollTop = 0; paint(true); chosen(); shape()
  }
  const goTo = (i) => { cur = anchor = i; box.scrollTop = i * rowH; paint() }
  function measure() { const w = root.clientWidth; small = w < 640; root.classList.toggle('small', small); root.classList.toggle('mid', w < 1120 && !small); rowH = small ? 60 : 46; root.style.setProperty('--row', `${rowH}px`); rows.style.height = `${items.length * rowH}px` }
  const make = (t, i) => {
    const bars = rngBars(t.seed, 36).map((v, k) => `M${k * 3 + 1} ${(12 - v * 11).toFixed(1)}V${(12 + v * 11).toFixed(1)}`).join('')
    const r = el(`<div class="row" role="row" id="r${i}" aria-rowindex="${i + 1}" style="--c:${css(t.album.light)};top:${i * rowH}px"><button class="go" tabindex="-1" aria-label="Play ${t.title}"><img alt="" draggable="false" src="${t.album.coverUrl}">${icon.play}</button><span class="c-title"><b>${t.title}</b><small>${t.artist}</small></span><span class="c-artist"><button tabindex="-1">${t.artist}</button></span><span class="c-album"><button tabindex="-1">${t.album.title}</button></span><span class="c-genre">${t.album.genre}</span><span class="c-year">${t.album.year}</span><span class="c-bpm">${t.bpm}</span><span class="c-plays">${t.plays}</span><span class="c-length">${time(t.duration)}</span><svg class="c-wave" viewBox="0 0 108 24" aria-hidden="true"><path d="${bars}"/></svg></div>`)
    r.querySelector('.go').onclick = (e) => { e.stopPropagation(); play(i) }; r.querySelector('.c-artist button').onclick = (e) => { e.stopPropagation(); narrow(t.artist, (x) => x.artist === t.artist) }; r.querySelector('.c-album button').onclick = (e) => { e.stopPropagation(); narrow(t.album.title, (x) => x.album === t.album) }
    r.onclick = (e) => { const more = e.ctrlKey || e.metaKey; if (small && !e.shiftKey && !more) play(i); else pick(i, e.shiftKey, more) }; r.ondblclick = () => play(i); r.onpointerenter = () => { lineTo = i; still() }; r.onpointerleave = () => { if (lineTo === i) lineTo = null }; return r
  }
  function paint(fresh) {
    if (fresh) { live.clear(); rows.replaceChildren(); lineTo = null } const a = Math.max(0, Math.floor(box.scrollTop / rowH) - 3), b = Math.min(items.length, Math.ceil((box.scrollTop + box.clientHeight) / rowH) + 3)
    for (const [i, n] of live) if (i < a || i >= b) { n.remove(); live.delete(i) }
    for (let i = a; i < b; i++) { let n = live.get(i); if (!n) { n = make(items[i], i); live.set(i, n); rows.append(n) } n.classList.toggle('on', items[i] === player.track && (view !== 'queue' || i === 0)); n.ariaSelected = sel.has(items[i]); n.classList.toggle('cur', i === cur) }
    if (live.has(cur)) box.setAttribute('aria-activedescendant', `r${cur}`); still()
  }
  box.addEventListener('scroll', () => paint(), { passive: true })

  // ---- choosing and playing
  const play = (i) => { if (view === 'queue') player.play(player.queue, player.i + i); else player.play(items, i) }
  function pick(i, range, more) { if (!more && !range) sel.clear(); if (range) for (let k = Math.min(i, anchor); k <= Math.max(i, anchor); k++) sel.add(items[k]); else { sel.has(items[i]) && more ? sel.delete(items[i]) : sel.add(items[i]); anchor = i } cur = i; paint(); chosen() }
  function chosen() { const l = items.filter((t) => sel.has(t)); acts.hidden = !l.length; acts.firstChild.textContent = `${l.length} selected, ${long(total(l))}`; $('[data-a=drop]').hidden = view !== 'queue' }
  const reveal = () => { const y = cur * rowH, h = box.clientHeight; if (y < box.scrollTop) box.scrollTop = y; else if (y + rowH > box.scrollTop + h) box.scrollTop = y + rowH - h }
  /** Back to the song that's playing, dropping any filter that hides it. */
  const locate = () => { if (view === 'queue') { box.scrollTop = 0; return } if (!items.includes(player.track)) { for (const f of picked) f.b.ariaPressed = false; picked.clear(); only = null; find.value = ''; build() } cur = anchor = items.indexOf(player.track); box.scrollTop = (cur - 1) * rowH; paint() }
  $('.here').onclick = locate; $('.grow').onclick = (e) => { const v = root.classList.toggle('tall'); e.target.ariaPressed = v; reveal() }
  acts.onclick = (e) => { const a = e.target.closest('button')?.dataset.a, l = items.filter((t) => sel.has(t)); if (!a) return; if (a === 'play') player.play(l); if (a === 'next') { player.queue.splice(player.i + 1, 0, ...l); player.tell() } if (a === 'drop') player.queue = player.queue.filter((t, i) => i <= player.i || !sel.has(t)); sel.clear(); view === 'queue' ? build(true) : (paint(), chosen()); box.focus({ preventScroll: true }) }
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
  for (const b of $$('.head button')) b.onclick = () => order(COLS.find((c) => c.k === b.dataset.k)); $('header select').onchange = (e) => order(COLS.find((c) => c.k === e.target.value))

  // ---- the hologram: six numbers and a brightness per song, flying from the old shape to the new one
  const N = all.length, from = new Float32Array(N * 6), to = new Float32Array(N * 6), at = new Float32Array(N * 6), px = new Float32Array(N * 5); let began = -9, spin = 0, clock = 0, inks = new Float32Array(N * 3); all.forEach((t, i) => inks.set(t.album.light, i * 3))
  function shape() {
    from.set(at); began = clock; const k = view === 'queue' ? 'queue' : sort.k, n = items.length; for (const t of all) t.in = false
    let groups = bins; if (k === 'album') { groups = []; for (const [i, t] of items.entries()) { if (groups.at(-1)?.b !== t.album) groups.push({ b: t.album, i, n: 0 }); groups.at(-1).n++ } } if (k === 'queue') groups = [{ i: 0, n }]
    groups.forEach((x, b) => { for (let j = 0; j < x.n; j++) { const i = x.i + j, t = items[i], [a, r, y0, y1, out] = SHAPE[k]({ t, i, n, b, g: groups.length, j, c: x.n }); t.in = true; t.ang = a; to.set([a, r, y0, y1, out, 1], t.ix * 6) } })
    for (const t of all) if (!t.in) { const o = t.ix * 6; to[o] = from[o]; to[o + 1] = 0.3 + t.r * 0.9; to[o + 2] = -0.1; to[o + 3] = -0.095; to[o + 4] = 0; to[o + 5] = 0.12 }
    still()
  }
  let was, before, turned = -9, bars = [], said, near = null, sizes
  const still = () => { if (power.lite && was) frame(performance.now() / 1000) }
  const pos = () => { const W = cv.clientWidth, H = cv.clientHeight, s = stage.getBoundingClientRect(), o = root.getBoundingClientRect(), h = s.height; const R = Math.min(W * (small ? 0.44 : 0.455), h * 1.16); return (sizes = { W, H, R, sx: clamp((W * 0.36) / R, 1, 1.3), cx: s.left - o.left + s.width / 2, cy: s.top - o.top + h * (small ? 0.72 : 0.66), h, top: s.top - o.top }) }
  function frame(now) {
    clock = now; const { W, H, R, sx, cx, cy, h } = pos(); if (!throwLight || !W) return
    const lv = levels(48, now), bass = (lv[0] + lv[1] + lv[2]) / 3, mid = clamp(Math.floor(box.scrollTop / rowH + box.clientHeight / rowH / 2 - 0.5), 0, Math.max(0, items.length - 1)), lo = box.scrollTop / rowH - 0.5, hi = lo + box.clientHeight / rowH, lite = power.lite
    const turnBy = view === 'songs' && sort.k === 'plays' ? now * 0.1 : items[mid]?.ang ?? 0; let d = (turnBy - spin) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; spin += d * (lite ? 1 : 0.09)
    const threads = [], TL = 0.33, tall = small ? 0.62 : W < 1120 ? 0.74 : 1, dim = view === 'songs' ? DIM[sort.k] ?? 1 : 1, ct = Math.cos(TL), st = Math.sin(TL), p = (x, y, z) => { y *= tall; const Y = -y * ct + z * st, Z = (z * ct + y * st - 0.8) * R, k = 1100 / (1100 - Z); return [cx - W / 2 + x * R * sx * k, cy - H / 2 + Y * R * k, k] }, line = (a, b, w, c, g) => threads.push(a[0], a[1], 0, w * a[2], b[0], b[1], 0, 0, c[0] * g, c[1] * g, c[2] * g, 0)
    const ice = [0.45, 0.8, 1], ring = (r, y, w, g, n = 72) => { let a = p(0, y, r); for (let i = 1; i <= n; i++) { const q = p(Math.sin((i / n) * TAU) * r, y, Math.cos((i / n) * TAU) * r); line(a, q, w, ice, g * (0.45 + 0.55 * (Math.cos((i / n) * TAU) * 0.5 + 0.5))); a = q } }
    ring(1.13, -0.03, 2.4, 0.5); ring(0.3, 0, 2.2, 0.45); ring(0.12, 0, 6, 0.8 + bass * 0.5, 30)
    for (let i = 0; i < N; i++) { // the songs
      const o = i * 6, t = all[i], m = lite ? 1 : ease(clamp((now - began - t.r * 0.55) / 0.9, 0, 1)); for (let k = 0; k < 6; k++) at[o + k] = from[o + k] + (to[o + k] - from[o + k]) * m
      const fly = Math.sin(m * Math.PI), a = at[o] - spin, r = at[o + 1] + fly * 0.12 * (t.r - 0.3), x = Math.sin(a), z = Math.cos(a), lift = fly * 0.3 * t.r, y0 = at[o + 2] + lift; let y1 = at[o + 3] + lift, g = at[o + 5]
      if (root.dataset.sort === 'bpm' && player.on && !lite) y1 += 0.16 * m * Math.exp(-((now * t.bpm / 60) % 1) * 4) * at[o + 5]
      const A = p(x * r, y0, z * r), B = p(x * (r + at[o + 4]), y1, z * (r + at[o + 4])), hot = t === near || t === items[lineTo ?? -1], on = t === was; px[i * 5] = A[0] + W / 2; px[i * 5 + 1] = A[1] + H / 2; px[i * 5 + 2] = B[0] + W / 2; px[i * 5 + 3] = B[1] + H / 2; px[i * 5 + 4] = t.in ? z : -9
      g *= (0.42 + 0.5 * (z * 0.5 + 0.5)) * (t.in ? dim : 1) * (0.4 + 0.6 * Math.min(1, Math.abs(z) * 1.3)); line(A, B, hot || on ? 7 : 3.6, hot || on ? [1, 0.93, 0.75] : inks.subarray(i * 3, i * 3 + 3), hot || on ? 1.5 : g * 1.25); if (g > 0.3) line(B, B, 4.6, inks.subarray(i * 3, i * 3 + 3), g * 0.8)
      if (on && t.in) { const T = p(x * r, y1 + 0.3, z * r); line(B, T, 5, [1, 0.72, 0.3], 0.9) }
    }
    for (const [i, n] of live) if (i > lo && i < hi) n.style.setProperty('--on', 1)
    if (lineTo !== null && items[lineTo] && live.has(lineTo)) { const o = items[lineTo].ix * 5, b = live.get(lineTo).getBoundingClientRect(), f = root.getBoundingClientRect(); line([px[o] - W / 2, px[o + 1] - H / 2, 1], [b.left - f.left + 6 - W / 2, b.top - f.top + b.height / 2 - H / 2, 1], 3.4, [1, 0.85, 0.55], 1) }
    // what's playing, as a solid of light over the projector
    const S = Math.min(h * (small ? 0.42 : 0.54), 300), ch = lite ? 1 : clamp((now - turned) / 1.5, 0, 1), sy = cy - H / 2 - S * 0.68, X = cx - W / 2, foot = p(0, 0, 0); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + now * 0.12; line([foot[0] + Math.sin(a) * 9, foot[1], 1], [X + Math.sin(a) * S * 0.36, sy + S * 0.3 + Math.cos(a) * 8, 1], 5, ice, 0.13 + lv[i] * 0.16) }
    const L = was.album.light; throwLight({ yaw: 0, tilt: 0, time: now, bass, core: [X, cy - H / 2 - S * 0.4], reach: R * 0.8, tint: L.map((v, i) => v * 0.55 + ice[i] * 0.3), threads, clouds: [[small ? 110 : 150, [X, sy, 0, S, Math.sin(now * 0.25) * 0.3, 0, (before ?? was).album.layer, was.album.layer, 1, ch, 1.05, 1, SOLID[(before ?? was).album.genre] ?? 1, SOLID[was.album.genre] ?? 1, ch, now * 0.35]]] })
    // labels: each stands at the foot of its first song; the ones nearest the front win
    const put = [], front = bins.findLast((x) => x.i <= mid); for (const x of [...bins].sort((a, b) => (b === front) - (a === front) || px[items[b.i].ix * 5 + 4] - px[items[a.i].ix * 5 + 4])) { const s = items[Math.min(x.i + (x.n >> 1), items.length - 1)], o = s.ix * 5, loose = sort.k === 'plays', a = s.ang - spin, z = Math.cos(a), q = p(Math.sin(a) * 1.13, -0.03, z * 1.13), w = (x.w ??= x.el.offsetWidth), X2 = clamp((loose ? px[o] : q[0] + W / 2) - w / 2, 6, W - w - 6), Y2 = Math.min((loose ? px[o + 1] : q[1] + H / 2) - sizes.top - 11, h - 27), ok = !put.some(([a, b, c]) => X2 < a + c + 5 && X2 + w + 5 > a && Math.abs(Y2 - b) < 25); x.el.classList.toggle('off', !ok); x.el.ariaCurrent = x === front; if (ok) { put.push([X2, Y2, w]); x.el.style.transform = `translate(${X2.toFixed(1)}px,${Y2.toFixed(1)}px)` } }
    { const [c, w, q] = fitted($('.wave canvas')), n = Math.floor(w / 5), f = player.t / was.duration; for (let i = 0; i < n; i++) { const u = i / n, v = Math.max(1.5, bars[Math.floor(u * 260)] * q * 0.48 * (lite ? 1 : 0.8 + lv[i % 48] * 0.3)), done = u < f; c.fillStyle = done ? '#ffd9a0' : css(L); c.globalAlpha = done ? 1 : 0.5; c.fillRect(i * 5, q / 2 - v, 2.4, v * 2) } c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(f * w - 1.5, 0, 3, q) }
  }
  // touching the hologram
  const nearest = (e) => { const o = root.getBoundingClientRect(), x = e.clientX - o.left, y = e.clientY - o.top; let best = 15, hit = null; for (let i = 0; i < N; i++) { const k = i * 5, z = px[k + 4]; if (z < -2) continue; const dx = px[k + 2] - px[k], dy = px[k + 3] - px[k + 1], u = clamp(((x - px[k]) * dx + (y - px[k + 1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(px[k] + dx * u - x, px[k + 1] + dy * u - y) - z * 3; if (d < best) { best = d; hit = all[i] } } return [hit, x, y] }
  stage.onpointermove = (e) => { if (e.target !== stage) { near = null; tip.hidden = true; return } const [t, x, y] = nearest(e); stage.style.cursor = t ? 'pointer' : ''; if (t !== near) { near = t; tip.hidden = !t; if (t) tip.innerHTML = `<img alt="" src="${t.album.coverUrl}"><b>${t.title}</b><span>${t.artist}, ${t.album.year}</span>`; still() } if (t) tip.style.transform = `translate(${clamp(x + 16, 6, root.clientWidth - tip.offsetWidth - 6)}px,${clamp(y - sizes.top - 70, 0, sizes.h)}px)` }
  stage.onpointerleave = () => { near = null; tip.hidden = true; still() }; stage.onclick = (e) => { if (e.target !== stage) return; const [t] = nearest(e), i = items.indexOf(t); if (i >= 0) { pick(i); box.scrollTop = (i - 1) * rowH; paint() } }; stage.addEventListener('wheel', (e) => { box.scrollTop += e.deltaY }, { passive: true })

  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) { before = was; was = t; turned = clock; bars = rngBars(t.seed, 260); $('h1').textContent = t.title; $('.by').textContent = `${t.artist}, ${t.album.title}`; root.style.setProperty('--ink', css(t.album.light)); if (view === 'queue') build(true); else paint() }
    const v = verse(t), w = v[Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length))]; if (w !== said) $('.ly').textContent = said = w; $('.t0').textContent = time(player.t); $('.t1').textContent = `${time(t.duration)}, ${t.album.format}`; seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } still()
  }
  seek.oninput = () => player.seek(seek.value / 1000); { const [p, , n] = $$('.keys button'); p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }
  await document.fonts.ready; build(); player.subs.add(tell); tell(); new ResizeObserver(() => { measure(); paint(true) }).observe(root); locate(); everyFrame(frame); box.focus({ preventScroll: true })
}
