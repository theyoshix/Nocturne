// Draws clear slabs made of light. Each one is a rounded pane with real thickness: its edges carry the
// light, its artwork glows inside it, and whatever is behind it shows through.
import { albums, power } from '../shared.js'

export const DEPTH = 1300
const SIZE = 384, FLOATS = 20
const VIEW = `uniform vec2 half_; uniform mat3 turn; const float D = ${DEPTH}.;`

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; layout(location=4) in vec4 e;
// a: middle x y z, yaw. b: width, height, tilt, thickness. c: art middle x y, art size, art layer. d: strength, heat, art strength, softness. e: ink, corner
${VIEW} out vec2 p; flat out vec3 cam; flat out vec4 B, C, Dd, E_;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float cy = cos(a.w), sy = sin(a.w), ct = cos(b.z), st = sin(b.z);
  mat3 R = mat3(cy, sy * st, -sy * ct, 0, ct, st, sy, -cy * st, cy * ct);
  p = q * (b.xy * .5 + 46.); vec3 w = turn * (R * vec3(p, 0) + a.xyz);
  cam = transpose(R) * (transpose(turn) * vec3(0, 0, D) - a.xyz);
  gl_Position = vec4(w.xy / half_ * vec2(1, -1), 0, max(.05, (D - w.z) / D)); B = b; C = c; Dd = d; E_ = e;
}`
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray art; uniform vec2 lamp; uniform float time, bass;
in vec2 p; flat in vec3 cam; flat in vec4 B, C, Dd, E_; out vec4 o;
float box(vec2 q, vec2 h, float r) { q = abs(q) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float lineOf(float d, float w) { return exp(-d * d / (w * w)); }
void main() {
  vec2 h = B.xy * .5; float T = B.w, r = E_.w, soft = 1. + max(Dd.w, 0.) * 5.; vec3 ray = vec3(p, 0) - cam; vec2 in_ = ray.xy / max(-ray.z, 60.);
  vec3 ink = E_.rgb, white = mix(vec3(.80, .97, 1.), ink, .28);
  // The rim, followed from the front face through to the back one.
  float d0 = box(p, h, r), wall = 0.; for (int i = 1; i < 8; i++) wall += lineOf(box(p + in_ * T * float(i) / 8., h, r), 1.5 * soft);
  vec2 back = p + in_ * T; float d1 = box(back, h, r);
  vec2 n = normalize(p / h + 1e-4), away = normalize(lamp - p / h * .6 + 1e-4); float lit = dot(n, normalize(lamp + 1e-4)); lit = .16 + .95 * pow(max(lit, 0.), 4.) + .42 * pow(max(-lit, 0.), 6.);
  vec3 rim = white * lineOf(d0, .8 * soft) * (lit + .10) + mix(white, ink, .5) * wall * .040 * (lit + .35);
  // Glass splits the light a little where it leaves the far edge.
  rim += vec3(lineOf(box(back - in_ * T * .16, h, r), 1.2 * soft), lineOf(d1, 1.2 * soft), lineOf(box(back + in_ * T * .16, h, r), 1.2 * soft)) * vec3(1., .85, 1.1) * .30 * (lit + .16);
  float inside = smoothstep(1., -1., d0), body = max(inside, smoothstep(1., -1., d1));
  // The emitter: a short bright bar in the bottom edge that the rest of the slab is thrown from.
  float e = exp(-pow(abs(p.x) / (h.x * .34), 4.)), low = h.y - p.y;
  rim += mix(white, ink, .5) * e * (lineOf(low, 2.) * 1.5 + exp(-abs(low) / 9.) * .28);
  vec3 c = ink * (.030 + .16 * exp(-max(low, 0.) / (h.y * .34)) * (.55 + .45 * e) + .10 * exp(d0 / 9.)) * inside;
  // Long soft reflections that slide as you move.
  float g = (p.x * .82 - p.y * .57) / (h.x + h.y) + lamp.x * .42 - .1; c += white * body * (.055 * smoothstep(.10, .12, g) * smoothstep(.34, .32, g) + .03 * smoothstep(.37, .38, g) * smoothstep(.43, .42, g));
  float cover = inside * (Dd.w < 0. ? .80 : .16); if (Dd.w < 0.) c += mix(vec3(.05, .085, .125), ink * .16, .4) * inside;
  if (C.w >= 0.) {
    vec2 q = p + in_ * T * .55, uv = (q - C.xy) / C.z + .5, deep = (p + in_ * T * 2.3 - C.xy) / C.z + .5; uv -= in_ * T * (dot(textureLod(art, vec3(clamp(uv, 0., 1.), C.w), 3.5).rgb, vec3(.3, .59, .11)) - .3) * 1.5 / C.z; float da = box(q - C.xy, vec2(C.z * .5), r);
    vec3 t = texture(art, vec3(uv, C.w), max(Dd.w, 0.) * 5.).rgb, far = textureLod(art, vec3(clamp(deep, 0., 1.), C.w), 3.).rgb; float L = dot(t, vec3(.3, .59, .11)), m = smoothstep(.8, -.8, da) * inside * Dd.z;
    float melt = 1. - (h.x > h.y * 1.02 ? smoothstep(.36, .84, uv.x) : smoothstep(.62, 1., uv.y)); m *= melt;
    c += (t * (.46 + .56 * L) + far * .08) * m; cover = max(cover, m * (.34 + .5 * L));
    c += textureLod(art, vec3(clamp(uv, .02, .98), C.w), 5.).rgb * inside * .13 * exp(-max(da, 0.) / 60.) * Dd.z;
  }
  float hot = Dd.y; c += rim * (1. + hot * .9) + ink * hot * .10 * inside;
  c += ink * exp(-max(d0, 0.) / 13.) * (1. - inside) * (.075 + hot * .22) * smoothstep(46., 26., d0);
  o = vec4(c, cover) * Dd.x;
}`
const ROOM = `#version 300 es
precision highp float; ${VIEW} uniform vec2 px; uniform vec3 tint, tint2; uniform float time; uniform vec2 lamp; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  vec2 p = (gl_FragCoord.xy / px * 2. - 1.) * half_ / half_.y; float y = p.y * .5 + .5;
  vec3 c = mix(vec3(.060, .125, .165), vec3(.150, .125, .235), smoothstep(-.1, 1.1, y + p.x * .16));
  // Big pools of colour, far out of focus.
  c += tint * .17 * exp(-dot(p - vec2(-1.15, .15), p - vec2(-1.15, .15)) * .9) + tint2 * .11 * exp(-dot(p - vec2(1.0, -.7), p - vec2(1.0, -.7)) * .8);
  for (int i = 0; i < 9; i++) { float f = float(i); vec2 k = vec2(h(vec2(f, 1.)) * 3.8 - 1.9, h(vec2(f, 2.)) * 2. - 1.) + .05 * vec2(sin(time * .07 + f), cos(time * .05 + f * 2.)) - lamp * (.05 + .02 * f); float s = .10 + .16 * h(vec2(f, 3.)); vec2 q = abs(mat2(.95, .31, -.31, .95) * (p - k)) - vec2(s, s * 1.7); float d = length(max(q, 0.)) - .03; c += mix(vec3(.35, .75, .85), tint, h(vec2(f, 4.))) * (.030 * smoothstep(.05, -.05, d) + .03 * exp(-abs(d) * 26.)); }
  o = vec4(c + (h(gl_FragCoord.xy) - .5) / 200., 1);
}`

