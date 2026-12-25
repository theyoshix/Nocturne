// The Strip: the queue as a street of lit signs over wet ground, in the rain. What's playing hangs nearest, with its title in neon beside it.
// The mouse wheel walks down the street, and a click on a sign plays it. Before a drop the power fails, all the way to the horizon.
//
// One small program works out every pixel. Most of the work was the city at the end of the street, done twice over: once to be seen, and once
// more for its reflection. Now it's a picture that a third of is drawn anew each time, and both of them only have to look at it.
import { $, clamp, el } from '../dom'
import { player } from '../player'
import { moves } from '../store'
import { ALL, covers, free, light, mix, program, sharp, step, surface, token, type Rgb } from './gl'
import { lineup, type Entry } from './lineup'
import type { Scene, Stage } from '.'

const MAX = 9, VIEW = 0.72, EYE = 0.98, SIZE = 512, WIDE = 3072

/** Where a sign stands, by how many songs away it is. */
const stand = (rel: number) => {
  if (rel < 0) return { x: rel * 2.2, y: 1.02, z: 3.2 + rel * 0.6, yaw: -0.1 + rel * 0.5, s: 0.8, on: Math.max(0, 1 + rel * 1.4) }
  const k = Math.min(1, rel), e = k * k * (3 - 2 * k), far = Math.max(0, rel - 1)
  return { x: mix(0, 1.62, e) + far * 0.98, y: mix(1.02, 1.12, e) + (far > 0 ? Math.sin(rel * 2.4) * 0.1 * Math.min(1, far) : 0), z: mix(3.2, 4.5, e) + far * 1.25, yaw: mix(-0.06, 0.42, e), s: mix(0.8, 0.68, e), on: Math.min(1, MAX - 1 - rel) }
}
const BOTH = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform float time; uniform int n; uniform vec3 span, col[${MAX}], ca, cb, air, low, warm, cool, red, white; uniform sampler2DArray art; out vec4 frag;
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 haze(float x, float y) { vec3 g = mix(ca, cb, smoothstep(-.6, .9, x)); return mix(air, low, exp(-y * 4.5)) + g * (.1 * exp(-y * 9.) + .02 * exp(-y * 2.)); }`

/** The city: ranks of towers standing in lit haze. */
const CITY = `${BOTH}
uniform vec2 size; uniform float layer[${MAX}];
// Made-up lettering: strokes on a small grid, another character in every square.
float glyph(vec2 q, float id) {
  vec2 g = q * 6. - .5, c = floor(g), f = fract(g);
  if (c.x < 0. || c.y < 0. || c.x > 4. || c.y > 4.) return 0.;
  float on = step(.5, h2(vec2(id * 7.3 + c.x, c.y * 3.1 + id))), across = step(.42, h2(vec2(id + c.y * 5., id * 2.)));
  return max(across * step(.25, f.y) * step(f.y, .75), on * step(.25, f.x) * step(f.x, .75));
}
void main() {
  vec2 at = gl_FragCoord.xy / size; float x = mix(span.x, span.y, at.x), y = at.y * span.z, dot_ = (span.y - span.x) / size.x;
  vec3 c = haze(x, y), glow = mix(ca, cb, smoothstep(-.6, .9, x));
  for (int k = 0; k < 4; k++) {
    float fk = float(k), near = fk / 3., w = mix(.042, .17, near), X = x / w + fk * 17.3 + .37, id = floor(X), fx = fract(X), r = h1(id + fk * 71.), r2 = h1(id * 1.7 + fk * 33.);
    // Towers step in as they rise.
    float top = mix(.12, .17, near) + mix(.3, .5, near) * r * r, inset = r2 > .5 && y > top * .74 ? .13 : .02;
    float e = max(.0012, dot_), solid = smoothstep(e, -e, y - top) * step(inset, fx) * step(fx, 1. - inset);
    float mast = step(.62, r) * smoothstep(.0012 / w, .0004 / w, abs(fx - .5)) * step(y, top + .05);
    vec3 b = air * .3 + low * .1 * exp(-y * 5.) + glow * .04 * (1. - near) * (.3 + .7 * exp(-y * 6.)) + haze(x, y) * (1. - near) * .62;
    b += glow * .02 * near * smoothstep(.06, .0, fx - inset);
    float rows = mix(230., 120., near), cols = floor(mix(9., 17., near)); vec2 g = vec2(fx * cols, y * rows), cell = floor(g), q = fract(g);
    float floor_ = step(.55, h2(vec2(cell.y, id + fk))), lit = step(mix(.93, .62, floor_), h2(cell + id * 13.7 + fk * 5.));
    float pane = step(.16, q.x) * step(q.x, .84) * step(.3, q.y) * step(q.y, .78);
    b += mix(warm, cool, step(.66, h2(vec2(cell.y * .5, id)))) * lit * pane * mix(.045, .1, near) * (.4 + .6 * h2(cell.yx + 3.));
    float kind = h1(id * 3.1 + fk * 9.);
    if (k == 3 && kind < .42) { // a tower wearing somebody's album
      float hh = w * .36, cy = top * .6; vec2 a = vec2((fx - .5) * w, y - cy) / hh; float m = smoothstep(1.03, 1., max(abs(a.x), abs(a.y)));
      int who = int(mod(abs(id), float(max(n - 1, 1)))) + min(1, n - 1);
      vec3 im = pow(textureLod(art, vec3(a.x * .5 + .5, .5 - a.y * .5, layer[who]), 1.6).rgb, vec3(2.2));
      b = mix(b, im * .62 * (.75 + .25 * step(.35, fract(y * 330.))), m) + col[who] * .09 * exp(-max(0., length(max(abs(a) - 1., 0.))) * 3.);
    } else if (kind > .5) { // a blade of lettering down its side
      float sw = mix(.0075, .017, near), sx = (fx - (kind > .75 ? .22 : .74)) * w, y0 = top * .22, y1 = top * mix(.6, .9, r2);
      vec2 u = vec2(sx / sw * .5 + .5, (y - y0) / sw * .5); float in_ = step(y0, y) * step(y, y1), id2 = id * 31. + floor(u.y) + fk * 7.;
      vec3 ink = mix(kind > .88 ? red : kind > .7 ? cb : ca, vec3(1), .12) + .03;
      float dead = step(.06, fract(h1(id2) + floor(time * 7.) * .137 * step(.93, h1(id2 + 2.))));
      if (u.x > 0. && u.x < 1.) b = mix(b, ink * (.05 + 1.5 * dead * glyph(vec2(u.x, fract(u.y)), id2)), in_);
      b += ink * .22 * exp(-abs(sx) / sw * .9) * smoothstep(y0 - .03, y0 + .03, y) * smoothstep(y1 + .03, y1 - .03, y);
    }
    b = mix(b, haze(x, y), .75 * exp(-y * 26.)); // mist lying in the street
    c = mix(c, b, max(solid, mast));
    c += red * step(.62, r) * .9 * smoothstep(.004, 0., length(vec2((fx - .5) * w, y - top - .05))) * (.5 + .5 * sin(time * 1.6 + id * 2.));
    if (k < 3) for (int l = 0; l < 2; l++) { // traffic between the ranks
      float fl = float(l), dir = fl * 2. - 1., yy = .13 + fk * .085 + fl * .017 + .006 * sin(x * 4. + fk), v = x * dir * 7. + time * (.32 + fk * .16) + fk * 3., car = floor(v), on = step(.45, h1(car + fl * 50. + fk * 9.));
      c += mix(red, white, fl) * on * smoothstep(.0028, .0004, abs(y - yy)) * smoothstep(.0, .3, fract(v)) * smoothstep(.34, .3, fract(v)) * (.35 + .2 * fk); }
  }
  frag = vec4(c, 1);
}`

const STREET = `${BOTH}
uniform vec2 res; uniform float mx, hz, unit, bass, neon, wave, punch, power, shine; uniform vec4 pos[${MAX}], par[${MAX}], tpos; uniform float hot[${MAX}]; uniform sampler2D words, city;
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
vec3 town(vec3 rd, float soft) {
  float x = rd.x / rd.z, y = max(0., rd.y / rd.z); vec2 at = vec2((x - span.x) / (span.y - span.x), y / span.z);
  return mix(textureLod(city, at, log2(1. + soft * 90.)).rgb, haze(x, y), smoothstep(.94, 1., at.y)) * power;
}
// The signs in front of whatever's behind them. \`blur\` is how rough the mirror is.
vec3 signs(vec3 c, vec3 ro, vec3 rd, float blur, float end) {
  for (int i = n - 1; i >= 0; i--) {
    vec3 P = pos[i].xyz; float s = pos[i].w, yaw = par[i].x, on = par[i].z, now = par[i].w, lit = mix(shine, max(shine, .5 + .5 * shine), now);
    vec3 N = vec3(-sin(yaw), 0, -cos(yaw)), R = vec3(cos(yaw), 0, -sin(yaw)), L = P - ro;
    // Light hanging in the wet air around it.
    float along = clamp(dot(L, rd), 0., end); vec3 near = L - rd * along;
    c += col[i] * on * lit * (.022 + .022 * bass * now) * s / (.2 + dot(near, near) * 2.6) * exp(-along * .1);
    float t = dot(L, N) / dot(rd, N);
    if (t < .02 || t > end) continue;
    vec3 H = ro + rd * t - P; vec2 q = vec2(dot(H, R), H.y) / s, a = abs(q);
    float edge = max(a.x, a.y), aa = max(.002, t * .8 / unit / s) + blur * .16, fade = exp(-max(0., t - 3.) * .06), up = on * (1. + hot[i] * .8);
    float d = length(max(a - 1.03, 0.));
    if (d > 1.6) continue;
    vec3 face = pow(textureLod(art, vec3(q.x * .5 + .5, .5 - q.y * .5, par[i].y), max(0., log2(${SIZE}. * t * .36 / (unit * s))) + blur * 7.).rgb, vec3(2.2)) * (1.02 + .14 * bass * now) * lit;
    vec3 tube = mix(col[i] * 1.5 + .02, vec3(1), .22) * (1.15 + .8 * bass * now + hot[i]) * lit;
    c = mix(c, (mix(vec3(.001), face, smoothstep(1. + aa, 1. - aa, edge)) + tube * smoothstep(.007 + aa, .002, abs(edge - 1.022))) * fade, smoothstep(1.035 + aa, 1.035 - aa, edge) * on);
    c += col[i] * up * lit * fade * (.62 * exp(-d * 15.) + .11 * exp(-d * 3.2)) * step(1e-4, d);
  }
  if (neon > 0.) { // the title, in glass tube
    float t = (tpos.z - ro.z) / rd.z; vec3 H = ro + rd * t; vec2 q = (H.xy - tpos.xy) / vec2(tpos.w, tpos.w * .5);
    if (t > .02 && t < end && max(abs(q.x), abs(q.y)) < 1.) {
      vec2 u = vec2(q.x * .5 + .5, clamp(.5 - q.y * .5, .01, .99)); float lod = max(0., log2(1024. * t * .36 / (unit * tpos.w))) + blur * 8.;
      vec3 m = vec3(textureLod(words, vec2(u.x, u.y / 3.), lod).a, textureLod(words, vec2(u.x, (u.y + 1.) / 3.), lod).a, textureLod(words, vec2(u.x, (u.y + 2.) / 3.), lod).a);
      vec3 ink = mix(col[0] * 1.3, vec3(1), .06) + .03;
      vec2 shade = smoothstep(1., .45, abs(q)); c *= 1. - .72 * shade.x * shade.y * neon; // so nothing behind fights the words
      c += (mix(ink * 1.6, vec3(1.25), .72) * m.r * (1. + .25 * bass) + mix(cool, vec3(1), .5) * .72 * m.g + ink * m.b * (.75 + .35 * bass)) * neon;
    }
  }
  return c;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec3 ro = vec3(0, ${EYE}, 0), rd = vec3((p.x - mx) / unit * ${VIEW}, (hz - p.y) / unit * ${VIEW}, 1), c;
  float end = 99.;
  if (rd.y > -.0006) c = town(rd, 0.);
  else {
    float t = -ro.y / rd.y; vec2 g = ro.xz + rd.xz * t; float calm = exp(-t * .05); end = t;
    // Puddles are mirrors. Between them the road scatters the light.
    float wet = smoothstep(.34, .6, noise(g * vec2(.9, .5) + 3.) * .7 + noise(g * 2.7) * .3), grit = noise(g * 60.);
    vec2 w = (vec2(noise(g * vec2(11, 5) + time * .35), noise(g * vec2(11, 5) - time * .3 + 40.)) - .5) * vec2(.35, 1.) * mix(.09, .022, wet);
    w += (vec2(noise(g * 46.), grit) - .5) * vec2(.3, 1.) * mix(.12, .0, wet);
    // Every beat goes out over the water from the sign that's playing.
    vec2 f = g - vec2(pos[0].x, pos[0].z - .1); float r = length(f), out_ = r - wave * 3.2, ring = sin(out_ * 13.) * exp(-out_ * out_ * 3.5) * punch * exp(-r * .3) + sin(r * 15. - time * 9.) * exp(-r * .7) * bass * .4;
    w += f / max(r, .1) * ring * .05;
    vec3 m = vec3(rd.x + w.x * calm, max(.0006, -rd.y + w.y * calm), 1);
    float steep = min(1., -rd.y * 1.1), rough = mix(.3, .03, wet) * min(1., .35 + t * .12);
    vec3 from = vec3(g.x, .001, g.y);
    c = signs(town(m, rough), from, m, rough, 99.) * mix(.92, .3, steep) * mix(.5, 1., wet);
    vec3 spill = vec3(0);
    for (int i = 0; i < n; i++) { vec3 L = pos[i].xyz - from; spill += col[i] * par[i].z * pos[i].w * .06 / (.35 + dot(L, L)); }
    c += (air * .5 + low * .12) * mix(.8, .3, wet) * power + spill * shine * mix(.9, .2, wet) * (.35 + 1.1 * grit);
    c = mix(haze(rd.x, 0.) * power, c, exp(-t * .028));
  }
  c = signs(c, ro, rd, 0., end);
  // Fine rain, only to be seen where there's light behind it.
  float rain = 0.;
  for (int k = 0; k < 3; k++) { float fk = float(k), sc = 230. + fk * 130.; vec2 u = vec2(p.x - p.y * .05, -p.y) / unit; float id = floor(u.x * sc), y = u.y * (1.7 + fk) + time * (3.1 + h1(id) * 1.6) + h1(id + 7.) * 9., len = fract(y);
    rain += step(.94, h1(id + floor(y) * 31.)) * smoothstep(.78, .98, len) * smoothstep(1., .985, len) * smoothstep(.5, .1, abs(fract(u.x * sc) - .5)); }
  c += rain * (c * .8 + haze(0., .1) * .35 * power);
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14) * 1.1;
  frag = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)) + (h2(p) - .5) / 255., 1);
}`

export function strip(box: HTMLElement, { wake, lost }: Stage): Scene {
  const [cv, gl] = surface(box, lost), tag = el`<div class="tag" hidden><b></b><span></span></div>`
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('the graphics card can’t draw into this kind of picture')
  box.append(tag)
  const far = program(gl, ALL, CITY), near = program(gl, ALL, STREET), art = covers(gl, SIZE, wake), fine = sharp(gl, 2560 * 1440), bare = gl.createVertexArray()
  far.use().int('art', 0); near.use().int('art', 0).int('words', 1).int('city', 2)
  gl.bindVertexArray(bare)

  // The title, once as letters, once as small print, and once blurred, below each other.
  const sheet = new OffscreenCanvas(1024, 1536), pen = sheet.getContext('2d')!, tubes = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
  function letter(t: Entry) {
    const face = (px: number, w = 600) => (pen.font = `${w} ${px}px 'Saira Semi Condensed', sans-serif`), X = 60, W = 904, words = t.title.split(' '), size = (s: string) => pen.measureText(s).width
    let lines = [t.title], px = 216
    face(px)
    const wide = () => Math.max(1, ...lines.map(size))
    if (wide() > W * 1.25 && words.length > 1) lines = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map(size)) - Math.max(...b.map(size)))[0]
    px = Math.min(lines.length > 1 ? 158 : 216, (px * W) / wide())
    const all = lines.length * px * 0.9 + 104, y0 = (512 - all) / 2 + px * 0.76, y = y0 + (lines.length - 1) * px * 0.9
    const part = (k: number, f: () => void) => { pen.save(); pen.beginPath(); pen.rect(0, k * 512, 1024, 512); pen.clip(); pen.translate(0, k * 512); f(); pen.restore() }
    const title = () => { face(px); lines.forEach((l, i) => pen.fillText(l, X, y0 + i * px * 0.9)) }
    pen.clearRect(0, 0, 1024, 1536)
    part(0, title)
    part(1, () => { face(50); pen.fillText(t.artist, X + 4, y + 70, W); face(34, 500); pen.fillText(t.from, X + 4, y + 114, W) })
    part(2, () => { pen.filter = 'blur(26px)'; title(); pen.filter = 'blur(8px)'; pen.globalAlpha = 0.6; title() })
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.generateMipmap(gl.TEXTURE_2D)
  }

  const city = { tex: gl.createTexture(), fb: gl.createFramebuffer(), h: 0, part: 0, whole: true }
  const lens = () => { const w = box.clientWidth, h = box.clientHeight, narrow = w < 760, unit = Math.min(h, w * (narrow ? 0.9 : 0.5)); return { w, h, mx: w * (narrow ? 0.4 : w < 1150 ? 0.62 : 0.55), hz: h / 2 + unit * 0.02, unit, narrow } }
  let L = lens(), span: Rgb = [-1, 1, 0.5], p = lineup()[1], peek = 0, away = 0, over = -1, shown: (ReturnType<typeof stand> & { t: Entry; i: number })[] = [], hue: number[] | null = null, wrote = '', since = 0, age = 9, dark = 0
  const spot = (x: number, y: number, z: number): [number, number] => [L.mx + ((x / z) * L.unit) / VIEW, L.hz - ((y - EYE) / z / VIEW) * L.unit]
  const corners = (g: (typeof shown)[0]) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => spot(g.x + Math.cos(g.yaw) * a * g.s, g.y + b * g.s, g.z - Math.sin(g.yaw) * a * g.s))
  const under = (x: number, y: number) => shown.find((g) => g.on > 0.4 && corners(g).every(([ax, ay], i, c) => { const [bx, by] = c[(i + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0 }))

  const paint = () => { const all = { air: token('strip-air'), low: token('strip-low'), warm: token('strip-lamp'), cool: token('strip-lamp-cool'), red: token('strip-red'), white: token('strip-white') }; for (const prog of [far, near]) { prog.use(); for (const [k, v] of Object.entries(all)) prog.num(k, ...v) } city.whole = true }
  const size = () => {
    L = lens(); me.titled = !L.narrow
    const x = (px: number) => ((px - L.mx) / L.unit) * VIEW
    // A little more than can be seen, because the water looks past the edges.
    span = [x(0) - 0.12, x(L.w) + 0.12, (L.hz / L.unit) * VIEW + 0.08]
    const h = clamp(Math.round((WIDE * span[2]) / (span[1] - span[0]) / 8) * 8, 256, 1536)
    city.whole = true
    if (h === city.h) return
    city.h = h
    gl.deleteTexture(city.tex); city.tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, city.tex)
    gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA16F, WIDE, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, city.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, city.tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  const me: Scene = {
    draw(m, dt) {
      const [n, i, sign] = lineup()
      if (!n || !L.w || !city.h) return
      const goal = clamp(i + peek, 0, n - 1)
      // Having a look down the street doesn't last.
      if (peek && (away += dt) > 8) { peek = 0; over = -1; point() }
      p = !moves() || Math.abs(goal - p) > 12 ? goal : p + (goal - p) * step(dt, 5.5)
      const first = Math.max(0, Math.floor(p - 0.7)), room = clamp((L.w - L.mx) / L.unit / 0.95, 1, 1.55)
      shown = Array.from({ length: Math.min(MAX, n - first) }, (_, k) => { const g = stand(first + k - p); g.x *= 1 + (room - 1) * clamp(first + k - p, 0, 1); return { ...g, t: sign(first + k), i: first + k } }).filter((g) => g.on > 0.01)
      const pos: number[] = [], par: number[] = [], col: number[] = [], layer: number[] = []
      for (const g of shown) {
        const [a, b, c] = g.t.palette.map(light), at = art.layer(g.t.src, g.t.palette[0] ?? '')
        pos.push(g.x, g.y, g.z, g.s); par.push(g.yaw, at, g.on, g.i === i ? 1 : 0); layer.push(at)
        col.push(...(a ?? token('stage-lit')).map((v, k) => v * 0.75 + (b?.[k] ?? v) * 0.2 + (c?.[k] ?? 0) * 0.05))
      }
      const now = player.track!, two = now.album.palette ?? [], aim = [...(two[0] ? light(two[0]) : token('stage-lit')), ...(two[1] ? light(two[1]) : token('stage-lit'))], front = sign(goal), id = front.title + front.artist
      hue = hue ? hue.map((v, k) => mix(v, aim[k], step(dt, 3))) : aim
      if (wrote !== id) { wrote = id; age = 0; letter(front) }
      age += dt; since = m.beat > 0.97 ? 0 : since + dt
      // The power doesn't go smoothly: it stutters on the way out, and comes back all at once.
      dark = m.dim > 0.3 && Math.sin(m.time * 61) * Math.sin(m.time * 23) > 0.75 - m.dim * 0.4 ? 1 : m.dim
      const tube = age > 0.9 || !moves() ? 1 : Math.sin(age * 47) * Math.sin(age * 23) > 0.25 - age ? Math.min(1, 0.4 + age) : 0.06
      const both = (q: typeof far) => q.num('time', m.time % 1000).int('n', shown.length).num('span', ...span).list('col', 3, col).num('ca', ...(hue!.slice(0, 3) as Rgb)).num('cb', ...(hue!.slice(3) as Rgb))

      const grew = fine.fit(cv, L.w, L.h), parts = city.whole || grew ? 1 : fine.k < 0.6 ? 6 : 3
      art.bind(0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null)
      fine.begin()
      if (parts === 1) city.part = 0
      const x0 = Math.floor((WIDE * city.part) / parts), x1 = Math.ceil((WIDE * (city.part + 1)) / parts)
      gl.bindFramebuffer(gl.FRAMEBUFFER, city.fb); gl.viewport(0, 0, WIDE, city.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, 0, x1 - x0, city.h)
      both(far.use()).num('size', WIDE, city.h).list('layer', 1, layer); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, city.tex)
      city.part = (city.part + 1) % parts
      if (!city.part) { gl.generateMipmap(gl.TEXTURE_2D); city.whole = false }

      const k = cv.width / L.w, z = 3, left = ((Math.max(4, L.w * 0.03) - L.mx) / L.unit) * VIEW * z, half = Math.min(1.5, (-0.8 - left) / 2)
      gl.viewport(0, 0, cv.width, cv.height)
      both(near.use()).list('pos', 4, pos).list('par', 4, par).list('hot', 1, shown.map((g) => (g.i === over ? 1 : 0)))
        .num('tpos', left + half, 0.93, z, half).num('neon', L.narrow ? 0 : tube * (1 - m.words) * (1 - m.dim * 0.55))
        .num('res', cv.width, cv.height).num('mx', L.mx * k).num('hz', L.hz * k).num('unit', L.unit * k)
        .num('bass', m.bass * 0.9).num('wave', since).num('punch', m.pace && player.on ? Math.exp(-since * 2.2) * (0.35 + m.bass * 0.65) : 0)
        .num('power', ((1 - dark * 0.98) ** 1.8 + m.hit * 0.5) * (1 - m.words * 0.45)).num('shine', ((1 - dark * 0.9) ** 1.4 + m.hit * 0.45) * (1 - m.words * 0.45))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      fine.end()
    },
    fresh(what) { if (what === 'size') size(); else if (what === 'skin') paint(); else { peek = 0; point() } },
    wheel(by) { const [n, i] = lineup(); peek = clamp(peek + by, -i, n - 1 - i); away = 0; over = -1; point() },
    off() { art.off(); tag.remove(); free(cv, gl) },
  }
  const point = (g?: (typeof shown)[0]) => {
    const playing = g?.i === lineup()[1]
    cv.classList.toggle('onto', !!g); tag.hidden = !g || (playing && player.on)
    if (g && !tag.hidden) { $('b', tag).textContent = playing ? 'Resume' : g.t.title; $('span', tag).textContent = g.t.artist; const [x, y] = spot(g.x, g.y + g.s * 1.16, g.z); tag.style.left = `${clamp(x, 100, L.w - 100)}px`; tag.style.top = `${Math.max(56, y)}px` }
  }
  cv.onpointermove = (e) => { const g = under(e.offsetX, e.offsetY); if ((g?.i ?? -1) !== over) { over = g?.i ?? -1; wake() } point(g) }
  cv.onpointerleave = () => { over = -1; point(); wake() }
  cv.onclick = (e) => { const g = e.detail < 2 && under(e.offsetX, e.offsetY); if (g) { peek = 0; g.t.go(); point(); wake() } }
  cv.ondblclick = (e) => { if (under(e.offsetX, e.offsetY)) e.stopPropagation() }
  paint()
  return me
}
