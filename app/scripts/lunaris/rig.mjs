// The cut pieces, put together as a model and rigged by Vis Anima's auto-rig.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Where she bends, in pixels of the drawing.
const JOINTS = { 'Arm L': [366, 524], 'Forearm L': [331, 706], 'Hand L': [264, 866], 'Arm R': [600, 523], 'Forearm R': [648, 690], 'Hand R': [768, 630], Tail: [632, 888] }
// The hand on the right is already up, so that arm has less far to go. Degrees, at its highest.
globalThis.REACH = { ParamArmRA: -46, ParamForearmR: -46 }
// Her own wave, with that hand, and her own cheer, as it starts so much higher. Seconds and how far; -10 to 10 for the arms.
const OWN = { wave: {
  ParamArmRA: [[0, 0], [0.42, 5], [2, 5], [2.6, 0]], ParamForearmR: [[0, 0], [0.42, 9.8], [0.72, 6.4], [1.02, 9.8], [1.32, 6.4], [1.62, 9.8], [2, 7], [2.6, 0]], ParamHandR: [[0, 0], [0.45, 5], [0.75, -5], [1.05, 5], [1.35, -5], [1.65, 5], [2, 0], [2.6, 0]],
  ParamAngleZ: [[0, 0], [0.4, 7], [2, 7], [2.6, 0]], ParamBodyAngleZ: [[0, 0], [0.4, 2.5], [2, 2.5], [2.6, 0]],
}, cheer: {
  ParamArmLA: [[0, 0], [0.25, 10], [1.4, 10], [1.9, 0]], ParamArmRA: [[0, 0], [0.25, 10], [1.4, 10], [1.9, 0]], ParamForearmL: [[0, 0], [0.25, 10], [0.5, 7], [0.75, 10], [1, 7], [1.4, 10], [1.9, 0]], ParamForearmR: [[0, 0], [0.25, 5], [0.5, 2.6], [0.75, 5], [1, 2.6], [1.4, 5], [1.9, 0]],
  ParamHandL: [[0, 0], [0.25, 6], [1.4, 6], [1.9, 0]], ParamHandR: [[0, 0], [0.25, 4], [1.4, 4], [1.9, 0]], ParamBodyAngleY: [[0, 0], [0.15, 4], [0.35, -1.5], [0.55, 3], [0.8, 0]], ParamShoulderY: [[0, 0], [0.25, 5], [1.4, 5], [1.9, 0]], ParamAngleY: [[0, 0], [0.25, 7.5], [1.4, 7.5], [1.9, 0]],
} }

export function rig({ layersToModel, autoRig, writeAnima }, dir, out, paint) {
  const { w: width, h: height, layers } = JSON.parse(readFileSync(join(dir, 'layers.json'), 'utf8')), U = width
  const children = layers.map((l) => ({
    kind: 'image', name: l.name, left: l.x, top: l.y, opacity: 1, visible: true, blendMode: 'normal',
    // An iris is only drawn where there's eye under it.
    clipping: l.role === 'iris', image: { width: l.w, height: l.h, data: new Uint8ClampedArray(readFileSync(join(dir, `${l.f}.raw`))) },
  }))
  const { model, textures, warnings } = layersToModel({ width, height, children }, { pixelsPerUnit: U, atlas: { maxSize: 2048, powerOfTwo: false } })
  const { originX, originY } = model.canvas, joints = Object.fromEntries(Object.entries(JOINTS).map(([k, [x, y]]) => [k, [(x - originX) / U, (y - originY) / U]]))
  const role = new Map(layers.map((l) => [l.name, l.role])), done = autoRig(model, { roles: new Map(model.meshes.map((m) => [m.id, role.get(m.name)])), joints }), m = done.model
  const curves = (own) => Object.entries(own).map(([id, k]) => ({
    target: 'parameter', id, start: { time: k[0][0], value: k[0][1] },
    segments: k.slice(1).map(([time, value], i) => { const [t, v] = k[i], d = (time - t) / 2.4; return { type: 'bezier', control1: { time: t + d, value: v }, control2: { time: time - d, value }, end: { time, value } } }),
  }))
  m.motions = [...(m.motions ?? []).filter((x) => !OWN[x.name]), ...Object.entries(OWN).map(([name, own]) => ({ name, group: 'Gestures', duration: Math.max(...Object.values(own).map((k) => k.at(-1)[0])), loop: false, fadeIn: 0.2, fadeOut: 0.35, events: [], curves: curves(own) }))]
  const files = textures.map(({ image: i }, n) => {
    const raw = join(dir, `texture${n}.raw`), webp = join(dir, `texture${n}.webp`)
    writeFileSync(raw, Buffer.from(i.data.buffer, i.data.byteOffset, i.data.byteLength)); paint(raw, i.width, i.height, webp)
    return new Uint8Array(readFileSync(webp))
  })
  const b = writeAnima(m, files, { name: 'Lunaris', author: 'Cecil' })
  writeFileSync(out, b)
  console.log([...warnings, ...done.warnings].join('\n') || 'No warnings.', `${m.meshes.length} pieces, ${m.parameters.length} parameters, ${m.expressions.length} faces, ${Math.round(b.length / 1024)} KB.`)
}
