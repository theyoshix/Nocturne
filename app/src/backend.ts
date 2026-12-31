// Everything the window asks of the Rust side. In an ordinary browser there's no Rust side, so a pretend one stands in (src/dev).

export type Shape = 'full' | 'slim' | 'mini'
export interface RawTrack extends Sound { id: number; title: string; artist: string; album: number; no: number; disc: number; duration: number; genre: string; year: number; bpm: number; plays: number; played: number; added: number; format: string; rate: number; bits: number; kbps: number; rating: number; love: boolean; skips: number; level: boolean; /** Plays in the last thirty days. */ month: number }
/** What was worked out from listening to a song. `key` is 0 to 11 for C to B major, 12 to 23 for minor, and -1 if it isn't clear. `energy` goes
 *  from 1 to 100, and is nought if nobody's listened yet. `flaw` is what's wrong with a lossless file: it was made from something lossy (1), from
 *  a lower sample rate (2) or from fewer bits (3). `edge` is where its sound stops, in Hz. */
export interface Sound { key: number; energy: number; range: number; flaw: number; edge: number }
export interface Learned extends Sound { id: number; bpm: number; level: boolean }
/** How a song goes from moment to moment. Each row is eight loudnesses, from the lowest sounds to the highest, and there are `fps` rows in a second.
 *  `beats` are in seconds, `first` is which of the first four starts a bar, and `drops` are where it kicks in, and how hard, up to 1. */
