// Draws panes of clear glass made of light. Thin edges with the aqua tint glass has, artwork floating inside,
// and the big panes bend what's behind them and frost it under their text.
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
  p = q * (b.xy * .5 + 10. + b.w * 1.1); vec3 w = turn * (R * vec3(p, 0) + a.xyz);
  cam = transpose(R) * (transpose(turn) * vec3(0, 0, D) - a.xyz);
  gl_Position = vec4(w.xy / half_ * vec2(1, -1), 0, max(.05, (D - w.z) / D)); B = b; C = c; Dd = d; E_ = e;
}`
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray art; uniform sampler2D behind; uniform vec2 lamp, px; uniform float time, bass, dpr;
in vec2 p; flat in vec3 cam; flat in vec4 B, C, Dd, E_; out vec4 o;
float box(vec2 q, vec2 h, float r) { q = abs(q) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float lineOf(float d, float w) { return exp(-d * d / (w * w)); }
void main() {
  // Dd: strength, heat, art strength, and 1 for a pane that bends what's behind it.
  vec2 h = B.xy * .5; float T = B.w, r = E_.w, d0 = box(p, h, r); vec3 ray = vec3(p, 0) - cam; vec2 in_ = ray.xy / max(-ray.z, 60.);
  if (d0 > length(in_ * T) + 5.) discard;
  vec3 ink = E_.rgb, ice = vec3(.90, .98, 1.), aqua = vec3(.42, .92, .86);
  float wall = 0.; for (int i = 1; i < 6; i++) wall += 1.4 * lineOf(box(p + in_ * T * float(i) / 6., h, r), 1.4);
  vec2 back = p + in_ * T; float d1 = box(back, h, r), inside = smoothstep(.8, -.8, d0), body = max(inside, smoothstep(.8, -.8, d1));
  // Edges only shine where they face the light; the rest is nearly invisible, which is what makes it glass.
  float lit = dot(normalize(p / h + 1e-4), normalize(lamp + 1e-4)); lit = .13 + .90 * pow(max(lit, 0.), 5.) + .38 * pow(max(-lit, 0.), 7.);
  vec3 rim = ice * lineOf(d0, .75) * (lit + .08) + aqua * wall * .052 * (.5 + lit) + mix(aqua, ice, .4) * lineOf(d1, .9) * .34 * (lit + .22);
  vec3 c = aqua * (.012 + .05 * exp(d0 / 5.)) * inside;
  float g = (p.x * .84 - p.y * .54) / (h.x + h.y) + lamp.x * .5 - .05; c += ice * body * (.050 * smoothstep(.08, .13, g) * smoothstep(.40, .30, g) + .035 * smoothstep(.44, .45, g) * smoothstep(.50, .49, g));
  float cover = inside * .05, m = 0.;
  if (C.w >= 0.) {
    vec2 uv = (p + in_ * T * .5 - C.xy) / C.z + .5; uv -= in_ * T * (dot(textureLod(art, vec3(clamp(uv, 0., 1.), C.w), 3.5).rgb, vec3(.3, .59, .11)) - .3) * 1.5 / C.z;
    vec3 t = texture(art, vec3(uv, C.w)).rgb; float L = dot(t, vec3(.3, .59, .11)), hi = max(t.r, max(t.g, t.b));
    m = smoothstep(1., -1., box(p - C.xy, vec2(C.z * .5), r)) * inside * Dd.z * (h.x > h.y * 1.02 ? 1. - smoothstep(.36, .84, uv.x) : 1. - smoothstep(.60, .98, uv.y));
    c += t * (.40 + .56 * L) * m; cover = max(cover, m * (.12 + .50 * hi * hi));
  }
  if (Dd.w > .5 && inside > 0.) {
    // Near its edge the pane acts as a lens; under text it's frosted.
    vec2 at = gl_FragCoord.xy / px, n = normalize(p / h * abs(p / h) + 1e-4), push = -n * vec2(1, -1) * 30. * exp(d0 / 9.) * dpr / px; float frost = (1. - m) * smoothstep(-3., -14., d0); vec3 s = vec3(0);
    for (int i = 0; i < 7; i++) { float a = float(i) * 2.39996, q = sqrt(float(i) + .5) * 6.6 * frost * dpr; s += textureLod(behind, at + push + vec2(cos(a), sin(a)) * q / px, 3. * frost).rgb; }
    s /= 7.; c += s * mix(.97, .80, frost) * (1. - m * .5) * inside + vec3(.012, .026, .032) * frost * inside; cover = max(cover, inside);
  }
  c += rim * (1. + Dd.y * 1.1) + ice * Dd.y * .035 * inside;
  o = vec4(c, cover) * Dd.x;
}`
const ROOM = `#version 300 es
precision highp float; ${VIEW} uniform vec2 px; uniform vec3 tint, tint2; uniform float time; uniform vec2 lamp; out vec4 o;
float lineRing(float d, float s) { return exp(-pow((d - s * .92) / (s * .06), 2.)); }
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  vec2 p = (gl_FragCoord.xy / px * 2. - 1.) * half_ / half_.y; float y = p.y * .5 + .5;
  // Dusk through a big window: cool above, a warm band low down, everything far out of focus.
  vec3 c = mix(vec3(.075, .125, .165), vec3(.130, .215, .285), smoothstep(-.2, 1.1, y)); c += vec3(.34, .165, .075) * exp(-pow((y - .16 - .03 * sin(p.x * 1.4)) * 3.6, 2.)) * (.55 + .45 * smoothstep(-1.6, 1.2, p.x));
  c += tint * .09 * exp(-dot(p - vec2(-1.1, .1), p - vec2(-1.1, .1)) * .9);
  for (int i = 0; i < 16; i++) { float f = float(i); vec2 k = vec2(h(vec2(f, 1.)) * 3.8 - 1.9, h(vec2(f, 2.)) * 1.1 - .85) + .02 * vec2(sin(time * .07 + f), cos(time * .05 + f * 2.)) - lamp * (.03 + .012 * f); float s = .05 + .10 * h(vec2(f, 3.)), d = length(p - k); c += mix(vec3(1., .62, .32), vec3(.40, .80, .90), step(.6, h(vec2(f, 4.)))) * .055 * (smoothstep(s, s * .86, d) + .5 * lineRing(d, s)); }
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
  const shot = gl.createTexture(); let sw = 0, sh = 0
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shot); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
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
    list.forEach((s, i) => d.set([s.x, s.y, s.z, s.yaw, s.w, s.h, s.tilt, s.thick ?? 13, s.ax, s.ay, s.as, s.layer ?? -1, s.on, s.hot ?? 0, s.art ?? 1, s.bend ? 1 : 0, ...s.ink, Math.min(s.round ?? 15, s.h / 2)], i * FLOATS))
gl.useProgram(pane.g); gl.uniform1i(pane.u('behind'), 1); gl.uniform2f(pane.u('px'), w, h); gl.uniform1f(pane.u('dpr'), k); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW)
    // Everything up to the first bending pane is drawn at once. Each one after that takes a picture of what's behind it first.
    const some = (from, n) => { if (!n) return; gl.enable(gl.BLEND); for (let i = 0; i < 5; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, from * FLOATS * 4 + i * 16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n) }
    let from = 0
    list.forEach((s, i) => { if (!s.bend) return; some(from, i - from); if (sw !== w || sh !== h) { gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 0, 0, w, h, 0); sw = w; sh = h } else gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h); gl.generateMipmap(gl.TEXTURE_2D); some(i, 1); from = i + 1 }); some(from, list.length - from)
  }
}
