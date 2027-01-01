import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/500.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/600.css'
import '@fontsource/tektur/700.css'
import './fonts/limelight.css'
import './styles.css'
import { listMenu, queueList, stopping } from './actions'
import { away, unpackBag } from './away'
import { backend, type Given, type Shape } from './backend'
import { desk } from './desk'
import { theater } from './theater'
import { $, $$, el, html, icon, many, tell } from './dom'
import { frameItems } from './experiments/frames'
import { frame } from './frame'
import { float } from './float'
import { flip, nextPreset, toggleEq } from './eqedit'
import { everywhere, stationHit } from './everywhere'
import { ACTS, keyOf, pressed, sayKeys } from './keys'
import { column, ignoreWords, lib, type SortKey } from './library'
import { luna } from './lunaris'
import { menus, onMenu, type Do, type Item } from './menu'
import { mini } from './mini'
import { nextRepeat } from './mix'
import { native } from './native'
import { editTags } from './tagedit'
import { hops, player } from './player'
import { pods } from './podcasts'
import { radio } from './radio'
import { settings } from './settings'
import { changed, load, moves, setPrefs, store, type Prefs } from './store'
import { changes, current, light, LOOKS, onColors, OURS, PARTS, shape, strip as bare, wear, type Changes, type LookId } from './theme'
import { adopt, become, hold, who, worn as outfit } from './luna/who'
import { KINDS, PANES } from './panes'
import { PICTURES } from './panes/pictures'
import { slim, type Act } from './slim'
import { pour, slime } from './slime'
import { welcome } from './welcome'
import { wheel } from './wheel'
import { unpack } from './parcels'
import { talking, order } from './voice'
import { wants } from './wants'
import { words } from './words'

const app = $('#app')
let size: Shape = 'full'
const read = <T>(s: string | undefined, or: T): T => { try { return s ? (JSON.parse(s) as T) : or } catch { return or } }

const from = await backend.start().catch((e) => { document.body.textContent = `Nocturne couldn’t open its library: ${e}`; throw e })
const saved = from.saved
load(from.audio, from.options, read<Partial<Prefs>>(saved['ui.prefs'], {}))
adopt(from.mascots)
PANES.lunaris.name = PARTS.lunaris[0] = who.name
for (const p of Object.values(PARTS)) if (p[2] === 'Lunaris') p[2] = who.name
/** What a setting changes out here, as things stand. */
const apply: Partial<Record<keyof Prefs, () => void>> = {
  ignore() { ignoreWords(store.prefs.ignore) }, glide() { document.body.classList.toggle('still', store.prefs.glide === 'off') },
  access() { document.body.classList.toggle('outlined', store.prefs.access) },
  scene() { bare({ backdrop: store.prefs.scene, rays: !store.prefs.rays, corners: store.prefs.corners }) },
  coverLight() { light(store.prefs.coverLight) },
  // The small windows are made to measure, so only the full one grows.
  zoom() { backend.zoom(size === 'full' ? store.prefs.zoom : 1) },
}
apply.rays = apply.corners = apply.scene
apply.wall = apply.wallBlur = apply.wallDim = apply.wallFit = apply.wallAt = apply.wallCrops = () => stage.paper()
apply.ignore!(); apply.glide!(); apply.access!(); apply.coverLight!()
wear((saved['ui.look'] ?? 'hologram') as LookId, read<Changes>(saved['ui.colors'] ?? saved['ui.colours'], {}))
slime()
if (sessionStorage.getItem('poured')) { sessionStorage.removeItem('poured'); void pour(false) }
const [sort, down] = read<[SortKey, boolean]>(saved['ui.sort'], ['album', false])
if (column(sort)) { lib.sort = column(sort); lib.down = !!down }
lib.fill(from.shelf)
lib.setLists(from.lists)
radio.start(from.stations, saved['ui.heard'])
wants.start()
// Listening comes first: a file that's gone is reported at once.
player.listen()
await backend.ready()
player.restore(saved, from.shows, from.waiting, from.back)
pods.start(from.shows, from.waiting)
words.lookup = saved['ui.lookup'] === 'on'
luna.start(saved['ui.notes'], saved['ui.cloud'] === 'on')
const was = from.back ? unpackBag(from.back.bag) : 'full'

