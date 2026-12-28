// Where every star goes on the Star map. Systems: an artist's a sun, their albums are orbits and the songs on them planets, and genres are
// regions of the sky. Yours: what you play and love is in the middle, and what you don't is out at the edge. The pane's in panes/stars.ts.
import { clamp } from './dom'
import type { Album, Track } from './library'

export type MapKind = 'systems' | 'yours'
export interface Ring { album: Album; /** How far out it goes round. */ o: number; songs: Track[] }
export interface Sun { name: string; album: Album; x: number; y: number; /** As far as its last orbit. */ r: number; rings: Ring[]; region: Region; bpm: number; energy: number }
export interface Region { name: string; /** From 0, the calmest, to 1. It's what its color goes by. */ f: number; x: number; y: number; r: number; suns: Sun[]; n: number; /** Its slice, on the map that has slices. */ a: number; b: number }
/** Places are around 0, 0, from -w to w and from -h to h. */
export interface Sky { at: Map<Track, [number, number]>; regions: Region[]; suns: Sun[]; lanes: [Sun, Sun][]; w: number; h: number }

const TAU = Math.PI * 2, SUN = 14.5, FIRST = 28.5, STEP = 9.5, DAY = 86400
/** The size of a sun, beside its orbits. */
export const sunSize = SUN
/** How far out each part of Yours goes, and what it's called. */
export const PARTS: [number, string][] = [[0.34, 'Favorites'], [0.66, 'Now and then'], [0.97, 'Not lately']]
/** The same odd number every time for the same song, so nothing ever moves by itself. */
const odd = (id: number, by: number) => ((id * by) % 1009) / 1009
const mean = <T>(l: T[], f: (x: T) => number) => (l.length ? l.reduce((n, x) => n + f(x), 0) / l.length : 0)
/** The most genres that get a region. The smallest share one after that. */
const MOST = 14

/** The first of them, when a song has several. */
const kind = (t: Track) => (t.genre || t.album.genre).split(/[;/,|]/)[0].trim() || 'No genre'
const usual = (l: Track[]) => { const n = new Map<string, number>(); let best = '', most = 0; for (const t of l) { const k = kind(t), v = (n.get(k) ?? 0) + 1; n.set(k, v); if (v > most) { most = v; best = k } } return best }

function gather(all: Track[]): Region[] {
  const by = new Map<string, Track[]>()
  for (const t of all) { const k = t.album.artist || t.artist || 'Unknown artist', l = by.get(k); if (l) l.push(t); else by.set(k, [t]) }
  const suns = [...by].map(([name, l]) => {
    const albums = new Map<Album, Track[]>(); for (const t of l) { const s = albums.get(t.album); if (s) s.push(t); else albums.set(t.album, [t]) }
    // Someone with dozens of albums has them closer together, or they'd fill the sky.
    const n = albums.size, step = n > 5 ? (STEP * 5 * Math.sqrt(n / 5)) / n : STEP, heard = l.filter((t) => t.energy), beat = heard.filter((t) => t.bpm)
    const rings = [...albums].map(([album, songs]) => ({ album, songs: songs.sort((a, b) => a.disc - b.disc || a.no - b.no), o: 0 })).sort((a, b) => (a.album.year || 9999) - (b.album.year || 9999) || a.album.id - b.album.id)
    rings.forEach((r, i) => (r.o = FIRST + i * step))
    const plays = (r: Ring) => mean(r.songs, (t) => t.plays) + r.songs.length / 100, top = rings.reduce((a, b) => (plays(b) > plays(a) ? b : a))
    return { name, album: top.album, x: 0, y: 0, r: FIRST + (n - 1) * step + 3, rings, genre: usual(l), n: l.length, bpm: mean(beat, (t) => t.bpm), energy: mean(heard, (t) => t.energy) }
  })
  const groups = new Map<string, typeof suns>(); for (const s of suns) { const k = s.genre.toLowerCase(), l = groups.get(k); if (l) l.push(s); else groups.set(k, [s]) }
  const size = (l: typeof suns) => l.reduce((n, s) => n + s.n, 0), order = [...groups.values()].sort((a, b) => size(b) - size(a)), few = order.length > MOST ? order.splice(MOST - 1).flat() : []
  if (few.length) order.push(few)
  return order.map((l) => {
    const heard = l.filter((s) => s.energy), g: Region = { name: l === few ? 'Other genres' : l[0].genre, f: heard.length ? mean(heard, (s) => s.energy) : 50, x: 0, y: 0, r: 0, suns: [], n: size(l), a: 0, b: 0 }
    g.suns = l.sort((a, b) => b.r - a.r || a.name.localeCompare(b.name)).map(({ genre: _, n: __, ...s }) => ({ ...s, region: g }))
    return g
  })
}
/** Colors go around once, calm to lively, evenly spread so that none are alike. */
function shade(regions: Region[]) { [...regions].sort((a, b) => a.f - b.f || a.name.localeCompare(b.name)).forEach((g, i) => (g.f = i / Math.max(regions.length, 6))) }

