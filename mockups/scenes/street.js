// The queue as a street of lit signs over wet ground. One full-screen shader:
// each sign is a flat panel, and the ground traces the same signs again in reflection.
import { levels, player, power } from '../shared.js'

const MAX = 9, LAYERS = 16, SIZE = 512, VIEW = 0.72, EYE = 0.98
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
const mix = (a, b, k) => a + (b - a) * k

/** Where a sign stands, by how many tracks away it is. */
const stand = (rel) => {
  if (rel < 0) return { x: rel * 2.2, y: 1.02, z: 3.2 + rel * 0.6, yaw: -0.1 + rel * 0.5, s: 0.8, on: Math.max(0, 1 + rel * 1.4) }
  const k = Math.min(1, rel), e = k * k * (3 - 2 * k), far = Math.max(0, rel - 1)
  return { x: mix(0, 1.62, e) + far * 0.98, y: mix(1.02, 1.12, e) + (far > 0 ? Math.sin(rel * 2.4) * 0.1 * Math.min(1, far) : 0), z: mix(3.2, 4.5, e) + far * 1.25, yaw: mix(-0.06, 0.42, e), s: mix(0.8, 0.68, e), on: Math.min(1, MAX - 1 - rel) }
}

const FRAG = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform vec2 res; uniform float mx, hz, unit, time, bass, neon; uniform int n;
uniform vec4 pos[${MAX}], par[${MAX}], tpos; uniform vec3 col[${MAX}]; uniform float hot[${MAX}];
uniform vec3 ca, cb, air, low; uniform sampler2DArray art; uniform sampler2D words;
out vec4 frag;
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
vec3 haze(float x, float y) { vec3 g = mix(ca, cb, smoothstep(-.6, .9, x)); return mix(air, low, exp(-y * 4.5)) + g * (.1 * exp(-y * 9.) + .02 * exp(-y * 2.)); }

// Made-up lettering: strokes on a small grid, a new character in every square.
float glyph(vec2 q, float id, float soft) {
  if (soft > .12) return .4 * step(.1, q.x) * step(q.x, .9);
  vec2 g = q * 6. - .5, c = floor(g), f = fract(g);
  if (c.x < 0. || c.y < 0. || c.x > 4. || c.y > 4.) return 0.;
  float on = step(.5, h2(vec2(id * 7.3 + c.x, c.y * 3.1 + id)));
  float across = step(.42, h2(vec2(id + c.y * 5., id * 2.)));
  return max(across * step(.25, f.y) * step(f.y, .75), on * step(.25, f.x) * step(f.x, .75));
}

