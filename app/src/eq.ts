// The equalizer's sums: its bands and their curve, presets, and reading and writing what other equalizers use. The sums are the ones the
// engine uses (src-tauri/src/audio/dsp.rs), so what's drawn is what's heard. The window for it is in eqedit.ts.
import type { Band } from './backend'
import { clamp, html } from './dom'
import type { Preset } from './store'

export const MOST = 32, LOW = 20, HIGH = 20000
const RATE = 48000
export const TYPES: Record<Band['kind'], string> = { bell: 'Peak', lowshelf: 'Low shelf', highshelf: 'High shelf', lowpass: 'Low pass', highpass: 'High pass', notch: 'Notch', bandpass: 'Band pass' }
export const SIDES: Record<Band['side'], string> = { both: 'Both', left: 'Left', right: 'Right' }
/** Whether it lifts and lowers, and whether it can be steeper. */
export const lifts = (b: Band) => b.kind === 'bell' || b.kind === 'lowshelf' || b.kind === 'highshelf', steeps = (b: Band) => b.kind === 'lowpass' || b.kind === 'highpass'
export const band = (v: Partial<Band> = {}): Band => ({ on: true, kind: 'bell', hz: 1000, db: 0, q: 1.41, side: 'both', steep: 1, ...v })

type Curve = [b0: number, b1: number, b2: number, a0: number, a1: number, a2: number]
/** The curves a band is made of. None if it wouldn't change anything. */
function curves(b: Band): Curve[] {
  if (!b.on || (lifts(b) && !b.db) || (b.hz > RATE * 0.45 && b.kind !== 'lowshelf')) return []
  const w = (2 * Math.PI * Math.min(b.hz, RATE * 0.45)) / RATE, c = Math.cos(w), A = 10 ** (b.db / 40), n = steeps(b) ? clamp(b.steep, 1, 4) : 1
  return Array.from({ length: n }, (_, i): Curve => {
    const q = n === 1 ? b.q : (0.5 / Math.cos((Math.PI * (2 * i + 1)) / (4 * n))) * (i === n - 1 ? b.q * Math.SQRT2 : 1), k = Math.sin(w) / (2 * q)
    if (b.kind === 'bell') return [1 + k * A, -2 * c, 1 - k * A, 1 + k / A, -2 * c, 1 - k / A]
    if (b.kind === 'highpass') return [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + k, -2 * c, 1 - k]
    if (b.kind === 'lowpass') return [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + k, -2 * c, 1 - k]
    if (b.kind === 'notch') return [1, -2 * c, 1, 1 + k, -2 * c, 1 - k]
    if (b.kind === 'bandpass') return [k, 0, -k, 1 + k, -2 * c, 1 - k]
    const s = b.kind === 'lowshelf' ? 1 : -1, d = c * s, p = A + 1, m = A - 1, r = 2 * Math.sqrt(A) * k
    return [A * (p - m * d + r), s * 2 * A * (m - p * d), A * (p - m * d - r), p + m * d + r, s * -2 * (m + p * d), p + m * d - r]
  })
}
/** How much the bands together lift a pitch, in decibels. Working out the curves once makes drawing a long line of them quick. */
export function lifter(bands: Band[], side: 'left' | 'right' = 'left') {
  const l = bands.filter((b) => b.side === 'both' || b.side === side).flatMap(curves)
  return (hz: number) => {
    const v = (2 * Math.PI * hz) / RATE, c1 = Math.cos(v), s1 = Math.sin(v), c2 = Math.cos(2 * v), s2 = Math.sin(2 * v)
    let db = 0
    for (const [a, b, c, d, e, f] of l) db += 10 * Math.log10(Math.max(1e-12, (a + b * c1 + c * c2) ** 2 + (b * s1 + c * s2) ** 2) / ((d + e * c1 + f * c2) ** 2 + (e * s1 + f * s2) ** 2))
    return db
  }
}
export const along = (x: number) => LOW * (HIGH / LOW) ** x, place = (hz: number) => Math.log(hz / LOW) / Math.log(HIGH / LOW)
/** How far everything's turned down to make room for what's lifted. */
export const room = (bands: Band[]) => {
  const at = [...Array.from({ length: 160 }, (_, i) => along(i / 159)), ...bands.map((b) => b.hz)]
  return Math.max(0, ...(['left', 'right'] as const).flatMap((s) => at.map(lifter(bands, s))))
}

