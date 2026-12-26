// Tunnel: every picture is made of the last one, a little larger, turned and bent, with the sound drawn fresh on top, so it all streams towards
// you. The way it bends changes by itself every so often, and at a drop.
import { setPrefs, store } from '../store'
import type { Scene, Stage } from '../theater'
import { ALL, copy, mix, program, step } from '../theater/gl'
import { bench, tinted } from './bench'

/** How it moves in a second, how it bends, what draws the sound (a ring, a line, planets), and how many mirrors there are. */
interface Way { zoom: number; turn: number; swirl: number; bend: number; fine: number; ring: number; line: number; dots: number; fold: number }
const WAYS: Way[] = [
  { zoom: 0.75, turn: 0.1, swirl: 0.5, bend: 0.1, fine: 5, ring: 1, line: 0, dots: 0, fold: 0 },
  { zoom: 0.5, turn: -0.24, swirl: -1.1, bend: 0.05, fine: 9, ring: 0, line: 0, dots: 1, fold: 0 },
  { zoom: 0.95, turn: 0, swirl: 0, bend: 0.2, fine: 3.5, ring: 0, line: 1, dots: 0, fold: 1 },
  { zoom: 0.34, turn: 0.42, swirl: 1.7, bend: 0.14, fine: 6, ring: 0.7, line: 0, dots: 0.6, fold: 0 },
  { zoom: 1.2, turn: -0.12, swirl: 0.25, bend: 0.03, fine: 13, ring: 1, line: 0, dots: 0.5, fold: 1 },
  { zoom: 0.42, turn: 0.05, swirl: -0.35, bend: 0.32, fine: 4.5, ring: 0, line: 1, dots: 0.6, fold: 0 },
]
const NAMES = Object.keys(WAYS[0]) as (keyof Way)[]

const FLOW = `#version 300 es
precision highp float; uniform sampler2D was, wave, pitch; uniform vec2 size; uniform float time, dt, zoom, turn, swirl, bend, fine, ring, line, dots, bass, beat, keep; uniform vec3 low, high, peak; out vec4 frag;
float heard(float a) { return (texelFetch(wave, ivec2(clamp(a, 0., 1.) * 1023., 0), 0).r + texelFetch(wave, ivec2(clamp(a, 0., 1.) * 1023. + 1., 0), 0).g) * .5; }
void main() {
  float s = min(size.x, size.y); vec2 p = (gl_FragCoord.xy - size * .5) / s, eye = .07 * vec2(sin(time * .31), cos(time * .23)), q = p - eye; float r = length(q);
  // Where this spot was a moment ago.
  float a = -(turn + swirl * (.45 - r)) * dt; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * exp(-(zoom + bass * .55) * dt);
  q += bend * .7 * dt * vec2(sin(p.y * fine + time * 1.1) + .5 * sin(p.y * fine * 2.3 - time * .7), cos(p.x * fine - time * .9) + .5 * cos(p.x * fine * 1.9 + time * .6));
  vec2 uv = (q + eye) * s / size + .5; vec3 c = texture(was, uv).rgb * keep; c = max(c - dt * .012, 0.); c *= step(abs(uv.x - .5), .5) * step(abs(uv.y - .5), .5);
  // What's playing now.
  float px = 1. / s, wide = max(.0026, 1.3 * px), an = atan(p.x - eye.x, p.y - eye.y) / 6.2831853 + .5, seam = smoothstep(0., .08, an) * smoothstep(1., .92, an); float R = .11 + .05 * bass; vec3 tint = mix(low * 1.3, high, .5 + .5 * sin(time * .5 + an * 6.2831853)), add = vec3(0);
  float d = abs(r - R - heard(an) * .075 * seam); add += tint * ring * exp(-d * d / (wide * wide));
  vec2 l = mat2(cos(time * .2), sin(time * .2), -sin(time * .2), cos(time * .2)) * (p - eye); d = abs(l.y - heard(l.x * 1.1 + .5) * .16); add += mix(low * 1.3, high, .5 + .5 * sin(time * .4 + l.x * 5.)) * line * exp(-d * d / (wide * wide * 1.4)) * smoothstep(.46, .3, abs(l.x));
  for (int i = 0; i < 12; i++) { float k = float(i), v = texelFetch(pitch, ivec2(i * 3 + 1, 0), 0).r, w = time * (.9 - k * .05) * (mod(k, 2.) * 2. - 1.) + k * 2.4, z = .06 + k * .027; vec2 o = eye + z * vec2(cos(w), sin(w)); float g = (.004 + .012 * v); d = length(p - o); add += mix(low * 1.4, high, k / 11.) * dots * v * v * exp(-d * d / (g * g)) * .8; }
  add += peak * .22 * beat * ring * exp(-pow((r - R * .55) / .006, 2.));
  frag = vec4(min(c + add * dt * 15., vec3(6)), 1);
}`
const SHOW = `#version 300 es
precision highp float; uniform sampler2D was; uniform vec2 size; uniform float fold, time; uniform vec3 back; out vec4 frag;
void main() {
  float s = min(size.x, size.y); vec2 p = (gl_FragCoord.xy - size * .5) / s; vec3 c = texture(was, gl_FragCoord.xy / size).rgb;
  if (fold > .001) { float n = 6.2831853 / 6., a = atan(p.y, p.x) + time * .05, r = length(p); a = abs(mod(a, n) - n * .5); vec2 q = r * vec2(cos(a), sin(a)); q = mat2(cos(time * .07), sin(time * .07), -sin(time * .07), cos(time * .07)) * q; vec2 uv = q * s / size + .5; uv = 1. - abs(1. - abs(uv)); c = mix(c, texture(was, uv).rgb * 1.1, fold); }
  c = c / (1. + max(c.r, max(c.g, c.b)) * .22); c *= 1. - .3 * smoothstep(.5, 1.1, length(p));
  frag = vec4(back + c, 1);
}`

