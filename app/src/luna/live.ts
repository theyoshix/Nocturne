// Lunaris, moving. It's the same drawing, cut up and given joints by scripts/lunaris. It's only drawn while she's doing something and for a
// moment after; then the last picture stays, and nothing runs.
import ours from './lunaris.anima?url'
import { Animator, createPoseEvaluator, createRenderer, poseBounds, readAnima, viewForRegion, type Model, type Region, type State, type View } from '../../vendor/vis-anima'
import { backend } from '../backend'
import { clamp } from '../dom'
import { player } from '../player'
import { store } from '../store'
import { known, moods } from '../theater/mood'
import { framed, loose } from './art'
import { ARMOR } from './who'

/** The part of the drawing her still picture was cut from, in its pixels. The two have to line up. scripts/lunaris/cut.py has the same four. */
const STILL = { x: 215, y: 160, width: 635, height: 1490 }

async function open(name: string) {
  const file: ArrayBuffer = name === ARMOR ? await (await fetch(ours)).arrayBuffer() : await backend.readArt(name), { model, textures } = readAnima(new Uint8Array(file))
  const pictures = await Promise.all(textures.map((t) => createImageBitmap(new Blob([t as Uint8Array<ArrayBuffer>]))))
  return { model, pictures, poser: createPoseEvaluator(model) }
}
/** What the still picture shows of a model, in the model's own measure: for one of yours, all of it. */
function shown(name: string, model: Model, poser: ReturnType<typeof createPoseEvaluator>): Region {
  if (name === ARMOR) { const { originX, originY, pixelsPerUnit: u } = model.canvas; return { x: (STILL.x - originX) / u, y: (STILL.y - originY) / u, width: STILL.width / u, height: STILL.height / u } }
  const rest = new Map(model.parameters.map((p) => [p.id, p.default])), b = poseBounds(poser.evaluate((id) => rest.get(id) ?? 0))
  if (!b || !(b.width > 0 && b.height > 0)) throw 'there’s nothing in that model'
  return b
}
/** A model of yours, standing still, for everywhere that only needs a picture of her. */
export async function portrait(name: string): Promise<Blob> {
  const { model, pictures, poser } = await open(name), r = shown(name, model, poser), k = Math.min(1400 / r.height, 1400 / r.width), cv = document.createElement('canvas'), w = Math.round(r.width * k), h = Math.round(r.height * k)
  const g = createRenderer(cv, { transparent: true }), rest = new Map(model.parameters.map((p) => [p.id, p.default]))
  try {
    g.setModel(model, pictures); g.resize(w, h, 1); g.draw(poser.evaluate((id) => rest.get(id) ?? 0), viewForRegion(model.canvas, r, w, h))
    // Taken now: what's been drawn is only there until the page is.
    return await new Promise((done, no) => cv.toBlob((b) => (b ? done(b) : no('its picture couldn’t be made')), 'image/png'))
  } finally { g.dispose(); for (const p of pictures) p.close() }
}

/** What she does with what she says she does. The first word that fits in each group counts, so *smiles and waves* is both. */
interface Act { move?: string; face?: string; hold?: [id: string, value: number]; look?: [x: number, y: number]; ms?: number }
const ACTS: [RegExp, Act][][] = [
  [[/\bears?\b.*\b(droop|flat|fold|fall|lower|pin|back|down|sag|wilt)/, { hold: ['ParamEarForm', -1], ms: 2600 }], [/\bears?\b|\bperk/, { move: 'perk' }]],
  [[/\btail\b/, { move: 'wag' }]],
  [[/\bnod/, { move: 'nod' }], [/\bshak\w*\b.*\bhead|\bhead ?shake/, { move: 'shake' }], [/\btilt|\bcock\w* .*head/, { move: 'tilt' }], [/double.?take/, { move: 'double_take' }], [/\bsigh|\byawn/, { move: 'sigh' }], [/\blean/, { move: 'lean_in' }], [/\bbow(s|ed|ing)?\b|\bcurts/, { move: 'bow' }], [/\bbounc|\bhop|\bjump|\bdanc|\bsway|\bbob/, { move: 'bounce' }]],
  [[/\bwav(e|es|ed|ing)\b/, { move: 'wave' }], [/\bcheer|\bclap|\bcelebrat|\b(hands|arms|fists?|paws?) (up|in the air)|\bfist/, { move: 'cheer' }], [/\bhug|\bopens?\b.*\barms|\bta-?da|\bpresents?\b/, { move: 'open_arms' }], [/\bshrug/, { move: 'shrug' }]],
  [[/\bwink/, { face: 'wink', ms: 1300 }], [/\blaugh|\bgiggl|\bchuckl|\bsnicker|\bsnort/, { face: 'laughing', ms: 2600 }], [/\bblush|\bfluster|\bshy|\bembarrass/, { face: 'embarrassed', ms: 5000 }], [/\bsmirk|\bsmug|\bsly/, { face: 'smug', ms: 4000 }], [/\bpout|\bhuff/, { face: 'pout', ms: 3500 }], [/\bgasp|\bsurpris|\bstartl|\bwiden/, { face: 'surprised', ms: 2400 }], [/\bfrown|\bsad|\bwince|\bsniff|\bdroop/, { face: 'sad', ms: 3500 }], [/\bexcit|\bsparkl|\blights? up/, { face: 'excited', ms: 4000 }], [/\bcurio|\bpeer|\bponder|\bthink|\bhmm/, { face: 'curious', ms: 3500 }], [/\byawn|\bsleep|\bdrows|\bstretch/, { face: 'sleepy', ms: 3500 }], [/\bconcentrat|\bfocus|\bsquint|\bnarrow/, { face: 'focused', ms: 3500 }], [/\bsmil|\bgrin|\bpurr|\bbeam|\bhum|\bhapp|\btail\b|\bwav|\bcheer|\bbounc/, { face: 'happy', ms: 4500 }]],
  [[/\b(looks?|glanc\w*|turns?)\b.*\b(away|aside)|\bavert/, { look: [0.8, 0.1], ms: 1700 }], [/\b(looks?|glanc\w*)\b.*\bup\b/, { look: [0.1, 0.8], ms: 1700 }], [/\b(looks?|glanc\w*)\b.*\bdown\b/, { look: [0, -0.8], ms: 1700 }]],
]
/** What a click gets out of her, one after another. */
const POKES = ['*ears perk up*', '*waves*', '*winks and tilts her head*', '*giggles, tail swishing*', '*ears flatten, blushes*', '*shrugs, smirks*', '*cheers*']

