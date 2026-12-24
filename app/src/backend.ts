// Everything the window asks of the Rust side. In an ordinary browser there's no Rust side, so a pretend one stands in (src/dev).

export type Shape = 'full' | 'slim' | 'mini'
export interface RawTrack { id: number; title: string; artist: string; album: number; no: number; disc: number; duration: number; genre: string; year: number; bpm: number; plays: number; played: number; added: number; format: string; rate: number; bits: number; kbps: number; rating: number; love: boolean; skips: number; level: boolean }
export interface RawAlbum { id: number; title: string; artist: string; year: number; genre: string; cover: string; palette: [string, string, string]; own: boolean }
export interface Shelf { tracks: RawTrack[]; albums: RawAlbum[] }
/** One band of the equalizer. `q` is how narrow it is, `steep` how steep a high or low pass is, in steps of 12 dB an octave. */
export interface Band { on: boolean; kind: 'bell' | 'lowshelf' | 'highshelf' | 'highpass' | 'lowpass' | 'notch' | 'bandpass'; hz: number; db: number; q: number; side: 'both' | 'left' | 'right'; steep: number }
export interface Audio {
  device: string | null; mode: 'shared' | 'exclusive'; timing: 'event' | 'poll'; buffer_ms: number; rate: number | null
  level: 'off' | 'smart' | 'track' | 'album'; preamp: number; no_clip: boolean; unknown: number
  between: 'straight' | 'cross' | 'gap'; cross: number; gap: number; cross_skip: boolean; cross_album: boolean; trim: boolean; fade_ms: number
  eq_on: boolean; bands: Band[]; eq_pre: number; eq_room: boolean; balance: number; mono: boolean; /** How much each side hears of the other, 0 to 1. */ feed: number
  /** Seconds of a station to gather before it's heard. */
  radio: number
}
/** Settings the Rust side needs that aren't about sound. `keys` are the shortcuts that work in any program. */
export interface Options { count_part: number; count_secs: number; look: boolean; watch: boolean; short: number; copies: boolean; tray: boolean; close: 'go' | 'hide'; min: 'go' | 'hide'; boot: boolean; quiet: boolean; media: boolean; /** Lets the station directory count what's played. */ tell: boolean; keys: Record<string, string> }
export interface RawList { id: number; name: string; rules: string | null; ids: number[] }
/** What was dropped on the window. `lost` are files that aren't in the library. */
export interface Given { folders: number; songs: number[]; lists: number; lost: number }
export interface Now { title: string; artist: string; album: string; cover: string; on: boolean; at: number; length: number }
export interface Device { id: string; name: string; default: boolean }
export interface Route { rate_in: number; bits_in: number | null; ch_in: number; gain: number; out: { rate: number; ch: number; kind: string; exclusive: boolean } }
/** `words` says when each word starts and how many letters into the line it is. Empty if only the line has a time. */
export interface Line { at: number | null; end: number | null; text: string; words: { at: number; from: number }[] }
export interface Words { lines: Line[]; from: 'file' | 'web' | 'instrumental' | 'missing' | 'hidden' | 'untagged' | 'unknown'; shift: number; more: boolean }
export interface Match { id: number; title: string; artist: string; album: string; duration: number; timed: boolean; words: boolean; instrumental: boolean }
/** What a song's file says. `stuck` is why it can't be changed, and `pic` the picture inside it. */
export interface Said { id: number; file: string; words: Record<string, string>; pic: Pic | null; stuck: string | null }
export interface Pic { name: string; w: number; h: number; size: number }
/** An empty word takes it out. `cover` is a picture's path, or empty to take out the one that's there. */
export interface Edit { id: number; set: Record<string, string>; cover?: string }
export interface Saved { saved: number; lost: [id: number, file: string, why: string][] }
/** `id` is nought until it's kept. `logo` is where its picture is on the web, `cover` the name of our copy. */
export interface Look { cover: string; palette: [string, string, string] }
export interface Station { id: number; uuid: string; name: string; url: string; home: string; logo: string; tags: string; country: string; codec: string; kbps: number; clicks: number; cover: string; palette: [string, string, string] | null }
/** What a station says about itself, and how well it's coming in. */
export interface About { codec: string; kbps: number; name: string; home: string; genre: string }
export type Signal = 'off' | 'tuning' | 'on' | 'waiting'
/** A podcast you follow. `strip` is its latest episodes, newest first: which, how long, how much of it was heard, and 1 for heard, 2 for new, 4 for downloaded, added up. */
export interface Show { id: number; url: string; name: string; by: string; about: string; home: string; art: string; cover: string; palette: [string, string, string] | null; /** Meant to be heard from the beginning. */ serial: boolean; /** Null goes at the usual speed. */ speed: number | null; looked: number; trouble: string; count: number; left: number; fresh: number; got: number; last: number; strip: [id: number, secs: number, part: number, flags: number][] }
/** `at` is when it came out, `place` how many seconds in you are, `got` whether it's on this PC. */
export interface Episode { id: number; show: number; title: string; at: number; secs: number; size: number; no: number; season: number; place: number; heard: boolean; fresh: boolean; got: boolean }
/** A podcast in the directory, and one you're having a look at before following it. */
export interface Found { name: string; by: string; url: string; art: string; kind: string; count: number; last: number }
export interface Peek { id: number | null; url: string; name: string; by: string; about: string; home: string; art: string; serial: boolean; episodes: Episode[] }
export interface Fetch { id: number; state: 'waiting' | 'coming' | 'here' | 'off' | 'failed'; done: number; of: number; note: string; e: Episode | null }
/** An episode that's on goes by its own number and this, so it can't be mistaken for a song. */
export const EPISODE = 2 ** 40
/** How a model server wants to be spoken to. */
export type Kind = 'openai' | 'claude'
export interface Model { id: string; name: string }
export interface Server { name: string; url: string; models: Model[] }
export interface Start { shelf: Shelf; folders: string[]; saved: Record<string, string>; covers: string; audio: Audio; options: Options; lists: RawList[]; stations: Station[]; shows: Show[]; waiting: Episode[]; given: Given | null; version: string; data: string }
export interface Heard {
  song: { id: number; i: number; at: number }; at: number; ended: null; stopped: string; unplayable: [number, string]; route: Route; played: number
  /** From a station: the name of a song, when it's heard. The first number of the others says which station. */
  heard: { id: number; at: number; name: string }; signal: [number, Signal]; about: [number, About]
  shape: [number, number[]]; scan: [number, number]; scanned: null; trouble: string; press: string; front: boolean; place: number; given: Given; tagging: [number, number]; measured: [number, number]
  /** How a download's going, and how many shows have been asked for new episodes, out of how many. */
  fetch: Fetch; looked: [number, number]
}