/** Systems. `wide` is how much wider than tall the sky is. */
function systems(all: Track[], wide: number): Sky {
  const regions = gather(all), at = new Map<Track, [number, number]>()
  for (const g of regions) {
    // The biggest is in the middle, and each of the rest takes the nearest place that's free.
    let far = 0
    g.suns.forEach((s, i) => {
      for (let d = Math.max(0, far - s.r * 3); ; d += 4) {
        const n = Math.max(1, Math.ceil(d / 5))
        let free = false
        for (let q = 0; q < n && !free; q++) { const t = (q / n) * TAU + g.name.length + i * 0.7, x = Math.cos(t) * d, y = Math.sin(t) * d; free = true; for (let k = 0; k < i; k++) { const o = g.suns[k]; if ((o.x - x) ** 2 + (o.y - y) ** 2 < (o.r + s.r + 7) ** 2) { free = false; break } } if (free) { s.x = x; s.y = y } }
        if (free) { far = Math.max(far, d); break }
      }
    })
    const mx = mean(g.suns, (s) => s.x), my = mean(g.suns, (s) => s.y)
    for (const s of g.suns) { s.x -= mx; s.y -= my }
    g.r = Math.max(...g.suns.map((s) => Math.hypot(s.x, s.y) + s.r)) + 13
    // Slow ones start out on the left and lively ones at the top. In steps, so it doesn't all shift when one more song's been listened to.
    const beat = g.suns.filter((s) => s.bpm), bpm = beat.length ? Math.round(mean(beat, (s) => s.bpm) / 8) * 8 : 110
    g.x = Math.log2(bpm / 110) * 700 * wide; g.y = (50 - Math.round(g.f / 8) * 8) * 9
  }
  shade(regions)
  // Drawn to the middle, more from whichever way it's too long for the pane, and pushed apart where they'd overlap.
  const reach = (k: 'x' | 'y') => Math.max(...regions.map((g) => g[k] + g.r)) - Math.min(...regions.map((g) => g[k] - g.r))
  regions.sort((a, b) => b.r - a.r || a.name.localeCompare(b.name))
  for (let n = 0; n < 700; n++) {
    const long = reach('x') > reach('y') * wide
    for (const g of regions) { g.x *= long ? 0.985 : 0.999; g.y *= long ? 0.999 : 0.985 }
    for (let i = 0; i < regions.length; i++) for (let k = i + 1; k < regions.length; k++) { const a = regions[i], b = regions[k], dx = b.x - a.x || 1, dy = b.y - a.y || i - k, d = Math.hypot(dx, dy), o = a.r + b.r - d; if (o > 0) { const m = o / d / 2; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m } }
  }
  const x0 = Math.min(...regions.map((g) => g.x - g.r)), x1 = Math.max(...regions.map((g) => g.x + g.r)), y0 = Math.min(...regions.map((g) => g.y - g.r)), y1 = Math.max(...regions.map((g) => g.y + g.r))
  let w = (x1 - x0) / 2, h = (y1 - y0) / 2
  // What's left over at the sides is shared out, so the ends of a wide sky aren't empty.
  const ex = clamp((h * wide) / w, 1, 1.3), ey = clamp(w / wide / h, 1, 1.25)
  for (const g of regions) {
    g.x = (g.x - (x0 + x1) / 2) * ex; g.y = (g.y - (y0 + y1) / 2) * ey
    for (const s of g.suns) { s.x += g.x; s.y += g.y; for (const r of s.rings) r.songs.forEach((t, i) => { const a = (i / r.songs.length) * TAU + r.album.id * 2.4; at.set(t, [s.x + Math.cos(a) * r.o, s.y + Math.sin(a) * r.o]) }) }
  }
  w *= ex; h *= ey
  // Lanes lead to whoever sounds closest, whatever their genre. With hundreds of artists they'd be a scribble.
  const suns = regions.flatMap((g) => g.suns), lanes: [Sun, Sun][] = [], heard = suns.filter((s) => s.energy && s.bpm)
  if (heard.length <= 150) {
    const had = new Set<string>(), apart = (a: Sun, b: Sun) => stretch(a.bpm, b.bpm) * 2 + Math.abs(a.energy - b.energy) / 40
    heard.forEach((a, i) => { for (const k of heard.map((_, k) => k).filter((k) => k !== i).sort((p, q) => apart(a, heard[p]) - apart(a, heard[q])).slice(0, 2)) { const key = `${Math.min(i, k)} ${Math.max(i, k)}`; if (!had.has(key)) { had.add(key); lanes.push([a, heard[k]]) } } })
  }
  return { at, regions, suns, lanes, w, h }
}
/** How far apart two tempos are, in octaves. One that's twice the other goes with it almost as well as the same one. */
export const stretch = (a: number, b: number) => { const d = Math.abs(Math.log2(a / b)); return Math.min(d, Math.abs(d - 1) + 0.12) }

