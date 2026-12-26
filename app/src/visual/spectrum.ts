// Spectrum: how loud every pitch is, as columns of light with a floor under them, or as a ring around the cover. Peaks hang, and then they fall.
import { clamp } from '../dom'
import { cover } from '../library'
import { player } from '../player'
import { setPrefs, store } from '../store'
import type { Scene, Stage } from '../theater'
import { ALL, mix, program, step } from '../theater/gl'
import { bench, tinted } from './bench'

const DRAW = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2D pitch; uniform sampler2DArray art; uniform vec2 size; uniform float count, dpr, ring, beat, bass, layer, cells; uniform vec3 back, low, high, peak; out vec4 frag;
vec2 at(float i) { return texelFetch(pitch, ivec2(clamp(i, 0., count - 1.), 0), 0).rg; }
// One column: x across it from 0 to 1, y up it, where 1 is as loud as it gets. wide and tall are its size in pixels.
vec3 column(float i, float x, float y, float wide, float tall) {
  vec2 v = at(i); float gap = max(.14, 1.2 * dpr / wide), side = smoothstep(gap * .5, gap * .5 + 1.2 / wide, x) * smoothstep(gap * .5, gap * .5 + 1.2 / wide, 1. - x);
  float c = y * cells, f = fract(c), cut = smoothstep(.0, .12, f) * smoothstep(.0, .12, .8 - f), own = (floor(c) + .5) / cells;
  float on = smoothstep(own - .5 / cells, own + .2 / cells, v.r), tip = exp(-max(0., v.r - own) * 7.), top = step(abs(own - max(v.g, .5 / cells)), .5 / cells);
  vec3 col = mix(low, high, smoothstep(0., .85, own * .55 + v.r * .45));
  return side * cut * (col * (.006 + on * (.32 + 1.5 * tip * v.r)) + peak * top * (.25 + v.g * .8)) * step(0., y) * step(y, 1.);
}
void main() {
  vec2 p = gl_FragCoord.xy; vec3 c = back;
  if (ring < .5) {
    float edge = max(size.x * .035, 10. * dpr), base = size.y * .2, tall = size.y * .7, wide = (size.x - edge * 2.) / count, x = (p.x - edge) / wide, y = (p.y - base) / tall, i = floor(x);
    c += (low * .1 + high * .025) * exp(-abs(y) * 5.) * (.25 + bass);
    if (x > 0. && x < count) { if (y >= 0.) c += column(i, fract(x), y, wide, tall); else { float q = -y * 1.9 - .012; c += column(i, fract(x), q, wide, tall) * .3 * exp(-q * 4.5); } }
    c += high * .5 * exp(-abs(p.y - base + 1.5 * dpr) / dpr) * (.25 + bass * .75);
  } else {
    vec2 q = p - size * .5; float s = min(size.x, size.y), r = length(q), R = s * (.2 + .008 * beat), tall = s * .27, a = abs(atan(q.x, -q.y)) / 3.14159265, x = a * count, y = (r - R - s * .014) / tall, wide = 3.14159265 * r / count;
    c += (low * .16 + high * .03) * exp(-max(0., r - R) / (s * .16)) * (.25 + bass) * step(R, r);
    if (y > -.01) c += column(floor(x), fract(x), y, wide, tall);
    float disc = smoothstep(R + dpr, R - dpr, r); vec2 uv = vec2(q.x, -q.y) / (2. * R) + .5;
    c = mix(c, pow(texture(art, vec3(uv, layer)).rgb, vec3(2.2)) * .8, disc);
    c += high * exp(-abs(r - R) / (1.4 * dpr)) * (.5 + bass);
  }
  frag = vec4(c, 1);
}`

export function spectrum(box: HTMLElement, stage: Stage): Scene {
  const b = bench(box, stage), { gl } = b, draw = program(gl, ALL, DRAW)
  let bass = 0, layer = 0
  const look = () => { const t = player.track; layer = t ? b.art.layer(cover(t.album, 640), t.album.palette[0]) : b.art.layer('', 'transparent') }
  return {
    draw(m, dt) {
      const ring = store.prefs.visRing, count = ring ? clamp(Math.round(Math.min(b.W, b.H) / 6), 40, 128) : clamp(Math.round(b.W / 13), 20, 160)
      b.begin(count, dt, m.calm)
      const dpr = b.cv.width / b.W, l = b.sound.bands, n = Math.max(1, Math.round(count * 0.18))
      let low = 0; for (let i = 0; i < n; i++) low += l[i * 2] / n
      bass = mix(bass, low, step(dt, 14))
      b.paint(); b.art.bind(0)
      const tall = (ring ? Math.min(b.W, b.H) * 0.27 : b.H * 0.7), { ink } = b
      draw.use().int('art', 0).int('pitch', 1).num('size', b.cv.width, b.cv.height).num('count', count).num('dpr', dpr).num('ring', ring ? 1 : 0).num('beat', m.beat).num('bass', bass).num('layer', layer).num('cells', clamp(Math.round(tall / 7), 12, 90))
        .num('back', ...ink.back).num('low', ...ink.low).num('high', ...ink.high).num('peak', ...ink.peak)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      b.end(0.85)
    },
    fresh(what) { b.fresh(what); if (what === 'song') look() },
    menu: () => [{ say: 'Bars', on: !store.prefs.visRing, run: () => { setPrefs({ visRing: false }); stage.wake() } }, { say: 'Ring', on: store.prefs.visRing, run: () => { setPrefs({ visRing: true }); stage.wake() } }, tinted(() => { setPrefs({ visCover: !store.prefs.visCover }); b.fresh('skin'); stage.wake() })],
    off: b.off, every: b.every,
  }
}
