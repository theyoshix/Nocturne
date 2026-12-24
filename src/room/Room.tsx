// The room behind the board, as a signal grid. A lit, open or playing album
// powers it in its colours: every beat sends a pulse out from its tile across
// the grid, data runs along the lines, and the spectrum stacks up in blocks
// from the floor. A new track tears the picture for a moment.
// Overdrive only: Lite doesn't mount this at all.
import { useEffect, useRef } from 'react'
import { BANDS, levels, onFrame } from '@/audio/engine'
import { hexRgb } from '@/lib/palette'
import { albumById, paletteOf, useStore } from '@/store'

/** Pulses in flight at once. */
const PULSES = 5

const VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uScale, uTime, uLevel, uBass, uTreble, uGlitch;
uniform vec4 uBox;
uniform vec3 uA, uB, uC;
uniform float uBands[${BANDS}];
uniform float uPulse[${PULSES}];
out vec4 colour;

const float CELL = 32.0;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec2 size = uRes / uScale;
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  // The tear: some rows jump sideways.
  float row = floor(px.y / 18.0);
  float tick = floor(uTime * 22.0);
  px.x += uGlitch * step(0.55, hash(vec2(row, tick))) * (hash(vec2(tick, row)) - 0.5) * 160.0;

  vec2 g = px / CELL;
  vec2 id = floor(g);
  vec2 f = fract(g);
  vec2 edge = min(f, 1.0 - f) * CELL;
  float h = hash(id);

  float d = length(max(abs(px - uBox.xy) - uBox.zw, 0.0));
  float near = exp(-d / (150.0 + 170.0 * uBass));
  float wave = 0.0;
  for (int i = 0; i < ${PULSES}; i++) {
    float age = uPulse[i];
    float w = (d - age * 780.0) / (26.0 + age * 40.0);
    wave += exp(-w * w) * exp(-age * 1.5);
  }

  float line = 1.0 - smoothstep(0.35, 1.1, min(edge.x, edge.y));
  float node = 1.0 - smoothstep(1.4, 2.4, length(edge));
  vec3 tint = mix(uA, uB, smoothstep(0.1, 0.9, px.x / size.x + 0.25 * sin(uTime * 0.13)));

  vec3 c = tint * (line * (0.09 + 0.4 * near + 0.8 * wave) + node * (0.22 + 0.5 * near + wave));
  c += uA * near * (0.13 + 0.3 * uBass);
  // Cells switch on as a pulse goes through them.
  c += mix(uB, uC, h) * step(0.8, h) * wave * 0.4;
  c += tint * step(0.965, hash(id + floor(uTime * 1.5 + h * 9.0))) * (0.07 + 0.3 * uTreble);

  // Data running along some of the lines, both ways.
  float lane = floor(g.y + 0.5);
  float lh = hash(vec2(lane, 3.7));
  float dir = lh > 0.8 ? 1.0 : -1.0;
  float run = fract(dir * (g.x / 46.0 - dir * uTime * (0.05 + 0.1 * hash(vec2(lane, 8.1)))) + lh * 7.0);
  c += uB * smoothstep(0.86, 1.0, run) * step(0.6, lh) * (1.0 - smoothstep(0.6, 1.6, edge.y)) * (0.5 + 0.6 * uTreble);

  // The spectrum, in blocks, standing on the player bar.
  float x = abs((id.x + 0.5) * CELL / size.x - 0.5) * 2.0;
  float band = uBands[int(clamp(x, 0.0, 0.999) * 29.0)];
  float up = (size.y - 70.0 - px.y) / 12.0;
  float lit = step(0.0, up) * step(floor(up) + 0.5, band * 26.0);
  float block = step(0.18, fract(up)) * step(2.0, edge.x);
  c += mix(uA, uB, clamp(up / 20.0, 0.0, 1.0)) * lit * block * 0.42;

  colour = vec4(c * uLevel + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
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
  return { gl, u: Object.fromEntries(['uRes', 'uScale', 'uTime', 'uLevel', 'uBass', 'uTreble', 'uGlitch', 'uPulse', 'uBox', 'uA', 'uB', 'uC', 'uBands'].map((n) => [n, u(n)])) }
}

export function Room() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const r = createRenderer(canvas)
    if (!r) return
    const { gl, u } = r
    let scale = 1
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
    const pulses = new Float32Array(PULSES).fill(99)
    let beats = levels.beats
    let glitch = 0
    let track: unknown = useStore.getState().current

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

      // A run of slow frames: draw smaller.
      slow = dt > 0.026 ? slow + 1 : 0
      if (slow > 14 && scale > 0.4) {
        scale *= 0.75
        slow = 0
        resize()
      }

      time += dt * (1 + levels.mid)
      for (let i = 0; i < PULSES; i++) pulses[i] += dt
      if (levels.beats !== beats) {
        beats = levels.beats
        // Restart the oldest one.
        pulses[pulses.indexOf(Math.max(...pulses))] = 0
      }
      if (current !== track) {
        track = current
        glitch = 1
      }
      glitch = Math.max(0, glitch - dt * 2.8)
      gl.uniform2f(u.uRes, canvas.width, canvas.height)
      gl.uniform1f(u.uScale, scale)
      gl.uniform1f(u.uTime, time)
      gl.uniform1f(u.uLevel, level)
      gl.uniform1f(u.uBass, levels.bass)
      gl.uniform1f(u.uTreble, levels.treble)
      gl.uniform1f(u.uGlitch, glitch)
      gl.uniform1fv(u.uPulse, pulses)
      gl.uniform4f(u.uBox, box[0], box[1], box[2], box[3])
      gl.uniform3fv(u.uA, colours.subarray(0, 3))
      gl.uniform3fv(u.uB, colours.subarray(3, 6))
      gl.uniform3fv(u.uC, colours.subarray(6, 9))
      gl.uniform1fv(u.uBands, levels.bands)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    })
    return () => {
      stop()
      removeEventListener('resize', resize)
    }
  }, [])

  return <canvas ref={ref} className="room" aria-hidden />
}
