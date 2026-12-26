// Holograms: what's playing, thrown into the air by a projector as some 36,000 points of light. Every kind of music has a solid of its own that the
// cover's wrapped around, and the sound pushes it out: low at its foot, high at its head. The next songs hang in the distance to the right, and the
// ones before to the left. Dragging turns it and a click makes it flat. Before a drop the light's drawn in, and then it bursts.
//
// Light only ever adds, so dark art is simply not there. That's why a dark cover is thrown more brightly.
import { $, clamp, el, follow } from '../dom'
import { player, shapeOf, wantShapes } from '../player'
import { moves, setPrefs, store } from '../store'
import { ALL, covers, darkroom, free, lamp, mix, program, sharp, step, surface, token, type Rgb } from './gl'
import { lineup, type Entry } from './lineup'
import type { Scene, Stage } from '.'

const DEPTH = 1100, /** How far down the picture something goes for coming nearer. */ SINK = 0.34, BARS = 132, SIDE = 3

/** What a song is made into, by the first of these that its genre fits: 1 a globe, 2 a record, 3 a ring, 4 a crystal, 5 a block, 6 a twist, 7 a landscape. */
const SOLIDS: [RegExp, number][] = [
  [/synthwave|vapor|retro|outrun|game|chip|anime|city pop|j-?pop|k-?pop/, 7],
  [/ambient|new age|world|chill|lo-?fi|drone|meditat|nature|space/, 1],
  [/techno|industrial|metal|dubstep|hard|noise|core|djent/, 5],
  [/jazz|soul|funk|blues|r&b|rnb|hip.?hop|rap|disco|reggae|dub|latin|swing|lounge/, 2],
  [/classic|piano|opera|baroque|orchest|score|soundtrack|chor|instrumental|musical/, 4],
  [/electro|house|trance|edm|dance|bass|garage|idm|break|club|synth/, 3],
  [/indie|rock|alternative|punk|folk|pop|country|singer|gaze|grunge|acoustic/, 6],
]
const solid = (e: Entry) => { const g = e.genre.toLowerCase(), hit = SOLIDS.find(([r]) => r.test(g)); if (hit) return hit[1]; let h = 7; for (const c of e.artist) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 1 + (h % 7) }

