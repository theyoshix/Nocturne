// Draws solid blocks of light. A block is its artwork at the front, with those same colours carried straight
// back into the depth until they run out. Nothing is outlined: you see a block's sides because they glow.
import { albums, power } from '../shared.js'

export const DEPTH = 1000
const SIZE = 384, FLOATS = 20
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; layout(location=4) in vec4 e;
// a: middle x y z, how far back it goes. b: width, height, corner cut, which way the art fades (0 none, 1 down, 2 right). c: art x y, size, layer. d: strength, heat, art strength, softness. e: ink, body
uniform vec2 half_, eye; const float D = ${DEPTH}.; out vec2 p; flat out vec2 at; flat out float far; flat out vec4 A, B, C, Dd, E_;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; at = eye - a.xy; far = D - a.z;
  // Room for the sides, which lean towards the eye.
  vec2 lean = (at - q * b.xy * .5) * a.w / (far + a.w); p = q * (b.xy * .5 + 3.) + q * max(q * lean, 0.);
  vec2 w = eye + (p + a.xy - eye) * D / max(far, 40.); gl_Position = vec4(w / half_ * vec2(1, -1), 0, 1); if (far < 60.) gl_Position = vec4(9, 9, 9, 1); A = a; B = b; C = c; Dd = d; E_ = e;
}`
const FS = (steps) => `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray art; uniform vec3 air; in vec2 p; flat in vec2 at; flat in float far; flat in vec4 A, B, C, Dd, E_; out vec4 o;
float block(vec2 q, vec2 h, float cut) { vec2 e = abs(q) - h; float d = max(e.x, e.y); return max(d, (q.x - q.y - (h.x + h.y) + cut) * .7071); }
float fade(vec2 q, vec2 h) { return B.w < .5 ? 1. : B.w < 1.5 ? 1. - smoothstep(.46, .90, (q.y - C.y) / C.z + .5) : B.w > 2.5 ? 1. - .86 * smoothstep(.42, .96, (q.y - C.y) / C.z + .5) : 1. - smoothstep(.45, .95, (q.x - C.x) / C.z + .5); }
float inArt(vec2 q) { vec2 e = abs(q - C.xy) - C.z * .5; return smoothstep(1., -1., max(e.x, e.y)); }
void main() {
  vec2 h = B.xy * .5, slope = (p - at) / far; float d0 = block(p, h, B.z), aa = .8 + Dd.w * 3., inside = smoothstep(aa, -aa, d0), pic = step(0., C.w) * Dd.z;
  vec3 c = vec3(0), ink = E_.rgb; float solid = 0., blur = length(slope) * A.w / ${steps}.;
  // Walk back through the block, gathering its light.
  for (int i = 0; i < ${steps}; i++) {
    float t = (float(i) + .5) / ${steps}.; vec2 q = p + slope * A.w * t; float d = block(q, h, B.z), in_ = smoothstep(1. + blur + t * 2., -1. - blur - t * 2., d), left = exp(-3.1 * t) ;
    vec3 s = ink * (.10 + E_.w * .4); if (pic > 0.) s = mix(s, textureLod(art, vec3(clamp((q - C.xy) / C.z + .5, .004, .996), C.w), 1.5 + t * 3.).rgb * 1.15 + ink * .10, pic * inArt(q) * mix(1., fade(q, h), .8));
    float skin = exp(-abs(d) * .55); c += s * in_ * left * (1. + skin * 1.8) * mix(2.1, .95, inside); solid += in_ * left;
  }
  c *= 2.2 / ${steps}.; solid = min(1., solid * 2.6 / ${steps}.);
  float cover = solid * mix(.50, .22, inside);
  if (inside > 0.) {
    vec3 face = vec3(0); float L = 0., m = 0.;
    if (pic > 0.) { vec2 uv = (p - C.xy) / C.z + .5; face = texture(art, vec3(uv, C.w), Dd.w * 4.).rgb; L = dot(face, vec3(.3, .59, .11)); m = inArt(p) * fade(p, h) * pic; }
    c = mix(c * .55, c * .62 + air * .22 + ink * .035, 1. - m * inside) + face * (.40 + .50 * L) * m * inside;
    // The front face catches a little light along the edge nearest the lamp.
    float top = exp(-abs(p.y + h.y) / 1.1) + .45 * exp(-abs(p.x + h.x) / 1.1) + exp(-abs((p.x - p.y - (h.x + h.y) + B.z) * .7071) / 1.1); c += mix(ink, vec3(1), .55) * top * inside * .60;
    cover = max(cover, inside * mix(.40 + E_.w * .22, .26 + .52 * L, m));
  }
  c += (ink * .22 + c * .35) * Dd.y * solid;
  o = vec4(c, cover) * Dd.x;
}`
const ROOM = `#version 300 es
precision highp float; uniform vec2 px, half_, eye; uniform vec3 tint; uniform float time, bass; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  vec2 p = (gl_FragCoord.xy / px * 2. - 1.) * half_; p.y = -p.y; vec2 v = (p - eye) / half_.y; float r = length(v), a = atan(v.y, v.x);
  vec3 c = mix(vec3(.20, .315, .37), vec3(.040, .088, .122), smoothstep(0., 1.35, r)); c += tint * .20 * exp(-r * r * 1.6) * (1. + bass * .5);
  // Shafts of daylight running to the far end of the room.
  float s = 0.; for (int i = 1; i < 4; i++) { float f = float(i); s += sin(a * (5. + f * 6.) + f * 2.1 + time * .03 * f) * .5 + .5; } c *= .90 + .10 * s * smoothstep(.1, .9, r);
  o = vec4(c + (h(gl_FragCoord.xy) - .5) / 160., 1);
}`

/** Gives back a function that draws one frame, or nothing if this browser can't. */
export async function blocks(cv) {
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false }); if (!gl) return null
  const make = (vs, fs) => { const g = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(g, x) } gl.linkProgram(g); const m = {}; return { g, u: (n) => (m[n] ??= gl.getUniformLocation(g, n)) } }
  const full = make(VS, FS(13)), light = make(VS, FS(8)), room = make(`#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`, ROOM), T = gl.TEXTURE_2D_ARRAY
  gl.bindTexture(T, gl.createTexture()); gl.texStorage3D(T, 9, gl.RGBA8, SIZE, SIZE, albums.length); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = SIZE
  await Promise.all(albums.map(async (a, i) => { a.layer = i; const img = new Image(); img.src = a.coverUrl; await img.decode(); x.drawImage(img, 0, 0, SIZE, SIZE); gl.texSubImage3D(T, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, c) }))
  gl.generateMipmap(T)
  const none = gl.createVertexArray(), vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(i, 1) }
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  /** `list` holds blocks, furthest first. */
  return ({ eye, time, bass, tint, list }) => {
    const W = cv.clientWidth, H = cv.clientHeight, k = power.lite ? 1 : Math.min(devicePixelRatio, 2), w = Math.round(W * k), h = Math.round(H * k), g = power.lite ? light : full
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h } gl.viewport(0, 0, w, h)
    for (const p of [room, g]) { gl.useProgram(p.g); gl.uniform2f(p.u('half_'), W / 2, H / 2); gl.uniform2f(p.u('eye'), ...eye) }
    gl.uniform3f(g.u('air'), 0.10, 0.155, 0.19)
    gl.useProgram(room.g); gl.uniform2f(room.u('px'), w, h); gl.uniform3f(room.u('tint'), ...tint); gl.uniform1f(room.u('time'), time); gl.uniform1f(room.u('bass'), bass); gl.disable(gl.BLEND); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3)
    const d = new Float32Array(list.length * FLOATS)
    list.forEach((s, i) => d.set([s.x, s.y, s.z, s.deep, s.w, s.h, s.cut ?? 16, s.fade ?? 0, s.ax, s.ay, s.as, s.layer ?? -1, s.on, s.hot ?? 0, s.art ?? 1, s.soft ?? 0, ...s.ink, s.body ?? 0], i * FLOATS))
    gl.useProgram(g.g); gl.enable(gl.BLEND); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length)
  }
}