export function tunnel(box: HTMLElement, stage: Stage): Scene {
  // It's soft anyway, so it needn't be drawn as finely.
  const b = bench(box, stage, 1920 * 1080), { gl } = b, flow = program(gl, ALL, FLOW), show = program(gl, ALL, SHOW), fb = gl.createFramebuffer()
  let pics: WebGLTexture[] = [], w = 0, h = 0, k = Math.floor(Math.random() * WAYS.length), at = 0, bass = 0
  const now: Way = { ...WAYS[k] }
  const next = () => { k = (k + 1 + Math.floor(Math.random() * (WAYS.length - 1))) % WAYS.length; at = 0; stage.wake() }
  const screens = () => {
    const old = pics, ow = w, oh = h, s = Math.min(1, 1280 / b.cv.width); w = Math.max(2, Math.round(b.cv.width * s)); h = Math.max(2, Math.round(b.cv.height * s))
    gl.activeTexture(gl.TEXTURE3); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(0, 0, 0, 1)
    pics = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR); for (const x of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, x, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clear(gl.COLOR_BUFFER_BIT); return t })
    // It goes on from what there was.
    if (old[0]) copy(gl, old[0], ow, oh, pics[0], w, h)
    for (const t of old) gl.deleteTexture(t)
  }
  /** How much less there is of each in very fast music, where all that light streaming by would flash. */
  const SLOWER = { zoom: 0.55, turn: 0.4, swirl: 0.4, bend: 0, fine: 0, ring: 0.35, line: 0.35, dots: 0.35 }
  return {
    draw(m, dt) {
      if (b.begin(40, dt, m.calm) || !pics.length) screens()
      at += dt; if (at > 24 || (at > 8 && m.hit > 0.85)) next()
      for (const n of NAMES) now[n] = mix(now[n], WAYS[k][n], step(dt, 0.9))
      const l = b.sound.bands; bass = mix(bass, (l[0] + l[2] + l[4] + l[6] + l[8]) / 5 || 0, step(dt, 16))
      const { ink } = b
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pics[0])
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pics[1], 0); gl.viewport(0, 0, w, h)
      flow.use().int('was', 3).int('wave', 2).int('pitch', 1).num('size', w, h).num('time', m.time).num('dt', dt).num('bass', bass).num('beat', m.beat).num('keep', Math.exp(-dt * 0.95)).num('low', ...ink.low).num('high', ...ink.high).num('peak', ...ink.peak)
      for (const n of ['zoom', 'turn', 'swirl', 'bend', 'fine', 'ring', 'line', 'dots'] as const) flow.num(n, now[n] * (1 - SLOWER[n] * m.calm))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      pics.reverse()
      b.paint()
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pics[0])
      show.use().int('was', 3).num('size', b.cv.width, b.cv.height).num('fold', now.fold).num('time', m.time).num('back', ...ink.back)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      b.end(0.6)
    },
    fresh: (what) => b.fresh(what),
    menu: () => [{ say: 'Change shape', run: next }, tinted(() => { setPrefs({ visCover: !store.prefs.visCover }); b.fresh('skin'); stage.wake() })],
    off: b.off, every: b.every,
  }
}
