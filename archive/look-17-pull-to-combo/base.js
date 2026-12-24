// Shared by the sixth set. Each of those scenes is a place built around one idea, so there's no shared layout here:
// only the song list itself (sorting, filtering, finding), what's playing, and the WebGL plumbing.
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import './base.css'
import { albums, el, everyFrame, fillShelf, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'
import { hash, rng } from '/src/lib/random.ts'
export { albums, el, everyFrame, genres, hash, icon, levels, long, player, playlists, power, rng, rngBars, shuffled, time, total, verse }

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

/** Where the pointer is, eased, from -1 to 1 each way. Still in Lite. */
export function lean(root) {
  const at = { x: 0, y: 0, tx: 0, ty: 0, px: -999, py: -999, step() { if (power.lite) { at.x = at.y = 0; return false } at.x += (at.tx - at.x) * 0.06; at.y += (at.ty - at.y) * 0.06; return Math.abs(at.tx - at.x) + Math.abs(at.ty - at.y) > 0.001 } }
  root.addEventListener('pointermove', (e) => { const b = root.getBoundingClientRect(); at.px = e.clientX - b.left; at.py = e.clientY - b.top; if (e.pointerType === 'mouse') { at.tx = (at.px / b.width) * 2 - 1; at.ty = (at.py / b.height) * 2 - 1 } })
  root.addEventListener('pointerleave', () => { at.px = at.py = -999; at.tx = at.ty = 0 }); return at
}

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
    show(i, mid) { const y = i * list.h, H = box.clientHeight; if (mid) box.scrollTop = y - H * 0.3; else if (y < box.scrollTop) box.scrollTop = y; else if (y + list.h > box.scrollTop + H) box.scrollTop = y + list.h - H; list.paint() },
  }
  box.addEventListener('scroll', () => list.paint(), { passive: true }); return list
}

// ---- WebGL
const FULL = '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID << 1 & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }'
/** A canvas drawn by the graphics card. `scale` draws it smaller than the screen, for things that are soft anyway. */
export function gpu(cv) {
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null
  const program = (frag, vert = FULL) => {
    const p = gl.createProgram(), at = {}
    for (const [kind, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(kind); gl.shaderSource(s, src.startsWith('#') ? src : `#version 300 es\nprecision highp float; precision highp sampler2DArray;\n${src}`); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s) }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    const U = (n) => (at[n] ??= gl.getUniformLocation(p, n))
    return { p, U, use() { gl.useProgram(p) }, set(o) { for (const [n, v] of Object.entries(o)) typeof v === 'number' ? gl.uniform1f(U(n), v) : v.length > 4 || v.each ? gl[`uniform${v.each ?? 4}fv`](U(n), v) : gl[`uniform${v.length}f`](U(n), ...v) }, int(o) { for (const [n, v] of Object.entries(o)) gl.uniform1i(U(n), v) } }
  }
  const G = {
    gl, program, w: 0, h: 0, k: 1,
    fit(scale = 1) { G.w = cv.clientWidth; G.h = cv.clientHeight; G.k = Math.min(devicePixelRatio, 2) * scale; const w = Math.max(1, Math.round(G.w * G.k)), h = Math.max(1, Math.round(G.h * G.k)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h } gl.viewport(0, 0, w, h) },
    full() { gl.drawArrays(gl.TRIANGLES, 0, 3) },
    /** Every album's cover in one stack of textures, in the order of `albums`. */
    covers(unit, size, ready) {
      const tex = gl.createTexture(), kind = gl.TEXTURE_2D_ARRAY; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); gl.texStorage3D(kind, Math.log2(size) + 1, gl.RGBA8, size, size, albums.length); gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(kind, w, gl.CLAMP_TO_EDGE)
      const load = Promise.all(albums.map(async (a, i) => { const b = await createImageBitmap(await (await fetch(a.coverUrl)).blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' }); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); gl.texSubImage3D(kind, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close() }))
      return load.then(() => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); gl.generateMipmap(kind); ready?.() })
    },
    /** A texture filled from a picture or canvas, again whenever `put` is called. */
    picture(unit, { mips = true, repeat } = {}) {
      const tex = gl.createTexture(); const bind = () => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex) }
      bind(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); if (mips) gl.generateMipmap(gl.TEXTURE_2D)
      return { put(src) { bind(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); if (mips) gl.generateMipmap(gl.TEXTURE_2D) } }
    },
  }
  return G
}
const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
/** A CSS colour as three numbers from 0 to 1. */
export const rgb = (c) => { probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255) }

/** Bits every shader here uses. Places are measured as CSS does: pixels, y down, z towards you. */
export const GLSL = `
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
float box2(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
mat3 rotY(float a) { float s = sin(a), c = cos(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
mat3 rotX(float a) { float s = sin(a), c = cos(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
vec3 film(vec3 c) { c = max(c, 0.); return c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); }
`
