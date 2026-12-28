// What can be done with a song, an album or a whole group of songs. Every pane's right-click menu is put together here.
import { backend, EPISODE, type Episode, type Show, type Station, type Want } from './backend'
import { ask, sure } from './ask'
import { amongPicked, pickedSongs, unpick } from './chosen'
import { html, icon, long, many, tell } from './dom'
import { cover, genreOf, lib, summary, type Album, type Picked, type Pick, type Track } from './library'
import { openMenu, type Item, type Menu } from './menu'
import { parts, player, type Visit } from './player'
import { pods, SPEEDS, times } from './podcasts'
import { radio, type Past } from './radio'
import { sayRules, type List } from './smart'
import { editSmart } from './smartedit'
import { setOptions, store } from './store'
import { STORES, wants, type Wish } from './wants'
import { editTags, MOST } from './tagedit'
import { convert } from './convert'

const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)

// ---- clicking a song
/** Does what clicking a song is set to do. */
export function act(l: Track[], i: number) {
  const t = l[i]
  if (!t) return
  if (store.prefs.click === 'only') player.play([t])
  else if (store.prefs.click === 'next') { player.nextUp(t); tell(`Next: ${t.title}`, false) }
  else if (store.prefs.click === 'end') { player.add([t]); tell(`At the end: ${t.title}`, false) }
  else player.play(l, i)
}
/** The same, if this was enough clicks. */
export const tap = (e: MouseEvent, l: Track[], i: number) => { if (store.prefs.taps === 1 ? e.detail < 2 : e.detail === 2) act(l, i) }
/** The station this stands for, if it isn't a song. */
const airing = (t: Track) => (player.live?.track === t ? player.live.s : undefined)
/** The same for another program's song. */
const visiting = (t: Track) => (player.guest?.track === t ? player.guest : undefined)
const heart = (t: Track) => html`<button class="ht ${t.love && 'lit'}" tabindex="-1" aria-label="${t.love ? 'Loved' : 'Not loved'}" title="Heart">♥</button>`
/** For a song that's on and isn't yours yet. */
const wish = () => { const w = wants.on(), had = w && wants.has(w.title, w.artist); return w && html`<button class="wt ${had && 'lit'}" tabindex="-1" aria-label="${had ? 'On your want list' : 'Not on your want list'}" title="${had ? 'Take it off the want list' : 'Add to want list'}">${icon.want}</button>` }
/** Five stars and a heart as one small thing to click. Stations only have the heart, episodes have how fast they go instead, and a song from another program says which one. */
export const marks = (t: Track) => { const s = airing(t), v = visiting(t); return v ? html`<button class="pace" aria-haspopup="menu" title="Playing in ${v.g.name}">${v.g.name}</button>${v.mine ? heart(v.mine) : wish()}` : player.pod?.track === t ? html`<button class="pace" aria-haspopup="menu" title="Speed">${times(player.speed)}</button>` : s ? html`<button class="ht ${radio.kept(s) && 'lit'}" tabindex="-1" aria-label="${radio.kept(s) ? 'On the dial' : 'Not on the dial'}" title="${radio.kept(s) ? 'Take it off the dial' : 'Put it on the dial'}">♥</button>${wish()}` : html`<button class="st" tabindex="-1" aria-label="${many(t.rating, 'star')}" title="Click to give stars"><b>${'★'.repeat(t.rating)}</b>${'★'.repeat(5 - t.rating)}</button>${heart(t)}` }
/** Whether a click was on one of those, having dealt with it. */
export function marked(e: MouseEvent, t: Track): boolean {
  const on = e.target as Element, s = on.closest('.st'), p = on.closest('.pace')
  if (on.closest('.wt')) { const w = wants.on(); if (w) void wants.flip(w); return true }
  const v = visiting(t)
  if (p && v) { openMenu(guestMenu(v), p); return true }
  if (p && player.pod) { openMenu({ title: 'Speed', items: pacing(player.pod.show) }, p); return true }
  if (on.closest('.ht')) { const a = airing(t), x = v?.mine ?? t; if (a) void radio.heart(a); else lib.love([x], !x.love); return true }
  if (!s) return false
  const b = s.getBoundingClientRect(), n = Math.min(5, Math.max(1, Math.ceil(((e.clientX - b.left) / b.width) * 5)))
  lib.rate([t], n === t.rating ? 0 : n)
  return true
}

