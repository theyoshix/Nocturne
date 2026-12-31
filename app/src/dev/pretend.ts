// A stand-in for the Rust side, so the window can be worked on in an ordinary browser: made-up albums, a clock instead of sound.
// Add ?songs=20000 to the address for a big collection. The colors here are cover art.
import { brain } from './brain'
import type { Arrival, Audio, Backend, Episode, Found, Guest, Heard, Listen, Mascot, Options, Phone, RawAlbum, RawList, RawTrack, Shelf, Show, Station, Words, Want } from '../backend'

const A = ['Glass', 'Chrome', 'Violet', 'Hollow', 'Static', 'Midnight', 'Copper', 'Phantom', 'Liquid', 'Satellite', 'Velvet', 'Carbon', 'Electric', 'Signal', 'Paper', 'Neon']
const B = ['Districts', 'Bodies', 'Horizon', 'Tongues', 'Arcade', 'Weather', 'Engines', 'Mirage', 'Theatre', 'Runners', 'Lagoon', 'Empire', 'Frequencies', 'Transit', 'Garden', 'Stairs']
const WHO = ['Lunaris', 'The Quiet Arcade', 'Marrow & Pine', 'Odd Harbour', 'Vesper Lane', 'Ilse Varga', 'Kasei District', 'Static Orchard', 'Brass Meridian', 'Nine Lanterns', 'Tomas Reed', 'Halden', 'Mono Ghost', 'Ada Volt', 'Rook & Wire', 'Hex Parade']
const KIND = ['Ambient', 'Classical', 'Electronic', 'Indie', 'Jazz', 'Synthwave', 'Techno']
const WORDS = ['Streetlight folding into the rain', 'I left my name on the last train', 'Every window hums a different key', 'Nobody up there is looking for me', 'Count the floors until the noise is gone', 'Wires singing what the wind got wrong', 'Hold the signal, hold it low', 'There is one more place to go']

