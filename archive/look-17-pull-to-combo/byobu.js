// Folding screen: the player as a Japanese folding screen, six leaves of glass standing in a moonlit room. The leaf you use opens flat;
// the rest fold away beside it but stay readable. Picking something on one leaf narrows the ones after it. Folded shut, it's the small player.
import { buttons, clamp, COLS, el, everyFrame, GLSL, gpu, icon, lean, levels, library, long, mix, player, playing, power, rngBars, rowList, SPARK, time, total, value, verse } from './base.js'
import { fitted } from '../shared.js'
import './byobu.css'

const LEAVES = [['genres', 'Genres'], ['artists', 'Artists'], ['albums', 'Albums'], ['songs', 'Songs'], ['queue', 'Up next'], ['words', 'Lyrics']]
const FRAG = `${GLSL}
uniform vec2 view, size, mid; uniform float P, base, back, tall, now; uniform mat3 inv; uniform vec4 hinge[7]; uniform vec3 tint, moon; uniform sampler2D art; out vec4 frag;
// What the round window looks out on: a moon, mist, and bamboo leaning in the wind.
vec3 outside(vec2 q, float soft) {
  float up = clamp(.5 - q.y * .5, 0., 1.); vec3 c = mix(vec3(.2, .5, .62), vec3(.035, .13, .22), up); vec2 m = q - vec2(.26, -.34); float d = length(m), e = .012 + soft * .25;
  float crater = noise(m * 13. + 3.) * .5 + noise(m * 29.) * .25; c += vec3(.35, .7, .85) * exp(-d * 2.6) * .75; c = mix(c, vec3(.86, .97, 1.) * (1.02 - crater * .34), smoothstep(.25 + e, .25 - e, d)); c = mix(c, vec3(.34, .66, .76), smoothstep(-.1, 1.05, q.y + (noise(q * vec2(2.2, 5.) + vec2(now * .03, 0)) - .5) * .5) * .72);
  for (int i = 0; i < 7; i++) { float f = float(i), far = h1(f + 2.), x0 = -.95 + f * .31 + h1(f) * .14, sway = sin(now * .5 + f * 2.) * .012 * (1. - q.y), bend = (h1(f + 9.) - .5) * .22, x = q.x - x0 - bend * (q.y - 1.) * (q.y - 1.) * .3 - sway, w = mix(.012, .032, far), s = smoothstep(w + e * .8, w - e * .5, abs(x));
    float knot = smoothstep(.012, .0, abs(fract(q.y * 2.4 + f * .37) - .5) * .4); vec3 k = mix(vec3(.12, .32, .4), vec3(.012, .045, .065), far); c = mix(c, k + vec3(.2, .45, .5) * smoothstep(w, w * .5, abs(x + w * .75)) * .35 * (1. - knot), s * mix(.55, 1., far));
    for (int j = 0; j < 4; j++) { float g = f * 5. + float(j), y = -1. + h1(g) * 1.5, side = h1(g + 3.) > .5 ? 1. : -1., an = side * (.5 + h1(g + 5.) * .7) + sin(now * .7 + g) * .05; vec2 o = vec2(x, q.y - y); o = mat2(cos(an), -sin(an), sin(an), cos(an)) * o; float L = .2 + .12 * far, v = clamp(o.y / L, 0., 1.), lw = .026 * sin(v * 3.14) * (1.15 - v); c = mix(c, k, smoothstep(lw + e * .5, lw - e * .4, abs(o.x)) * step(0., o.y) * step(o.y, L) * mix(.5, 1., far)); } }
  return c;
}
vec3 wall(vec2 p, float soft) {
  vec2 q = (p - moon.xy) / moon.z; float r = length(q), e = .004 + soft * .12; vec2 g = abs(fract(p / vec2(210., 300.) + vec2(.5, .2)) - .5) * vec2(210., 300.); float bars = smoothstep(3. + soft * 40., 1., min(g.x, g.y)) * (1. - soft);
  vec3 c = vec3(.012, .036, .052) + vec3(.05, .15, .2) * exp(-max(r - 1., 0.) * 1.9); c *= 1. - bars * .55; if (r < 1. + e) c = mix(c, outside(q, soft), smoothstep(1. + e, 1. - e, r)); c += vec3(.75, .95, 1.) * smoothstep(.012 + e, .0, abs(r - 1.012)) * (.8 - soft * .5); return c;
}
vec3 leafs(vec2 o, vec3 d, vec3 c, float hgt) {
  float best = 1e8; vec3 k = c; for (int i = 0; i < 6; i++) { vec2 a = hinge[i].xy, e = hinge[i + 1].xy - a, w = a - o; float det = d.x * e.y - d.z * e.x, t = (w.x * e.y - w.y * e.x) / det, s = (w.x * d.z - w.y * d.x) / det; if (t < 0. || t > best || s < 0. || s > 1.) continue; float y = hgt - d.y * t; if (y > tall) continue; best = t;
    float wd = length(e), sm = 3. + t * .03, ed = min(s, 1. - s) * wd, u = mix(hinge[i].z, hinge[i + 1].z, s), v = 1. - y / tall; vec3 im = textureLod(art, vec2(u, v), 3.5 + t * .006).rgb; k = mix(c, im * .34 + tint * .1, .62) + tint * (exp(-ed / sm) * .55 + exp(-y / sm) * .5 + exp(-(tall - y) / sm) * .5); k += tint * .06 * step(.5, fract(y / 44.)) * hinge[i].w; }
  return k;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x / view.x * size.x, (1. - gl_FragCoord.y / view.y) * size.y) - mid; vec3 ro = inv * vec3(0, 0, P), rd = inv * normalize(vec3(p, -P)), c; float tw = (-back - ro.z) / rd.z, tf = (base - ro.y) / rd.y;
  if (rd.y > 0. && tf < tw) {
    vec3 o = ro + rd * tf, r = vec3(rd.x, -rd.y, rd.z); float t2 = (-back - o.z) / r.z, near = clamp(1. + o.z / back, 0., 1.); vec3 m = leafs(o.xz, r, wall((o + r * t2).xy, .1 + near * .22), 0.);
    float fr = .34 + .66 * pow(1. - abs(rd.y), 3.), seam = smoothstep(2.4, .6, abs(fract(o.x / 170.) - .5) * 170.); c = vec3(.006, .017, .026) + m * fr * (1. - seam * .45);
    for (int i = 0; i < 6; i++) { vec2 a = hinge[i].xy, e = hinge[i + 1].xy - a, w = o.xz - a; float d = length(w - e * clamp(dot(w, e) / dot(e, e), 0., 1.)); c += tint * (exp(-d / 42.) * .16 + exp(-d / 5.) * .5); }
  } else c = wall((ro + rd * tw).xy, 0.);
  c += vec3(.06, .15, .19) * exp(-length((p - moon.xy * .75) / moon.z) * 1.15) * .5; vec2 v = p / size; c *= 1. - dot(v, v) * .75; frag = vec4(pow(film(c * 1.15), vec3(.9)) + (h2(gl_FragCoord.xy) - .5) / 255., 1);
}`