export interface Backend {
  real: boolean
  start(): Promise<Start>
  on<K extends keyof Heard>(what: K, f: (v: Heard[K]) => void): void
  cover(name: string, size: 128 | 640): string
  save(key: string, value: string): void
  /** Hands back the shortcuts another program already has. */
  options(set: Options): Promise<string[]>
  /** Tells Windows what's playing, and how far along its taskbar button should be. */
  now(now: Now): void
  progress(part: number | null, on: boolean): void
  zoom(k: number): void
  shelf(): Promise<Shelf>
  folders(): Promise<string[]>
  addFolder(): Promise<string[] | null>
  dropFolder(path: string): Promise<string[]>
  /** With `all`, reads every file again even if it hasn't changed. */
  rescan(all?: boolean): void
  measure(on: boolean): void
  rate(ids: number[], stars: number): void
  love(ids: number[], on: boolean): void
  lists(): Promise<RawList[]>
  keepList(l: Omit<RawList, 'id'> & { id: number | null }): Promise<RawList>
  dropList(id: number): Promise<void>
  /** Asks which file. Null if you changed your mind. */
  readList(): Promise<[RawList, number] | null>
  writeList(name: string, ids: number[]): Promise<boolean>
  backUp(): Promise<boolean>
  restore(): Promise<boolean>
  pickCover(album: number): Promise<RawAlbum | null>
  dropCover(album: number): Promise<RawAlbum>
  /** What's known without going online. */
  lyrics(id: number): Promise<Words>
  /** These three go online, and only work once `lookup(true)` has been called. */
  findLyrics(id: number, again: boolean): Promise<Words>
  searchLyrics(q: string): Promise<Match[]>
  pickLyrics(id: number, pick: number): Promise<Words>
  hideLyrics(id: number, hide: boolean): Promise<Words>
  /** How many seconds later than written a song's lyrics should be. */
  shiftLyrics(id: number, shift: number): Promise<Words>
  lookup(on: boolean): Promise<void>
  /** Opens the folder a song is in, with the song selected. */
  reveal(id: number): Promise<void>
  shapes(ids: number[]): void
  /** Asks the directory. Says whether there are more, `from` being how many you've had. */
  findStations(ask: { q: string; tag: string; country: string; from: number }): Promise<[Station[], boolean]>
  keepStation(s: Station): Promise<Station>
  dropStation(id: number): Promise<void>
  orderStations(ids: number[]): Promise<void>
  /** Fetches a logo, once. With `or`, a name, there's always a picture: one's drawn if need be. */
  logo(url: string, or: string | null): Promise<Look | null>
  /** Plays a station. The id is ours to make up, below nought. */
  tune(id: number, url: string, uuid: string, play: boolean): void
  /** Asks Apple's directory. `kind` is one of its numbers, or empty. */
  findShows(ask: { q: string; kind: string; country: string }): Promise<Found[]>
  peekShow(url: string): Promise<Peek>
  followShow(url: string): Promise<Show>
  /** Its downloads go too. */
  dropShow(id: number): Promise<void>
  shows(): Promise<Show[]>
  /** Asks one show, or all of them, for new episodes. Says how many there were, or null if it was already at it. */
  lookShows(id: number | null): Promise<number | null>
  /** Newest first. */
  episodes(show: number): Promise<Episode[]>
  /** What there is to hear: the ones you're in the middle of, then the ones that are here, then the new ones. */
  waiting(): Promise<Episode[]>
  notes(id: number): Promise<string>
  markEpisodes(ids: number[], heard: boolean): Promise<void>
  /** Remembers how far into an episode you are. */
  spot(id: number, at: number): void
  /** Downloads an episode. `first` goes to the front of the line. */
  fetchEpisode(id: number, first: boolean): void
  stopFetch(id: number): void
  dropEpisode(id: number): Promise<Episode>
  /** Plays an episode that's on this PC. */
  episode(id: number, at: number, play: boolean, speed: number): Promise<void>
  speed(v: number): void
  showSpeed(id: number, speed: number | null): Promise<void>
  /** Asks which file. How many shows were added, how many you had, and how many couldn't be reached. */
  readShows(): Promise<[number, number, number] | null>
  writeShows(): Promise<number | null>
  podsFolder(): Promise<string>
  /** Asks which folder, or goes back to the usual one. */
  pickPodsFolder(): Promise<string | null>
  usualPodsFolder(): Promise<string>
  /** In the browser. */
  openLink(url: string): void
  /** With `at`, plays from there. Without, changes what comes after the song that's on. */
  queue(ids: number[], i: number, at: number | null, play: boolean): void
  jump(i: number): void
  /** Whether to stop after this song. */
  last(on: boolean): void
  seek(at: number): void
  play(on: boolean): void
  repeat(how: 'off' | 'all' | 'one'): void
  volume(v: number): void
  devices(): Promise<Device[]>
  /** `keep` is false while something's still being dragged. */
  audio(set: Audio, keep: boolean): void
  small(to: Shape): Promise<void>
  /** How solid the small window is, from nought to one, and whether the mouse goes through it while something else is in front. Says whether it's in front itself, which a page can get wrong. */
  veil(solid: number, through: boolean, glide: boolean): Promise<boolean>
  /** Opens a folder of ours: the one the library is kept in. */
  showData(): void
  window(what: 'min' | 'max' | 'close' | 'drag'): void
  readTags(ids: number[]): Promise<Said[]>
  /** Hears `tagging` as it goes, and `scanned` once it's done. */
  writeTags(edits: Edit[]): Promise<Saved>
  undoTags(): Promise<Saved>
  /** The last change to tags that can still be undone. */
  lastEdit(): Promise<{ at: number; songs: number } | null>
  /** Lets you choose a picture, and has a look at it. */
  findPic(): Promise<(Pic & { path: string }) | null>
  /** How loud each of `n` pitches from 20 Hz to 20 kHz is right now, in decibels under the loudest there can be. */
  spectrum(n: number): Promise<number[]>
  /** An equalizer setting, from a file you choose or to one. */
  readText(): Promise<string | null>
  writeText(name: string, text: string): Promise<boolean>
  /** Pictures to go behind the panes: ours are copies, so the ones they came from can move or go. */
  addWall(): Promise<string | null>
  dropWall(name: string): Promise<void>
  wall(name: string, small?: boolean): string
  /** Pictures of Lunaris, copied the same way, but keeping what's see-through. */
  addArt(): Promise<string | null>
  dropArt(name: string): Promise<void>
  art(name: string): string
  /** Whether Lunaris may use models that aren't on this PC or your own network. */
  cloud(on: boolean): Promise<void>
  /** What's known about a model server, without asking it anything. */
  aiPlace(url: string): Promise<{ host: string; local: boolean; key: boolean }>
  /** Saves a server's API key in Windows, or takes it away. There's no way to read one back. */
  aiKey(url: string, key: string | null): Promise<void>
  /** Programs with models that are running on this PC. */
  aiAround(): Promise<Server[]>
  aiModels(way: Kind, url: string): Promise<Model[]>
  /** Asks a model, and hears its answer a piece at a time. Done once it's all been heard. */
  aiAsk(id: number, way: Kind, url: string, body: string, say: (d: string) => void): Promise<void>
  aiStop(id: number): void
  /** The words on the clipboard. */
  clipboard(): Promise<string>
}

