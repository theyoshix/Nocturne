// Shared by the seventh set: glass panes with real depth that cost nothing while they sit still.
// Depth is CSS 3D: one element (the world) stands at an angle, with things inside it at their own distances. No WebGL, and no
// drawing loop: something is only redrawn when you do something, or twice a second for the song's position.
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import './depth.css'
import { albums, el, fillShelf, genres, icon, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { hash, rng } from '/src/lib/random.ts'
export { albums, el, genres, hash, icon, long, player, playlists, power, rng, rngBars, shuffled, time, total, verse }

export const SPARK = '#ff9a5c', clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k
export const ramp = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
const word = (s) => s.replace(/^The /, ''), letter = (s) => word(s)[0].toUpperCase()
/** What songs can be sorted by. `bin` groups them, `say` puts a group into words. */
export const COLS = [
  { k: 'title', name: 'Title', get: (t) => word(t.title), bin: (t) => letter(t.title) }, { k: 'artist', name: 'Artist', get: (t) => word(t.artist), bin: (t) => t.artist, short: (b) => letter(b) }, { k: 'album', name: 'Album', get: (t) => word(t.album.title), bin: (t) => letter(t.album.title) },
  { k: 'genre', name: 'Genre', get: (t) => t.album.genre, bin: (t) => t.album.genre }, { k: 'year', name: 'Year', num: 1, get: (t) => t.album.year, bin: (t) => t.album.year }, { k: 'bpm', name: 'Tempo', num: 1, get: (t) => t.bpm, bin: (t) => Math.floor(t.bpm / 5) * 5 },
  { k: 'plays', name: 'Plays', num: 1, get: (t) => t.plays, bin: (t) => (t.plays < 10 ? t.plays : Math.floor(t.plays / 10) * 10) }, { k: 'length', name: 'Length', num: 1, get: (t) => t.duration, bin: (t) => Math.floor(t.duration / 15) * 15, short: time },
]
export const col = (k) => COLS.find((c) => c.k === k)
/** A song's value in a column, as it should be read. */
export const value = (t, k) => ({ title: t.title, artist: t.artist, album: t.album.title, genre: t.album.genre, year: t.album.year, bpm: `${t.bpm} bpm`, plays: t.plays === 1 ? '1 play' : `${t.plays} plays`, length: time(t.duration) })[k]

/** The whole collection as one list. Scenes listen with `subs` and draw it however they like. */
export async function library({ sort = 'album' } = {}) {
  await fillShelf()
  const all = albums.flatMap((a) => a.tracks), span = { Ambient: [60, 84], Classical: [62, 110], Techno: [120, 140], Electronic: [100, 128], Synthwave: [84, 118], Jazz: [78, 124], Indie: [90, 132] }, seen = new Set(), tests = new Map(), place = new Map()
  albums.forEach((a, n) => { a.n = n; a.tracks.forEach((t, i) => { const [lo, hi] = span[a.genre] ?? [80, 130]; t.no = i + 1; t.bpm = lo + (t.seed % (hi - lo + 1)); t.plays = Math.round(a.plays * (0.3 + (t.seed % 71) / 70)) }) }) // tempo and plays per song are made up
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length]); player.i = 0; player.t = 61; player.on = true
  const lib = {
    all, items: [], bins: [], sort: col(sort), down: false, q: '', subs: new Set(), tests,
    build() {
      const { sort: s, down, q } = lib, w = q.toLowerCase().trim(), has = (v) => v.toLowerCase().includes(w), flip = down ? -1 : 1
      const cmp = (a, b) => { const x = s.get(a), y = s.get(b); return (s.num ? x - y : x.localeCompare(y)) * flip || word(a.album.title).localeCompare(word(b.album.title)) || a.album.n - b.album.n || a.no - b.no }
      lib.items = all.filter((t) => [...tests.values()].every((f) => f(t)) && (!w || has(t.title) || has(t.artist) || has(t.album.title))).sort(cmp)
      lib.bins = []; for (const [i, t] of lib.items.entries()) { const b = s.bin(t); if (lib.bins.at(-1)?.b !== b) lib.bins.push({ b, i, n: 0, text: String(s.short?.(b) ?? b), full: s.k === 'length' ? time(b) : String(b) }); lib.bins.at(-1).n++ }
      place.clear(); lib.items.forEach((t, i) => place.set(t, i)); for (const f of lib.subs) f()
    },
    order(k, down = lib.sort.k === k ? !lib.down : k === 'plays') { lib.sort = col(k); lib.down = down; lib.build() },
    /** Adds, swaps or (without a test) drops one filter. */
    only(name, test) { test ? tests.set(name, test) : tests.delete(name); lib.build() },
    find(q) { lib.q = q; lib.build() },
    /** Where a song is in the list, or -1. */
    at: (t) => place.get(t) ?? -1,
    binOf: (i) => Math.max(0, lib.bins.findLastIndex((b) => b.i <= i)),
  }
  lib.build(); return lib
}