function yours(all: Track[], wide: number): Sky {
  const regions = gather(all), at = new Map<Track, [number, number]>(), now = Date.now() / 1000, days = (t: Track) => (t.played ? (now - t.played) / DAY : 1e5)
  const warm = (t: Track) => (Math.log2(1 + t.plays) + t.rating * 0.6) * 0.5 ** (days(t) / 150) + (t.love ? 3 : 0)
  shade(regions); regions.sort((a, b) => a.f - b.f)
  // Even the smallest genre gets a slice its name fits beside.
  const size = regions.map((g) => Math.max(g.n / all.length, 0.035)), whole = size.reduce((a, b) => a + b, 0)
  let from = 0
  const slice = new Map<Track, Region>()
  regions.forEach((g, i) => { g.a = from; g.b = from += size[i] / whole; for (const s of g.suns) for (const r of s.rings) for (const t of r.songs) slice.set(t, g) })
  const near: Track[] = [], out: Track[] = []; for (const t of all) (t.love || (t.plays && days(t) < 365) ? near : out).push(t)
  near.sort((a, b) => warm(b) - warm(a) || a.id - b.id); out.sort((a, b) => days(a) - days(b) || a.id - b.id)
  const mid = Math.ceil(near.length / 4), put = (l: Track[], a: number, b: number) => l.forEach((t, i) => { const g = slice.get(t)!, d = Math.sqrt(a * a + (b * b - a * a) * ((i + 0.5) / l.length)), q = (g.a + (g.b - g.a) * (0.06 + odd(t.id, 577) * 0.88)) * TAU - TAU / 4; at.set(t, [Math.cos(q) * d * wide, Math.sin(q) * d]) })
  put(near.slice(0, mid), 0.05, PARTS[0][0] - 0.02); put(near.slice(mid), PARTS[0][0] + 0.02, PARTS[1][0] - 0.02); put(out, PARTS[1][0] + 0.03, PARTS[2][0])
  return { at, regions, suns: [], lanes: [], w: wide, h: 1 }
}
export const chart = (kind: MapKind, all: Track[], wide: number): Sky => (all.length ? (kind === 'yours' ? yours : systems)(all, wide) : { at: new Map(), regions: [], suns: [], lanes: [], w: 1, h: 1 })
