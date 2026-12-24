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
uniform sampler2DArray art; uniform float N, time, bass; ${VIEW}
out vec3 ink;
vec3 lean(vec3 p, float t) { float c = cos(t), s = sin(t); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 turnY(vec3 p, float t) { float c = cos(t), s = sin(t); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
// The solids an album can be: 0 its flat cover, then one for each genre. Bright paint stands proud.
vec3 body(float kind, vec2 q, vec2 uv, float L, float spin, float r1, out float keep) {
  float e = pow(pow(abs(q.x), 6.) + pow(abs(q.y), 6.), .167), up = L - .4; keep = 1.;
  if (kind < .5) { keep = smoothstep(1.02, .9, e + r1 * r1 * .3); return vec3(q * .5, up * .34 + .02 * sin(q.x * 5. + time * .8) * cos(q.y * 4. - time * .6)); }
  float a = q.x * 3.14159, b = q.y * 1.5; vec3 n = vec3(cos(b) * sin(a), sin(b), cos(b) * cos(a));
  if (kind < 1.5) return lean(turnY(n * (.45 + up * .13), spin), -.3); // globe
  if (kind < 2.5) { float r = length(q); keep = smoothstep(1., .985, r) * smoothstep(.13, .15, r) * (.6 + .4 * step(.3, fract(r * 13.))); float t = spin * 2., c = cos(t), s = sin(t); return lean(vec3(mat2(c, s, -s, c) * q * .56, up * .1), -1.05); } // record
  if (kind < 3.5) { float g = q.y * 3.14159, r = .15 + up * .09; return lean(turnY(vec3(sin(a) * (.38 + cos(g) * r), sin(g) * r, cos(a) * (.38 + cos(g) * r)), spin), -.75); } // ring
  if (kind < 4.5) { vec3 d = n / (abs(n.x) + abs(n.y) * .82 + abs(n.z)); return lean(turnY(d * (.46 + up * .12), spin), -.22); } // crystal
  if (kind < 5.5) { vec3 d = n / max(max(abs(n.x), abs(n.y)), abs(n.z)); return lean(turnY(d * (.32 + up * .1), spin), -.5); } // block
  if (kind < 6.5) { float w = abs(q.x), t = q.y * 4.4 + spin + (q.x > 0. ? 3.14159 : 0.) + (w - .5) * 1.1; return lean(vec3(cos(t) * (.33 + up * .1), q.y * .43, sin(t) * (.33 + up * .1)), -.12); } // twist
  keep = smoothstep(1., .9, length(q) + r1 * .12); return lean(turnY(vec3(q.x * .56, .1 - L * .3, q.y * .56), spin * .6), -.42); // landscape
}
void main() {
  float id = float(gl_VertexID), n = N; vec2 g = vec2(mod(id, n), floor(id / n)), uv = (g + .5) / n, q = uv * 2. - 1.;
  float r1 = h1(id + 1.), r2 = h1(id * 1.3 + 7.), r3 = h1(id * .7 + 3.), lod = log2(${SIZE}. / n);
  // On a change of track every point lets go, drifts, and settles as the next cover.
  float m = smoothstep(r1 * .45, r1 * .45 + .55, mood.y), loose = sin(m * 3.14159);
  vec3 c = mix(textureLod(art, vec3(uv, look.z), lod).rgb, textureLod(art, vec3(uv, look.w), lod).rgb, m);
  float L = dot(c, vec3(.3, .59, .11)), ka, kb;
  vec3 p = mix(body(form.x, q, uv, L, form.w, r1, ka), body(form.y, q, uv, L, form.w, r1, kb), smoothstep(0., 1., form.z)); float keep = mix(ka, kb, form.z);
  float beat = bass * step(.5, mood.w); p *= 1. + .05 * beat; p.z += .1 * beat * L * sin(length(q) * 6. - time * 6.);
  // The foot of it streams back down to the projector.
  float foot = mood.w * smoothstep(.45, 1., q.y + (r1 - .5) * .5) * mix(step(form.x, .5), step(form.y, .5), form.z), fall = fract(r2 + time * .16);
  p.y += foot * fall * .34; p.x *= 1. - foot * fall * .4; keep = mix(keep, keep * (1. - fall) * .9, foot);
  p += loose * vec3((r1 - .5) * 1.5, (r2 - .5) * 1.1 - .12, (r3 - .5) * 1.7);
  float cy = cos(look.x), sy = sin(look.x), ct = cos(look.y), st = sin(look.y);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy); p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  float k; vec3 w = place(at.xyz + p * at.w); gl_Position = clip(w, k);
  float step_ = at.w / n * k; gl_PointSize = clamp(step_ * 1.75, 1.2, 9.) * dpr;
  float shimmer = .86 + .14 * sin(time * (1. + r2 * 2.) + r1 * 40.);
  ink = (c * (.72 + .5 * L) + vec3(.01, .02, .025)) * keep * mood.x * mood.z * shimmer * mix(1., .5, loose);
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
  vec3 c = mix(vec3(.030, .055, .125), vec3(.085, .165, .290), smoothstep(0., 1.05, y)); c = mix(c, c * .55, smoothstep(.5, 1.25, abs(p.x) / half_.x));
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
  return ({ yaw, tilt, time, bass, core, reach, tint, clouds, threads }) => {
    const dpr = Math.min(devicePixelRatio, 1.5), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr)
    if (!w || !h) return
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h) }
    const share = ({ p, u }) => { gl.useProgram(p); gl.uniformMatrix3fv(u('turn'), false, rot(yaw, tilt)); gl.uniform2f(u('half_'), cv.clientWidth / 2, cv.clientHeight / 2); gl.uniform1f(u('dpr'), dpr) }
    gl.disable(gl.BLEND); gl.useProgram(room.p); gl.uniform2f(room.u('half_'), cv.clientWidth / 2, cv.clientHeight / 2); gl.uniform2f(room.u('core'), ...core); gl.uniform3f(room.u('tint'), ...tint); gl.uniform1f(room.u('dpr'), dpr); gl.uniform1f(room.u('reach'), reach); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.BLEND)
    share(lines); gl.bindVertexArray(B.vao); gl.bindBuffer(gl.ARRAY_BUFFER, B.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(threads), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, threads.length / 12)
    share(dots); gl.uniform1f(dots.u('time'), time % 1000); gl.uniform1f(dots.u('bass'), power.lite ? 0 : bass); gl.bindVertexArray(A.vao); gl.bindBuffer(gl.ARRAY_BUFFER, A.buf)
    for (const [n, list] of clouds) { if (!list.length) continue; gl.uniform1f(dots.u('N'), n); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.POINTS, 0, n * n, list.length / 16) }
  }
}