// ---- playlists
/** Asks for a name, and keeps these songs under it. */
export async function newList(ids: Track[], name = '') { const n = await ask('Name this playlist', name, 'Save'); if (n) { const l = await lib.keepList({ id: null, name: n, smart: null, ids: ids.map((t) => t.id) }); if (l) tell(`Saved “${n}”, ${many(ids.length, 'song')}.`, false); return l } }
const onto = async (l: List, songs: Track[]) => { if (await lib.keepList({ ...l, ids: [...l.ids, ...songs.map((t) => t.id)] })) tell(`Added ${songs.length === 1 ? `“${songs[0].title}”` : many(songs.length, 'song')} to “${l.name}”.`, false) }
const lists = (songs: Track[], name = '', also: Item[] = []): Item => ({ say: 'Playlist', icon: 'song', off: !songs.length, more: () => { const own = lib.lists.filter((l) => l.id > 0 && !l.smart); return [{ say: 'New playlist…', run: () => void newList(songs, name) }, ...(own.length ? ['-' as const] : []), ...own.map((l) => ({ say: l.name, note: String(l.ids.length), run: () => void onto(l, songs) })), ...also] } })
export async function readList() { try { const r = await backend.readList(); if (!r) return; lib.setLists(await backend.lists()); const [l, lost] = r; tell(`Added “${l.name}”, ${many(l.ids.length, 'song')}.${lost ? ` ${many(lost, 'song')} on it ${lost === 1 ? 'isn’t' : 'aren’t'} in your library.` : ''}`, false); const x = lib.lists.find((y) => y.id === l.id); if (x) lib.only('list', x) } catch (e) { oops(e) } }
/** What MusicBee counted, added to what's been counted here. */
export async function fromBee() {
  try {
    const r = await backend.fromBee(); if (!r) return
    lib.fill(await backend.shelf()); player.refresh()
    const got = [r.plays && many(r.plays, 'play'), r.stars && `stars for ${many(r.stars, 'song')}`, r.hearts && many(r.hearts, 'heart')].filter(Boolean).join(', ')
    tell(`${got ? `Added ${got}.` : r.songs ? `Updated ${many(r.songs, 'song')}.` : 'Nothing new in MusicBee.'}${r.lost ? ` ${many(r.lost, 'song')} in it ${r.lost === 1 ? 'isn’t' : 'aren’t'} in your library.` : ''}`, false)
  } catch (e) { oops(e) }
}
export const writeList = (name: string, l: Track[]) => void backend.writeList(name, l.map((t) => t.id)).then((ok) => { if (ok) tell(`Saved “${name}”.`, false) }, oops)
export function listMenu(l: List): Menu {
  const songs = lib.songs(l), mine = l.id > 0
  return { title: l.name, items: [
    { say: 'Play', note: many(songs.length, 'song'), off: !songs.length, run: () => player.play(songs) }, ...(songs.length ? queueing(songs) : []), '-',
    { say: 'Show its songs', run: () => lib.only('list', l) },
    ...(l.smart ? [{ say: mine ? 'Change its rules…' : 'Make one like this…', run: () => editSmart(mine ? l : { ...l, id: 0 }) }, { say: 'Save as playlist…', off: !songs.length, run: () => void newList(songs, l.name) }] : []),
    { say: 'Save as a file…', off: !songs.length, run: () => writeList(l.name, songs) }, other(songs),
    ...(mine ? ['-' as const, { say: 'Rename…', run: () => void ask('Rename this playlist', l.name).then((name) => { if (name) void lib.keepList({ ...l, name }) }) }, { say: 'Delete…', run: () => void sure(`Delete “${l.name}”?`, 'The songs on it stay in your library.', 'Delete').then((yes) => { if (yes) void lib.dropList(l) }) }] : []),
  ] }
}
export const sayList = (l: List) => (l.smart ? sayRules(l.smart) : summary(lib.songs(l)))
/** Moves a song on the playlist that's being shown, or takes it off. Places are counted in what's on screen. */
export function shift(i: number, to: number | null) {
  const l = lib.ordered
  if (!l || l.smart || lib.items.length !== lib.songs(l).length) return
  // Songs whose files are missing keep their places.
  const here = l.ids.flatMap((id, k) => (lib.byId.has(id) ? [k] : [])), ids = [...l.ids], [id] = ids.splice(here[i], 1)
  if (to !== null) ids.splice(here[to], 0, id)
  void lib.keepList({ ...l, ids })
}
const placing = (i: number): Item[] => { const l = lib.ordered; return l && !l.smart && i >= 0 && lib.items.length === lib.songs(l).length ? ['-', { say: 'Move up', note: 'Alt ↑', off: !i, run: () => shift(i, i - 1) }, { say: 'Move down', note: 'Alt ↓', off: i === lib.items.length - 1, run: () => shift(i, i + 1) }, { say: `Take off “${l.name}”`, run: () => shift(i, null) }] : [] }