// The city at the end of the street: ranks of towers standing in lit haze.
vec3 city(vec3 rd, float soft) {
  float x = rd.x / rd.z, y = max(0., rd.y / rd.z);
  vec3 c = haze(x, y), glow = mix(ca, cb, smoothstep(-.6, .9, x));
  for (int k = 0; k < 4; k++) {
    float fk = float(k), near = fk / 3., w = mix(.042, .17, near), X = x / w + fk * 17.3 + .37, id = floor(X), fx = fract(X), r = h1(id + fk * 71.), r2 = h1(id * 1.7 + fk * 33.);
    // Towers step in as they rise.
    float top = mix(.12, .17, near) + mix(.3, .5, near) * r * r, inset = r2 > .5 && y > top * .74 ? .13 : .02;
    float e = .003 + soft * .06, solid = smoothstep(e, -e, y - top) * step(inset, fx) * step(fx, 1. - inset);
    float mast = step(.62, r) * smoothstep(.0012 / w + soft, .0004 / w, abs(fx - .5)) * step(y, top + .05);
    vec3 b = air * .3 + low * .1 * exp(-y * 5.) + glow * .04 * (1. - near) * (.3 + .7 * exp(-y * 6.)) + haze(x, y) * (1. - near) * .62;
    b += glow * .02 * near * smoothstep(.06, .0, fx - inset);
    float rows = mix(230., 120., near), cols = floor(mix(9., 17., near)); vec2 g = vec2(fx * cols, y * rows), cell = floor(g), q = fract(g);
    float floor_ = step(.55, h2(vec2(cell.y, id + fk))), lit = step(mix(.93, .62, floor_), h2(cell + id * 13.7 + fk * 5.));
    float pane = step(.16, q.x) * step(q.x, .84) * step(.3, q.y) * step(q.y, .78);
    vec3 lamp = mix(vec3(1., .58, .27), vec3(.45, .72, 1.), step(.66, h2(vec2(cell.y * .5, id))));
    b += lamp * mix(lit * pane, .1, min(1., soft * 5.)) * mix(.045, .1, near) * (.4 + .6 * h2(cell.yx + 3.));
    float kind = h1(id * 3.1 + fk * 9.);
    if (k == 3 && kind < .42) { // a tower wearing somebody's album
      float hh = w * .36, cy = top * .6; vec2 a = vec2((fx - .5) * w, y - cy) / hh; float m = smoothstep(1.03, 1., max(abs(a.x), abs(a.y)));
      int who = int(mod(abs(id), float(max(n - 1, 1)))) + min(1, n - 1);
      vec3 im = pow(textureLod(art, vec3(a.x * .5 + .5, .5 - a.y * .5, par[who].y), 2.2 + soft * 9.).rgb, vec3(2.2));
      b = mix(b, im * .62 * (.75 + .25 * step(.35, fract(y * 330.))) , m) + col[who] * .09 * exp(-max(0., length(max(abs(a) - 1., 0.))) * 3.);
    } else if (kind > .5) { // a blade of lettering down its side
      float sw = mix(.0075, .017, near), sx = (fx - (kind > .75 ? .22 : .74)) * w, y0 = top * .22, y1 = top * mix(.6, .9, r2);
      vec2 u = vec2(sx / sw * .5 + .5, (y - y0) / sw * .5); float in_ = step(y0, y) * step(y, y1), id2 = id * 31. + floor(u.y) + fk * 7.;
      vec3 ink = kind > .88 ? vec3(1., .13, .07) : kind > .7 ? cb : ca; ink = mix(ink, vec3(1), .12) + .03;
      float dead = step(.06, fract(h1(id2) + floor(time * 7.) * .137 * step(.93, h1(id2 + 2.))));
      if (u.x > 0. && u.x < 1.) b = mix(b, ink * (.05 + 1.5 * dead * glyph(vec2(u.x, fract(u.y)), id2, soft)), in_);
      b += ink * .22 * exp(-abs(sx) / sw * .9) * smoothstep(y0 - .03, y0 + .03, y) * smoothstep(y1 + .03, y1 - .03, y);
    }
    b = mix(b, haze(x, y), .75 * exp(-y * 26.)); // mist lying in the street
    c = mix(c, b, max(solid, mast));
    c += vec3(1., .06, .03) * step(.62, r) * .9 * smoothstep(.004 + soft * .03, 0., length(vec2((fx - .5) * w, y - top - .05))) * (.5 + .5 * sin(time * 1.6 + id * 2.));
    if (k < 3) for (int l = 0; l < 2; l++) { // traffic between the ranks
      float fl = float(l), dir = fl * 2. - 1., yy = .13 + fk * .085 + fl * .017 + .006 * sin(x * 4. + fk), v = x * dir * 7. + time * (.32 + fk * .16) + fk * 3.; float car = floor(v), on = step(.45, h1(car + fl * 50. + fk * 9.));
      c += mix(vec3(1., .1, .05), vec3(1., .9, .75), fl) * on * smoothstep(.0028 + soft * .02, .0004, abs(y - yy)) * smoothstep(.0, .3, fract(v)) * smoothstep(.34, .3, fract(v)) * (.35 + .2 * fk); }
  }
  return c;
}