async function tauri(): Promise<Backend> {
  const [{ invoke, convertFileSrc, Channel }, { listen }, { open, save }, { getCurrentWindow }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/event'), import('@tauri-apps/plugin-dialog'), import('@tauri-apps/api/window')])
  const { tell } = await import('./dom')
  const send = (cmd: string, args?: Record<string, unknown>) => void invoke(cmd, args).catch((e) => tell(String(e)))
  let covers = '', data = ''
  return {
    real: true,
    async start() { const s = await invoke<Start>('start'); covers = s.covers; data = s.data; return s },
    on: (what, f) => void listen(what, (e) => f(e.payload as never)),
    cover: (name, size) => convertFileSrc(`${covers}\\${name}-${size}.jpg`),
    save: (key, value) => send('save', { key, value }),
    options: (set) => invoke('options', { set }), now: (now) => send('now', { now }), progress: (part, on) => send('progress', { part, on }), zoom: (k) => send('zoom', { k }),
    shelf: () => invoke('shelf'), folders: () => invoke('folders'),
    async addFolder() { const path = await open({ directory: true, title: 'Choose a folder with music in it' }); return path ? invoke('add_folder', { path }) : null },
    dropFolder: (path) => invoke('drop_folder', { path }),
    rescan: (all = false) => send('rescan', { all }), measure: (on) => send('measure', { on }),
    rate: (ids, stars) => send('rate', { ids, stars }), love: (ids, on) => send('love', { ids, on }),
    lists: () => invoke('lists'), keepList: (l) => invoke('keep_list', { ...l }), dropList: (id) => invoke('drop_list', { id }),
    async readList() { const path = await open({ title: 'Choose a playlist', filters: [{ name: 'Playlists', extensions: ['m3u8', 'm3u'] }] }); return path ? invoke('read_list', { path }) : null },
    async writeList(name, ids) { const path = await save({ title: 'Save this playlist as', defaultPath: `${name.replace(/[\\/:*?"<>|]/g, '-')}.m3u8`, filters: [{ name: 'Playlists', extensions: ['m3u8'] }] }); if (path) await invoke('write_list', { path, ids }); return !!path },
    async backUp() { const path = await save({ title: 'Save a copy of your library as', defaultPath: `Nocturne ${new Date().toLocaleDateString('en-CA')}.db`, filters: [{ name: 'Nocturne libraries', extensions: ['db'] }] }); if (path) await invoke('back_up', { path }); return !!path },
    async restore() { const path = await open({ title: 'Choose a copy of a library', filters: [{ name: 'Nocturne libraries', extensions: ['db'] }] }); if (path) await invoke('restore', { path }); return !!path },
    async pickCover(album) { const path = await open({ title: 'Choose a cover', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }] }); return path ? invoke('set_cover', { album, path }) : null },
    readTags: (ids) => invoke('read_tags', { ids }), writeTags: (edits) => invoke('write_tags', { edits }), undoTags: () => invoke('undo_tags'), lastEdit: () => invoke('last_edit'),
    async findPic() { const path = await open({ title: 'Choose a cover', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }] }); return path ? { ...(await invoke<Pic>('peek_cover', { path })), path } : null },
    spectrum: (n) => invoke('spectrum', { n }),
    async readText() { const path = await open({ title: 'Choose an equalizer setting', filters: [{ name: 'Equalizer settings', extensions: ['txt', 'peace', 'csv', 'cfg'] }] }); return path ? invoke('read_text', { path }) : null },
    async writeText(name, text) { const path = await save({ title: 'Save equalizer setting as', defaultPath: name.replace(/[\\/:*?"<>|]/g, '-'), filters: [{ name: 'Equalizer settings', extensions: ['txt'] }] }); if (path) await invoke('write_text', { path, text }); return !!path },
    async addWall() { const path = await open({ title: 'Choose a background', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }] }); return path ? invoke('add_wall', { path }) : null },
    async addArt() { const path = await open({ title: 'Choose a picture', filters: [{ name: 'Pictures', extensions: ['png', 'webp', 'jpg', 'jpeg', 'bmp', 'gif'] }] }); return path ? invoke('add_art', { path }) : null },
    dropArt: (name) => invoke('drop_art', { name }), art: (name) => convertFileSrc(`${data}\\art\\${name}.webp`),
    dropWall: (name) => invoke('drop_wall', { name }), wall: (name, small) => convertFileSrc(`${data}\\walls\\${name}${small ? '-s' : ''}.jpg`),
    cloud: (on) => invoke('save', { key: 'cloud', value: on ? 'on' : 'off' }), aiPlace: (url) => invoke('ai_place', { url }), aiKey: (url, key) => invoke('ai_key', { url, key }), aiAround: () => invoke('ai_around'), aiModels: (kind, url) => invoke('ai_models', { kind, url }), aiStop: (id) => send('ai_stop', { id }),
    // The answer comes by another road than the news that it's over, so the last piece says so itself.
    aiAsk: (id, kind, url, body, say) => new Promise((done, no) => { const on = new Channel<string>((d) => (d === '[END]' ? done() : say(d))); invoke('ai_ask', { id, kind, url, body, on }).catch(no) }),
    dropCover: (album) => invoke('set_cover', { album, path: null }),
    lyrics: (id) => invoke('lyrics', { id }), findLyrics: (id, again) => invoke('find_lyrics', { id, again }), searchLyrics: (q) => invoke('search_lyrics', { q }), pickLyrics: (id, pick) => invoke('pick_lyrics', { id, pick }), hideLyrics: (id, hide) => invoke('hide_lyrics', { id, hide }),
    shiftLyrics: (id, shift) => invoke('shift_lyrics', { id, shift }),
    lookup: (on) => invoke('save', { key: 'lookup', value: on ? 'on' : 'off' }), reveal: (id) => invoke('reveal', { id }),
    shapes: (ids) => send('shapes', { ids }),
    findStations: (ask) => invoke('find_stations', { ...ask }), keepStation: (station) => invoke('keep_station', { station }), dropStation: (id) => invoke('drop_station', { id }), orderStations: (ids) => invoke('order_stations', { ids }),
    logo: (url, or) => invoke('logo', { url, or }), tune: (id, url, uuid, play) => send('tune', { id, url, uuid, play }),
    findShows: (ask) => invoke('find_shows', { ...ask }), peekShow: (url) => invoke('peek_show', { url }), followShow: (url) => invoke('follow_show', { url }), dropShow: (id) => invoke('drop_show', { id }), shows: () => invoke('shows'), lookShows: (id) => invoke('look_shows', { id }),
    episodes: (show) => invoke('episodes', { show }), waiting: () => invoke('waiting'), notes: (id) => invoke('notes', { id }), markEpisodes: (ids, heard) => invoke('mark_episodes', { ids, heard }), spot: (id, at) => send('spot', { id, at }),
    fetchEpisode: (id, first) => send('fetch_episode', { id, first }), stopFetch: (id) => send('stop_fetch', { id }), dropEpisode: (id) => invoke('drop_episode', { id }), episode: (id, at, play, speed) => invoke('episode', { id, at, play, speed }), speed: (v) => send('speed', { v }), showSpeed: (id, speed) => invoke('show_speed', { id, speed }),
    async readShows() { const path = await open({ title: 'Choose a list of podcasts', filters: [{ name: 'Podcast lists', extensions: ['opml', 'xml'] }] }); return path ? invoke('read_shows', { path }) : null },
    async writeShows() { const path = await save({ title: 'Save your podcasts as', defaultPath: 'Podcasts.opml', filters: [{ name: 'Podcast lists', extensions: ['opml'] }] }); return path ? invoke('write_shows', { path }) : null },
    podsFolder: () => invoke('pods_folder'), async pickPodsFolder() { const path = await open({ directory: true, title: 'Choose a folder for podcasts' }); return path ? invoke('set_pods_folder', { path }) : null }, usualPodsFolder: () => invoke('set_pods_folder', { path: null }), openLink: (url) => send('open_link', { url }),
    queue: (ids, i, at, play) => send('queue', { ids, i, at, play }),
    jump: (i) => send('jump', { i }), last: (on) => send('last', { on }), seek: (at) => send('seek', { at }), play: (on) => send('play', { on }), repeat: (how) => send('repeat', { how }), volume: (v) => send('volume', { v }),
    devices: () => invoke('devices'),
    audio: (set, keep) => send('audio', { set, keep }), showData: () => send('show_data'),
    small: (to) => invoke('small', { to }), clipboard: () => invoke('clipboard'), veil: (solid, through, glide) => invoke('veil', { solid, through, glide }),
    window(what) { const w = getCurrentWindow(); void (what === 'min' ? w.minimize() : what === 'max' ? w.toggleMaximize() : what === 'drag' ? w.startDragging() : w.close()) },
  }
}

export const backend: Backend = '__TAURI_INTERNALS__' in window ? await tauri() : (await import('./dev/pretend')).pretend()
