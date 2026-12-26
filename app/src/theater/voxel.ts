// Voxel: the cover, rebuilt from 4,096 columns of light standing on a projector. Bright parts of it stand taller, low sounds move the middle and
// high ones the edges, and every beat runs outwards through it. The song itself lies along the front, and a click on it goes there. Dragging turns it.
import { clamp, follow } from '../dom'
import { cover } from '../library'
import { player, shapeOf, wantShapes } from '../player'
import { ALL, camera, covers, darkroom, free, lamp, mix, program, sharp, step, surface, token, type Rgb } from './gl'
import type { Scene, Stage } from '.'

const N = 64, BARS = 170, /** The song's line: how far around the front it goes, and how far out it lies. */ ARC = 2.05, NEAR = 1.62, FAR = 1.98

const HEAD = `#version 300 es
precision highp float; precision highp sampler2DArray;`
const COLUMNS = `${HEAD}
uniform mat4 eye; uniform float turn, spin, wave, punch, dim, hit, flip, bands[8]; uniform vec2 pic; uniform sampler2DArray art;
out vec3 ink; out vec2 q; out float up; flat out vec3 n;
void main() {
  int f = gl_VertexID / 6; vec2 c = vec2[6](vec2(0), vec2(1, 0), vec2(1), vec2(0), vec2(1), vec2(0, 1))[gl_VertexID % 6]; q = c;
  vec3 p = f == 0 ? vec3(c.x, 1, 1. - c.y) : f == 1 ? vec3(c.x, c.y, 1) : f == 2 ? vec3(1. - c.x, c.y, 0) : f == 3 ? vec3(1, c.y, 1. - c.x) : vec3(0, c.y, c.x);
  n = f == 0 ? vec3(0, 1, 0) : f == 1 ? vec3(0, 0, 1) : f == 2 ? vec3(0, 0, -1) : f == 3 ? vec3(1, 0, 0) : vec3(-1, 0, 0);
  vec2 g = vec2(gl_InstanceID % ${N}, gl_InstanceID / ${N}), uv = (g + .5) / ${N}., at = uv * 2. - 1.; float far = length(at) / 1.414;
  // Another song: the old cover sinks from the middle outwards, and the new one comes up behind it.
  float k = clamp((turn * 1.9 - far * .9) * 1.6, 0., 1.), on = k < .4 ? pow(1. - k / .4, 2.) : 1. - pow(1. - (k - .4) / .6, 3.);
  ink = pow(textureLod(art, vec3(uv, k < .4 ? pic.x : pic.y), 3.).rgb, vec3(2.2));
  float bright = pow(dot(ink, vec3(.3, .59, .11)), .5), b = far * 7., v = mix(bands[int(b)], bands[min(7, int(b) + 1)], fract(b)), ring = exp(-pow((far * 1.35 - wave * 1.5) * 5.5, 2.)) * punch;
  float h = (.035 + (.1 + .74 * bright) * (.3 + .95 * v) * (1. - dim * .8) + ring * (.05 + .16 * bright) + hit * bright * .3) * on;
  up = p.y; p.y *= h * flip; p.xz = (g + .07 + p.xz * .86) / ${N}. * 2. - 1.;
  p.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * p.xz; n.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * n.xz;
  ink *= (1. + .55 * v + ring * 1.3 + hit * .9) * (1. - dim * .72) * (.25 + .75 * on) * (flip < 0. ? .42 * exp(p.y * 4.) : 1.);
  gl_Position = eye * vec4(p, 1);
}`
const LIT = `${HEAD}
in vec3 ink; in vec2 q; in float up; flat in vec3 n; out vec4 frag;
void main() {
  // Along an edge it can be asked about a spot just outside the column, where there's no such thing as a power of \`up\`.
  float h = clamp(up, 0., 1.); vec2 e = max(vec2(0), min(q, 1. - q)) / max(fwidth(q), 1e-4); float line = 1. - smoothstep(.0, 1.6, min(e.x, e.y));
  // They shine at the top and go dark towards their feet.
  float s = n.y > .5 ? 1. + line * .35 : (.035 + .6 * pow(h, 2.2) + line * .12 * h) * (.62 + .38 * max(0., n.z)) + .8 * smoothstep(.93, 1., h);
  frag = vec4(ink * s, 1);
}`
const GROUND = `${HEAD}
uniform mat4 eye; out vec2 at; void main() { at = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 5.; gl_Position = eye * vec4(at.x, 0, at.y, 1); }`
const PLATE = `${HEAD}
in vec2 at; uniform vec3 stage, lit, spark, glow; uniform float here, spin, bass, dim, hit, over, bands[8]; uniform sampler2D shape; uniform int known; out vec4 frag;
float hoop(float r, float to, float w) { float d = abs(r - to) / max(w, fwidth(r) * .8); return exp(-d * d); }
void main() {
  float r = length(at), a = atan(at.x, at.y); vec2 s = abs(mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * at) - 1.; float out_ = length(max(s, 0.));
  vec3 c = glow * (.3 * exp(-out_ * 5.) + .1 * exp(-out_ * 1.3)) * (.55 + .7 * bass + hit) * (1. - dim * .8);
  c += lit * (.5 * hoop(r, 1.53, .004) + .06 * hoop(r, 1.53, .03) + .3 * hoop(r, 2.12, .003) + .16 * hoop(r, 2.6, .003)) * (1. - dim * .6);
  float mark = step(.92, fract(a * 180. / 6.28318 + .04)); c += lit * .22 * mark * smoothstep(2.12, 2.14, r) * smoothstep(2.19, 2.17, r);
  // The song, from left to right along the front.
  float u = a / ${ARC.toFixed(2)} * .5 + .5;
  if (u > 0. && u < 1.) {
    float i = floor(u * ${BARS}.), f = abs(fract(u * ${BARS}.) - .5), w = fwidth(u * ${BARS}.), v = known > 0 ? texture(shape, vec2((i + .5) / ${BARS}., .5)).r : bands[int(abs((i + .5) / ${BARS}. * 2. - 1.) * 7.99)] * .8, done = known > 0 ? step(u, here) : .55;
    float len = .03 + v * ${(FAR - NEAR).toFixed(2)}, bar = smoothstep(.36 + w, .36 - w, f) * smoothstep(${NEAR}, ${NEAR} + .008, r) * smoothstep(${NEAR} + len, ${NEAR} + len - .01, r);
    c += lit * bar * (mix(.13, .95, done) + .25 * over) * (1. - dim * .45);
    if (known > 0) { float d = abs(u - here) * ${(ARC * 2).toFixed(2)} * r; c += spark * step(${NEAR} - .06, r) * step(r, ${FAR} + .1) * (1.6 * smoothstep(.012, .004, d) + .3 * exp(-d * 26.)); }
  }
  // Polished, so what stands on it shows in it, and gone before it ends.
  frag = vec4(stage + c, mix(.56, .9, smoothstep(1.2, 2.2, r)) * smoothstep(4.4, 2., r));
}`
const AIR = `${HEAD}
uniform vec3 stage, glow; uniform vec2 res, mid; uniform float bass, dim, hit; out vec4 frag;
void main() { vec2 p = (gl_FragCoord.xy / res - mid) * vec2(res.x / res.y, 1); float d = length(p * vec2(.8, 1.25)); frag = vec4(stage + glow * (.05 * exp(-d * d * 5.) + .025 * exp(-d * 1.8)) * (.7 + .6 * bass + hit * 1.4) * (1. - dim * .85), 1); }`