export function pretend(): Backend {
  let s = 7
  const r = (a: number, b: number) => { s = (s * 1664525 + 1013904223) % 4294967296; return Math.floor(a + (s / 4294967296) * (b - a + 1)) }, pick = <T>(l: T[]) => l[r(0, l.length - 1)]
  const query = new URLSearchParams(location.search), want = Number(query.get('songs') ?? 900), albums: RawAlbum[] = [], tracks: RawTrack[] = []
  while (tracks.length < want) {
    const id = albums.length + 1, hue = r(0, 359), artist = want > 5000 ? `${pick(A)} ${pick(WHO)}` : pick(WHO), genre = pick(KIND), year = r(0, 30) ? r(want > 5000 ? 1964 : 1998, 2026) : 0
    albums.push({ id, title: id === 3 ? '<b>Tags & "Quotes"</b>' : `${pick(A)} ${pick(B)}`, artist, year, genre, cover: `${hue}-${r(0, 99)}`, palette: [`hsl(${hue} 80% 66%)`, `hsl(${(hue + 50) % 360} 75% 60%)`, `hsl(${(hue + 200) % 360} 60% 55%)`], own: false })
    for (let i = 1, n = r(7, 13); i <= n; i++) tracks.push({ id: tracks.length + 1, title: `${pick(A)} ${pick(B)}`, artist, album: id, no: i, disc: 1, duration: r(95, 340), genre, year, bpm: r(0, 9) ? r(62, 176) : 0, plays: r(0, 3) ? 0 : r(1, 90), played: Math.round(Date.now() / 1000) - r(0, 1e6) * 40, added: 1.7e9 + id * 40000, format: 'FLAC', rate: pick([44100, 96000]), bits: 24, kbps: 900, rating: id % 3 ? 0 : 1 + ((id * 7 + i * 3) % 5), love: (id + i) % 11 === 0, skips: 0, level: id % 4 > 0, month: 0, key: -1, energy: 0, range: 0, flaw: 0, edge: 0 })
  }
  // How they sound, always the same for the same song. With ?study nobody's listened to most of them yet, and that starts by itself.
  const sound = (t: RawTrack) => { const h = (n: number) => ((t.id * n) % 997) / 997, usual = { Ambient: 16, Classical: 25, Jazz: 40, Indie: 52, Electronic: 62, Synthwave: 66, Techno: 81 }[t.genre] ?? 50, flaw = t.id % 41 === 0 ? 1 : t.id % 97 === 0 ? 2 : t.id % 113 === 0 ? 3 : 0; return { key: h(131) < 0.06 ? -1 : Math.floor(h(379) * 24), energy: Math.max(2, Math.min(99, Math.round(usual + (t.bpm ? (t.bpm - 118) / 4 : -4) + (h(577) - 0.5) * 34))), range: 4 + Math.floor(h(211) * 13), flaw, edge: [0, 16000, 22050, 0][flaw] } }
  const later = query.has('study') ? tracks.filter((t) => t.id % 3).map((t) => ({ t, bpm: t.bpm })) : []
  for (const t of tracks) if (later.length && t.id % 3) t.bpm = 0; else Object.assign(t, sound(t))
  const study = () => { const x = later.shift(); if (!x) return; Object.assign(x.t, { bpm: x.bpm }); Object.assign(x.t, sound(x.t)); const { id, bpm, level, key, energy, range, flaw, edge } = x.t; tell('studied', later.length ? [tracks.length - later.length, tracks.length] : [0, 0]); tell('learned', { id, bpm, level, key, energy, range, flaw, edge }); setTimeout(study, 60) }
  if (later.length) setTimeout(study, 2500)
  const shelf: Shelf = query.has('empty') ? { tracks: [], albums: [] } : { tracks, albums }, byId = new Map(tracks.map((t) => [t.id, t])), ears = new Map<string, ((v: never) => void)[]>()
  let model = false
  const tell = <K extends keyof Heard>(k: K, v: Heard[K]) => setTimeout(() => { for (const f of ears.get(k) ?? []) f(v as never) })
  let q: number[] = [], i = 0, t = 0, on = false, repeat = 'off', audio: Audio = { device: null, mode: 'shared', timing: 'event', buffer_ms: 100, rate: null, level: 'off', preamp: 0, no_clip: true, unknown: -6, between: 'straight', cross: 5, mix: 'auto', hand: false, gap: 2, cross_skip: false, cross_album: false, trim: false, fade_ms: 150, eq_on: false, bands: [], feed: 0, eq_pre: 0, eq_room: true, balance: 0, mono: false, radio: 2 }, last = false, measuring = 0
  let phones: Phone[] = [], pairing = 0
  let options: Options = { count_part: 0.5, count_secs: 240, look: true, watch: true, short: 0, study: true, duck: true, duck_to: 0.35, talk: {}, copies: true, tray: false, rest: true, close: 'go', min: 'go', boot: false, quiet: false, media: true, history: true, phone: false, phone_port: 4774, follow: true, videos: false, skip: {}, tell: false, keys: {} }
  // ---- what's been heard: most days since spring, mostly in the evening, more at weekends, and the radio now and then
  let past: Listen[] = []
  const today0 = new Date(), dayOf = (at: number) => new Date(at * 1000).toLocaleDateString('en-CA')
  if (!query.has('empty') && !query.has('nopast')) for (let d = 250; d >= 0; d--) {
    const day = new Date(today0.getFullYear(), today0.getMonth(), today0.getDate() - d), free = day.getDay() % 6 === 0
    if (r(0, 9) < (free ? 1 : 3)) continue
    const part = tracks.slice(r(0, 5) * 40, r(6, 12) * 40), own = part.length ? part : tracks
    let at = day.getTime() / 1000 + pick(free ? [10, 13, 15, 20] : [7, 18, 19, 21]) * 3600 + r(0, 3000)
    for (let n = r(2, free ? 74 : 38); n > 0; n--) {
      const t = own[Math.floor((r(0, 1000) / 1000) ** 2 * (own.length - 1))], air = r(0, 14) === 0, done = r(0, 8) > 0, secs = done ? t.duration : r(6, 60), a = albums[t.album - 1]
      if (at + secs > Date.now() / 1000) break
      if (done && !air && d < 30) t.month++
      past.push({ id: past.length + 1, at, secs, length: t.duration, done, track: air ? null : t.id, title: air ? `${pick(A)} ${pick(B)}` : t.title, artist: air ? pick(WHO) : t.artist, album: air ? '' : a.title, cover: a.cover, source: air ? 'Velvet Mirage FM' : '' }); at += secs + r(0, 40)
    }
  }
  const lists: RawList[] = [{ id: 1, name: 'Late drive', rules: null, ids: [5, 90, 31, 240, 17, 402, 66, 128] }, { id: 2, name: 'Fast and new', rules: JSON.stringify({ all: true, rules: [{ f: 'bpm', op: '>=', v: 120 }, { f: 'year', op: '>=', v: 2015 }], by: 'bpm', down: true, most: 50 }), ids: [] }]
  const kept = <T>(k: string, or: T): T => { try { return JSON.parse(localStorage.getItem(`nocturne.${k}`) ?? 'null') ?? or } catch { return or } }
  audio = { ...audio, ...kept('audio', {}) }; options = { ...options, ...kept('options', {}) }
  // ---- radio. Stations that mention rain drop out now and then, and one is dead.
  const face = (name: string) => { const n = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7), hue = n % 360; return { cover: `${hue}-${n % 97}`, palette: [`hsl(${hue} 80% 66%)`, `hsl(${(hue + 50) % 360} 75% 60%)`, `hsl(${(hue + 200) % 360} 60% 55%)`] as [string, string, string] } }
  const station = (k: number, id = 0): Station => { const name = k === 3 ? 'Dead Air' : k === 4 ? '<i>Rain</i> & Static FM' : k % 9 === 5 ? `${A[k % 16]} ${B[(k * 7) % 16]} Radio, the one with the very long name` : `${A[(k * 5) % 16]} ${B[(k * 7) % 16]} FM`; return { id, uuid: `u${k}`, name, url: `http://pretend.fm/${k}`, home: '', logo: k % 4 === 2 ? '' : `http://pretend.fm/${k}.png`, tags: [KIND[k % 7].toLowerCase(), KIND[(k * 3 + 1) % 7].toLowerCase()].join(', '), country: ['US', 'DE', 'FR', 'JP', ''][k % 5], codec: ['MP3', 'AAC+', 'AAC', 'OGG', ''][k % 5], kbps: [128, 64, 192, 96, 0][k % 5], clicks: 900 - k, ...(id ? face(name) : { cover: '', palette: null }) } }
  let dial: Station[] = query.has('empty') || query.has('nodial') ? [] : [1, 2, 4, 6, 8, 5].map((k, i) => station(k, i + 1)), air: { id: number; url: string } | null = null, up = false, timers: number[] = []
  const calling = () => {
    timers.forEach(clearTimeout); timers = []
    if (!air || !on) return
    const { id, url } = air, k = Number(url.split('/').pop()) || 0, later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms))
    tell('signal', [id, 'tuning'])
    if (k === 3) return later(500, () => { on = false; tell('signal', [id, 'off']); tell('stopped', 'there’s no station at that address any more') })
    let n = k
    const name = () => { t = 0; tell('heard', { id, at: 0, name: `${WHO[n % 16]} - ${A[(n * 3) % 16]} ${B[(n * 5) % 16]}` }); n++; later(9000, name) }
    later(700, () => { up = true; t = 0; tell('about', [id, { codec: ['MP3', 'AAC+', 'AAC', 'OGG', 'MP3'][k % 5], kbps: [128, 64, 192, 96, 128][k % 5], name: k > 60 ? '' : 'Said by the station', home: '', genre: 'pop' }]); tell('route', { rate_in: 44100, bits_in: null, ch_in: 2, gain: 0, out: { rate: 48000, ch: 2, kind: 'F32', exclusive: false } }); tell('signal', [id, 'on']); tell('heard', { id, at: 0, name: '' }) })
    later(2200, name)
    if (k === 4) { later(5000, () => { up = false; tell('signal', [id, 'waiting']) }); later(7000, () => { up = true; tell('signal', [id, 'on']) }) }
  }
  // ---- podcasts. One show can't be reached, one in seventeen downloads fails, and "Look for new" finds one the first time.
  const SHOWS = ['The Long Signal', 'Night Shift Physics', 'Small Hours', 'Rook & Wire Talk Shop', 'A Very Long Name for a Podcast About Lighthouses and the People Who Kept Them', '<b>Tags & Tales</b>', 'Two Left Ears', 'The Quiet Arcade Hour', 'Copper Weather', 'Static Garden'], today = Math.floor(Date.now() / 1000), eps = new Map<number, Episode>(), pace = new Map<number, number>()
  const NOTES = 'Ada and Tomas go looking for the last working signal box on the coast, and find somebody still living in it.\n\nIn this episode:\n00:00 Hello\n04:30 The box on the hill\n12:15 Why it still hums\n21:40 A letter from Nine Lanterns\n33:05 Goodbye\n\nMore at \u0001https://example.com/signal\u0002the show’s own page\u0003, or write to us: https://example.com/post.\n\n• Recorded in a kitchen\n• Music by Mono Ghost'
  const feed = (k: number) => `http://pretend.pods/${k}.xml`, off = (url: string) => url.replace(/\?.*$/, '')
  const issue = (k: number): Episode[] => Array.from({ length: [140, 24, 9, 310, 58, 33, 1200, 61, 5, 80][k % 10] }, (_, n) => ({ id: (k + 1) * 10000 - n, show: k + 1, title: n % 13 === 7 ? `${A[(n * 3) % 16]} ${B[(n * 5 + k) % 16]}, and everything that happened after we put the microphones away for the night` : `${A[(n * 3 + k) % 16]} ${B[(n * 5 + k) % 16]}`, at: today - 7000 - n * 86400 * (3 + (k % 5)) - k * 50000, secs: k === 8 ? 0 : 900 + ((n * 977 + k * 1300) % 5200), size: 4e7, no: k % 3 ? 0 : 200 - n, season: k === 3 ? 2 : 0, place: 0, heard: n > 4 && (n * 7 + k) % 5 > 0, fresh: n === 0 && k % 2 === 0, got: n > 0 && n < 4 && k % 3 === 0 }))
  let mine: { k: number; looked: number }[] = query.has('empty') || query.has('nopods') ? [] : [0, 1, 3, 4, 5, 6, 8].map((k) => ({ k, looked: today - 30000 }))
  const all = (k: number) => [...eps.values()].filter((e) => e.show === k + 1).sort((a, b) => b.at - a.at)
  for (const { k } of mine) for (const e of issue(k)) eps.set(e.id, e)
  if (mine.length) { eps.set(9998, { ...eps.get(9998)!, place: 700 }); eps.set(39996, { ...eps.get(39996)!, place: 1500, got: true }) }
  const show = ({ k, looked }: { k: number; looked: number }): Show => { const l = all(k); return { id: k + 1, url: feed(k), name: SHOWS[k], by: WHO[k], about: 'Two people, one microphone, and whatever the tide brought in. New ones most weeks.\nhttps://example.com', home: 'https://example.com', art: '', ...face(SHOWS[k]), serial: k === 4, speed: pace.get(k + 1) ?? null, looked, trouble: k === 5 ? 'it took too long to answer' : '', count: l.length, left: l.filter((e) => !e.heard).length, fresh: l.filter((e) => e.fresh).length, got: l.filter((e) => e.got).length, last: l[0]?.at ?? 0, strip: l.slice(0, 60).map((e) => [e.id, e.secs, e.secs ? e.place / e.secs : 0, (e.heard ? 1 : 0) | (e.fresh ? 2 : 0) | (e.got ? 4 : 0)]) } }
  const toHear = () => { const l = [...eps.values()]; return [...l.filter((e) => e.place > 0), ...l.filter((e) => !e.place && !e.heard && e.got), ...l.filter((e) => !e.place && !e.heard && !e.got && e.fresh)] }
  const coming = new Map<number, number>()
  let pod: { id: number; speed: number } | null = null
  const quit = () => { timers.forEach(clearTimeout); up = false; if (air) tell('signal', [air.id, 'off']) }
  const song = () => { tell('route', { rate_in: byId.get(q[i])?.rate ?? 44100, bits_in: 24, ch_in: 2, gain: audio.level === 'off' ? 0 : -7.2, out: { rate: audio.mode === 'exclusive' ? (byId.get(q[i])?.rate ?? 44100) : 48000, ch: 2, kind: 'I24In32', exclusive: audio.mode === 'exclusive' } }); if (on) tell('song', { id: q[i], i, at: t }) }
  setInterval(() => { if (pod) { if (!on) return; t += 0.5 * pod.speed; if (t < (eps.get(pod.id)?.secs || 60)) return void tell('at', t); t = 0; on = false; return void tell('ended', null) } if (air) { if (on && up) { t += 0.5; tell('at', t) } return } if (!on || !q.length) return; t += 0.5; if (t < (byId.get(q[i])?.duration ?? 0)) return void tell('at', t); t = 0; if (last) { on = false; return void tell('ended', null) } if (repeat === 'one') return song(); if (i + 1 < q.length) i++; else if (repeat === 'all') i = 0; else { on = false; return void tell('ended', null) } song() }, 500)
  const art = (name: string, size: number) => { const [h, k] = name.split('-').map(Number), x = 20 + (k % 60), c = (d: number, l: number) => `hsl(${(h + d) % 360} 70% ${l}%)`; return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="${c(0, 18)}"/><circle cx="${x}" cy="${40 + (k % 30)}" r="${18 + (k % 25)}" fill="${c(50, 58)}"/><path d="M0 ${60 + (k % 25)}L100 ${40 + (k % 40)}V100H0z" fill="${c(200, 45)}" opacity=".8"/><circle cx="${100 - x}" cy="30" r="9" fill="${c(20, 80)}"/></svg>`)}` }
  // Every fifth song has no lyrics. Of those, every other one can be found "online".
  const found = new Map<number, Words>(), away = new Set<number>(), some = (from: Words['from'], n = 8): Words => ({ lines: WORDS.slice(0, n).map((text, k) => ({ at: 4 + k * 9, end: from === 'web' ? 10 + k * 9 : null, text, words: from === 'web' ? [...text.matchAll(/\S+/g)].map((m, j) => ({ at: 4 + k * 9 + j * 0.8, from: m.index })) : [] })), from, shift: 0, more: false }), none = (from: Words['from']): Words => ({ lines: [], from, shift: 0, more: false }), shifts = new Map<number, number>(), wait = () => new Promise((f) => setTimeout(f, 400))
  const known = (id: number) => ({ ...(away.has(id) ? none('hidden') : (found.get(id) ?? (id % 5 ? some('file') : none('unknown')))), shift: shifts.get(id) ?? 0 })
  // ---- another program, with ?spotify: its first song is in the library, the next one isn't and can be looked up, and the last says nothing about time.
  const SETS = [{ own: 12, title: '', artist: '', album: '', length: 0 }, { own: 0, title: 'Paper Satellites', artist: 'Marrow & Pine', album: 'Night Shift', length: 74 }, { own: 0, title: 'Something Playing', artist: 'Halden', album: '', length: 0 }]
  let visitor: Guest | null = null, set = 0, told = 0, mixer = 0.8
  const shown = () => (options.follow && visitor && !options.skip[visitor.app] ? { ...visitor, at: visitor.at + (visitor.on ? (performance.now() - told) / 1000 : 0) } : null)
  const visit = (k: number, on = true) => { set = (k + SETS.length) % SETS.length; const x = SETS[set], t = byId.get(x.own), a = t && albums[t.album - 1], f = a ?? face(x.title + x.artist); visitor = { app: 'Spotify.exe', name: 'Spotify', web: false, title: t?.title ?? x.title, artist: t?.artist ?? x.artist, album: a?.title ?? x.album, cover: f.cover, palette: f.palette, length: t?.duration ?? x.length, at: 0, on, own: t?.id ?? null, of: t?.id ?? -(1001 + set), seek: !!(t?.duration ?? x.length), next: true, prev: true }; told = performance.now(); tell('guest', shown()) }
  if (query.has('spotify')) setTimeout(() => visit(0), 1500)
  // Someone says something on Discord every few seconds.
  if (query.has('talk')) setInterval(() => { if (options.duck && on) { tell('ducked', 'Discord'); setTimeout(() => tell('ducked', null), 2500) } }, 6000)
  // ---- the want list, and with ?parcel=2 a zip or two that's just been dropped
  let wanted: Want[] = query.has('empty') || query.has('nowants') ? [] : [['Paper Satellites', 'Marrow & Pine', 'Spotify', 3], ['Static Bloom', 'Hex Parade', 'Velvet Mirage FM', 26], ['A Title That Goes On For Quite A While, Longer Than Any Card', 'Somebody With A Name To Match It', 'Copper Weather FM', 200], ['Late Trains', '', '', 900], [tracks[30].title, tracks[30].artist, 'Velvet Mirage FM', 700]].map(([title, artist, source, h], k) => { const f = face(String(title)); return { id: k + 1, title: String(title), artist: String(artist), album: '', source: String(source), cover: k === 3 ? '' : f.cover, palette: f.palette, at: Date.now() / 1000 - Number(h) * 3600, got: k === 4 ? 31 : null } })
  const parcel = (k: number): Arrival => { const f = face(`parcel${k}`), of = [['Night Shift', 'Marrow & Pine', 2024, 9, 'FLAC, 24-bit, 96 kHz'], ['Signals from the Lower Deck, Volume Two', 'Various artists', 2019, 14, 'MP3, 320 kbps']][k % 2] as [string, string, number, number, string]; return { title: of[0], artist: of[1], year: of[2], cover: k > 1 ? '' : f.cover, palette: f.palette, to: `${of[1]}\\${of[0]}`, format: of[4], size: 612e6 / (k + 1), songs: Array.from({ length: of[3] }, (_, i) => ({ title: i === 4 ? 'The One with a Name That Is Far Too Long to Fit on a Single Line' : `${B[(i * 3 + k) % 16]} ${A[(i * 5 + k) % 16]}`, artist: k % 2 ? WHO[i % WHO.length] : of[1], no: i + 1, secs: 140 + ((i * 53) % 200), had: i === 2 || (k % 2 && i > 9) ? 'FLAC, 16-bit, 44.1 kHz' : '' })) } }
  let halt = false
  const load = async (ms: number, of: number) => { halt = false; for (let n = 0; n <= 20; n++) { if (halt) throw 'stopped'; tell('unpacking', [(of * n) / 20, of]); await new Promise((f) => setTimeout(f, ms / 20)) } }
  if (query.has('parcel')) setTimeout(() => tell('given', { folders: 0, songs: [], lists: 0, lost: 0, parcel: Array.from({ length: Number(query.get('parcel')) || 1 }, (_, k) => `C:\\Pretend\\${k}.zip`) }), 1200)
  // ---- tags. Song 7 is read-only, and song 8 can't be saved.
  const extra = new Map<number, Record<string, string>>(), pics = new Map<number, string>()
  let edited: { shelf: string; extra: [number, Record<string, string>][]; n: number } | null = null
  const said = (id: number): import('../backend').Said => { const t = byId.get(id)!, a = albums.find((x) => x.id === t.album)!, w = { title: t.title, artist: t.artist, album: a.title, albumArtist: a.artist, genre: t.genre, year: t.year ? String(t.year) : '', no: String(t.no || ''), disc: '1', bpm: t.bpm ? String(t.bpm) : '', ...extra.get(id) }, pic = pics.get(id) ?? (t.album % 4 ? a.cover : ''); return { id, file: `${String(t.no).padStart(2, '0')} ${t.title}.flac`, words: Object.fromEntries(Object.entries(w).filter((x) => x[1])), pic: pic ? { name: pic, w: 1000, h: 1000, size: 184_320 } : null, stuck: id === 7 ? 'it’s marked read-only' : null } }
  const text = 'Preamp: -6.6 dB\nFilter 1: ON LSC Fc 105 Hz Gain 6.5 dB Q 0.70\nFilter 2: ON PK Fc 190 Hz Gain -3.2 dB Q 0.80\nFilter 3: OFF PK Fc 2,450 Hz Gain 4.1 dB Q 2.10\nFilter 4: ON AP Fc 900 Hz Q 1\nFilter 5: ON HSC Fc 10000 Hz Gain -2.0 dB Q 0.70'
  let walls = 0, arts = 0
  // A mascot of your own can be tried out here: unpack it into app/pretend-mascots, which git and builds leave alone.
  const cast = async (): Promise<Mascot[]> => (query.has('mascot') ? fetch(`/pretend-mascots/${query.get('mascot')}/mascot.json`).then((r) => r.json()).then((m) => [m as Mascot], () => []) : [])
  const stills = new Map<string, string>()
  // With `?tray` the window goes after a while. The page loads afresh, and what was playing is by then as much further along.
  type Gone = { plan: { ids: number[]; id: number; i: number; vol: number; hush: number; bag: string }; on: boolean; t: number; name: string; url: string; when: number }
  let gone = JSON.parse(sessionStorage.getItem('away') ?? 'null') as Gone | null
  const back = (): import('../backend').Back | null => gone && { bag: gone.plan.bag, vol: gone.plan.vol, hush: gone.plan.hush, live: { on, id: air?.id ?? (pod ? 2 ** 40 + pod.id : q[i] ?? 0), i, at: t, name: gone.name, signal: air ? 'on' : null, about: null, route: null } }
  if (gone) { const { plan, url } = gone; on = gone.on; q = plan.ids; i = plan.i; t = gone.t + (on ? (Date.now() - gone.when) / 1000 : 0); if (plan.id < 0) air = { id: plan.id, url }; else if (plan.id > 2 ** 40) pod = { id: plan.id - 2 ** 40, speed: 1 } }
  else if (query.has('tray')) setTimeout(() => tell('leave', null), 1000 * Number(query.get('tray') || 3))
  return {
    real: false,
    leave(plan) { const w = air && Number(air.url.split('/').pop()); sessionStorage.setItem('away', JSON.stringify({ plan, on, t, name: w === null ? '' : `${WHO[w % 16]} - ${A[(w * 3) % 16]} ${B[(w * 5) % 16]}`, url: air?.url ?? '', when: Date.now() })); location.reload() },
    here: async () => { const b = back(); gone = null; sessionStorage.removeItem('away'); return b },
    // Drums, a bass line and a chord that drifts between the speakers.
    sound: async (n) => {
      const now = performance.now() / 1000, thump = Math.exp(-((now * 2) % 1) * 7), tick = Math.exp(-((now * 4 + 0.5) % 1) * 16), chord = [220, 277.2, 329.6][Math.floor(now / 2) % 3], out = new Float32Array(n + 4096)
      for (let i = 0; i < n; i++) { const hz = 20 * 1000 ** (i / n), near = (f: number, w: number) => Math.exp(-((Math.log2(hz / f) / w) ** 2)); out[i] = -74 + 46 * near(58, 0.5) * thump + 34 * near(110, 0.3) + [1, 2, 3, 4, 6].reduce((s, h) => s + (26 / h ** 0.4) * near(chord * h, 0.1) * (0.6 + 0.4 * Math.sin(now * 1.7 + h)), 0) + 30 * near(8000, 1) * tick + 5 * Math.random() }
      for (let i = 0; i < 2048; i++) { const s = now + i / 48000, w = Math.PI * 2 * s, b = 0.4 * thump * Math.sin(w * 58) + 0.12 * Math.sin(w * 110), z = 0.03 * tick * (Math.random() - 0.5); out[n + i * 2] = b + z + 0.16 * Math.sin(w * chord) + 0.07 * Math.sin(w * chord * 3); out[n + i * 2 + 1] = b + z + 0.16 * Math.sin(w * chord + now) + 0.07 * Math.sin(w * chord * 2) }
      return out
    },
    spectrum: async (n) => Array.from({ length: n }, (_, i) => -18 - (i / n) * 34 - 9 * Math.sin(i * 0.31 + t * 3) - 6 * Math.sin(i * 0.9 - t * 7)), readText: async () => text, writeText: async () => true,
    ...brain,
    // Every seventh song is mono.
    sing(on) { tell('flat', on && !air && !pod && q[i] % 7 === 0) }, full() {}, awake() {},
    lips: async () => new Uint8Array([1]), hushLips() {}, singer: async () => [model, 66759214, model ? 214e6 : 0], async getSinger() { for (let i = 0; i <= 20; i++) { tell('singer', [i / 20 * 66759214, 66759214]); await new Promise((r) => setTimeout(r, 150)) } model = true }, async dropSinger(m) { if (m) model = false },
    // Sixteen beats of quiet, then it kicks in, twice in a song.
    pulse: async () => null, score: async (id) => {
      await wait()
      const t = byId.get(id)!, fps = 21.5, beat = 60 / (t.bpm || 90), n = Math.floor(t.duration * fps), drops = [0.24, 0.62].map((k) => Math.round((k * t.duration) / (beat * 16)) * beat * 16), rows: number[] = []
      for (let i = 0; i < n; i++) {
        const at = i / fps, hush = drops.some((d) => at < d && at > d - beat * 16), p = (at / beat) % 1, back = Math.floor(at / beat) % 2, wave = 0.5 + 0.5 * Math.sin(at / 7 + id)
        const hit = t.bpm ? Math.exp(-p * 7) : 0.2 * wave, l = [hit, hit * 0.9, 0.35 + 0.3 * wave, 0.4 + 0.25 * Math.sin(at * 1.7), back ? hit * 0.9 : 0.25, 0.3 + 0.3 * wave, Math.exp(-((p * 2) % 1) * 6) * 0.7, Math.exp(-((p * 4) % 1) * 5) * 0.5]
        for (const [k, v] of l.entries()) rows.push(Math.round(255 * Math.max(0, Math.min(1, v * (hush ? (k < 2 ? 0.05 : 0.45) : 1) * (0.55 + (t.energy / 100) * 0.45)))))
      }
      return { fps, rows, beats: t.bpm ? Array.from({ length: Math.floor(t.duration / beat) }, (_, k) => k * beat) : [], first: 0, drops: t.bpm ? drops.map((d) => [d, 0.8] as [number, number]) : [], tempo: t.bpm }
    },
    addWall: async () => `${(walls++ * 97 + 210) % 360}-${walls * 31}`, dropWall: async () => {}, wall: (name) => art(name, 640),
    // A tall one that's see-through, then a square one that isn't. The third has lost its file. Then a model, and something that only says it's one.
    readArt: async (name) => (name === 'e5m' ? new ArrayBuffer(40) : fetch(new URL('../luna/lunaris.anima', import.meta.url)).then((r) => r.arrayBuffer())), keepStill: async (name, picture) => { stills.set(name, URL.createObjectURL(picture)) },
    addArt: async () => ['a1', 'b2x', 'c3', 'd4m', 'e5m'][arts++ % 5], dropArt: async (name) => { stills.delete(name) }, art: (name) => (stills.get(name) ? stills.get(name)! : name === 'c3' ? '/gone.webp' : name === 'b2x' ? art('300-40', 900) : `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1500"><path d="M210 90L240 0 280 60H320L360 0 390 90V200H210z" fill="purple"/><circle cx="300" cy="150" r="80" fill="pink"/><path d="M180 260H420L480 800H380L370 1500H230L220 800H120z" fill="teal"/></svg>')}`),
    async findTags(q) { await wait(); if (/nothing/i.test(q.title + q.album)) return []; if (/broken/i.test(q.title + q.album)) throw 'couldn’t reach MusicBrainz'; const f = (n: number, title: string, date: string, kind: string, songs: number) => ({ id: `album-${n}`, group: `g${n}`, title, artist: q.artist || 'Rook & Wire', date, kind, songs, recording: '' }); return [f(1, q.album || 'Signal Weather', '1998-03-09', 'Album', 12), f(2, `${q.album || 'Signal Weather'} (Deluxe)`, '2009', 'Album', 24), f(3, 'Now That’s What They Call Static, Volume 41', '1999-11', 'Compilation Album', 40), f(4, '信号の天気', '1998', 'Album', 12)] },
    async openAlbum(id, _r, songs) { await wait(); const jp = id === 'album-4'; return { album: jp ? '信号の天気' : id === 'album-2' ? 'Signal Weather (Deluxe)' : 'Signal Weather', artist: 'Rook & Wire', date: '1998-03-09', genre: 'Trip Hop', discs: id === 'album-2' ? 2 : 1, tracks: songs.map((s, i) => ({ disc: 1, no: i + 1, of: 12, title: jp ? '銅の走者' : i % 3 === 1 ? `${s.title} (Night Version)` : s.title, artist: i % 4 === 2 ? 'Rook & Wire feat. Ada Volt' : 'Rook & Wire', secs: s.secs, song: id === 'album-3' || (songs.length > 3 && i === 3) ? null : s.id })) } },
    async findCover(id) { await wait(); await wait(); return id === 'album-3' ? null : { name: '300-40', w: 1200, h: 1200, size: 312_000, path: 'C:\\Pretend\\found.jpg' } },
    readTags: async (ids) => { await wait(); return ids.map(said) }, lastEdit: async () => (edited ? { at: Date.now() / 1000, songs: edited.n } : null), findPic: async () => ({ name: '300-40', w: 1400, h: 1400, size: 401_000, path: 'C:\\Pretend\\new.jpg' }),
    async writeTags(l) {
      const was = { shelf: JSON.stringify(shelf), extra: structuredClone([...extra]), n: 0 }, lost: [number, string, string][] = []
      for (const [n, e] of l.entries()) {
        await new Promise((f) => setTimeout(f, 20)); tell('tagging', [n + 1, l.length])
        if (e.id === 8) { lost.push([8, said(8).file, 'something else is using it']); continue }
        const t = byId.get(e.id)!, w = { ...said(e.id).words, ...e.set }
        extra.set(e.id, w); if (e.cover !== undefined) pics.set(e.id, e.cover && '300-40')
        Object.assign(t, { title: w.title, artist: w.artist, genre: w.genre ?? '', year: Number(w.year) || 0, no: Number(w.no) || 0, bpm: Number(w.bpm) || 0 }); was.n++
        let a = albums.find((x) => x.title === w.album && x.artist === (w.albumArtist || w.artist)); if (!a) { a = { ...albums.find((x) => x.id === t.album)!, id: albums.length + 1, title: w.album, artist: w.albumArtist || w.artist }; albums.push(a) }
        if (e.cover) a.cover = '300-40'
        t.album = a.id
      }
      edited = was; tell('scanned', null); return { saved: was.n, lost }
    },
    async undoTags() { if (!edited) throw 'there’s nothing to undo'; const n = edited.n, s = JSON.parse(edited.shelf) as typeof shelf; for (const t of s.tracks) Object.assign(byId.get(t.id)!, t); albums.splice(0, albums.length, ...s.albums); extra.clear(); for (const [k, v] of edited.extra) extra.set(k, v); pics.clear(); edited = null; tell('scanned', null); return { saved: n, lost: [] } },
    async start() { let saved = {}; try { saved = JSON.parse(localStorage.getItem('nocturne') ?? '{}') } catch { /* start clean */ } return { shelf: structuredClone(shelf), folders: query.has('empty') ? [] : ['D:\\Music'], saved, covers: '', mascots: await cast(), audio, options, lists: query.has('empty') ? [] : lists, stations: structuredClone(dial), shows: mine.map(show), waiting: structuredClone(toHear()), given: null, version: '0.1.0', data: 'C:\\Pretend', back: back() } },
    listen: (on) => tell('hark', on ? 'on' : { heard: 'something heavier' }),
    options: async (v) => { options = v; tell('guest', shown()); localStorage.setItem('nocturne.options', JSON.stringify(v)); return Object.entries(v.keys).filter(([, k]) => k === 'Ctrl+Alt+KeyX').map(([w]) => w) },
    now() {}, progress() {}, zoom(k) { (document.documentElement.style as unknown as { zoom: string }).zoom = String(k) }, folders: async () => ['D:\\Music'], showData() {},
    measure(on) { clearInterval(measuring); let n = 0; if (on) measuring = window.setInterval(() => { n += 3; if (n < 60) return void tell('measured', [n, 60]); clearInterval(measuring); tracks.forEach((t) => (t.level = true)); tell('measured', [0, 0]); tell('scanned', null) }, 200); else tell('measured', [0, 0]) },
    rate(ids, n) { for (const id of ids) byId.get(id)!.rating = n }, love(ids, v) { for (const id of ids) byId.get(id)!.love = v }, lists: async () => lists, dropList: async () => {}, keepList: async (l) => ({ ...l, id: l.id ?? 100 + Math.floor(performance.now()) }), fromBee: async () => ({ songs: 56, plays: 397, stars: 12, hearts: 3, lost: 2 }), readList: async () => [{ id: 50 + Math.floor(performance.now()), name: 'From a file', rules: null, ids: [1, 2, 3] }, 2], writeList: async () => true, backUp: async () => true, restore: async () => false,
    on: (k, f) => { ears.set(k, [...(ears.get(k) ?? []), f]) }, ready: async () => {},
    cover: art,
    phones: async () => structuredClone(phones), async dropPhone(id) { phones = phones.filter((p) => p.id !== id) }, uninvite() { clearTimeout(pairing) },
    async invite() { pairing = window.setTimeout(() => { const at = Date.now() / 1000; phones.push({ id: at, name: 'Android phone', at, seen: at }); tell('paired', null) }, 9000); return { url: 'http://192.168.1.20:4774/#0123456789abcdef0123456789abcdef', at: '192.168.1.20:4774', secs: 300 } },
    save(k, v) { const all = JSON.parse(localStorage.getItem('nocturne') ?? '{}'); all[`ui.${k}`] = v; localStorage.setItem('nocturne', JSON.stringify(all)) },
    shelf: async () => structuredClone(shelf), addFolder: async () => { if (!query.has('empty') || shelf.tracks.length) return null; let n = 0; tell('scan', [0, 0]); const go = window.setInterval(() => { const a = albums[n++]; if (a) { tell('found', a.cover); if (n % 8 === 0) tell('scan', [Math.round((n / albums.length) * tracks.length), tracks.length]) } else { clearInterval(go); Object.assign(shelf, { tracks, albums }); tell('scanned', null) } }, 45); return ['D:\\Music'] }, dropFolder: async () => [], rescan: () => tell('scanned', null),
    pickCover: async (id) => ({ ...albums[id - 1], cover: `${r(0, 359)}-${r(0, 99)}`, own: true }), dropCover: async (id) => albums[id - 1],
    lyrics: async (id) => known(id), sung: async (s) => { const w = s.toLowerCase().split(/\W+/).filter((x) => x.length > 3); return [...byId.keys()].flatMap((id) => { const l = known(id).lines.find((x) => w.some((y) => x.text.toLowerCase().includes(y))); return l ? [{ id, line: l.text }] : [] }).slice(0, 12) },
    async findLyrics(id) { await wait(); if (query.has('offline')) throw 'couldn’t reach LRCLIB'; found.set(id, id % 10 ? some('web') : none('missing')); return known(id) },
    async searchLyrics(q) { await wait(); return q.trim() ? [0, 1, 2, 3].map((k) => ({ id: k, title: `${q}${k === 2 ? ' (Live)' : ''}`, artist: WHO[k], album: `${A[k]} ${B[k]}`, duration: 180 + k * 21, timed: k < 2, words: k < 1, instrumental: k === 3 })) : [] },
    async pickLyrics(id, k) { await wait(); away.delete(id); found.set(id, some('web', 3 + k)); return known(id) },
    async hideLyrics(id, on) { if (on) away.add(id); else away.delete(id); return known(id) },
    async shiftLyrics(id, by) { shifts.set(id, by); return known(id) },
    wants: async () => structuredClone(wanted), async want(w) { await wait(); if (!wanted.some((x) => x.title === w.title && x.artist === w.artist)) wanted = [{ ...w, id: Math.max(0, ...wanted.map((x) => x.id)) + 1, palette: null, at: Date.now() / 1000, got: null }, ...wanted]; return structuredClone(wanted) }, async unwant(ids) { await wait(); wanted = wanted.filter((w) => !ids.includes(w.id)); return structuredClone(wanted) },
    async lookThrough(paths) { await load(900, 612e6); return { albums: paths.map((_, k) => parcel(k)), folders: query.has('empty') ? [] : query.has('folders') ? ['D:\\Music', 'E:\\Archive\\Lossless'] : ['D:\\Music'], folder: query.has('empty') ? '' : 'D:\\Music', left: paths.length > 1 ? 3 : 0, bad: paths.length > 1 ? [['Half a download.zip', 'it’s damaged, or only part of it was downloaded']] : [] } },
    async fileAway(o) { await load(1400, 612e6); if (o[0].to.includes('full')) throw `there isn’t enough room in ${o[0].folder}`; wanted = wanted.map((w) => (w.id === 1 ? { ...w, got: 41 } : w)); tell('got', wanted.filter((w) => w.id === 1)); return tracks.filter((t) => t.album === 2).map((t) => t.id) },
    stopFiling() { halt = true },
    async convert(o) { try { await load(1600, 1) } catch { return { made: Math.floor(o.ids.length / 2), had: 0, lost: [], stopped: true } } return query.has('lost') ? { made: o.ids.length - 1, had: 0, lost: [[byId.get(o.ids[0])!.title, 'its file is gone']], stopped: false } : { made: o.ids.length, had: 0, lost: [], stopped: false } },
    pickOut: async () => 'E:\\Phone\\Music', async showOut() {},
    guest: async () => shown(), guestOpen: async () => {}, creep(k) { console.info('creep', k) },
    async guestVolume(_, v) { if (v !== undefined) mixer = v; return visitor ? mixer : null },
    talkers: async () => [['discord', 'Discord', true], ['chrome', 'Google Chrome', false], ['pathofexile', 'Path of Exile', false]],
    async guestDo(what, at = 0) { await wait(); if (!visitor) return visit(0); if (what === 'next' || what === 'prev') return visit(set + (what === 'next' ? 1 : -1)); const now = visitor.at + (visitor.on ? (performance.now() - told) / 1000 : 0); visitor = { ...visitor, on: what === 'seek' ? visitor.on : what === 'play', at: what === 'seek' ? at : now }; told = performance.now(); tell('guest', shown()) },
    async lookup(on) { this.save('lookup', on ? 'on' : 'off') },
    reveal: async () => {},
    shapes: (ids) => ids.forEach((id) => tell('shape', [id, Array.from({ length: 400 }, (_, k) => 40 + 215 * Math.abs(Math.sin((k * (3 + (id % 7))) / 90) * Math.cos((k + id * 13) / (17 + (id % 5)))))])),
    async findStations({ q, tag, country, from }) {
      await wait()
      if (query.has('offline')) throw 'couldn’t reach Radio Browser'
      if (q === 'nothing') return [[], false]
      return [Array.from({ length: from ? 25 : 60 }, (_, k) => station(from + k + 1)).map((s) => ({ ...s, ...(tag && { tags: tag }), ...(country && { country }) })), !from]
    },
    async keepStation(s) { const had = dial.find((x) => x.id === s.id || x.url === s.url), k = { ...s, id: had?.id ?? 1 + Math.max(0, ...dial.map((x) => x.id)) }; dial = had ? dial.map((x) => (x === had ? k : x)) : [...dial, k]; return structuredClone(k) },
    async dropStation(id) { dial = dial.filter((s) => s.id !== id) }, async orderStations(ids) { dial = ids.flatMap((id) => dial.find((s) => s.id === id) ?? []) },
    async logo(url, or) { await wait(); const k = Number(/(\d+)\.png/.exec(url)?.[1] ?? 0); return k && k % 7 ? face(station(k).name) : or ? face(or) : null },
    async findShows({ q, kind }) { await wait(); if (query.has('offline')) throw 'couldn’t reach Apple’s directory'; if (q === 'nothing') return []; return SHOWS.map((name, k): Found => ({ name: k ? name : `${q} and other signals`, by: WHO[k], url: feed(k), art: `http://pretend.fm/${k}.png`, kind: kind ? q : KIND[k % 7], count: 12 + k * 31, last: today - k * 90000 })) },
    async peekShow(url) { await wait(); const k = Number(/(\d+)\.xml/.exec(url)?.[1] ?? -1); if (k < 0) throw 'there’s no podcast at that address'; const s = mine.find((x) => x.k === k); return { ...show({ k, looked: 0 }), id: s ? k + 1 : null, art: `http://pretend.fm/${k}.png`, episodes: issue(k).map((e) => ({ ...e, id: 0, heard: false, fresh: false, got: false })) } },
    async followShow(url) { await wait(); const k = Number(/(\d+)\.xml/.exec(off(url))?.[1] ?? -1); if (k < 0) throw 'there’s no podcast at that address'; if (!mine.some((x) => x.k === k)) { mine = [...mine, { k, looked: today }]; for (const [n, e] of issue(k).entries()) eps.set(e.id, { ...e, heard: false, fresh: !n, got: false }) } return show(mine.find((x) => x.k === k)!) },
    async dropShow(id) { mine = mine.filter((x) => x.k !== id - 1); for (const e of [...eps.values()]) if (e.show === id) eps.delete(e.id) },
    shows: async () => mine.map(show), episodes: async (id) => { await wait(); return structuredClone(all(id - 1)) }, waiting: async () => structuredClone(toHear()), notes: async (id) => (id % 7 === 3 ? '' : NOTES),
    async lookShows(id) { const l = mine.filter((x) => !id || x.k === id - 1); let n = 0; for (const [i, x] of l.entries()) { tell('looked', [i, l.length]); await new Promise((f) => setTimeout(f, 150)); x.looked = today; const key = (x.k + 1) * 10000 + 1; if (x.k % 3 === 1 && !eps.has(key)) { n++; eps.set(key, { ...issue(x.k)[0], id: key, title: 'Hot off the press', at: today, heard: false, fresh: true, got: false }) } } tell('looked', [l.length, l.length]); return n },
    async markEpisodes(ids, heard) { for (const id of ids) eps.set(id, { ...eps.get(id)!, heard, place: 0, fresh: false }) },
    spot(id, at) { const e = eps.get(id); if (e) eps.set(id, { ...e, place: at, fresh: false }) },
    fetchEpisode(id) { tell('fetch', { id, state: 'waiting', done: 0, of: 0, note: '', e: null }); let n = 0; coming.set(id, window.setInterval(() => { n += 4e6; if (n < 4e7) return void tell('fetch', { id, state: 'coming', done: n, of: 4e7, note: '', e: null }); clearInterval(coming.get(id)); coming.delete(id); if (id % 17 === 0) return void tell('fetch', { id, state: 'failed', done: 0, of: 0, note: 'the other end hung up', e: null }); const e = { ...eps.get(id)!, got: true, secs: eps.get(id)!.secs || 1800 }; eps.set(id, e); tell('fetch', { id, state: 'here', done: 0, of: 0, note: '', e: { ...e } }) }, 300)) },
    stopFetch(id) { clearInterval(coming.get(id)); coming.delete(id); tell('fetch', { id, state: 'off', done: 0, of: 0, note: '', e: null }) },
    async dropEpisode(id) { const e = { ...eps.get(id)!, got: false }; eps.set(id, e); return { ...e } },
    async episode(id, at, play, speed) { if (!eps.get(id)?.got) throw 'that episode hasn’t been downloaded'; if (air) { quit(); air = null } pod = { id, speed }; t = at; on = play; tell('route', { rate_in: 44100, bits_in: null, ch_in: 2, gain: 0, out: { rate: 48000, ch: 2, kind: 'F32', exclusive: false } }); if (play) tell('song', { id: 2 ** 40 + id, i: 0, at }) },
    speed(v) { if (pod) pod.speed = v }, async showSpeed(id, v) { if (v) pace.set(id, v); else pace.delete(id) }, readShows: async () => [0, 7, 1], writeShows: async () => mine.length, podsFolder: async () => 'C:\\Pretend\\podcasts', pickPodsFolder: async () => 'D:\\Podcasts', usualPodsFolder: async () => 'C:\\Pretend\\podcasts', openLink: (url) => console.log('open', url),
    days: async () => { const m = new Map<string, { day: string; secs: number; plays: number }>(); for (const l of past) { const day = dayOf(l.at), x = m.get(day) ?? { day, secs: 0, plays: 0 }; x.secs += l.secs; x.plays += Number(l.done); m.set(day, x) } return [...m.values()] },
    async tally(from, to) {
      const l = past.filter((x) => { const d = dayOf(x.at); return d >= from && d < to }), hours = Array<number>(24).fill(0), sum = (f: (x: Listen) => number) => l.reduce((n, x) => n + f(x), 0), first = new Map(past.toReversed().map((x) => [x.title + x.artist, x.at]))
      const top = (key: (x: Listen) => string, as: (x: Listen) => [number | null, string, string]) => { const m = new Map<string, import('../backend').Top>(); for (const x of l) { const k = key(x), [id, name, by] = as(x); if (!name) continue; const t = m.get(k) ?? { id, name, by, cover: x.cover, plays: 0, secs: 0 }; t.plays += Number(x.done); t.secs += x.secs; m.set(k, t) } return [...m.values()].sort((a, b) => b.plays - a.plays || b.secs - a.secs).slice(0, 100) }
      for (const x of l) hours[new Date(x.at * 1000).getHours()] += x.secs
      return { secs: sum((x) => x.secs), plays: sum((x) => Number(x.done)), skips: sum((x) => Number(!x.done && x.secs < 20)), fresh: [...first.values()].filter((at) => dayOf(at) >= from && dayOf(at) < to).length, hours, songs: top((x) => x.title + x.artist, (x) => [x.track, x.title, x.artist]), artists: top((x) => x.artist, (x) => [null, x.artist, '']), albums: top((x) => x.album + x.artist, (x) => [x.track && byId.get(x.track)!.album, x.album, x.artist]), sources: Object.entries(Object.groupBy(l, (x) => x.source)).map(([k, v]): [string, number] => [k, v!.reduce((n, x) => n + x.secs, 0)]).sort((a, b) => b[1] - a[1]) }
    },
    listens: async (from, to, skip) => past.filter((x) => { const d = dayOf(x.at); return d >= from && d < to }).toReversed().slice(skip, skip + 200), forget: async (id) => { past = id === null ? [] : past.filter((x) => x.id !== id) },
    tune(id, { url }, play) { pod = null; quit(); air = { id, url }; on = play; t = 0; if (play) calling() },
    queue(ids, at, from, play) { if ((air || pod) && from === null) return; pod = null; if (air) { quit(); air = null; on = false } q = ids; i = at; if (from !== null) { t = from; if (play) on = true; song() } },
    jump(k) { i = k; t = 0; on = true; song() }, seek(at) { if (!air) t = at }, play(v) { on = v; if (pod) return; if (air) { if (v) calling(); else quit() } else if (v) song() }, repeat(v) { repeat = v }, last(v) { last = v }, volume() {},
    devices: async () => [{ id: 'a', name: 'Speakers (Pretend)', default: true }, { id: 'b', name: 'Headphones (Pretend)', default: false }],
    audio(v, keep) { audio = v; if (keep) localStorage.setItem('nocturne.audio', JSON.stringify(v)); song() }, small: async () => {}, clipboard: async () => 'pasted words', peek() {}, sit() {}, feel() {}, behind() {}, room: async () => 1, mascots: () => cast(), addMascot: async () => (await cast())[0]?.id ?? null, dropMascot: async () => {}, mascot: (id, file) => `/pretend-mascots/${id}/${file}.webp`, async swap() {}, veil: async (solid, through, glide) => { Object.assign(document.documentElement.style, { opacity: solid === 1 ? '' : String(solid), transition: glide ? 'opacity .5s' : '' }); document.documentElement.dataset.through = String(through); return document.hasFocus() }, window() {},
  }
}
