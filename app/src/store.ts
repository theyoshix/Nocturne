// Every setting there is, in one place: how it sounds (the engine's), how it behaves in Windows (the Rust side's), and the rest, which only
// this window needs. Anything that changes one goes through here, so whatever depends on it hears about it.
import { backend, type Audio, type Band, type Format, type Options } from './backend'
import type { Framed } from './luna/art'
import type { Part } from './crop'
import { tell } from './dom'
import { ten } from './eq'
import type { MapKind } from './galaxy'
import type { Form } from './journey'
import type { Frame } from './experiments/frames'
import type { DesignId } from './designs'
import type { SortKey } from './library'
import type { Luna } from './lunaris'
import type { SceneId } from './visual'
import type { Backdrop, Corners } from './theme'

export interface Preset { name: string; bands: Band[]; pre: number }
export interface Prefs {
  /** What clicking a song does, and how many clicks that takes. */
  click: 'play' | 'only' | 'next' | 'end'; taps: 1 | 2
  /** What to do with the last song when Nocturne opens. */
  start: 'pause' | 'play' | 'empty'
  shuffle: 'songs' | 'albums'; favor: 'none' | 'rated' | 'fresh'; spread: boolean
  /** What to add when the queue runs out. */
  dj: 'off' | 'like' | 'loved' | 'any'
  curve: 'ear' | 'line'; step: number; skip: number
  /** Words that don't count when sorting names. */
  ignore: string
  /** Presets of your own. */
  presets: Preset[]
  /** The equalizer: how far up and down it shows, whether bands stay at their pitch, whether what's playing is drawn behind it, the setting it's
   *  being compared with, and whether each device has one of its own. */
  eqSpan: 6 | 12 | 24; eqLock: boolean; eqLive: boolean; eqOther: { bands: Band[]; pre: number } | null; eqSlot: 'A' | 'B'
  eqEach: boolean; eqBy: Record<string, { on: boolean; bands: Band[]; pre: number }>
  /** Seconds the sound takes to reach you, for Bluetooth. Lyrics wait that long. */
  late: number
  lyricSize: number; lyricAlign: 'left' | 'middle'; lyricWords: boolean
  /** Podcasts: how fast, how far the skip buttons go, what comes after an episode, whether a heard one's file goes, and looking for new ones by itself. */
  podSpeed: number; podBack: number; podAhead: number; podAfter: 'stop' | 'next' | 'songs'; podTidy: boolean; podLook: boolean
  /** What's behind the panes, and the pictures of your own: all of them, the one that's chosen, and how it's shown. */
  scene: 'look' | Backdrop; walls: string[]; wall: string; wallBlur: number; wallDim: number; wallFit: 'fill' | 'fit'; wallAt: 'center' | 'top' | 'bottom' | 'left' | 'right'
  /** The part of each picture that shows, when it isn't all of it. */
  wallCrops: Record<string, Part>
  /** Colors you've picked lately. */
  inks: string[]
  /** The columns of song lists. None means whichever fit. */
  columns: SortKey[]
  /** What a song's and an album's menu looks like. See round.ts. */
  songMenu: 'list' | 'dial' | 'arc'
  /** Which map the Star map is, and the last journey's length and shape. */
  starMap: MapKind; tripLength: number; tripForm: Form; /** What happens once a journey with a clock is there. */ tripThen: 'stay' | 'stop'
  /** Outlines what the keyboard's on. */
  access: boolean
  zoom: number; rays: boolean; /** Looks that can drip do. */ drip: boolean; glide: 'windows' | 'on' | 'off'
  /** Corners other than the look's own. */
  corners: 'look' | Corners
  /** An experiment: see experiments/frames.ts. */
  frame: Frame; apart: boolean
  /** What Now playing's drawn as: see designs/. `plain` is as it comes. */
  design: DesignId
  /** How covers come out of the spines in Songs, or no spines. */
  spines: 'slide' | 'record' | 'off'
  /** Every pane has a version of its own for the look that's worn: see dress/. */
  dressed: boolean
  /** The playing cover lights the panes and the room, see theme/index.ts. */ coverLight: boolean
  /** The small window: which one, whether it goes see-through when left alone, after how long and how far, and whether the mouse goes through it. */
  tiny: 'slim' | 'mini'; fade: boolean; fadeAfter: number; fadeTo: number; through: boolean
  /** The line being sung in the slim one, and moving about by a pixel for OLED screens. */
  slimWords: boolean; creep: boolean
  /** Lunaris, peeking over the top of the slim one. */
  peek: boolean; pose: string
  /** Sitting on any window they're put on, how large, and on the sign in The Strip. */
  roams: boolean; sitSize: 0 | 1 | 2; stripSits: boolean
  /** What they wear while they sit. By itself it's socks, and bare feet at night. The Strip is always boots, because of the rain. */
  outfit: 'auto' | 'boots' | 'socks' | 'bare'
  /** And the rest of it, which only Lunaris has more of. In pajamas there are no boots, in The Strip either. */
  clothes: 'usual' | 'pajamas'
  /** What Lunaris sings in on the stage: a different one every time, always the same, or `off` to have her sit on the amp. */
  stageFit: 'auto' | 'star' | 'candy' | 'off'; /** What it was last time, in the Theater and in a pane. */ stageWore: { hall?: string; pane?: string }
  /** On a pane: whether, which one, and how far along its top edge. */
  perch: boolean; perchOn: string; perchAt: number
  /** Who else is out with them, or `-` for nobody. Theirs is a place of their own. */
  pal: string; palOn: string; palAt: number
  /** Who's in Lunaris's place, if anybody, and what things looked like before they came. */
  mascot: string; before: { look: string; scene: Prefs['scene']; hall?: SceneId }
  /** The Theater: what it shows, whether over the whole screen, and how much of the singing karaoke leaves in, out of a hundred. */
  hall: SceneId; /** Holograms shows covers as they are, and not as solids. */ hallFlat: boolean; vocals: number; /** It's been asked whether to download the model for karaoke. */ singer: boolean
  /** Lights brighter than white on HDR screens, and how much of what the screen can do. */
  hdr: boolean; hdrMost: number
  /** The visualizer: what its pane shows, the spectrum as a ring, the scope drawing left against right, and the cover's colors instead of the look's. */
  vis: SceneId; visRing: boolean; visStereo: boolean; visCover: boolean
  /** How far along the song is, on the taskbar button. */
  taskbar: boolean
  /** Lunaris: which model she uses, and what she may do. */
  luna: Luna
  /** Pictures of her, besides her own: all of them, the one that's chosen, and how each is framed. */
  arts: string[]; art: string; artCrops: Record<string, Framed>
  /** When she moves, if her picture can. */
  artMoves: 'talk' | 'always' | 'off'
  /** What songs were last converted to, how good, and where they went. */
  convert: { to: Format; kbps: number; folder: string }
  /** What each key does while Nocturne is in front. Empty means no key. */
  keys: Record<string, string>
}
export const PREFS: Prefs = {
  click: 'play', taps: 1, start: 'pause', shuffle: 'songs', favor: 'none', spread: true, dj: 'off', curve: 'ear', step: 5, skip: 10, ignore: 'the, a, an', presets: [],
  eqSpan: 12, eqLock: false, eqLive: true, eqOther: null, eqSlot: 'A', eqEach: false, eqBy: {}, scene: 'look', walls: [], wall: '', wallBlur: 0, wallDim: 30, wallFit: 'fill', wallAt: 'center', wallCrops: {}, inks: [],
  podSpeed: 1, podBack: 15, podAhead: 30, podAfter: 'stop', podTidy: false, podLook: false,
  stageFit: 'auto', stageWore: {}, late: 0, lyricSize: 19, lyricAlign: 'left', lyricWords: true, columns: [], access: false, songMenu: 'list', starMap: 'systems', tripLength: 60, tripForm: 'straight', tripThen: 'stay', zoom: 1, rays: true, drip: true, glide: 'on', corners: 'look', frame: 'off', apart: false, design: 'plain', dressed: false, spines: 'slide', coverLight: true, tiny: 'slim', fade: true, fadeAfter: 4, fadeTo: 0.45, through: false, slimWords: true, creep: false, peek: false, pose: '', roams: false, sitSize: 1, stripSits: true, outfit: 'auto', clothes: 'usual', perch: false, perchOn: 'play', perchAt: 0.58, pal: '-', palOn: 'play', palAt: 0.36, mascot: '', before: { look: 'hologram', scene: 'look' }, hall: 'cover', hallFlat: false, vocals: 0, singer: false, hdr: true, hdrMost: 0.7, vis: 'spectrum', visRing: false, visStereo: false, visCover: false, taskbar: true, keys: {},
  luna: { from: 'here', here: '', other: '', way: 'openai', models: {}, can: { search: 'on', lists: 'ask', queue: 'ask', play: 'ask', app: 'on' }, review: true, remember: false, chat: 'chatty' },
  arts: [], art: '', artCrops: {}, artMoves: 'talk', convert: { to: 'flac', kbps: 256, folder: '' },
}
export const AUDIO: Audio = {
  device: null, mode: 'shared', timing: 'event', buffer_ms: 100, rate: null, level: 'off', preamp: 0, no_clip: true, unknown: -6, between: 'straight', cross: 5, mix: 'auto', hand: false, gap: 2, cross_skip: false, cross_album: false, trim: false, fade_ms: 150,
  eq_on: false, bands: [], eq_pre: 0, eq_room: true, balance: 0, mono: false, feed: 0, radio: 2,
}
export const OPTIONS: Options = { count_part: 0.5, count_secs: 240, look: true, watch: true, study: true, duck: true, duck_to: 0.35, talk: {}, short: 0, copies: true, tray: false, rest: true, close: 'go', min: 'go', boot: false, quiet: false, media: true, history: true, phone: false, phone_port: 4774, follow: true, videos: false, skip: {}, tell: false, keys: {} }