export function voxel(box: HTMLElement, { wake, lost }: Stage): Scene {
  const [cv, gl, hdr] = surface(box, lost, wake), room = darkroom(gl), art = covers(gl, 512, wake), fine = sharp(gl, 2560 * 1440)
  const columns = program(gl, COLUMNS, LIT), plate = program(gl, GROUND, PLATE), air = program(gl, ALL, AIR), bare = gl.createVertexArray(), shape = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shape)
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  gl.bindVertexArray(bare); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  columns.use().int('art', 0); plate.use().int('shape', 1)

  let W = 0, H = 0, cam = camera([0, 2, 3], [0, 0, 0], 0.4, 1), was = '', now = '', turn = 1, own = 0, held = false, since = 9, had: Uint8Array | undefined, over = 0, on = false
  let ink = { stage: token('stage'), lit: token('stage-lit'), spark: token('wave-head') }, glow: Rgb = [0, 0, 0], aim: Rgb = [0, 0, 0]
  const line = () => !player.live && !!player.track?.duration
  const me: Scene = {
    draw(m, dt) {
      if (!W || !now) return
      const t = player.track, s = player.mine && shapeOf(player.mine)
      turn = Math.min(1, turn + dt / 1.7); since = m.struck ? 0 : since + dt
      if (!held) own = mix(own, Math.round(own / (Math.PI * 2)) * Math.PI * 2, step(dt, 0.5))
      glow = glow.map((v, k) => mix(v, aim[k], step(dt, 2.5))) as Rgb; over = mix(over, on ? 1 : 0, step(dt, 12))
      if (s !== had) { had = s; if (s?.length) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shape); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, s.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, s); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4) } }
      const spin = own + Math.sin(m.time * 0.13) * 0.42 - 0.18, pic = [art.layer(was || now, ''), art.layer(now, t?.album.palette?.[0] ?? '')], lit = 1 - m.words * 0.35
      fine.fit(cv, W, H)
      const peak = hdr.open()
      art.bind(0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shape)
      fine.begin()
      room.open(cv.width, cv.height); gl.bindVertexArray(bare)
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
      air.use().num('stage', ...ink.stage).num('glow', ...glow).num('res', cv.width, cv.height).num('mid', 0.5, 0.44).num('bass', m.bass).num('dim', m.dim).num('hit', m.hit); gl.drawArrays(gl.TRIANGLES, 0, 3)
      const stand = (flip: number) => { columns.use().mat('eye', cam.m).num('turn', turn).num('spin', spin).num('wave', since).num('punch', m.pace && player.on ? Math.exp(-since * 1.6) * (0.4 + m.bass * 0.6) : 0).num('dim', Math.max(m.dim, m.words * 0.5)).num('hit', m.hit).num('flip', flip).list('bands', 1, m.bands).num('pic', pic[0], pic[1]); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, N * N) }
      gl.enable(gl.DEPTH_TEST); stand(-1); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND)
      plate.use().mat('eye', cam.m).num('stage', ...ink.stage).num('lit', ...ink.lit).num('spark', ...ink.spark).num('glow', ...glow).num('here', t?.duration ? player.t / t.duration : 0).num('spin', spin).num('bass', m.bass).num('dim', m.dim).num('hit', m.hit).num('over', over).list('bands', 1, m.bands).int('known', line() && s?.length ? 1 : 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); stand(1)
      room.develop(0.75 * lit, peak)
      fine.end(); hdr.show()
    },
    fresh(what) {
      if (what === 'skin') ink = { stage: token('stage'), lit: token('stage-lit'), spark: token('wave-head') }
      else if (what === 'size') {
        W = box.clientWidth; H = box.clientHeight
        // Further away in a tall window, so all of it still fits.
        const a = W / Math.max(1, H), far = Math.max(1, 1.45 / a)
        cam = camera([0, 1.95 * far, 3.5 * far], [0, 0.18, 0.1], 0.42, a, -0.06)
      } else {
        const a = player.track?.album, src = a?.cover ? cover(a, 640) : ' '
        if (player.mine) wantShapes('hall', [player.mine])
        aim = lamp(a?.palette ?? [])
        if (src === now) return
        was = now; now = src; turn = was ? 0 : 0.42
      }
    },
    off() { art.off(); wantShapes('hall', []); hdr.off(); free(cv, gl) },
  }
  /** How far into the song a place in the picture is, if it's on its line. */
  const place = (e: PointerEvent) => { const f = line() && cam.floor((e.offsetX / W) * 2 - 1, 1 - (e.offsetY / H) * 2); if (!f) return null; const r = Math.hypot(...f), u = Math.atan2(f[0], f[1]) / ARC / 2 + 0.5; return r > NEAR - 0.1 && r < FAR + 0.14 && u > -0.01 && u < 1.01 ? clamp(u, 0, 1) : null }
  cv.onpointermove = (e) => { const was = on; on = place(e) !== null; cv.classList.toggle('onto', on); if (was !== on) wake() }
  cv.onpointerleave = () => { on = false; wake() }
  cv.onpointerdown = (e) => {
    if (e.button) return
    const u = place(e), x = e.clientX, from = own
    if (u !== null) return player.seek(u * (player.track?.duration ?? 0))
    follow((v) => { held = true; own = from + (v.clientX - x) / 260; wake() }, () => { held = false })
  }
  return me
}
