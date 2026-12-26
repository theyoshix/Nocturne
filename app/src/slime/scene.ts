// The Theater, full of slime. Drips come down with the music, a band of it each; on the beat one lets go, falls into the pool below and makes
// waves; and the cover hangs in the middle with slime running over it. Click anywhere to let a drop fall there.
// The slime is one shape, worked out for every pixel from how far away its edge is. That edge also says which way it faces, for the light.
import { cover } from '../library'
import { player } from '../player'
import type { Scene, Stage } from '../theater'
import { ALL, covers, darkroom, free, mix, program, sharp, step, surface, token } from '../theater/gl'

const DRIPS = 13, DROPS = 10, WAVES = 96
const GOO = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform vec2 res, pic; uniform vec4 drip[${DRIPS}], drop[${DROPS}]; uniform float wave[${WAVES}], time, bass, dim, hit, turn, bob, coat[5]; uniform vec3 a, mid, b, rim, back, lit; uniform float bare; uniform sampler2DArray art; out vec4 frag;
const float POOL = -.355;
float asp; float hash(float n) { return fract(sin(n * 91.7) * 4375.5); }
float melt(float x, float y, float k) { float h = max(k - abs(x - y), 0.) / k; return min(x, y) - h * h * k * .25; }
float pool(float x) { float u = clamp((x / asp + .5) * ${WAVES - 1}., 0., ${WAVES - 1}. - .001); int i = int(u); float f = u - float(i); int l = max(i - 1, 0), n = min(i + 1, ${WAVES - 1}), m = min(i + 2, ${WAVES - 1});
  float p0 = wave[l], p1 = wave[i], p2 = wave[n], p3 = wave[m]; return POOL + p1 + .5 * f * (p2 - p0 + f * (2. * p0 - 5. * p1 + 4. * p2 - p3 + f * (3. * (p1 - p2) + p3 - p0))) + .004 * sin(x * 7. + time * 1.1) + .003 * sin(x * 13. - time * 1.6); }