const SPACE = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform mat3 turn; uniform vec2 half_; uniform float dpr;
vec4 clip(vec3 p, out float k) { k = ${DEPTH}. / max(60., ${DEPTH}. - p.z); return vec4(p.xy * k / half_ * vec2(1, -1), 0, 1); }
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }`

const POINTS = `${SPACE}
layout(location=0) in vec4 at; layout(location=1) in vec4 look; layout(location=2) in vec4 mood; layout(location=3) in vec4 form;
// look: yaw, tilt, old layer, new layer. mood: strength, change 0 to 1, how much of it is flat at its foot, playing. form: solid from, solid to, blend, spin
uniform sampler2DArray art; uniform float N, time, bass, dim, hit, bands[8]; uniform vec3 ray; out vec3 ink; float live;
float band(float t) { t = clamp(t, 0., 1.) * 7.; int i = int(t); return mix(bands[i], bands[min(7, i + 1)], fract(t)) * live; }
vec3 lean(vec3 p, float t) { float c = cos(t), s = sin(t); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 turnY(vec3 p, float t) { float c = cos(t), s = sin(t); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
// The solids an album can be. Bright paint stands proud.
vec3 body(float kind, vec2 q, vec2 uv, float L, float spin, float r1, out float keep) {
  float e = pow(pow(abs(q.x), 6.) + pow(abs(q.y), 6.), .167), high = 1. - uv.y, up = L - .4; keep = 1.;
  if (kind < .5) { keep = smoothstep(1.02, .9, e + r1 * r1 * .3); return vec3(q * .5, up * .3 + band(length(q) * .72) * (.08 + .26 * L) + .02 * sin(q.x * 5. + time * .8) * cos(q.y * 4. - time * .6)); }
  float a = q.x * 3.14159, b = q.y * 1.5, v = band(high) * 1.5; vec3 n = vec3(cos(b) * sin(a), sin(b), cos(b) * cos(a));
  if (kind < 1.5) return lean(turnY(n * (.42 + (up + v) * .13), spin), -.3); // globe
  if (kind < 2.5) { float r = length(q); keep = smoothstep(1., .985, r) * smoothstep(.13, .15, r) * (.6 + .4 * step(.3, fract(r * 13.))); float t = spin * 2., c = cos(t), s = sin(t); return lean(vec3(mat2(c, s, -s, c) * q * .56, up * .08 + band(r) * .2), -1.05); } // record
  if (kind < 3.5) { float g = q.y * 3.14159, r = .14 + (up + band(abs(q.x)) * 1.5) * .09; return lean(turnY(vec3(sin(a) * (.38 + cos(g) * r), sin(g) * r, cos(a) * (.38 + cos(g) * r)), spin), -.75); } // ring
  if (kind < 4.5) { vec3 d = n / (abs(n.x) + abs(n.y) * .82 + abs(n.z)); return lean(turnY(d * (.44 + (up + v) * .12), spin), -.22); } // crystal
  if (kind < 5.5) { vec3 d = n / max(max(abs(n.x), abs(n.y)), abs(n.z)); return lean(turnY(d * (.3 + (up + v) * .1), spin), -.5); } // block
  if (kind < 6.5) { float w = abs(q.x), t = q.y * 4.4 + spin + (q.x > 0. ? 3.14159 : 0.) + (w - .5) * 1.1, r = .31 + (up + v) * .1; return lean(vec3(cos(t) * r, q.y * .43, sin(t) * r), -.12); } // twist
  keep = smoothstep(1., .9, length(q) + r1 * .12); return lean(turnY(vec3(q.x * .56, .1 - L * .22 - band(length(q)) * (.06 + .2 * L), q.y * .56), spin * .6), -.42); // landscape
}
void main() {
  float id = float(gl_VertexID); vec2 g = vec2(mod(id, N), floor(id / N)), uv = (g + .5) / N, q = uv * 2. - 1.; live = mood.w;
  float r1 = h1(id + 1.), r2 = h1(id * 1.3 + 7.), r3 = h1(id * .7 + 3.), lod = max(0., log2(256. / N));
  // On a change of song every point lets go, drifts, and settles as the next cover.
  float m = smoothstep(r1 * .45, r1 * .45 + .55, mood.y), loose = sin(m * 3.14159);
  vec3 c = mix(textureLod(art, vec3(uv, look.z), lod).rgb, textureLod(art, vec3(uv, look.w), lod).rgb, m), whole = textureLod(art, vec3(.5, .5, look.w), 8.).rgb;
  float L = dot(c, vec3(.3, .59, .11)), ka, kb;
  vec3 p = mix(body(form.x, q, uv, L, form.w, r1, ka), body(form.y, q, uv, L, form.w, r1, kb), smoothstep(0., 1., form.z)); float keep = mix(ka, kb, form.z), flat_ = mix(step(form.x, .5), step(form.y, .5), form.z);
  // The foot of a flat one streams back down to the projector.
  float foot = mood.z * flat_ * smoothstep(.45, 1., q.y + (r1 - .5) * .5), fall = fract(r2 + time * .16);
  p.y += foot * fall * .34; p.x *= 1. - foot * fall * .4; keep = mix(keep, keep * (1. - fall) * .9, foot);
  // Drawn in and trembling before a drop, and thrown out by it.
  float tight = dim * live, burst = hit * live;
  p *= (1. - .3 * tight) * (1. + burst * (.1 + .75 * r2 * r2 * r2)) * (1. + .04 * bass * live); p += tight * .03 * (vec3(r1, r2, r3) - .5) * sin(time * 40. + r3 * 90.);
  p += loose * vec3((r1 - .5) * 1.5, (r2 - .5) * 1.1 - .12, (r3 - .5) * 1.7);
  float cy = cos(look.x), sy = sin(look.x), ct = cos(look.y), st = sin(look.y);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy); p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  float k; vec3 w = turn * (at.xyz + p * at.w); gl_Position = clip(w, k);
  gl_PointSize = clamp(at.w / N * k * 1.75, 1.2, 9.) * dpr;
  float shimmer = .86 + .14 * sin(time * (1. + r2 * 2.) + r1 * 40.), poor = clamp(.42 / max(.05, dot(whole, vec3(.3, .59, .11))), .8, 2.4);
  // What's further back is fainter, so the front of a solid can be told from the back of it.
  float near = mix(1., clamp(.55 + p.z * 1.5, .16, 1.15), 1. - flat_);
  ink = (pow(c, vec3(2.2)) * (.5 + .7 * L) * poor + ray * .012) * keep * mood.x * near * shimmer * mix(1., .5, loose) * (1. - .7 * tight) * (1. + 1.4 * burst);
  if (keep * mood.x < .01) gl_Position = vec4(9, 9, 9, 1);
}`
const DOT = `#version 300 es
precision highp float; in vec3 ink; out vec4 o; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; o = vec4(ink * exp(-d * 2.2), 0); }`
/** The room, lit by whatever the projector's throwing. */
const AIR = `#version 300 es
precision highp float; uniform vec2 half_, core; uniform vec3 tint, high, low; uniform float dpr, reach, lit, haze; out vec4 o;
void main() {
  vec2 p = vec2(gl_FragCoord.x, 2. * half_.y * dpr - gl_FragCoord.y) / dpr - half_; float y = p.y / half_.y * .5 + .5, d = length((p - core) * vec2(.8, 1)) / reach;
  vec3 c = mix(high, low, smoothstep(0., 1.05, y)); c *= mix(1., .4, smoothstep(.5, 1.25, abs(p.x) / half_.x));
  o = vec4(c * (.45 + .55 * lit) + tint * (.02 * exp(-d * d * 2.) + .0035 * exp(-d * 1.3)) * lit * haze, 1);
}`
const THREAD = `${SPACE}
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 tint; out vec2 q; out vec3 ink; flat out float len;
void main() {
  float ka, kb; vec4 A = clip(turn * a.xyz, ka), B = clip(turn * b.xyz, kb); vec2 pa = A.xy * half_, pb = B.xy * half_, d = pb - pa; len = length(d); d = len > .01 ? d / len : vec2(1, 0);
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); float w = a.w * mix(ka, kb, c.x); q = vec2(mix(-w, len + w, c.x), mix(-w, w, c.y)); vec2 p = pa + d * q.x + vec2(-d.y, d.x) * q.y; q /= w; len /= w; ink = tint.rgb; gl_Position = vec4(p / half_, 0, 1);
}`
const GLOW = `#version 300 es
precision highp float; in vec2 q; in vec3 ink; flat in float len; out vec4 o; void main() { float d = length(vec2(q.x - clamp(q.x, 0., len), q.y)); if (d > 1.) discard; float f = 1. - d; o = vec4(ink * (f * f * f * .7 + smoothstep(.35, .1, d) * .55), 0); }`

/** Turns the room: columns, one after the other. */
const rot = (yaw: number, tilt: number) => { const c = Math.cos(yaw), s = Math.sin(yaw), k = Math.cos(tilt), t = Math.sin(tilt); return new Float32Array([c, s * t, -s * k, 0, k, t, s, -c * t, c * k]) }
const soft = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }

export function holo(box: HTMLElement, { wake, lost }: Stage): Scene {
  const [cv, gl, hdr] = surface(box, lost, wake), room = darkroom(gl), art = covers(gl, 256, wake), fine = sharp(gl, 2560 * 1440)
  const dots = program(gl, POINTS, DOT), lines = program(gl, THREAD, GLOW), air = program(gl, ALL, AIR), bare = gl.createVertexArray()
  /** Numbers in fours, one set for every thing that's drawn. */
  const feed = (n: number) => { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let i = 0; i < n; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, n * 16, i * 16); gl.vertexAttribDivisor(i, 1) } return (v: number[]) => { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STREAM_DRAW); return v.length / n / 4 } }
  const clouds = feed(4), threads = feed(3), name = el`<div class="name"><h2></h2><p></p></div>`, tag = el`<div class="tag" hidden><b></b><span></span></div>`
  box.append(name, tag)
  dots.use().int('art', 0)

  const G = { W: 0, H: 0, S: 0, y: 0, cell: 0, first: 0, pitch: 0, ring: 0, rx: 0, rz: 0, tall: 0 }
  const dust = Array.from({ length: 170 }, () => [Math.random(), Math.random(), Math.random()])
  let ink = { high: token('holo-air'), low: token('holo-low'), ray: token('holo-ray'), spark: token('wave-head') }, tint: Rgb = [...ink.ray], aim: Rgb = ink.ray
  let was: Entry | null = null, now: Entry | null = null, change = 1, form = [0, 0, 1], bars: number[] = [], had: Uint8Array | undefined
  let p = lineup()[1], peek = 0, away = 0, over = -1, hot = 0, line = 0, on = '', own = [0, 0], held = false, spin = 0, since = 9, turn = rot(0, 0), shown: { i: number; e: Entry; x: number; y: number; z: number; on: number }[] = []
  /** Where a place in the room comes out in the window, and how much nearer it is than the middle. */
  const spot = (x: number, y: number, z: number): [number, number, number] => { const X = turn[0] * x + turn[3] * y + turn[6] * z, Y = turn[1] * x + turn[4] * y + turn[7] * z, Z = turn[2] * x + turn[5] * y + turn[8] * z, k = DEPTH / Math.max(60, DEPTH - Z); return [G.W / 2 + X * k, G.H / 2 + Y * k, k] }
  /** A place on the song's line: how far along it is, and how high above it. */
  const along = (u: number, up = 0): [number, number, number] => { const x = u * 2 - 1, z = Math.sqrt(Math.max(0, 1 - x * x)) * G.rz; return [x * G.rx, G.ring + z * SINK - up, z] }
  const shape = () => (store.prefs.hallFlat || !now ? 0 : solid(now))
  const remake = () => { if (shape() !== form[1]) form = [form[1], shape(), 0]; wake() }

  /** A long name is made smaller, and then goes over two lines. */
  const fit = () => { const h = $('h2', name); h.style.fontSize = ''; h.style.whiteSpace = 'nowrap'; const w = h.scrollWidth, room = G.W * 0.86, px = parseFloat(getComputedStyle(h).fontSize); if (w > room) { h.style.fontSize = `${Math.max(px * 0.56, (px * room) / w)}px`; h.style.whiteSpace = '' } }
  const me: Scene = {
    titled: true,
    draw(m, dt) {
      const [n, i, at] = lineup()
      if (!n || !G.W || !now) return
      const th: number[] = [], add = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, c: Rgb, k: number) => { th.push(x0, y0, z0, w, x1, y1, z1, 0, c[0] * k, c[1] * k, c[2] * k, 0) }
      const goal = clamp(i + peek, 0, n - 1), t = m.time, lit = (1 - m.dim * 0.8) * (1 + m.hit * 0.8), words = 1 - m.words * 0.5, tr = player.track, f = tr?.duration ? player.t / tr.duration : 0
      // Having a look around doesn't last.
      if (peek && (away += dt) > 8) { peek = 0; over = -1; point() }
      p = !moves() || Math.abs(goal - p) > 12 ? goal : p + (goal - p) * step(dt, 4.5)
      if (!held) own = [mix(own[0], Math.round(own[0] / 6.2832) * 6.2832, step(dt, 0.7)), mix(own[1], 0, step(dt, 0.7))]
      change = moves() ? Math.min(1, change + dt / 1.5) : 1; form[2] = moves() ? Math.min(1, form[2] + dt * 1.5) : 1; spin += dt * (0.12 + m.loud * 0.55)
      tint = tint.map((v, k) => mix(v, aim[k], step(dt, 2.5))) as Rgb; hot = mix(hot, over >= 0 ? 1 : 0, step(dt, 10)); line = mix(line, on === 'line' ? 1 : 0, step(dt, 12)); since = m.struck ? 0 : since + dt
      turn = rot(moves() ? Math.sin(t * 0.11) * 0.07 : 0, moves() ? Math.sin(t * 0.083) * 0.025 : 0)
      const { S, y, cell, ring, rx, rz, tall } = G, layer = (e: Entry) => art.layer(e.src, e.palette[0] ?? '')

      const hoop = (py: number, a: number, b: number, w: number, c: Rgb, l: number, from = 0, to = 6.2832, parts = 72, fade = false) => { for (let j = 0; j < parts; j++) { const g = from + ((to - from) * j) / parts, h = from + ((to - from) * (j + 1)) / parts, k = fade ? l * soft(0.3, 0.75, Math.abs(Math.cos(g))) : l; add(Math.cos(g) * a, py + Math.sin(g) * b * SINK, Math.sin(g) * b, Math.cos(h) * a, py + Math.sin(h) * b * SINK, Math.sin(h) * b, w, c, k) } }
      hoop(ring, rx * 1.02, rz * 1.02, 3, ink.ray, 0.2 * lit, Math.PI, Math.PI * 2, 72, true); hoop(ring, rx * 0.2, rz * 0.2, 4, tint, 0.5 * lit); hoop(ring, rx * 0.12, rz * 0.12, 9, tint, (0.3 + m.bass * 0.5) * lit); hoop(ring, rx * 0.27, rz * 0.27, 2.5, ink.ray, 0.2 * lit, spin, spin + 4)
      add(0, ring, 0, 0, ring, 0, rx * 0.42, tint, (0.16 + m.bass * 0.12) * lit)
      // Every beat goes out over the floor.
      if (m.pace && since < 1.2) { const r = 0.27 + since * 0.95; hoop(ring, rx * r, rz * r, 5, tint, 0.5 * Math.exp(-since * 3.2) * (0.4 + m.bass) * soft(1.35, 0.9, r)) }
      // Light climbing from the projector.
      for (let j = 0; j < 36; j++) { const g = (j / 36) * 6.2832 + spin * 0.4, k = 0.5 + 0.5 * Math.sin(j * 5.1 + t * 0.9); add(Math.cos(g) * rx * 0.12, ring + Math.sin(g) * rz * 0.12 * SINK, Math.sin(g) * rz * 0.12, Math.cos(g) * S * 0.3, y + S * 0.4, Math.sin(g) * S * 0.3, 17, tint, (0.006 + 0.016 * k + 0.03 * m.bass * k) * lit * words) }
      // The song itself, standing along the front of the ring.
      const s = player.mine && shapeOf(player.mine), known = !player.live && !!tr?.duration && !!s?.length
      if (s !== had) { had = s; bars = s?.length ? Array.from({ length: BARS }, (_, j) => { const a = Math.floor((j * s.length) / BARS), b = Math.max(a + 1, Math.floor(((j + 1) * s.length) / BARS)); let top = 0; for (let q = a; q < b; q++) top = Math.max(top, s[q]); return top / 255 }) : [] }
      for (let j = 0; j < BARS; j++) {
        const u = (j + 0.5) / BARS, b = m.bands[Math.min(7, Math.floor(Math.abs(u * 2 - 1) * 8))], done = known ? u < f : true, v = (known ? bars[j] * (done ? 0.8 + 0.4 * b : 0.8) : b * 0.9) * tall + 2, near = known ? Math.max(0, 1 - Math.abs(u - f) * BARS * 0.35) : 0
        add(...along(u), ...along(u, v), 3 + near * 3, done ? tint : ink.ray, (done ? 0.7 + near : 0.12 + line * 0.12) * (known ? lit : 0.6 * lit))
      }
      if (tr?.duration && !player.live) { add(...along(f, -6), ...along(f, tall + 14), 5, ink.spark, 1.6); add(...along(f), ...along(f), 34, ink.spark, 0.5) }
      for (const [j, [a, b, c]] of dust.entries()) { const py = ((((b * 7 + j * 0.137 - t * 0.012 * (0.5 + a)) % 1) + 1) % 1 - 0.5) * G.H, x = (((j * 0.618 + c) % 1) - 0.5) * G.W + Math.sin(t * 0.2 + j) * 14, k = Math.exp(-((x / (S * 0.7)) ** 2)), z = (a - 0.5) * 500; add(x, py, z, x, py, z, 2.2 + b * 2.4, k > 0.2 ? tint : ink.ray, (0.05 + 0.3 * k * a) * lit) }

      const main = [0, y, 0, S, own[0] + (moves() ? Math.sin(t * 0.32) * 0.16 : 0), own[1] + 0.05, layer(was ?? now), layer(now), 0.62 * words, change, 1, 1, form[0], form[1], form[2], spin], small: number[] = []
      shown = []
      for (let k = Math.max(0, Math.ceil(p - SIDE - 0.5)); k <= Math.min(n - 1, Math.floor(p + SIDE + 0.5)); k++) {
        const rel = k - p, a = Math.abs(rel), side = Math.sign(rel), seen = soft(0.35, 0.95, a) * soft(SIDE + 0.5, SIDE - 0.4, a)
        if (seen < 0.02) continue
        const e = at(k), h = k === over ? hot : 0, far = Math.max(0, a - 1), x = side * (Math.min(1, a) * G.first + far * G.pitch), z = -60 - far * 210, py = y + S * 0.1 - far * 6, l = layer(e)
        shown.push({ i: k, e, x, y: py, z, on: seen })
        small.push(x, py - h * 12, z + h * 60, cell * (1.02 + h * 0.06), -side * Math.min(1, a) * 0.45 + h * Math.sin(t * 1.4) * 0.3, 0, l, l, seen * (0.4 + h * 0.3) * words, 1, 0, 0, 0, solid(e), h * h * (3 - 2 * h), spin * 0.8 + k * 1.7)
        add(x, py + cell * 0.78, z, x, py + cell * 0.78, z, cell * 0.42, ink.ray, (0.05 + h * 0.1) * seen * lit)
        for (let j = 0; j < 14; j++) { const g = (j / 14) * 6.2832, q = ((j + 1) / 14) * 6.2832, r = cell * 0.3; add(x + Math.cos(g) * r, py + cell * 0.78 + Math.sin(g) * r * 0.2, z, x + Math.cos(q) * r, py + cell * 0.78 + Math.sin(q) * r * 0.2, z, 2.4, ink.ray, (0.16 + h * 0.4) * seen * lit) }
      }

      fine.fit(cv, G.W, G.H)
      const peak = hdr.open()
      const dpr = cv.width / G.W, share = (q: typeof dots) => q.use().mat('turn', turn).num('half_', G.W / 2, G.H / 2).num('dpr', dpr)
      art.bind(0)
      fine.begin()
      room.open(cv.width, cv.height)
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(bare)
      air.use().num('half_', G.W / 2, G.H / 2).num('core', 0, y).num('tint', ...tint).num('high', ...ink.high).num('low', ...ink.low).num('dpr', dpr).num('reach', Math.max(S * 1.25, 260)).num('haze', clamp((ink.low[0] + ink.low[1] + ink.low[2]) * 9, 0.2, 1)).num('lit', lit * (0.8 + 0.4 * m.bass)); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      share(lines); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, threads(th))
      share(dots).num('time', t % 1000).num('bass', m.bass).num('dim', m.dim).num('hit', m.hit).list('bands', 1, m.bands).num('ray', ...ink.ray)
      const side = clamp(Math.round(S / 2.7 / 2) * 2, 130, 256)
      for (const [q, l] of [[side, main], [56, small]] as const) if (l.length) { dots.num('N', q); gl.drawArraysInstanced(gl.POINTS, 0, q * q, clouds(l)) }
      room.develop(0.9, peak)
      fine.end(); hdr.show()
      name.style.transform = `translateX(-50%) perspective(${DEPTH}px) rotateY(${(Math.atan2(turn[6], turn[0]) * 1.6).toFixed(4)}rad)`
    },
    fresh(what) {
      if (what === 'skin') { ink = { high: token('holo-air'), low: token('holo-low'), ray: token('holo-ray'), spark: token('wave-head') }; return }
      if (what === 'size') {
        const W = box.clientWidth, H = box.clientHeight, S = clamp(H * 0.56, 180, W * (W < 760 ? 0.72 : 0.44)), cell = S * 0.32, y = -H * 0.135
        Object.assign(G, { W, H, S, y, cell, first: S * 0.5 + cell * 0.95, pitch: cell * 1.95, ring: y + S * 0.5 + H * 0.107, rx: Math.min(W * 0.4, S * 1.2), rz: Math.min(W * 0.4, S * 1.2) * 0.3, tall: clamp(S * 0.095, 20, 60) })
        name.style.top = `${H / 2 + y + S * 0.42}px`; fit()
        return
      }
      const [n, i, at] = lineup(); peek = 0; over = -1; point()
      if (!n) return
      const e = at(i), b = $('h2', name)
      if (player.mine) wantShapes('hall', [player.mine])
      if (b.textContent !== e.title || $('p', name).textContent !== e.artist) {
        b.textContent = b.dataset.t = e.title; $('p', name).textContent = e.artist; fit()
        if (now && moves() && !box.closest('.singing')) name.animate([{ opacity: 0, filter: 'blur(14px)' }, { opacity: 1, filter: 'none' }], { duration: 900, delay: 250, fill: 'backwards', easing: 'ease-out' })
      }
      aim = lamp(e.palette)
      if (!now || now.src !== e.src || now.palette[0] !== e.palette[0]) { was = now; now = e; change = was ? 0 : 1; if (!was) tint = [...aim] }
      now = e
      if (!was) form = [shape(), shape(), 1]; else remake()
    },
    wheel(by) { const [n, i] = lineup(); peek = clamp(peek + by, -i, n - 1 - i); away = 0; over = -1; point() },
    menu: () => [{ say: 'Flat cover', on: store.prefs.hallFlat, run: () => { setPrefs({ hallFlat: !store.prefs.hallFlat }); remake() } }],
    off() { art.off(); wantShapes('hall', []); name.remove(); tag.remove(); hdr.off(); free(cv, gl) },
  }
  /** The part of the song's line that's straight above or below a place in the window, and how far off to the side it still is. */
  const nearest = (x: number): [number, number] => { let best = 0, off = 1e9; for (let j = 0; j <= 240; j++) { const [X] = spot(...along(j / 240)); if (Math.abs(X - x) < off) { off = Math.abs(X - x); best = j / 240 } } return [best, off] }
  /** What's under the mouse: another song, the song's line, or what's playing. */
  const under = (x: number, y: number): [string, number] => {
    for (const g of shown) { const [X, Y, k] = spot(g.x, g.y, g.z), r = G.cell * k * 0.56; if (g.on > 0.5 && Math.abs(x - X) < r && Math.abs(y - Y) < r) return ['song', g.i] }
    if (!player.live && player.track?.duration) { const [best, off] = nearest(x); if (off < 14) { const [, foot] = spot(...along(best)), [, head] = spot(...along(best, G.tall + 12)); if (y > head - 4 && y < foot + 16) return ['line', best] } }
    const [X, Y] = spot(0, G.y, 0)
    return Math.hypot(x - X, y - Y) < G.S * 0.48 ? ['main', 0] : ['', 0]
  }
  const point = (kind = '', v = 0) => {
    const g = kind === 'song' ? shown.find((s) => s.i === v) : undefined
    on = kind; cv.classList.toggle('onto', kind === 'song' || kind === 'line'); cv.classList.toggle('hold', kind === 'main')
    tag.hidden = !g
    if (g) { $('b', tag).textContent = g.i === lineup()[1] ? 'Playing' : g.e.title; $('span', tag).textContent = g.e.artist; const [x, y] = spot(g.x, g.y - G.cell * 0.62, g.z + 60); tag.style.left = `${clamp(x, 100, G.W - 100)}px`; tag.style.top = `${Math.max(56, y)}px` }
  }
  cv.onpointermove = (e) => { if (held) return; const [k, v] = under(e.offsetX, e.offsetY), o = k === 'song' ? v : -1; if (o !== over) { if (o >= 0 && over >= 0) hot = 0; over = o; } if (k !== on || k === 'song') wake(); point(k, v) }
  cv.onpointerleave = () => { over = -1; point(); wake() }
  cv.onpointerdown = (e) => {
    if (e.button) return
    const [k, v] = under(e.offsetX, e.offsetY), x = e.clientX, y = e.clientY, [a, b] = own, dur = player.track?.duration ?? 0
    if (k === 'line') { player.seek(v * dur); const left = cv.getBoundingClientRect().left; follow((q) => player.seek(nearest(q.clientX - left)[0] * dur)) }
    else if (k === 'main') follow((q) => { if (!held && Math.hypot(q.clientX - x, q.clientY - y) < 5) return; held = true; own = [a + (q.clientX - x) / 170, clamp(b - (q.clientY - y) / 220, -1, 1)]; wake() }, () => { if (!held) { setPrefs({ hallFlat: !store.prefs.hallFlat }); remake() } held = false })
  }
  cv.onclick = (e) => { const [k, v] = under(e.offsetX, e.offsetY); if (e.detail < 2 && k === 'song') { peek = 0; lineup()[2](v).go(); point(); wake() } }
  cv.ondblclick = (e) => { if (under(e.offsetX, e.offsetY)[0]) e.stopPropagation() }
  return me
}
