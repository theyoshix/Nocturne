// The game itself, without a single picture: who's fighting whom, who gets hurt, and who gets stronger. It's told when a beat lands and how the
// music sounds, and scene.ts draws whatever's here. Everything happens on the beat. x counts dots from the middle, y from the floor up.
import type { Fighter, Save } from './save'

export type Kind = 'static' | 'hum' | 'clip' | 'boss'
/** How tough each kind is, how hard it hits, what it's worth, how wide it is, how high it floats, and how many beats it takes to get there. */
export const KINDS: Record<Kind, { hp: number; hits: number; worth: number; wide: number; tall: number; up: number; beats: number }> = {
  static: { hp: 9, hits: 2, worth: 2, wide: 26, tall: 50, up: 0, beats: 12 },
  hum: { hp: 16, hits: 3, worth: 3, wide: 26, tall: 66, up: 34, beats: 16 },
  clip: { hp: 30, hits: 4, worth: 5, wide: 36, tall: 56, up: 0, beats: 20 },
  boss: { hp: 240, hits: 9, worth: 45, wide: 84, tall: 190, up: 0, beats: 14 },
}
export interface Foe { id: number; kind: Kind; x: number; from: number; to: number; /** How far into its hop it is, 0 to 1. */ hop: number; hp: number; max: number; depth: number; hurt: number; /** How long it's been beaten, or -1. */ gone: number; bites: number; bit: number; by: string }
export interface Shot { kind: 'note' | 'blob'; by: string; x: number; y: number; fx: number; fy: number; at: number; long: number; foe: number; hurt: number }
export interface Bolt { x: number; y: number; seed: number; age: number }
export interface Tag { x: number; y: number; say: string; big: boolean; ours: boolean; age: number }
export interface Bit { x: number; y: number; vx: number; vy: number; age: number; long: number; shade: number }
export interface Hero { id: string; name: string; /** Stands and sings. The other one sits, and throws. */ sings: boolean; x: number; y: number; me: Fighter; hp: number; hurt: number; /** How long ago they last did something. */ acted: number; cast: number }
/** What the music's doing. */
export interface Sound { beat: boolean; pace: number; loud: number; bands: ArrayLike<number>; dim: number; hit: number; on: boolean }

const GROW = 1.17
export const need = (lv: number) => Math.round(16 * 1.25 ** (lv - 1) + 8 * (lv - 1))
export const health = (lv: number) => Math.round(40 * GROW ** (lv - 1))
export const power = (lv: number) => 4 * GROW ** (lv - 1)
/** How many bosses it takes altogether to get past a depth: one at first, and one more each for every four further down. */
export const bossesFor = (depth: number) => { let n = 0; for (let d = 1; d <= depth; d++) n += 1 + Math.floor((d - 1) / 4); return n }
/** What they learn, and when. */
export const SKILLS: [lv: number, name: string][] = [[3, 'Lightning'], [6, 'Harmony'], [10, 'Chain lightning']]
const has = (h: Hero, k: number) => h.me.lv >= SKILLS[k][0]

