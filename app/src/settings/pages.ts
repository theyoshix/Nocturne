// Every setting: what it's called, what it does, and how you change it. The window puts these on its pages, and searches through them.
import { drippy } from '../slime'
import { fromBee, listMenu, readList, sleeping } from '../actions'
import { sure } from '../ask'
import { backend, type Audio, type Device, type Invite, type Options, type Phone } from '../backend'
import { cropWall, lay, wall as wallAt } from '../crop'
import { designs } from '../designs'
import { $, $$, el, html, icon, many, PATHS, tell } from '../dom'
import { PRESETS, room, small } from '../eq'
import { preset, presets, savePreset, setEq, wearPreset } from '../eqedit'
import { framePictures, FRAMES } from '../experiments/frames'
import { ACTS, alone, assign, combo, keyOf, sayKeys } from '../keys'
import { lib } from '../library'
import { lunarisPage } from '../luna/page'
import { dressed, late, pal, pals, pose, SIT, who } from '../luna/who'
import { luna } from '../lunaris'
import { forgot } from '../panes/history'
import { openMenu } from '../menu'
import { player } from '../player'
import { pods, times } from '../podcasts'
import { untouched } from '../route'
import { singer } from '../singer'
import { qr } from '../qr'
import { AUDIO, OPTIONS, PREFS, setAudio, setOptions, setPrefs, store, type Prefs } from '../store'
import { changes, current, ink, KEYS, LOOKS, PARTS, recolor, reset, shape, toHex, wear, type LookId, type Token } from '../theme'
import { undoTags } from '../tagedit'
import { pickColor } from '../theme/picker'
import { canGlow } from '../theater/hdr'
import { SCENES, sceneOr } from '../visual'
import { setLookup, words } from '../words'
import { button, buttons, choice, list, slider, text, toggle, type Bind, type Control } from './controls'
import { seat, sung, wardrobe } from './wardrobe'
import * as stage from './stages'

export interface Row {
  name: string; note?: string | (() => string)
  /** Other words someone might look for. */
  also?: string
  /** The control goes below the words instead of beside them. */
  under?: boolean
  /** Whether it matters now. */
  when?(): boolean
  make(): Control
  /** Whether it's been changed, and putting it back. */
  undo?: { changed(): boolean; back(): void }
}
export interface Card { title: string; rows: Row[]; /** Takes the whole width. */ wide?: boolean; /** Closed until it's clicked, and what it says next to its name. */ fold?(): string }
export interface Page { id: string; name: string; /** What it's listed under. */ group?: string; icon: keyof typeof PATHS; /** How things stand, in a few words. */ say(): string; stage(): Control; cards: Card[] }
/** What the pages need from the window. */
export interface Win { folders: string[]; podsFolder: string; version: string; data: string; devices: Device[]; scanning: string; measuring: [number, number]; studying: [number, number]; close(): void; go(page: string, row?: string): void; refresh(): void; addFolder(): void }

