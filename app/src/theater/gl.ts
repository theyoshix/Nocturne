// What the Theater's pictures have in common: a canvas that the graphics card draws, colors it can use, covers for it to look things up in, and
// a sharpness that goes down before the graphics card has to work for it.
import { ink, type Token } from '../theme'
import { beam, FILM, type Beam } from './hdr'

/** One triangle that covers everything. */
export const ALL = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID << 1 & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }`

export type Gl = WebGL2RenderingContext
/** `lost` is called if the graphics card lets go of the picture, as it does when its driver's updated, but not when we do so ourselves. */
export function surface(box: HTMLElement, lost: () => void, wake: () => void, more: WebGLContextAttributes = {}): [HTMLCanvasElement, Gl, Beam] {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, ...more })
  if (!gl) throw Error('it needs WebGL, which is off')
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (cv.isConnected) lost() }, { once: true })
  box.append(cv)
  return [cv, gl, beam(cv, gl, wake)]
}
/** Copies one picture over another, whatever their sizes. */
export function copy(gl: Gl, from: WebGLTexture, fw: number, fh: number, to: WebGLTexture, w: number, h: number) {
  const a = gl.createFramebuffer(), b = gl.createFramebuffer()
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, 0)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0)
  gl.blitFramebuffer(0, 0, fw, fh, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(a); gl.deleteFramebuffer(b)
}
/** Lets go of everything at once, and not only when the browser gets around to it. */
export const free = (cv: HTMLCanvasElement, gl: Gl) => { cv.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext() }

export interface Prog { p: WebGLProgram; use(): Prog; int(name: string, v: number): Prog; num(name: string, ...v: number[]): Prog; /** Several at once: numbers in `size`s. */ list(name: string, size: 1 | 2 | 3 | 4, v: ArrayLike<number>): Prog; mat(name: string, v: Float32Array): Prog }
export function program(gl: Gl, vert: string, frag: string): Prog {
  const p = gl.createProgram(), at = new Map<string, WebGLUniformLocation | null>(), where = (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)! }
  for (const [kind, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const s = gl.createShader(kind)!
    gl.shaderSource(s, text); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(s) ?? 'the graphics card turned it down')
    gl.attachShader(p, s); gl.deleteShader(s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p) ?? 'the graphics card turned it down')
  const me: Prog = {
    p, use() { gl.useProgram(p); return me }, int(n, v) { gl.uniform1i(where(n), v); return me }, mat(n, v) { if (v.length === 9) gl.uniformMatrix3fv(where(n), false, v); else gl.uniformMatrix4fv(where(n), false, v); return me },
    num(n, ...v) { const u = where(n); if (v.length === 1) gl.uniform1f(u, v[0]); else if (v.length === 2) gl.uniform2f(u, v[0], v[1]); else if (v.length === 3) gl.uniform3f(u, v[0], v[1], v[2]); else gl.uniform4f(u, v[0], v[1], v[2], v[3]); return me },
    list(n, size, v) { const u = where(n), f = v instanceof Float32Array ? v : new Float32Array(v); if (size === 1) gl.uniform1fv(u, f); else if (size === 2) gl.uniform2fv(u, f); else if (size === 3) gl.uniform3fv(u, f); else gl.uniform4fv(u, f); return me },
  }
  return me
}

export type Rgb = [number, number, number]
const read = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!, seen = new Map<string, Rgb>()
/** Any color a style can have, as the light it stands for: three numbers from 0 to 1, where twice as much is twice as bright. */
export function light(color: string): Rgb {
  let c = seen.get(color)
  if (!c) {
    read.clearRect(0, 0, 1, 1); read.fillStyle = color; read.fillRect(0, 0, 1, 1)
    const [r, g, b] = read.getImageData(0, 0, 1, 1).data
    c = [r, g, b].map((v) => (v / 255) ** 2.2) as Rgb
    if (seen.size > 400) seen.clear()
    seen.set(color, c)
  }
  return c
}
export const token = (t: Token) => light(ink(t))
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** How much of the way to go in `dt` seconds, however many pictures that is. */
export const step = (dt: number, speed: number) => 1 - Math.exp(-dt * speed)
/** The album's own color, made bright enough to light something with. */
export function lamp(palette: readonly string[]): Rgb {
  const l = palette.map(light), far = (c: Rgb) => Math.max(...c) - Math.min(...c), c = l.reduce((a, b) => (far(b) > far(a) * 1.4 ? b : a), l[0] ?? token('stage-lit')), top = Math.max(...c, 0.02)
  return c.map((v) => 0.04 + (0.96 * v) / top) as Rgb
}

export type V3 = [number, number, number]
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
/** Somewhere to look from. `wide` is how much taller a thing at one unit away can be, from the middle to the top. `drop` slides the picture down, as a part of its height. */
export function camera(eye: V3, at: V3, wide: number, aspect: number, drop = 0) {
  const f = unit(minus(at, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), near = 0.1, far = 60, a = -(far + near) / (far - near), b = (-2 * far * near) / (far - near), kx = 1 / (wide * aspect), ky = 1 / wide
  // Columns, one after the other.
  const m = new Float32Array([r[0] * kx, u[0] * ky + f[0] * -drop, -f[0] * a, f[0], r[1] * kx, u[1] * ky + f[1] * -drop, -f[1] * a, f[1], r[2] * kx, u[2] * ky + f[2] * -drop, -f[2] * a, f[2], -dot(r, eye) * kx, -dot(u, eye) * ky + dot(f, eye) * drop, dot(f, eye) * a + b, -dot(f, eye)])
  return {
    m, eye,
    /** Where on the floor a place in the picture is, -1 to 1 each way, or nothing if it's in the air. */
    floor(x: number, y: number): [number, number] | null { const dx = x * wide * aspect, dy = (y + drop) * wide, d: V3 = [f[0] + r[0] * dx + u[0] * dy, f[1] + r[1] * dx + u[1] * dy, f[2] + r[2] * dx + u[2] * dy]; if (d[1] > -1e-4) return null; const t = -eye[1] / d[1]; return [eye[0] + d[0] * t, eye[2] + d[2] * t] },
  }
}

const PRINT = `#version 300 es
precision highp float; uniform sampler2D pic; uniform float glow, off; uniform vec2 px; out vec4 frag;${FILM}
// A picture that's been made small, enlarged again without its squares showing.
vec3 soft(vec2 uv, float lod) {
  vec2 s = vec2(textureSize(pic, int(lod))), p = uv * s - .5, f = fract(p); p -= f;
  vec2 f2 = f * f, f3 = f2 * f, w0 = (1. - f) * (1. - f) * (1. - f), w1 = 4. - 6. * f2 + 3. * f3, w3 = f3, w2 = 6. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (p - .5 + w1 / g0) / s, b = (p + 1.5 + w3 / g1) / s;
  return (g0.y * (g0.x * textureLod(pic, a, lod).rgb + g1.x * textureLod(pic, vec2(b.x, a.y), lod).rgb) + g1.y * (g0.x * textureLod(pic, vec2(a.x, b.y), lod).rgb + g1.x * textureLod(pic, b, lod).rgb)) / 36.;
}
void main() {
  vec2 uv = gl_FragCoord.xy * px; vec3 c = texelFetch(pic, ivec2(gl_FragCoord.xy), 0).rgb;
  c += max(vec3(0), soft(uv, 2.) * .3 + soft(uv, 3.) * .26 + soft(uv, 4.) * .2 + soft(uv, 5.) * .15 + soft(uv, 6.) * .12) * glow;
  // For OLED screens: what's almost black is, so those pixels are off.
  c *= mix(1., smoothstep(.0035, .014, max(c.r, max(c.g, c.b))), off);
  float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); frag = vec4(film(c, 1.04) + (n - .5) / 255. * step(1e-5, c), 1);
}`
/** Somewhere to draw light that's brighter than a screen can show. What's too bright spills over onto what's around it. */
export function darkroom(gl: Gl) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('the graphics card can’t draw into this kind of picture')
  const print = program(gl, ALL, PRINT), fb = gl.createFramebuffer(), out = gl.createFramebuffer(), bare = gl.createVertexArray()
  let w = 0, h = 0, tex: WebGLTexture | null = null, rb: WebGLRenderbuffer | null = null, deep: WebGLRenderbuffer | null = null
  return {
    /** From here on, everything's drawn in there. */
    open(W: number, H: number) {
      if (W !== w || H !== h) {
        w = W; h = H
        gl.deleteTexture(tex); gl.deleteRenderbuffer(rb); gl.deleteRenderbuffer(deep)
        const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number)
        tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA16F, w, h)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const x of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, x, gl.CLAMP_TO_EDGE)
        gl.bindFramebuffer(gl.FRAMEBUFFER, out); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
        rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb)
        deep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, deep); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT)
    },
    /** Puts what's been drawn on the screen. */
    develop(glow: number, peak: number, off = 0) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D)
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(bare)
      print.use().int('pic', 7).num('glow', glow).num('off', off).num('peak', peak).num('px', 1 / w, 1 / h); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindTexture(gl.TEXTURE_2D, null)
    },
  }
}

const LAYERS = 16
/** Covers, as layers of one picture. The one that's gone unused the longest makes room for the next. */
export function covers(gl: Gl, size: 256 | 512, fresh: () => void) {
  const tex = gl.createTexture(), slots = Array.from({ length: LAYERS }, () => ({ src: '', used: 0 })), cv = new OffscreenCanvas(size, size), c = cv.getContext('2d')!
  let tick = 0, dead = false
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex)
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) + 1, gl.RGBA8, size, size, LAYERS)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE)
  const put = (k: number) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D_ARRAY) }
  return {
    bind(unit: number) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex) },
    /** Which layer it's on. Until the picture's there, that's one flat color. */
    layer(src: string, color: string): number {
      let s = slots.find((x) => x.src === src)
      if (!s) {
        s = slots.reduce((a, b) => (b.used < a.used ? b : a))
        const mine = s, k = slots.indexOf(s)
        s.src = src
        c.fillStyle = color; c.fillRect(0, 0, size, size); put(k)
        if (src) {
          const img = new Image()
          // Without asking for it this way, the graphics card may not have it.
          img.crossOrigin = 'anonymous'
          img.onload = () => { if (dead || mine.src !== src) return; c.drawImage(img, 0, 0, size, size); put(k); fresh() }
          img.src = src
        }
      }
      s.used = ++tick
      return slots.indexOf(s)
    },
    off() { dead = true },
  }
}

/** How many pixels to draw. It starts modest, looks at how long the graphics card takes for a picture, and stays where that's a few thousandths of a second. */
/** Is there no graphics card behind this? Then the processor draws every dot, and all of its cores are busy with it. */
export const cardless = (gl: Gl) => /basic render|swiftshader|llvmpipe|software/i.test(String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)))
export function sharp(gl: Gl, most: number) {
  const t = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  let k = cardless(gl) ? 0.25 : 0.75, q: WebGLQuery | null = null, going = false, took: number[] = [], waits = 0
  return {
    /** Fits the canvas to its box, and says whether that changed it. */
    fit(cv: HTMLCanvasElement, W: number, H: number): boolean {
      const dpr = Math.min(devicePixelRatio, Math.sqrt(most / Math.max(1, W * H))) * k, w = Math.max(2, Math.round((W * dpr) / 8) * 8), h = Math.max(2, Math.round((H * w) / W))
      if (cv.width === w && cv.height === h) return false
      cv.width = w; cv.height = h; Object.assign(cv.style, { width: `${W}px`, height: `${H}px` })
      return true
    },
    begin() { if (t && !q) { q = gl.createQuery(); gl.beginQuery(t.TIME_ELAPSED_EXT, q!); going = true } },
    end() {
      if (!t) return
      if (going) { gl.endQuery(t.TIME_ELAPSED_EXT); going = false; waits = 0; return }
      if (!q || (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && ++waits < 120)) return
      if (waits < 120 && !gl.getParameter(t.GPU_DISJOINT_EXT)) took.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6)
      gl.deleteQuery(q); q = null
      if (took.length < 12) return
      const ms = took.sort((a, b) => a - b)[6]
      took = []
      if (ms > 5 && k > 0.4) k = Math.max(0.4, k * Math.max(0.6, Math.sqrt(4 / ms))); else if (ms < 2.4 && k < 1) k = Math.min(1, k * 1.2)
      this.ms = ms
    },
    ms: 0, get k() { return k },
  }
}