// ---- layouts: bands evenly spread, for shaping by hand
const THIRDS = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000]
export const LAYOUTS: Record<number, [hz: number[], q: number]> = {
  5: [[60, 230, 910, 3600, 14000], 0.71], 10: [[31.25, 62.5, 125, 250, 500, 1000, 2000, 4000, 8000, 16000], 1.41],
  15: [[25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000], 1.2], 31: [THIRDS, 2.2],
}
/** How wide they are was measured: any narrower and the curve ripples between them. Bands in a layout that come as close as they can to a curve. */
export function follows(n: number, want: (hz: number) => number): Band[] {
  const [at, q] = LAYOUTS[n]
  return meet(at.map((hz) => band({ hz, q })), at.map(want))
}
/** Lifts and lowers bands until the curve goes through a height for each of them. Neighbors overlap, so each in turn makes up what the others
 *  leave, which settles however wide they are. What one adds to another isn't quite in step with its height, so that's worked out a few times. */
export function meet(bands: Band[], goal: number[]): Band[] {
  const l = bands.map((b) => ({ ...b })), move = l.map((b, i) => ({ b, i })).filter(({ b }) => b.on && lifts(b)), db = 5
  const share = move.map(({ b }) => { const f = lifter([{ ...b, db, side: 'both' }]); return move.map((o) => f(o.b.hz) / db) })
  for (let round = 0; round < 5; round++) {
    const left = move.map(({ b, i }) => goal[i] - lifter(l, b.side === 'right' ? 'right' : 'left')(b.hz)), add = move.map(() => 0)
    for (let n = 0; n < 60; n++) for (let k = 0; k < move.length; k++) {
      let rest = left[k]
      for (let j = 0; j < move.length; j++) if (j !== k && (move[j].b.side === 'both' || move[k].b.side === 'both' || move[j].b.side === move[k].b.side)) rest -= share[j][k] * add[j]
      add[k] = clamp(rest / Math.max(0.3, share[k][k]), -24 - move[k].b.db, 24 - move[k].b.db)
    }
    move.forEach(({ b }, k) => (b.db = clamp(b.db + add[k], -24, 24)))
  }
  return l.map((b) => ({ ...b, db: Math.round(b.db * 10) / 10 }))
}

// ---- presets
export const ten = (eq: number[], pre = 0) => ({ pre, bands: LAYOUTS[10][0].map((hz, i) => band({ hz, db: eq[i] ?? 0, q: Math.SQRT2 })) })
export const PRESETS: Preset[] = [
  { name: 'Flat', ...ten([]) },
  { name: 'Deep', ...ten([6, 5, 3.5, 1]) },
  { name: 'Punch', ...ten([2, 5, 4, -1, -1.5, 0, 1, 2, 1, 0]) },
  { name: 'Smile', ...ten([5, 4, 2, 0, -2, -2, 0, 2, 4, 5]) },
  { name: 'Voices', ...ten([-4, -3, -1, 0, 1.5, 3, 3.5, 2, 0, -1]) },
  { name: 'Air', ...ten([0, 0, 0, 0, 0, 0, 1, 2, 4, 6]) },
  { name: 'Warm', ...ten([1, 2, 3, 2.5, 1, 0, -1, -2, -3, -3.5]) },
  { name: 'Late at night', ...ten([-7, -5, -3, 0, 1, 1.5, 2, 1, 0, -2]) },
  { name: 'Small speakers', ...ten([-9, -4, 3, 3, 1, 0, 0, 1, 2, 1]) },
  { name: 'Quiet listening', ...ten([7, 5, 2.5, 0, -0.5, 0, 0, 1, 3.5, 5]) },
]
/** A preset's curve, small. */
export const small = (bands: Band[]) => { const f = lifter(bands), d = Array.from({ length: 65 }, (_, i) => `${i ? 'L' : 'M'}${i} ${clamp(15 - f(along(0.02 + (i / 64) * 0.95)) * 1.5, 1, 29).toFixed(1)}`).join(''); return html`<svg viewBox="0 0 64 30" aria-hidden="true"><path d="${d}"/></svg>` }

