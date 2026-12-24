// The hot version of light.js: the cover is projected onto a moving shape, and the shape moves with the music.
// Everything the projector throws: clouds of light points for the albums, and
// threads of light for the rest. Light only ever adds, so dark art is simply not there.
import { albums, el, power } from '../shared.js'

export const DEPTH = 1100
const SIZE = 256
const rot = (yaw, tilt) => { const [c, s, k, t] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tilt), Math.sin(tilt)]; return [c, s * t, -s * k, 0, k, t, s, -c * t, c * k] } // columns; the same as CSS rotateX(tilt) rotateY(yaw)

const VIEW = `uniform mat3 turn; uniform vec2 half_; uniform float dpr;
vec3 place(vec3 p) { return turn * p; }
vec4 clip(vec3 p, out float k) { k = ${DEPTH}. / max(60., ${DEPTH}. - p.z); return vec4(p.xy * k / half_ * vec2(1, -1), 0, 1); }
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }`

const POINTS = `#version 300 es
precision highp float; precision highp sampler2DArray;
layout(location=0) in vec4 at; layout(location=1) in vec4 look; layout(location=2) in vec4 mood; layout(location=3) in vec4 form;
// look: yaw, tilt, old layer, new layer. mood: strength, change 0..1, glow, dissolve. form: shape from, shape to, blend, spin
uniform sampler2DArray art; uniform float N, time, bass, lev[24]; uniform vec3 rimInk; ${VIEW}
out vec3 ink;
vec3 lean(vec3 p, float t) { float c = cos(t), s = sin(t); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 turnY(vec3 p, float t) { float c = cos(t), s = sin(t); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
// The solids an album can be: 0 its flat cover, then one for each genre. Gives a point, which way is out, and where it falls on the art.
vec3 body(float kind, vec2 q, float spin, float r1, out vec3 out_, out vec2 uv, out float keep) {
  float a = q.x * 3.14159, b = q.y * 1.5; keep = 1.; out_ = vec3(0, 0, 1); uv = q * .5 + .5; vec3 n = vec3(cos(b) * sin(a), sin(b), cos(b) * cos(a)), p;
  if (kind < .5) { float e = pow(pow(abs(q.x), 6.) + pow(abs(q.y), 6.), .167); keep = smoothstep(1.02, .9, e + r1 * r1 * .3); return vec3(q * .5, 0); }
  if (kind < 1.5) { p = lean(turnY(n * .47, spin), -.3); out_ = normalize(p); }
  else if (kind < 2.5) { float r = length(q), t = spin * 2., c = cos(t), s = sin(t); keep = smoothstep(1., .985, r) * smoothstep(.13, .15, r) * (.6 + .4 * step(.3, fract(r * 13.))); out_ = lean(vec3(0, 0, 1), -.8); return lean(vec3(mat2(c, s, -s, c) * q * .56, 0), -.8); }
  else if (kind < 3.5) { float g = q.y * 3.14159; vec3 m = vec3(sin(a), 0, cos(a)); out_ = lean(turnY(m * cos(g) + vec3(0, sin(g), 0), spin), -.95); p = lean(turnY(m * .37, spin), -.95) + out_ * .165; }
  else if (kind < 4.5) { p = lean(turnY(n / (abs(n.x) + abs(n.y) * .82 + abs(n.z)) * .52, spin), -.2); out_ = normalize(p); }
  else if (kind < 5.5) { vec2 f = vec2(fract((q.x + 1.) * 2.) * 2. - 1., q.y); float side = floor((q.x + 1.) * 2.) * 1.5708 + spin; p = lean(turnY(vec3(f * .35, .35), side), -.4); out_ = lean(turnY(vec3(0, 0, 1), side), -.4); }
  else if (kind < 6.5) { float t = q.y * 3.3 + spin + (q.x > 0. ? 3.14159 : 0.) + (abs(q.x) - .5) * 2.2; p = lean(vec3(cos(t) * .4, q.y * .47, sin(t) * .4), -.12); out_ = vec3(cos(t), 0, sin(t)); }
  else { keep = smoothstep(1., .9, length(q) + r1 * .12); out_ = lean(vec3(0, -1, 0), -.62); return lean(turnY(vec3(q.x * .58, .06, q.y * .58), sin(spin) * .3), -.62); }
  // The art stays facing you while the shape turns underneath it.
  uv = p.xy * 1.04 + .5; return p;
}
void main() {
  float id = float(gl_VertexID), n = N; vec2 g = vec2(mod(id, n), floor(id / n)), q = (g + .5) / n * 2. - 1.;
  float r1 = h1(id + 1.), r2 = h1(id * 1.3 + 7.), r3 = h1(id * .7 + 3.), lod = log2(${SIZE}. / n);
  float m = smoothstep(r1 * .45, r1 * .45 + .55, mood.y), loose = sin(m * 3.14159), k2 = smoothstep(0., 1., form.z), ka, kb; vec3 oa, ob; vec2 ua, ub;
  vec3 pa = body(form.x, q, form.w, r1, oa, ua, ka), pb = body(form.y, q, form.w, r1, ob, ub, kb), p = mix(pa, pb, k2), away = mix(oa, ob, k2); vec2 uv = mix(ua, ub, k2); float keep = mix(ka, kb, form.z);
  vec3 c = mix(textureLod(art, vec3(uv, look.z), lod).rgb, textureLod(art, vec3(uv, look.w), lod).rgb, m); float L = dot(c, vec3(.3, .59, .11)), beat = bass * step(.5, mood.w);
  // Each band of the music pushes its own part of the shape.
  float at_ = abs(fract(atan(p.x, -p.y) / 6.28318 + .5) * 2. - 1.) * 22.9; int lo = int(at_); float band = mix(lev[lo], lev[min(lo + 1, 23)], smoothstep(0., 1., fract(at_)));
  p += away * ((L - .4) * .13 + mood.w * (band * .1 + beat * .05) * (.5 + L * .6));
  float cy = cos(look.x), sy = sin(look.x), ct = cos(look.y), st = sin(look.y); vec3 face = vec3(away.x * cy + away.z * sy, away.y, -away.x * sy + away.z * cy);
  p += loose * vec3((r1 - .5) * 1.7, (r2 - .5) * 1.2 - .12, (r3 - .5) * 1.9);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy); p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  float k; vec3 w = place(at.xyz + p * at.w); gl_Position = clip(w, k); gl_PointSize = clamp(at.w / n * k * 1.7, 1.2, 12.) * dpr;
  // The far side is fainter, and edges seen side-on burn brighter, as they do in a real one.
  float front = mix(.16, 1., smoothstep(-.35, .35, face.z)), rim = pow(1. - abs(face.z), 3.);
  ink = (c * (.75 + .55 * L) + rimInk * rim * .32 + vec3(.012, .02, .024)) * front * keep * mood.x * mood.z * (.86 + .14 * sin(time * (1. + r2 * 2.) + r1 * 40.)) * mix(1., .6, loose) * (1. + .5 * band * mood.w);
  if (keep * mood.x < .01) gl_Position = vec4(9, 9, 9, 1);
}`
const DOT = `#version 300 es
precision highp float; in vec3 ink; out vec4 o; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; o = vec4(ink * exp(-d * 2.2) * 1.15, 0); }`
// The room: dusk-blue air, lit by whatever the projector is throwing.
const ROOM = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID << 1 & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }`
const AIR = `#version 300 es
precision highp float; uniform vec2 half_, core; uniform vec3 tint; uniform float dpr, reach; out vec4 o;
void main() { vec2 p = vec2(gl_FragCoord.x, 2. * half_.y * dpr - gl_FragCoord.y) / dpr - half_; float y = p.y / half_.y * .5 + .5, d = length((p - core) * vec2(.8, 1)) / reach;
  vec3 c = mix(vec3(.018, .082, .098), vec3(.045, .155, .165), smoothstep(0., .6, y)); c = mix(c, vec3(.52, .13, .085), smoothstep(.6, 1.16, y + .06 * cos(p.x / half_.x * 2.))); c = mix(c, c * .6, smoothstep(.55, 1.3, abs(p.x) / half_.x));
  c += tint * (.17 * exp(-d * d * 1.6) + .05 * exp(-d * .9)) ; float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); o = vec4(c + (n - .5) / 255., 1); }`
const THREAD = `#version 300 es
precision highp float; layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 tint; ${VIEW}
out vec2 q; out vec3 ink; flat out float len;
void main() { float ka, kb; vec4 A = clip(place(a.xyz), ka), B = clip(place(b.xyz), kb); vec2 pa = A.xy * half_, pb = B.xy * half_, d = pb - pa; len = length(d); d = len > .01 ? d / len : vec2(1, 0);
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); float w = a.w * mix(ka, kb, c.x); q = vec2(mix(-w, len + w, c.x), mix(-w, w, c.y)); vec2 p = pa + d * q.x + vec2(-d.y, d.x) * q.y; q /= w; len /= w; ink = tint.rgb; gl_Position = vec4(p / half_, 0, 1); }`
const GLOW = `#version 300 es
precision highp float; in vec2 q; in vec3 ink; flat in float len; out vec4 o; void main() { float d = length(vec2(q.x - clamp(q.x, 0., len), q.y)); if (d > 1.) discard; float f = 1. - d; o = vec4(ink * (f * f * f * .7 + smoothstep(.35, .1, d) * .55), 0); }`

export async function projector(cv) {
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false })
  if (!gl) { cv.replaceWith(el('<p class="none">This one needs WebGL, which is switched off here.</p>')); return null }
  const build = (v, f) => { const p = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s) } gl.linkProgram(p); const at = {}; return { p, u: (n) => (at[n] ??= gl.getUniformLocation(p, n)) } }
  const dots = build(POINTS, DOT), lines = build(THREAD, GLOW), room = build(ROOM, AIR), bare = gl.createVertexArray()
  const feed = (n) => { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let i = 0; i < n; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, n * 16, i * 16); gl.vertexAttribDivisor(i, 1) } return { vao, buf } }
  const A = feed(4), B = feed(3)
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture()); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, SIZE, SIZE, albums.length); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  const c = new OffscreenCanvas(SIZE, SIZE), x = c.getContext('2d')
  await Promise.all(albums.map(async (a, i) => { a.layer = i; const img = new Image(); img.src = a.coverUrl; await img.decode(); x.drawImage(img, 0, 0, SIZE, SIZE); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, c) }))
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
  /** clouds: [points per side, [16 numbers each]]. threads: 12 numbers each. */
  return ({ yaw, tilt, time, bass, bands, core, reach, tint, clouds, threads }) => {
    const dpr = Math.min(devicePixelRatio, 1.5), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr)
    if (!w || !h) return
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h) }
    const share = ({ p, u }) => { gl.useProgram(p); gl.uniformMatrix3fv(u('turn'), false, rot(yaw, tilt)); gl.uniform2f(u('half_'), cv.clientWidth / 2, cv.clientHeight / 2); gl.uniform1f(u('dpr'), dpr) }
    gl.disable(gl.BLEND); gl.useProgram(room.p); gl.uniform2f(room.u('half_'), cv.clientWidth / 2, cv.clientHeight / 2); gl.uniform2f(room.u('core'), ...core); gl.uniform3f(room.u('tint'), ...tint); gl.uniform1f(room.u('dpr'), dpr); gl.uniform1f(room.u('reach'), reach); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.BLEND)
    share(lines); gl.bindVertexArray(B.vao); gl.bindBuffer(gl.ARRAY_BUFFER, B.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(threads), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, threads.length / 12)
    share(dots); gl.uniform1f(dots.u('time'), time % 1000); gl.uniform1f(dots.u('bass'), power.lite ? 0 : bass); gl.uniform1fv(dots.u('lev'), power.lite ? bands.map((v) => v * 0.5) : bands); gl.uniform3f(dots.u('rimInk'), ...tint); gl.bindVertexArray(A.vao); gl.bindBuffer(gl.ARRAY_BUFFER, A.buf)
    for (const [n, list] of clouds) { if (!list.length) continue; gl.uniform1f(dots.u('N'), n); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.POINTS, 0, n * n, list.length / 16) }
  }
}