// The signs in front of whatever is behind them. \`blur\` is how rough the mirror is.
vec3 signs(vec3 c, vec3 ro, vec3 rd, float blur, float end) {
  for (int i = n - 1; i >= 0; i--) {
    vec3 P = pos[i].xyz; float s = pos[i].w, yaw = par[i].x, on = par[i].z, now = float(par[i].w > .5);
    vec3 N = vec3(-sin(yaw), 0, -cos(yaw)), R = vec3(cos(yaw), 0, -sin(yaw)), L = P - ro;
    // Light hanging in the wet air around it.
    float along = clamp(dot(L, rd), 0., end); vec3 near = L - rd * along;
    c += col[i] * on * (.022 + .022 * bass * now) * s / (.2 + dot(near, near) * 2.6) * exp(-along * .1);
    float t = dot(L, N) / dot(rd, N);
    if (t < .02 || t > end) continue;
    vec3 H = ro + rd * t - P; vec2 q = vec2(dot(H, R), H.y) / s, a = abs(q);
    float edge = max(a.x, a.y), aa = max(.002, t * .8 / unit / s) + blur * .16, fade = exp(-max(0., t - 3.) * .06), up = on * (1. + hot[i] * .8);
    float d = length(max(a - 1.03, 0.)), body = smoothstep(1.035 + aa, 1.035 - aa, edge) * on;
    vec3 face = pow(textureLod(art, vec3(q.x * .5 + .5, .5 - q.y * .5, par[i].y), max(0., log2(${SIZE}. * t * .36 / (unit * s))) + blur * 7.).rgb, vec3(2.2)) * (1.02 + .14 * bass * now);
    vec3 tube = mix(col[i] * 1.5 + .02, vec3(1), .22) * (1.15 + .8 * bass * now + hot[i]);
    c = mix(c, (mix(vec3(.001), face, smoothstep(1. + aa, 1. - aa, edge)) + tube * smoothstep(.007 + aa, .002, abs(edge - 1.022))) * fade, body);
    c += col[i] * up * fade * (.62 * exp(-d * 15.) + .11 * exp(-d * 3.2)) * step(1e-4, d);
  }
  if (neon > 0.) { // the title, in glass tube
    vec3 H = ro + rd * ((tpos.z - ro.z) / rd.z); float t = (tpos.z - ro.z) / rd.z; vec2 q = (H.xy - tpos.xy) / vec2(tpos.w, tpos.w * .5);
    if (t > .02 && t < end && max(abs(q.x), abs(q.y)) < 1.) {
      vec3 m = textureLod(words, vec2(q.x * .5 + .5, .5 - q.y * .5), max(0., log2(1024. * t * .36 / (unit * tpos.w))) + blur * 8.).rgb;
      vec3 ink = mix(col[0] * 1.3, vec3(1), .06) + .03;
      vec2 dimq = smoothstep(1., .45, abs(q)); c *= 1. - .72 * dimq.x * dimq.y; // so nothing behind fights the words
      c += (mix(ink * 1.6, vec3(1.25), .72) * m.r * (1. + .25 * bass) + vec3(.62, .68, .78) * m.g + ink * m.b * (.75 + .35 * bass)) * neon;
    }
  }
  return c;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec3 ro = vec3(0, ${EYE}, 0), rd = vec3((p.x - mx) / unit * ${VIEW}, (hz - p.y) / unit * ${VIEW}, 1), c;
  float end = 99.;
  if (rd.y > -.0006) c = city(rd, 0.);
  else {
    float t = -ro.y / rd.y; vec2 g = ro.xz + rd.xz * t; float calm = exp(-t * .05); end = t;
    // Puddles are mirrors; between them the road scatters the light.
    float wet = smoothstep(.34, .6, noise(g * vec2(.9, .5) + 3.) * .7 + noise(g * 2.7) * .3), grit = noise(g * 60.);
    vec2 w = (vec2(noise(g * vec2(11, 5) + time * .35), noise(g * vec2(11, 5) - time * .3 + 40.)) - .5) * vec2(.35, 1.) * mix(.09, .022, wet);
    w += (vec2(noise(g * 46.), grit) - .5) * vec2(.3, 1.) * mix(.12, .0, wet);
    // The beat, spreading across the water from the sign that's playing.
    vec2 f = g - vec2(pos[0].x, pos[0].z - .1); float r = length(f), ring = sin(r * 15. - time * 9.) * exp(-r * .7) * bass;
    w += f / max(r, .1) * ring * .04;
    vec3 m = vec3(rd.x + w.x * calm, max(.0006, -rd.y + w.y * calm), 1);
    float steep = min(1., -rd.y * 1.1), rough = mix(.3, .03, wet) * min(1., .35 + t * .12);
    vec3 from = vec3(g.x, .001, g.y);
    c = signs(city(m, rough), from, m, rough, 99.) * mix(.92, .3, steep) * mix(.5, 1., wet);
    vec3 spill = vec3(0);
    for (int i = 0; i < n; i++) { vec3 L = pos[i].xyz - from; spill += col[i] * par[i].z * pos[i].w * .06 / (.35 + dot(L, L)); }
    c += (air * .5 + low * .12) * mix(.8, .3, wet) + spill * mix(.9, .2, wet) * (.35 + 1.1 * grit);
    c = mix(haze(rd.x, 0.), c, exp(-t * .028));
  }
  c = signs(c, ro, rd, 0., end);
  // Fine rain, only visible where there's light behind it.
  float rain = 0.;
  for (int k = 0; k < 3; k++) { float fk = float(k), sc = 230. + fk * 130.; vec2 u = vec2(p.x - p.y * .05, -p.y) / unit; float id = floor(u.x * sc), y = u.y * (1.7 + fk) + time * (3.1 + h1(id) * 1.6) + h1(id + 7.) * 9., len = fract(y);
    rain += step(.94, h1(id + floor(y) * 31.)) * smoothstep(.78, .98, len) * smoothstep(1., .985, len) * smoothstep(.5, .1, abs(fract(u.x * sc) - .5)); }
  c += rain * (c * .8 + haze(0., .1) * .35);
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14) * 1.1;
  frag = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)) + (h2(p) - .5) / 255., 1);
}`

export function street(cv, box, tell) {
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return { draw() {}, air() {} }
  const prog = gl.createProgram()
  for (const [kind, src] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID << 1 & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }'], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog); gl.useProgram(prog)
  const at = {}, U = (name) => (at[name] ??= gl.getUniformLocation(prog, name))
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture())
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, SIZE, SIZE, LAYERS)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE)

  // The title, drawn once as tube light: red is the title, green the small print, blue the glow.
  const sign = new OffscreenCanvas(1024, 512), ink = sign.getContext('2d'), tubes = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes); gl.uniform1i(U('words'), 1)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
  gl.activeTexture(gl.TEXTURE0)
  function letter(t) {
    const face = (px, w = 600) => (ink.font = `${w} ${px}px 'Saira Semi Condensed'`), X = 60, W = 904, words = t.title.split(' ')
    let lines = [t.title], px = 216
    const wide = () => Math.max(...lines.map((l) => ink.measureText(l).width))
    face(px)
    if (wide() > W * 1.25 && words.length > 1) lines = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map((l) => ink.measureText(l).width)) - Math.max(...b.map((l) => ink.measureText(l).width)))[0]
    px = Math.min(lines.length > 1 ? 158 : 216, (px * W) / wide()); face(px)
    const all = lines.length * px * 0.9 + 104, y0 = (512 - all) / 2 + px * 0.76
    const title = (c) => { ink.fillStyle = c; face(px); lines.forEach((l, i) => ink.fillText(l, X, y0 + i * px * 0.9)) }
    const rest = (c) => { const y = y0 + (lines.length - 1) * px * 0.9; ink.fillStyle = c; face(50); ink.fillText(t.artist, X + 4, y + 70, W); face(34, 500); ink.fillText(`${t.album.title}, ${t.album.year}`, X + 4, y + 114, W) }
    ink.globalCompositeOperation = 'source-over'; ink.fillStyle = '#000'; ink.fillRect(0, 0, 1024, 512); ink.globalCompositeOperation = 'lighter'
    ink.filter = 'blur(26px)'; title('#00f'); ink.filter = 'blur(8px)'; title('#0000b0'); ink.filter = 'none'; title('#f00'); rest('#0f0')
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sign); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0)
  }

  // Covers share a few texture layers; the one unused longest gives up its place.
  const slots = Array.from({ length: LAYERS }, () => ({ used: 0 }))
  let tick = 0
  const layer = (album) => {
    let s = slots.find((v) => v.album === album)
    if (!s) {
      s = slots.reduce((a, b) => (b.used < a.used ? b : a))
      s.album = album; s.ready = false
      const img = new Image(), mine = s
      img.onload = () => {
        if (mine.album !== album) return
        const c = new OffscreenCanvas(SIZE, SIZE); c.getContext('2d').drawImage(img, 0, 0, SIZE, SIZE)
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, slots.indexOf(mine), SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, c)
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY); mine.ready = true
        if (power.lite) draw(performance.now() / 1000, true)
      }
      img.src = album.coverUrl
    }
    s.used = ++tick
    return slots.indexOf(s)
  }

  let p = player.i, peek = 0, was = 0, bass = 0, over = -1, shown = [], hue, wrote, since = 0
  // `unit` is the height the scene is framed for; the wet road simply carries on below it.
  const lens = () => { const w = cv.clientWidth, h = box.clientHeight, narrow = w < 760, unit = Math.min(h, w * (narrow ? 0.9 : 0.5)); return { mx: w * (narrow ? 0.4 : w < 1150 ? 0.62 : 0.55), hz: h / 2 + unit * 0.02, unit, narrow } }
  const spot = (q) => { const { mx, hz, unit } = lens(); return [mx + ((q[0] / q[2]) * unit) / VIEW, hz - ((q[1] - EYE) / q[2] / VIEW) * unit] }
  const corners = (g) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => spot([g.x + Math.cos(g.yaw) * a * g.s, g.y + b * g.s, g.z - Math.sin(g.yaw) * a * g.s]))
  const under = (x, y) => shown.find((g) => g.on > 0.4 && corners(g).every(([ax, ay], i, c) => { const [bx, by] = c[(i + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0 }))

  function draw(now, jump) {
    const w = Math.round(cv.clientWidth * Math.min(devicePixelRatio, 1.5)), h = Math.round(cv.clientHeight * Math.min(devicePixelRatio, 1.5))
    if (!w || !player.track) return
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h) }
    const dt = Math.min(0.05, Math.max(0, now - was)); was = now
    const goal = Math.min(player.queue.length - 1, player.i + peek)
    p = jump || power.lite || Math.abs(goal - p) > 12 ? goal : p + (goal - p) * (1 - Math.exp(-dt * 5.5))
    bass = mix(bass, levels(8, now)[0], 0.35)
    const first = Math.max(0, Math.floor(p - 0.7))
    const room = lens(), spread = Math.max(1, Math.min(1.55, (cv.clientWidth - room.mx) / room.unit / 0.95))
    shown = player.queue.slice(first, first + MAX).map((t, k) => { const g = stand(first + k - p); g.x *= 1 + (spread - 1) * Math.max(0, Math.min(1, first + k - p)); return { ...g, t, i: first + k } }).filter((g) => g.on > 0.01)
    const pos = [], par = [], col = [], hot = []
    for (const g of shown) { const [a, b, c] = g.t.album.palette.slice(0, 3).map(rgb); pos.push(g.x, g.y, g.z, g.s); par.push(g.yaw, layer(g.t.album), g.on, g.i === player.i ? 1 : 0); col.push(...a.map((v, i) => v * 0.75 + b[i] * 0.2 + (c?.[i] ?? 0) * 0.05)); hot.push(g.i === over ? 1 : 0) }
    const pal = player.track.album.palette, aim = [...rgb(pal[0]), ...rgb(pal[1])]
    hue = !hue || power.lite ? aim : hue.map((v, i) => mix(v, aim[i], 0.05))
    if (wrote !== player.track) { wrote = player.track; since = now; letter(wrote) }
    const { mx, hz, unit, narrow } = lens(), k = w / cv.clientWidth, z = 3, age = now - since
    // It catches the way a tube does: a few stutters, then steady.
    const lit = jump || power.lite || age > 0.9 ? 1 : Math.sin(age * 47) * Math.sin(age * 23) > 0.25 - age ? Math.min(1, 0.4 + age) : 0.06
    const left = ((Math.max(4, cv.clientWidth * 0.012) - mx) / unit) * VIEW * z, right = -0.8, half = Math.min(1.5, (right - left) / 2)
    gl.uniform4f(U('tpos'), left + half, 0.93, z, half); gl.uniform1f(U('neon'), narrow ? 0 : lit)
    gl.uniform2f(U('res'), w, h); gl.uniform1f(U('mx'), mx * k); gl.uniform1f(U('hz'), hz * k); gl.uniform1f(U('unit'), unit * k); gl.uniform1f(U('time'), now % 1000); gl.uniform1f(U('bass'), power.lite ? 0.2 : bass); gl.uniform1i(U('n'), shown.length)
    gl.uniform4fv(U('pos'), pos); gl.uniform4fv(U('par'), par); gl.uniform3fv(U('col'), col); gl.uniform1fv(U('hot'), hot)
    gl.uniform3fv(U('ca'), hue.slice(0, 3)); gl.uniform3fv(U('cb'), hue.slice(3))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const again = () => power.lite && draw(performance.now() / 1000, true)
  const find = (e) => { const b = cv.getBoundingClientRect(); return under(e.clientX - b.left, e.clientY - b.top) }
  cv.onpointermove = (e) => { const g = find(e); if ((g?.i ?? -1) !== over) { over = g?.i ?? -1; again() } cv.style.cursor = g ? 'pointer' : ''; tell(g && { t: g.t, playing: g.i === player.i, at: spot([g.x, g.y + g.s * 1.16, g.z]) }) }
  cv.onpointerleave = () => { over = -1; tell(); again() }
  cv.onclick = (e) => { const g = find(e); if (!g) return; peek = 0; tell(); if (g.i === player.i) player.toggle(); else player.play(player.queue, g.i) }
  cv.addEventListener('wheel', (e) => { e.preventDefault(); peek = Math.max(-player.i, Math.min(player.queue.length - 1 - player.i, peek + Math.sign(e.deltaY))); tell(); again() }, { passive: false })
  let of = player.track
  player.subs.add(() => { if (of !== player.track) { of = player.track; peek = 0; again() } })
  new ResizeObserver(() => draw(performance.now() / 1000)).observe(cv)
  /** The colour of the air: overhead, and down at street level. */
  const air = (top, low) => { gl.uniform3fv(U('air'), top); gl.uniform3fv(U('low'), low); draw(performance.now() / 1000) }
  return { draw, air }
}