export interface Score { fps: number; rows: number[]; beats: number[]; first: number; drops: [number, number, number?][]; tempo: number }
/** How a station goes around now. Times in the score are from `from`, and `base` is when its song began, both in seconds since it was called. `power` is how loud it is for this station, 0 to 1. */
export interface Beat { base: number; from: number; score: Score; power: number }
export interface RawAlbum { id: number; title: string; artist: string; year: number; genre: string; cover: string; palette: [string, string, string]; own: boolean }
export interface Shelf { tracks: RawTrack[]; albums: RawAlbum[] }
/** One band of the equalizer. `q` is how narrow it is, `steep` how steep a high or low pass is, in steps of 12 dB an octave. */
export interface Band { on: boolean; kind: 'bell' | 'lowshelf' | 'highshelf' | 'highpass' | 'lowpass' | 'notch' | 'bandpass'; hz: number; db: number; q: number; side: 'both' | 'left' | 'right'; steep: number }
export interface Audio {
  device: string | null; mode: 'shared' | 'exclusive'; timing: 'event' | 'poll'; buffer_ms: number; rate: number | null
  level: 'off' | 'smart' | 'track' | 'album'; preamp: number; no_clip: boolean; unknown: number
  between: 'straight' | 'cross' | 'mix' | 'gap'; cross: number; /** For how long two songs are mixed. */ mix: 'auto' | 'short' | 'long'; /** In a mix, one singer stops before the next begins. */ hand: boolean; gap: number; cross_skip: boolean; cross_album: boolean; trim: boolean; fade_ms: number
  eq_on: boolean; bands: Band[]; eq_pre: number; eq_room: boolean; balance: number; mono: boolean; /** How much each side hears of the other, 0 to 1. */ feed: number
  /** Seconds of a station to gather before it's heard. */
  radio: number
}
/** Settings the Rust side needs that aren't about sound. `keys` are the shortcuts that work in any program. */
export interface Options { count_part: number; count_secs: number; look: boolean; watch: boolean; /** Work out tempo, key and energy from the sound. */ study: boolean; /** Turn the music down to this much while someone talks on Discord or the like, and the programs added or taken out. */ duck: boolean; duck_to: number; talk: Record<string, boolean>; short: number; copies: boolean; tray: boolean; /** Let go of the window after a while in the tray. */ rest: boolean; close: 'go' | 'hide'; min: 'go' | 'hide'; boot: boolean; quiet: boolean; media: boolean; /** Write down what's heard, and when. */ history: boolean; /** Paired phones can play from here. */ phone: boolean; phone_port: number; /** Show what other programs play, and videos in browsers too. `skip` are the ones to leave alone, with what they're called. */ follow: boolean; videos: boolean; skip: Record<string, string>; /** Lets the station directory count what's played. */ tell: boolean; keys: Record<string, string> }
/** A phone that was paired, and what goes in a code for pairing one: the address, and how many seconds it works. */
export interface Phone { id: number; name: string; at: number; seen: number }
export interface Invite { url: string; at: string; secs: number }
export interface RawList { id: number; name: string; rules: string | null; ids: number[] }
/** What was dropped on the window. `lost` are files that aren't in the library. */
export interface Given { /** One that was dropped on the window. */ mascot?: string | null; folders: number; songs: number[]; lists: number; lost: number; /** Zips and songs that aren't in the library yet. */ parcel: string[] }
/** A song you don't have. `source` is where you heard it, and `got` the song in your library, once it's there. */
export interface Want { id: number; title: string; artist: string; album: string; source: string; cover: string; palette: [string, string, string] | null; at: number; got: number | null }
/** An album that could be added. `to` is where it'd go in your music folder, and `had` says what your own copy of a song is, if it's no worse. */
export interface Arrival { title: string; artist: string; year: number; cover: string; palette: [string, string, string] | null; to: string; format: string; size: number; songs: { title: string; artist: string; no: number; secs: number; had: string }[] }
/** What's in what was dropped. `left` is how many files aren't music, and `bad` what couldn't be read, and why. */
/** What songs can be converted to. */
export type Format = 'flac' | 'wav' | 'mp3' | 'aac'
/** `had` were there already, and `lost` is what couldn't be made, and why. */
export interface Made { made: number; had: number; lost: [string, string][]; stopped: boolean }
export interface Parcel { albums: Arrival[]; folders: string[]; folder: string; left: number; bad: [string, string][] }
export interface Now { title: string; artist: string; album: string; cover: string; on: boolean; at: number; length: number }
/** What's been heard. Days are said like 2026-12-24. A listen's `track` is the song, if you have it, and `source` is where it came from: empty for your own music, or a station's or a program's name. */
export interface Day { day: string; secs: number; plays: number }
export interface Top { id: number | null; name: string; by: string; cover: string; plays: number; secs: number }
export interface Tally { secs: number; plays: number; skips: number; /** Songs heard for the first time. */ fresh: number; /** Seconds for each hour of the day. */ hours: number[]; songs: Top[]; artists: Top[]; albums: Top[]; sources: [string, number][] }
export interface Listen { id: number; at: number; secs: number; length: number; done: boolean; track: number | null; title: string; artist: string; album: string; cover: string; source: string }
/** What another program is playing. `own` is your copy of the song, if you have one, and `of` the number its lyrics go by. The last three say which of its buttons work. */
export interface Guest { app: string; name: string; web: boolean; title: string; artist: string; album: string; cover: string; palette: [string, string, string] | null; length: number; at: number; on: boolean; own: number | null; of: number; seek: boolean; next: boolean; prev: boolean }
export interface Device { id: string; name: string; default: boolean }
export interface Route { rate_in: number; bits_in: number | null; ch_in: number; gain: number; out: { rate: number; ch: number; kind: string; exclusive: boolean } }
/** `words` says when each word starts and how many letters into the line it is. Empty if only the line has a time. */
export interface Line { at: number | null; end: number | null; text: string; words: { at: number; from: number }[] }
export interface Words { lines: Line[]; from: 'file' | 'web' | 'instrumental' | 'missing' | 'hidden' | 'untagged' | 'unknown'; shift: number; more: boolean }
export interface Match { id: number; title: string; artist: string; album: string; duration: number; timed: boolean; words: boolean; instrumental: boolean }
/** What a song's file says. `stuck` is why it can't be changed, and `pic` the picture inside it. */
export interface Said { id: number; file: string; words: Record<string, string>; pic: Pic | null; stuck: string | null }
export interface Pic { name: string; w: number; h: number; size: number }
/** What to look for online. One song goes by its title, more by their album; the rest only helps to pick the right one. */
export interface Sought { title: string; artist: string; album: string; songs: number; secs: number }
export interface Hit { id: string; group: string; title: string; artist: string; date: string; kind: string; songs: number; recording: string }
/** An album from MusicBrainz. `song` is which of yours that track is. */
export interface Whole { album: string; artist: string; date: string; genre: string; discs: number; tracks: { disc: number; no: number; of: number; title: string; artist: string; secs: number; song: number | null }[] }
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
/** What's in a mascot file, besides its pictures. It's somebody else's, so any of it can be missing or wrong: see luna/who.ts. */
export interface Mascot {
  id: string; name: string; /** What a model's told about them. */ about?: string; /** The path of a 24 by 24 drawing. */ icon?: string; /** The background that comes with their looks. */ room?: string
  pictures: { file: string; name?: string; face?: { x: number; y: number; w: number; h: number }; least?: number; at?: number; solid?: boolean }[]
  /** Ways to hold on to the slim window. */
  poses?: { file: string; name?: string }[]
  /** The file with the parts of them sitting down, made by scripts/sitting.py. */
  sitting?: string
  /** The same in other clothes, for where it doesn't rain. */
  outfits?: { socks?: string; bare?: string }
  /** The file of something small of theirs, which sits by the husky's bed in the observatory for as long as they're in Nocturne. */
  keepsake?: string
  looks?: { name?: string; dark?: boolean; corners?: string; /** The mascot's background, or the name of another file. */ picture?: boolean | string; /** Moves a hair now and then, so nothing burns in. */ oled?: boolean; /** Slime runs down it, and there's a scene of it in the Theater. */ drip?: boolean; colors: Record<string, string> }[]
}
export interface Start { shelf: Shelf; folders: string[]; saved: Record<string, string>; covers: string; audio: Audio; options: Options; lists: RawList[]; stations: Station[]; shows: Show[]; waiting: Episode[]; given: Given | null; version: string; data: string; mascots: Mascot[]; /** Only when the window's been away. */ back: Back | null }
/** What Nocturne looked after while it had no window. `bag` is what the window left for itself, and `id` below nought is a station. */
export interface Back { bag: string; live: { on: boolean; id: number; i: number; at: number; name: string; signal: Signal | null; about: About | null; route: Route | null }; vol: number; hush: number }
export interface Heard {
  song: { id: number; i: number; at: number }; at: number; ended: null; stopped: string; unplayable: [number, string]; route: Route; played: number
  /** From a station: the name of a song, when it's heard. The first number of the others says which station. */
  heard: { id: number; at: number; name: string }; signal: [number, Signal]; about: [number, About]
  shape: [number, number[]]; scan: [number, number]; /** A cover that's turned up, while a new collection is read for the first time. */ found: string; scanned: null; trouble: string; press: string; front: boolean; /** It's been in the tray for a while. Can the window go? */ leave: null; place: number; given: Given; tagging: [number, number]; measured: [number, number]
  /** How a download's going, and how many shows have been asked for new episodes, out of how many. */
  fetch: Fetch; looked: [number, number]
  /** Another program started, stopped or moved on to another song. */
  guest: Guest | null
  /** Voice control: listening, let go too soon, nothing understood, the words that were, or what's wrong. */
  hark: 'on' | 'brief' | 'lost' | { heard: string } | { failed: string }
  /** The music's been turned down because someone's talking on this program, or it's back up. */
  ducked: string | null
  /** This song's mono, so karaoke can't tell the singing from the rest. */
  flat: boolean
  /** How much of the model for karaoke has been downloaded, and how big it is. */
  singer: [number, number]
  /** Songs from the want list that turned up, and how many bytes of a parcel have been read or written. */
  got: Want[]; unpacking: [number, number]
  /** A song was listened to, and how far along that is. */
  learned: Learned; studied: [number, number]
  /** A phone was paired, or gave a song a heart or took it back. */
  paired: null; loved: [number, boolean]
}