export interface Her {
  /** What she's saying so far, or nothing if she isn't. */
  says(text: string): void
  thinks(on: boolean): void
  /** Something's being typed to her. */
  listens(): void
  poke(): void
  /** Where the mouse is over her, or that it isn't. */
  look(at: { x: number; y: number } | null): void
  hello(): void
  /** The box, or how the picture's laid over it, has changed. */
  size(): void
  off(): void
}

/** Brings her to life over her still picture, which has to be in the box already. `lost` is for when the graphics card lets go of her. */
export async function bring(box: HTMLElement, still: HTMLImageElement, name: string, lost: () => void): Promise<Her> {
  const { model, pictures, poser } = await open(name), part = shown(name, model, poser)
  const cv = document.createElement('canvas'), g = createRenderer(cv, { transparent: true }), a = new Animator(model), has = new Set(a.parameterIds), mood = moods()
  cv.ariaHidden = 'true'
  g.setModel(model, pictures)
  for (const p of pictures) p.close()
  /** Her own clock. It stops when she does, so she goes on from where she was. */
  let clock = 0, till = 0, last = 0, raf = 0, view: View | null = null, gone = false, groove = 0, side = 0, poked = Math.floor(Math.random() * POKES.length)
  let plan: { at: number; run(): void }[] = [], begun: number | null = null, chars = 0, thinking = false, typed = -1e9
  const always = () => store.prefs.artMoves === 'always'
  const later = (ms: number, run: () => void) => { plan.push({ at: clock + ms, run }); till = Math.max(till, clock + ms + 900) }
  const rest = new Map(model.parameters.map((p) => [p.id, p.default]))
  const paint = () => {
    if (!view) return
    // She starts out exactly as she's drawn, and is all there within a second.
    const w = clamp(clock / 900, 0, 1), here = w * w * (3 - 2 * w)
    g.draw(poser.evaluate(w < 1 ? (id) => { const r = rest.get(id) ?? 0; return r + (a.valueOf(id) - r) * here } : (id) => a.valueOf(id), { partOpacity: (id) => a.partOpacity(id) }), view)
  }
  const wake = (ms = 2200) => { till = Math.max(till, clock + ms); if (!raf && !gone) { last = 0; raf = requestAnimationFrame(tick) } }

  /** She sways with what's on, one side to a beat, and further the louder it is. Only when she's always moving. */
  const dance = (dt: number) => {
    const on = always() && player.on && !player.guest
    if (!on && groove < 0.004) { if (groove) { groove = 0; for (const id of ['ParamBodyAngleZ', 'ParamBodyAngleY', 'ParamShoulderY', 'ParamTailWag']) a.setParameter(id, 0, 200) } return }
    const m = mood(dt, false), beats = known.score?.beats, at = known.at - store.prefs.late
    groove += ((on ? 0.3 + 0.7 * m.loud : 0) - groove) * (1 - Math.exp(-dt * 1.6))
    if (beats && beats.length > 1) { let lo = 0, hi = beats.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (beats[mid] <= at) lo = mid + 1; else hi = mid } const i = clamp(lo - 1, 0, beats.length - 2); side = i + clamp((at - beats[i]) / Math.max(0.1, beats[i + 1] - beats[i]), 0, 1) } else side += dt * (m.pace || 1.5)
    // Fast songs are danced at half speed, as people do.
    const p = side * (m.pace > 2.3 ? 0.5 : 1), sway = Math.sin(p * Math.PI), dip = Math.cos(p * Math.PI * 2) * 0.5 + 0.5
    a.setParameter('ParamBodyAngleZ', sway * 4.2 * groove); a.setParameter('ParamBodyAngleY', -dip * 3.4 * groove); a.setParameter('ParamShoulderY', (1 - dip) * 2.4 * groove); a.setParameter('ParamTailWag', Math.sin(p * Math.PI + 0.9) * 0.55 * groove)
  }
  function tick(now: number) {
    raf = 0
    if (gone || document.hidden || !box.offsetWidth) return
    if (g.isLost()) return lost()
    raf = requestAnimationFrame(tick)
    // Sixty pictures a second at most, and thirty while she's only swaying.
    const gap = last ? now - last : 16, busy = clock < till
    if (gap < (busy ? 14 : 30)) return
    last = now; clock += Math.min(gap, 70)
    for (const p of plan.filter((p) => p.at <= clock)) p.run()
    plan = plan.filter((p) => p.at > clock)
    // Reading aloud takes longer than writing: she goes on for a while after the last word's there, but not forever.
    const talking = begun !== null && clock < begun + Math.min(chars * 44, 14_000)
    const s: State = talking ? 'talking' : thinking ? 'thinking' : clock - typed < 2600 ? 'listening' : 'idle'
    if (s !== a.state) a.setState(s)
    if (s !== 'idle') till = Math.max(till, clock + 2200)
    dance(Math.min(gap, 70) / 1000)
    a.update(clock); paint()
    // She stops with her eyes open.
    if (clock >= till && !always() && a.valueOf('ParamEyeLOpen') > 0.93) { cancelAnimationFrame(raf); raf = 0 }
  }
  const face = (n: string, ms: number) => { if (a.setExpression(n, 260)) { const mine = (faces += 1); later(ms, () => { if (faces === mine) a.setExpression('neutral', 500) }) } }
  let faces = 0, looks = 0
  const look = (x: number, y: number) => a.apply({ type: 'look_at', x, y })
  const act = (words: string) => {
    const w = words.toLowerCase()
    for (const group of ACTS) {
      const x = group.find(([r]) => r.test(w))?.[1]
      if (!x) continue
      if (x.move) a.playMotion(x.move)
      if (x.face) face(x.face, x.ms!)
      if (x.hold && has.has(x.hold[0])) { const [id, v] = x.hold; a.setParameter(id, v, 260); later(x.ms!, () => a.setParameter(id, 0, 420)) }
      if (x.look) { const mine = (looks += 1); look(...x.look); later(x.ms!, () => { if (looks === mine) look(0, 0) }) }
    }
    wake(3600)
  }

  const size = () => {
    if (gone || !box.offsetWidth) return
    const c = cv.getBoundingClientRect(), p = still.getBoundingClientRect()
    if (!c.width || !p.width) return
    // The canvas is as big as the box, so she's got room to wave. She's where the still picture is, so nothing jumps when one takes over from the other.
    const k = part.height / p.height
    g.resize(c.width, c.height, devicePixelRatio)
    view = viewForRegion(model.canvas, { x: part.x - (p.left - c.left) * k, y: part.y - (p.top - c.top) * k, width: c.width * k, height: c.height * k }, c.width, c.height)
    // If you've cut something off, it stays off.
    const { x, y, w } = framed(name).body
    cv.style.clipPath = loose(name) ? '' : `inset(${Math.max(0, p.top + y * p.height - c.top)}px ${Math.max(0, c.right - p.left - (x + w) * p.width)}px 0 ${Math.max(0, p.left + x * p.width - c.left)}px)`
    paint()
    if (always()) wake()
  }
  let read = 0, words = ''
  box.append(cv)
  a.update(0); size()
  box.classList.add('live')
  return {
    size, poke() { act(POKES[(poked = (poked + 1) % POKES.length)]) }, hello() { later(500, () => act('*waves*')); wake() },
    listens() { typed = clock; wake(2800) }, thinks(on) { if (on === thinking) return; thinking = on; wake() },
    says(text) {
      if (text === words) return
      if (!text.startsWith(words) || !words) { read = 0; begun = text ? clock : null }
      words = text; chars = text.replace(/\*[^*\n]*\*?/g, '').length
      // Each gesture once, as soon as the whole of it is there.
      const each = /\*([^*\n]+)\*/g
      each.lastIndex = read
      for (let m; (m = each.exec(text)); ) { read = each.lastIndex; act(m[1]) }
      if (text) wake()
    },
    look(at) {
      if (!at) { look(0, 0); return wake(900) }
      const c = cv.getBoundingClientRect(), p = still.getBoundingClientRect(), { face } = framed(name)
      // Her eyes are about where the middle of the little face is.
      const ex = p.left + (face.x + face.w / 2) * p.width, ey = p.top + (face.y + face.h * 0.55) * p.height
      looks++; look(clamp((at.x - ex) / (c.width * 0.6), -0.75, 0.75), clamp((ey - at.y) / (c.height * 0.55), -0.75, 0.75)); wake(1500)
    },
    off() { if (gone) return; gone = true; cancelAnimationFrame(raf); box.classList.remove('live'); cv.remove(); g.dispose() },
  }
}
