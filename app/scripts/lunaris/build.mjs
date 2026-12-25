// Lunaris, from a drawing to something that moves. Needs Vis Anima next door (or its folder in VIS_ANIMA), and Python with numpy and Pillow.
//   node scripts/lunaris/build.mjs          cuts the drawing up, rigs it, and writes src/luna/lunaris.anima and lunaris.webp
//   node scripts/lunaris/build.mjs player   bundles the part of Vis Anima that plays it, as vendor/vis-anima.js
// Everything on the way there goes in a temporary folder, or the one in KEEP, where parts.png shows the pieces.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url)), app = resolve(here, '../..')
const V = resolve(process.env.VIS_ANIMA ?? join(app, '../../L2D Alternative')).replaceAll('\\', '/')
if (!existsSync(`${V}/packages/player/src/index.ts`)) throw new Error(`Vis Anima isn’t at ${V}. Say where it is in VIS_ANIMA.`)
const { rolldown } = await import(pathToFileURL(createRequire(`file:///${V}/package.json`).resolve('rolldown')).href)
const temp = process.env.KEEP ? resolve(process.env.KEEP) : mkdtempSync(join(tmpdir(), 'lunaris-'))
mkdirSync(temp, { recursive: true })
const bundle = async (code, file, more = {}) => {
  const entry = join(temp, 'entry.ts')
  writeFileSync(entry, code)
  const b = await rolldown({ input: entry, cwd: V, platform: more.platform ?? 'browser', plugins: more.plugins ?? [], resolve: { extensionAlias: { '.js': ['.ts', '.js'] }, modules: [`${V}/node_modules`] } })
  await b.write({ file: resolve(file), format: 'esm', minify: !!more.minify, comments: false })
}

if (process.argv[2] === 'player') {
  mkdirSync(join(app, 'vendor'), { recursive: true })
  const out = join(app, 'vendor/vis-anima.js')
  await bundle(`export { Animator } from '${V}/packages/player/src/animator.ts'
export { createPoseEvaluator, poseBounds, readAnima } from '${V}/packages/core/src/index.ts'
export { createRenderer, viewForRegion } from '${V}/packages/renderer/src/index.ts'\n`, out, { minify: true })
  const { version } = JSON.parse(readFileSync(`${V}/package.json`, 'utf8'))
  writeFileSync(out, `// Vis Anima ${version ?? ''}: what plays Lunaris. Made by scripts/lunaris/build.mjs; its types are in vis-anima.d.ts.\n${readFileSync(out, 'utf8')}`)
  console.log(out)
} else {
  // Its auto-rig, with two things of ours: where she bends, and how far. Her tail is long, so it swings less.
  const swap = (s, a, b, n = 1) => { if (s.split(a).length !== n + 1) throw new Error(`Vis Anima’s auto-rig has changed. Look for: ${a.trim()}`); return s.replaceAll(a, () => b) }
  const joints = { name: 'joints', load(id) {
    if (!id.replaceAll('\\', '/').endsWith('/editing/autorig.ts')) return null
    let s = readFileSync(id, 'utf8').replaceAll('\r\n', '\n')
    const at = (name) => `(options as any).joints?.[\`${name}\`]`
    s = swap(s, 'origin: [(handBox.minX + handBox.maxX) / 2, handBox.minY],', `origin: ${at('Hand ${s}')} ?? [(handBox.minX + handBox.maxX) / 2, handBox.minY],`)
    s = swap(s, 'origin: [clamp(shoulder[0], lower.minX, lower.maxX), lower.minY],', `origin: ${at('Forearm ${s}')} ?? [clamp(shoulder[0], lower.minX, lower.maxX), lower.minY],`)
    s = swap(s, '    shoulderPoints.push(shoulder);', `    Object.assign(shoulder, ${at('Arm ${s}')} ?? []);\n    shoulderPoints.push(shoulder);`)
    s = swap(s, 'const base: [number, number] = [clamp(bx, box.minX', `const base: [number, number] = ${at('Tail')} ?? [clamp(bx, box.minX`)
    s = swap(s, 'raisingAngle(value, r.degreesPerUnit, r.raised)', 'raisingAngle(value, r.degreesPerUnit, (globalThis as any).REACH?.[r.parameter] ?? r.raised)')
    s = swap(s, 'const TAIL_SWING_PER_UNIT = 20;', 'const TAIL_SWING_PER_UNIT = 11;')
    // Her eyes are wide and her irises large, so they travel less than in a rounder face. She’s drawn at a slight angle, so her head turns less too.
    s = swap(s, '+ v(ballX) * 0.25 * w,\n', '+ v(ballX) * 0.14 * w,\n'); s = swap(s, '- v(ballY) * 0.2 * h,\n', '- v(ballY) * 0.1 * h,\n')
    s = swap(s, 'v(angleX) / 30', 'v(angleX) / 48', 2); s = swap(s, 'v(angleY) / 30', 'v(angleY) / 55', 2)
    return { code: s, moduleType: 'ts' }
  } }
  const python = (...a) => execFileSync(process.env.PYTHON ?? 'python', a, { stdio: 'inherit' })
  const out = resolve(process.env.OUT ?? join(app, 'src/luna/lunaris.anima'))
  python(join(here, 'cut.py'), process.env.DRAWING ?? join(app, '../archive/look-24-the-rest/lunaris.png'), temp, out.replace(/\.\w+$/, '.webp'))
  await bundle(`export { autoRig } from '${V}/apps/studio/src/editing/autorig.ts'
export { layersToModel } from '${V}/packages/authoring/src/index.ts'
export { writeAnima } from '${V}/packages/core/src/index.ts'\n`, join(temp, 'tool.mjs'), { platform: 'node', plugins: [joints] })
  const { rig } = await import(pathToFileURL(join(here, 'rig.mjs')).href)
  rig(await import(pathToFileURL(join(temp, 'tool.mjs')).href), temp, out, (raw, w, h, webp) => python(join(here, 'bleed.py'), raw, String(w), String(h), webp))
  console.log(out)
}
if (!process.env.KEEP) rmSync(temp, { recursive: true, force: true })
