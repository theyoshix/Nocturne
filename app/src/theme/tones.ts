// Working with a color as numbers, for drawings that are made of materials and light. The colors themselves are tokens, as everywhere.
import { ink, parts, type Token } from './index'

export type Tone = readonly [number, number, number]
export const SHINE: Tone = [255, 255, 255], DARK: Tone = [0, 0, 0]
const seen = new Map<string, Tone>()
export const toneOf = (color: string): Tone => { let t = seen.get(color); if (!t) { const [r, g, b] = parts(color); t = [r, g, b]; if (seen.size > 300) seen.clear(); seen.set(color, t) } return t }
export const tone = (t: Token): Tone => toneOf(ink(t))
export const blend = (a: Tone, b: Tone, f: number): Tone => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
export const lighter = (a: Tone, f: number) => blend(a, SHINE, f)
export const darker = (a: Tone, f: number) => blend(a, DARK, f)
/** For drawing with. */
export const css = (t: Tone, a = 1) => `rgb(${Math.round(t[0])} ${Math.round(t[1])} ${Math.round(t[2])} / ${a})`