export interface Backend {
  real: boolean
  start(): Promise<Start>
  on<K extends keyof Heard>(what: K, f: (v: Heard[K]) => void): void
  /** Once everything that's been asked for with `on` is really being listened to. What's said before that is lost. */
  ready(): Promise<unknown>
  cover(name: string, size: 128 | 640): string
  save(key: string, value: string): void
  /** Lets go of the window, with everything that's needed until it's back (`Player.hand`). */
  leave(plan: Record<string, unknown>): void
  /** The window's ready. If it was away, this is what's on by now. */
  here(): Promise<Back | null>
  /** Hands back the shortcuts another program already has. */
  options(set: Options): Promise<string[]>
  phones(): Promise<Phone[]>
  dropPhone(id: number): Promise<void>
  invite(): Promise<Invite>
  uninvite(): void
  /** The key for talking went down or came up. */
  listen(on: boolean): void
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
  /** Play counts, skips, stars and hearts from MusicBee. `songs` is how many changed, `lost` how many aren't here. */
  fromBee(): Promise<{ songs: number; plays: number; stars: number; hearts: number; lost: number } | null>
  writeList(name: string, ids: number[]): Promise<boolean>
  backUp(): Promise<boolean>
  restore(): Promise<boolean>
  pickCover(album: number): Promise<RawAlbum | null>
  dropCover(album: number): Promise<RawAlbum>
  /** What's known without going online. */
  lyrics(id: number): Promise<Words>
  /** Your songs with these words in their lyrics, the best first. */
  sung(q: string): Promise<{ id: number; line: string }[]>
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
  score(id: number): Promise<Score>
  pulse(): Promise<Beat | null>
  keepStation(s: Station): Promise<Station>
  dropStation(id: number): Promise<void>
  orderStations(ids: number[]): Promise<void>
  /** Fetches a logo, once. With `or`, a name, there's always a picture: one's drawn if need be. */
  logo(url: string, or: string | null): Promise<Look | null>
  /** Plays a station. The id is ours to make up, below nought. Its name and picture are for the history. */
  tune(id: number, s: Station, play: boolean): void
  /** The want list, which each of these hands back as it is afterwards. */
  wants(): Promise<Want[]>
  want(song: Pick<Want, 'title' | 'artist' | 'album' | 'source' | 'cover'>): Promise<Want[]>
  unwant(ids: number[]): Promise<Want[]>
  /** Looks through zips and songs without filing any of them, then files the ones that were picked. Gives back which songs they are now. */
  lookThrough(paths: string[]): Promise<Parcel>
  fileAway(orders: { folder: string; to: string; songs: number[] }[]): Promise<number[]>
  /** Calls off whichever of those two is going on. */
  stopFiling(): void
  /** Makes copies in another format. `unpacking` says how far it is, and `stopFiling` calls it off. */
  convert(o: { ids: number[]; to: Format; kbps: number; folder: string }): Promise<Made>
  /** Asks for a folder to put them in, and shows it. */
  pickOut(): Promise<string | null>; showOut(folder: string): Promise<void>
  /** What another program is playing, up to this moment, and pressing one of its buttons for you. */
  guest(): Promise<Guest | null>
  guestDo(what: 'play' | 'pause' | 'next' | 'prev' | 'seek', at?: number): Promise<void>
  /** Brings that program to the front. */
  guestOpen(id: string): Promise<void>
  /** How loud a program is in Windows' mixer, nought to one, and setting it. None if it isn't in there. */
  guestVolume(id: string, v?: number): Promise<number | null>
  /** What's in the mixer: the program's file, its name, and whether people talk on it. */
  talkers(): Promise<[string, string, boolean][]>
  /** Moves the small window by a pixel, for OLED screens. */
  creep(step: number): void
  /** Every day anything was heard, the first one first. */
  days(): Promise<Day[]>
  /** These two go from one day up to another, which isn't part of it. Listens come two hundred at a time, the latest first. */
  tally(from: string, to: string): Promise<Tally>
  listens(from: string, to: string, skip: number): Promise<Listen[]>
  /** Takes out one listen, or all of them. */
  forget(id: number | null): Promise<void>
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
  /** Lunaris, holding on to the top of the slim window. */
  peek(on: boolean, glide: boolean, id: string, file: string): void
  /** Them again, sitting: on the slim window, or wherever they've been put. */
  /** She has a face for something that's been said, for so many milliseconds. */
  feel(face: number, ms: number): void
  sit(n: 0 | 1, place: 'slim' | 'free' | '', size: number, id: string, file: string, night: string | null, dry: boolean, glide: boolean): void
  /** How many times as bright as white the screen can go. */
  room(): Promise<number>
  /** What's in front of them on the slim window: left, top, right and bottom, in the screen's own pixels. */
  behind(front: number[][]): void
  mascots(): Promise<Mascot[]>; addMascot(): Promise<string | null>; dropMascot(id: string): Promise<void>; mascot(id: string, file: string): string
  /** The page is about to start over. Until it's back, the music's looked after without it. */
  swap(plan: Record<string, unknown>): Promise<void>
  /** Opens a folder of ours: the one the library is kept in. */
  showData(): void
  window(what: 'min' | 'max' | 'close' | 'drag'): void
  readTags(ids: number[]): Promise<Said[]>
  /** These three go online, to MusicBrainz and its Cover Art Archive. */
  findTags(ask: Sought): Promise<Hit[]>
  openAlbum(id: string, recording: string, songs: { id: number; title: string; no: number; disc: number; secs: number }[]): Promise<Whole>
  findCover(id: string, group: string): Promise<(Pic & { path: string }) | null>
  /** Hears `tagging` as it goes, and `scanned` once it's done. */
  writeTags(edits: Edit[]): Promise<Saved>
  undoTags(): Promise<Saved>
  /** The last change to tags that can still be undone. */
  lastEdit(): Promise<{ at: number; songs: number } | null>
  /** Lets you choose a picture, and has a look at it. */
  findPic(): Promise<(Pic & { path: string }) | null>
  /** Karaoke: whether to look for the singing, and how much of it to leave in, 0 to 1. Says `flat` when a song's mono, so there's no finding it. */
  sing(on: boolean, left: number): void
  /** Whether the model that finds the singing properly is here, its size, and how much room finished songs take up. */
  singer(): Promise<[boolean, number, number]>; getSinger(): Promise<void>; /** Stops the download, if there's one. Otherwise forgets the songs, and the model too if that's asked. */ dropSinger(model: boolean): Promise<void>
  /** How the singer's mouth goes in a song, see theater/lips.ts. The first byte says whether that's all of it. Ask again until it is. */
  lips(id: number, at: number): Promise<Uint8Array>; hushLips(): void
  /** Over the whole screen, taskbar and all. */
  full(on: boolean): void
  /** Keeps the screen from going to sleep. */
  awake(on: boolean): void
  /** How loud each of `n` pitches from 20 Hz to 20 kHz is right now, in decibels under the loudest there can be. */
  spectrum(n: number): Promise<number[]>
  /** For a visualizer: `n` steps in decibels, and then 2048 pairs of left and right. */
  sound(n: number): Promise<Float32Array>
  /** An equalizer setting, from a file you choose or to one. */
  readText(): Promise<string | null>
  writeText(name: string, text: string): Promise<boolean>
  /** Pictures to go behind the panes: ours are copies, so the ones they came from can move or go. */
  addWall(): Promise<string | null>
  dropWall(name: string): Promise<void>
  wall(name: string, small?: boolean): string
  /** Pictures of Lunaris, copied the same way, but keeping what's see-through. */
  /** The name ends in x if nothing in it is see-through, and in m if it's a model. A model needs a still picture too. */
  addArt(): Promise<string | null>
  readArt(name: string): Promise<ArrayBuffer>
  keepStill(name: string, picture: Blob): Promise<void>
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
  /** How many tokens a model on this PC or your network holds as it's loaded, or null if its program doesn't say. */
  aiRoom(url: string, model: string): Promise<number | null>
  /** Asks a model, and hears its answer a piece at a time. Done once it's all been heard. */
  aiAsk(id: number, way: Kind, url: string, body: string, say: (d: string) => void): Promise<void>
  aiStop(id: number): void
  /** The words on the clipboard. */
  clipboard(): Promise<string>
}

