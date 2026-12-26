// Scope: the sound itself, drawn by a beam of light on a screen that glows for a moment after. Either as waves, left over right, or left
// against right, the way an oscilloscope does it: what both sides share goes up and down, and what they don't goes across.
import { setPrefs, store } from '../store'
import type { Scene, Stage } from '../theater'
import { ALL, mix, program, step } from '../theater/gl'
import { bench, tinted } from './bench'
import { WAVE } from './sound'

const BEAM = `#version 300 es
precision highp float; uniform sampler2D wave; uniform vec2 size; uniform float mode, part, split, from, span, sigma; out vec2 at; flat out float len; flat out vec2 ink;
vec2 spot(int i) {
  if (mode > .5) { vec2 v = texelFetch(wave, ivec2(i, 0), 0).rg; return size * .5 + vec2(v.r - v.g, v.r + v.g) * .7071 * min(size.x, size.y) * .43; }
  vec2 v = texelFetch(wave, ivec2(i + int(from), 0), 0).rg; float y = mix((v.r + v.g) * .5, part < .5 ? v.r : v.g, split), mid = .5 + (part < .5 ? .22 : -.22) * split;
  return vec2(float(i) / (span - 1.) * size.x, size.y * (mid + y * mix(.38, .2, split)));
}
void main() {
  vec2 a = spot(gl_InstanceID), b = spot(gl_InstanceID + 1), d = b - a; len = length(d); vec2 u = len > 1e-3 ? d / len : vec2(1, 0), n = vec2(-u.y, u.x); float w = sigma * 3.;
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = vec2(mix(-w, len + w, k.x), mix(-w, w, k.y));
  ink = mode > .5 ? vec2(1, 0) : part < .5 ? vec2(1, 0) : vec2(0, 1);
  gl_Position = vec4((a + u * at.x + n * at.y) / size * 2. - 1., 0, 1);
}`
// The light a moving dot leaves behind: the faster it goes, the less there is of it.
const LIGHT = `#version 300 es
precision highp float; uniform float sigma, power; in vec2 at; flat in float len; flat in vec2 ink; out vec4 frag;
float erf(float x) { float s = sign(x), a = abs(x); x = 1. + (.278393 + (.230389 + .078108 * a * a) * a) * a; x *= x; return s - s / (x * x); }
void main() { float k = 1.4142 * sigma, l = max(len, .05), along = (erf(at.x / k) - erf((at.x - l) / k)) * .5 * sigma / l; frag = vec4(ink * along * exp(-at.y * at.y / (2. * sigma * sigma)) * power, 0, 1); }`
const FADE = `#version 300 es
precision highp float; out vec4 frag; void main() { frag = vec4(0); }`
const SHOW = `#version 300 es
precision highp float; uniform sampler2D glow; uniform vec2 size; uniform float dpr, mode, split; uniform vec3 back, low, beam, hot, line; out vec4 frag;
float grid(float v, float every) { return smoothstep(1.1, .1, abs(fract(v / every + .5) - .5) * every / dpr); }
void main() {
  vec2 p = gl_FragCoord.xy, q = p - size * .5; float every = min(size.x, size.y) / 8.; vec2 e = texelFetch(glow, ivec2(p), 0).rg; vec3 c = back;
  c += low * .05 * exp(-dot(q, q) / (size.y * size.y * .3));
  c += line * .1 * max(grid(q.x, every), grid(q.y, every)) + line * .3 * (mode > .5 ? smoothstep(1.3, .2, min(abs(q.x + q.y), abs(q.x - q.y)) * .7071 / dpr) * .5 : 0.);
  // Ticks along the middle.
  c += line * .35 * grid(q.x, every / 5.) * step(abs(q.y), 3. * dpr) + line * .35 * grid(q.y, every / 5.) * step(abs(q.x), 3. * dpr);
  c += beam * e.r + mix(beam, low * 2.4, .65) * e.g; float s = e.r + e.g; c += hot * s * s * .1; frag = vec4(min(c, vec3(24)), 1);
}`

export function scope(box: HTMLElement, stage: Stage): Scene {
  const b = bench(box, stage), { gl } = b, beam = program(gl, BEAM, LIGHT), fade = program(gl, ALL, FADE), show = program(gl, ALL, SHOW), fb = gl.createFramebuffer()
  let tex: WebGLTexture | null = null, split = 0, w = 0, was = false
  const screen = () => {
    gl.deleteTexture(tex); w = b.cv.width
    tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, b.cv.width, b.cv.height)
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
  }
  /** Where to start, so a steady note stands still: where the wave goes up through the middle, before its highest point. */
  const steady = (v: Float32Array, room: number) => {
    let low = 0, best = 0, high = 0, up = 0
    for (let i = 1, had = 0; i < room; i++) { low += ((v[i * 2] + v[i * 2 + 1]) / 2 - low) * 0.08; if (had <= 0 && low > 0) up = i; if (low > high) { high = low; best = up } had = low }
    return best
  }
  return {
    draw(m, dt) {
      const sized = b.begin(32, dt, m.calm), stereo = store.prefs.visStereo, v = b.sound.wave
      if (sized || !tex || w !== b.cv.width) screen()
      let apart = 0; for (let i = 0; i < v.length; i += 8) apart += Math.abs(v[i] - v[i + 1])
      split = mix(split, apart / (WAVE / 4) > 0.012 ? 1 : 0, step(dt, 3))
      const kept = Math.exp(-dt * (stereo ? 13 : 34 - 20 * m.calm)), dpr = b.cv.width / b.W, span = 1100, from = steady(v, WAVE - span - 1), sigma = Math.max(0.75, dpr * (b.H > 700 ? 1.5 : 1.05)), size = [b.cv.width, b.cv.height]
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, size[0], size[1])
      // What was there fades, all at once when it's changed over.
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, stereo === was ? kept : 0); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); was = stereo
      fade.use(); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.blendFunc(gl.ONE, gl.ONE)
      // What fades is what's added, so it's as bright however many pictures there are in a second.
      beam.use().int('wave', 2).num('size', size[0], size[1]).num('mode', stereo ? 1 : 0).num('split', split).num('from', from).num('span', span).num('sigma', sigma).num('power', (1 - kept) * 3.8 * (1 - 0.4 * m.calm))
      for (const part of stereo || split < 0.01 ? [0] : [0, 1]) { beam.num('part', part); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stereo ? WAVE - 1 : span - 1) }
      b.paint(); const { ink } = b
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex)
      show.use().int('glow', 3).num('size', size[0], size[1]).num('dpr', dpr).num('mode', stereo ? 1 : 0).num('back', ...ink.back).num('low', ...ink.low).num('beam', ...ink.beam).num('hot', ...ink.peak).num('line', ...ink.line)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      b.end(1)
    },
    fresh: (what) => b.fresh(what),
    menu: () => [{ say: 'Waves', on: !store.prefs.visStereo, run: () => { setPrefs({ visStereo: false }); stage.wake() } }, { say: 'Left against right', on: store.prefs.visStereo, run: () => { setPrefs({ visStereo: true }); stage.wake() } }, tinted(() => { setPrefs({ visCover: !store.prefs.visCover }); b.fresh('skin'); stage.wake() })],
    off: b.off, every: b.every,
  }
}
