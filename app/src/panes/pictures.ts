// What each pane looks like, drawn small, for picking one. They're drawings and not photos, so they take on whatever colors you have, and the covers in
// them are your own. A pane can't be added without one: this names every kind there is.
import { html, Markup } from '../dom'
import { cover, lib } from '../library'
import { who } from '../luna/who'
import type { Kind } from './index'

export const GROUPS = ['Library', 'Playing', 'Online', 'Yours'] as const
/** `also` is what else somebody might type to find it. `draw` fills 160 by 100. */
interface Picture { group: (typeof GROUPS)[number]; also: string; draw(): string }

// A few covers from all over the library, so the drawings aren't all of the same one.
let art: string[] = []
export function sample() { const l = lib.albums.filter((a) => a.cover), n = Math.min(14, l.length); art = Array.from({ length: n }, (_, i) => cover(l[Math.floor((i * l.length) / n)])) }

const n2 = (v: number) => String(Math.round(v * 100) / 100)
const box = (x: number, y: number, w: number, h: number, c: string, r = 1) => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" rx="${r}" class="${c}"/>`
/** A line of writing. */
const say = (x: number, y: number, w: number, c = 'dim', h = 3) => box(x, y, w, h, c, h / 2)
const dot = (x: number, y: number, r: number, c: string) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}" class="${c}"/>`
const path = (d: string, c: string) => `<path d="${d}" class="${c}"/>`
const line = (a: number, b: number, c: number, d: number, k = 'rule') => path(`M${n2(a)} ${n2(b)}L${n2(c)} ${n2(d)}`, k)
const pic = (i: number, x: number, y: number, s: number) => box(x, y, s, s, `art a${i % 3}`) + (art.length ? html`<image href="${art[i % art.length]}" x="${n2(x)}" y="${n2(y)}" width="${n2(s)}" height="${n2(s)}" preserveAspectRatio="xMidYMid slice"/>`.html : '')
const each = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('')
/** Something uneven that's the same every time. */
const odd = (i: number, k = 1) => { const v = Math.sin(i * 12.9898 * k + k * 4.1) * 43758.5453; return v - Math.floor(v) }
const wave = (x0: number, x1: number, y: number, f: (t: number) => number, n = 40) => each(n + 1, (i) => `${i ? 'L' : 'M'}${n2(x0 + ((x1 - x0) * i) / n)} ${n2(y - f(i / n))}`)
const hill = (t: number, at: number, w: number) => Math.exp(-(((t - at) / w) ** 2))