/** Gives back a function that draws one frame, or nothing if this browser can't. */
export async function slabs(cv) {
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false }); if (!gl) return null
  const make = (vs, fs) => { const g = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(g, x) } gl.linkProgram(g); const m = {}; return { g, u: (n) => (m[n] ??= gl.getUniformLocation(g, n)) } }
  const pane = make(VS, FS), room = make(`#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`, ROOM)
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture()); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, SIZE, SIZE, albums.length)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = SIZE
  await Promise.all(albums.map(async (a, i) => { a.layer = i; const img = new Image(); img.src = a.coverUrl; await img.decode(); x.drawImage(img, 0, 0, SIZE, SIZE); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, c) }))
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  const none = gl.createVertexArray(), vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(i, 1) }
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  /** `list` holds poses, furthest first. */
  return ({ yaw, tilt, time, bass, tint, tint2, list }) => {
    const W = cv.clientWidth, H = cv.clientHeight, k = power.lite ? 1 : Math.min(devicePixelRatio, 2), w = Math.round(W * k), h = Math.round(H * k)
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h } gl.viewport(0, 0, w, h)
    const [c, s, q, t] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tilt), Math.sin(tilt)], turn = [c, s * t, -s * q, 0, q, t, s, -c * t, c * q], lamp = [-0.55 + yaw * 9, -0.8 - tilt * 9]
    for (const g of [room, pane]) { gl.useProgram(g.g); gl.uniform2f(g.u('half_'), W / 2, H / 2); gl.uniformMatrix3fv(g.u('turn'), false, turn); gl.uniform1f(g.u('time'), time); gl.uniform2f(g.u('lamp'), ...lamp) }
    gl.useProgram(room.g); gl.uniform2f(room.u('px'), w, h); gl.uniform3f(room.u('tint'), ...tint); gl.uniform3f(room.u('tint2'), ...tint2); gl.disable(gl.BLEND); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3)
    const d = new Float32Array(list.length * FLOATS)
    list.forEach((s, i) => d.set([s.x, s.y, s.z, s.yaw, s.w, s.h, s.tilt, s.thick ?? 13, s.ax, s.ay, s.as, s.layer ?? -1, s.on, s.hot ?? 0, s.art ?? 1, s.soft ?? 0, ...s.ink, Math.min(s.round ?? 15, s.h / 2)], i * FLOATS))
    gl.useProgram(pane.g); gl.enable(gl.BLEND); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length)
  }
}