export default async function (root) {
  root.classList.add('six'); const lib = await library(), pick = { genre: null, artist: null, album: null }
  root.innerHTML = `<canvas class="room2"></canvas><div class="space"><div class="stand">${LEAVES.map(([k, n]) => `<section class="leaf ${k}" aria-label="${n}"><div class="paint"></div><div class="in"><h2><button>${n}</button></h2><div class="body2"></div></div><canvas class="wav"></canvas><i class="edge"></i></section>`).join('')}</div></div>
    <footer class="foot"><button class="np" aria-label="Find the song that's playing"><b data-n="title"></b><span data-n="by"></span></button>${buttons}<p class="clock"><time data-n="time"></time> of <time data-n="long"></time></p><button class="shutb" aria-pressed="false">Fold shut</button><input type="range" min="0" max="1000" data-do="seek" aria-label="Position in the song"></footer>`
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], leaf = $$('.leaf').map((e, i) => ({ e, k: LEAVES[i][0], in: e.querySelector('.in'), body: e.querySelector('.body2'), paint: e.querySelector('.paint'), wav: e.querySelector('.wav'), o: 0, s: 1, w: 0, open: null })), at = (k) => leaf.find((l) => l.k === k), stand = $('.stand'), eye = lean(root), g = gpu($('.room2'))
  let L = {}, open = 3, shut = false, move = 1, bars = [], cur = 0, F = { w: 0, a: 0, act: 0 }, tint = [0.55, 0.9, 1], pr, art, over = -1

  // ---- what's on each leaf
  const row = (label, n, max, on, go) => { const b = el(`<button class="pick2" aria-pressed="${on}"><b>${label}</b><span>${n}</span><i style="width:${(n / max) * 100}%"></i></button>`); b.onclick = (e) => { e.stopPropagation(); go() }; return b }
  const count = (list, f) => { const m = new Map(); for (const t of list) m.set(f(t), (m.get(f(t)) ?? 0) + 1); return [...m] }
  const choose = (k, v) => { pick[k] = pick[k] === v ? null : v; if (k === 'genre') pick.artist = pick.album = null; if (k === 'artist') pick.album = null; for (const [n, f] of [['genre', (t) => t.album.genre], ['artist', (t) => t.artist], ['album', (t) => t.album]]) pick[n] ? lib.tests.set(n, (t) => f(t) === pick[n]) : lib.tests.delete(n); lib.build() }
  const songs = at('songs').body; songs.innerHTML = `<div class="tools2"><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"><p class="tally" aria-live="polite"></p><div class="by2" role="group" aria-label="Sort by">${COLS.filter((c) => c.k !== 'genre').map((c) => `<button data-k="${c.k}">${c.name}</button>`).join('')}</div></div><div class="roll" tabindex="0" role="grid" aria-label="Songs"></div>`
  const roll = $('.roll'), find = $('.songs input'), play = (i) => { const t = lib.items[i]; if (!t) return; if (t === player.track) player.toggle(); else player.play(lib.items, i) }
  const list = rowList(roll, { h: 46, make: (i) => { const t = lib.items[i], r = el(`<div class="song2" role="row"><button class="go3" tabindex="-1" aria-label="Play ${t.title}"><img alt="" src="${t.album.coverUrl}">${icon.play}</button><p><b>${t.title}</b><span>${t.artist}</span></p><em>${['title', 'artist', 'length'].includes(lib.sort.k) ? t.album.title : value(t, lib.sort.k)}</em><time>${time(t.duration)}</time><button class="nx3" tabindex="-1" aria-label="Play ${t.title} next">${icon.add}</button></div>`); r.querySelector('.go3').onclick = (e) => { e.stopPropagation(); play(i) }; r.querySelector('.nx3').onclick = (e) => { e.stopPropagation(); player.queue.splice(player.i + 1, 0, t); player.tell(); queue() }; r.onclick = (e) => { cur = i; list.paint(); if (open !== 3 || L.sm) play(i); e.stopPropagation() }; r.ondblclick = () => play(i); return r }, mark: (r, i) => { r.classList.toggle('on', lib.items[i] === player.track); r.ariaSelected = i === cur } })
  $$('.by2 button').forEach((b) => (b.onclick = () => lib.order(b.dataset.k))); find.oninput = () => lib.find(find.value)
  function queue() { const q = player.queue.slice(player.i, player.i + 60), b = at('queue').body; b.replaceChildren(...q.map((t, i) => { const r = el(`<button class="song2 ${i ? '' : 'on'}"><img alt="" src="${t.album.coverUrl}"><p><b>${t.title}</b><span>${t.artist}</span></p><time>${time(t.duration)}</time></button>`); r.onclick = (e) => { e.stopPropagation(); if (i) player.play(player.queue, player.i + i) }; return r })); b.scrollTop = 0 }
  let line = -1; function words() { const t = player.track, b = at('words').body, v = verse(t); if (b.dataset.id !== t.id) { b.dataset.id = t.id; b.replaceChildren(...v.map((x, i) => { const p = el(`<button>${x}</button>`); p.onclick = (e) => { e.stopPropagation(); player.seek(i / v.length + 0.001) }; return p })); line = -1 } const k = Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length)); if (k !== line) { line = k; [...b.children].forEach((p, i) => p.classList.toggle('on', i === k)); const on = b.children[k]; b.scrollTo({ top: on.offsetTop - b.clientHeight * 0.4, behavior: power.lite ? 'auto' : 'smooth' }) } }
  function built() {
    const inG = lib.all.filter((t) => !pick.genre || t.album.genre === pick.genre), inA = inG.filter((t) => !pick.artist || t.artist === pick.artist), gs = count(lib.all, (t) => t.album.genre).sort((a, b) => a[0].localeCompare(b[0])), as = count(inG, (t) => t.artist).sort((a, b) => a[0].localeCompare(b[0])), al = [...new Set(inA.map((t) => t.album))].sort((a, b) => a.title.localeCompare(b.title))
    at('genres').body.replaceChildren(row('All', lib.all.length, lib.all.length, !pick.genre, () => { if (pick.genre) choose('genre', pick.genre) }), ...gs.map(([k, n]) => row(k, n, 140, k === pick.genre, () => choose('genre', k))))
    at('artists').body.replaceChildren(row('All', inG.length, inG.length, !pick.artist, () => { if (pick.artist) choose('artist', pick.artist) }), ...as.map(([k, n]) => row(k, n, 70, k === pick.artist, () => choose('artist', k))))
    at('albums').body.replaceChildren(...al.map((a) => { const b = el(`<button class="disc2" aria-pressed="${a === pick.album}" aria-label="${a.title}, ${a.artist}"><img alt="" loading="lazy" src="${a.coverUrl}"><b>${a.title}</b><span>${a.artist}, ${a.year}</span></button>`); b.onclick = (e) => { e.stopPropagation(); choose('album', a); if (pick.album && open === 2) turn(3) }; return b }))
    $$('.by2 button').forEach((b) => { const on = b.dataset.k === lib.sort.k; b.setAttribute('aria-pressed', on); b.textContent = COLS.find((c) => c.k === b.dataset.k).name + (on ? (lib.down ? ' ↓' : ' ↑') : '') }); $('.songs .tally').textContent = lib.items.length ? `${lib.items.length} songs, ${long(total(lib.items))}` : 'No songs match'
    const i = lib.at(player.track); cur = Math.max(0, i); list.set(lib.items.length); list.show(cur, true)
  }

  // ---- folding
  function turn(i) { open = clamp(i, 0, 5); move = 1; if (shut) { shut = false; shutLabel() } if (power.lite) frame(0) }
  const shutLabel = () => { const b = $('.shutb'); b.setAttribute('aria-pressed', shut); b.textContent = shut ? 'Open out' : 'Fold shut'; root.classList.toggle('shut', shut) }
  $('.shutb').onclick = () => { shut = !shut; shutLabel(); if (shut) open = 5; else open = 3; move = 1; measure(); if (power.lite) frame(0) }
  leaf.forEach((l, i) => { l.e.addEventListener('click', () => { if (i !== open) turn(i) }); l.e.addEventListener('pointerenter', () => { over = i; move = 1 }); l.e.addEventListener('pointerleave', () => { if (over === i) over = -1; move = 1 }); l.wav.onclick = (e) => { e.stopPropagation(); const b = l.wav.getBoundingClientRect(); player.seek(clamp(mix(l.u0, l.u1, (e.clientX - b.left) / b.width), 0, 0.999)) } })
  function measure() { const { W, sm, md } = L, room = W - (sm ? 8 : md ? 26 : 70), act = shut ? Math.min(330, W - 90) : sm ? W * 0.8 : md ? Math.min(440, W * 0.52) : Math.min(640, W * 0.42), fold = shut ? 70 : sm ? 62 : md ? 186 : Math.min(262, W * 0.176), k = shut ? 0.12 : clamp((room - act) / (5 * fold), 0.2, 0.86); F = { act, fold, slim: Math.max(16, fold * k), deep: fold * Math.sqrt(1 - k * k), room } }
  function layout() {
    const W = root.clientWidth, H = root.clientHeight; L = { W, H, sm: W < 600, md: W >= 600 && W < 1100, P: Math.max(1500, W * 1.2), cx: W / 2, cy: H * 0.4 }; root.classList.toggle('sm', L.sm); root.classList.toggle('md', L.md); L.foot = L.sm ? 118 : 92; L.tall = H - L.foot - (L.sm ? 12 : 26); L.base = H - L.foot - L.cy; measure()
    const s = $('.space').style; s.perspective = `${L.P}px`; s.perspectiveOrigin = `${L.cx}px ${L.cy}px`; stand.style.left = `${L.cx}px`; stand.style.top = `${L.cy}px`; for (const l of leaf) { l.e.style.top = `${L.base - L.tall}px`; l.e.style.height = `${L.tall}px`; l.open = null } list.h = 46; move = 1; fold(1); list.set(lib.items.length); list.show(cur, true); again()
  }
  /** Sets every leaf by how open it is and which way it leans, then lines them up hinge to hinge. */
  function fold(k) {
    let busy = 0; leaf.forEach((l, i) => { const j = i - open, o = j ? (over === i && !L.sm && !shut ? 0.16 : 0) : 1, s = j === 0 ? l.s : j > 0 ? (j % 2 ? 1 : -1) : j % 2 ? -1 : 1; busy += Math.abs(o - l.o) + Math.abs(s - l.s); l.o += (o - l.o) * k; l.s += (s - l.s) * k; if (Math.abs(o - l.o) < 0.002) l.o = o; if (Math.abs(s - l.s) < 0.004) l.s = s; 
      // Seen from the middle, a leaf that turns away looks thinner than one that turns towards you; evening them out keeps them all readable.
      const n = Math.abs(j), out = j ? (n % 2 ? 1 : -1) * F.deep * ((F.act / 2 + (n - 0.5) * F.slim) / L.P) : 0, wide = Math.max(12, F.slim + out); if (l.f === undefined || k === 1) l.f = wide; busy += Math.abs(wide - l.f) * 0.02; l.f += (wide - l.f) * k
      l.a = Math.atan2(F.deep, l.f) * (1 - l.o) * l.s; l.w = mix(Math.hypot(F.deep, l.f), F.act, l.o) })
    const flat = (l) => l.w * Math.cos(l.a), a = leaf[open], rest = leaf.reduce((n, l) => n + (l === a ? 0 : flat(l)), 0), fit = Math.min(1, Math.max(0.2, (F.room - flat(a)) / rest)); for (const l of leaf) if (l !== a) l.w *= fit
    let x = 0, z = 0; for (const l of leaf) { l.x = x; l.z = z; x += flat(l); z -= l.w * Math.sin(l.a) } const T = x, z0 = a.z, kl = L.P / (L.P - (leaf[0].z - z0)), kr = L.P / (L.P - (z - z0)), mid = (T * kr) / (kl + kr); L.T = T; L.end = [T - mid, z - z0]
    for (const l of leaf) {
      const w = flat(l), wide = l.o > 0.5, body = wide ? F.act : F.slim; l.u0 = l.x / T; l.u1 = (l.x + w) / T; l.x -= mid; l.z -= z0; l.e.style.width = `${l.w.toFixed(1)}px`; l.e.style.transform = `translate3d(${l.x.toFixed(1)}px, 0, ${l.z.toFixed(1)}px) rotateY(${l.a.toFixed(4)}rad)`
      if (l.open !== wide || l.was !== body) { l.open = wide; l.was = body; l.e.classList.toggle('flat', wide); l.in.style.width = `${body}px`; if (l.k === 'songs') { list.h = wide ? 46 : 32; list.set(lib.items.length); list.show(cur, true) } if (l.k === 'words') line = -1 }
      l.in.style.transform = `scaleX(${(l.w / body).toFixed(3)})`; l.in.style.opacity = clamp(Math.abs(2 * l.o - 1) * 1.6 - 0.25, 0, 1).toFixed(2); const size = Math.max(T, L.tall); l.paint.style.cssText = `width:${w.toFixed(1)}px;transform:scaleX(${(l.w / w).toFixed(3)});background-size:${size}px ${size}px;background-position:${(-l.u0 * T - (size - T) / 2).toFixed(1)}px center`
    }
    return busy
  }

  // ---- the waveform runs across every leaf
  const strip = new OffscreenCanvas(8, 8), sc = strip.getContext('2d')
  function waves(lv) {
    const T = Math.ceil(L.T), h = 46, f = player.t / player.track.duration, n = Math.floor(T / 5); if (strip.width !== T || strip.height !== h) { strip.width = T; strip.height = h } sc.clearRect(0, 0, T, h)
    for (let i = 0; i < n; i++) { const u = i / n, v = Math.max(1.5, bars[Math.floor(u * 300)] * h * 0.44 * (power.lite ? 1 : 0.75 + lv[i % 48] * 0.45)); sc.fillStyle = u < f ? '#eafbff' : '#8fe6ff80'; sc.fillRect(i * 5, h / 2 - v, 2.6, v * 2) } sc.fillStyle = SPARK; sc.fillRect(f * T - 1.5, 0, 3, h)
    for (const l of leaf) { const w = Math.max(1, Math.round((l.u1 - l.u0) * T)); if (l.wav.width !== w || l.wav.height !== h) { l.wav.width = w; l.wav.height = h } const c = l.wav.getContext('2d'); c.clearRect(0, 0, w, h); c.drawImage(strip, l.u0 * T, 0, w, h, 0, 0, w, h) }
  }
  if (g) { pr = g.program(FRAG); art = g.picture(0) }
  let was = 0, pending; const again = () => { if (power.lite && !pending) { pending = true; queueMicrotask(() => { pending = false; frame(0) }) } }
  function frame(now) {
    if (!L.W) return; const lite = power.lite, k = lite ? 1 : 1 - Math.exp(-Math.min(0.1, now - was) * 8.5), lv = levels(48, now); was = now; if (move) { move = fold(k) > 0.001 ? 1 : 0 } eye.step(); const b = eye.x * 0.045, a = -eye.y * 0.022; stand.style.transform = `rotateX(${a.toFixed(4)}rad) rotateY(${b.toFixed(4)}rad)`; waves(lv)
    if (!g) return; g.fit(L.sm ? 1 : 0.75); const { gl } = g, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); pr.use(); pr.int({ art: 0 }); gl.uniformMatrix3fv(pr.U('inv'), false, new Float32Array([cb, 0, sb, sa * sb, ca, -sa * cb, -ca * sb, sa, ca * cb]))
    const h = new Float32Array(28); leaf.forEach((l, i) => h.set([l.x, l.z, l.u0, l.o > 0.5 ? 1 : 0.5], i * 4)); h.set([L.end[0], L.end[1], 1, 0], 24); gl.uniform4fv(pr.U('hinge'), h); const r = L.sm ? L.W * 0.62 : Math.min(L.H * 0.52, L.W * 0.4) * 1.55; pr.set({ view: [gl.drawingBufferWidth, gl.drawingBufferHeight], size: [L.W, L.H], mid: [L.cx, L.cy], P: L.P, base: L.base, back: 900, tall: L.tall, now: lite ? 0 : now, tint, moon: [L.sm ? 0 : L.md ? -L.W * 0.34 : -L.W * 0.46, -L.H * 0.16, r] }); g.full()
  }
  playing(root, (t) => { bars = rngBars(t.seed, 300); for (const l of leaf) l.paint.style.setProperty('--art', `url("${t.album.coverUrl}")`); if (art) { const im = new Image(); im.onload = () => { art.put(im); again() }; im.src = t.album.coverUrl } queue(); list.paint(); again() }); player.subs.add(() => { words(); if (power.lite) again() })
  lib.subs.add(built); $('.np').onclick = () => { if (lib.at(player.track) < 0) { for (const k in pick) pick[k] = null; lib.tests.clear(); find.value = ''; lib.find('') } turn(3); cur = lib.at(player.track); list.show(cur, true); roll.focus({ preventScroll: true }) }
  root.addEventListener('keydown', (e) => {
    if (e.target === find) { if (e.key === 'Escape') { find.value = ''; lib.find(''); roll.focus() } else if (e.key === 'ArrowDown') { e.preventDefault(); roll.focus() } return } if (e.target.matches('[type=range]')) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turn(open + (e.key === 'ArrowRight' ? 1 : -1)); return } if (e.key === '/') { e.preventDefault(); turn(3); find.focus(); return }
    const page = Math.floor(roll.clientHeight / list.h) - 1, d = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e6, End: 1e6 }[e.key]; if (d && open === 3) { e.preventDefault(); cur = clamp(cur + d, 0, lib.items.length - 1); list.show(cur); return }
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); player.toggle() } if (e.key === 'Enter' && e.target === roll) play(cur)
  })
  await document.fonts.ready; leaf.forEach((l, i) => { l.o = i === open ? 1 : 0; const j = i - open; l.s = j > 0 ? (j % 2 ? 1 : -1) : j % 2 ? -1 : 1 }); layout(); built(); words(); new ResizeObserver(layout).observe(root); everyFrame(frame); roll.focus({ preventScroll: true })
}
