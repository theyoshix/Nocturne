import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/500.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/600.css'
import '@fontsource/tektur/700.css'
import './styles.css'
import { queueList, stopping } from './actions'
import { backend, type Given, type Shape } from './backend'
import { desk } from './desk'
import { $, $$, el, html, icon, many, tell } from './dom'
import { frameItems } from './experiments/frames'
import { frame } from './frame'
import { float } from './float'
import { flip, nextPreset, toggleEq } from './eqedit'
import { ACTS, pressed } from './keys'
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
import { changed, load, setPrefs, store, type Prefs } from './store'
import { current, LOOKS, onColors, shape, strip as bare, wear, type Changes, type LookId } from './theme'
import { slim, type Act } from './slim'
import { wheel } from './wheel'
import { words } from './words'

const app = $('#app')
let size: Shape = 'full'
const read = <T>(s: string | undefined, or: T): T => { try { return s ? (JSON.parse(s) as T) : or } catch { return or } }

const from = await backend.start().catch((e) => { document.body.textContent = `Nocturne couldn’t open its library: ${e}`; throw e })
const saved = from.saved
load(from.audio, from.options, read<Partial<Prefs>>(saved['ui.prefs'], {}))
/** What a setting changes out here, as things stand. */
const apply: Partial<Record<keyof Prefs, () => void>> = {
  ignore() { ignoreWords(store.prefs.ignore) }, glide() { document.body.classList.toggle('still', store.prefs.glide === 'off') },
  scene() { bare({ backdrop: store.prefs.scene, rays: !store.prefs.rays, corners: store.prefs.corners }) },
  // The small windows are made to measure, so only the full one grows.
  zoom() { backend.zoom(size === 'full' ? store.prefs.zoom : 1) },
}
apply.rays = apply.corners = apply.scene
apply.wall = apply.wallBlur = apply.wallDim = apply.wallFit = apply.wallAt = apply.wallCrops = () => stage.paper()
apply.ignore!(); apply.glide!()
wear((saved['ui.look'] ?? 'hologram') as LookId, read<Changes>(saved['ui.colors'] ?? saved['ui.colours'], {}))
const [sort, down] = read<[SortKey, boolean]>(saved['ui.sort'], ['album', false])
if (column(sort)) { lib.sort = column(sort); lib.down = !!down }
lib.fill(from.shelf)
lib.setLists(from.lists)
radio.start(from.stations, saved['ui.heard'])
player.restore(saved, from.shows, from.waiting)
pods.start(from.shows, from.waiting)
words.lookup = saved['ui.lookup'] === 'on'
luna.start(saved['ui.notes'], saved['ui.cloud'] === 'on')
player.listen()

app.append(
  el`<header class="top" data-tauri-drag-region><b data-tauri-drag-region>Nocturne</b><span data-tauri-drag-region></span><button class="do" data-do="settings" aria-label="Settings" title="Settings">${icon.tune}</button><button class="do" data-do="small" aria-label="Small window" title="Small window">${icon.small}</button>${backend.real && html`<button data-w="min" aria-label="Minimize">${icon.min}</button><button data-w="max" aria-label="Maximize">${icon.grow}</button><button data-w="close" aria-label="Close">${icon.close}</button>`}</header>`,
  el`<main></main>`,
)
const main = $('main'), stage = frame(main), set = settings(app, from)