/** Keeps anything marked data-n up to date with the playing song, and wires up anything marked data-do. */
export function playing(root, onTrack) {
  let was, line
  for (const b of root.querySelectorAll('[data-do]')) { const d = b.dataset.do; if (d === 'seek') b.oninput = () => player.seek(b.value / 1000); else b.addEventListener('click', () => (d === 'toggle' ? player.toggle() : player.go(d === 'next' ? 1 : -1))) }
  const put = (k, v) => { for (const n of root.querySelectorAll(`[data-n=${k}]`)) if (n.textContent !== v) n.textContent = v }
  const tell = () => {
    const t = player.track; if (!t) return; const next = player.queue[player.i + 1], v = verse(t)[Math.min(11, Math.floor((player.t / t.duration) * 12))]
    if (t !== was) { was = t; put('title', t.title); put('artist', t.artist); put('album', t.album.title); put('by', `${t.artist}, ${t.album.title}`); put('long', time(t.duration)); put('format', t.album.format); for (const i of root.querySelectorAll('img[data-n=cover]')) i.src = t.album.coverUrl; onTrack?.(t) }
    put('next', next?.title ?? 'nothing else'); put('time', time(player.t)); put('left', time(t.duration - player.t)); if (v !== line) put('line', (line = v))
    for (const s of root.querySelectorAll('[data-do=seek]')) { s.value = (player.t / t.duration) * 1000; s.ariaValueText = `${time(player.t)} of ${time(t.duration)}` }
    const say = player.on ? 'Pause' : 'Play'; for (const b of root.querySelectorAll('[data-do=toggle]')) if (b.ariaLabel !== say) { b.ariaLabel = say; b.innerHTML = player.on ? icon.pause : icon.play }
  }
  player.subs.add(tell); tell(); return () => { was = null; tell() }
}
export const buttons = `<div class="tri"><button data-do="prev" aria-label="Previous">${icon.prev}</button><button data-do="toggle"></button><button data-do="next" aria-label="Next">${icon.next}</button></div>`

/** A long list that only draws the rows on screen. `make(i)` gives row i; `mark(row, i)` keeps it up to date. */
export function rowList(box, { h, make, mark, moved }) {
  const rows = el('<div class="long"></div>'), live = new Map(); box.append(rows)
  const list = {
    n: 0, h, get first() { return box.scrollTop / list.h },
    paint(fresh) {
      if (fresh) { live.clear(); rows.replaceChildren() } const a = Math.max(0, Math.floor(box.scrollTop / list.h) - 2), b = Math.min(list.n, Math.ceil((box.scrollTop + box.clientHeight) / list.h) + 2)
      for (const [i, r] of live) if (i < a || i >= b) { r.remove(); live.delete(i) }
      for (let i = a; i < b; i++) { let r = live.get(i); if (!r) { r = make(i); r.style.top = `${i * list.h}px`; r.style.height = `${list.h}px`; live.set(i, r); rows.append(r) } mark?.(r, i) } moved?.(list)
    },
    set(n, h2 = list.h) { list.n = n; list.h = h2; rows.style.height = `${n * h2}px`; list.paint(true) },
    /** Brings row i into view, or puts it a third of the way down. */
    show(i, mid) { const y = i * list.h, H = box.clientHeight; if (mid) box.scrollTop = Math.max(0, i - Math.floor((H * 0.3) / list.h)) * list.h; else if (y < box.scrollTop) box.scrollTop = y; else if (y + list.h > box.scrollTop + H) box.scrollTop = y + list.h - H; list.paint() },
  }
  box.addEventListener('scroll', () => list.paint(), { passive: true }); return list
}


