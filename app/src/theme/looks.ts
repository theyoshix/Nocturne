// The looks. A look has to choose every key color; it only mentions a part when the worked-out color isn't the one it wants.
// `var(--album-a)` and `var(--album-b)` are the playing cover's own colors, already adjusted to be readable on this look's panes.
import { CORNERS, KEYS, PARTS, type Key, type Part, type Shape } from './tokens'

export interface Look {
  name: string
  /** Light text on dark, or dark on light. Decides which way album colors are adjusted. */
  dark: boolean
  key: Record<Key, string>
  part?: Partial<Record<Part, string>>
  shape: Shape
}

const plain: Shape = { corner: '9px', cut: 'round', edge: '1.5px', small: '6px', smallCut: 'round', display: "'Saira Semi Condensed'", backdrop: 'room', rays: true }

/** Hologram as it first was, with an empty room and panes that are nearly solid. Nobody can pick it, but looks that come with a mascot get what
 *  they don't choose from here, and it's a good one to start a new look from. */
const FIRST: Look = {
  name: 'First Hologram', dark: true, shape: plain,
  key: { back: '#03080d', panel: '#061c29e0', head: '#0d3a50', sunk: '#04141ed9', text: '#eafbff', dim: '#b3d2df', accent: '#8fe6ff', 'accent-deep': '#43c6ee', 'on-accent': '#062230', spark: '#ff9a5c', edge: '#bfeeffc0', rule: '#8fe6ff2b' },
  part: { hill: '#0c3a51', 'hill-foot': '#071a26', menu: '#061722', 'room-dark': '#07141f', 'room-wall': '#15506c', 'room-sky': '#12405c', 'room-dusk': '#7dbcd0', 'room-floor': '#2a647c' },
}