const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const aud = <K extends keyof Audio>(k: K): Bind<Audio[K]> => ({ get: () => store.audio[k], set: (v, keep) => setAudio({ [k]: v }, keep), first: AUDIO[k] })
const opt = <K extends keyof Options>(k: K): Bind<Options[K]> => ({ get: () => store.options[k], set: (v, keep) => void setOptions({ [k]: v }, keep), first: OPTIONS[k] })
const pref = <K extends keyof Prefs>(k: K): Bind<Prefs[K]> => ({ get: () => store.prefs[k], set: (v, keep) => setPrefs({ [k]: v }, keep), first: PREFS[k] })
/** A setting with a control of its own. */
const row = <T>(name: string, note: Row['note'], b: Bind<T>, make: (b: Bind<T>) => Control, more: Partial<Row> = {}): Row => ({ name, note, make: () => make(b), undo: { changed: () => !same(b.get(), b.first), back: () => b.set(b.first, true) }, ...more })
/** Something to press. */
const doing = (name: string, note: Row['note'], make: () => Control, more: Partial<Row> = {}): Row => ({ name, note, make, ...more })
const secs = (v: number) => `${v} s`, db = (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} dB` : '0 dB')

/** The programs that turn the music down, besides or without the usual ones. */
const heeds = () => { const l = Object.entries(store.options.talk), say = (on: boolean) => l.filter(([, v]) => v === on).map(([k]) => k.replace(/^./, (c) => c.toUpperCase())).join(', '), also = say(true), not = say(false); return `Discord, Zoom, Teams and other voice chat${also && `, and ${also}`}.${not && ` Not ${not}.`}` }
async function talkers(by: HTMLElement) {
  const l = await backend.talkers().catch(() => []), { talk } = store.options, had = Object.keys(talk).filter((k) => !l.some(([exe]) => exe === k)).map((k): [string, string, boolean] => [k, k.replace(/^./, (c) => c.toUpperCase()), false])
  openMenu({ title: 'Playing sound now', items: [...l, ...had].length ? [...l, ...had].map(([exe, say, is]) => { const on = talk[exe] ?? is; return { say, on, run: () => { const { [exe]: _, ...rest } = store.options.talk; void setOptions({ talk: !on === is ? rest : { ...rest, [exe]: !on } }) } } }) : [{ say: 'Nothing else', off: true, run() {} }] }, by)
}

export function pages(win: Win): Page[] {
  let last: Awaited<ReturnType<typeof backend.lastEdit>> = null
  const lookBack = () => void backend.lastEdit().then((l) => { if (!same(l, last)) { last = l; win.refresh() } }, () => {})
  backend.on('scanned', lookBack); setTimeout(lookBack)
  // ---- library
  const folders = (): Control => {
    const e = el`<div class="fl"></div>`
    let had = ''
    return { e, read() {
      const key = JSON.stringify([win.folders, lib.all.length])
      if (key === had) return
      had = key
      e.replaceChildren(...(win.folders.length ? win.folders.map((f) => { const r = el`<div><b>${f}</b><button class="bt">Remove</button></div>`; $('button', r).onclick = () => void sure(`Remove ${f}?`, 'Its songs leave the library. Files and play counts are kept.', 'Remove', false).then((yes) => { if (yes) void backend.dropFolder(f).then(async (l) => { win.folders = l; lib.fill(await backend.shelf()); player.refresh(); win.refresh() }, oops) }); return r }) : [el`<p>No folders yet. Files only change when you edit their tags.</p>`]))
    } }
  }
  const library: Page = {
    id: 'library', name: 'Library', icon: 'albums', say: () => win.scanning || (lib.all.length ? many(lib.all.length, 'song') : 'No music yet'), stage: stage.library, cards: [
      { title: 'Music folders', wide: true, rows: [
        doing('Folders', () => win.scanning || 'Or drop one on the window.', folders, { under: true, also: 'music path add remove directory' }),
        doing('Update library', 'A full rescan re-reads every tag. Ratings and play counts are kept.', () => buttons(button('Add folder…', win.addFolder, () => false, true), button('Rescan', () => backend.rescan(), () => !win.folders.length), button('Full rescan', () => backend.rescan(true), () => !win.folders.length)), { under: true, also: 'rescan refresh update tags' }),
      ] },
      { title: 'Scanning and sorting', rows: [
        row('Scan on startup', '', opt('look'), toggle, { also: 'startup scan rescan' }),
        row('Watch folders', 'Picks up changes within seconds.', opt('watch'), toggle, { also: 'watch monitor folder automatic' }),
        row('Minimum length', 'Hides samples and sound effects.', opt('short'), (b) => slider({ ...b, set: (short, keep) => void setOptions({ short }, keep).then(async () => { if (keep) { lib.fill(await backend.shelf()); player.refresh() } }).catch(oops) }, { min: 0, max: 120, step: 5, say: (v) => (v ? `${v} s` : 'Off') }), { under: true, also: 'ignore length minimum duration' }),
        row('Ignored words', '“The Quiet Arcade” sorts under Q.', pref('ignore'), (b) => text(b, 'None'), { under: true, also: 'ignore the a an articles prefix' }),
      ] },
      { title: 'Analysis', rows: [
        row('Song analysis', () => { const [n, of] = win.studying; return of && store.options.study ? `Song ${(n + 1).toLocaleString()} of ${of.toLocaleString()}` : 'Finds tempo, key, energy and fake lossless files. Pauses during games.' }, opt('study'), toggle, { also: 'bpm tempo key energy analyze analyse mood dynamic range' }),
        doing('Fake lossless', () => { const n = lib.all.filter((t) => t.flaw).length; return n ? `${many(n, 'file')} ${n === 1 ? 'sounds' : 'sound'} like lower quality in a bigger file.` : 'None found.' }, () => button('Show', () => { win.close(); lib.only('list', { id: -99, name: 'Fake lossless', ids: [], smart: { all: true, rules: [{ f: 'flaw', op: 'yes', v: '' }], by: 'album', down: false, most: 0 } }) }, () => !lib.all.some((t) => t.flaw)), { also: 'transcode mp3 flac upsampled hi-res spectrum fake' }),
      ] },
      { title: 'Plays and history', rows: [
        row('Count as played at', '', opt('count_part'), (b) => slider(b, { min: 0.1, max: 1, step: 0.05, say: (v) => `${Math.round(v * 100)}%` }), { under: true, also: 'play count' }),
        row('Or played for', 'Whichever comes first. Leaving within 20 s counts as a skip.', opt('count_secs'), (b) => slider(b, { min: 30, max: 900, step: 30, say: (v) => `${v / 60} min` }), { under: true, also: 'play count skip' }),
        row('Keep history', 'What you play and when. Stays on this PC.', opt('history'), toggle, { also: 'listening history log stats statistics scrobble last.fm' }),
        doing('Clear history', 'Play counts are kept.', () => button('Clear…', () => void sure('Clear your history?', 'What was played and when is forgotten for good. Play counts are kept.', 'Clear').then((yes) => { if (yes) void backend.forget(null).then(() => { for (const f of forgot) f(); tell('History cleared.', false) }, oops) })), { also: 'delete listening history privacy' }),
      ] },
      { title: 'Import and export', rows: [
        doing('Import from MusicBee', 'Adds its play counts, skips, stars and hearts.', () => button('Import…', () => void fromBee()), { also: 'import musicbee ratings play count love switch mbl' }),
        doing('Import playlist', 'M3U or M3U8.', () => button('Choose file…', () => void readList()), { also: 'import m3u playlist' }),
        doing('Export playlist', '', () => { const b = button('Choose playlist…', () => { const l = lib.lists.filter((x) => lib.songs(x).length); openMenu({ items: l.map((x) => ({ say: x.name, note: String(lib.songs(x).length), run: () => { const m = listMenu(x).items.find((i) => typeof i === 'object' && 'say' in i && i.say === 'Save as a file…'); if (m && typeof m === 'object' && 'run' in m) m.run() } })) }, b.e) }); return b }, { also: 'export m3u playlist' }),
      ] },
      { title: 'Backup', rows: [
        row('Weekly backup', 'Keeps the last four.', opt('copies'), toggle, { also: 'backup back up automatic' }),
        doing('Manual backup', 'Ratings, play counts, playlists, custom covers and settings. No music.', () => buttons(button('Back up…', () => void backend.backUp().then((ok) => ok && tell('Backup saved.', false), oops)), button('Restore…', () => void sure('Restore a backup?', 'It replaces your current ratings, playlists, play counts and settings. Those are saved beside your library first.', 'Choose backup…', false).then((yes) => { if (yes) void backend.restore().then((ok) => { if (ok) location.reload() }, oops) }))), { under: true, also: 'backup restore export import' }),
        doing('Undo tag edit', () => (last ? `${many(last.songs, 'song')}, ${new Date(last.at * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Nothing to undo.'), () => button('Undo', () => undoTags(), () => !last), { also: 'tags tag editor revert restore files' }),
      ] },
    ],
  }

  // ---- playing
  // Handing over takes the vocal model, so that's only there for those who have it.
  singer.subs.add(win.refresh); void singer.look()
  const a = () => store.audio
  const playing: Page = {
    id: 'playing', name: 'Playback', icon: 'play', say: () => ({ straight: 'Gapless', cross: `${a().cross} s crossfade`, mix: 'Mix', gap: `${a().gap} s gap` })[a().between], stage: stage.joining, cards: [
      { title: 'Transitions', rows: [
        row('Between songs', '', aud('between'), (b) => choice(b, [['straight', 'Gapless'], ['cross', 'Crossfade'], ['mix', 'Mix'], ['gap', 'Gap']]), { under: true, also: 'gapless crossfade silence gap transition mix beatmatch dj' }),
        row('Mix length', 'Lines up the beats of songs with a similar tempo. Others are crossfaded.', aud('mix'), (b) => choice(b, [['auto', 'Auto'], ['short', 'Short'], ['long', 'Long']]), { under: true, when: () => a().between === 'mix', also: 'mix beatmatch bars dj' }),
        row('Vocal handoff', 'One singer stops before the next begins.', aud('hand'), toggle, { when: () => a().between === 'mix' && singer.have, also: 'mix vocals singing overlap' }),
        row('Crossfade length', '', aud('cross'), (b) => slider(b, { min: 1, max: 15, step: 0.5, say: secs }), { under: true, when: () => a().between === 'cross' || a().between === 'mix', also: 'crossfade seconds' }),
        row('Gap length', '', aud('gap'), (b) => slider(b, { min: 0.5, max: 15, step: 0.5, say: secs }), { under: true, when: () => a().between === 'gap', also: 'silence gap seconds' }),
        row('Apply within albums', 'Off keeps albums as recorded.', aud('cross_album'), toggle, { when: () => a().between !== 'straight', also: 'crossfade album gapless' }),
        row('Crossfade on skip', '', aud('cross_skip'), toggle, { when: () => a().between === 'cross' || a().between === 'mix', also: 'crossfade manual next' }),
        row('Trim silence', 'At the start and end of songs.', aud('trim'), toggle, { also: 'trim remove silence' }),
      ] },
      { title: 'Queue', rows: [
        row('When the queue ends', () => ({ off: '', like: 'By genre, artist, era and tempo.', loved: 'Hearts, and four stars or more.', any: '' })[store.prefs.dj], pref('dj'), (b) => choice(b, [['off', 'Stop'], ['like', 'Similar'], ['loved', 'Favorites'], ['any', 'Anything']]), { under: true, also: 'auto dj autodj radio endless' }),
        row('Shuffle by', '', pref('shuffle'), (b) => choice(b, [['songs', 'Songs'], ['albums', 'Albums']]), { under: true, also: 'random shuffle album' }),
        row('Prefer', '', pref('favor'), (b) => choice(b, [['none', 'No preference'], ['rated', 'Top rated'], ['fresh', 'Not played lately']]), { under: true, when: () => store.prefs.shuffle === 'songs', also: 'random weighted rating' }),
        row('Spread artists', 'Avoids the same artist twice in a row.', pref('spread'), toggle, { when: () => store.prefs.shuffle === 'songs', also: 'random spread' }),
      ] },
      { title: 'Start and stop', rows: [
        row('On startup', '', pref('start'), (b) => choice(b, [['pause', 'Resume paused'], ['play', 'Resume playing'], ['empty', 'Empty queue']]), { under: true, also: 'startup resume autoplay radio station' }),
        row('Pause fade', '', aud('fade_ms'), (b) => slider(b, { min: 0, max: 2000, step: 50, say: (v) => (v ? `${v} ms` : 'Off') }), { under: true, also: 'smooth fade stop pause' }),
        doing('Sleep timer', () => (player.last ? 'After this song.' : player.sleepAt ? `In ${Math.max(1, Math.round((player.sleepAt - Date.now()) / 60000))} minutes.` : 'Fades out over the last minute.'), () => { const b = button('Set…', () => openMenu({ items: sleeping() }, b.e)); return b }, { also: 'sleep timer stop after current' }),
      ] },
    ],
  }

  // ---- podcasts
  const put_ = (p: Promise<string | null>) => void p.then((f) => { if (f) { win.podsFolder = f; win.refresh() } }, oops)
  const podcasts: Page = {
    id: 'podcasts', name: 'Radio and podcasts', icon: 'pods', say: () => (pods.shows.length ? many(pods.shows.length, 'podcast') : 'None yet'), stage: stage.shows, cards: [
      { title: 'Podcasts', rows: [
        row('Speed', 'For one show only, click the speed next to its name.', pref('podSpeed'), (b) => slider(b, { min: 0.5, max: 3, step: 0.1, say: times, mark: 1 }), { under: true, also: 'podcast faster slower playback rate tempo' }),
        row('Skip back', '', pref('podBack'), (b) => slider(b, { min: 5, max: 60, step: 5, say: secs }), { under: true, also: 'podcast skip rewind seconds' }),
        row('Skip forward', '', pref('podAhead'), (b) => slider(b, { min: 5, max: 120, step: 5, say: secs }), { under: true, also: 'podcast skip forward seconds advert' }),
        row('When an episode ends', () => ({ stop: '', next: 'Plays downloaded episodes, oldest first.', songs: 'Picks up your queue where you left it.' })[store.prefs.podAfter], pref('podAfter'), (b) => choice(b, [['stop', 'Stop'], ['next', 'Next episode'], ['songs', 'Resume music']]), { under: true, also: 'podcast continue autoplay' }),
      ] },
      { title: 'New episodes', rows: [
        row('Check automatically', 'Every six hours, from each show’s own site. Nothing downloads by itself.', pref('podLook'), toggle, { also: 'podcast automatic check refresh internet privacy' }),
        doing('Check now', () => (pods.looking ? `${pods.looking[0]} of ${pods.looking[1]}…` : ''), () => button('Check', () => void pods.look(), () => !pods.shows.length || !!pods.looking), { also: 'podcast refresh update check' }),
      ] },
      { title: 'Podcast files', rows: [
        doing('Folder', () => win.podsFolder, () => buttons(button('Change…', () => put_(backend.pickPodsFolder())), button('Use default', () => put_(backend.usualPodsFolder()))), { under: true, also: 'podcast download folder location path' }),
        row('Delete after listening', '', pref('podTidy'), toggle, { also: 'podcast remove clean space disk' }),
        doing('Subscriptions', 'OPML, which most podcast apps use.', () => buttons(button('Import…', () => void pods.read()), button('Export…', () => void pods.write(), () => !pods.shows.length)), { under: true, also: 'podcast import export opml backup' }),
      ] },
      { title: 'Radio', rows: [
        row('Buffer', 'Raise it if stations stutter.', aud('radio'), (b) => slider(b, { min: 0.5, max: 10, step: 0.5, say: secs }), { under: true, also: 'radio buffer stream station stutter internet' }),
        row('Report plays to Radio Browser', 'Tells the directory which station you play, for its rankings. It also sees your IP address.', opt('tell'), toggle, { also: 'radio station directory privacy click vote' }),
      ] },
    ],
  }

  // ---- sound