// One drip: a neck that ends in a drop. x, how wide, how far down, and which way it sways.
float hang(vec2 p, vec4 q) { float tip = q.z, up = max(p.y - tip, 0.), r = q.y * (.52 + .48 * exp(-pow(up / (q.y * 2.6), 2.)) + .5 * smoothstep(.36, .5, p.y)); return length(vec2(p.x - q.x - q.w * sin(up * 9. + time), min(p.y - tip, 0.))) - r; }
float goo(vec2 p) {
  float d = .455 + .012 * sin(p.x * 5. + time * .3) + .008 * sin(p.x * 11. - time * .4) - p.y;
  for (int i = 0; i < ${DRIPS}; i++) if (abs(p.x - drip[i].x) < .2) d = melt(d, hang(p, drip[i]), .055);
  d = melt(d, (p.y - pool(p.x)) * .9, .03);
  for (int i = 0; i < ${DROPS}; i++) if (drop[i].z > 0.) { vec2 q = p - drop[i].xy; q.y /= drop[i].w; q.x *= sqrt(drop[i].w); d = melt(d, length(q) - drop[i].z, .05); }
  return d;
}
float box(vec2 p) { p.x += .003 * sin(p.y * 16. + time * 2.); p.y += .003 * sin(p.x * 14. + time * 1.7); vec2 q = abs(p) - .165; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .035; }
// The slime over the cover: a skin round its top, with drips of its own.
float over(vec2 p) {
  float d = .135 + .008 * sin(p.x * 24. + time * .8) - p.y;
  for (int i = 0; i < 5; i++) { float x = -.155 + float(i) * .0775 + .012 * hash(float(i)), r = .017 + .009 * hash(float(i) + 4.), t = .13 - coat[i]; d = melt(d, length(vec2(p.x - x, min(p.y - t, 0.))) - r * (.62 + .38 * exp(-pow(max(p.y - t, 0.) / (r * 2.5), 2.))), .03); }
  float s = box(p) - .011; return max(d, s) + .0;
}
vec3 behind(vec2 p) {
  vec3 c = back * (.55 + .5 * smoothstep(.5, -.5, p.y)) + mix(b, a, smoothstep(-.6, .6, p.x)) * mix(.05 + .1 * bass + .22 * hit, .05 * hit, bare) * exp(-dot(p * vec2(.75, 1.3), p * vec2(.75, 1.3)) * 3.5) * (1. - dim * .8);
  // Drips further back, out of focus.
  for (int i = 0; i < 9; i++) { float k = float(i), x = (hash(k) - .5) * asp * 1.05, t = .34 - hash(k + 20.) * .42 + .015 * sin(time * .4 + k), w = .016 + .02 * hash(k + 40.); float d = length(vec2(p.x - x, min(p.y - t, 0.))) - w; c = mix(c, mix(b, a, smoothstep(-.1, .5, p.y)) * .16, smoothstep(.022, -.022, d) * mix(.7, .34, bare)); }
  // Bubbles, slowly up.
  for (int i = 0; i < 14; i++) { float k = float(i) + 60., s = .008 + .022 * hash(k), y = fract(hash(k + 9.) + time * (.012 + .02 * hash(k + 3.))) * 1.1 - .55; vec2 q = p - vec2((hash(k + 5.) - .5) * asp + .015 * sin(time * .7 + k), y); float d = length(q); c += mix(b, a, hash(k + 7.)) * (.16 * smoothstep(.004, 0., abs(d - s)) + .035 * smoothstep(s, 0., d)); }
  return c;
}
vec3 slime(vec2 p, float d, vec2 g, float thick, vec3 under) {
  float i = clamp(-d / thick, 0., 1.), e = 1. - i, h = sqrt(max(0., 1. - e * e)); vec3 n = normalize(vec3(g * e, h + .06)), v = vec3(0, 0, 1), l = normalize(vec3(-.45, .8, .55));
  float t = p.y + .04 * sin(p.x * 3. + time * .2); vec3 c = mix(b, mix(mid, a, smoothstep(.29, .43, t)), smoothstep(.17, .33, t));
  float up = dot(n, l), glance = pow(1. - n.z, 2.2);
  c = pow(c, vec3(1.25)); vec3 o = c * (.2 + .42 * max(up, 0.)) * (.8 + .35 * bass * (1. - dim)) + c * c * .5 * e * max(0., -n.y) + rim * (glance * .3 + smoothstep(.5, 1., e) * .28 * max(0., .45 - n.x * .7 + n.y * .35)) + under * .2;
  float s = max(dot(reflect(-l, n), v), 0.); float wet = max(dot(reflect(-normalize(vec3(-.62, .12, .78)), n), v), 0.); o += lit * (pow(s, 70.) * 2.2 + pow(s, 14.) * .16 + smoothstep(.95, .985, wet) * .4 * e + smoothstep(.972, .984, dot(n, normalize(vec3(-.42, .5, .76)))) * 1.1);
  return o * (1. - dim * .55) + c * hit * .25;
}
void main() {
  asp = res.x / res.y; vec2 p = (gl_FragCoord.xy - .5 * res) / res.y; float px = 1.2 / res.y; const vec2 E = vec2(.007, 0), F = vec2(.003, 0);
  float d = goo(p); vec2 g = d < .02 ? vec2(goo(p + E.xy) - goo(p - E.xy), goo(p + E.yx) - goo(p - E.yx)) / .014 : vec2(0);
  vec3 c = behind(p);
  // The cover, and its light on what's behind it.
  vec2 q = p - vec2(0, .035 + bob); float s = 1. + .02 * bass + .05 * hit; q /= s; float m = box(q);
  vec3 halo = mix(textureLod(art, vec3(.5, .5, pic.x), 9.).rgb, textureLod(art, vec3(.5, .5, pic.y), 9.).rgb, turn);
  c += pow(halo, vec3(2.2)) * mix(.35, .1, bare) * exp(-max(m, 0.) * mix(9., 16., bare)) * (.5 + .6 * bass) * (1. - dim * .7);
  c *= 1. - .5 * smoothstep(.05, 0., box(q + vec2(-.008, .02)));
  if (m < px) {
    vec2 uv = vec2(q.x, -q.y) / .4 + .5, w = vec2(dFdx(uv.x), dFdy(uv.y));
    vec3 pics = mix(pow(textureGrad(art, vec3(uv, pic.x), vec2(w.x, 0), vec2(0, w.y)).rgb, vec3(2.2)), pow(textureGrad(art, vec3(uv, pic.y), vec2(w.x, 0), vec2(0, w.y)).rgb, vec3(2.2)), turn);
    c = mix(c, pics * (.95 - .5 * dim), smoothstep(px, -px, m));
  }
  float k = over(q);
  c *= 1. - .35 * smoothstep(.018, 0., over(q + vec2(-.003, .009))) * smoothstep(px, -px, m) * step(0., k);
  if (k < px) { vec2 r = vec2(over(q + F.xy) - over(q - F.xy), over(q + F.yx) - over(q - F.yx)) / .006; c = mix(c, slime(p, k, r, .02, c), smoothstep(px, -px, k)); }
  // A shadow under all of it, then the slime itself.
  c *= 1. - .35 * smoothstep(.03, 0., goo(p + vec2(-.006, .014))) * step(0., d);
  if (d < px * 2.) {
    vec3 o = slime(p, d, g, .036, behind(p + g * .05)) * (1. - mix(.45, .93, bare) * smoothstep(-.345, mix(-.5, -.47, bare), p.y));
    // Bubbles caught in the pool.
    if (p.y < pool(p.x)) for (int i = 0; i < 12; i++) { float f = float(i) + 120.; vec2 z = p - vec2((hash(f) - .5) * asp + .01 * sin(time * .5 + f), -.48 + .1 * fract(hash(f + 3.) + time * .02 * (1. + hash(f)))); float r = .004 + .01 * hash(f + 8.), t = length(z); o += (lit * .22 * smoothstep(.003, 0., abs(t - r)) + lit * .3 * smoothstep(.003, 0., length(z - vec2(-r, r) * .4))) ; }
    c = mix(c, o, smoothstep(px, -px, d));
  }
  frag = vec4(c, 1);
}`

export function slime(box: HTMLElement, { wake, lost }: Stage): Scene {
  const [cv, gl, hdr] = surface(box, lost, wake), room = darkroom(gl), art = covers(gl, 512, wake), fine = sharp(gl, 2560 * 1440), all = program(gl, ALL, GOO), bare = gl.createVertexArray()
  all.use().int('art', 0)
  const colors = () => ({ a: token('slime-a'), mid: token('slime-mid'), b: token('slime-b'), rim: token('slime-rim'), back: token('stage'), lit: token('slime-shine') })
  let W = 0, H = 0, ink = colors(), was = '', now = ' ', turn = 1, beat = 0, bob = 0, quick = 0, since = 0
  const long = new Float32Array(DRIPS), speed = new Float32Array(DRIPS), coat = new Float32Array(5), wave = new Float32Array(WAVES), push = new Float32Array(WAVES)
  const drops = Array.from({ length: DROPS }, () => ({ x: 0, y: 0, v: 0, r: 0 }))
  const wide = () => W / Math.max(1, H), many = () => Math.max(5, Math.min(DRIPS, Math.round(wide() * 7.4))), at = (i: number) => (i < many() ? ((i + 0.5) / many() - 0.5 + 0.022 * Math.sin(i * 7.3)) * wide() : 99), fat = (i: number) => 0.021 + 0.012 * Math.abs(Math.sin(i * 4.1 + 1)), tip = (i: number) => 0.4 - long[i]
  const poke = (x: number, by: number) => { const u = (x / wide() + 0.5) * (WAVES - 1); for (let k = -6; k <= 6; k++) { const j = Math.round(u) + k; if (j >= 0 && j < WAVES) push[j] += by * (1 - (k * k) / 14) } }
  const let_go = (x: number, y: number, r: number) => { const d = drops.find((d) => !d.r); if (d) Object.assign(d, { x, y, r, v: 0 }) }
  /** Steps of the same length however fast pictures come, or the waves would depend on the screen. */
  const physics = (h: number) => {
    for (const d of drops) if (d.r) {
      d.v -= 1.5 * h; d.y += d.v * h
      const floor = -0.355 + wave[Math.max(0, Math.min(WAVES - 1, Math.round((d.x / wide() + 0.5) * (WAVES - 1))))]
      if (d.y < floor - d.r * 1.2) { poke(d.x, d.v * d.r * 16); d.r = 0 }
    }
    for (let i = 0; i < WAVES; i++) push[i] += ((wave[Math.max(0, i - 1)] + wave[Math.min(WAVES - 1, i + 1)] - 2 * wave[i]) * 1500 - wave[i] * 14 - push[i] * 1.5) * h
    for (let i = 0; i < WAVES; i++) wave[i] = Math.max(-0.07, Math.min(0.09, wave[i] + push[i] * h))
  }
  cv.onpointerdown = (e) => { if (!e.button) { let_go((e.offsetX / W - 0.5) * wide(), 0.5 - e.offsetY / H, 0.024); wake() } }
  return {
    draw(m, dt) {
      if (!W) return
      turn = Math.min(1, turn + dt / 0.9); since += dt
      for (let i = 0; i < DRIPS; i++) {
        // Low sounds are in the middle, where the longest are.
        const from = Math.abs(i - (many() - 1) / 2), want = 0.05 + 0.05 * Math.abs(Math.sin(i * 2.7)) + m.bands[Math.min(7, Math.round(from * 1.15))] * (0.2 + 0.09 * Math.abs(Math.sin(i * 5.1))) * (Math.abs(at(i)) < 0.27 ? 0.36 : 1) * (1 - m.dim * 0.7)
        speed[i] += ((want - long[i]) * 60 - speed[i] * 9) * dt; long[i] = Math.max(0.02, long[i] + speed[i] * dt)
      }
      for (let i = 0; i < 5; i++) coat[i] = mix(coat[i], 0.02 + 0.03 * Math.abs(Math.sin(i * 3.3 + 1)) + m.bands[(i * 3) % 8] * 0.085, step(dt, 5))
      if ((m.beat > 0.9 && beat <= 0.9 && since > 0.22) || (player.on && !m.pace && since > 0.9 && m.loud > 0.2)) {
        since = 0
        const i = Math.floor(Math.random() * many())
        let_go(at(i), tip(i) - 0.012, fat(i) * (0.55 + m.bass * 0.35)); speed[i] -= 0.5
        for (const x of [-0.47, 0.47]) poke(x * wide(), -0.35 * m.bass)
      }
      if (m.hit > quick + 0.3) for (let i = 0; i < many(); i += 2) let_go(at(i), tip(i) - 0.012, fat(i) * 0.9)
      quick = m.hit; beat = m.beat; bob = mix(bob, 0.008 * Math.sin(m.time * 0.8) + wave[WAVES >> 1] * 0.25, step(dt, 6))
      for (let left = Math.min(dt, 0.05); left > 0; left -= 1 / 240) physics(Math.min(left, 1 / 240))
      const pic = [art.layer(was || now, ''), art.layer(now, player.track?.album.palette?.[0] ?? '')]
      fine.fit(cv, W, H); const peak = hdr.open(); art.bind(0); fine.begin()
      room.open(cv.width, cv.height); gl.bindVertexArray(bare); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
      all.use().num('res', cv.width, cv.height).num('pic', pic[0], pic[1]).num('turn', turn * turn * (3 - 2 * turn)).num('time', m.time).num('bass', m.bass).num('dim', Math.max(m.dim, m.words * 0.6)).num('hit', m.hit).num('bob', bob)
        .num('a', ...ink.a).num('mid', ...ink.mid).num('b', ...ink.b).num('rim', ...ink.rim).num('bare', Math.max(...ink.back) < 0.0005 ? 1 : 0).num('back', ...ink.back).num('lit', ...ink.lit).list('wave', 1, wave).list('coat', 1, coat)
        .list('drip', 4, Array.from({ length: DRIPS }, (_, i) => [at(i), fat(i), tip(i), 0.004]).flat()).list('drop', 4, drops.flatMap((d) => [d.x, d.y, d.r, 1 + Math.min(0.6, Math.abs(d.v) * 0.45)]))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const oled = Math.max(...ink.back) < 0.0005 ? 1 : 0; room.develop(oled ? 0.22 : 0.5, peak, oled); fine.end(); hdr.show()
    },
    fresh(what) {
      if (what === 'skin') ink = colors()
      else if (what === 'size') { W = box.clientWidth; H = box.clientHeight }
      else { const a = player.track?.album, src = a?.cover ? cover(a, 640) : ' '; if (src !== now) { was = now; now = src; turn = 0 } }
    },
    off() { art.off(); hdr.off(); free(cv, gl) },
  }
}