async function tauri(): Promise<Backend> {
  const [{ invoke, convertFileSrc, Channel }, { listen }, { open, save }, { getCurrentWindow }, { audioDir }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/event'), import('@tauri-apps/plugin-dialog'), import('@tauri-apps/api/window'), import('@tauri-apps/api/path')])
  const { tell } = await import('./dom')
  const send = (cmd: string, args?: Record<string, unknown>) => void invoke(cmd, args).catch((e) => tell(String(e)))
  let covers = '', data = ''
  const ears: Promise<unknown>[] = []
  return {
    real: true,
    async start() { const s = await invoke<Start>('start'); covers = s.covers; data = s.data; return s },
    on: (what, f) => void ears.push(listen(what, (e) => f(e.payload as never))), ready: () => Promise.allSettled(ears),
    cover: (name, size) => convertFileSrc(`${covers}\\${name}-${size}.jpg`),
    save: (key, value) => send('save', { key, value }), leave: (plan) => send('leave', { plan }), here: () => invoke('here'),
    options: (set) => invoke('options', { set }), phones: () => invoke('phones'), dropPhone: (id) => invoke('drop_phone', { id }), invite: () => invoke('invite'), uninvite: () => send('uninvite'), listen: (on) => send('listen', { on }), now: (now) => send('now', { now }), progress: (part, on) => send('progress', { part, on }), zoom: (k) => send('zoom', { k }),
    shelf: () => invoke('shelf'), folders: () => invoke('folders'),
    convert: (order) => invoke('convert', { order }), pickOut: () => open({ directory: true, title: 'Choose a folder for the copies' }), showOut: (folder) => invoke('show_out', { folder }),
    async addFolder() { const path = await open({ directory: true, title: 'Choose a folder with music in it' }); return path ? invoke('add_folder', { path }) : null },
    dropFolder: (path) => invoke('drop_folder', { path }),
    rescan: (all = false) => send('rescan', { all }), measure: (on) => send('measure', { on }),
    rate: (ids, stars) => send('rate', { ids, stars }), love: (ids, on) => send('love', { ids, on }),
    lists: () => invoke('lists'), keepList: (l) => invoke('keep_list', { ...l }), dropList: (id) => invoke('drop_list', { id }),
    async fromBee() { const path = await open({ title: 'Choose MusicBee’s library', defaultPath: await audioDir().then((d) => `${d}\\MusicBee`, () => undefined), filters: [{ name: 'MusicBee libraries', extensions: ['mbl'] }] }); return path ? invoke('from_bee', { path }) : null },
    async readList() { const path = await open({ title: 'Choose a playlist', filters: [{ name: 'Playlists', extensions: ['m3u8', 'm3u'] }] }); return path ? invoke('read_list', { path }) : null },
    async writeList(name, ids) { const path = await save({ title: 'Save this playlist as', defaultPath: `${name.replace(/[\\/:*?"<>|]/g, '-')}.m3u8`, filters: [{ name: 'Playlists', extensions: ['m3u8'] }] }); if (path) await invoke('write_list', { path, ids }); return !!path },
    async backUp() { const path = await save({ title: 'Save a copy of your library as', defaultPath: `Nocturne ${new Date().toLocaleDateString('en-CA')}.db`, filters: [{ name: 'Nocturne libraries', extensions: ['db'] }] }); if (path) await invoke('back_up', { path }); return !!path },
    async restore() { const path = await open({ title: 'Choose a copy of a library', filters: [{ name: 'Nocturne libraries', extensions: ['db'] }] }); if (path) await invoke('restore', { path }); return !!path },
    async pickCover(album) { const path = await open({ title: 'Choose a cover', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }] }); return path ? invoke('set_cover', { album, path }) : null },
    findTags: (ask) => invoke('find_tags', { ask }), openAlbum: (id, recording, songs) => invoke('open_album', { id, recording, songs }), findCover: (id, group) => invoke('find_cover', { id, group }),
    readTags: (ids) => invoke('read_tags', { ids }), writeTags: (edits) => invoke('write_tags', { edits }), undoTags: () => invoke('undo_tags'), lastEdit: () => invoke('last_edit'),
    async findPic() { const path = await open({ title: 'Choose a cover', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }] }); return path ? { ...(await invoke<Pic>('peek_cover', { path })), path } : null },
    spectrum: (n) => invoke('spectrum', { n }), sound: async (n) => new Float32Array(await invoke<ArrayBuffer>('sound', { n })), sing: (on, left) => send('sing', { on, left }), singer: () => invoke('singer'), lips: async (id, at) => new Uint8Array(await invoke<ArrayBuffer>('lips', { id, at })), hushLips: () => send('hush_lips'), getSinger: () => invoke('get_singer'), dropSinger: (model) => invoke('drop_singer', { model }), full: (on) => send('full', { on }), awake: (on) => send('awake', { on }),
    async readText() { const path = await open({ title: 'Choose an equalizer setting', filters: [{ name: 'Equalizer settings', extensions: ['txt', 'peace', 'csv', 'cfg'] }] }); return path ? invoke('read_text', { path }) : null },
    async writeText(name, text) { const path = await save({ title: 'Save equalizer setting as', defaultPath: name.replace(/[\\/:*?"<>|]/g, '-'), filters: [{ name: 'Equalizer settings', extensions: ['txt'] }] }); if (path) await invoke('write_text', { path, text }); return !!path },
    async addWall() { const path = await open({ title: 'Choose a background', filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'] }] }); return path ? invoke('add_wall', { path }) : null },
    async addArt() { const path = await open({ title: 'Choose a picture', filters: [{ name: 'Pictures and Vis Anima models', extensions: ['png', 'webp', 'jpg', 'jpeg', 'bmp', 'gif', 'anima'] }] }); return path ? invoke('add_art', { path }) : null },
    readArt: (name) => invoke('read_art', { name }), async keepStill(name, picture) { await invoke('keep_still', new Uint8Array(await picture.arrayBuffer()), { headers: { name } }) },
    dropArt: (name) => invoke('drop_art', { name }), art: (name) => convertFileSrc(`${data}\\art\\${name}.webp`),
    dropWall: (name) => invoke('drop_wall', { name }), wall: (name, small) => convertFileSrc(`${data}\\walls\\${name}${small ? '-s' : ''}.jpg`),
    score: (id) => invoke('score', { id }), pulse: () => invoke('pulse'),
    cloud: (on) => invoke('save', { key: 'cloud', value: on ? 'on' : 'off' }), aiPlace: (url) => invoke('ai_place', { url }), aiKey: (url, key) => invoke('ai_key', { url, key }), aiAround: () => invoke('ai_around'), aiModels: (kind, url) => invoke('ai_models', { kind, url }), aiRoom: (url, model) => invoke('ai_room', { url, model }), aiStop: (id) => send('ai_stop', { id }),
    // The answer comes by another road than the news that it's over, so the last piece says so itself.
    aiAsk: (id, kind, url, body, say) => new Promise((done, no) => { const on = new Channel<string>((d) => (d === '[END]' ? done() : say(d))); invoke('ai_ask', { id, kind, url, body, on }).catch(no) }),
    dropCover: (album) => invoke('set_cover', { album, path: null }),
    lyrics: (id) => invoke('lyrics', { id }), findLyrics: (id, again) => invoke('find_lyrics', { id, again }), searchLyrics: (q) => invoke('search_lyrics', { q }), pickLyrics: (id, pick) => invoke('pick_lyrics', { id, pick }), hideLyrics: (id, hide) => invoke('hide_lyrics', { id, hide }),
    shiftLyrics: (id, shift) => invoke('shift_lyrics', { id, shift }),
    lookup: (on) => invoke('save', { key: 'lookup', value: on ? 'on' : 'off' }), reveal: (id) => invoke('reveal', { id }),
    shapes: (ids) => send('shapes', { ids }),
    findStations: (ask) => invoke('find_stations', { ...ask }), keepStation: (station) => invoke('keep_station', { station }), dropStation: (id) => invoke('drop_station', { id }), orderStations: (ids) => invoke('order_stations', { ids }),
    wants: () => invoke('wants'), want: (song) => invoke('want', { song }), unwant: (ids) => invoke('unwant', { ids }), lookThrough: (paths) => invoke('look_through', { paths }), fileAway: (orders) => invoke('file_away', { orders }), stopFiling: () => void invoke('stop_filing'),
    guest: () => invoke('guest'), guestDo: (what, at) => invoke('guest_do', { what, at }), guestOpen: (id) => invoke('guest_open', { id }), guestVolume: (id, v) => invoke('guest_volume', { id, v }), talkers: () => invoke('talkers'), creep(step) { void invoke('creep', { step }) },
    logo: (url, or) => invoke('logo', { url, or }), tune: (id, { url, uuid, name, cover }, play) => send('tune', { id, url, uuid, play, name, cover }),
    days: () => invoke('days'), tally: (from, to) => invoke('past', { from, to }), sung: (q) => invoke('sung', { q }), listens: (from, to, skip) => invoke('listens', { from, to, skip }), forget: (id) => invoke('forget', { id }),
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
    small: (to) => invoke('small', { to }), clipboard: () => invoke('clipboard'), feel: (face, ms) => send('feel', { face, ms }), veil: (solid, through, glide) => invoke('veil', { solid, through, glide }), peek: (on, glide, id, file) => send('peek', { on, glide, id, file }), sit: (n, place, size, id, file, night, dry, glide) => send('sit', { n, place, size, id, file, night, dry, glide }), behind: (front) => send('behind', { front }), room: () => invoke('room'), swap: (plan) => invoke('swap', { plan }),
    mascots: () => invoke('mascots'), dropMascot: (id) => invoke('drop_mascot', { id }), mascot: (id, file) => convertFileSrc(`${data}\\mascots\\${id}\\${file}.webp`),
    async addMascot() { const path = await open({ title: 'Choose a mascot', filters: [{ name: 'Mascots', extensions: ['mascot'] }] }); return path ? invoke('add_mascot', { path }) : null },
    window(what) { const w = getCurrentWindow(); void (what === 'min' ? w.minimize() : what === 'max' ? w.toggleMaximize() : what === 'drag' ? w.startDragging() : w.close()) },
  }
}

export const backend: Backend = '__TAURI_INTERNALS__' in window ? await tauri() : 'phone' in document.documentElement.dataset ? (await import('./phone/far')).far() : (await import('./dev/pretend')).pretend()