app.append(
  el`<header class="top" data-tauri-drag-region><b data-tauri-drag-region>Nocturne</b><span data-tauri-drag-region></span><button class="do" data-do="find" aria-label="Search" title="Search">${icon.find}</button><button class="do" data-do="settings" aria-label="Settings" title="Settings">${icon.tune}</button><button class="do" data-do="small" aria-label="Small window" title="Small window">${icon.small}</button>${backend.real && html`<button data-w="min" aria-label="Minimize">${icon.min}</button><button data-w="max" aria-label="Maximize">${icon.grow}</button><button data-w="close" aria-label="Close">${icon.close}</button>`}</header>`,
  el`<main></main>`,
)
const main = $('main'), stage = frame(main), set = settings(app, from), hall = theater(app, (on) => { stage.rest(on); drift() })

// ---- how much of a window there is
const resize = async (to: Shape) => {
  if (to === size) return
  hall.close()
  const before = size
  size = to
  document.body.classList.toggle('slimmed', to !== 'full')
  if (to !== 'full') { stage.rest(true); if (store.prefs.tiny !== to) setPrefs({ tiny: to }) }
  strip.show(to === 'slim'); little.show(to === 'mini')
  if (to === 'full') stage.rest(false)
  if (store.prefs.zoom !== 1 && (before === 'full' || to === 'full')) apply.zoom!()
  drift()
  // Solid again before it grows, and only see-through once it's small.
  if (to === 'full') float(false)
  if (before === 'slim') hold(false, false)
  await backend.small(to).then(() => { if (size === to && to !== 'full') float(true); if (size === 'slim') hold(true, moves()) }, (e) => tell(String(e)))
}
/** For things that are on a pane: they can't be seen in a small window, nor behind the Theater. */
const front = () => { hall.close(); void resize('full') }
/** The Theater's in the full window too. */
const watch = async (f: () => void) => { if (size !== 'full') await resize('full'); f() }
const other = () => resize(size === 'slim' ? 'mini' : 'slim'), small = () => resize(size === 'full' ? store.prefs.tiny : 'full')
changed.add((kind, k) => { if (kind === 'prefs' && (k === 'peek' || k === 'pose' || k === 'roams' || k === 'sitSize' || k === 'outfit' || k === 'clothes' || k === 'pal')) hold(size === 'slim', moves()) })
if (store.prefs.roams) hold(false, false)
// Boots off, socks off: by itself that goes by the time of day.
let wears = outfit()
setInterval(() => { if (wears !== outfit()) { wears = outfit(); for (const f of changed) f('prefs', 'outfit') } }, 60000)
const lets = () => setPrefs({ through: !store.prefs.through })
const outside = (): (Do | '-')[] => [
  { say: player.on ? 'Pause' : 'Play', run: () => player.toggle() }, { say: hops()[1], run: () => player.go(1) }, { say: hops()[0], run: () => player.go(-1) }, '-',
  { say: `Shuffle: ${player.shuffle ? 'on' : 'off'}`, run: () => player.setShuffle(!player.shuffle) }, { say: `Repeat: ${{ off: 'off', all: 'the list', one: 'this song' }[player.repeat]}`, run: nextRepeat }, '-',
  { say: `Fade when idle: ${store.prefs.fade ? 'on' : 'off'}`, run: () => setPrefs({ fade: !store.prefs.fade }) }, { say: `Clickthrough: ${store.prefs.through ? 'on' : 'off'}`, run: lets }, '-',
  { say: 'Slim', run: other }, { say: 'Full window', run: () => resize('full') }, '-', { say: 'Close Nocturne', run: () => backend.window('close') },
]
const acts = (): Act[] => [
  { say: `Shuffle: ${player.shuffle ? 'on' : 'off'}`, icon: 'shuffle', on: player.shuffle, stay: true, run: () => player.setShuffle(!player.shuffle) },
  { say: `Repeat: ${{ off: 'off', all: 'the list', one: 'this song' }[player.repeat]}`, icon: 'repeat', on: player.repeat !== 'off', stay: true, run: nextRepeat },
  { say: `Lyrics: ${store.prefs.slimWords ? 'on' : 'off'}`, icon: 'words', on: store.prefs.slimWords, stay: true, run: () => setPrefs({ slimWords: !store.prefs.slimWords }) },
  { say: `${who.name}: ${store.prefs.peek ? 'on' : 'off'}`, icon: 'lunaris', on: store.prefs.peek, stay: true, run: () => setPrefs({ peek: !store.prefs.peek }) },
  { say: `Fade when idle: ${store.prefs.fade ? 'on' : 'off'}`, icon: 'fade', on: store.prefs.fade, stay: true, run: () => setPrefs({ fade: !store.prefs.fade }) },
  { say: `Clickthrough: ${store.prefs.through ? 'on' : 'off'}`, icon: 'through', on: store.prefs.through, run: lets },
  { say: 'Mini', icon: 'mini', run: other }, { say: 'Full window', icon: 'grow', run: () => resize('full') }, { say: 'Close Nocturne', icon: 'close', run: () => backend.window('close') },
]
const strip = slim(app, () => resize('full'), other, acts), little = mini(app, () => resize('full'), other, outside, saved['ui.mini'])
changed.add((kind, k) => { if (kind === 'prefs' && k === 'tiny' && size !== 'full') resize(store.prefs.tiny) })
const dress = (k: LookId) => { wear(k); backend.save('look', k) }
const spin = wheel(app, () => ({
  looks: Object.entries(LOOKS).map(([k, l]) => ({ name: l.name, sub: 'Look', run: () => dress(k as LookId) })),
  sets: stage.sets.slice(0, 13).map((k) => ({ name: k.name, sub: 'Arrangement', run: () => { hall.close(); stage.arrange(k.id) } })),
  sizes: [...(['slim', 'mini'] as const).map((k) => ({ name: k === 'slim' ? 'Slim' : 'Mini', sub: 'Small window', run: () => void resize(k) })), { name: 'Theater', sub: 'Full screen', run: () => hall.show() }],
}), () => size === 'full')
$('[data-do=settings]').onclick = () => set.open(); $('[data-do=small]').onclick = small;
for (const b of $$('[data-w]')) b.onclick = () => backend.window(b.dataset.w as 'min' | 'max' | 'close')
pods.bring = () => { front(); stage.bring('pods', 'Podcasts') }
luna.settings = () => set.open('lunaris')
{
  /** Undoes what's just been done to the panes, unless they've been changed again since. */
  const panes = (f: () => void) => { front(); f(); let at = 0; setTimeout(() => { at = stage.undoAt }, 900); return () => { if (!at || at === stage.undoAt) stage.undo(); else tell('The panes have changed since.') } }
  luna.hands = {
    looks: () => Object.entries(LOOKS).map(([k, l]) => ({ name: l.name, on: k === current(), run: () => { const was = current(); dress(k as LookId); return () => dress(was) } })),
    sets: () => stage.sets.map((s) => ({ name: s.name, on: s.id === stage.arranged, run: () => panes(() => stage.arrange(s.id)) })),
    panes: () => KINDS.map((k) => ({ name: PANES[k].name, also: PICTURES[k].also, on: size === 'full' && stage.has(k), run: () => panes(() => { if (!stage.has(k)) stage.add(k) }) })),
    windows: () => (['slim', 'mini', 'full'] as const).map((k) => ({ name: { slim: 'Slim', mini: 'Mini', full: 'Full window' }[k], on: k === size, run: () => { const was = size; void resize(k); return () => void resize(was) } })),
    hall(scene, sing) { const was = store.prefs.hall; if (scene) setPrefs({ hall: scene }); void watch(() => hall.show(sing)); return () => { hall.close(); if (scene) setPrefs({ hall: was }) } },
    settings: () => set.list(), open: (page, name) => set.open(page, name),
    keys: () => Object.entries(ACTS).flatMap(([k, a]) => (keyOf(k) ? [{ name: a.name, key: sayKeys(keyOf(k)).join('+') }] : [])),
    seats: () => (size === 'full' ? stage.seats() : []),
  }
}
words.karaoke = () => void watch(() => hall.show(true))
words.settings = () => set.open('lyrics', 'Online lookup')
menus(app, () => stage.tail())
native()
// Right-clicking anywhere that has no menu of its own.
onMenu(app, () => ({ items: [
  ...stage.tail(), { say: 'Look', more: () => Object.entries(LOOKS).map(([k, l]): Item => ({ say: l.name, on: k === current(), run: () => dress(k as LookId) })) }, { say: 'Frame experiments', more: frameItems }, '-',
  { say: player.on ? 'Pause' : 'Play', note: 'Space', run: () => player.toggle() }, { say: hops()[1], note: 'Ctrl →', run: () => player.go(1) }, { say: hops()[0], note: 'Ctrl ←', run: () => player.go(-1) }, stopping(), { say: 'Undo queue change', note: 'Ctrl Z', off: !player.undoable, run: () => player.undo() }, { say: 'Save queue as playlist…', off: !player.queue.length, run: queueList }, '-',
  { say: 'Theater', note: 'F', run: () => hall.show() }, { say: 'Karaoke', note: 'K', run: () => hall.show(true) }, { say: 'Wheel', note: 'Q', run: () => spin.show() }, { say: 'Small window', note: 'S', run: small }, { say: 'Settings', note: 'Ctrl ,', run: () => set.open() },
] }))