// ---- Equalizer APO's way of writing it down, which Peace and AutoEq use too
const CODE: Record<string, Band['kind']> = { PK: 'bell', PEQ: 'bell', MODAL: 'bell', LS: 'lowshelf', LSC: 'lowshelf', LSQ: 'lowshelf', HS: 'highshelf', HSC: 'highshelf', HSQ: 'highshelf', LP: 'lowpass', LPQ: 'lowpass', HP: 'highpass', HPQ: 'highpass', NO: 'notch', BP: 'bandpass' }
const NAMES: Record<Band['kind'], string> = { bell: 'PK', lowshelf: 'LSC', highshelf: 'HSC', lowpass: 'LPQ', highpass: 'HPQ', notch: 'NO', bandpass: 'BP' }
/** A number, whether it's written 1,000.5 or 1000,5. */
const num = (s: string | undefined) => { if (!s) return NaN; return Number(/,\d{3}(\D|$)/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.')) }
/** What an equalizer setting says, and how many of its lines mean something Nocturne can't do. Null if there's nothing in it. */
export function readEq(text: string): { bands: Band[]; pre: number; lost: number } | null {
  let pre = 0, lost = 0, found = false, side: Band['side'] | null = 'both'
  const bands: Band[] = []
  for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^([A-Za-z]+)\s*\d*\s*:\s*(.*)$/)
    if (!m) { lost++; continue }
    const what = m[1].toLowerCase(), rest = m[2]
    if (what === 'channel') { const l = rest.toUpperCase().split(/[\s,]+/), has = (...n: string[]) => l.some((x) => n.includes(x)); side = has('ALL') || (has('L', '1') && has('R', '2')) ? 'both' : has('L', '1') ? 'left' : has('R', '2') ? 'right' : null }
    // For speakers that aren't there.
    else if (side === null) lost++
    else if (what === 'preamp') { const v = num(rest.match(/-?[\d.,]+/)?.[0]); if (Number.isFinite(v)) { pre += v; found = true } }
    else if (what === 'filter') {
      const f = rest.match(/^(ON|OFF)\s+([A-Z]+)\b(.*)$/i)
      if (!f || f[2].toUpperCase() === 'NONE') { if (!f) lost++; continue }
      const kind = CODE[f[2].toUpperCase()], get = (r: RegExp) => num(f[3].match(r)?.[1]), hz = get(/Fc\s+([\d.,]+)/i), db = get(/Gain\s+([-+]?[\d.,]+)/i), wide = get(/BW\s+Oct\s+([\d.,]+)/i), q = get(/\bQ\s+([\d.,]+)/i)
      if (!kind || !(hz > 0)) { lost++; continue }
      bands.push(band({ on: f[1].toUpperCase() === 'ON', kind, side, hz: clamp(hz, 10, 24000), db: Number.isFinite(db) ? clamp(db, -30, 30) : 0, q: clamp(q > 0 ? q : wide > 0 ? Math.sqrt(2 ** wide) / (2 ** wide - 1) : kind === 'notch' ? 30 : Math.SQRT1_2, 0.1, 30) }))
      found = true
    } else if (what === 'graphiceq') {
      const at = [...rest.matchAll(/([\d.]+)\s+(-?[\d.]+)/g)].map((x) => [Number(x[1]), Number(x[2])]).filter(([hz]) => hz > 0).sort((a, b) => a[0] - b[0])
      if (!at.length) { lost++; continue }
      const want = (hz: number) => { const i = at.findIndex((x) => x[0] >= hz); if (i < 0) return at.at(-1)![1]; if (!i) return at[0][1]; const [a, b] = [at[i - 1], at[i]]; return a[1] + (b[1] - a[1]) * (Math.log(hz / a[0]) / Math.log(b[0] / a[0])) }
      bands.push(...follows(31, want).map((b) => ({ ...b, side: side ?? 'both' }))); found = true
    } else if (!['device', 'stage', 'eval'].includes(what)) lost++
  }
  lost += Math.max(0, bands.length - MOST)
  return found ? { bands: bands.slice(0, MOST), pre: clamp(pre, -30, 30), lost } : null
}
export function writeEq(bands: Band[], pre: number): string {
  const out = [`Preamp: ${pre.toFixed(1)} dB`], root = Math.SQRT1_2
  let side: Band['side'] = 'both', n = 0
  // Side by side it would take a line to say whose turn it is before every one, so each side's are kept together.
  for (const s of ['both', 'left', 'right'] as const) for (const b of bands.filter((x) => x.side === s)) {
    if (s !== side) { out.push(`Channel: ${s === 'left' ? 'L' : 'R'}`); side = s }
    const say = (q: number) => out.push(`Filter ${++n}: ${b.on ? 'ON' : 'OFF'} ${NAMES[b.kind]} Fc ${+b.hz.toFixed(2)} Hz${lifts(b) ? ` Gain ${b.db.toFixed(1)} dB` : ''} Q ${+q.toFixed(3)}`)
    if (!steeps(b) || b.steep < 2) say(b.q)
    // It only has gentle passes, but several of them make a steep one.
    else for (let i = 0; i < b.steep; i++) say((0.5 / Math.cos((Math.PI * (2 * i + 1)) / (4 * b.steep))) * (i === b.steep - 1 ? b.q / root : 1))
  }
  return out.join('\r\n') + '\r\n'
}