export const PICTURES: Record<Kind, Picture> = {
  songs: { group: 'Library', also: 'tracks list library', draw: () => each(8, (i) => { const y = 6 + i * 12, on = i === 2; return (on ? box(4, y - 1.5, 152, 12, 'accent') : line(4, y + 10.5, 156, y + 10.5)) + pic(i, 7, y, 9) + say(21, y + 3, 26 + odd(i) * 18, on ? 'ink' : 'text') + say(76, y + 3, 16 + odd(i, 2) * 18, on ? 'ink' : 'dim') + say(118, y + 3, 14, on ? 'ink' : 'dim') + say(142, y + 3, 8, on ? 'ink' : 'dim') }) },
  browse: { group: 'Library', also: 'genres artists albums column', draw: () => each(2, (c) => box(5 + c * 34, 5, 31, 90, 'sunk', 2) + say(9 + c * 34, 10, 15, 'accent') + each(6, (i) => say(9 + c * 34, 20 + i * 12, 12 + odd(i, c + 2) * 11, i === 1 + c ? 'text' : 'dim'))) + box(73, 5, 82, 90, 'sunk', 2) + say(77, 10, 17, 'accent') + each(6, (i) => pic(i, 77 + (i % 3) * 25.5, 18 + Math.floor(i / 3) * 37, 23) + say(77 + (i % 3) * 25.5, 44 + Math.floor(i / 3) * 37, 14 + odd(i) * 7)) },
  lists: { group: 'Library', also: 'smart mixes', draw: () => each(3, (i) => box(6 + i * 32, 6, 28, 9, 'edge', 2)) + each(3, (i) => { const x = 6 + i * 51; return each(4, (k) => pic(i * 4 + k, x + (k % 2) * 23, 23 + (k >> 1) * 23, 23)) + say(x, 75, 32, 'text', 4) + say(x, 84, 20) }) },
  wall: { group: 'Library', also: 'covers albums years', draw: () => each(10, (c) => { const n = [1, 2, 2, 4, 5, 3, 5, 4, 2, 1][c]; return each(n, (i) => pic(c * 3 + i, 5 + c * 15, 78 - i * 15, 15)) + say(8.5 + c * 15, 95.5, 8, 'dim', 2) }) },
  cascade: { group: 'Library', also: 'genres artists albums funnel', draw: () => each(3, (c) => { const x = 5 + c * 54, on = 22 + c * 13; return (c < 2 ? path(`M${x + 38} ${on - 3}L${x + 54} 5V95L${x + 38} ${on + 8}Z`, 'soft') : '') + box(x, 5, 38, 90, 'sunk', 2) + each(6, (i) => { const y = 9 + i * 13 + c * 0, hit = Math.abs(y - on) < 7; return (hit && c < 2 ? box(x, y - 3, 38, 11, 'accent') : '') + (c === 2 ? pic(i, x + 3, y - 2, 9) : '') + say(x + (c === 2 ? 15 : 4), y + 1, 12 + odd(i, c + 3) * 8, hit && c < 2 ? 'ink' : 'text') }) }) },
  ridge: { group: 'Library', also: 'songs shape loudness waveform', draw: () => each(6, (i) => { const y = 6 + i * 15.5, f = (t: number) => 1 + 10 * (0.75 * hill(t, 0.25 + odd(i) * 0.3, 0.13) + hill(t, 0.6 + odd(i, 2) * 0.25, 0.17)) * Math.min(1, t * 9, (1 - t) * 9), w = wave(68, 154, y + 12, f), c = i === 1 ? 'accent' : 'dim'; return pic(i + 3, 5, y, 12) + say(21, y + 2, 24 + odd(i, 3) * 14, 'text') + say(21, y + 8, 18, 'dim', 2) + path(`${w}V${y + 12}H68Z`, i === 1 ? 'soft lit' : 'soft') + path(w, `line ${c}`) }) },
  booklet: { group: 'Library', also: 'albums tracks', draw: () => each(2, (a) => { const y = 6 + a * 50; return pic(a * 2 + 1, 6, y, 42) + say(55, y + 1, 50, 'text', 5) + say(55, y + 10, 30, 'accent') + each(3, (i) => (a === 0 && i === 1 ? box(53, y + 25, 102, 9, 'accent') : line(55, y + 25 + i * 9, 154, y + 25 + i * 9)) + say(57, y + 19 + i * 9, 34 + odd(i, a + 1) * 26, a === 0 && i === 1 ? 'ink' : 'text') + say(142, y + 19 + i * 9, 9, a === 0 && i === 1 ? 'ink' : 'dim')) }) },
  stars: { group: 'Library', also: 'starmap mood energy tempo path', draw: () => each(6, (i) => line(14 + i * 27, 4, 14 + i * 27, 96)) + each(70, (i) => { const x = 8 + odd(i) * 144, y = 92 - (odd(i, 2) * 0.62 + (x / 152) * 0.32) * 88; return dot(x, y, 0.7 + odd(i, 3) * 1.3, i % 4 ? 'dim' : 'text') }) + path('M34 74L55 62L72 66L93 43L112 47L131 24', 'line accent') + each(6, (i) => dot([34, 55, 72, 93, 112, 131][i], [74, 62, 66, 43, 47, 24][i], 2.6, 'accent')) + dot(93, 43, 6, 'ring') },
  tempo: { group: 'Library', also: 'bpm speed', draw: () => { const w = wave(8, 152, 86, (t) => 66 * hill(t, 0.52, 0.11) + 26 * hill(t, 0.28, 0.1) + 16 * hill(t, 0.8, 0.08)); return each(7, (i) => line(8, 14 + i * 12, 152, 14 + i * 12)) + path(`${w}V86H8Z`, 'soft lit') + path(w, 'line accent') + each(9, (i) => say(10 + i * 16.6, 91, 7, i === 4 ? 'text' : 'dim')) } },

  play: { group: 'Playing', also: 'player controls volume', draw: () => pic(2, 7, 12, 52) + say(67, 15, 56, 'text', 7) + say(67, 28, 36, 'accent') + dot(100, 52, 9, 'hoop') + path('M97.5 47.5V56.5M102.5 47.5V56.5', 'line text') + path('M78 48V56L72 52ZM122 48V56L128 52Z', 'fill text') + each(50, (i) => { const h = 2 + 8 * odd(i) * (0.4 + 0.6 * Math.sin((i / 50) * Math.PI)); return box(7 + i * 2.95, 83 - h, 1.6, h * 2, i < 19 ? 'text' : 'dim', 0.8) }) + box(62, 71, 1.8, 24, 'spark') },
  lyrics: { group: 'Playing', also: 'words karaoke', draw: () => [[34, 62], [46, 88], [22, 116], [40, 80], [52, 56]].map(([, w], i) => say(80 - w / 2, [8, 25, 43, 65, 82][i], w, i === 2 ? 'accent' : i < 2 ? 'dim' : 'text', i === 2 ? 10 : 6)).join('') },
  board: { group: 'Playing', also: 'queue up next', draw: () => each(5, (i) => box(5, 5 + i * 18.4, 150, 16, 'sunk', 2) + say(10, 11.5 + i * 18.4, 13, 'accent', 3.5) + pic(i + 5, 31, 7 + i * 18.4, 12) + say(49, 8.6 + i * 18.4, 40 + odd(i) * 40, 'text', 4) + say(49, 15.4 + i * 18.4, 26 + odd(i, 2) * 14, 'dim', 2.5)) },
  tonight: { group: 'Playing', also: 'queue timeline schedule guide', draw: () => each(4, (r) => { let x = 28 - r * 0; const y = 5 + r * 21; return box(5, y, 20, 19, 'sunk', 2) + say(8, y + 8, 13, 'text') + box(28, y, 127, 19, 'sunk', 2) + each(4, (i) => { x += odd(i, r + 2) * 22; const w = 17 + odd(i, r + 6) * 12, s = x + w > 153 ? '' : box(x, y + 1, w, 17, 'soft lit', 2) + pic(r * 3 + i, x + 2, y + 3, 13); x += w + 2; return s }) }) + box(62, 3, 1.8, 88, 'spark') + say(55, 92, 16, 'spark', 4) },
  vis: { group: 'Playing', also: 'visualiser spectrum scope tunnel stage strip holograms voxel', draw: () => box(0, 0, 160, 100, 'stage', 0) + each(36, (i) => { const t = i / 35, h = 10 + 56 * (0.9 * hill(t, 0.14, 0.12) + 0.75 * hill(t, 0.45, 0.1) + 0.6 * hill(t, 0.8, 0.16)) + odd(i) * 9; return box(6 + i * 4.15, 82 - h, 3.1, h, 'glow', 0) + box(6 + i * 4.15, 77 - h - odd(i, 2) * 6, 3.1, 1.6, 'pale', 0) + box(6 + i * 4.15, 84, 3.1, h * 0.2, 'glow faint', 0) }) },
  eq: { group: 'Playing', also: 'eq bass treble bands sound', draw: () => { const f = (t: number) => 26 * hill(t, 0.16, 0.13) - 17 * hill(t, 0.46, 0.12) + 20 * hill(t, 0.8, 0.14), w = wave(4, 156, 50, f, 60); return each(6, (i) => line(17 + i * 25, 6, 17 + i * 25, 94)) + each(5, (i) => line(4, 14 + i * 18, 156, 14 + i * 18)) + path(`${w}V50H4Z`, 'soft lit') + path(w, 'line accent') + [0.16, 0.46, 0.8].map((t, i) => dot(4 + t * 152, 50 - f(t), 4, i === 2 ? 'spark' : 'knob')).join('') } },

  radio: { group: 'Online', also: 'stations stream live', draw: () => box(5, 5, 150, 34, 'sunk', 2) + each(29, (i) => line(12 + i * 4.9, 9, 12 + i * 4.9, i % 4 ? 15 : 21, 'line dim')) + box(92, 7, 1.8, 30, 'spark') + say(12, 28, 34, 'text', 5) + say(104, 29, 28) + each(4, (i) => { const x = 5 + (i % 2) * 76, y = 45 + (i >> 1) * 26; return box(x, y, 74, 22, 'soft', 2) + box(x, y, 2.4, 22, 'accent') + say(x + 9, y + 6, 26 + odd(i) * 18, 'text', 4) + say(x + 9, y + 14, 38, 'dim', 2.5) }) },
  pods: { group: 'Online', also: 'shows episodes', draw: () => pic(6, 6, 7, 32) + path('M22 14a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0v-5a4 4 0 0 1 4-4M15 23a7 7 0 0 0 14 0M22 30v4', 'line pale') + say(45, 10, 60, 'text', 6) + say(45, 21, 84) + say(45, 28, 70) + each(3, (i) => { const y = 47 + i * 17; return box(5, y, 150, 14.5, 'sunk', 2) + dot(14, y + 7.2, 4.6, 'hoop') + path(`M12.8 ${y + 5}V${y + 9.4}L16.4 ${y + 7.2}Z`, 'fill text') + say(24, y + 3.4, 56 + odd(i) * 30, 'text') + say(24, y + 9.4, 110, 'track', 2) + say(24, y + 9.4, [74, 32, 0][i], 'accent', 2) }) },

  history: { group: 'Yours', also: 'stats plays recap timeline', draw: () => each(8, (r) => say(6, 9 + r * 11.4, 11, 'dim') + each(22, (i) => dot(25 + i * 6.05, 10.5 + r * 11.4, 0.5 + (odd(i + r * 22) > 0.35 ? odd(i + r * 22, 2) * 2.3 : 0), odd(i, r + 2) > 0.8 ? 'text' : 'accent'))) + dot(109.7, 78.9, 4.6, 'ring') },
  wants: { group: 'Yours', also: 'wishlist missing songs to get', draw: () => box(6, 6, 34, 11, 'edge', 2) + path('M12 11.5H18M15 8.5V14.5', 'line accent') + say(21, 10, 14, 'text') + each(4, (i) => { const y = 24 + i * 18.5; return box(5, y, 150, 16, 'sunk', 2) + path(`M14 ${y + 12}l-4.6-4.6a2.7 2.7 0 0 1 4.6-2.7a2.7 2.7 0 0 1 4.6 2.7Z`, i === 0 ? 'fill love' : 'line dim') + say(26, y + 4, 46 + odd(i) * 34, 'text', 3.5) + say(26, y + 10.4, 30 + odd(i, 2) * 18, 'dim', 2.5) }) },
  lunaris: { group: 'Yours', also: 'mascot assistant chat ai companion', draw: () => { const o = Object.values(who.own)[0]; return box(0, 0, 66, 100, 'sunk', 0) + (o ? face(o.src, o.face) : '') + each(3, (i) => { const me = i === 1, w = [70, 48, 78][i], y = [8, 36, 56][i], h = [22, 14, 30][i], x = me ? 154 - w : 74; return box(x, y, w, h, me ? 'accent' : 'soft lit', 4) + each([2, 1, 3][i], (k) => say(x + 6, y + 5.5 + k * 8, w - 12 - odd(k + i) * 22, me ? 'ink' : 'text')) }) + box(74, 90, 80, 7, 'edge', 2) } },
}
/** A whole arrangement, drawn small. Each pane keeps the top left of its picture, except the player, which is far too flat for its own. */
export function plan(p: Partial<Record<Kind, readonly number[]>>) {
  const W = 320, H = 180, all = Object.entries(p) as [Kind, readonly number[]][]
  return new Markup(`<svg class="mini plan" viewBox="0 0 ${W} ${H}" aria-hidden="true">${all.map(([k, [l, t, r, b]]) => {
    const x = l * W + 2, y = t * H + 2, w = (r - l) * W - 4, h = (b - t) * H - 4
    const inside = k === 'play' ? pic(2, 4, 4, h - 8) + say(h + 2, 5, 60, 'text', 5) + say(h + 2, 13, 36, 'accent') + each(46, (i) => { const v = 2 + 9 * odd(i, 3) * (0.5 + 0.5 * Math.sin(i / 4)); return box(h + 2 + i * ((w - h - 8) / 46), h - 8 - v / 2, 2.4, v, i < 14 ? 'text' : 'accent') }) + dot(w - 40, 9, 5, 'hoop') : `<svg y="6" width="${n2(w)}" height="${n2(h - 6)}" viewBox="0 0 160 100" preserveAspectRatio="xMinY${k === 'wall' || k === 'tempo' ? 'Max' : 'Min'} slice">${PICTURES[k].draw()}</svg>`
    return `<svg x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}"><rect width="100%" height="100%" rx="3" class="pn"/>${k === 'play' ? '' : `<rect width="100%" height="6" class="hd"/>`}${inside}</svg>`
  }).join('')}</svg>`)
}
/** Their face, and a bit around it. */
function face(src: string, f: { x: number; y: number; w: number; h: number }) {
  return html`<foreignObject x="0" y="0" width="66" height="100"><i class="face" style="background-image:url('${src}');background-size:${n2(78 / f.w)}% auto;background-position:${n2(clampPart((f.x + f.w / 2 - f.w / 1.56) / (1 - f.w / 0.78)))}% ${n2(Math.max(0, f.y) * 100)}%"></i></foreignObject>`.html
}
const clampPart = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) * 100 : 50)

export const picture = (k: Kind) => new Markup(`<svg class="mini" viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${PICTURES[k].draw()}</svg>`)
