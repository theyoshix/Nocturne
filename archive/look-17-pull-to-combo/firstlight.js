// First light: your albums cover the wall of a dark hall. What you've never heard is unlit glass; every song you listen to fills its album
// with a little more light, from the floor up. The pointer is a torch, and one button takes you somewhere dark.
import { albums, buttons, clamp, el, everyFrame, GLSL, gpu, hash, icon, lean, levels, library, mix, player, playing, power, ramp, rng, rngBars, rowList, SPARK, time, value } from './base.js'
import { fitted } from '../shared.js'
import './firstlight.css'

const SORTS = [['dark', 'Unheard first'], ['plays', 'Most played'], ['album', 'Album'], ['artist', 'Artist'], ['title', 'Title'], ['genre', 'Genre'], ['year', 'Year'], ['bpm', 'Tempo'], ['length', 'Length']]
const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; uniform vec2 view, mid; uniform float P, base, flip, grow; uniform mat3 M; out vec2 uv; out vec3 at; flat out vec4 B; flat out float half_;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); uv = c; vec2 q = (c * 2. - 1.) * a0.w * grow; vec3 p = vec3(a0.xy + q, a0.z); at = p; if (flip > .5) p.y = 2. * base - p.y; vec3 v = M * p; float w = (P - v.z) / P; vec2 s = mid + v.xy / w; B = a1; half_ = a0.w; gl_Position = vec4(vec2(s.x / view.x * 2. - 1., 1. - s.y / view.y * 2.) * w, 0, w); }`
const PANE = `${GLSL}
uniform sampler2DArray art; uniform vec4 torch; uniform float flip, base, now, beat; in vec2 uv; in vec3 at; flat in vec4 B; flat in float half_; out vec4 frag;
void main() {
  float deep = flip > .5 ? base - at.y : 0., lod = flip > .5 ? 1.2 + deep * .012 : 0., level = B.y; vec3 im = flip > .5 ? textureLod(art, vec3(uv, B.x), lod).rgb : texture(art, vec3(uv, B.x)).rgb; float lum = dot(im, vec3(.3, .59, .11));
  float line = 1. - level + (level > .01 && level < .99 ? .014 * sin(uv.x * 8. + now * 1.7 + B.x) : 0.), lit = level > .995 ? 1. : level < .005 ? 0. : smoothstep(line - .012, line + .012, uv.y), d = length(at.xy - torch.xy), T = exp(-d * d / (torch.z * torch.z)) * torch.w;
  vec3 dark = vec3(.012, .046, .068) + vec3(.03, .12, .16) * (1. - uv.y) * .45 + mix(vec3(lum), im, .5) * vec3(.62, .95, 1.1) * T * .95; vec3 c = mix(dark, im * (1. + B.z * beat * .35), lit);
  float e = min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)) * 2. * half_, px = fwidth(at.x) + .001, rim = smoothstep(px * 1.9, px * .5, e); c += vec3(.5, .88, 1.) * rim * mix(.42 + T * 1.1, .7, lit); if (level > .005 && level < .995) c += vec3(.7, .96, 1.) * exp(-abs(uv.y - line) * 46.) * .85; c += vec3(.75, .95, 1.) * B.z * rim * .9;
  float shine = smoothstep(.0, .55, uv.y - uv.x * .5 - .05) * smoothstep(.75, .3, uv.y - uv.x * .5); c += vec3(.4, .7, .8) * shine * .025; float a = mix(mix(.72, 1., max(lit, T)), .2, B.w); if (flip > .5) a *= .5 * exp(-deep / 190.); frag = vec4(c * a, a);
}`
const HALO = `${GLSL}
uniform sampler2DArray art; uniform float flip, base, beat; in vec2 uv; in vec3 at; flat in vec4 B; flat in float half_; out vec4 frag;
void main() { vec2 q = uv * 2. - 1.; float d = max(0., 1. - length(q)); vec3 c = textureLod(art, vec3(.5, .5, B.x), 6.5).rgb; float a = d * d * .26 * B.y * mix(1., .15, B.w) * (1. + B.z * beat); if (flip > .5) a *= exp(-max(0., base - at.y) / 160.) * .8; frag = vec4(c * a, 0); }`
const HALL = `${GLSL}
uniform vec2 view, mid; uniform float P, base, grid, tall, now, off; uniform mat3 inv; uniform vec4 torch; out vec4 frag; uniform vec2 px;
void main() {
  vec2 p = vec2(gl_FragCoord.x / px.x, 1. - gl_FragCoord.y / px.y) * view - mid; vec3 ro = inv * vec3(0, 0, P), rd = inv * normalize(vec3(p, -P)); float t = -ro.z / rd.z, tf = (base - ro.y) / rd.y; vec3 w = ro + rd * t, c;
  float d = length(w.xy - torch.xy), T = exp(-d * d / (torch.z * torch.z * 2.2)) * torch.w; float up = clamp((base - w.y) / tall, 0., 1.4), mist = noise(w.xy * .006 + vec2(now * .05, 0.)) * .5 + noise(w.xy * .017 - vec2(now * .04, now * .02)) * .25; vec3 wallc = mix(vec3(.02, .105, .15), vec3(.012, .06, .1), smoothstep(0., .8, up)) * (.75 + mist * .6) + vec3(.07, .24, .32) * T * .6 + vec3(.05, .2, .27) * exp(-up * 7.) + vec3(.06, .24, .32) * exp(-abs(up - 1.1) * 5.) + vec3(.55, .9, 1.) * smoothstep(.012, .004, abs(up - 1.1)) * .9; vec2 pw = abs(fract((w.xy - vec2(off, base)) / (grid * 1.875)) - .5); wallc *= 1. - smoothstep(.494, .4985, max(pw.x, pw.y)) * .45;
  if (rd.y > 0. && tf < t) { vec3 f = ro + rd * tf; vec2 g = abs(fract(f.xz / grid) - .5) * grid; float seam = smoothstep(2.2, .4, min(g.x, g.y)); float near = exp(-length(f.xz - vec2(torch.x, 0.)) / 260.) * torch.w; c = vec3(.008, .034, .05) + vec3(.03, .13, .18) * exp(-f.z / 190.) + vec3(.03, .1, .13) * near; c *= 1. - seam * .4; c += vec3(.35, .8, .95) * exp(-f.z / 5.) * .5; float lamp = (f.z + tall * 1.1) / grid; c += vec3(.12, .34, .42) * exp(-abs(f.z - tall * .62) / 26.) * .4; } else c = wallc;
  vec2 v = p / view; c *= 1. - dot(v, v) * .7; frag = vec4(pow(c * 1.15, vec3(.92)) + (h2(gl_FragCoord.xy) - .5) / 255., 1);
}`

export default async function (root) {
  root.classList.add('six'); const lib = await library(), heard = new Set()
  // Made up: which songs have been heard. Some albums never, some part of the way, some all through.
  for (const a of albums) { const r = rng(hash(a.id) ^ 5), k = r.next(), n = a.tracks.length, upto = k < 0.3 ? 0 : k < 0.72 ? Math.ceil(n * r.range(0.15, 0.85)) : n; a.tracks.forEach((t, i) => { if (i < upto) { heard.add(t); t.plays = Math.max(1, t.plays) } else t.plays = 0 }) } heard.delete(player.track); player.track.plays = 0
  root.innerHTML = `<canvas class="hall"></canvas><p class="note2" role="status" hidden></p>
    <section class="near2"><header><h2></h2><button class="darkb">${icon.play}Somewhere dark</button></header><div class="how2"><div class="show2" role="group" aria-label="Show">${[['all', 'All'], ['lit', 'Heard'], ['dark', 'Unheard']].map(([k, n]) => `<button data-k="${k}">${n}</button>`).join('')}</div><button class="alb2" hidden></button><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"><label>Sort <select aria-label="Sort by">${SORTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div><div class="roll3" tabindex="0" role="grid" aria-label="Songs"></div><p class="zero" hidden>No songs match</p></section>
    <footer class="base2">${buttons}<button class="np" aria-label="Find the song that's playing"><b data-n="title"></b><span data-n="by"></span></button><p class="clock"><time data-n="time"></time> of <time data-n="long"></time></p><canvas class="wv2"></canvas><input type="range" min="0" max="1000" data-do="seek" aria-label="Position in the song"></footer>`
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], box = $('.roll3'), find = $('input[type=search]'), pick = $('select'), note = $('.note2'), eye = lean(root), g = gpu($('.hall'))
  let L = {}, show = 'all', only = null, sortBy = 'dark', cur = 0, bars = [], over = null, slots = new Map(), beam = { x: 0, y: 0, on: 0.6, tx: 0, ty: 0, hold: 0 }, M, inv
  const play = (i) => { const t = lib.items[i]; if (!t) return; if (t === player.track) player.toggle(); else player.play(lib.items, i) }
  const list = rowList(box, { h: 44, make: (i) => { const t = lib.items[i], k = lib.sort.k, r = el(`<div class="trk ${heard.has(t) ? '' : 'dk'}" role="row"><i title="${heard.has(t) ? 'Heard' : 'Never heard'}"></i><p><b>${t.title}</b><span>${t.artist}</span></p><em>${sortBy === 'dark' || ['title', 'artist', 'length'].includes(k) ? t.album.title : value(t, k)}</em><time>${time(t.duration)}</time><button tabindex="-1" aria-label="Play ${t.title}">${icon.play}</button></div>`); r.onclick = () => { cur = i; list.paint(); if (L.sm) play(i) }; r.ondblclick = r.querySelector('button').onclick = (e) => { e.stopPropagation(); play(i) }; r.onpointerenter = (e) => { if (e.pointerType === 'mouse') aim(t.album) }; return r }, mark: (r, i) => { r.classList.toggle('on', lib.items[i] === player.track); r.ariaSelected = i === cur } })

  // ---- the wall: every album has a place, in the order the list is in
  const wall = albums.map((a) => ({ a, n: a.n, x: 0, y: 0, z: 0, level: 0, hot: 0, dim: 0, go: null })), of = (a) => wall[a.n]
  const levelOf = (a) => { const t = player.track, n = a.tracks.length, live = t?.album === a && !heard.has(t) ? player.t / t.duration : 0; return (a.tracks.reduce((s, x) => s + heard.has(x), 0) + live) / n }
  function hang(now) {
    const shown = [...new Set(lib.items.map((t) => t.album))], rest = albums.filter((a) => !shown.includes(a)), all = [...shown, ...rest], { cols, cell } = L; if (!cols) return; const rows = Math.ceil(albums.length / cols)
    all.forEach((a, i) => { const w = of(a), c = i % cols, r = Math.floor(i / cols), left = r === rows - 1 ? (cols - (albums.length - r * cols)) / 2 : 0; w.gx = (c + left - (cols - 1) / 2) * cell + L.dx; w.gy = L.base - 8 - (rows - r - 0.5) * cell; w.gz = Math.min(1, a.plays / 130) * cell * 0.75 * (levelOf(a) > 0.02 ? 1 : 0.1); w.gdim = i >= shown.length || (only && only !== a) ? 1 : 0; if (now) Object.assign(w, { x: w.gx, y: w.gy, z: w.gz, dim: w.gdim }) }); again()
  }
  function built() {
    const n = lib.items.length, dark = lib.all.length - heard.size; $('h2').innerHTML = `<b>${dark}</b> <i><span>songs you’ve </span>never heard</i>`; $('.zero').hidden = !!n; for (const b of $$('.show2 button')) b.setAttribute('aria-pressed', b.dataset.k === show); const o = $('.alb2'); o.hidden = !only; if (only) o.innerHTML = `${only.title}${icon.close}`
    const i = lib.at(player.track); cur = Math.max(0, i); list.set(n); list.show(i >= 0 ? i : 0, i >= 0); hang()
  }
  const filter = () => { show === 'all' ? lib.tests.delete('show') : lib.tests.set('show', (t) => heard.has(t) === (show === 'lit')); only ? lib.tests.set('album', (t) => t.album === only) : lib.tests.delete('album'); lib.order(sortBy === 'dark' ? 'plays' : sortBy, sortBy === 'plays') }
  for (const b of $$('.show2 button')) b.onclick = () => { show = b.dataset.k; filter() }; $('.alb2').onclick = () => { only = null; filter() }; find.oninput = () => lib.find(find.value); pick.onchange = () => { sortBy = pick.value; filter() }
  /** Swings the torch to an album for a moment. */
  const aim = (a, ms = 900) => { const w = of(a); beam.tx = w.gx; beam.ty = w.gy; beam.hold = performance.now() + ms; if (power.lite) again() }
  $('.darkb').onclick = () => { const dark = lib.all.filter((t) => !heard.has(t) && t !== player.track); if (!dark.length) return; const t = dark[Math.floor(Math.random() * dark.length)], rest = dark.filter((x) => x !== t).sort(() => Math.random() - 0.5).slice(0, 30); aim(t.album, 2600); player.play([t, ...rest], 0); say(`${t.title}, from ${t.album.title}. You've never heard this.`, 2600) }
  let saying = 0; const say = (text, ms) => { note.textContent = text; note.hidden = false; note.classList.add('big2'); clearTimeout(saying); saying = setTimeout(() => { saying = 0; note.hidden = true; note.classList.remove('big2') }, ms) }

  // ---- the light
  const data = new Float32Array(albums.length * 8); let pane, halo, hall, vao, buf, live = false
  if (g) { const { gl } = g; pane = g.program(PANE, VERT); halo = g.program(HALO, VERT); hall = g.program(HALL); vao = gl.createVertexArray(); buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1) } gl.bindVertexArray(null); g.covers(0, 256, () => { live = true; again() }) }
  const turn = (b, a) => { const cb = Math.cos(b), sb = Math.sin(b), ca = Math.cos(a), sa = Math.sin(a), r = [[cb, 0, sb], [sa * sb, ca, -sa * cb], [-ca * sb, sa, ca * cb]]; M = r; inv = new Float32Array(r.flat()) }
  /** Where a spot on the screen falls on the wall. */
  const onWall = (px, py) => { const v = [px - L.cx, py - L.cy, -L.P], m = (a) => [0, 1, 2].map((j) => M[0][j] * a[0] + M[1][j] * a[1] + M[2][j] * a[2]), o = m([0, 0, L.P]), d = m(v), t = -o[2] / d[2]; return [o[0] + d[0] * t, o[1] + d[1] * t] }
  const under = () => { if (eye.px < 0 || !M) return null; const [x, y] = onWall(eye.px, eye.py); let best = null; for (const w of wall) if (!w.gdim && Math.abs(w.x - x) < L.cell * 0.47 && Math.abs(w.y - y) < L.cell * 0.47 && (!best || w.z > best.z)) best = w; return best }
  root.addEventListener('pointermove', (e) => { const free = e.target === $('.hall') && e.pointerType === 'mouse'; over = free ? under() : null; root.style.cursor = over ? 'pointer' : ''; if (free) { [beam.tx, beam.ty] = onWall(eye.px, eye.py); beam.hold = performance.now() + 1500 } if (!saying) { note.hidden = !over; if (over) { const a = over.a, k = a.tracks.filter((t) => heard.has(t)).length, n = a.tracks.length; note.textContent = `${a.title}, ${a.artist}. ${k === n ? 'Heard all through' : k ? `${k} of ${n} songs heard` : 'Never heard'}`; note.style.left = `${clamp(eye.px, 150, L.W - 150)}px`; note.style.top = `${Math.max(24, eye.py - 36)}px` } } if (power.lite) again() })
  $('.hall').onclick = () => { over = under(); if (!over) return; only = only === over.a ? null : over.a; filter(); if (only) { cur = 0; list.show(0) } aim(over.a) }

  function layout() {
    const W = root.clientWidth, H = root.clientHeight, sm = W < 600, md = !sm && W < 1100; root.classList.toggle('sm', sm); root.classList.toggle('md', md); const cols = sm ? 10 : md ? 13 : 11, rows = Math.ceil(albums.length / cols), room = sm ? H * 0.43 : md ? H * 0.47 : H * 0.72, cell = Math.min(room / rows, (W * (sm ? 0.95 : md ? 0.95 : 0.585)) / cols)
    L = { W, H, sm, md, cols, rows, cell, P: sm ? 900 : 1300, cx: W / 2, cy: sm || md ? H * 0.27 : H * 0.42, dx: sm || md ? 0 : -W * 0.157, yaw: sm ? 0.05 : md ? 0.1 : 0.15 }; L.base = (sm || md ? H * 0.02 : 0) + room * (sm || md ? 0.47 : 0.52); root.style.setProperty('--floor', `${L.cy + L.base}px`)
    turn(L.yaw, 0); if (!beam.set) { beam.set = 1; beam.x = beam.tx = L.dx; beam.y = beam.ty = 0 } list.set(lib.items.length); list.show(cur, true); hang(true)
  }
  let pending; const again = () => { if (power.lite && !pending) { pending = true; queueMicrotask(() => { pending = false; frame(0) }) } }
  let was = 0
  function frame(now) {
    if (!L.W) return; const lite = power.lite, lv = levels(48, now), k = lite ? 1 : 1 - Math.exp(-Math.min(0.1, now - was) * 5), t = player.track; was = now; eye.step(); turn(L.yaw + eye.x * 0.07, -eye.y * 0.03)
    const [c, w, h] = fitted($('.wv2')), f = player.t / t.duration, n = Math.floor(w / 5); for (let i = 0; i < n; i++) { const u = i / n, v = Math.max(1.4, bars[Math.floor(u * 300)] * h * 0.44 * (lite ? 1 : 0.75 + lv[i % 48] * 0.45)); c.fillStyle = u < f ? '#eafbff' : '#8fe6ff70'; c.fillRect(i * 5, h / 2 - v, 2.6, v * 2) } c.fillStyle = SPARK; c.fillRect(f * w - 1.5, 0, 3, h)
    // With nobody holding it, the torch wanders along the wall by itself.
    if (performance.now() > beam.hold && !lite) { beam.tx = L.dx + Math.sin(now * 0.23) * L.cell * L.cols * 0.42; beam.ty = -L.cell * 0.6 + Math.sin(now * 0.31 + 1) * L.cell * 1.6 } beam.x += (beam.tx - beam.x) * k * 0.9; beam.y += (beam.ty - beam.y) * k * 0.9
    const order = wall.map((w) => { const kk = lite ? 1 : k * 0.75; w.x += (w.gx - w.x) * kk; w.y += (w.gy - w.y) * kk; w.z += (w.gz + (w === over || w.a === only ? L.cell * 0.55 : 0) - w.z) * kk; w.dim += (w.gdim - w.dim) * kk; w.level += (levelOf(w.a) - w.level) * kk; w.hot += ((w === over || w.a === t.album ? 1 : 0) - w.hot) * kk; return w }).sort((a, b) => a.z - b.z)
    if (!g || !live) return; order.forEach((w, i) => data.set([w.x, w.y, w.z, L.cell * (0.45 + w.hot * 0.03), w.n, w.level, w.hot, w.dim], i * 8)); const { gl } = g; g.fit(1); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); const T = [beam.x, beam.y, L.cell * (L.sm ? 2.2 : 1.9), 1], fwd = new Float32Array([M[0][0], M[1][0], M[2][0], M[0][1], M[1][1], M[2][1], M[0][2], M[1][2], M[2][2]]), beat = lite ? 0.3 : lv[1]
    gl.disable(gl.BLEND); hall.use(); gl.uniformMatrix3fv(hall.U('inv'), false, inv); hall.set({ view: [L.W, L.H], px: [gl.drawingBufferWidth, gl.drawingBufferHeight], mid: [L.cx, L.cy], P: L.P, base: L.base, grid: L.cell * 1.6, tall: L.cell * L.rows, off: L.dx, now: lite ? 3 : now, torch: T }); g.full(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    for (const flip of [1, 0]) for (const [p, grow] of [[halo, 3.1], [pane, 1]]) { p.use(); p.int({ art: 0 }); gl.uniformMatrix3fv(p.U('M'), false, fwd); p.set({ view: [L.W, L.H], mid: [L.cx, L.cy], P: L.P, base: L.base, flip, grow, beat }); if (p === pane) p.set({ torch: T, now: lite ? 0 : now }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, wall.length) } gl.bindVertexArray(null)
  }
  $('.wv2').onclick = (e) => { const b = e.target.getBoundingClientRect(); player.seek(clamp((e.clientX - b.left) / b.width, 0, 0.999)) }
  // A song counts as heard once it has played to near its end, or you move on after most of it.
  let last = player.track, lastT = 0; player.subs.add(() => { if (player.track !== last) { if (last && lastT / last.duration > 0.6 && !heard.has(last)) { heard.add(last); last.plays = 1; $('h2 b').textContent = lib.all.length - heard.size; list.paint(true) } last = player.track } lastT = player.t; if (power.lite) again() })
  lib.subs.add(built); playing(root, (t) => { bars = rngBars(t.seed, 300); list.paint(); if (L.cell) aim(t.album, 1600); again() })
  $('.np').onclick = () => { if (lib.at(player.track) < 0) { only = null; show = 'all'; find.value = ''; lib.q = ''; filter() } cur = lib.at(player.track); list.show(cur, true); aim(player.track.album) }
  root.addEventListener('keydown', (e) => {
    if (e.target === find) { if (e.key === 'Escape') { find.value = ''; lib.find(''); box.focus() } else if (e.key === 'ArrowDown') { e.preventDefault(); box.focus() } return } if (e.target.matches('input,select')) return
    const page = Math.floor(box.clientHeight / list.h) - 1, d = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e6, End: 1e6 }[e.key]; if (d) { e.preventDefault(); cur = clamp(cur + d, 0, lib.items.length - 1); list.show(cur); const t = lib.items[cur]; if (t) aim(t.album, 1600); return } if (e.key === '/') { e.preventDefault(); find.focus(); return }
    if (e.key === 'Escape' && only) { only = null; filter(); return } if (e.target.closest('button')) return; if (e.key === ' ') { e.preventDefault(); player.toggle() } else if (e.key === 'Enter') play(cur)
  })
  await document.fonts.ready; layout(); filter(); hang(true); new ResizeObserver(layout).observe(root); everyFrame(frame); box.focus({ preventScroll: true })
}
