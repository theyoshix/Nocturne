// Terminals, refined. One big tablet carries the songs. The other devices stand at their own depths: the albums on slim terminals
// behind it, the player on a wide one in front. The row you're on lifts off the glass and overhangs both edges.
// The device drawing comes from term.js, which is saved as it was.
import './slate.css'
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), INK = '#f6ecd9', AMBER = '#ffb347', word = (s) => s.replace(/^The /, ''), letter = (s) => word(s)[0].toUpperCase()
/** The outline: cut corners, a step in the top edge and a bite out of each side. */
const outline = (w, h, c, o = 0) => { const k = c * 0.55, a = h * 0.6, b = h * 0.78, L = [[c, o], [w * 0.56, o], [w * 0.56 + k, o + k], [w - c - k, o + k], [w - o, c + k], [w - o, a], [w - o - k, a + k], [w - o - k, b], [w - o, b + k], [w - o, h - c], [w - c, h - o], [c, h - o], [o, h - c], [o, c]]; return `M${L.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z` }
const edge = (id, w, h, c, lit) => `<symbol id="${id}" viewBox="0 0 ${w} ${h}" overflow="visible"><path d="${outline(w, h, c)}" fill="url(#${lit ? 'body' : 'air'})" stroke="url(#${lit ? 'rim' : 'cold'})" stroke-width="${lit ? 1.3 : 0.9}"/><path d="${outline(w, h, c * 0.8, c * 0.32)}" fill="none" stroke="${INK}" stroke-opacity="${lit ? 0.22 : 0.12}" stroke-width=".7"/>
  <path d="M0 ${c * 2.4}V${c}L${c} 0H${c * 3}M${w} ${h - c * 2.2}V${h - c}L${w - c} ${h}M0 ${h - c * 2.2}V${h - c}L${c} ${h}" fill="none" stroke="#fff" stroke-width="${lit ? 2 : 1.3}"/>
  ${lit ? '' : '<!--'}<ellipse cx="${w / 2}" cy="${h}" rx="${w * 0.46}" ry="${c * 1.5}" fill="url(#pool)"/><rect x="${w / 2 - c * 1.3}" y="${h - c * 0.62}" width="${c * 2.6}" height="${c * 0.8}" fill="${AMBER}"/><rect x="${w / 2 - c * 0.8}" y="${h - c * 0.42}" width="${c * 1.6}" height="${c * 0.4}" fill="#fff6e0"/>${lit ? '' : `--><path d="M${w / 2 - c} ${h - 3}h${c * 2}" stroke="${INK}" stroke-opacity=".6" stroke-width="1.5"/>`}</symbol>`
/** A line drawing for each section, in a circle. */
const ring = (r) => `<circle cx="20" cy="20" r="${r}"/>`, poly = (n, r, t = -90) => `<path d="M${Array.from({ length: n }, (_, i) => { const a = (t + (i * 360) / n) * Math.PI / 180; return `${(20 + Math.cos(a) * r).toFixed(1)} ${(20 + Math.sin(a) * r).toFixed(1)}` }).join('L')}Z"/>`
const MARK = {
  All: '<path d="M12 12h6v6h-6zM22 12h6v6h-6zM12 22h6v6h-6zM22 22h6v6h-6z"/>', Ambient: ring(3) + ring(7) + ring(11), Classical: '<path d="M10 14h20M10 17h20M10 20h20M10 23h20M10 26h20"/><circle cx="17" cy="21.5" r="3" fill="currentColor"/>', Electronic: '<path d="M9 24v-8h6v8h6v-8h6v8h4"/>', Indie: poly(3, 11) + poly(3, 5),
  Jazz: '<circle cx="16" cy="18" r="6.5"/><circle cx="24" cy="18" r="6.5"/><circle cx="20" cy="24" r="6.5"/>', Synthwave: '<path d="M10 22a10 10 0 0 1 20 0zM10 25h20M12.500 28h15"/>', Techno: poly(6, 11) + '<path d="M20 9v22M10.500 14.500l19 11M10.500 25.500l19-11"/>', 'High-res': poly(4, 11) + poly(4, 6), Forgotten: ring(10) + '<path d="M20 13v7l5 4"/>',
}
const mark = (n, i = 0) => `<svg class="mk" viewBox="0 0 40 40">${ring(18.5)}${MARK[n] ?? poly(5 + (i % 4), 11) + poly(5 + (i % 4), 6, 90)}</svg>`

