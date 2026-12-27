// What's kept of the game between two visits: how strong everybody is, and how far they've come. It's for whoever has a mascot that says `game`.
import { backend } from '../backend'
import { lib } from '../library'

export interface Fighter { lv: number; xp: number }
export interface Save { /** How deep they are, how many they've beaten, and how many of those were bosses. */ depth: number; kills: number; bosses: number; team: Record<string, Fighter>; /** Seconds of music played, when they were last looked at. */ heard: number }

let kept: Save | null = null
const count = (v: unknown, least: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(least, v) : least)
/** How long everything's been played for altogether. It's what they train on while nobody's watching, so it also counts with the window away. */
export const heard = () => lib.all.reduce((sum, t) => sum + t.plays * t.duration, 0)

export function wake(raw: string | undefined) {
  try {
    const s = JSON.parse(raw ?? '') as Partial<Save>
    kept = { depth: count(s.depth, 1), kills: count(s.kills, 0), bosses: count(s.bosses, 0), heard: count(s.heard, 0), team: Object.fromEntries(Object.entries(s.team ?? {}).map(([id, f]) => [id, { lv: Math.round(count(f?.lv, 1)), xp: count(f?.xp, 0) }])) }
  } catch { kept = null }
}
export const load = (): Save => (kept ??= { depth: 1, kills: 0, bosses: 0, team: {}, heard: heard() })
export function keep() { if (kept) { kept.heard = heard(); backend.save('game', JSON.stringify(kept)) } }
