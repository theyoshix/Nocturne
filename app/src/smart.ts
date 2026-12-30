// Playlists. Yours are a list of songs; smart ones are a few rules, worked out afresh every time the collection changes.
import type { RawList } from './backend'
import { many } from './dom'
import { keyName, type SortKey, type Track } from './library'

type Words = 'title' | 'artist' | 'album' | 'genre' | 'format' | 'key'
type Numbers = 'year' | 'bpm' | 'plays' | 'month' | 'skips' | 'rating' | 'minutes' | 'kbps' | 'energy' | 'range'
type Days = 'added' | 'played'
export type Field = Words | Numbers | Days | 'love' | 'flaw'
export type Op = 'is' | 'not' | 'has' | 'hasnt' | '>=' | '<=' | '=' | 'within' | 'before' | 'yes' | 'no'
export interface Rule { f: Field; op: Op; v: string | number }
export interface Smart { all: boolean; rules: Rule[]; by: SortKey | 'random'; down: boolean; /** 0 is all of them. */ most: number }
/** Those that come with Nocturne have ids below nought, and can't be changed. */
export interface List { id: number; name: string; smart: Smart | null; ids: number[] }

const TEXT: Partial<Record<Op, string>> = { is: 'is', not: 'isn’t', has: 'contains', hasnt: 'doesn’t contain' }, NUM: Partial<Record<Op, string>> = { '>=': 'at least', '<=': 'at most', '=': 'exactly' }, DAY: Partial<Record<Op, string>> = { within: 'in the last', before: 'not in the last' }
export const FIELDS: Record<Field, { name: string; ops: Partial<Record<Op, string>>; unit?: string; get(t: Track): string | number }> = {
  title: { name: 'Title', ops: TEXT, get: (t) => t.title }, artist: { name: 'Artist', ops: TEXT, get: (t) => `${t.artist}\n${t.album.artist}` }, album: { name: 'Album', ops: TEXT, get: (t) => t.album.title }, genre: { name: 'Genre', ops: TEXT, get: (t) => t.genre }, format: { name: 'Format', ops: TEXT, get: (t) => t.format },
  rating: { name: 'Stars', ops: NUM, get: (t) => t.rating }, love: { name: 'Heart', ops: { yes: 'given', no: 'not given' }, get: (t) => Number(t.love) },
  plays: { name: 'Plays', ops: NUM, get: (t) => t.plays }, month: { name: 'Plays, 30 days', ops: NUM, get: (t) => t.month }, skips: { name: 'Skips', ops: NUM, get: (t) => t.skips }, played: { name: 'Played', ops: DAY, unit: 'days', get: (t) => t.played || 0 }, added: { name: 'Added', ops: DAY, unit: 'days', get: (t) => t.added },
  year: { name: 'Year', ops: NUM, get: (t) => t.year }, bpm: { name: 'Tempo', ops: NUM, unit: 'bpm', get: (t) => t.bpm }, energy: { name: 'Energy', ops: NUM, get: (t) => t.energy }, key: { name: 'Key', ops: TEXT, get: (t) => keyName(t.key) }, range: { name: 'Dynamic range', ops: NUM, get: (t) => t.range }, minutes: { name: 'Length', ops: NUM, unit: 'min', get: (t) => t.duration / 60 }, kbps: { name: 'Quality', ops: NUM, unit: 'kbps', get: (t) => t.kbps }, flaw: { name: 'File', ops: { yes: 'looks fake', no: 'looks genuine' }, get: (t) => t.flaw },
}
function test({ f, op, v }: Rule): (t: Track) => boolean {
  const { get } = FIELDS[f], say = String(v).trim().toLowerCase(), n = Number(v) || 0
  const lines = (t: Track) => String(get(t)).toLowerCase().split('\n'), since = Date.now() / 1000 - n * 86400
  switch (op) {
    case 'is': return (t) => lines(t).includes(say)
    case 'not': return (t) => !lines(t).includes(say)
    // A rule that's still being typed lets everything through.
    case 'has': return (t) => !say || lines(t).some((x) => x.includes(say))
    case 'hasnt': return (t) => !say || !lines(t).some((x) => x.includes(say))
    case '>=': return (t) => Number(get(t)) >= n
    // Nought means nobody wrote it down, which isn't the same as very old or very slow.
    case '<=': return (t) => Number(get(t)) <= n && (!['year', 'bpm', 'kbps', 'energy', 'range'].includes(f) || !!get(t))
    case '=': return (t) => (f === 'minutes' ? Math.floor(Number(get(t))) : Number(get(t))) === n
    case 'within': return (t) => Number(get(t)) >= since
    case 'before': return (t) => Number(get(t)) < since
    case 'yes': return (t) => !!get(t)
    case 'no': return (t) => !get(t)
  }
}
export const fits = (s: Smart) => { const l = s.rules.map(test); return (t: Track) => !l.length || (s.all ? l.every((f) => f(t)) : l.some((f) => f(t))) }
const one = (r: Rule) => { const f = FIELDS[r.f]; return `${f.name.toLowerCase()} ${f.ops[r.op]}${r.op === 'yes' || r.op === 'no' ? '' : ` ${r.v === '' ? '…' : r.v}${f.unit ? ` ${f.unit}` : ''}`}` }
/** The rules, read out. */
export const sayRules = (s: Smart) => { const t = s.rules.map(one).join(s.all ? ', and ' : ', or ') || 'every song'; return `${t.charAt(0).toUpperCase()}${t.slice(1)}${s.most ? `, ${many(s.most, 'song')} at most` : ''}` }

const smart = (id: number, name: string, by: SortKey, down: boolean, most: number, ...rules: Rule[]): List => ({ id, name, ids: [], smart: { all: true, rules, by, down, most } })
export const READY: List[] = [
  smart(-1, 'Loved', 'artist', false, 0, { f: 'love', op: 'yes', v: '' }),
  smart(-2, 'Four stars and up', 'rating', true, 0, { f: 'rating', op: '>=', v: 4 }),
  smart(-3, 'Most played', 'plays', true, 100, { f: 'plays', op: '>=', v: 1 }),
  smart(-7, 'On repeat', 'month', true, 50, { f: 'month', op: '>=', v: 3 }),
  smart(-4, 'Lately', 'played', true, 100, { f: 'played', op: 'within', v: 30 }),
  smart(-5, 'New here', 'added', true, 200, { f: 'added', op: 'within', v: 60 }),
  smart(-8, 'Forgotten', 'plays', true, 100, { f: 'plays', op: '>=', v: 5 }, { f: 'played', op: 'before', v: 90 }),
  smart(-6, 'Never played', 'added', true, 0, { f: 'plays', op: '=', v: 0 }),
]
export function fromRaw(l: RawList): List {
  let s: Smart | null = null
  try { const r = l.rules && (JSON.parse(l.rules) as Partial<Smart>); if (r) s = { all: r.all !== false, rules: (r.rules ?? []).filter((x) => x.f in FIELDS && x.op in FIELDS[x.f].ops), by: r.by ?? 'artist', down: !!r.down, most: Math.max(0, Number(r.most) || 0) } } catch { /* rules that can't be read are treated as none */ }
  return { id: l.id, name: l.name, ids: l.ids, smart: s }
}
