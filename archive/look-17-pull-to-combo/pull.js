// Pull focus: every light in the dark is one of your albums, out of focus. The songs go down into the deep in the order you sort by.
// The whole player is one lens: turn the focus ring to bring a song in sharp, and the aperture to go from one song to the whole list.
import { albums, buttons, clamp, col, COLS, el, everyFrame, genres, GLSL, gpu, hash, icon, lean, levels, library, long, mix, player, playing, power, ramp, rgb, rng, rngBars, SPARK, time, total, value } from './base.js'
import { fitted, follow } from '../shared.js'
import './pull.css'

const STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16], MAX = 190
const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2; uniform vec2 view; out vec2 q; flat out vec4 A; flat out vec3 T; flat out float hot; flat out vec2 E;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float r = a0.z + a0.w * 1.3 + 3.; q = c * r; A = vec4(a0.zw, a1.xy); T = a2.rgb; hot = a1.z; vec2 at = a0.xy, off = (at / view - vec2(.5)) * 2.; E = -off * a0.w * .62; at += q; gl_Position = vec4(at.x / view.x * 2. - 1., 1. - at.y / view.y * 2., 0, 1); }`
const FRAG = `${GLSL}
uniform sampler2DArray art; uniform sampler2D near; uniform float nearN, blades; in vec2 q; flat in vec4 A; flat in vec3 T; flat in float hot; flat in vec2 E; out vec4 frag;
float gon(vec2 p, float r) { float an = 3.141593 / 7.; vec2 cs = vec2(cos(an), sin(an)); float bn = mod(atan(p.x, p.y), 2. * an) - an; p = length(p) * vec2(cos(bn), abs(sin(bn))) - r * cs; p.y += clamp(-p.y, 0., r * cs.y); return length(p) * sign(p.x); }
void main() {
  float h = A.x, coc = A.y, soft = 1. + coc * .11, b = smoothstep(.22, 1.25, coc / h), e = h + coc;
  float r = mix(h * .03, e * .5, b), d = box2(q, vec2(e - r)) - r, disc = mix(length(q) - e, gon(q, e * 1.05 - e * .34) - e * .34, blades);
  d = mix(d, disc, b); d = max(d, length(q - E * b) - e * (1.04 + (1. - b) * 9.));
  float m = smoothstep(soft, -soft, d); if (m <= 0.) discard;
  vec2 uv = q / (2. * (h + coc * .4)) + .5; float lod = log2(max(1., coc * 256. / h * .55));
  vec3 pic = textureLod(art, vec3(uv, A.w), lod).rgb; if (abs(nearN - A.w) < .5) pic = mix(texture(near, uv).rgb, pic, smoothstep(.0, 2.5, coc));
  float edge = smoothstep(1.7, .2, abs(d + 1.2)) * (1. - b), sheen = smoothstep(.0, .5, uv.y - uv.x * .6 - .18) * smoothstep(.9, .5, uv.y - uv.x * .6 - .1);
  vec3 cover = pic * (.93 + hot * .2) + vec3(.55, .9, 1.) * (edge * (.8 + hot) + sheen * .035);
  float rim = smoothstep(-e * .2 - soft, -soft * .5, d), power_ = pow(h / e, .8);
  vec3 light = mix(mix(textureLod(art, vec3(.5, .5, A.w), 7.).rgb, T, .8), vec3(.28, .72, 1.), .22) * (.6 + rim * .42) * power_ * 1.5 * (1. + hot * 1.1);
  frag = vec4(mix(cover, light, b) * m * A.z, m * A.z * mix(1., .1 * power_, b));
}`
const BACK = `${GLSL}
uniform vec2 view, deep; uniform float open; out vec4 frag;
void main() { vec2 p = gl_FragCoord.xy / view; p.y = 1. - p.y; float d = length((p - deep) * vec2(1., .8)); vec3 c = mix(vec3(.035, .17, .26), vec3(.012, .04, .068), smoothstep(0., .62, d)); c = mix(c, vec3(.006, .02, .036), smoothstep(.45, 1.15, d)); c += vec3(.02, .05, .08) * noise(p * vec2(3., 2.) + 4.) * (1. - d); c *= .5 + open * .75; frag = vec4(c + (h2(gl_FragCoord.xy) - .5) / 255., 1); }`

export default async function (root) {
  root.classList.add('six'); root.tabIndex = -1
  const lib = await library()
  root.innerHTML = `<canvas class="deep"></canvas><div class="shade"></div><div class="lines" role="listbox" tabindex="0" aria-label="Songs"></div>
    <div class="act2"><button class="go2"></button><button class="nx2" aria-label="Play this one next">${icon.add}</button></div><p class="hint" role="status" hidden></p>
    <header class="hd"><img data-n="cover" alt="">${buttons}<button class="np" aria-label="Find the song that's playing"><b data-n="title"></b><span data-n="by"></span></button><p class="tally" aria-live="polite"></p><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"></header>
    <section class="lens" aria-label="Lens"><canvas></canvas><div class="marks"></div></section>`
  const $ = (q) => root.querySelector(q), box = $('.lines'), hint = $('.hint'), find = $('input[type=search]'), g = gpu($('.deep')), eye = lean(root), lensCv = $('.lens canvas'), marks = $('.marks')
  let L = {}, s = 0, to = 0, v = 0, stop = 3, a = 1 - 3 / 7, live = new Map(), runs = [], moved = true, over = -1, hero = -1, genre = 0, bars = [], still = 0

  // ---- the lens: five rings, one under the other
  const ring = (id, name, h, o) => { const r = { id, name, h, pos: 0, ...o }; r.box = el(`<div class="rg ${id}" role="group" aria-label="${name}"><p>${name}</p></div>`); marks.append(r.box); return r }
  const rings = [
    ring('focus', 'Focus', 46, { free: true }),
    ring('sort', 'Sort', 34, { items: COLS.map((c) => c.name), get: () => COLS.indexOf(lib.sort), set: (i) => lib.order(COLS[i].k, false), again: () => lib.order(lib.sort.k) }),
    ring('genre', 'Genre', 34, { items: ['All', ...genres], get: () => genre, set: (i) => { genre = i; lib.only('genre', i ? (t) => t.album.genre === genres[i - 1] : null) } }),
    ring('stop', 'Aperture', 34, { items: STOPS.map((f) => `f/${f}`), get: () => stop, set: (i) => { stop = i; moved = true; marksOn() } }),
    ring('song', 'Song', 58, { free: true }),
  ]
  const [focus, sorter, , , song] = rings
  for (const r of rings) if (r.items) { r.pos = r.get(); r.el = r.items.map((text, i) => { const b = el(`<button>${text}</button>`); b.onclick = () => { if (r.turned) return; if (r.get() === i) r.again?.(); else r.set(i); again() }; r.box.append(b); return b }) }
  song.box.append(el('<input type="range" min="0" max="1000" data-do="seek" aria-label="Position in the song">'), el('<time data-n="time"></time>'), el('<time data-n="left"></time>'))
  const marksOn = () => { for (const r of rings) r.el?.forEach((b, i) => b.setAttribute('aria-pressed', i === r.get())); sorter.el.forEach((b, i) => { const on = i === sorter.get(); b.textContent = COLS[i].name + (on ? (lib.down ? ' ↓' : ' ↑') : '') }) }
  // Dragging turns a ring; letting go settles it on the nearest mark.
  for (const r of rings) r.box.onpointerdown = (e) => {
    if (e.button) return; const x0 = e.clientX, t = player.track, from = r === focus ? to : r === song ? player.t / t.duration : r.pos; r.turned = false
    follow((m) => { const d = (x0 - m.clientX) / r.R; if (Math.abs(x0 - m.clientX) > 4) r.turned = true; if (!r.turned) return; if (r === focus) go(from + d / focus.rate, true); else if (r === song) player.seek(clamp(from + d / song.span, 0, 0.999)); else { r.pos = clamp(from + d / r.step, 0, r.items.length - 1); r.held = true; again() } }, () => { r.held = false; if (r.turned && r.items) { const i = Math.round(r.pos); if (i !== r.get()) r.set(i); again() } setTimeout(() => (r.turned = false)) })
  }
  for (const r of rings) if (r.items) r.box.addEventListener('wheel', (e) => { e.stopPropagation(); e.preventDefault(); const n = performance.now(); if (n - (r.last ?? 0) < 90) return; r.last = n; const i = clamp(r.get() + Math.sign(e.deltaY), 0, r.items.length - 1); if (i !== r.get()) r.set(i); again() }, { passive: false })

  // ---- the songs, one after another into the deep
  const go = (i, raw) => { to = clamp(raw ? i : Math.round(i), 0, Math.max(0, lib.items.length - 1)); if (Math.abs(to - s) > 40) s = to - Math.sign(to - s) * 40; if (power.lite) { s = to; again() } }
  /** Where something k songs from the focus sits: z is its distance, 1 being in focus. */
  const geo = (k) => { const z = Math.max(0.24, 1 + k * L.g); return [z, L.yf + (k * L.rh) / z + clamp(k, -1, 1) * L.gap] }
  const blurOf = (z) => 15 * a * a * Math.abs(1 - 1 / z)
  function paint() {
    const n = lib.items.length, lo = Math.max(0, Math.floor(s - 12)), hi = Math.min(n, Math.ceil(s + 26)), used = new Set()
    for (let i = lo; i < hi; i++) {
      const k = i - s, [z, y] = geo(k); if (y < L.top - 30 || y > L.end + 6 || z < 0.3) continue; used.add(i); const t = lib.items[i]; let r = live.get(i)
      if (!r || r.t !== t) { r?.remove(); r = el(`<div class="ln" role="option"><div><b></b><i></i></div><span class="ar"></span><span class="va"></span><span class="le"></span></div>`); r.t = t; r.querySelector('b').textContent = t.title; r.querySelector('i').textContent = `${t.artist}, ${t.album.title}, ${t.album.year}`; r.children[1].textContent = t.artist; r.children[2].textContent = ['title', 'artist', 'length'].includes(lib.sort.k) ? t.album.title : value(t, lib.sort.k); r.children[3].textContent = time(t.duration); r.onclick = () => (i === Math.round(to) ? play(i) : go(i)); r.ondblclick = () => play(i); live.set(i, r); box.append(r) }
      const near = Math.exp(-k * k * 1.5), b = blurOf(z), f = Math.round((17 + 15 * a * near) * 2) / 2, st = r.style
      st.transform = `translate(${(L.vx + (L.x - L.vx) / z).toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1 / z).toFixed(3)}) translateY(-50%)`; st.filter = b > 0.35 ? `blur(${(Math.round(b * 3) / 3).toFixed(2)}px)` : ''; st.opacity = clamp(Math.min(1, (z - 0.3) * 3) * (1 - ramp(L.end - 70, L.end, y)) * ramp(L.top - 24, L.top + 26, y) * (1 - ramp(1.55, 2.5, z)), 0, 1).toFixed(2); st.zIndex = 100 - Math.round(k)
      if (r.f !== f) { r.f = f; st.setProperty('--f', `${f}px`); st.setProperty('--o', (near * a > 0.08 ? Math.min(1, near * near * a * 2.2) : 0).toFixed(2)) }
      r.classList.toggle('on', t === player.track); const sel = i === Math.round(to); if (r.ariaSelected !== String(sel)) r.ariaSelected = sel
    }
    for (const [i, r] of live) if (!used.has(i)) { r.remove(); live.delete(i) }
    const act = $('.act2'), t = lib.items[Math.round(s)], calm = 1 - clamp(Math.abs(to - s) * 1.5, 0, 1); act.style.opacity = t ? calm.toFixed(2) : 0; act.style.pointerEvents = calm > 0.6 ? 'auto' : 'none'
    if (t) { const mine = t === player.track, say = mine && player.on ? 'Pause' : 'Play', key = t.id + say; if (act.dataset.k !== key) { act.dataset.k = key; act.firstChild.ariaLabel = `${say} ${t.title}`; act.firstChild.innerHTML = mine && player.on ? icon.pause : icon.play } }
  }
  const play = (i) => { const t = lib.items[i]; if (!t) return; if (t === player.track) player.toggle(); else player.play(lib.items, i); moved = true; again() }
  $('.go2').onclick = () => play(Math.round(to)); $('.nx2').onclick = () => { const t = lib.items[Math.round(to)]; if (!t) return; player.queue.splice(player.i + 1, 0, t); player.tell(); say(`${t.title} plays next`) }
  let saying; const say = (text) => { hint.textContent = text; hint.hidden = false; hint.classList.add('mid2'); clearTimeout(saying); saying = setTimeout(() => { hint.hidden = true; hint.classList.remove('mid2'); saying = 0 }, 1800) }

  // ---- the lights
  const col3 = albums.map((al) => { const c = al.palette.map(rgb).sort((p, q) => Math.max(...q) - Math.min(...q) - Math.max(...p) + Math.min(...p))[0], m = Math.max(...c, 0.2); return c.map((x) => x / m) }), spot = albums.map((al, i) => { const r = rng(hash(al.id) ^ 77); return [r.range(-1, 1), r.range(-1, 1), r.range(0.7, 1.35), r.int(0, 47), 0.3 + r.next() ** 2.2 * 1.25] })
  const data = new Float32Array(MAX * 12); let shown = [], pr, back, vao, buf, big
  if (g) {
    const { gl } = g; pr = g.program(FRAG, VERT); back = g.program(BACK); vao = gl.createVertexArray(); buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1) }
    g.covers(0, 256, () => again()); big = g.picture(1)
  }
  function lights(lv) {
    const list = [], W = L.W, H = L.H, gc = Math.max(L.g, 0.05), depth = L.end - L.yf
    let sr = runs.findIndex((r) => s <= r.j); if (sr < 0) sr = runs.length - 1; const all = runs.length, near = Math.min(all, MAX - 8)
    for (let q = near; q >= -6; q--) {
      let j = sr + q; if (q < 0 ? j < 0 : j >= all) { if (q < 0) continue; j -= all; if (j < 0 || j >= sr - 6) continue } const r = runs[j], past = j < sr && q > 0
      const k = past ? 3 + q * 1.15 : s < r.i ? Math.min(r.i - s, 3 + q * 1.15) : s > r.j ? (r.j - s) * 6 : 0
      const z = 1 + k * gc; if (z < 0.3) continue; const [zr, yr] = geo(k), sp = spot[r.a.n], away = ramp(1.5, 11, k), size = (L.size / 2) * (L.g < 0.05 ? 1 / (1 + Math.abs(k) * 0.05) : 1 / zr)
      const out = 1 + 0.5 * Math.exp(-z * 0.35), x0 = L.vx + (L.xc - L.vx) / zr, x1 = W / 2 + sp[0] * W * 0.56 * out, y1 = L.top + (L.end - L.top) * (0.5 + sp[1] * 0.56 * out), half = mix(size, (L.size / 2) * sp[2] / Math.min(z * 1.15, 6.5), away)
      const coc = L.coc * a * sp[2] * Math.abs(1 - 1 / z) * (k < 0 ? 1.3 : 1.25), beat = power.lite ? 1 : 0.75 + (lv[sp[3]] ?? 0) * 0.9
      const x = mix(x0, x1, away), y = mix(yr, y1, away), inside = ramp(L.x - 60, L.x + 40, x) * (1 - ramp(L.x + L.w - 40, L.x + L.w + 60, x)) * ramp(L.top + 10, L.top + 90, y)
      const al = clamp((z - 0.34) * 2.6, 0, 1) * mix(1, mix(0.3, 1, Math.sqrt(a)) * beat * sp[4] * Math.max(0.35, Math.exp(-z * 0.04)), away) * (1 - inside * 0.62)
      list.push({ x, y, half, coc, al, n: r.a.n, r, z })
      if (list.length >= MAX) break
    }
    shown = list.sort((p, q) => q.z - p.z); return shown
  }
  function drawLights(lv) {
    if (!g) return; const { gl } = g, list = lights(lv); g.fit(1); gl.disable(gl.BLEND); back.use(); back.set({ view: [gl.drawingBufferWidth, gl.drawingBufferHeight], deep: [L.vx / L.W, (L.yf + L.rh / Math.max(L.g, 0.05)) / L.H], open: a }); g.full()
    list.forEach((l, i) => data.set([l.x, l.y, l.half, l.coc, l.al, l.n, l.r === over || l.r.has(player.track) ? 1 : 0, 0, ...col3[l.n], 0], i * 12))
    const top = runs.find((r) => s >= r.i - 0.5 && s <= r.j + 0.5); if (top && hero !== top.a.n) { hero = top.a.n; const im = new Image(), n = hero; im.onload = () => { if (hero === n) { big.put(im); heroOn = n; again() } }; im.src = top.a.coverUrl }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, list.length * 12)); pr.use(); pr.int({ art: 0, near: 1 }); pr.set({ view: [L.W, L.H], nearN: heroOn, blades: ramp(0, 0.5, 1 - a) }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length)
  }
  let heroOn = -1
  // A light under the pointer says which album it is; a click brings it in.
  const under = (x, y) => shown.findLast((l) => { const e = l.half + l.coc * 0.8; return Math.abs(l.x - x) < e && Math.abs(l.y - y) < e && l.al > 0.05 })
  const skip = '.lens,.hd,.act2,.ln'
  root.addEventListener('pointermove', (e) => { const b = root.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, l = e.target.closest(skip) || e.pointerType !== 'mouse' ? null : under(x, y); over = l?.r ?? -1; root.style.cursor = l ? 'pointer' : ''; if (!saying) { hint.hidden = !l; if (l) { hint.textContent = `${l.r.a.title}, ${l.r.a.artist}`; hint.style.left = `${clamp(x, 90, L.W - 90)}px`; hint.style.top = `${y - 34}px` } } if (power.lite) again() })
  root.addEventListener('click', (e) => { if (e.target.closest(skip) || still) return; const b = root.getBoundingClientRect(), l = under(e.clientX - b.left, e.clientY - b.top); if (l) go(l.r.i) })
  root.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('.lens,.hd,.act2')) return; const y0 = e.clientY, from = to; still = 0; follow((m) => { if (Math.abs(m.clientY - y0) > 6) still = 1; if (still) go(from + (y0 - m.clientY) / L.rh, true) }, () => { if (still) { go(to); setTimeout(() => (still = 0)) } }) })
  root.addEventListener('wheel', (e) => { e.preventDefault(); go(to + (e.deltaMode ? e.deltaY * 30 : e.deltaY) / 100 * (stop > 4 ? 3 : stop > 1 ? 2 : 1), true); clearTimeout(settle); settle = setTimeout(() => go(to), 140) }, { passive: false }); let settle

  // ---- drawing the rings
  function drawLens(lv) {
    const [c, w] = fitted(lensCv), cx = w / 2, f = player.t / (player.track?.duration ?? 1)
    const o = c.createLinearGradient(cx - L.R, 0, cx + L.R, 0); for (const [p, x] of [[0, '#8f7bff00'], [0.25, '#8f7bff40'], [0.45, '#43c6ee26'], [0.7, '#5ff0c033'], [1, '#43c6ee00']]) o.addColorStop(p, x); c.beginPath(); c.ellipse(cx, focus.y, L.R, L.drop, 0, 0, 7); c.fillStyle = '#04101ab0'; c.fill(); c.fillStyle = o; c.fill(); c.strokeStyle = '#bfefff66'; c.lineWidth = 1.2; c.stroke()
    for (const r of rings) {
      const X = (t) => cx + r.R * Math.sin(t), Y = (t) => r.y + L.drop * Math.cos(t), end = Math.min(1.5, Math.asin(clamp((cx + 4) / r.R, 0, 0.9975))), arc = (dy, back) => { for (let i = 0; i <= 24; i++) { const t = (back ? 1 - i / 12 : i / 12 - 1) * end; c.lineTo(X(t), Y(t) + dy) } }
      const G = c.createLinearGradient(cx - r.R, 0, cx + r.R, 0); for (const [p, o] of [[0, 0.03], [0.14, 0.12], [0.25, 0.42], [0.34, 0.16], [0.5, 0.24], [0.78, 0.12], [0.86, 0.2], [1, 0.03]]) G.addColorStop(p, `rgb(120 215 250 / ${o * (r === focus || r === song ? 1.15 : 0.8)})`)
      c.beginPath(); arc(0); arc(r.h, true); c.fillStyle = '#04101ad0'; c.fill(); c.fillStyle = G; c.fill()
      const E = c.createLinearGradient(cx - r.R, 0, cx + r.R, 0); for (const [p, o] of [[0, 0.1], [0.27, 0.95], [0.5, 0.7], [1, 0.08]]) E.addColorStop(p, `rgb(190 240 255 / ${o})`)
      c.strokeStyle = E; c.lineWidth = 1.4; c.beginPath(); arc(0); c.stroke(); c.globalAlpha = 0.45; c.beginPath(); arc(r.h); c.stroke(); c.globalAlpha = 1
      const tick = (t, y0, y1, o, wd = 1.2) => { const cs = Math.cos(t); if (cs < 0.12 || Math.abs(t) > end) return; c.globalAlpha = o * cs; c.fillRect(X(t) - (wd * cs) / 2, Y(t) + y0, Math.max(0.6, wd * cs), y1 - y0) }
      c.fillStyle = '#bfefff'
      if (r === focus) {
        const n = lib.items.length, per = Math.max(1, Math.round(5 / (r.rate * r.R))), reach = Math.ceil(1.5 / r.rate); for (let i = Math.max(0, Math.ceil((s - reach) / per) * per); i <= Math.min(n - 1, s + reach); i += per) tick((i - s) * r.rate, 1, i % (per * 5) ? 8 : 13, 0.75)
        // As on a real lens, a bar shows how much is in focus either side.
        const k = a < 0.05 ? 12 : Math.min(14, 0.7 / (15 * a * a) / Math.max(L.g, 0.01) + 0.4), t = Math.min(end, k * r.rate); c.globalAlpha = 1; c.strokeStyle = '#eafbff'; c.lineWidth = 3; c.beginPath(); for (let i = -10; i <= 10; i++) c.lineTo(X((i / 10) * t), Y((i / 10) * t) - 1); c.stroke()
      } else if (r === song) {
        const N = 220, mid = r.h / 2; for (let i = 0; i < N; i++) { const u = i / N, t = (u - f) * r.span; if (Math.abs(t) > end) continue; const h = Math.max(1.5, bars[i] * (r.h / 2 - 7) * (power.lite ? 1 : 0.82 + (lv[i % 48] ?? 0) * 0.35)); c.fillStyle = u < f ? '#eafbff' : '#7fd8f5'; tick(t, mid - h, mid + h, u < f ? 1 : 0.55, 2.8) }
      } else for (let i = -40; i <= 40; i++) tick((i / 4 - (r.pos % 1)) * r.step, r.h - (i % 4 ? 3 : 5), r.h, 0.5)
      // names
      const put = (b, t) => { const cs = Math.cos(t), hide = cs < 0.22 || X(t) < L.keep || X(t) > w - 14 || (Math.abs(t) > 1.6); b.style.visibility = hide ? 'hidden' : ''; if (!hide) { b.style.transform = `translate(${X(t).toFixed(1)}px, ${(Y(t) + r.h / 2 + (r === focus ? 5 : -1)).toFixed(1)}px) translate(-50%, -50%) rotate(${(-(L.drop / r.R) * Math.tan(t)).toFixed(3)}rad) scaleX(${(0.35 + cs * 0.65).toFixed(2)})`; b.style.opacity = (0.35 + cs * 0.65).toFixed(2) } return hide ? null : X(t) }
      if (r === focus) { let last = -99; lib.bins.forEach((b, i) => { const x = put(b.el, (b.i + b.n / 2 - 0.5 - s) * r.rate); if (x !== null) { if (x - last < b.w) b.el.style.visibility = 'hidden'; else last = x } }) } else r.el?.forEach((b, i) => put(b, (i - r.pos) * r.step))
    }
    c.globalAlpha = 1; const y0 = focus.y + L.drop - 9, y1 = song.y + L.drop + song.h, I = c.createLinearGradient(0, y0, 0, y1); I.addColorStop(0, '#eafbff'); I.addColorStop(0.75, '#eafbff66'); I.addColorStop(1, '#eafbff'); c.fillStyle = I; c.fillRect(cx - 0.8, y0, 1.6, 11); c.fillRect(cx - 0.8, song.y + L.drop, 1.6, song.h); c.fillStyle = SPARK; c.beginPath(); c.arc(cx, y0 - 3, 4, 0, 7); c.fill()
  }

  // ---- keeping it all in step
  function built() {
    runs = []; lib.items.forEach((t, i) => { const r = runs.at(-1); if (r?.a === t.album) r.j = i; else runs.push({ a: t.album, i, j: i, has: (x) => x && lib.at(x) >= 0 && x.album === t.album && lib.at(x) >= i && lib.at(x) <= runs.find((q) => q.i === i).j }) }); const pace = lib.items.length / Math.max(1, runs.length); for (const r of runs) r.pace = pace > 3 ? 0.9 : 1
    for (const b of focus.box.querySelectorAll('button')) b.remove(); for (const b of lib.bins) { b.el = el(`<button aria-label="${lib.sort.name} ${b.full}, ${b.n} songs">${b.full}</button>`); b.w = 16 + b.full.length * 8.5; b.el.onclick = () => { if (!focus.turned) go(b.i) }; focus.box.append(b.el) }
    root.classList.toggle('none2', !lib.items.length); $('.tally').textContent = lib.items.length ? `${lib.items.length} songs, ${long(total(lib.items))}` : 'No songs match'
    for (const [i, r] of live) r.remove(); live.clear(); const i = lib.at(player.track); s = clamp(s, 0, lib.items.length); go(i >= 0 ? i : 0); if (Math.abs(to - s) > 40) s = to - Math.sign(to - s) * 40; marksOn(); fit(); moved = true; again()
  }
  function fit() { focus.rate = clamp(76 / ((lib.items.length / Math.max(1, lib.bins.length)) * L.R), 7 / L.R, 0.5) }
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, small = W < 600, tall = !small && W < 1100; root.classList.toggle('sm', small); root.classList.toggle('md', tall)
    const hs = small ? [42, 32, 32, 32, 50] : [46, 34, 34, 34, 58], drop = small ? 14 : tall ? 24 : 30, R = small ? W * 0.62 : tall ? W * 0.56 : Math.min(660, W * 0.44), deepH = hs.reduce((p, q) => p + q + 5, 0) + drop * 2 + 8
    L = { W, H, drop, R, top: small ? 112 : 66, end: H - deepH + drop * 1.1, size: small ? 88 : tall ? 196 : 260 }
    L.yf = L.top + (L.end - L.top) * (small ? 0.34 : 0.4); L.xc = small ? 58 : tall ? 126 : W * 0.235; L.x = small ? 112 : tall ? 246 : W * 0.235 + 172; L.w = W - L.x - (small ? 14 : tall ? 30 : W * 0.12); L.vx = small ? W * 0.5 : W * 0.46; L.coc = small ? 46 : 74; L.keep = small ? 82 : tall ? 112 : Math.max(112, W / 2 - R * 1.08)
    let y = drop + 6; rings.forEach((r, j) => { r.h = hs[j]; r.y = y; r.R = R * (1 + j * 0.022); r.step = small ? 0.42 : tall ? 0.255 : 0.235; y += hs[j] + 5; r.box.style.cssText = `--y:${r.y + drop * 0.45}px;top:${r.y + drop * 0.45}px;height:${r.h + drop * 0.55}px` }); song.span = small ? 3.4 : 4.4
    root.style.setProperty('--lens', `${deepH}px`); box.style.setProperty('--w', `${L.w}px`); const act = $('.act2').style; act.left = `${L.x + L.w - (small ? 48 : 58)}px`; act.top = `${L.yf}px`; fit(); optics(); moved = true; again()
  }
  const optics = () => { L.g = 0.13 * a; L.rh = mix(L.W < 600 ? 46 : 38, 60, a); L.gap = 20 * a }
  let pending; const again = () => { if (power.lite && !pending) { pending = true; queueMicrotask(() => { pending = false; frame(0) }) } }
  let was = 0
  function frame(now) {
    if (!L.W) return; const lite = power.lite, lv = levels(48, now), a1 = 1 - stop / 7
    if (lite) { s = to; a = a1; for (const r of rings) if (r.items && !r.held) r.pos = r.get() } else {
      const n = clamp(Math.round((now - was) * 120), 1, 6); was = now // steady whatever the screen's speed
      for (let i = 0; i < n; i++) { v = v * 0.75 + (to - s) * 0.034; if (Math.abs(to - s) < 0.002 && Math.abs(v) < 0.002) { s = to; v = 0 } else s += v; a += (a1 - a) * 0.05; for (const r of rings) if (r.items && !r.held) r.pos += (r.get() - r.pos) * 0.09 }
    }
    if (moved || lite || v || Math.abs(a - a1) > 0.001) { optics(); paint(); moved = false }
    drawLights(lv); drawLens(lv)
  }
  lib.subs.add(built); let was2 = player.track
  playing(root, (t) => { const here = lib.items[Math.round(to)] === was2; bars = rngBars(t.seed, 220); was2 = t; if (here && lib.at(t) >= 0) go(lib.at(t)); moved = true; again() }); player.subs.add(() => { moved = true; again() })
  $('.np').onclick = () => { if (lib.at(player.track) < 0) { lib.tests.clear(); genre = 0; find.value = ''; lib.find('') } go(lib.at(player.track)); box.focus({ preventScroll: true }) }
  find.oninput = () => lib.find(find.value); let typed = '', at = 0
  root.addEventListener('keydown', (e) => {
    if (e.target === find) { if (e.key === 'Escape') { find.value = ''; lib.find(''); box.focus() } else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); box.focus() } return }
    const group = e.target.closest?.('.rg'), r = rings.find((q) => q.box === group); if (r?.items && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { const i = clamp(r.get() + (e.key === 'ArrowRight' ? 1 : -1), 0, r.items.length - 1); r.set(i); r.el[i].focus(); again(); return } if (e.target.matches('input[type=range]')) return
    const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -1e6, End: 1e6 }[e.key]; if (d) { e.preventDefault(); go(Math.round(to) + d); return }
    if (e.key === '/') { e.preventDefault(); find.focus(); return } if (e.target.closest('button')) return
    if (e.key === 'Enter') play(Math.round(to)); else if (e.key === ' ') { e.preventDefault(); player.toggle() } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const n = performance.now(); typed = n - at > 900 ? e.key : typed + e.key; at = n; const get = lib.sort.num ? (t) => t.title : (t) => String(lib.sort.get(t)), i = lib.items.findIndex((t) => get(t).toLowerCase().startsWith(typed.toLowerCase())); if (i >= 0) go(i) }
  })
  await document.fonts.ready; layout(); built(); s = to; new ResizeObserver(layout).observe(root); everyFrame(frame); box.focus({ preventScroll: true })
}