export const store = { audio: AUDIO, options: OPTIONS, prefs: PREFS, /** Shortcuts that another program already has. */ taken: [] as string[] }
export type Kind = 'audio' | 'options' | 'prefs'
/** Called with what changed: a kind of setting, and which one. */
export const changed = new Set<(kind: Kind, k: string) => void>()
const say = (kind: Kind, v: object) => { for (const k of Object.keys(v)) for (const f of changed) f(kind, k) }

/** Changes how it sounds. `keep` is false while something's still being dragged. */
export function setAudio(v: Partial<Audio>, keep = true) {
  // Another device, with an equalizer setting of its own.
  if (store.prefs.eqEach && v.device !== undefined && v.device !== store.audio.device) {
    const a = store.audio, own = store.prefs.eqBy[v.device ?? '']
    setPrefs({ eqBy: { ...store.prefs.eqBy, [a.device ?? '']: { on: a.eq_on, bands: a.bands, pre: a.eq_pre } } })
    if (own) v = { ...v, eq_on: own.on, bands: own.bands, eq_pre: own.pre }
  }
  store.audio = { ...store.audio, ...v }; backend.audio(store.audio, keep); say('audio', v)
}
export function setPrefs(v: Partial<Prefs>, keep = true) { store.prefs = { ...store.prefs, ...v }; if (keep) backend.save('prefs', JSON.stringify(store.prefs)); say('prefs', v) }
export async function setOptions(v: Partial<Options>, keep = true) {
  const was = store.options
  store.options = { ...was, ...v }
  say('options', v)
  if (!keep) return
  try { store.taken = await backend.options(store.options); say('options', { keys: 0 }) } catch (e) { store.options = was; say('options', v); tell(`Couldn’t change that: ${e}.`) }
}
export function load(audio: Audio, options: Options, prefs: Partial<Prefs> & { favour?: Prefs['favor']; move?: string; backdrop?: boolean }) {
  // Two settings had other names once.
  if (prefs.favour && !prefs.favor) prefs.favor = prefs.favour
  if (prefs.move === 'off' && !prefs.glide) prefs.glide = 'off'
  if (prefs.backdrop === false && !prefs.scene) prefs.scene = 'plain'
  // Four designs of Now playing didn't stay.
  if (['kit', 'lights', 'table', 'sketch'].includes(prefs.design ?? '')) prefs.design = 'rainy'
  // Her picture ended at the hips once.
  if (prefs.artCrops?.['']) { const { '': was, ...rest } = prefs.artCrops, all = was.body.w > 0.998 && was.body.h > 0.998, on = ({ x, y, w, h }: Part): Part => ({ x: (10 + x * 640) / 635, y: Math.max(0, (y * 710 - 10) / 1490), w: Math.min(1, (w * 640) / 635), h: (h * 710) / 1490 }); prefs.artCrops = { ...rest, her: { body: all ? was.body : on(was.body), face: on(was.face) } } }
  // Presets had ten bands once.
  if (prefs.presets) prefs.presets = prefs.presets.map((p) => { const eq = (p as { eq?: number[] }).eq; return p.bands ? p : { name: p.name, ...ten(eq ?? [], p.pre) } })
  store.audio = { ...AUDIO, ...audio }; store.options = { ...OPTIONS, ...options }
  store.prefs = { ...PREFS, ...Object.fromEntries(Object.entries(prefs).filter(([k]) => k in PREFS)) }
  // Kept from before there was as much to choose.
  store.prefs.luna = { ...PREFS.luna, ...store.prefs.luna, can: { ...PREFS.luna.can, ...store.prefs.luna.can } }
}

const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** Whether things should glide and fade, or just be there. */
export const moves = () => (store.prefs.glide === 'windows' ? !calm.matches : store.prefs.glide === 'on')