/** Windows says “Speakers (Schiit Modi+)”. Where there’s little room, the part in brackets is the one that tells them apart. */
const short = (name: string) => /\((.+)\)$/.exec(name)?.[1] ?? name
  const device = () => win.devices.find((d) => (a().device ? d.id === a().device : d.default))
  const measure = (): Control => {
    const e = el`<div class="ms"><button class="bt"></button><span><i></i></span></div>`, b = $('button', e) as HTMLButtonElement, i = $('i', e)
    b.onclick = () => backend.measure(!win.measuring[1])
    return { e, read() { const [n, of] = win.measuring; b.textContent = of ? 'Stop' : 'Measure'; b.disabled = !of && lib.all.every((t) => t.level); i.parentElement!.hidden = !of; i.style.transform = `scaleX(${of ? n / of : 0})` } }
  }
  const sound: Page = {
    id: 'sound', name: 'Sound', icon: 'sound', say: () => (untouched() ? 'Exclusive, bit-perfect' : `${a().mode === 'exclusive' ? 'Exclusive' : 'Shared'}${device() ? `, ${short(device()!.name)}` : ''}`), stage: () => stage.path(win.go), cards: [
      { title: 'Output', rows: [
        row('Device', () => (a().device && win.devices.length && !device() ? 'Not connected.' : ''), aud('device') as Bind<string | null>, (b) => list({ get: () => b.get() ?? '', set: (v, keep) => b.set(v || null, keep), first: '' }, () => { const usual = win.devices.find((d) => d.default); return [['', `Windows default${usual ? ` (${usual.name})` : ''}`], ...win.devices.map((d): [string, string] => [d.id, d.name]), ...(a().device && !device() ? [[a().device!, 'Not connected'] as [string, string]] : [])] }), { under: true, also: 'output speakers headphones dac wasapi' }),
        row('Mode', () => (a().mode === 'exclusive' ? 'Direct to the device. Silences every other app on it while music plays, games and calls included.' : 'Plays alongside other apps through the Windows mixer.'), aud('mode'), (b) => choice(b, [['shared', 'Shared'], ['exclusive', 'Exclusive']]), { under: true, also: 'wasapi exclusive shared bit perfect' }),
        row('Sample rate', 'Uses the nearest rate the device supports.', aud('rate') as Bind<number | null>, (b) => list({ get: () => String(b.get() ?? ''), set: (v, keep) => b.set(Number(v) || null, keep), first: '' }, () => [['', 'Match the song'], ...[44100, 48000, 88200, 96000, 176400, 192000].map((r): [string, string] => [String(r), `${r / 1000} kHz`])]), { under: true, when: () => a().mode === 'exclusive', also: 'resample sample rate khz' }),
      ] },
      { title: 'Volume leveling', rows: [
        row('Leveling', () => ({ off: '', smart: 'By album when one plays in order, by song otherwise.', track: 'Matches every song.', album: 'Matches albums, and keeps their quiet songs quiet.' })[a().level], aud('level'), (b) => choice(b, [['off', 'Off'], ['smart', 'Smart'], ['track', 'Song'], ['album', 'Album']]), { under: true, also: 'replaygain normalise normalize volume level' }),
        row('Preamp', '', aud('preamp'), (b) => slider(b, { min: -12, max: 12, step: 0.5, say: db, mark: 0 }), { under: true, when: () => a().level !== 'off', also: 'preamp gain replaygain' }),
        row('Unmeasured songs', 'Level for songs with no loudness data.', aud('unknown'), (b) => slider(b, { min: -15, max: 0, step: 0.5, say: db }), { under: true, when: () => a().level !== 'off', also: 'replaygain missing fallback' }),
        row('Prevent clipping', '', aud('no_clip'), toggle, { when: () => a().level !== 'off', also: 'clipping prevent peak' }),
        doing('Measure loudness', () => { const [n, of] = win.measuring, left = lib.all.filter((t) => !t.level).length; return of ? `Song ${n.toLocaleString()} of ${of.toLocaleString()}` : left ? `${many(left, 'song')} left. Your files aren’t changed.` : 'All songs measured.' }, measure, { under: true, also: 'replaygain analyse analyze scan volume' }),
      ] },
      { title: 'Volume and balance', rows: [
        row('Volume curve', '', pref('curve'), (b) => choice(b, [['ear', 'Natural'], ['line', 'Linear']]), { under: true, also: 'logarithmic linear volume curve' }),
        row('Balance', '', aud('balance'), (b) => slider(b, { min: -1, max: 1, step: 0.05, mark: 0, say: (v) => (v ? `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? 'left' : 'right'}` : 'Center') }), { under: true, also: 'pan left right' }),
        row('Crossfeed', 'For headphones: blends a little of each side into the other.', aud('feed'), (b) => slider(b, { min: 0, max: 0.8, step: 0.05, say: (v) => (v ? `${Math.round(v * 100)}%` : 'Off') }), { under: true, also: 'headphones bs2b stereo width speakers' }),
        row('Mono', '', aud('mono'), toggle, { also: 'mono stereo' }),
      ] },
      { title: 'Advanced', wide: true, fold: () => `Buffer ${a().buffer_ms} ms, ${a().timing === 'event' ? 'event' : 'timer'} timing`, rows: [
        row('Buffer', 'Raise it if playback stutters.', aud('buffer_ms'), (b) => slider(b, { min: 20, max: 1000, step: 10, say: (v) => `${v} ms` }), { under: true, also: 'latency stutter' }),
        row('Timing', 'Try Timer if a USB device stutters in exclusive mode.', aud('timing'), (b) => choice(b, [['event', 'Event'], ['poll', 'Timer']]), { under: true, also: 'event poll driver stutter' }),
      ] },
    ],
  }

  // ---- equalizer
  const presetCards = (): Control => {
    const e = el`<div class="ps"></div>`
    let had = ''
    return { e, read() {
      const l = presets(), key = JSON.stringify(store.prefs.presets), at = preset()
      if (key !== had) {
        had = key
        e.replaceChildren(...l.map((p, i) => { const b = el`<button>${small(p.bands)}<b>${p.name}</b></button>`; b.onclick = () => wearPreset(p); if (i >= PRESETS.length) { const x = el`<button class="rm" title="Delete ${p.name}" aria-label="Delete ${p.name}">${icon.close}</button>`; x.onclick = () => setPrefs({ presets: store.prefs.presets.filter((y) => y !== p) }); const w = el`<span></span>`; w.append(b, x); return w } return b }))
      }
      $$('.ps > button, .ps > span > button:first-child', e.parentElement ?? e).forEach((b, i) => (b.ariaPressed = String(a().eq_on && l[i] === at)))
    } }
  }
  const equal: Page = {
    id: 'eq', name: 'Equalizer', icon: 'eq', say: () => (!a().eq_on ? 'Off' : (preset()?.name ?? (a().bands.length ? 'Custom' : 'Flat'))), stage: stage.eq, cards: [
      { title: 'Presets', wide: true, rows: [
        doing('Presets', '', presetCards, { under: true, also: 'equalizer preset rock bass treble vocal' }),
        doing('Save preset', '', () => button('Save…', savePreset), { also: 'save equalizer' }),
      ] },
      { title: 'Level', rows: [
        row('Auto headroom', () => { const r = room(a().bands); return r > 0.05 ? `Lowers the volume by ${r.toFixed(1)} dB to prevent clipping.` : 'Lowers the volume to prevent clipping.' }, aud('eq_room'), toggle, { also: 'equalizer clipping headroom preamp' }),
        row('Preamp', '', { get: () => a().eq_pre, set: (pre, keep) => setEq({ pre }, keep), first: 0 }, (b) => slider(b, { min: -24, max: 12, step: 0.1, say: db, mark: 0 }), { under: true, also: 'equalizer preamp gain' }),
      ] },
      { title: 'Options', rows: [
        row('Per device', 'Each output device keeps its own equalizer.', pref('eqEach'), toggle, { also: 'equalizer headphones speakers output profile' }),
        row('Spectrum', '', pref('eqLive'), toggle, { also: 'equalizer analyzer analyser live visualizer' }),
        row('Lock frequencies', 'Bands only move up and down. Drag across them to draw a curve.', pref('eqLock'), toggle, { also: 'equalizer graphic bands' }),
      ] },
    ],
  }

  // ---- backgrounds
  const wallCards = (): Control => {
    const e = el`<div class="walls"></div>`
    let had = ''
    return { e, read() {
      const { walls, wall } = store.prefs, key = JSON.stringify([walls, store.prefs.wallCrops])
      if (key !== had || !e.children.length) {
        had = key
        const more = el`<button>Add…</button>`
        more.onclick = () => void backend.addWall().then((n) => { if (n) { setPrefs({ walls: [...store.prefs.walls.filter((w) => w !== n), n], wall: n, scene: 'picture' }); cropWall(n) } }, oops)
        e.replaceChildren(...['', ...walls].map((n) => {
          const w = el`<span><button aria-label="${n ? 'Background' : `${who.name}’s background`}" data-w="${n}"><img alt="" src="${wallAt(n, true)}"></button><div class="on"><button class="rm cr" title="Crop" aria-label="Crop background">${icon.crop}</button>${n && html`<button class="rm" title="Remove" aria-label="Remove background">${icon.close}</button>`}</div></span>`
          const i = $<HTMLImageElement>('img', w)
          i.onload = () => lay(i, store.prefs.wallCrops[n], 9 / 16)
          $('button', w).onclick = () => setPrefs({ wall: n, scene: 'picture' })
          $('.cr', w).onclick = () => cropWall(n)
          const x = w.querySelector<HTMLElement>('.rm:not(.cr)')
          if (x) x.onclick = () => { const left = store.prefs.walls.filter((x) => x !== n), { [n]: _, ...wallCrops } = store.prefs.wallCrops; setPrefs({ walls: left, wallCrops, ...(store.prefs.wall === n && { wall: left.at(-1) ?? '' }) }); void backend.dropWall(n).catch(oops) }
          return w
        }), more)
      }
      for (const b of $$('[data-w]', e)) b.ariaPressed = String(b.dataset.w === wall)
    } }
  }
  const pictured = () => ['picture', 'cover'].includes(shape().backdrop)

  // ---- lyrics
  const online: Bind<boolean> = { get: () => words.lookup, set: (v) => void setLookup(v).then(win.refresh, oops), first: false }
  const lyrics: Page = {
    id: 'lyrics', name: 'Lyrics and karaoke', icon: 'words', say: () => (words.lookup ? 'Online lookup on' : 'Online lookup off'), stage: stage.sample, cards: [
      { title: 'Display', rows: [
        row('Text size', '', pref('lyricSize'), (b) => slider(b, { min: 15, max: 40, step: 1, say: (v) => `${v} px` }), { under: true, also: 'font text bigger' }),
        row('Alignment', '', pref('lyricAlign'), (b) => choice(b, [['left', 'Left'], ['middle', 'Center']]), { under: true, also: 'align center center' }),
        row('Word highlighting', 'Estimated when only lines are timed.', pref('lyricWords'), toggle, { also: 'karaoke sing along highlight' }),
      ] },
      { title: 'Source and timing', rows: [
        row('Online lookup', 'When a song has no lyrics and the Lyrics pane is open, its title, artist, album and length are sent to LRCLIB. Results are saved for offline use.', online, toggle, { also: 'internet download lrclib privacy' }),
        row('Delay', 'Bluetooth often needs about 0.2 s. For one song only, right-click its lyrics.', pref('late'), (b) => slider(b, { min: 0, max: 0.6, step: 0.02, say: (v) => (v ? `${v.toFixed(2)} s` : 'Off') }), { under: true, also: 'bluetooth delay sync latency offset' }),
      ] },
      { title: 'Karaoke', rows: [
        doing('Vocal model', () => (singer.at !== null ? `${Math.round(singer.at * 100)}% of ${singer.size} downloaded.` : singer.have ? `Kim Vocal 2 by Kimberley Jensen, from the UVR project. Runs while karaoke is on, once per song for Lunaris on stage, and for Vocal handoff in a mix.` : `Removes vocals much more cleanly. ${singer.size}, from GitHub.`), () => { singer.subs.add(win.refresh); void singer.look(); return button(() => (singer.at !== null ? 'Stop' : singer.have ? 'Remove' : 'Download'), () => void (singer.at !== null || singer.have ? singer.drop(true) : singer.fetch()).catch(oops)) }, { also: 'karaoke vocals singing instrumental remove uvr' }),
        doing('Processed songs', () => `${singer.kept}, up to 1 GB. The oldest go first.`, () => button('Clear', () => void singer.drop(false).catch(oops), () => !singer.songs || singer.at !== null), { when: () => singer.have, also: 'karaoke cache storage' }),
      ] },
    ],
  }

  // ---- look
  const save = () => { backend.save('look', current()); backend.save('colors', JSON.stringify(changes())) }
  const put = (id: LookId) => { wear(id); save() }
  const swatches = (l: [Token, string][]) => (): Control => {
    const e = el`<div class="cols"></div>`, reads = l.map(([t, name]) => {
      const r = el`<div class="col"><span class="dot"><button aria-label="${name}" aria-haspopup="dialog"></button></span><b>${name}</b><input type="range" min="0" max="100" aria-label="${name}, opacity" title="Opacity"><button class="bt" title="Reset" aria-label="Reset ${name}">Reset</button></div>`
      const solid = $<HTMLInputElement>('input', r), dot = $('.dot button', r), undo = $<HTMLButtonElement>('.bt', r), set = () => { recolor(t, now + Math.round(Number(solid.value) * 2.55).toString(16).padStart(2, '0')); save() }
      let now = ''
      dot.onclick = () => {
        const was = changes()[current()]?.[t], from = (l: Token[]) => l.map((k) => toHex(ink(k)).hex), here = () => { const x = toHex(ink(t)); return { hex: x.hex, alpha: x.alpha } }, art = player.track?.album.palette ?? []
        pickColor(dot, {
          name, from: here(), sets: [['This look', from(Object.keys(KEYS) as Token[])], ['Playing', art.map((c) => toHex(c).hex)]],
          set: (c) => { recolor(t, c.hex + Math.round(c.alpha * 255).toString(16).padStart(2, '0')); save() },
          back: () => { recolor(t, was); save(); return here() }, reset: () => { recolor(t); save(); return here() },
        })
      }
       solid.oninput = set; undo.onclick = () => { recolor(t); save() }
      $('.dot', r).style.setProperty('--at-dot', `var(--${t})`)
      e.append(r)
      return () => { const x = toHex(ink(t)); now = x.hex; solid.style.setProperty('--at-part', String(x.alpha)); if (document.activeElement !== solid) solid.value = String(Math.round(x.alpha * 100)); undo.disabled = !changes()[current()]?.[t] }
    })
    return { e, read() { for (const f of reads) f() } }
  }
  const groups = [...new Set(Object.values(PARTS).map((p) => p[2]))].filter((g) => g !== 'Slime' || who.slime)
  const look: Page = {
    id: 'look', name: 'Look', icon: 'look', say: () => { const n = Object.keys(changes()[current()] ?? {}).length; return LOOKS[current()].name + (n ? `, ${many(n, 'color')} changed` : '') }, stage: () => stage.looks(put), cards: [
      { title: 'Interface', wide: true, rows: [
        row('Scale', '', pref('zoom'), (b) => slider(b, { min: 0.8, max: 1.5, step: 0.05, say: (v) => `${Math.round(v * 100)}%`, mark: 1 }), { under: true, also: 'zoom scale font text bigger interface' }),
        row('Animations', '', pref('glide'), (b) => choice(b, [['on', 'On'], ['windows', 'Match Windows'], ['off', 'Off']]), { under: true, also: 'animation motion reduce' }),
        row('Accessibility mode', 'Outlines what the keyboard is on.', pref('access'), toggle, { also: 'keyboard focus outline ring highlight tab navigation a11y disability' }),
        row('Cover light', 'The playing cover colors the panes and the room.', pref('coverLight'), toggle, { also: 'album art color accent glow tint ambient' }),
        row('Now playing', '', pref('design'), (b) => choice(b, designs), { under: true, also: 'design style player orrery eyepiece star chart rainy window' }),
        row('Matching panes', 'Hologram, LoFi, Orbit and Deep Station only.', pref('dressed'), toggle, { also: 'theme style design rain glass version room visor porthole brass' }),
        row('Album spines', 'In Songs, sorted by album.', pref('spines'), (b) => choice(b, [['slide', 'Slide'], ['record', 'Record'], ['off', 'Off']]), { also: 'songs list cover art shelf vinyl sleeve column' }),
        row('Song menu', '', pref('songMenu'), (b) => choice(b, [['list', 'List'], ['dial', 'Dial'], ['arc', 'Arc']]), { under: true, also: 'right-click context menu album radial ring wheel shape' }),
        row('Corners', '', pref('corners'), (b) => choice(b, [['look', 'Default'], ['round', 'Round'], ['soft', 'Soft'], ['chamfer', 'Chamfer'], ['notch', 'Notch'], ['scoop', 'Scoop'], ['ticket', 'Ticket'], ['brackets', 'Brackets']]), { under: true, also: 'corner shape edge border radius rounded bevel' }),
      ] },
      { title: 'Background', wide: true, rows: [
        row('Scene', '', pref('scene'), (b) => choice(b, [['look', 'Default'], ['room', 'Room'], ['dome', 'Observatory'], ['lofi', 'LoFi'], ['orbit', 'Orbit'], ['deep', 'Deep Station'], ['words', 'Song title'], ['haze', 'Haze'], ['cover', 'Album cover'], ['picture', 'Picture'], ['plain', 'None']]), { under: true, also: 'background wallpaper backdrop image' }),
        doing('Pictures', '', wallCards, { under: true, when: () => store.prefs.scene === 'picture', also: 'background wallpaper image custom photo add' }),
        row('Dim', '', pref('wallDim'), (b) => slider(b, { min: 0, max: 90, step: 5, say: (v) => `${v}%` }), { under: true, when: pictured, also: 'background wallpaper darken brightness' }),
        row('Blur', '', pref('wallBlur'), (b) => slider(b, { min: 0, max: 100, step: 5, say: (v) => (v ? `${v}%` : 'Off') }), { under: true, when: pictured, also: 'background wallpaper soft' }),
        row('Fit', '', pref('wallFit'), (b) => choice(b, [['fill', 'Fill'], ['fit', 'Fit']]), { when: pictured, also: 'background wallpaper stretch crop' }),
        row('Position', '', pref('wallAt'), (b) => choice(b, [['center', 'Center'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']]), { when: pictured, also: 'background wallpaper crop align' }),
        row('Light beams', 'Hologram and Daylight only.', pref('rays'), toggle, { also: 'light beams rays' }),
        ...(who.slime ? [row('Slime', '', pref('drip'), toggle, { when: drippy, also: 'slime drip' })] : []),
      ] },
      { title: 'Color', wide: true, fold: () => { const n = Object.keys(changes()[current()] ?? {}).length; return n ? `${n.toLocaleString()} changed` : '' }, rows: [
        doing('Main colors', 'The rest follow these. Saved per look.', swatches(Object.entries(KEYS) as [Token, string][]), { under: true, also: `color color theme skin ${Object.values(KEYS).join(' ')}` }),
        doing('Reset colors', '', () => button('Reset', () => { reset(); save() }, () => !Object.keys(changes()[current()] ?? {}).length), { also: 'reset color color' }),
        ...groups.map((g) => { const l = Object.entries(PARTS).filter(([, p]) => p[2] === g).map(([t, p]): [Token, string] => [t as Token, p[0]]); return doing(`${g.replace(/^(Pane|Visual)s$/, '$1').replace('Lists and buttons', 'List and button')} colors`, '', swatches(l), { under: true, also: `color color ${l.map((x) => x[1]).join(' ')}` }) }),
      ] },
    ],
  }

  // ---- visualizers
  const sights: Page = {
    id: 'vis', name: 'Visualizer', icon: 'hall', say: () => SCENES[sceneOr(store.prefs.vis, 'cover')].name, stage: stage.scenes, cards: [
      { title: 'Options', rows: [
        row('Spectrum', '', pref('visRing'), (b) => choice({ ...b, get: () => (b.get() ? 'ring' : 'bars'), set: (v, keep) => b.set(v === 'ring', keep), first: 'bars' }, [['bars', 'Bars'], ['ring', 'Ring']]), { also: 'visualizer bars ring circle' }),
        row('Scope', '', pref('visStereo'), (b) => choice({ ...b, get: () => (b.get() ? 'xy' : 'waves'), set: (v, keep) => b.set(v === 'xy', keep), first: 'waves' }, [['waves', 'Waves'], ['xy', 'Left against right']]), { also: 'visualizer oscilloscope stereo lissajous vectorscope' }),
        row('Cover colors', '', pref('visCover'), toggle, { also: 'visualizer album color' }),
      ] },
      { title: 'HDR', rows: [
        row('HDR', '', pref('hdr'), toggle, { when: canGlow, also: 'visualizer theater bright high dynamic range' }),
        row('HDR brightness', '', pref('hdrMost'), (b) => slider(b, { min: 0.1, max: 1, step: 0.05, say: (v) => `${Math.round(v * 100)}%` }), { under: true, when: () => canGlow() && store.prefs.hdr, also: 'visualizer theater nits peak' }),
      ] },
    ],
  }

  // ---- things being tried out
  const trying: Page = {
    id: 'trying', name: 'Experiments', icon: 'flask', say: () => (store.prefs.frame !== 'off' || store.prefs.apart ? [store.prefs.frame !== 'off' && FRAMES[store.prefs.frame][0], store.prefs.apart && 'Now playing accent'].filter(Boolean).join(', ') : 'All off'), stage: () => framePictures(pref('frame')), cards: [
      { title: 'Frames', wide: true, rows: [
        doing('Frame style', () => FRAMES[store.prefs.frame][1], () => button('Turn off', () => setPrefs({ frame: 'off', apart: false }), () => store.prefs.frame === 'off' && !store.prefs.apart), { also: 'frame edge outline corner tab step gap broken album experiment' }),
        row('Now playing accent', 'Gives Now playing its own frame.', pref('apart'), toggle, { also: 'corner frame playing different' }),
      ] },
    ],
  }

  // ---- small Lunaris
  const lunaris = () => who.id === '' || pal()?.id === ''
  const sits = () => store.prefs.roams || store.prefs.perch || (store.prefs.peek && pose()?.file === SIT)
  const her: Card = { title: `Small ${who.name}`, rows: [
        row<'off' | 'panes' | 'windows'>('Sits on', () => (store.prefs.roams ? `Drag ${who.name} onto any window. Double-click opens Nocturne.` : store.prefs.perch ? `Drag ${who.name} onto any pane with room above it.` : ''), {
          get: () => (store.prefs.roams ? 'windows' : store.prefs.perch ? 'panes' : 'off'), first: 'off',
          set: (v, keep) => setPrefs({ roams: v === 'windows', perch: v === 'panes', ...(v === 'panes' && { perchOn: store.prefs.perchOn || 'play', palOn: store.prefs.palOn || 'play' }) }, keep),
        }, (b) => choice(b, [['off', 'Nothing'], ['panes', 'Panes'], ['windows', 'Windows']]), { under: true, when: () => !!who.small, also: 'desktop pet buddy mascot sit pane window taskbar lunaris' }),
        row('On Slim', 'On the top edge of the small window.', pref('peek'), toggle, { when: () => !store.prefs.roams, also: 'peek catgirl mascot character cat girl lunaris small window' }),
        row('Pose', '', pref('pose'), (b) => choice({ ...b, get: () => pose()?.file ?? '' }, who.poses.map((p) => [p.file, p.say])), { under: true, when: () => store.prefs.peek && !store.prefs.roams && who.poses.length > 1, also: 'peek mascot picture' }),
        row('Size', '', pref('sitSize'), (b) => choice(b, [[0, 'Small'], [1, 'Medium'], [2, 'Large']]), { under: true, when: () => !!who.small && sits(), also: 'mascot scale big' }),
        row('Second mascot', '', pref('pal'), (b) => choice({ ...b, get: () => pal()?.id ?? '-', set: (v) => setPrefs({ pal: v, palOn: store.prefs.palOn || 'play' }) }, [['-', 'None'], ...pals().map((m): [string, string] => [m.id, m.name])]), { under: true, when: () => pals().length > 0 && !!who.small, also: 'two both together friend pal lunaris' }),
  ] }
  /** What there is to wear, as pictures. Lunaris has the most of it, so they're of her if she's here at all. */
  const wearer = () => (lunaris() && who.id ? pal()! : who), pj = () => lunaris() && store.prefs.clothes === 'pajamas'
  const fit = (w: 'boots' | 'socks' | 'bare' | 'pajamas' | 'pajamas-bare', show?: 'legs' | 'feet') => seat(dressed(wearer(), w).small!, show)
  const foot = () => (store.prefs.outfit === 'auto' ? (late() ? 'bare' : 'socks') : store.prefs.outfit)
  const closet: Card = { title: 'Wardrobe', wide: true, fold: () => [lunaris() && (pj() ? 'Pajamas' : 'Hoodie'), { auto: 'Automatic', boots: 'Boots', socks: pj() ? 'Paw socks' : 'Socks', bare: 'Barefoot' }[pj() && store.prefs.outfit === 'boots' ? 'socks' : store.prefs.outfit]].filter(Boolean).join(', '), rows: [
        row('Outfit', '', pref('clothes'), (b) => wardrobe(b, () => [
          { v: 'usual', say: 'Hoodie', pics: [fit(foot())] }, { v: 'pajamas', say: 'Pajamas', pics: [fit(foot() === 'bare' ? 'pajamas-bare' : 'pajamas')] },
        ]), { under: true, when: lunaris, also: 'mascot clothes pajamas pyjamas pjs hoodie skirt sleepwear lunaris' }),
        row('Feet', () => [store.prefs.outfit === 'auto' && 'Socks by day, barefoot at night.', !pj() && 'Always boots in The Strip.'].filter(Boolean).join(' '), { ...pref('outfit'), get: () => (pj() && store.prefs.outfit === 'boots' ? 'socks' : store.prefs.outfit) }, (b) => wardrobe(b, () => {
          const [day, night] = pj() ? (['pajamas', 'pajamas-bare'] as const) : (['socks', 'bare'] as const)
          return [{ v: 'auto', say: 'Automatic', pics: [...(pj() ? [] : [fit('boots', 'feet')]), fit(day, 'feet'), fit(night, 'feet')] }, ...(pj() ? [] : [{ v: 'boots' as const, say: 'Boots', pics: [fit('boots', 'legs')] }]), { v: 'socks', say: pj() ? 'Paw socks' : 'Socks', pics: [fit(day, 'legs')] }, { v: 'bare', say: 'Barefoot', pics: [fit(night, 'legs')] }]
        }, true), { under: true, when: () => !!who.small, also: 'mascot clothes outfit shoes feet barefoot paw socks stockings boots umbrella pajamas' }),
        row('On stage', 'What Lunaris sings in.', pref('stageFit'), (b) => wardrobe(b, () => [
          { v: 'auto', say: 'Random', pics: [sung('star'), sung('candy')] }, { v: 'star', say: 'Star', pics: [sung('star')] }, { v: 'candy', say: 'Candy', pics: [sung('candy')] }, { v: 'off', say: 'Sit on the amp', pics: [fit(pj() ? (foot() === 'bare' ? 'pajamas-bare' : 'pajamas') : foot())] },
        ]), { under: true, when: lunaris, also: 'mascot clothes stage outfit idol concert visualizer on stage sing microphone lunaris off' }),
  ] }

  // ---- the small window
  const tiny: Page = {
    id: 'small', name: 'Small window', icon: 'small', say: () => `${store.prefs.tiny === 'slim' ? 'Slim' : 'Mini'}${store.prefs.through ? ', clickthrough' : ''}`, stage: stage.floating, cards: [
      { title: 'Window', rows: [
        row('Style', () => (store.prefs.tiny === 'slim' ? 'Cover, song and progress.' : 'Full controls, with Up next or lyrics.'), pref('tiny'), (b) => choice(b, [['slim', 'Slim'], ['mini', 'Mini']]), { under: true, also: 'over a game compact overlay miniature' }),
        row('Lyrics', 'Slim shows the line being sung.', pref('slimWords'), toggle, { also: 'lyric words karaoke slim line' }),
        row('Clickthrough', 'Clicks pass through to the game. Alt+Tab to the window to use it. The game has to be windowed or borderless.', pref('through'), toggle, { also: 'click through clickthrough mouse lock focus game ignore' }),
        doing('Shortcut', () => (keyOf('slim') ? `${sayKeys(keyOf('slim')).join(' ')} opens and closes it.` : 'None set.'), () => button('Change…', () => win.go('keys', ACTS.slim.name)), { also: 'always on top game overlay' }),
      ] },
      { title: 'Transparency', rows: [
        row('Fade when idle', 'Solid again on hover.', pref('fade'), toggle, { also: 'opacity transparent transparency fade' }),
        row('Delay', '', pref('fadeAfter'), (b) => slider(b, { min: 1, max: 30, step: 1, say: secs }), { under: true, when: () => store.prefs.fade, also: 'opacity delay seconds' }),
        row('Opacity', '', pref('fadeTo'), (b) => slider(b, { min: 0.15, max: 0.95, step: 0.05, say: (v) => `${Math.round(v * 100)}%` }), { under: true, when: () => store.prefs.fade, also: 'opacity transparency' }),
        row('Pixel shift', 'For OLED screens. Always on with Blackout.', pref('creep'), toggle, { also: 'oled burn-in burn in move pixel shift orbit' }),
      ] },
    ],
  }

  // ---- keys
  const keyRow = (id: string): Row => ({ name: ACTS[id].name, also: `key shortcut hotkey ${ACTS[id].group}`, make() {
    const e = el`<div class="kr"><button class="kb"></button><button class="kb any"></button></div>`, l = $$('button', e)
    l.forEach((b, i) => {
      let on = false
      const stop = () => { on = false; b.classList.remove('hears'); read() }
      b.onclick = () => { on = !on; b.classList.toggle('hears', on); if (on) b.textContent = 'Press keys…'; else read() }
      b.onblur = () => { if (on) stop() }
      b.onkeydown = (v) => {
        if (!on) return
        v.preventDefault(); v.stopPropagation()
        if (alone(v)) return
        const c = combo(v), plain = !v.ctrlKey && !v.altKey && !v.shiftKey && !v.metaKey
        if (plain && v.code === 'Escape') return stop()
        const none = plain && (v.code === 'Backspace' || v.code === 'Delete')
        // On its own it would stop working everywhere else.
        if (i && !none && !/F\d+$/.test(v.code) && !v.ctrlKey && !v.altKey && !v.metaKey) { b.textContent = 'Add Ctrl or Alt'; return }
        const had = assign(id, none ? '' : c, i === 1)
        if (had) tell(`Removed from “${had}”.`, false)
        stop()
      }
    })
    const read = () => l.forEach((b, i) => { if (b.classList.contains('hears')) return; const c = i ? store.options.keys[id] : keyOf(id), no = i === 1 && store.taken.includes(id); b.innerHTML = c ? html`${sayKeys(c).map((k) => html`<kbd>${k}</kbd>`)}`.html : '–'; b.classList.toggle('no', no); b.title = no ? 'In use by another program' : i ? 'Global' : 'In Nocturne'; b.ariaLabel = `${ACTS[id].name}, ${i ? 'global' : 'in Nocturne'}: ${c ? sayKeys(c).join(' ') : 'no key'}${no ? ', in use by another program' : ''}` })
    return { e, read }
  } })
  const keys: Page = {
    id: 'keys', name: 'Controls', icon: 'keys', say: () => { const n = Object.keys(store.options.keys).filter((k) => !store.taken.includes(k)).length; return n ? `${n} global` : 'In-app only' }, stage: stage.keyboard,
    // Worked out when asked, because the keys are only known once everything else is there.
    get cards() { return [
      { title: 'Song clicks', rows: [
        row('Click', '', pref('taps'), (b) => choice(b, [[1, 'Single'], [2, 'Double']]), { under: true, also: 'double click single' }),
        row('Action', '', pref('click'), (b) => choice(b, [['play', 'Play from here'], ['only', 'Play only this'], ['next', 'Play next'], ['end', 'Add to queue']]), { under: true, also: 'double click action queue play now' }),
      ] },
      { title: 'Volume and seeking', rows: [
        row('Volume step', 'Mouse wheel and keys.', pref('step'), (b) => slider(b, { min: 1, max: 10, step: 1, say: String }), { under: true, also: 'mouse wheel scroll' }),
        row('Seek step', '', pref('skip'), (b) => slider(b, { min: 5, max: 60, step: 5, say: secs }), { under: true, also: 'seek forward back seconds' }),
      ] },
      { title: 'Shortcuts', wide: true, rows: [doing('Click a shortcut to change it', 'Dashed ones are global and work in any program. Backspace clears.', () => button('Reset all', () => { setPrefs({ keys: {} }); void setOptions({ keys: {} }) }, () => same(store.prefs.keys, {}) && same(store.options.keys, {})), { also: 'reset shortcut hotkey' })] },
      ...[...new Set(Object.values(ACTS).map((x) => x.group))].map((g): Card => ({ title: g, rows: [...Object.keys(ACTS).filter((id) => ACTS[id].group === g).map(keyRow), ...(g === 'Voice' ? [doing('Commands', 'Play, pause, next, go back, louder, volume fifty, something heavier, something calmer, heart this, stop after this. Or “play”, “queue” and any artist, album, song, genre, playlist or station.', () => ({ e: el`<span></span>`, read() {} }), { also: 'voice speech microphone mic talk say hey lunaris' })] : [])] })),
    ] },
  }

  // ---- windows
  const o = () => store.options, hides = () => o().tray || o().close === 'hide' || o().min === 'hide'
  const windows: Page = {
    id: 'windows', name: 'System', icon: 'pc', say: () => (o().close === 'hide' ? 'Closes to tray' : 'Closes fully'), stage: stage.desktop, cards: [
      { title: 'Window', rows: [
        row('Close button', '', opt('close'), (b) => choice(b, [['go', 'Exit'], ['hide', 'Hide to tray']]), { under: true, also: 'close tray background exit' }),
        row('Minimize button', '', opt('min'), (b) => choice(b, [['go', 'Taskbar'], ['hide', 'Tray']]), { under: true, also: 'minimize tray background' }),
        row('Tray icon', 'Always there while the window is in the tray.', opt('tray'), toggle, { also: 'tray notification icon' }),
        row('Memory saver', 'Unloads the window in the tray.', opt('rest'), toggle, { when: hides, also: 'ram memory unload background tray' }),
      ] },
      { title: 'Windows', rows: [
        row('Start with Windows', '', opt('boot'), toggle, { also: 'startup boot login autostart' }),
        row('Start minimized', () => (hides() ? '' : 'Needs the tray icon.'), opt('quiet'), toggle, { when: () => o().boot, also: 'startup minimized tray hidden' }),
        row('Media controls', 'Media keys, headset buttons and the lock screen.', opt('media'), toggle, { also: 'smtc overlay headset play pause keyboard' }),
        row('Taskbar progress', '', pref('taskbar'), toggle, { also: 'progress button' }),
      ] },
      { title: 'Voice chat', rows: [
        row('Ducking', 'Lowers the music while someone’s talking.', opt('duck'), toggle, { also: 'discord teamspeak zoom teams slack call voice chat duck lower quieter attenuation talking game' }),
        row('Music level', '', opt('duck_to'), (b) => slider(b, { min: 0, max: 0.9, step: 0.05, say: (v) => `${Math.round(v * 100)}%` }), { under: true, when: () => store.options.duck, also: 'duck amount volume voice' }),
        doing('Programs', heeds, () => { const b = button('Choose…', () => void talkers(b.e)); return b }, { when: () => store.options.duck, also: 'discord teamspeak zoom teams slack skype voice chat apps browser' }),
      ] },
      { title: 'Other apps', rows: [
        row('Show other apps', 'Spotify, browsers and other players, while nothing’s playing here.', opt('follow'), toggle, { also: 'spotify youtube music tidal apple browser chrome firefox media session smtc now playing external' }),
        row('Browser videos', 'Music sites always show.', opt('videos'), toggle, { when: () => store.options.follow, also: 'youtube twitch video chrome firefox edge' }),
        doing('Hidden apps', () => Object.values(store.options.skip).sort().join(', ') || 'None', () => { const b = button('Show again…', () => openMenu({ items: Object.entries(store.options.skip).map(([id, say]) => ({ say, run: () => { const { [id]: _, ...skip } = store.options.skip; setOptions({ skip }) } })) }, b.e), () => !Object.keys(store.options.skip).length); return b }, { when: () => store.options.follow, also: 'spotify ignore block' }),
      ] },
    ],
  }

  // ---- phone
  let phones: Phone[] = [], code: Invite | null = null, runs = 0
  const paired = () => void backend.phones().then((l) => { phones = l; win.refresh() }, () => {})
  const hide = () => { clearTimeout(runs); if (code) { code = null; backend.uninvite(); win.refresh() } }
  backend.on('paired', () => { hide(); paired(); tell('Phone paired.') }); setTimeout(paired)
  const day = (at: number) => { const d = new Date(at * 1000); return d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) }
  const pairing = (): Control => {
    const e = el`<div></div>`
    let had = ''
    return { e, read() {
      if (!store.options.phone) hide()
      const key = code?.url ?? 'none'
      if (key === had) return
      had = key
      if (!code) {
        const b = el<HTMLButtonElement>`<button class="bt main">Show code</button>`
        b.onclick = () => backend.invite().then((c) => { code = c; runs = window.setTimeout(hide, c.secs * 1000); b.closest('dialog')?.addEventListener('close', hide, { once: true }); win.refresh() }, oops)
        return e.replaceChildren(b)
      }
      const m = qr(code.url), n = m.length, d = m.flatMap((r, y) => r.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')
      const open = el`<div class="pair"><svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="Pairing code"><path d="${d}"/></svg><div><ol><li>Connect the phone to the same Wi‑Fi.</li><li>Scan this with its camera.</li><li>Open the link.</li></ol><p>Works once, for five minutes.<br>${code.at}</p><button class="bt">Hide code</button></div></div>`
      $('button', open).onclick = hide
      e.replaceChildren(open)
    } }
  }
  const devices = (): Control => {
    const e = el`<div class="fl"></div>`
    let had = ''
    return { e, read() {
      const key = JSON.stringify(phones)
      if (key === had) return
      had = key
      e.replaceChildren(...phones.map((p) => { const r = el`<div><b>${p.name}</b><span>Paired ${day(p.at)}, last used ${day(p.seen)}</span><button class="bt">Remove</button></div>`; $('button', r).onclick = () => void sure(`Remove ${p.name}?`, 'It has to be paired again to connect.', 'Remove', false).then((yes) => { if (yes) void backend.dropPhone(p.id).then(paired, oops) }); return r }))
    } }
  }
  const phone: Page = {
    id: 'phone', name: 'Phone', icon: 'phone', say: () => (!o().phone ? 'Off' : phones.length ? `${phones.length.toLocaleString()} paired` : 'On'), stage: stage.pocket, cards: [
      { title: 'Streaming', rows: [
        row('Stream to phone', 'Plays your library in the phone’s browser, over home Wi‑Fi. Allow Nocturne on private networks if Windows asks.', opt('phone'), toggle, { also: 'android iphone mobile remote server wifi stream' }),
        row('Port', '', { get: () => String(o().phone_port), set: (v) => { const n = Math.round(Number(v)); if (n >= 1024 && n <= 65535) void setOptions({ phone_port: n }); else { tell('Use a number from 1024 to 65535.'); win.refresh() } }, first: String(OPTIONS.phone_port) }, (b) => text(b, String(OPTIONS.phone_port)), { when: () => o().phone, also: 'network server port' }),
      ] },
      { title: 'Phones', rows: [
        doing('Pair a phone', '', pairing, { under: true, when: () => o().phone, also: 'qr code scan pair connect' }),
        doing('Paired', () => (phones.length ? '' : 'None yet.'), devices, { under: true, also: 'device remove unpair' }),
      ] },
    ],
  }

  // ---- about
  const about: Page = {
    id: 'about', name: 'About', icon: 'about', say: () => `Version ${win.version}`, stage: stage.heard, cards: [
      { title: 'Nocturne', rows: [
        doing('Version', () => win.version, () => ({ e: el`<span></span>`, read() {} })),
        doing('Formats', 'FLAC, ALAC, WavPack, APE, WAV, AIFF, DSD, MP3, AAC, WMA, Opus and Ogg Vorbis. Radio in MP3, AAC, Opus, Vorbis and FLAC.', () => ({ e: el`<span></span>`, read() {} }), { also: 'format codec' }),
        doing('Library data', () => win.data, () => button('Open folder', () => backend.showData()), { also: 'data database location folder' }),
        doing('Reset settings', 'Music, ratings, playlists, layouts and colors are kept.', () => button('Reset…', () => void sure('Reset all settings?', 'Music, ratings, playlists, layouts and colors are kept.', 'Reset').then((yes) => { if (yes) { setAudio(AUDIO); const { presets, walls, wallCrops, arts, artCrops, mascot, before } = store.prefs; setPrefs({ ...PREFS, mascot, before, presets, walls, wallCrops, arts, artCrops }); void luna.allow(false).catch(oops); void setOptions(OPTIONS) } })), { also: 'reset default' }),
      ] },
      { title: 'Privacy', rows: [
        doing('Your files', 'Only change when you save in the tag editor. Ratings, play counts and lyrics are stored separately.', () => ({ e: el`<span></span>`, read() {} }), { also: 'privacy tags write' }),
        doing('Online access', 'Only for radio, podcasts, lyrics, finding tags, karaoke’s vocal model and cloud language models, and only when you use them or turn them on. Streaming to a phone stays on your own network.', () => buttons(button('Lyrics', () => win.go('lyrics')), button('Podcasts', () => win.go('podcasts'))), { under: true, also: 'privacy internet network radio podcast' }),
      ] },
    ],
  }
  const of = (group: string, ...l: Page[]) => l.map((p) => ({ ...p, group, get cards() { return p.cards } }))
  return [...of('Music', library, podcasts, lyrics), ...of('Audio', playing, sound, equal), ...of('Appearance', look, sights, lunarisPage(win.refresh, [her, closet]), tiny, trying), ...of('App', keys, phone, windows, about)]
}