// ---- stopping
export const sleeping = (): Item[] => [
  { say: 'When this song ends', on: player.last, off: !!player.guest, run: () => player.stopAfter(!player.last) },
  ...[15, 30, 45, 60, 90, 120].map((m) => ({ say: m < 60 ? `In ${m} minutes` : m === 60 ? 'In an hour' : `In ${m / 60} hours`, run: () => player.sleep(m) })),
  '-', { say: 'Don’t stop', off: !player.sleepAt && !player.last, run: () => { player.sleep(0); player.stopAfter(false) } },
]
export const stopping = (): Item => ({ say: 'Stop playing', icon: 'stop', note: player.last ? 'after this' : player.sleepAt ? `in ${Math.max(1, Math.round((player.sleepAt - Date.now()) / 60000))} min` : '', more: sleeping })

const given = (l: Track[]): Item => ({ stars: l.length === 1 || l.every((t) => t.rating === l[0]?.rating) ? (l[0]?.rating ?? 0) : 0, love: l.length > 0 && l.every((t) => t.love), rate: (n) => lib.rate(l, n), heart: (on) => lib.love(l, on) })
const queueing = (l: Track[]): Item[] => [
  { say: 'Play next', icon: 'upnext', run: () => player.nextUp(...l) },
  { say: 'Add to queue', icon: 'enqueue', run: () => player.add(l) },
]
const tags = (l: Track[], say = 'Tags…'): Item => ({ say, off: !l.length || l.length > MOST, run: () => editTags(l) })
const other = (l: Track[]): Item => ({ say: 'Convert…', off: !l.length, run: () => convert(l) })
const edit = (...l: Item[]): Item => ({ say: 'Edit', icon: 'edit', more: () => l })
/** `i` is its place in the list on screen, if that's where it is. `also` is more to edit. */
const about = (t: Track, i = -1, also: Item[] = []): Item[] => [
  lists([t], '', placing(i)),
  { say: 'Go to', icon: 'goto', more: () => [
    { say: t.album.title, note: 'album', run: () => lib.only('album', t.album) }, { say: t.artist, note: 'artist', run: () => lib.only('artist', t.artist) }, { say: genreOf(t), note: 'genre', run: () => lib.only('genre', genreOf(t)) },
    { say: 'Explorer', run: () => void backend.reveal(t.id).catch(oops) },
  ] },
  edit(tags([t]), ...(i >= 0 && lib.items.length > 1 ? [tags(lib.items, `Tags of all ${lib.items.length.toLocaleString()}…`)] : []), ...also, other([t])),
]
export const queueList = () => void newList(player.queue)
export const covers = (a: Album): Item[] => [
  { say: 'Change cover…', run: () => void backend.pickCover(a.id).then((x) => x && lib.swap(x), oops) },
  ...(a.own ? [{ say: 'Original cover', run: () => void backend.dropCover(a.id).then((x) => lib.swap(x), oops) }] : []),
]