// ---- how much of a window there is
const resize = (to: Shape) => {
  if (to === size) return
  const was = size
  size = to
  document.body.classList.toggle('slimmed', to !== 'full')
  if (to !== 'full') { stage.rest(true); if (store.prefs.tiny !== to) setPrefs({ tiny: to }) }
  strip.show(to === 'slim'); little.show(to === 'mini')
  if (to === 'full') stage.rest(false)
  if (store.prefs.zoom !== 1 && (was === 'full' || to === 'full')) apply.zoom!()
  // Solid again before it grows, and only see-through once it's small.
  if (to === 'full') float(false)
  void backend.small(to).then(() => { if (size === to && to !== 'full') float(true) }, (e) => tell(String(e)))
}
const other = () => resize(size === 'slim' ? 'mini' : 'slim'), small = () => resize(size === 'full' ? store.prefs.tiny : 'full')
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
  { say: `Fade when idle: ${store.prefs.fade ? 'on' : 'off'}`, icon: 'fade', on: store.prefs.fade, stay: true, run: () => setPrefs({ fade: !store.prefs.fade }) },
  { say: `Clickthrough: ${store.prefs.through ? 'on' : 'off'}`, icon: 'through', on: store.prefs.through, run: lets },
  { say: 'Mini', icon: 'mini', run: other }, { say: 'Full window', icon: 'grow', run: () => resize('full') }, { say: 'Close Nocturne', icon: 'close', run: () => backend.window('close') },
]
const strip = slim(app, () => resize('full'), other, acts), little = mini(app, () => resize('full'), other, outside, saved['ui.mini'])
changed.add((kind, k) => { if (kind === 'prefs' && k === 'tiny' && size !== 'full') resize(store.prefs.tiny) })
const dress = (k: LookId) => { wear(k); backend.save('look', k) }
const spin = wheel(app, () => ({
  looks: Object.entries(LOOKS).map(([k, l]) => ({ name: l.name, sub: 'Look', run: () => dress(k as LookId) })),
  sets: stage.sets.map((k) => ({ name: k, sub: 'Arrangement', run: () => stage.arrange(k) })),
  sizes: (['slim', 'mini'] as const).map((k) => ({ name: k === 'slim' ? 'Slim' : 'Mini', sub: 'Small window', run: () => resize(k) })),
}), () => size === 'full')
$('[data-do=settings]').onclick = () => set.open(); $('[data-do=small]').onclick = small
for (const b of $$('[data-w]')) b.onclick = () => backend.window(b.dataset.w as 'min' | 'max' | 'close')
pods.bring = () => { if (size !== 'full') resize('full'); if (!stage.has('pods')) stage.arrange('Podcasts') }
luna.settings = () => set.open('lunaris')
words.settings = () => set.open('lyrics', 'Look up missing lyrics online')
menus(app, () => stage.tail())
native()
// Right-clicking anywhere that has no menu of its own.
onMenu(app, () => ({ items: [
  ...stage.tail(), { say: 'Look', more: () => Object.entries(LOOKS).map(([k, l]): Item => ({ say: l.name, on: k === current(), run: () => dress(k as LookId) })) }, { say: 'Frame experiments', more: frameItems }, '-',
  { say: player.on ? 'Pause' : 'Play', note: 'Space', run: () => player.toggle() }, { say: hops()[1], note: 'Ctrl →', run: () => player.go(1) }, { say: hops()[0], note: 'Ctrl ←', run: () => player.go(-1) }, stopping(), { say: 'Save queue as playlist…', off: !player.queue.length, run: queueList }, '-',
  { say: 'Wheel', note: 'Q', run: () => spin.show() }, { say: 'Small window', note: 'S', run: small }, { say: 'Settings', note: 'Ctrl ,', run: () => set.open() },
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
const hello = el`<section class="hello" hidden><h1>Where’s your music?</h1><p>Pick a folder, and Nocturne reads the songs in it. It only changes a file when you edit its tags.</p><button>Add a folder…</button><p class="scan"></p></section>`
main.append(hello)
$('button', hello).onclick = () => set.addFolder()
const empty = () => { hello.hidden = lib.all.length > 0; main.classList.toggle('empty', !hello.hidden) }
lib.fresh.add(empty)

backend.on('scan', ([done, of]) => ($('.scan', hello).textContent = of ? `Reading ${done.toLocaleString()} of ${of.toLocaleString()}…` : 'Looking…'))
backend.on('scanned', () => void backend.shelf().then((s) => {
  $('.scan', hello).textContent = s.tracks.length ? '' : from.folders.length ? 'There’s nothing in that folder Nocturne can play.' : ''
  // Same songs as before? Then there's no reason to redraw anything.
  if (JSON.stringify(s) === JSON.stringify(from.shelf)) return
  from.shelf = s
  lib.fill(s)
  player.refresh()
}, (e) => tell(String(e))))
backend.on('trouble', (e) => tell(e))
const mark = () => { document.documentElement.dataset.look = current() }
onColors(mark); mark()
// On an OLED screen, things that never move can leave a mark. For looks made for one, everything shifts by a hair every few minutes.
const SHIFTS = [[0, 0], [1, 1], [2, 0], [1, -1], [0, -2], [-1, -1], [-2, 0], [-1, 1]]
let shift = 0, shifting = 0
const drift = () => { clearInterval(shifting); shift = 0; const go = () => { app.style.translate = shape().drift ? SHIFTS[shift++ % SHIFTS.length].map((v) => `${v}px`).join(' ') : '' }; go(); if (shape().drift) shifting = window.setInterval(go, 180_000) }
onColors(drift); drift()

// ---- what the keys do, here and anywhere
const find = () => ($('.mp:not([hidden]) input[type=search]') as HTMLInputElement | null)?.select(), mine = (f: (t: NonNullable<typeof player.track>) => void) => () => { if (player.track && !player.aside) f(player.track) }
const act = (group: string, l: Record<string, [name: string, key: string, run: () => void]>) => { for (const [id, [name, key, run]] of Object.entries(l)) ACTS[id] = { name, group, key, run } }
act('Playing', {
  toggle: ['Play or pause', 'Space', () => player.toggle()], next: ['Next song', 'Ctrl+ArrowRight', () => player.go(1)], prev: ['Previous song', 'Ctrl+ArrowLeft', () => player.go(-1)],
  ahead: ['Seek forward', 'Shift+ArrowRight', () => player.seek(player.t + P().skip)], back: ['Seek back', 'Shift+ArrowLeft', () => player.seek(player.t - P().skip)],
  radio: ['Toggle radio', 'KeyR', () => { if (!radio.swap()) { resize('full'); stage.arrange('Radio') } }],
  lunaris: ['Lunaris', 'KeyT', () => { if (size !== 'full') resize('full'); if (!stage.has('lunaris')) stage.arrange('Lunaris'); setTimeout(() => $('.mp:not([hidden]) .lu textarea')?.focus(), 60) }],
  pods: ['Toggle podcast', 'KeyP', () => { if (!pods.swap()) pods.bring() }], faster: ['Podcast faster', 'BracketRight', () => pods.step(1)], slower: ['Podcast slower', 'BracketLeft', () => pods.step(-1)],
  shuffle: ['Shuffle', '', () => player.setShuffle(!player.shuffle)], repeat: ['Repeat', '', nextRepeat], last: ['Stop after this song', '', () => player.stopAfter(!player.last)],
})
act('Volume', { louder: ['Volume up', 'Ctrl+ArrowUp', () => player.volume(player.vol + P().step)], quieter: ['Volume down', 'Ctrl+ArrowDown', () => player.volume(player.vol - P().step)], mute: ['Mute', 'KeyM', () => player.mute()] })
act('Equalizer', { eq: ['Equalizer on or off', '', toggleEq], eqNext: ['Next preset', '', () => nextPreset(1)], eqPrev: ['Previous preset', '', () => nextPreset(-1)], eqFlip: ['Compare A and B', '', flip] })
act('Current song', { love: ['Heart', 'KeyL', () => (player.live ? void radio.heart(player.live.s) : mine((t) => lib.love([t], !t.love))())], ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`rate${n}`, [many(n, 'star'), `Ctrl+Digit${n}`, mine((t) => lib.rate([t], n))]])), tags: ['Edit tags', 'KeyE', mine((t) => editTags([t]))], rate0: ['Clear rating', 'Ctrl+Digit0', mine((t) => lib.rate([t], 0))] })
act('Nocturne', { find: ['Search', 'Ctrl+KeyF', find], wheel: ['Wheel', 'KeyQ', () => spin.show()], settings: ['Settings', 'Ctrl+Comma', () => set.open()], full: ['Full window', '', () => resize('full')], slim: ['Small window', 'KeyS', small], swap: ['Swap Slim and Mini', '', other], through: ['Clickthrough', '', lets] })
backend.on('press', (what) => (what === 'play' ? !player.on && player.toggle() : what === 'pause' ? player.on && player.toggle() : ACTS[what]?.run()))
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement
  if (spin.open || document.querySelector('dialog[open]')) return
  const typing = t.closest('input:not([type=range]), select, textarea'), plain = !e.ctrlKey && !e.altKey && !e.metaKey
  // Buttons have their own use for these, and so does a place to type for everything but Ctrl and Alt.
  if ((typing && plain) || (plain && (e.key === ' ' || e.key === 'Enter') && t.closest('button'))) return
  if (pressed(e) || (plain && e.key === '/' && (find(), true))) e.preventDefault()
})

/** Files and folders dropped on the window, or opened with Nocturne from Explorer. */
const given = (g: Given) => {
  const songs = g.songs.flatMap((id) => lib.byId.get(id) ?? [])
  if (songs.length) player.play(songs)
  if (g.lists) void backend.lists().then((l) => lib.setLists(l), (e) => tell(String(e)))
  if (g.folders || g.lists) tell([g.folders && `${many(g.folders, 'folder')} added`, g.lists && `${many(g.lists, 'playlist')} added`].filter(Boolean).join(', ') + '.', false)
  else if (g.lost) tell(songs.length ? `${many(g.lost, 'file')} skipped: only songs in your folders can be played.` : 'Nocturne plays songs from the folders you’ve added. Drop the folder it’s in, and it’ll be there.')
}
backend.on('given', given)

await document.fonts.ready
empty()
stage.start(saved['ui.set'], saved['ui.panes'])
if (from.given) given(from.given)