export const LOOKS = {
  // Its room has lamps that take the colors of the cover: see src/dome.ts. The panes let it through.
  hologram: {
    name: 'Hologram', dark: true, shape: { ...plain, backdrop: 'dome' },
    key: { back: '#03080d', panel: '#061722b8', head: '#0d3a50d0', sunk: '#04141ed9', text: '#eafbff', dim: '#b3d2df', accent: '#8fe6ff', 'accent-deep': '#43c6ee', 'on-accent': '#062230', spark: '#ff9a5c', edge: '#bfeeffc0', rule: '#8fe6ff2b' },
    part: { hill: '#0c3a51', 'hill-foot': '#071a26', menu: '#061722', 'room-dark': '#07141f', 'room-wall': '#15506c', 'room-sky': '#12405c', 'room-dusk': '#7dbcd0', 'room-floor': '#2a647c' },
  },
  // Lunaris at her desk on a rainy evening: dark plum and wood, with the red of her curtains. The light strips and the desk lamp follow the cover.
  // Without Cover light they're blue and warm, as they were painted.
  lofi: {
    name: 'LoFi', dark: true, shape: { ...plain, corner: '22px', cut: 'squircle', edge: '2px', small: '10px', smallCut: 'squircle', backdrop: 'lofi', rays: false },
    key: { back: '#110a0e', panel: '#1c1117cc', head: '#4a2a24dc', sunk: '#10080cd9', text: '#fff4e8', dim: '#dcc5b8', accent: '#ff9c8c', 'accent-deep': '#c9574f', 'on-accent': '#2b0c0b', spark: '#ffc56e', edge: '#d99a7cb0', rule: '#ffb79c26' },
    part: { menu: '#1e1218', 'strip-air': '#1c1a2e', 'strip-low': '#5a3040', 'holo-air': '#120b14', 'holo-low': '#3a1f2a', 'holo-ray': '#ffc9a0', 'selected-a': '#ffc0a8', hill: '#4a2329', 'hill-foot': '#160c11', 'room-dark': '#160d12', 'room-wall': '#4a2c2c', 'room-sky': '#2b2a44', 'room-dusk': '#c98a7c', 'room-floor': '#6b4030', lamp: '#6db9ff', 'lamp-low': '#ffc070' },
  },
  // An observation deck above a planet. The nebula, the aurora and the projector take the cover's main color, and the light strips the other.
  orbit: {
    name: 'Orbit', dark: true, shape: { ...plain, corner: '26px 8px', small: '12px 4px', backdrop: 'orbit' },
    key: { back: '#04060f', panel: '#0b1026ae', head: '#232a55d0', sunk: '#060918d9', text: '#f0f2ff', dim: '#ccd2ee', accent: '#b9bcff', 'accent-deep': '#7f74f2', 'on-accent': '#0e0c30', spark: '#ffd98a', edge: '#c6caffb0', rule: '#b9bcff2b' },
    part: { menu: '#0a0e20', 'strip-air': '#0d1230', 'strip-low': '#3a2f6e', 'holo-air': '#05071a', 'holo-low': '#1b1d4a', 'holo-ray': '#c9ccff', hill: '#262c66', 'hill-foot': '#090c20', 'room-dark': '#080b1a', 'room-wall': '#2c3266', 'room-sky': '#1a2050', 'room-dusk': '#8f95d8', 'room-floor': '#3d4478', lamp: '#a184ff', 'lamp-low': '#6fdcff' },
  },
  // An art deco lounge at the bottom of the sea, in brass and dark green. The water takes the cover's main color, and the jukebox and the wall
  // lamps the other. Without Cover light it's day up there.
  deep: {
    name: 'Deep Station', dark: true, shape: { ...plain, ...CORNERS.scoop, edge: '2px', display: 'Limelight', backdrop: 'deep', rays: false },
    key: { back: '#03100f', panel: '#0a1b1bae', head: '#1c3b37dc', sunk: '#04110fd9', text: '#f6f5e8', dim: '#d0dbcc', accent: '#ead494', 'accent-deep': '#38a598', 'on-accent': '#1f1805', spark: '#ff9f8a', edge: '#cdb675b0', rule: '#ead49426' },
    part: { menu: '#081817', 'strip-air': '#0c2a2c', 'strip-low': '#1f5a55', 'holo-air': '#041110', 'holo-low': '#12393a', 'holo-ray': '#f0dfae', hill: '#17443f', 'hill-foot': '#061413', 'room-dark': '#07181a', 'room-wall': '#1f4a47', 'room-sky': '#12383f', 'room-dusk': '#8fc4b8', 'room-floor': '#3a5a50', lamp: '#4fd8cc', 'lamp-low': '#ffdc9a' },
  },
  night: {
    name: 'Night OS', dark: true, shape: { corner: '4px 20px', cut: 'bevel', edge: '3px', small: '9px', smallCut: 'bevel', display: 'Tektur', backdrop: 'words', rays: false },
    key: { back: '#06040d', panel: '#07070cf5', head: 'var(--album-a)', sunk: '#000000', text: '#ffffff', dim: '#c9c7d6', accent: 'var(--album-a)', 'accent-deep': 'var(--album-a)', 'on-accent': '#000000', spark: '#ffffff', edge: 'var(--album-a)', rule: '#ffffff24' },
    part: { 'strip-air': '#251c3e', 'strip-low': '#532d6c', 'holo-air': '#0c0a1f', 'holo-low': '#2a1c4e', 'holo-ray': '#a9b8ff', 'on-head': '#000000', 'head-stripe': '#000000b0', 'sheen-a': 'transparent', 'sheen-b': 'transparent', glow: 'transparent', 'selected-a': 'var(--accent)', bar: '#000000', 'bar-edge': 'var(--accent)', menu: '#07070c', 'haze-b': 'color-mix(in srgb, var(--album-b) 55%, transparent)', block: '#15131f' },
  },
  terminals: {
    name: 'Terminals', dark: true, shape: { corner: '16px', cut: 'bevel', edge: '1.3px', small: '9px', smallCut: 'bevel', display: "'Saira Semi Condensed'", backdrop: 'haze', rays: false },
    key: { back: '#161a19', panel: '#101312ee', head: '#1b1e1b', sunk: '#0a0c0bd9', text: '#fffaf0', dim: '#cbbfa9', accent: '#e2d8c4', 'accent-deep': '#b9ae98', 'on-accent': '#14120d', spark: '#ffb347', edge: '#f6ecd9c8', rule: '#f6ecd924' },
    part: { 'strip-air': '#34211c', 'strip-low': '#7b4a25', 'holo-air': '#120d0a', 'holo-low': '#33241a', 'holo-ray': '#ffd9a0', glow: 'transparent', 'sheen-a': '#f6ecd912', 'sheen-b': 'transparent', 'selected-a': '#6a4a17', 'selected-b': '#3b2e18', 'on-selected': '#ffe9c4', menu: '#141614', hill: '#39362e', 'hill-foot': '#12130f', 'haze-a': '#6b4a28c0', 'haze-b': '#2f5f69d0' },
  },
  // For OLED screens, where black is off: nothing's lit but the words, the covers and thin lines, and only the corners of a pane are drawn.
  blackout: {
    name: 'Blackout', dark: true, shape: { ...CORNERS.brackets, edge: '2px', display: 'Tektur', backdrop: 'plain', rays: false, drift: true },
    key: { back: '#000000', panel: '#000000', head: '#000000', sunk: '#0a0a0e', text: '#e6e3ee', dim: '#a5a0b6', accent: '#c3a1ff', 'accent-deep': '#ff4d9d', 'on-accent': '#000000', spark: '#ff9152', edge: '#c3a1ff', rule: '#ffffff1f' },
    part: { 'strip-air': '#090a0d', 'strip-low': '#0f1217', 'holo-air': '#000000', 'holo-low': '#050609', 'holo-ray': '#c3a1ff', 'on-head': '#c3a1ff', 'sheen-a': 'transparent', 'sheen-b': 'transparent', glow: 'transparent', 'haze-a': 'transparent', 'haze-b': 'transparent', button: '#000000', menu: '#07070a', 'selected-a': '#331a5c', 'selected-b': '#160b28', 'on-selected': '#ffffff', shade: '#000000d9', hill: '#1c0f31', 'hill-foot': '#000000', 'hill-line': '#c3a1ffb0', 'hill-now': '#ff4d9d', block: '#0f0819', 'block-now': '#331a5c', 'wave-played': '#ff4d9d', 'wave-left': '#c3a1ff52', 'lyric-now': '#ff4d9d', love: '#ff4d9d', wheel: '#000000f2' },
  },
  daylight: {
    name: 'Daylight', dark: false, shape: plain,
    key: { back: '#cfe4ee', panel: '#f6fcffe8', head: '#d3edf8', sunk: '#e2f2f9d9', text: '#06212e', dim: '#3d5d6c', accent: '#0a6f96', 'accent-deep': '#1c9cc9', 'on-accent': '#ffffff', spark: '#d2521a', edge: '#4fa9c9', rule: '#0a6f9630' },
    part: { stage: '#08202c', 'stage-text': '#f4fcff', 'stage-lit': '#7fdcff', lunaris: '#b3264a', 'selected-a': '#0a6f96', 'selected-b': '#1583ad', menu: '#f3fbff', shade: '#9fc3d3c0', wheel: '#f6fcfff5', 'on-warn': '#ffffff', hill: '#a9d8ea', 'hill-foot': '#e9f6fb', 'hill-line': '#0a6f96a0', 'wave-left': '#0a6f9666', block: '#c8e7f3', 'block-now': '#8fd0e8', 'room-dark': '#a9c9d8', 'room-wall': '#c5dfea', 'room-sky': '#e9f7fd', 'room-dusk': '#ffffff', 'room-floor': '#b4d3e0', ray: '#ffffff70', 'ray-end': '#ffffff10', ring: '#ffffff', moon: '#0a6f96', 'moon-dark': '#0a6f9626', 'moon-glow': '#1c9cc9a0' },
  },
} satisfies Record<string, Look>

export type LookId = keyof typeof LOOKS
/** Those that come with Nocturne. Others are added by a mascot. */
export const OURS = new Set<string>(Object.keys(LOOKS))

/** A mascot's look. Colors are plain ones, and it goes without any it doesn't choose: those come from the first Hologram or Daylight. */
export function addLook(id: string, l: { dark?: boolean; corners?: string; picture?: boolean | string; drip?: boolean; oled?: boolean; colors?: Record<string, string> }, name: string, wall?: string) {
  const dark = l.dark !== false, from: Look = dark ? FIRST : LOOKS.daylight, own = Object.fromEntries(Object.entries(l.colors ?? {}).filter(([, v]) => /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)))
  const pick = (names: object) => Object.fromEntries(Object.entries(own).filter(([k]) => k in names))
  ;(LOOKS as Record<string, Look>)[id] = { name, dark, key: { ...from.key, ...pick(KEYS) }, part: pick(PARTS), shape: { ...plain, ...(CORNERS[l.corners as keyof typeof CORNERS] ?? {}), backdrop: l.picture ? 'picture' : 'haze', rays: false, drip: l.drip === true, drift: l.oled === true, wall } }
}
