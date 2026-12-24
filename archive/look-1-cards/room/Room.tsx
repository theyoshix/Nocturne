// The room behind the board: black at rest. A lit, open or playing album
// fills it with drifting colour from its cover, and the music moves it: bass
// swells the fog and the light around the card, treble sets off sparkles, and
// the spectrum rises as an aurora from the floor.
import { useEffect, useRef } from 'react'
import { BANDS, levels, onFrame } from '@/audio/engine'
import { hexRgb } from '@/lib/palette'
import { albumById, paletteOf, useStill, useStore } from '@/store'

const VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uScale, uTime, uLevel, uBass, uTreble;
uniform vec4 uBox;
uniform vec3 uA, uB, uC;
uniform float uBands[${BANDS}];
out vec4 colour;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
float band(float x) {
  float f = clamp(x, 0.0, 1.0) * ${BANDS - 1}.0;
  int i = int(f);
  return mix(uBands[i], uBands[min(i + 1, ${BANDS - 1})], smoothstep(0.0, 1.0, fract(f)));
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2(uv.x * uRes.x / uRes.y, uv.y);
  float t = uTime * 0.05;

  vec2 q = vec2(fbm(p * 1.5 + t), fbm(p * 1.5 - t + 4.0));
  float n = fbm(p * 1.7 + q * 1.7 + vec2(0.0, -t));
  vec3 tint = mix(mix(uA, uB, smoothstep(0.42, 0.72, q.x)), uC, smoothstep(0.4, 0.75, n));
  vec3 c = tint * smoothstep(0.3, 0.85, n) * (0.36 + 0.5 * uBass);

  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float d = length(max(abs(px - uBox.xy) - uBox.zw, 0.0));
  c += uA * exp(-d / (70.0 + 190.0 * uBass)) * (0.26 + 0.45 * uBass);

  float x = abs(uv.x - 0.5) * 2.0;
  float b = band(x * 0.92);
  float height = 0.03 + b * 0.42 * (0.8 + 0.4 * noise(vec2(uv.x * 14.0, uTime * 0.6)));
  float curtain = pow(max(0.0, 1.0 - uv.y / height), 1.6) * b;
  c += mix(uB, uA, uv.y / height) * curtain * 0.9;

  vec2 g = px / 46.0;
  g.y += uTime * 0.12;
  vec2 cell = floor(g);
  float h = hash(cell);
  vec2 at = vec2(hash(cell + 3.1), hash(cell + 7.7)) * 0.7 + 0.15;
  float twinkle = 0.5 + 0.5 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
  float spark = smoothstep(0.075, 0.0, length(fract(g) - at)) * step(0.72, h) * twinkle;
  c += mix(vec3(1.0), uB, 0.4) * spark * (0.1 + 0.9 * uTreble);

  c *= uLevel;
  // Dither, so the dark gradients don't band.
  colour = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`

function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Room shader:', gl.getShaderInfoLog(shader))
      return null
    }
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const u = (name: string) => gl.getUniformLocation(program, name)
  return { gl, u: Object.fromEntries(['uRes', 'uScale', 'uTime', 'uLevel', 'uBass', 'uTreble', 'uBox', 'uA', 'uB', 'uC', 'uBands'].map((n) => [n, u(n)])) }
}

export function Room() {
  const ref = useRef<HTMLCanvasElement>(null)
  const still = useStill()

  useEffect(() => {
    const canvas = ref.current!
    const r = createRenderer(canvas)
    if (!r) return
    const { gl, u } = r
    let scale = 0.6
    const resize = () => {
      canvas.width = Math.max(1, Math.round(innerWidth * scale))
      canvas.height = Math.max(1, Math.round(innerHeight * scale))
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    resize()
    addEventListener('resize', resize)

    const colours = new Float32Array(9)
    const box = [innerWidth / 2, innerHeight, 200, 1]
    let level = 0
    let time = 0
    let focusId: string | undefined
    let target: Element | null = null
    let slow = 0
    let blank = false

    const stop = onFrame((dt) => {
      const { litId, openId, current, art } = useStore.getState()
      const album = albumById(litId) ?? albumById(openId) ?? albumById(current?.albumId)
      const goal = !album ? 0 : litId || openId === album.id ? 1 : 0.8
      const k = 1 - Math.exp(-dt * 5)
      level += (goal - level) * k
      if (level < 0.004) {
        if (!blank) {
          gl.clearColor(0, 0, 0, 1)
          gl.clear(gl.COLOR_BUFFER_BIT)
          blank = true
        }
        return
      }
      if (album) {
        paletteOf(album, art[album.id]).forEach((hex, i) =>
          hexRgb(hex).forEach((v, j) => {
            const n = i * 3 + j
            colours[n] = blank ? v : colours[n] + (v - colours[n]) * k
          }),
        )
        if (album.id !== focusId || !target?.isConnected) {
          focusId = album.id
          target = document.querySelector(`[data-album="${CSS.escape(album.id)}"]`)
        }
      }
      const rect = target?.isConnected ? target.getBoundingClientRect() : null
      const goalBox = rect ? [rect.x + rect.width / 2, rect.y + rect.height / 2, rect.width / 2, rect.height / 2] : [innerWidth / 2, innerHeight + 40, innerWidth / 4, 1]
      goalBox.forEach((v, i) => (box[i] = blank ? v : box[i] + (v - box[i]) * Math.min(1, k * 1.8)))
      blank = false

      // A run of slow frames: draw smaller. The fog hides it.
      slow = dt > 0.026 ? slow + 1 : 0
      if (slow > 14 && scale > 0.25) {
        scale *= 0.75
        slow = 0
        resize()
      }

      if (!still) time += dt * (1 + levels.mid * 1.5)
      gl.uniform2f(u.uRes, canvas.width, canvas.height)
      gl.uniform1f(u.uScale, scale)
      gl.uniform1f(u.uTime, time)
      gl.uniform1f(u.uLevel, level)
      gl.uniform1f(u.uBass, still ? 0.15 : levels.bass)
      gl.uniform1f(u.uTreble, still ? 0 : levels.treble)
      gl.uniform4f(u.uBox, box[0], box[1], box[2], box[3])
      gl.uniform3fv(u.uA, colours.subarray(0, 3))
      gl.uniform3fv(u.uB, colours.subarray(3, 6))
      gl.uniform3fv(u.uC, colours.subarray(6, 9))
      gl.uniform1fv(u.uBands, still ? new Float32Array(BANDS) : levels.bands)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    })
    return () => {
      stop()
      removeEventListener('resize', resize)
    }
  }, [still])

  return <canvas ref={ref} className="room" aria-hidden />
}