const title = () => { document.title = player.track ? `${player.track.title} – ${player.track.artist}` : 'Nocturne' }
player.subs.add(title)
title()
const P = () => store.prefs
changed.add((kind, k) => { if (kind !== 'prefs') return; apply[k as keyof Prefs]?.(); if (k === 'ignore') lib.build() })
apply.scene!()
if (store.prefs.zoom !== 1) apply.zoom!()
desk()

// ---- nothing here yet
const hello = welcome(main, { add: () => set.addFolder(), folders: () => from.folders, wear: (k) => dress(k), arrange: (k) => void stage.arrange(k) })

backend.on('scanned', () => void backend.shelf().then((s) => {
  setTimeout(hello.done)
  // Same songs as before? Then there's no reason to redraw anything.
  if (JSON.stringify(s) === JSON.stringify(from.shelf)) return
  from.shelf = s
  lib.fill(s)
  player.refresh()
}, (e) => tell(String(e))))
backend.on('learned', (l) => lib.learn(l))
backend.on('studied', ([, of]) => { if (!of) lib.again() })
backend.on('trouble', (e) => tell(e))
const mark = () => { document.documentElement.dataset.look = current() }
onColors(mark); mark()
// Paired phones wear the same look, so it's written down where the Rust side can hand it to them. A mascot's look goes along whole, without its picture.
let worn = ''
const lend = () => {
  if (!store.options.phone) return
  const id = current(), l = JSON.stringify({ id, own: changes()[id] ?? {}, corners: store.prefs.corners, made: OURS.has(id) ? undefined : { ...LOOKS[id], shape: { ...LOOKS[id].shape, wall: undefined } } })
  if (l !== worn) { worn = l; backend.save('phone-look', l) }
}
onColors(lend); changed.add((_, k) => { if (k === 'phone' || k === 'corners') lend() }); lend()
// On an OLED screen, things that never move can leave a mark. For looks made for one, everything shifts by a hair every few minutes. A
// small window sits in one place for hours, so that moves itself, by a pixel a minute.
const SHIFTS = [[0, 0], [1, 1], [2, 0], [1, -1], [0, -2], [-1, -1], [-2, 0], [-1, 1]]
let shift = 0, shifting = 0
function drift() {
  clearInterval(shifting); shift = 0
  const full = size === 'full', on = shape().drift || hall.open || (!full && store.prefs.creep), go = () => { app.style.translate = on && full ? SHIFTS[shift++ % SHIFTS.length].map((v) => `${v}px`).join(' ') : '' }
  go()
  if (on) shifting = window.setInterval(full ? go : () => backend.creep(++shift), full ? 180_000 : 60_000)
}
apply.creep = drift
onColors(drift); drift()