/** Takes several songs off the playlist that's being shown. */
const takeOff = (l: List, songs: Track[]) => { const gone = new Set(songs.map((t) => t.id)); void lib.keepList({ ...l, ids: l.ids.filter((id) => !gone.has(id)) }) }
/** For several songs that were picked together. */
const severalMenu = (l: Track[]): Menu => { const on = lib.ordered; return { title: many(l.length, 'song'), short: true, items: [given(l), { say: 'Play', run: () => player.play(l) }, ...queueing(l), '-', lists(l), edit(tags(l), other(l)), ...(on && !on.smart ? ['-' as const, { say: `Take off “${on.name}”`, run: () => takeOff(on, l) }] : []), '-', { say: 'Select none', note: 'Esc', run: unpick }] } }
/** `i` is its place in the list on screen, if that's where it was clicked. If it's one of several that were picked, the menu's for all of them. */
export const trackMenu = (t: Track, play: () => void, i = -1): Menu => (i >= 0 && amongPicked(t).length ? severalMenu(pickedSongs()) : { title: t.title, short: true, art: cover(t.album, 640), items: [given([t]), { say: 'Play', icon: 'play', run: play }, ...queueing([t]), '-', ...about(t, i)] })
/** The song that's on. */
export const nowMenu = (t: Track): Menu => visiting(t) ? guestMenu(visiting(t)!) : player.pod?.track === t ? episodeMenu(player.pod.e) : airing(t) ? stationMenu(airing(t)!) : ({ title: t.title, short: true, art: cover(t.album, 640), items: [given([t]), { say: player.on ? 'Pause' : 'Play', icon: player.on ? 'pause' : 'play', run: () => player.toggle() }, { say: 'Restart', icon: 'prev', run: () => player.seek(0) }, stopping(), '-', ...about(t, -1, covers(t.album))] })
const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => tell('Copied.', false), oops)
/** What can be done about a song you don't have. */
const missing = (w: Wish): Item[] => [
  { say: wants.has(w.title, w.artist) ? 'Take off want list' : 'Add to want list', run: () => void wants.flip(w) },
  { say: 'Find it on', more: () => STORES.map(([say, url]) => ({ say, run: () => backend.openLink(url(encodeURIComponent([w.artist, w.title].filter(Boolean).join(' ')))) })) },
]
const named = (name: string, source: string, cover: string): Item[] => { const t = radio.copy(name); return [...(t ? [{ say: 'Play your copy', run: () => player.play([t]) }] : missing({ ...parts(name), album: '', source, cover })), { say: 'Copy the song’s name', run: () => copy(name) }] }
/** A card on the want list. */
export function wantMenu(w: Want): Menu {
  const mine = w.got === null ? undefined : lib.byId.get(w.got)
  return { title: w.title, items: [
    ...(mine ? [{ say: 'Play', run: () => player.play([mine]) }, ...queueing([mine]), { say: 'Show its album', run: () => lib.only('album', mine.album) }] : missing(w).slice(1)),
    { say: 'Copy the song’s name', run: () => copy([w.artist, w.title].filter(Boolean).join(' - ')) }, '-', { say: 'Remove', run: () => void wants.drop([w.id]) },
  ] }
}
/** What another program is playing. */
function guestMenu({ g, mine }: Visit): Menu {
  return { title: g.title, items: [
    ...(mine ? [given([mine])] : []),
    { say: player.on ? 'Pause' : 'Play', run: () => player.toggle() }, { say: 'Resume music', off: !player.ours.track, run: () => player.leave() }, stopping(), '-',
    ...(mine ? [{ say: 'Play your copy', run: () => player.play([mine]) }, { say: 'Show its album', run: () => lib.only('album', mine.album) }] : missing({ title: g.title, artist: g.artist, album: g.album, source: g.name, cover: g.cover })),
    { say: 'Copy the song’s name', run: () => copy([g.artist, g.title].filter(Boolean).join(' - ')) }, '-',
    ...(g.web ? [] : [{ say: `Open ${g.name}`, run: () => void backend.guestOpen(g.app).catch(oops) }]),
    { say: 'Dismiss', run: () => player.dismiss() },
    { say: `Never show ${g.name}`, run: () => { setOptions({ skip: { ...store.options.skip, [g.app]: g.name } }); tell(`${g.name} won’t show up any more.`, false, { say: 'Undo', run: () => { const { [g.app]: _, ...skip } = store.options.skip; setOptions({ skip }) } }) } },
  ] }
}
export function stationMenu(s: Station): Menu {
  const on = radio.on(s), kept = radio.kept(s), i = player.kept.indexOf(kept!), name = on ? player.live!.name : ''
  return { title: s.name, items: [
    { say: on && player.on ? 'Pause' : 'Listen', run: () => radio.play(s) },
    ...(on ? [{ say: 'Resume music', off: !player.queue.length, run: () => player.leave() }, stopping()] : []), '-',
    { say: kept ? 'Take it off the dial' : 'Put it on the dial', run: () => void radio.heart(s) },
    ...(kept ? [{ say: 'Rename…', run: () => radio.rename(kept) }, { say: 'Move left', note: 'Alt ←', off: !i, run: () => radio.move(kept, -1) }, { say: 'Move right', note: 'Alt →', off: i === player.kept.length - 1, run: () => radio.move(kept, 1) }] : []),
    { say: 'Copy its address', run: () => copy(s.url) }, ...(name ? ['-' as const, ...named(name, s.name, s.cover)] : []),
  ] }
}
/** How fast a show goes, or back to how fast they all do. */
export const pacing = (s: Show): Item[] => [
  ...SPEEDS.map((v) => ({ say: times(v), on: s.speed === v, run: () => void pods.pace(s, v) })), '-',
  { say: 'Default', note: times(store.prefs.podSpeed), on: s.speed === null, run: () => void pods.pace(s, null) },
]
export function episodeMenu(e: Episode): Menu {
  const on = pods.on(e), s = pods.show(e.show), job = pods.jobs.get(e.id), older = pods.open?.id === e.show ? (pods.open.list ?? []).filter((x) => x.at < e.at && !x.heard) : []
  return { title: e.title, items: [
    { say: on && player.on ? 'Pause' : e.got ? (e.place ? 'Carry on' : 'Play') : 'Download and play', note: e.place && e.secs ? `${long(e.secs - e.place)} left` : e.secs ? long(e.secs) : '', run: () => pods.play(e) },
    ...(e.place || on ? [{ say: 'Restart', run: () => pods.play(e, 0) }] : []),
    ...(on ? [{ say: 'Resume music', off: !player.queue.length, run: () => player.leave() }, ...(s ? [{ say: 'Speed', note: times(player.speed), more: () => pacing(s) }] : []), stopping()] : []), '-',
    e.heard ? { say: 'Mark as not heard', run: () => void pods.mark([e], false) } : { say: 'Mark as heard', run: () => void pods.mark([e], true) },
    ...(older.length ? [{ say: 'Mark all before it as heard', note: String(older.length), run: () => void pods.mark(older, true) }] : []),
    job ? { say: 'Stop downloading', run: () => pods.stop(e) } : e.got ? { say: 'Delete the download', run: () => void pods.bin(e) } : { say: 'Download', run: () => pods.fetch(e) }, '-',
    ...(s && pods.open?.id !== s.id ? [{ say: `Show “${s.name}”`, run: () => pods.front(s) }] : []),
    ...(e.got ? [{ say: 'Show in Explorer', run: () => void backend.reveal(EPISODE + e.id).catch(oops) }] : []),
    { say: 'Copy its name', run: () => copy(e.title) },
  ] }
}
export function showMenu(s: Show): Menu {
  const all = (f: (e: Episode) => boolean, then: (l: Episode[]) => void) => () => void backend.episodes(s.id).then((l) => then(l.filter(f)), oops)
  return { title: s.name, items: [
    { say: 'Show its episodes', note: String(s.count), run: () => pods.front(s) },
    { say: s.serial ? 'Play the next one' : 'Play the latest', off: !s.count, run: all((e) => !e.heard, (l) => { const e = l.find((x) => x.place) ?? (s.serial ? l.at(-1) : l[0]); if (e) pods.play(e); else tell('You’ve heard them all.', false) }) },
    { say: 'Check for new episodes', off: !!pods.looking, run: () => void pods.look(s) },
    { say: 'Speed', note: times(pods.speed(s)), more: () => pacing(s) }, '-',
    { say: 'Download the new ones', note: String(s.fresh || ''), off: !s.fresh, run: all((e) => e.fresh && !e.got, (l) => pods.fetch(...l.reverse())) },
    { say: 'Delete its downloads', note: String(s.got || ''), off: !s.got, run: all((e) => e.got, async (l) => { if (await sure(`Delete ${many(l.length, 'download')}?`, 'What you’ve heard is remembered, and they can be downloaded again.', 'Delete')) for (const e of l) await pods.bin(e) }) },
    { say: 'Mark them all as heard…', off: !s.left, run: all((e) => !e.heard, async (l) => { if (await sure(`Mark ${many(l.length, 'episode')} as heard?`, 'Your place in the ones you’ve started is forgotten.', 'Mark them')) void pods.mark(l, true) }) }, '-',
    ...(s.home ? [{ say: 'Open its website', run: () => backend.openLink(s.home) }] : []),
    { say: 'Copy its address', run: () => copy(s.url) },
    { say: 'Stop following…', run: () => void pods.drop(s) },
  ] }
}
/** A song that was on the radio. */
export const pastMenu = (p: Past, kept = true): Menu => ({ title: p.name, items: [...named(p.name, p.from, p.cover), '-', { say: `From ${p.from}`, off: true, run() {} }, ...(kept ? [{ say: 'Clear history…', run: () => radio.clear() }] : [])] })
/** A song that was heard but isn't in your library. */
export const awayMenu = (title: string, artist: string, from = '', cover = ''): Menu => ({ title, items: [...missing({ title, artist, album: '', source: from, cover }), { say: 'Copy the song’s name', run: () => copy([artist, title].filter(Boolean).join(' - ')) }, ...(from ? ['-' as const, { say: `From ${from}`, off: true, run() {} }] : [])] })
/** A song waiting in the queue, at place n. */
export function queueMenu(n: number): Menu | null {
  const t = player.queue[n]
  if (!t) return null
  if (n === player.i) return nowMenu(t)
  // The queue may have moved on by the time something's chosen.
  const still = (f: () => void) => () => { if (player.queue[n] === t) f() }
  const after = n > player.i
  return { title: t.title, short: true, art: cover(t.album, 640), items: [given([t]), { say: 'Play now', icon: 'play', run: still(() => player.jump(n)) }, { say: 'Play next', icon: 'upnext', off: n === player.i + 1, run: still(() => { if (n > player.i) player.remove(n); player.nextUp(t) }) }, { say: 'Remove from queue', icon: 'close', off: !after, run: still(() => player.remove(n)) }, { say: 'Undo queue change', icon: 'undo', note: 'Ctrl Z', off: !player.undoable, run: () => player.undo() }, '-', ...about(t)] }
}
export const albumMenu = (a: Album): Menu => ({ title: a.title, short: true, art: cover(a, 640), items: [given(a.tracks), { say: 'Play', icon: 'play', note: many(a.tracks.length, 'song'), run: () => player.play(a.tracks) }, ...queueing(a.tracks), '-', lists(a.tracks, a.title), { say: 'Go to', icon: 'goto', more: () => [{ say: a.title, note: 'album', run: () => lib.only('album', a) }, { say: a.artist, note: 'artist', off: !a.tracks.some((t) => t.artist === a.artist), run: () => lib.only('artist', a.artist) }] }, edit(tags(a.tracks), ...covers(a), other(a.tracks))] })
export const groupMenu = (title: string, l: Track[], show?: () => void): Menu => ({ title, items: [{ say: 'Play', note: many(l.length, 'song'), off: !l.length, run: () => player.play(l) }, ...(l.length ? [...queueing(l), lists(l, title), edit(tags(l), other(l))] : []), ...(show ? ['-' as const, { say: 'Show in Songs', run: show }] : [])] })
/** Everything that fits one pick, album by album. */
export const pickMenu = (k: Pick, v: Picked, title: string, fits: (t: Track) => boolean): Menu => groupMenu(title, lib.albums.flatMap((a) => a.tracks).filter(fits), () => lib.only(k, v))
