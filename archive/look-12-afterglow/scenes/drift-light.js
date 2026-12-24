// Draws slabs that are nothing but light: a picture glowing in mid-air. No edge, no thickness, no reflection.
// The rim breaks up into loose points, and the highlights float a little in front of the rest.
import { albums, power } from '../shared.js'

export const DEPTH = 1300
const SIZE = 384, FLOATS = 16
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d;
// a: middle x y z, yaw. b: size, how far it has come apart 0..1, how far its layers stand off, seed. c: art layer, strength, heat, -. d: ink
uniform vec2 half_; uniform mat3 turn; const float D = ${DEPTH}.; out vec2 p; flat out vec3 cam; flat out vec4 B, C; flat out vec3 ink;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float cy = cos(a.w), sy = sin(a.w); mat3 R = mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy);
  p = q * (b.x * .5 + 44.); vec3 w = turn * (R * vec3(p, 0) + a.xyz); cam = transpose(R) * (transpose(turn) * vec3(0, 0, D) - a.xyz);
  gl_Position = vec4(w.xy / half_ * vec2(1, -1), 0, max(.05, (D - w.z) / D)); B = b; C = c; ink = d.rgb;
}`
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray art; uniform float time; in vec2 p; flat in vec3 cam; flat in vec4 B, C; flat in vec3 ink; out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main() {
  float inside = smoothstep(-10., -40., max(abs(p.x), abs(p.y)) - B.x * .5), h = B.x * .5, k = clamp(B.x / 190., .22, 1.); vec3 ray = vec3(p, 0) - cam; vec2 in_ = ray.xy / max(-ray.z, 60.); vec2 e = abs(p) - h; float d = max(e.x, e.y); d = mix(d, length(max(e + 26. * k, 0.)) - 26. * k, .8) + B.y * (h + 40.);
  vec3 t = texture(art, vec3(p / B.x + .5, C.x)).rgb; float L = lum(t);
  // Highlights stand forward, a soft copy hangs behind.
  vec3 f = textureLod(art, vec3((p - in_ * B.z) / B.x + .5, C.x), 1.).rgb, r = textureLod(art, vec3((p + in_ * B.z * 1.6) / B.x + .5, C.x), 3.2).rgb;
  vec3 img = t * (.46 + .50 * L) + f * smoothstep(.45, .95, lum(f)) * .26 + r * .13;
  // Towards the rim the picture comes apart into points that drift off.
  float core = smoothstep(-5. * k, -20. * k, d), cell = mix(2.6, 4.2, k); vec2 g = p + vec2(sin(time * .5 + p.y * .03) * 2., time * 3.); vec2 id = floor(g / cell), u = fract(g / cell) - .5; float n = h1(id + B.w * 17.); u += (vec2(n, h1(id + 3.7)) - .5) * .42;
  float keep = step(n, smoothstep(26. * k, -22. * k, d) * mix(.94, .55, inside)), dot_ = smoothstep(.46, .16, length(u) * (1. + n * .5)); vec3 loose = textureLod(art, vec3(clamp(p / B.x + .5, .01, .99), C.x), 2.).rgb;
  float lit = mix(1., smoothstep(.07, .38, lum(r) * .5 + L * .6), .82); core *= lit; vec3 c = img * core + (loose * 1.25 + ink * .12) * dot_ * keep * (1. - core) * (.7 + .3 * sin(time * 2. + n * 40.));
  // The air around it lights up.
  float away = max(length(max(e, 0.)), 0.); c += textureLod(art, vec3(clamp(p / B.x + .5, .1, .9), C.x), 6.).rgb * exp(-away / 15.) * smoothstep(44., 24., away) * (.17 + C.z * .30) * (1. - core * .75) * pow(1. - B.y, 4.);
  c *= 1. + C.z * .28; o = vec4(c, core * (.16 + .52 * L)) * C.y;
}`
const ROOM = `#version 300 es
precision highp float; uniform vec2 px, half_, look; uniform vec3 tint; uniform float time, bass, line; out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 p = (gl_FragCoord.xy / px * 2. - 1.) * half_ * vec2(1, -1); float y = (p.y - line) / half_.y, x = p.x / half_.x;
  // Deep ultramarine overhead, warming to plum near the ribbon, which lights the haze around it.
  vec3 c = mix(vec3(.115, .050, .150), vec3(.030, .050, .150), smoothstep(0., -1.5, y)); c = mix(c, vec3(.050, .030, .090), smoothstep(0., .5, y));
  float haze = exp(-abs(y) * (y < 0. ? 2.1 : 5.)); c += (tint * .30 + vec3(.05, .02, .06)) * haze * (.72 + .28 * cos(x * 1.5)) * (.9 + bass * .25);
  for (int i = 0; i < 3; i++) { float f = float(i), s = 90. + f * 70.; vec2 q = p + look * (60. + f * 90.) + vec2(time * (3. + f * 2.), time * (4. + f * 3.)), id = floor(q / s), u = fract(q / s) - .5; float n = h1(id + f * 31.); vec2 k = (vec2(h1(id + 5.), h1(id + 9.)) - .5) * .7; float dd = length(u - k) * s; c += mix(vec3(.6, .8, 1.), tint, .6) * step(.45, n) * (smoothstep(1.4 + f * .8, .3, dd) * .5 + exp(-dd / (3. + f * 2.)) * .10) * (.4 + .6 * sin(time * .7 + n * 60.)) * (.35 + haze); }
  o = vec4(c + (h1(gl_FragCoord.xy) - .5) / 180., 1);
}`