/** Stands the world at a fixed angle. It never follows the pointer: what you're aiming at has to stay put. */
export const pose = (world, rx = 0, ry = 0) => { world.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)` }

/** The room behind the glass, painted once. */
export function room(kind) {
  const cv = document.createElement('canvas'), W = (cv.width = 1200), H = (cv.height = 900), c = cv.getContext('2d'), r = rng(hash(kind)), hy = H * 0.63
  const wash = (x, y, s, col2) => { const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, col2); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, 0, W, H) }
  c.fillStyle = '#07141f'; c.fillRect(0, 0, W, H); wash(W * 0.5, hy, 820, '#15506c'); wash(W * 0.2, H * 0.2, 520, '#1b4a6a88')
  c.filter = 'blur(3px)'
  if (kind === 'hall') {
    for (let i = 9; i > 0; i--) { const k = 1 / (1 + (9 - i) * 0.62), w = W * 1.15 * k, h = H * 1.1 * k, x = W / 2 - w / 2, y = H * 0.47 - h * 0.5; c.fillStyle = `rgba(${12 + (9 - i) * 5},${40 + (9 - i) * 13},${58 + (9 - i) * 15},1)`; c.fillRect(x, y, w, h); c.strokeStyle = `rgba(150,225,250,${0.32 + (9 - i) * 0.05})`; c.lineWidth = Math.max(1.5, 9 * k); c.strokeRect(x, y, w, h) }
  } else {
    // A wall of tall windows onto an evening sky, or of panels
    for (let i = 0; i < 9; i++) { const x = i * 140 - 30, g = c.createLinearGradient(0, 60, 0, hy); kind === 'loft' ? (g.addColorStop(0, '#12405c'), g.addColorStop(0.6, '#3b87a6'), g.addColorStop(1, '#7dbcd0')) : (g.addColorStop(0, '#0a2131'), g.addColorStop(1, '#14435a')); c.fillStyle = g; c.fillRect(x, 60, 122, hy - 74) }
    if (kind === 'loft') { c.fillStyle = '#123a50'; for (let x = 0; x < W; ) { const w = r.range(26, 80), h = r.range(40, 190); c.fillRect(x, hy - 14 - h, w, h); x += w } c.fillStyle = '#07141fee'; for (let i = 0; i < 10; i++) c.fillRect(i * 140 - 48, 40, 18, hy); c.fillRect(0, 255, W, 9) }
    c.fillStyle = '#081824'; c.fillRect(0, hy - 14, W, H); const g = c.createLinearGradient(0, hy, 0, H); g.addColorStop(0, kind === 'loft' ? '#2a647c' : '#153f54'); g.addColorStop(1, '#050d15'); c.fillStyle = g; c.fillRect(0, hy - 4, W, H)
    c.strokeStyle = '#0a1c2a90'; c.lineWidth = 3; for (let i = -16; i <= 16; i++) { c.beginPath(); c.moveTo(W / 2 + i * 60, hy); c.lineTo(W / 2 + i * 260, H); c.stroke() }
  }
  c.filter = 'none'; for (let i = 0; i < 14; i++) { const x = r.range(0, W), y = r.range(H * 0.1, H * 0.6), s = r.range(8, 26); c.fillStyle = `rgba(${r.pick(['140,220,250', '110,190,255', '190,240,255'])},${r.range(0.06, 0.2)})`; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill() }
  const v = c.createRadialGradient(W / 2, H * 0.48, H * 0.3, W / 2, H * 0.5, W * 0.72); v.addColorStop(0, '#02070c00'); v.addColorStop(1, '#02070ca8'); c.fillStyle = v; c.fillRect(0, 0, W, H); cv.className = 'room'; return cv
}

const fit = (cv) => { const k = Math.min(devicePixelRatio, 1.5), w = cv.offsetWidth, h = cv.offsetHeight; if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k) } const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h); return [c, w, h] }
/** The song's shape, which is also how you move through it. */
export function wave() {
  const box = el('<div class="wv"><canvas></canvas><input type="range" min="0" max="1000" data-do="seek" aria-label="Position in song"></div>'), cv = box.firstChild; let of, shape, last
  const draw = (force) => {
    const t = player.track; if (!t || !cv.offsetWidth) return; const n = Math.floor(cv.offsetWidth / 4), f = player.t / t.duration, at = Math.round(f * n * 4); if (force !== true && of === t && at === last) return
    if (of !== t) { of = t; shape = rngBars(t.seed, 400) } last = at; const [c, w, h] = fit(cv)
    for (let i = 0; i < n; i++) { const v = Math.max(2, shape[Math.floor((i / n) * 400)] * h * 0.94); c.fillStyle = i / n < f ? '#dff7ff' : '#7fcbe466'; c.fillRect(i * 4, (h - v) / 2, 2.4, v) } c.fillStyle = SPARK; c.fillRect(f * w - 1, 0, 2.5, h)
  }
  player.subs.add(draw); new ResizeObserver(() => draw(true)).observe(box); return box
}
export { fit }

/** The song table: click a heading to sort, a row to play, + to play it next. Arrow keys and Enter work too. */
export function songTable(lib, { h = 40, pick }) {
  const box = el('<section class="table" aria-label="Songs"><div class="heads"></div><div class="body" tabindex="0" role="listbox" aria-label="Songs"></div></section>'), heads = box.firstChild, body = box.lastChild; let cols = [], at = 0
  const list = rowList(body, {
    h, make(i) { const t = lib.items[i], r = el(`<div class="row" role="option"><img alt="" src="${t.album.coverUrl}">${cols.map((c) => `<span class="c-${c}">${value(t, c)}</span>`).join('')}<button class="plus" tabindex="-1" aria-label="Play ${t.title.replaceAll('"', '')} next" title="Play next">${icon.add}</button></div>`)
      r.onclick = (e) => { at = i; if (e.target.closest('.plus')) { player.queue.splice(player.i + 1, 0, t); player.tell(); r.classList.add('did'); setTimeout(() => r.classList.remove('did'), 700) } else player.play(lib.items, i); list.paint() }; return r },
    mark(r, i) { r.classList.toggle('on', lib.items[i] === player.track); r.classList.toggle('at', i === at); r.ariaSelected = i === at },
  })
  const top = () => { heads.innerHTML = '<i></i>' + cols.map((c) => `<button class="c-${c}" data-k="${c}" aria-pressed="${lib.sort.k === c}">${col(c).name}${lib.sort.k === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join('') + '<i></i>'; for (const b of heads.querySelectorAll('button')) b.onclick = () => lib.order(b.dataset.k) }
  const fresh = () => { top(); list.set(lib.items.length); const p = lib.at(player.track); at = Math.max(0, p); list.show(at, true); if (!lib.items.length) body.firstChild.append(el('<p class="none">Nothing matches. Clear the search or a filter.</p>')) }
  const size = () => { const want = pick(box.offsetWidth); if (want.join() !== cols.join()) { cols = want; box.style.setProperty('--cols', cols.map((c) => ({ title: 'minmax(0,1.5fr)', artist: 'minmax(0,1fr)', album: 'minmax(0,1.1fr)', genre: '92px', year: '52px', bpm: '74px', plays: '74px', length: '56px' })[c]).join(' ')); fresh() } else list.paint() }
  body.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key]; if (d) { at = clamp(at + d, 0, lib.items.length - 1); list.show(at) } else if (e.key === 'Enter' && lib.items[at]) player.play(lib.items, at); else return; e.preventDefault() }
  let was; player.subs.add(() => { if (was !== player.track) { was = player.track; list.paint() } }); lib.subs.add(fresh); new ResizeObserver(size).observe(body); box.list = list; box.jump = (i) => { at = i; list.show(i, true) }; return box
}
/** Search, a genre filter, and how much is showing. */
export function tools(lib) {
  const box = el(`<div class="tools"><input type="search" placeholder="Search" aria-label="Search songs"><select aria-label="Genre"><option value="">All genres</option>${genres.map((g) => `<option>${g}</option>`).join('')}</select><span></span></div>`), [q, g, n] = box.children
  q.oninput = () => lib.find(q.value); g.onchange = () => lib.only('genre', g.value && ((t) => t.album.genre === g.value))
  const say = () => { n.textContent = `${lib.items.length} songs, ${long(total(lib.items))}` }; lib.subs.add(say); say(); return box
}
/** Space plays and pauses, / searches. */
export const keys = (root, more) => document.addEventListener('keydown', (e) => { if (e.target.matches('input, select') || e.ctrlKey || e.altKey || e.metaKey) return; if (e.key === ' ' && !e.target.matches('button')) player.toggle(); else if (e.key === '/') root.querySelector('[type=search]')?.focus(); else if (!more?.(e)) return; e.preventDefault() })

/** One clear block of glass, `deep` pixels thick. Put things on its face, or inside it. */
export function block(root, kind, deep) {
  root.append(el(`<div class="d3 slab"><div class="world"><div class="back glass"></div><i class="side l"></i><i class="side r"></i><i class="side t"></i><i class="side b"></i><div class="face"></div></div></div>`)); root.firstElementChild.prepend(room(kind)); const world = root.querySelector('.world'); world.style.setProperty('--D', `${deep}px`)
  const size = () => { const w = root.clientWidth, h = root.clientHeight, m = w < 600 ? 12 : 30, x = w > 1050 ? 70 : m; root.classList.toggle('wide', w > 1050); root.classList.toggle('sm', w < 600); world.style.left = `${x}px`; world.style.top = `${m}px`; world.style.setProperty('--W', `${w - x * 2}px`); world.style.setProperty('--H', `${h - m * 2}px`) }
  size(); new ResizeObserver(size).observe(root); return { world, face: root.querySelector('.face') }
}
/** The player as one line: what's playing, the buttons, and the song's shape. */
export const strip = () => { const s = el(`<footer class="strip"><img data-n="cover" alt=""><div class="txt"><b data-n="title"></b><span data-n="by"></span></div>${buttons}<p><span data-n="time"></span> of <span data-n="long"></span></p></footer>`); s.insertBefore(wave(), s.lastChild); return s }
export const nextUp = (t) => { player.queue.splice(player.i + 1, 0, t); player.tell() }
