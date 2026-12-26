// Light that's brighter than white, for screens that can show it. WebGL can draw it but not show it, and WebGPU can show it. So each picture's
// drawn as always, with more room at the top, and handed over to a canvas of WebGPU's that lies right on top. On the way
// nothing can be brighter than 1, so the picture's made darker for that, and as bright as it's meant to be on the other side.
import { backend } from '../backend'
import { changed, store } from '../store'

/** How many times as bright as white the screen can go. It's 1 on ordinary ones. */
let room = 1
const waiting = new Set<() => void>()
export const canGlow = () => room > 1.05 && 'gpu' in navigator
/** How far the pictures may go for now. */
const most = () => (store.prefs.hdr && canGlow() ? 1 + (room - 1) * store.prefs.hdrMost : 1)
/** The brightness can be changed at any time, and the window can be on another screen. */
export const lookRoom = async () => { const r = await backend.room().catch(() => 1); if (Math.abs(r - room) > 0.01) { room = r; for (const f of waiting) f() } }
addEventListener('focus', () => { if (waiting.size) void lookRoom() })
matchMedia('(dynamic-range: high)').addEventListener('change', () => { if (waiting.size) void lookRoom() })
changed.add((kind, k) => { if (kind === 'prefs' && (k === 'hdr' || k === 'hdrMost')) for (const f of waiting) f() })

/** For the end of a shader: light as it's shown, as a part of the brightest there can be. Everything up to nearly white looks the same whatever the screen, and what's above that has room to go on. */
export const FILM = `
uniform float peak;
vec3 film(vec3 c, float k) {
  vec3 y = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14) * k;
  if (peak > 1.) { vec3 o = max(vec3(0), c - .9); o = o * o / (o + .6); y = min(y, 1.) + (peak - 1.) * (1. - exp(-o * .55 / (peak - 1.))); }
  return pow(clamp(y / max(peak, 1.), 0., 1.), vec3(1. / 2.2));
}`

// Only what's used of WebGPU: its types aren't in every version of TypeScript.
type Made = Record<string, any>
interface Gpu { queue: { submit(l: unknown[]): void; writeBuffer(b: unknown, at: number, v: Float32Array): void; copyExternalImageToTexture(from: { source: HTMLCanvasElement }, to: { texture: unknown; colorSpace: string }, size: [number, number]): void }; lost: Promise<unknown>; destroy(): void; createShaderModule(o: Made): unknown; createRenderPipeline(o: Made): Made; createBuffer(o: Made): Made; createTexture(o: Made): Made; createBindGroup(o: Made): unknown; createCommandEncoder(): Made }
interface Out { configure(o: object): void; unconfigure(): void; getCurrentTexture(): Made }
const BACK = `
@group(0) @binding(0) var pic: texture_2d<f32>; @group(0) @binding(1) var<uniform> much: vec4f;
@vertex fn all(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1) & 2), f32(i & 2)) * 2 - 1, 0, 1); }
@fragment fn back(@builtin(position) p: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(pic, vec2u(p.xy), 0).rgb * much.x, 1); }`
export interface Beam { /** Before a picture's drawn, and once the canvas has its size. Says how bright it can get. */ open(): number; /** Once it's drawn, and before anything else happens. */ show(): void; off(): void }

export function beam(cv: HTMLCanvasElement, gl: WebGL2RenderingContext, wake: () => void): Beam {
  const buffer = gl as unknown as { drawingBufferStorage?(format: number, w: number, h: number): void }
  let gpu: Gpu | null = null, top: HTMLCanvasElement | null = null, out: Out | null = null, pipe: Made | null = null, much: Made | null = null, mid: Made | null = null, group: unknown = null, was = 0, w = 0, h = 0, on = false, asked = false, gone = false
  const plain = () => { if (on) { on = false; buffer.drawingBufferStorage!(gl.RGBA8, cv.width, cv.height) } cv.style.opacity = ''; out?.unconfigure(); top?.remove(); gpu?.destroy(); top = out = gpu = pipe = much = mid = null; w = h = was = 0 }
  const start = async () => {
    asked = true
    try {
      if (!buffer.drawingBufferStorage || !gl.getExtension('EXT_color_buffer_float')) return
      const card = await (navigator as unknown as { gpu: { requestAdapter(o: object): Promise<{ requestDevice(): Promise<Gpu> } | null> } }).gpu.requestAdapter({ powerPreference: 'high-performance' }), d = await card?.requestDevice()
      if (!d) return
      if (gone || most() <= 1) { d.destroy(); asked = false; return }
      const c = document.createElement('canvas'), o = c.getContext('webgpu') as unknown as Out | null
      if (!o) { d.destroy(); return }
      const m = d.createShaderModule({ code: BACK })
      pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: 'rgba16float' }] } })
      // 64 for holding numbers, and 8 for being written to.
      much = d.createBuffer({ size: 16, usage: 64 | 8 })
      gpu = d; top = c; out = o
      // The one below still gets the mouse.
      Object.assign(c.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none' }); c.dataset.hdr = ''
      void d.lost.then(() => { if (gpu === d) { plain(); wake() } })
      wake()
    } catch (e) { console.warn('no HDR', e); plain() }
  }
  waiting.add(wake); void lookRoom()
  return {
    open() {
      const p = most()
      if (p <= 1) { if (gpu) { plain(); asked = false } return 1 }
      if (!gpu) { if (!asked) void start(); return 1 }
      if (cv.width !== w || cv.height !== h) {
        w = top!.width = cv.width; h = top!.height = cv.height
        buffer.drawingBufferStorage!(gl.RGBA16F, w, h); on = true
        mid?.destroy()
        // 16 for being drawn to, 2 for being copied to and 4 for being looked at. Ten bits are finer than what an ordinary picture has.
        mid = gpu.createTexture({ size: [w, h], format: 'rgb10a2unorm', usage: 16 | 2 | 4 })
        group = gpu.createBindGroup({ layout: pipe!.getBindGroupLayout(0), entries: [{ binding: 0, resource: mid.createView() }, { binding: 1, resource: { buffer: much } }] })
        out!.configure({ device: gpu, format: 'rgba16float', usage: 16, colorSpace: 'srgb', toneMapping: { mode: 'extended' }, alphaMode: 'opaque' })
      }
      if (p !== was) { was = p; gpu.queue.writeBuffer(much, 0, new Float32Array([p ** (1 / 2.2), 0, 0, 0])) }
      top!.style.width = cv.style.width; top!.style.height = cv.style.height
      return p
    },
    show() {
      if (!on || !gpu) return
      try {
        gpu.queue.copyExternalImageToTexture({ source: cv }, { texture: mid, colorSpace: 'srgb' }, [w, h])
        const e = gpu.createCommandEncoder(), pass = e.beginRenderPass({ colorAttachments: [{ view: out!.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] })
        pass.setPipeline(pipe); pass.setBindGroup(0, group); pass.draw(3); pass.end(); gpu.queue.submit([e.finish()])
      } catch (e) { console.warn('no HDR', e); plain(); wake(); return }
      if (!top!.isConnected) { cv.after(top!); cv.style.opacity = '0' }
    },
    off() { gone = true; waiting.delete(wake); if (gpu) plain() },
  }
}