const COLS = [
  { k: 'title', name: 'Title', get: (t) => word(t.title), bin: (t) => letter(t.title) }, { k: 'artist', name: 'Artist', get: (t) => word(t.artist), bin: (t) => letter(t.artist) }, { k: 'album', name: 'Album', get: (t) => word(t.album.title), bin: (t) => letter(t.album.title) },
  { k: 'genre', name: 'Genre', get: (t) => t.album.genre, bin: (t) => t.album.genre }, { k: 'year', name: 'Year', num: 1, get: (t) => t.album.year, bin: (t) => t.album.year }, { k: 'bpm', name: 'Tempo', num: 1, get: (t) => t.bpm, bin: (t) => Math.floor(t.bpm / 10) * 10, tag: (b) => `${b} bpm` },
  { k: 'plays', name: 'Plays', num: 1, get: (t) => t.plays, bin: (t) => Math.floor(t.plays / 20) * 20, tag: (b) => `${b}+` }, { k: 'length', name: 'Length', num: 1, get: (t) => t.duration, bin: (t) => Math.floor(t.duration / 30) * 30, tag: (b) => time(b) },
]

export default async function slate(root) {
  await fillShelf()
  const lists = playlists(), all = albums.flatMap((a) => a.tracks), seen = new Set(), span = { Ambient: [60, 84], Classical: [62, 110], Techno: [120, 140], Electronic: [100, 128], Synthwave: [84, 118], Jazz: [78, 124], Indie: [90, 132] }
  for (const a of albums) a.tracks.forEach((t, i) => { const [lo, hi] = span[a.genre] ?? [80, 130]; t.no = i + 1; t.bpm = lo + (t.seed % (hi - lo + 1)); t.plays = Math.round(a.plays * (0.3 + (t.seed % 71) / 70)) }) // tempo and plays per song are made up
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length]); player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<div class="room"></div><svg class="defs" aria-hidden="true"><defs><linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="${INK}" stop-opacity=".55"/><stop offset=".7" stop-color="${INK}" stop-opacity=".5"/><stop offset="1" stop-color="${AMBER}"/></linearGradient><linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe0e6" stop-opacity=".05"/><stop offset=".7" stop-color="#0b0e10" stop-opacity=".22"/><stop offset="1" stop-color="${AMBER}" stop-opacity=".17"/></linearGradient><linearGradient id="cold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".3" stop-color="${INK}" stop-opacity=".4"/><stop offset="1" stop-color="${INK}" stop-opacity=".6"/></linearGradient><filter id="light" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1"><feColorMatrix values="1.08 0 0 0 .02  0 1.08 0 0 .02  0 0 1.08 0 .02  .55 .95 .4 0 -.06"/></filter><linearGradient id="air" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6f2f4" stop-opacity=".09"/><stop offset=".5" stop-color="#e6f2f4" stop-opacity=".015"/><stop offset="1" stop-color="#e6f2f4" stop-opacity=".05"/></linearGradient><radialGradient id="pool"><stop offset="0" stop-color="${AMBER}" stop-opacity=".75"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient></defs><g class="shapes"></g></svg>
    <div class="shelf" aria-label="Albums in this list"></div>
    <section class="tab"><svg class="edge"><use href="#s-tab"/></svg>
      <div class="bar"><div class="tabs" role="tablist"><button role="tab" data-v="songs">Songs</button><button role="tab" data-v="queue">Up next</button><button role="tab" data-v="words">Lyrics</button></div><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"><p class="count" aria-live="polite"></p><label>Sort <select aria-label="Sort by">${COLS.map((c) => `<option value="${c.k}">${c.name}</option>`).join('')}</select></label></div>
      <div class="acts" hidden><p></p><button data-a="play">${icon.play}Play</button><button data-a="next">${icon.add}Play next</button><button data-a="drop">${icon.close}Remove</button><button data-a="clear">Clear</button></div>
      <div class="head"><span></span>${COLS.map((c) => `<button data-k="${c.k}" class="c-${c.k}">${c.name}<i></i></button>`).join('')}</div>
      <div class="scroll" role="grid" tabindex="0" aria-label="Songs" aria-multiselectable="true"><div class="rows"></div><p class="none">No songs match. Try fewer filters.</p></div><div class="words" hidden></div></section>
    <div class="secs" aria-label="Filters"></div>
    <div class="map" aria-label="Jump to"><canvas></canvas><div class="mk-now"></div><div class="lb"></div></div>
    <section class="ply" aria-label="Now playing"><svg class="edge"><use href="#s-ply"/></svg><button class="pic here" aria-label="Show this song in the list"><img alt=""></button><div class="nm"><h1></h1><p class="by"></p><p class="ly"></p></div><p class="fmt"></p><canvas class="scope"></canvas>
      <canvas class="wv"></canvas><div class="wave"><input type="range" min="0" max="1000" aria-label="Position"></div><div class="t"><time></time><time></time></div>
      <div class="keys"><button class="rd" aria-label="Previous">${icon.prev}</button><button class="rd pp"></button><button class="rd" aria-label="Next">${icon.next}</button></div><div class="soon" aria-label="Next songs"></div></section>`
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], box = $('.scroll'), rows = $('.rows'), map = $('.map'), find = $('.bar input'), acts = $('.acts'), pp = $('.pp'), seek = $('.wave input'), sel = new Set()
  let view = 'songs', sort = COLS[2], down = false, picked = new Set(), only = null, items = [], cur = 0, anchor = 0, live = new Map(), bins = [], rowH = 44, small = false, G = null

  // ---- which songs, in which order
  const facets = [...genres.map((g) => ({ name: g, test: (t) => t.album.genre === g, kind: 'genre' })), { name: 'High-res', test: (t) => t.album.hires }, ...lists.map((l) => { const has = new Set(l.tracks); return { name: l.name, test: (t) => has.has(t) } })]
  $('.secs').append(...facets.map((f, i) => { f.b = el(`<button aria-pressed="false" title="${all.filter(f.test).length} songs">${mark(f.name, i)}<span>${f.name}</span></button>`); f.b.onclick = () => { picked.has(f) ? picked.delete(f) : picked.add(f); f.b.ariaPressed = picked.has(f); view = 'songs'; build() }; return f.b }))
  const narrow = (name, test) => { only = { name, test }; find.value = ''; view = 'songs'; build() }
  function build(keep) {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q), g = [...picked].filter((f) => f.kind), rest = [...picked].filter((f) => !f.kind), old = keep && items[cur]
    if (view === 'queue') items = player.queue.slice(player.i)
    else { const cmp = (a, b) => { const x = sort.get(a), y = sort.get(b); return (sort.num ? x - y : x.localeCompare(y)) * (down ? -1 : 1) || word(a.album.title).localeCompare(word(b.album.title)) || a.album.id.localeCompare(b.album.id) || a.no - b.no }; items = all.filter((t) => (!g.length || g.some((f) => f.test(t))) && rest.every((f) => f.test(t)) && (!only || only.test(t)) && (!q || hit(t.title) || hit(t.artist) || hit(t.album.title))).sort(cmp) }
    for (const s of [...sel]) if (!items.includes(s)) sel.delete(s); cur = anchor = old ? Math.max(0, items.indexOf(old)) : 0
    $('.only')?.remove(); if (only) { const b = el(`<button class="only" aria-pressed="true" aria-label="Stop filtering by ${only.name}">${only.name}${icon.close}</button>`); b.onclick = () => { only = null; build() }; $('.count').before(b) }
    for (const b of $$('.tabs button')) b.ariaSelected = b.dataset.v === view; for (const b of $$('.head button')) { const on = view === 'songs' && b.dataset.k === sort.k; b.ariaSort = on ? (down ? 'descending' : 'ascending') : 'none'; b.disabled = view === 'queue' }
    $('.bar select').value = sort.k; root.dataset.sort = view === 'songs' ? sort.k : ''; root.dataset.extra = ['genre', 'bpm', 'plays'].includes(sort.k) ? sort.k : 'year'; $('.count').innerHTML = `${items.length.toLocaleString('en')} songs<span>, ${long(total(items))}</span>`; root.classList.toggle('empty', !items.length)
    bins = []; if (view === 'songs') for (const [i, t] of items.entries()) { const b = sort.bin(t); if (bins.at(-1)?.b !== b) bins.push({ b, i, n: 0 }); bins.at(-1).n++ }
    root.dataset.view = view; $('.words').hidden = view !== 'words'
    measure(); if (!keep) box.scrollTop = 0; paint(true); chosen(); shelf(); ruler()
  }
  const goTo = (i) => { cur = anchor = i; box.scrollTop = i * rowH; paint() }
  function measure() { rowH = small ? 58 : 44; root.style.setProperty('--row', `${rowH}px`); rows.style.height = `${items.length * rowH}px` }
  const make = (t, i) => {
    const bars = rngBars(t.seed, 36).map((v, k) => `M${k * 3 + 1} ${(12 - v * 11).toFixed(1)}V${(12 + v * 11).toFixed(1)}`).join('')
    const r = el(`<div class="row" role="row" id="r${i}" aria-rowindex="${i + 1}" style="top:${i * rowH}px"><button class="go" tabindex="-1" aria-label="Play ${t.title}"><img alt="" draggable="false" src="${t.album.coverUrl}">${icon.play}</button><span class="c-title"><b>${t.title}</b><small>${t.artist}</small></span><span class="c-artist"><button tabindex="-1">${t.artist}</button></span><span class="c-album"><button tabindex="-1">${t.album.title}</button></span><span class="c-genre">${t.album.genre}</span><span class="c-year">${t.album.year}</span><span class="c-bpm">${t.bpm}</span><span class="c-plays">${t.plays}</span><span class="c-length">${time(t.duration)}</span><svg class="c-wave" viewBox="0 0 108 24" aria-hidden="true"><path d="${bars}"/></svg><button class="rd add" tabindex="-1" aria-label="Play ${t.title} next">${icon.add}</button></div>`)
    r.querySelector('.go').onclick = (e) => { e.stopPropagation(); play(i) }; r.querySelector('.c-artist button').onclick = (e) => { e.stopPropagation(); narrow(t.artist, (x) => x.artist === t.artist) }; r.querySelector('.c-album button').onclick = (e) => { e.stopPropagation(); narrow(t.album.title, (x) => x.album === t.album) }
    r.onclick = (e) => { const more = e.ctrlKey || e.metaKey; if (small && !e.shiftKey && !more) play(i); else pick(i, e.shiftKey, more) }; r.ondblclick = () => play(i); r.querySelector('.add').onclick = (e) => { e.stopPropagation(); player.queue.splice(player.i + 1, 0, t); player.tell(); ping() }; return r
  }
  function paint(fresh) {
    if (fresh) { live.clear(); rows.replaceChildren() } const a = Math.max(0, Math.floor(box.scrollTop / rowH) - 3), b = Math.min(items.length, Math.ceil((box.scrollTop + box.clientHeight) / rowH) + 3)
    for (const [i, n] of live) if (i < a || i >= b) { n.remove(); live.delete(i) }
    for (let i = a; i < b; i++) { let n = live.get(i); if (!n) { n = make(items[i], i); live.set(i, n); rows.append(n) } n.classList.toggle('on', items[i] === player.track && (view !== 'queue' || i === 0)); n.ariaSelected = sel.has(items[i]); n.classList.toggle('cur', i === cur) }
    if (live.has(cur)) box.setAttribute('aria-activedescendant', `r${cur}`); follow()
  }
  box.addEventListener('scroll', () => paint(), { passive: true })

  // ---- choosing and playing
  const play = (i) => { if (view === 'queue') player.play(player.queue, player.i + i); else player.play(items, i) }
  function pick(i, range, more) { if (!more && !range) sel.clear(); if (range) for (let k = Math.min(i, anchor); k <= Math.max(i, anchor); k++) sel.add(items[k]); else { sel.has(items[i]) && more ? sel.delete(items[i]) : sel.add(items[i]); anchor = i } cur = i; paint(); chosen() }
  function chosen() { const l = items.filter((t) => sel.has(t)); acts.hidden = !l.length; acts.firstChild.textContent = `${l.length} selected, ${long(total(l))}`; $('[data-a=drop]').hidden = view !== 'queue' }
  const reveal = () => { const y = cur * rowH, h = box.clientHeight; if (y < box.scrollTop) box.scrollTop = y; else if (y + rowH > box.scrollTop + h) box.scrollTop = y + rowH - h }
  /** Back to the song that's playing, dropping any filter that hides it. */
  const locate = () => { if (view === 'queue') { box.scrollTop = 0; return } if (!items.includes(player.track)) { for (const f of picked) f.b.ariaPressed = false; picked.clear(); only = null; find.value = ''; view = 'songs'; build() } cur = anchor = items.indexOf(player.track); box.scrollTop = (cur - 2) * rowH; paint() }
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

  // ---- the albums behind: whatever the list shows, in the same order
  let line = [], mid = 0, want = 0
  for (const a of albums) { a.b = el(`<div class="tile"><svg class="edge"><use class="c" href="#s-slab"/><use class="h" href="#s-hot"/></svg><img class="art" alt="" draggable="false" src="${a.coverUrl}"><b>${a.title}</b><button class="pick" aria-label="Show only ${a.title}, ${a.artist}"></button><button class="rd go" aria-label="Play ${a.title}">${icon.play}</button></div>`); a.b.querySelector('.pick').onclick = () => narrow(a.title, (t) => t.album === a); a.b.querySelector('.go').onclick = () => player.play(a.tracks) }
  function shelf() { line = [...new Set(items.map((t) => t.album))]; line.forEach((a, i) => { a.at = i }); $('.shelf').replaceChildren(...line.map((a) => a.b)); follow(); if (Math.abs(want - mid) > 9) mid = want; stand() }
  function stand() { if (!G) return; const n = Math.ceil(G.W / G.pitch / 2) + 1, c = clamp(mid, Math.min(G.fit / 2 - 0.5, (line.length - 1) / 2), Math.max((line.length - 1) / 2, line.length - 0.5 - G.fit / 2)); for (const a of line) { const d = a.at - c, off = Math.abs(d) > n; if (a.off !== off) { a.off = off; a.b.classList.toggle('off', off) } if (!off) a.b.style.transform = `translate3d(${(G.W / 2 + d * G.pitch - G.sw / 2).toFixed(1)}px,0,${(-Math.abs(d) * 7).toFixed(1)}px) rotateY(${clamp(-d * 5, -26, 26).toFixed(1)}deg)` } }
  function follow() { const first = Math.floor(box.scrollTop / rowH), here = live.has(cur) && cur >= first && cur < first + box.clientHeight / rowH ? cur : first + 1, a = items[clamp(here, 0, items.length - 1)]?.album; if (!a) return; want = a.at ?? 0; for (const x of line) { const s = x === a; if (x.s !== s) { x.s = s; x.b.classList.toggle('sel', s) } } if (power.lite) { mid = want; stand() } mark_() }

  // ---- the ruler on the right: every song in order, drawn as long as what you sorted by
  function ruler() {
    const [c, w, h] = fitted($('.map canvas')), n = items.length, val = { bpm: (t) => (t.bpm - 50) / 90, plays: (t) => t.plays / 175, length: (t) => t.duration / 345 }[sort.k] ?? ((t) => 0.12 + Math.min(1, t.plays / 90) * 0.7)
    map.classList.toggle('no', view !== 'songs' || !n); if (view !== 'songs' || !n) { $('.lb').replaceChildren(); return }
    c.fillStyle = INK; for (let y = 1; y < h; y += 4) { const i = Math.floor((y / h) * n); c.globalAlpha = 0.6; c.fillRect(0, y, 4 + val(items[i]) * (w - 6), 1.4) } c.globalAlpha = 1
    let last = -99; $('.lb').replaceChildren(...bins.map((x) => { const y = (x.i / n) * h; x.el = el(`<button style="top:${y.toFixed(1)}px" aria-label="${sort.name} ${x.b}, ${x.n} songs">${small ? String(x.b).slice(-2) : (sort.tag ? sort.tag(x.b) : x.b)}</button>`); x.y = y; x.el.onclick = () => goTo(x.i); const ok = y - last > 21; if (ok) last = y; x.el.classList.toggle('off', !ok); return x.el })); mark_()
  }
  function mark_() { if (!G || !items.length) return; const h = map.clientHeight, s = $('.mk-now'), H = items.length * rowH, first = Math.ceil(box.scrollTop / rowH - 0.4); s.style.top = `${(box.scrollTop / H) * h}px`; s.style.height = `${Math.max(5, Math.min(1, box.clientHeight / H) * h)}px`; const now = bins.findLast((x) => x.i <= first); for (const x of bins) if (x.el) x.el.ariaCurrent = x === now }
  const scrub = (e) => { const b = map.getBoundingClientRect(); box.scrollTop = clamp((e.clientY - b.top) / b.height, 0, 1) * items.length * rowH - box.clientHeight / 2 }
  map.onpointerdown = (e) => { if (e.target.closest('.lb button')) return; map.setPointerCapture(e.pointerId); scrub(e); map.onpointermove = scrub }; map.onpointerup = map.onpointercancel = () => { map.onpointermove = null }

  // ---- layout
  function layout() {
    const W = root.clientWidth, H = root.clientHeight; small = W < 640; const mid_ = W < 1120 && !small, gl = small ? 10 : 98, gr = small ? 40 : 110, top = small ? 176 : 148, ph = small ? 142 : 152, tw = W - gl - gr, th = H - top - ph + (small ? 0 : 12), pw = small ? W - 20 : tw - 20, sw = small ? 84 : 108, sh = 176
    G = { W, H, sw, pitch: sw + (small ? 8 : 14) }; G.fit = (W - 20) / G.pitch; for (const [k, v] of Object.entries({ gl, gr, top, ph, tw, th, pw, sw, sh })) root.style.setProperty(`--${k}`, `${v}px`)
    $('.shapes').innerHTML = edge('s-slab', sw, sh, 9) + edge('s-hot', sw, sh, 9, true) + edge('s-tab', tw, th, small ? 14 : 24, true).replace(/<ellipse.*?\/><rect.*?\/><rect.*?\/>/s, '') + edge('s-ply', pw, ph - 16, small ? 12 : 17, true); root.classList.toggle('small', small); root.classList.toggle('mid', mid_)
    measure(); paint(true); ruler(); stand(); again()
  }

  // ---- the player in front
  let was, bars = [], said, nudge = 0, px = 0, py = 0, sx = 0, sy = 0
  const ping = () => { nudge = 1; $('.soon').animate([{ filter: `drop-shadow(0 0 16px ${AMBER}) brightness(1.5)` }, { filter: 'none' }], 700) }
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) { was = t; bars = rngBars(t.seed, 300); $('.pic img').src = t.album.coverUrl; $('h1').textContent = t.title; $('.by').textContent = `${t.artist}, ${t.album.title}`; const [a, b] = t.album.format.split(' '); $('.fmt').innerHTML = `<b>${b}</b>${a}`; for (const x of albums) x.b.classList.toggle('live', x === t.album); $('.words').innerHTML = verse(t).map((v) => `<p>${v}</p>`).join(''); if (view === 'queue') build(true); else paint() }
    const soon = player.queue.slice(player.i + 1, player.i + 4), key = soon.map((s) => s.id).join(); if (key !== $('.soon').dataset.k) { $('.soon').dataset.k = key; $('.soon').replaceChildren(...soon.map((s, i) => { const b = el(`<button aria-label="Play ${s.title}, up next" title="${s.title}, ${s.artist}"><img alt="" src="${s.album.coverUrl}"></button>`); b.onclick = () => player.play(player.queue, player.i + 1 + i); return b })); if (view === 'queue') build(true) }
    const v = verse(t), k = Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length)); if (v[k] + view + t.id !== said) { said = v[k] + view + t.id; $('.ly').textContent = v[k]; $$('.words p').forEach((p, i) => p.classList.toggle('on', i === k)); if (view === 'words') $('.words .on')?.scrollIntoView({ block: 'center' }) }
    const [a, b] = $$('.t time'); a.textContent = time(player.t); b.textContent = time(t.duration); seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } again()
  }
  const again = () => { if (power.lite && was) draw(performance.now() / 1000) }
  function draw(now) {
    if (!was || !G) return; const lite = power.lite, lv = levels(40, now), f = player.t / was.duration
    { const [c, w, h] = fitted($('.wv')), n = Math.floor(w / 5); for (let i = 0; i < n; i++) { const u = i / n, v = Math.max(1.5, bars[Math.floor(u * 300)] * h * 0.42 * (lite ? 1 : 0.8 + lv[i % 40] * 0.35)); c.fillStyle = u < f ? AMBER : INK; c.globalAlpha = u < f ? 1 : 0.5; c.fillRect(i * 5, h / 2 - v, 2, v * 2) } c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(f * w - 1, 0, 2, h); c.fillRect(f * w - 5, 0, 10, 2.5) }
    if ($('.scope').clientHeight > 20) { const [c, w, h] = fitted($('.scope')), r = h / 2 - 9; c.translate(w / 2, h / 2); c.strokeStyle = INK; c.globalAlpha = 0.5; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, h / 2 - 1, 0, 7); c.stroke(); c.globalAlpha = 1; c.strokeStyle = AMBER; c.lineWidth = 1.8; c.beginPath(); for (let i = 0; i <= 80; i++) { const a = (i / 80) * Math.PI * 2, v = r * 0.72 + lv[(i * 7) % 40] * r * 0.42 * (i % 2 ? 1 : -0.4); c[i ? 'lineTo' : 'moveTo'](Math.sin(a) * v, -Math.cos(a) * v) } c.stroke() }
    if (lite) return; if (Math.abs(want - mid) > 0.002) { mid += (want - mid) * 0.14; stand() }
    if (Math.abs(px - sx) + Math.abs(py - sy) > 0.002) { sx += (px - sx) * 0.08; sy += (py - sy) * 0.08; root.style.setProperty('--px', sx.toFixed(3)); root.style.setProperty('--py', sy.toFixed(3)) }
  }
  root.onpointermove = (e) => { px = e.clientX / G.W - 0.5; py = e.clientY / G.H - 0.5 }
  seek.oninput = () => player.seek(seek.value / 1000); { const [p, , n] = $$('.keys button'); p.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); n.onclick = () => player.go(1) }
  await document.fonts.ready; layout(); build(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); locate(); mid = want; stand(); everyFrame(draw); box.focus({ preventScroll: true })
}