// ---- what the keys do, here and anywhere
/** Songs have to be on screen to be shown there. */
const listed = () => { front(); if (!(['songs', 'ridge', 'booklet'] as const).some((k) => stage.has(k))) stage.bring('songs', 'Browser') }
const find = () => { front(); if (!$$('.mp:not([hidden]) input[type=search]').length) stage.bring('songs', 'Browser'); setTimeout(() => ($('.mp:not([hidden]) input[type=search]') as HTMLInputElement | null)?.select(), 80) }
/** What a key can do is listed as an action, not again as the setting for its key. */
const keyed = { has: (name: string) => Object.values(ACTS).some((a) => a.name === name) }
const search = everywhere({ show: listed, groups: [
  { name: 'Playlists', most: 4, all: () => lib.lists.map((l) => ({ name: l.name, sub: many(lib.songs(l).length, 'song'), icon: 'queue', does: ['Show', () => { listed(); lib.only('list', l) }], also: ['Play', () => player.play(lib.songs(l))], menu: () => listMenu(l) })) },
  { name: 'Stations', most: 3, all: () => player.kept.map(stationHit) },
  { name: 'Podcasts', most: 3, all: () => pods.shows.map((s) => ({ name: s.name, sub: s.by, icon: 'pods', ...(s.cover && { img: backend.cover(s.cover, 128) }), does: ['Show', () => { pods.bring(); pods.see(s) }] })) },
  { name: 'Arrangements', most: 3, all: () => stage.sets.map((k) => ({ name: k.name, icon: 'lay', does: ['Open', () => { front(); stage.arrange(k.id) }] })) },
  { name: 'Panes', most: 3, all: () => KINDS.filter((k) => !stage.has(k)).map((k) => ({ name: PANES[k].name, words: PICTURES[k].also, icon: 'lay', does: ['Add', () => { front(); stage.add(k) }] })) },
  { name: 'Looks', most: 3, all: () => Object.entries(LOOKS).map(([k, l]) => ({ name: l.name, icon: 'look', does: ['Wear', () => dress(k as LookId)] })) },
  { name: 'Settings', most: 5, all: () => [...set.pages.map((p) => ({ name: p.name, sub: 'Settings', icon: p.icon, does: ['Open', () => set.open(p.id)] satisfies [string, () => void] })), ...set.list().filter((r) => !keyed.has(r.name) || r.page !== 'keys').map((r) => ({ name: r.name, sub: r.in, words: r.also, icon: r.icon, does: ['Open', () => set.open(r.page, r.name)] satisfies [string, () => void] }))] },
  { name: 'Actions', most: 4, all: () => Object.entries(ACTS).filter(([k, a]) => a.group !== 'Theater' && !['find', 'talk'].includes(k)).map(([k, a]) => ({ name: a.name, words: a.group, icon: 'keys', note: keyOf(k) && sayKeys(keyOf(k)).join(' '), does: ['Do it', () => a.run()] })) },
] })
$('[data-do=find]').onclick = () => void watch(search)
const mine = (f: (t: NonNullable<typeof player.track>) => void) => () => { if (player.mine) f(player.mine) }
const act = (group: string, l: Record<string, [name: string, key: string, run: () => void]>, when?: () => boolean) => { for (const [id, [name, key, run]] of Object.entries(l)) ACTS[id] = { name, group, key, run, when } }
act('Playing', {
  toggle: ['Play or pause', 'Space', () => player.toggle()], next: ['Next song', 'Ctrl+ArrowRight', () => player.go(1)], prev: ['Previous song', 'Ctrl+ArrowLeft', () => player.go(-1)],
  ahead: ['Seek forward', 'ArrowRight', () => player.seek(player.t + P().skip)], back: ['Seek back', 'ArrowLeft', () => player.seek(player.t - P().skip)],
  far: ['Seek forward 30 s', 'Shift+ArrowRight', () => player.seek(player.t + 30)], farBack: ['Seek back 30 s', 'Shift+ArrowLeft', () => player.seek(player.t - 30)],
  radio: ['Toggle radio', 'KeyR', () => { if (!radio.swap()) { front(); stage.bring('radio', 'Radio') } }],
  lunaris: [who.name, 'KeyT', () => { front(); stage.bring('lunaris', 'Lunaris'); setTimeout(() => $('.mp:not([hidden]) .lu textarea')?.focus(), 60) }],
  history: ['History', 'KeyH', () => { front(); stage.bring('history', 'History') }],
  pods: ['Toggle podcast', 'KeyP', () => { if (!pods.swap()) pods.bring() }], faster: ['Podcast faster', 'BracketRight', () => pods.step(1)], slower: ['Podcast slower', 'BracketLeft', () => pods.step(-1)],
  shuffle: ['Shuffle', '', () => player.setShuffle(!player.shuffle)], repeat: ['Repeat', '', nextRepeat], last: ['Stop after this song', '', () => player.stopAfter(!player.last)], undo: ['Undo', 'Ctrl+KeyZ', () => (stage.undoAt > player.undoAt ? stage : player).undo()], redo: ['Redo', 'Ctrl+Shift+KeyZ', () => (stage.redoAt > player.redoAt ? stage : player).redo()],
})
act('Voice', { talk: ['Hold to talk', 'KeyV', () => {}] })
act('Volume', { louder: ['Volume up', 'Ctrl+ArrowUp', () => hall.volume(1)], quieter: ['Volume down', 'Ctrl+ArrowDown', () => hall.volume(-1)], mute: ['Mute', 'KeyM', () => player.mute()] })
act('Equalizer', { eq: ['Equalizer on or off', '', toggleEq], eqNext: ['Next preset', '', () => nextPreset(1)], eqPrev: ['Previous preset', '', () => nextPreset(-1)], eqFlip: ['Compare A and B', '', flip] })
act('Current song', { love: ['Heart', 'KeyL', () => (player.live ? void radio.heart(player.live.s) : mine((t) => lib.love([t], !t.love))())], ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`rate${n}`, [many(n, 'star'), `Ctrl+Digit${n}`, mine((t) => lib.rate([t], n))]])), want: ['Add to want list', 'KeyW', () => { const w = wants.on(); if (w) void wants.flip(w); else if (player.live && !player.live.name) tell('This station hasn’t said what’s on.', false); else if (player.track && !player.pod) tell('You have this one.', false) }], tags: ['Edit tags', 'KeyE', mine((t) => editTags([t]))], rate0: ['Clear rating', 'Ctrl+Digit0', mine((t) => lib.rate([t], 0))] })
act('Nocturne', { find: ['Search', 'Ctrl+KeyF', () => void watch(search)], filter: ['Search songs', 'Slash', find], wheel: ['Wheel', 'KeyQ', () => spin.show()], hall: ['Theater', 'KeyF', () => void watch(hall.toggle)], sing: ['Karaoke', 'KeyK', () => void watch(hall.karaoke)], settings: ['Settings', 'Ctrl+Comma', () => set.open()], full: ['Full window', '', () => resize('full')], slim: ['Small window', 'KeyS', small], swap: ['Swap Slim and Mini', '', other], through: ['Clickthrough', '', lets] })
// Up and down pick songs everywhere else.
act('Theater', { hallUp: ['Volume up', 'ArrowUp', () => hall.volume(1)], hallDown: ['Volume down', 'ArrowDown', () => hall.volume(-1)], hallNext: ['Next scene', 'PageDown', () => hall.turn(1)], hallPrev: ['Previous scene', 'PageUp', () => hall.turn(-1)], hallFull: ['Full screen', 'F11', () => hall.fill()] }, () => hall.open)
talking()
backend.on('press', (what) => (order(what) ? undefined : what === 'play' ? !player.on && player.toggle() : what === 'pause' ? player.on && player.toggle() : ACTS[what]?.run()))
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement
  if (e.ctrlKey && e.code === 'KeyZ' && t.closest('input:not([type=range]), textarea')) return
  if (spin.open || document.querySelector('dialog[open]')) return
  const typing = t.closest('input:not([type=range]), select, textarea'), plain = !e.ctrlKey && !e.altKey && !e.metaKey
  // Buttons have their own use for these, and so does a place to type for everything but Ctrl and Alt.
  // The arrows have a use in lists, sliders and drawings of their own. The song's own line isn't one of those: there they do what they do everywhere.
  if (plain && e.key.startsWith('Arrow') && (e.defaultPrevented || (t.matches('input[type=range]') && t.ariaLabel !== 'Position in song'))) return
  if ((typing && plain) || (plain && (e.key === ' ' || e.key === 'Enter') && t.closest('button'))) return
  if (pressed(e)) e.preventDefault()
})

/** Files and folders dropped on the window, or opened with Nocturne from Explorer. */
const given = (g: Given) => {
  if (g.mascot) return void become(g.mascot).catch((e) => tell(String(e)))
  const songs = g.songs.flatMap((id) => lib.byId.get(id) ?? [])
  if (songs.length) player.play(songs)
  if (g.lists) void backend.lists().then((l) => lib.setLists(l), (e) => tell(String(e)))
  if (g.folders || g.lists) tell([g.folders && `${many(g.folders, 'folder')} added`, g.lists && `${many(g.lists, 'playlist')} added`].filter(Boolean).join(', ') + '.', false)
  else if (g.lost) tell(`${many(g.lost, 'file')} skipped: not music.`)
  if (g.parcel.length) { if (size !== 'full') resize('full'); void unpack(g.parcel) }
}
backend.on('given', given)

await document.fonts.ready
hello.check()
stage.start(saved['ui.set'], saved['ui.panes'], saved['ui.arranged'])
// Back from the tray, it's as big as it was, and picks up what's on by now.
if (was !== 'full') await resize(was)
await backend.ready()
const now = await backend.here()
if (now) player.meet(now)
away(() => { hall.close(); return size })
if (from.given) given(from.given)