/** Gives back a function that draws one frame, or nothing if this browser can't. */
export async function lights(cv) {
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false }); if (!gl) return null
  const make = (vs, fs) => { const g = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(g, x) } gl.linkProgram(g); const m = {}; return { g, u: (n) => (m[n] ??= gl.getUniformLocation(g, n)) } }
  const slab = make(VS, FS), room = make(`#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`, ROOM), T = gl.TEXTURE_2D_ARRAY
  gl.bindTexture(T, gl.createTexture()); gl.texStorage3D(T, 9, gl.RGBA8, SIZE, SIZE, albums.length); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = SIZE
  await Promise.all(albums.map(async (a, i) => { a.layer = i; const img = new Image(); img.src = a.coverUrl; await img.decode(); x.drawImage(img, 0, 0, SIZE, SIZE); gl.texSubImage3D(T, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, c) }))
  gl.generateMipmap(T); const none = gl.createVertexArray(), vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(i, 1) }
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  /** `list` holds slabs, furthest first. */
  return ({ yaw, tilt, time, bass, tint, line, list }) => {
    const W = cv.clientWidth, H = cv.clientHeight, k = power.lite ? 1 : Math.min(devicePixelRatio, 2), w = Math.round(W * k), h = Math.round(H * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h } gl.viewport(0, 0, w, h)
    const [c, s, q, t] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tilt), Math.sin(tilt)]
    gl.useProgram(room.g); gl.uniform2f(room.u('px'), w, h); gl.uniform2f(room.u('half_'), W / 2, H / 2); gl.uniform2f(room.u('look'), yaw * 8, tilt * 8); gl.uniform3f(room.u('tint'), ...tint); gl.uniform1f(room.u('time'), time); gl.uniform1f(room.u('bass'), bass); gl.uniform1f(room.u('line'), line); gl.disable(gl.BLEND); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.useProgram(slab.g); gl.uniform2f(slab.u('half_'), W / 2, H / 2); gl.uniformMatrix3fv(slab.u('turn'), false, [c, s * t, -s * q, 0, q, t, s, -c * t, c * q]); gl.uniform1f(slab.u('time'), time)
    const d = new Float32Array(list.length * FLOATS); list.forEach((s, i) => d.set([s.x, s.y, s.z, s.yaw, s.s, s.gone ?? 0, s.apart ?? 14, s.layer * 0.37, s.layer, s.on, s.hot ?? 0, 0, ...s.ink, 0], i * FLOATS))
    gl.enable(gl.BLEND); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length)
  }
}