export function engine(save: Save, dice = Math.random) {
  let next = 1, since = 0, count = 0, threat = 0, quietly = 99, /** Seconds since the last boss, and since they were knocked down. */ calm = 30, was = 0, zapped = 0
  const g = {
    foes: [] as Foe[], shots: [] as Shot[], bolts: [] as Bolt[], tags: [] as Tag[], bits: [] as Bit[], heroes: [] as Hero[],
    /** The ring that goes out from them on a drop: how old it is. */ ring: 9, down: 0, /** What's just happened, for the scene to say. */ news: [] as string[], wide: 480, save,
    get boss() { return g.foes.find((f) => f.kind === 'boss' && f.gone < 0) ?? null },
    /** Who's here. Everyone keeps what they've learned, whether they're out or not. */
    team(l: Pick<Hero, 'id' | 'name' | 'sings' | 'x' | 'y'>[]) {
      g.heroes = l.map((n) => { const was = g.heroes.find((h) => h.id === n.id); if (was) return Object.assign(was, n); const me = (save.team[n.id] ??= { lv: 1, xp: 0 }); return { ...n, me, hp: health(me.lv), hurt: 9, acted: 9, cast: 9 } })
    },
    /** Points for everybody, and most of them for whoever did it. */
    learn(xp: number, by?: string) {
      for (const h of g.heroes) {
        h.me.xp += xp * (g.heroes.length < 2 || h.id === by ? 1 : 0.6)
        while (h.me.xp >= need(h.me.lv)) {
          h.me.xp -= need(h.me.lv); h.me.lv++; h.hp = health(h.me.lv)
          const new_ = SKILLS.find(([lv]) => lv === h.me.lv)
          g.news.push(`${h.name}: level ${h.me.lv}${new_ && h.sings ? `, ${new_[1]}` : ''}`)
          tag(h.x, over(h), 'LV UP', true, true); burst(h.x, h.y + 80, 26, 2)
        }
      }
    },
    /** A click: a small bolt of your own. */
    zap(x: number) {
      if (zapped < 0.2 || g.down > 0) return
      const f = alive().sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0], h = g.heroes[0]
      if (!f || !h || Math.abs(f.x - x) > KINDS[f.kind].wide + 24) return
      zapped = 0; strike(f, power(h.me.lv) * 0.8, h.id)
    },
    /** Goes on by `dt` seconds. While the music's paused nothing moves, so nobody's hurt while you're away from it. */
    step(dt: number, s: Sound) {
      if (!s.on) return
      since += dt; calm += dt; zapped += dt; g.ring += dt
      for (const h of g.heroes) { h.hurt += dt; h.acted += dt; h.cast += dt }
      for (const l of [g.bolts, g.tags, g.bits]) for (const e of l) e.age += dt
      for (const b of g.bits) { b.vy -= 240 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y < 0) { b.y = 0; b.vy *= -0.4; b.vx *= 0.6 } }
      for (const f of g.foes) {
        f.hurt += dt; f.bit += dt
        if (f.gone >= 0) { f.gone += dt; continue }
        f.hop = Math.min(1, f.hop + dt / 0.3); f.x = f.from + (f.to - f.from) * (1 - (1 - f.hop) ** 2)
      }
      for (const b of g.shots) { b.at += dt / b.long; if (b.at >= 1) { const f = g.foes.find((x) => x.id === b.foe && x.gone < 0); if (f) { harm(f, b.hurt, b.by); if (b.kind === 'blob') for (const o of alive()) if (o !== f && Math.abs(o.x - f.x) < 70) harm(o, b.hurt * 0.5, b.by) } burst(b.x, b.y, 5, b.kind === 'blob' ? 1 : 0) } }
      g.shots = g.shots.filter((b) => b.at < 1); g.bolts = g.bolts.filter((b) => b.age < 0.3); g.tags = g.tags.filter((t) => t.age < 0.9); g.bits = g.bits.filter((b) => b.age < b.long); g.foes = g.foes.filter((f) => f.gone < 0.5)
      // A drop: everything on the road gets some of it.
      if (s.hit > was + 0.35 && !g.down) { g.ring = 0; for (const h of g.heroes) h.cast = 0; for (const f of alive()) harm(f, g.heroes.reduce((sum, h) => sum + power(h.me.lv), 0) * (f.kind === 'boss' ? 7 : 5), g.heroes[0]?.id ?? '') }
      was = s.hit
      // It builds up, and something large has heard it. Without drops there's one every so often.
      quietly = s.dim > 0.3 ? quietly + dt : 0
      if (!g.boss && !g.down && ((quietly > 0.3 && calm > 25) || calm > 100)) { spawn('boss'); calm = 0; g.news.push('Feedback') }
      // Music without a beat to go by has a slow one of its own.
      if (s.beat ? since > 0.22 : since > Math.max(0.7, 1.7 / Math.max(0.5, s.pace || 1.6))) { since = 0; pulse(s) }
    },
  }
  /** Just over somebody's head. */
  const over = (h: Hero) => h.y + (h.sings ? 246 : 116)
  const alive = () => g.foes.filter((f) => f.gone < 0)
  const front = () => Math.max(-g.wide * 0.6, ...g.heroes.map((h) => h.x))
  const tag = (x: number, y: number, say: string, big = false, ours = false) => { g.tags.push({ x: x + (dice() - 0.5) * 20, y, say, big, ours, age: 0 }); if (g.tags.length > 24) g.tags.shift() }
  const burst = (x: number, y: number, n: number, shade: number) => { for (let i = 0; i < n && g.bits.length < 220; i++) g.bits.push({ x, y, vx: (dice() - 0.5) * 260, vy: dice() * 190, age: 0, long: 0.4 + dice() * 0.7, shade }) }
  function spawn(kind: Kind) {
    const k = KINDS[kind], hp = k.hp * GROW ** (save.depth - 1), x = g.wide + k.wide + 20
    g.foes.push({ id: next++, kind, x, from: x, to: x, hop: 1, hp, max: hp, depth: save.depth, hurt: 9, gone: -1, bites: 0, bit: 9, by: '' })
  }
  function harm(f: Foe, by: number, who: string) {
    if (f.gone >= 0) return
    const great = dice() < 0.12, n = by * (0.85 + dice() * 0.3) * (great ? 2 : 1), k = KINDS[f.kind]
    f.hp -= n; f.hurt = 0; f.by = who
    tag(f.x, k.up + k.tall + 8, String(Math.max(1, Math.round(n))), great)
    if (f.hp > 0) return
    f.gone = 0; save.kills++
    burst(f.x, k.up + k.tall / 2, f.kind === 'boss' ? 90 : 16, 1)
    // Those that sat on a level they've outgrown are worth less, so going deeper always pays.
    g.learn(k.worth * GROW ** (f.depth - 1), who)
    if (f.kind === 'boss') { save.bosses++; if (save.bosses >= bossesFor(save.depth)) { save.depth++; g.news.push(`Depth ${save.depth}`) } }
  }
  function strike(f: Foe, by: number, who: string) { const k = KINDS[f.kind]; g.bolts.push({ x: f.x, y: k.up + k.tall * 0.6, seed: dice() * 99, age: 0 }); harm(f, by, who) }
  function throws(h: Hero, f: Foe, by: number, kind: Shot['kind']) { const k = KINDS[f.kind]; g.shots.push({ kind, by: h.id, x: h.x, y: h.y, fx: h.x + (h.sings ? -24 : 20), fy: h.y + (h.sings ? 178 : 52), at: 0, long: kind === 'note' ? 0.24 + Math.abs(f.x - h.x) / 2600 : 0.5, foe: f.id, hurt: by }); h.acted = 0; void k }

  /** One beat. */
  function pulse(s: Sound) {
    count++
    // They were too many. Nothing's lost by it: everybody backs off for two bars, and then it goes on.
    if (g.down > 0) { g.down--; for (const f of alive()) { f.from = f.x; f.to = Math.min(g.wide + 200, f.x + 90); f.hop = 0 } if (!g.down) for (const h of g.heroes) h.hp = health(h.me.lv); return }
    const on = alive().sort((a, b) => a.x - b.x)
    for (const [i, f] of on.entries()) {
      const k = KINDS[f.kind], stop = front() + 96 + k.wide + Math.min(i, 5) * 34, step = (g.wide - front()) / k.beats
      if (f.x > stop + 4) { f.from = f.x; f.to = Math.max(stop, f.x - step); f.hop = 0; continue }
      if (++f.bites % (f.kind === 'boss' ? 4 : 2)) continue
      f.bit = 0
      const h = g.heroes[Math.floor(dice() * g.heroes.length)]
      if (!h) continue
      const n = k.hits * GROW ** (f.depth - 1); h.hp -= n; h.hurt = 0; tag(h.x, over(h), String(Math.max(1, Math.round(n))), false, true)
    }
    // Quiet parts are for catching their breath.
    for (const h of g.heroes) { const most = health(h.me.lv); h.hp = Math.min(most, h.hp + most * (s.loud < 0.22 ? 0.05 : 0.008)) }
    if (g.heroes.some((h) => h.hp <= 0)) { g.down = 8; g.shots = []; for (const h of g.heroes) h.hp = Math.max(0, h.hp); return }
    // Whoever's nearest is seen to first. They're let onto the road before anybody does anything about it.
    const near = on.filter((f) => f.x - KINDS[f.kind].wide < front() + (g.wide - front()) * 0.66), first = near[0]
    if (first) for (const h of g.heroes) {
      const by = power(h.me.lv)
      if (h.sings) {
        throws(h, first, by, 'note')
        if (has(h, 1) && near[1] && count % 2 === 0) throws(h, near[1], by * 0.7, 'note')
        if (has(h, 0) && count % 4 === 0) { h.cast = 0; const l = near.slice().sort((a, b) => b.hp - a.hp); for (const [i, f] of l.slice(0, has(h, 2) ? 3 : 1).entries()) strike(f, by * (i ? 1.4 : 2.4), h.id) }
      } else if (count % 2) throws(h, near[Math.min(1, near.length - 1)], by * 1.3, 'blob')
    }
    // The louder it is, the more of them come, and what it sounds like decides which.
    threat += 0.16 + 0.72 * s.loud
    if (threat > 1 && on.length < 7) {
      threat = 0
      const b = s.bands, low = (b[0] + b[1]) / 2, mid = (b[2] + b[3] + b[4]) / 3 * 1.15, high = (b[5] + b[6] + b[7]) / 3 * 1.5, r = dice() * (low + mid + high + 0.01)
      spawn(r < low * 0.6 ? 'clip' : r < low * 0.6 + mid ? 'hum' : 'static')
    }
  }
  return g
}
export type Game = ReturnType<typeof engine>
