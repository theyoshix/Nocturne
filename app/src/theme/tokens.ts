// Every color in Nocturne has a name, and this is the list. Nothing outside src/theme may write a color down: styles say
// `var(--accent)` and drawings say `ink('accent')`. `npm run check` fails if one slips through.
//
// KEY colors are the few a look has to choose. PARTS are everything else: each starts out worked out from the key colors, so changing
// one key color carries through, and any of them can still be set on its own.

const mix = (a: string, percent: number, b = 'transparent') => `color-mix(in srgb, ${a} ${percent}%, ${b})`
const accent = 'var(--accent)', deep = 'var(--accent-deep)', text = 'var(--text)', back = 'var(--back)', spark = 'var(--spark)'

export const KEYS = {
  back: 'Background',
  panel: 'Panes',
  head: 'Pane titles',
  sunk: 'Insets',
  text: 'Text',
  dim: 'Secondary text',
  accent: 'Main color',
  'accent-deep': 'Main color, dark',
  'on-accent': 'Text on the main color',
  spark: 'Now playing',
  edge: 'Pane edges',
  rule: 'Thin lines',
} as const

/** name: [what it is, how it's worked out, where it belongs] */
export const PARTS = {
  'on-head': ['Text in pane titles', text, 'Panes'],
  'head-stripe': ['Stripes in pane titles', 'transparent', 'Panes'],
  'sheen-a': ['Sheen, top corner', mix(accent, 12), 'Panes'],
  'sheen-b': ['Sheen, bottom corner', mix(deep, 10), 'Panes'],
  glow: ['Glow around panes', mix(deep, 70), 'Panes'],
  held: ['Pane being moved', text, 'Panes'],
  drop: ['Drop target', text, 'Panes'],
  'on-drop': ['Text on drop target', back, 'Panes'],

  hover: ['Hover', mix(accent, 17), 'Lists and buttons'],
  'hover-strong': ['Hover, small items', mix(accent, 30), 'Lists and buttons'],
  'hover-edge': ['Hover edge', text, 'Lists and buttons'],
  focus: ['Keyboard focus', text, 'Lists and buttons'],
  'selected-a': ['Selected row, left', mix(accent, 45, text), 'Lists and buttons'],
  'selected-b': ['Selected row, right', accent, 'Lists and buttons'],
  'on-selected': ['Text on selected row', 'var(--on-accent)', 'Lists and buttons'],
  line: ['Stronger lines', mix(accent, 42), 'Lists and buttons'],
  amount: ['Amount bars', deep, 'Lists and buttons'],
  button: ['Buttons', 'var(--panel)', 'Lists and buttons'],
  'button-edge': ['Button edges', mix(accent, 50), 'Lists and buttons'],
  scroll: ['Scroll bars', mix(accent, 45), 'Lists and buttons'],
  star: ['Stars', accent, 'Lists and buttons'],
  'star-off': ['Empty stars', mix(accent, 26), 'Lists and buttons'],
  love: ['Hearts', 'var(--star)', 'Lists and buttons'],
  menu: ['Menus', mix(back, 45, 'var(--head)'), 'Lists and buttons'],
  bar: ['Title bar', 'transparent', 'Lists and buttons'],
  'bar-edge': ['Title bar edge', 'transparent', 'Lists and buttons'],
  shade: ['Dimming', mix(back, 74), 'Lists and buttons'],
  warn: ['Errors', spark, 'Lists and buttons'],
  'on-warn': ['Text on errors', back, 'Lists and buttons'],

  settings: ['Background', 'var(--menu)', 'Settings'],
  rail: ['Sidebar', mix(deep, 16, 'var(--menu)'), 'Settings'],
  card: ['Cards', mix(accent, 7, 'var(--menu)'), 'Settings'],
  'card-edge': ['Card edges', mix(accent, 26), 'Settings'],
  slot: ['Controls, off', mix(accent, 22, 'var(--sunk)'), 'Settings'],
  filled: ['Controls, on', accent, 'Settings'],
  knob: ['Knobs', text, 'Settings'],
  'knob-on': ['Knobs, on', 'var(--on-accent)', 'Settings'],
  curve: ['Equalizer line', accent, 'Settings'],
  'curve-fill': ['Equalizer fill', mix(deep, 38), 'Settings'],
  'curve-grid': ['Equalizer grid', mix(accent, 17), 'Settings'],
  spectrum: ['Equalizer, live sound', mix(accent, 24), 'Settings'],
  'fade-old': ['Crossfade, outgoing', mix(accent, 46), 'Settings'],
  'qr-ink': ['Pairing code', '#10131c', 'Settings'],
  'qr-paper': ['Pairing code, background', '#ffffff', 'Settings'],
  'fade-new': ['Crossfade, incoming', accent, 'Settings'],

  lyric: ['Lyrics, other lines', 'var(--dim)', 'Lyrics'],
  'lyric-next': ['Upcoming words', mix(text, 62), 'Lyrics'],
  'lyric-now': ['Current word', accent, 'Lyrics'],
  'lyric-sung': ['Sung words', text, 'Lyrics'],

  lunaris: ['Lunaris', '#ff5f7e', 'Lunaris'],
  'lunaris-says': ['Her messages', mix('var(--lunaris)', 13, 'var(--sunk)'), 'Lunaris'],
  'you-say': ['Your messages', mix(accent, 20, 'var(--sunk)'), 'Lunaris'],

  stage: ['Darkness', back, 'Theater'],
  'stage-shade': ['Behind karaoke', mix('var(--stage)', 66), 'Theater'],
  'stage-text': ['Text', text, 'Theater'],
  'stage-dim': ['Secondary text', mix('var(--stage-text)', 62), 'Theater'],
  'stage-lit': ['Word being sung', accent, 'Theater'],
  'stage-glow': ['Glow', mix('var(--stage-lit)', 62), 'Theater'],
  'stage-line': ['Thin lines', mix('var(--stage-text)', 24), 'Theater'],

  'strip-air': ['Sky', '#153037', 'The Strip'],
  'strip-low': ['Haze over the street', '#225f63', 'The Strip'],
  'strip-lamp': ['Warm windows', '#ffc78d', 'The Strip'],
  'strip-lamp-cool': ['Cool windows', '#b1dcff', 'The Strip'],
  'strip-red': ['Red lights', '#ff5a41', 'The Strip'],
  'strip-white': ['Headlights', '#fff3e0', 'The Strip'],

  'holo-air': ['Air, above', '#0a1226', 'Holograms'],
  'holo-low': ['Air, below', '#182f54', 'Holograms'],
  'holo-ray': ['Light', '#8ce0ff', 'Holograms'],

  'wave-played': ['Waveform, played', text, 'Visuals'],
  'wave-left': ['Waveform, remaining', mix(accent, 48), 'Visuals'],
  'wave-head': ['Playhead', spark, 'Visuals'],
  'vis-low': ['Visualizer, quiet', deep, 'Visuals'],
  'vis-high': ['Visualizer, loud', 'var(--stage-lit)', 'Visuals'],
  'vis-peak': ['Visualizer, peaks', 'var(--stage-text)', 'Visuals'],
  'vis-beam': ['Visualizer, beam', 'var(--stage-lit)', 'Visuals'],
  hill: ['Ridge, hills', mix(deep, 30, back), 'Visuals'],
  'hill-foot': ['Ridge, foot of the hills', back, 'Visuals'],
  'hill-line': ['Ridge, outlines', mix(accent, 75), 'Visuals'],
  'hill-now': ['Ridge, playing', accent, 'Visuals'],
  'hill-now-line': ['Ridge, playing outline', text, 'Visuals'],
  beam: ['Cascade beams, near', mix(accent, 75), 'Visuals'],
  'beam-end': ['Cascade beams, far', mix(accent, 11), 'Visuals'],
  moon: ['History, moons', mix(text, 84, accent), 'Visuals'],
  'moon-dark': ['History, dark side', mix(accent, 17), 'Visuals'],
  'moon-glow': ['History, full moon glow', mix('var(--moon)', 60), 'Visuals'],
  hour: ['History, hours', accent, 'Visuals'],
  'hour-off': ['History, quiet hours', mix(accent, 13), 'Visuals'],
  'chart-line': ['Tempo line', text, 'Visuals'],
  'chart-fill': ['Tempo fill', mix(accent, 25), 'Visuals'],
  'chart-grid': ['Tempo grid', mix(accent, 20), 'Visuals'],
  block: ['Tonight, songs', mix(deep, 32, back), 'Visuals'],
  'block-now': ['Tonight, playing', mix(deep, 68, back), 'Visuals'],
  'block-edge': ['Tonight, song edges', accent, 'Visuals'],
  'block-now-edge': ['Tonight, playing edge', text, 'Visuals'],
  lane: ['Tonight, lanes', mix(accent, 8), 'Visuals'],
  board: ['Departures rows', 'var(--sunk)', 'Visuals'],

  'slime-a': ['Top', accent, 'Slime'],
  'slime-mid': ['Middle', mix(accent, 50, deep), 'Slime'],
  'slime-b': ['Tips', deep, 'Slime'],
  'slime-rim': ['Outline', mix(accent, 45, 'var(--slime-shine)'), 'Slime'],
  'slime-shine': ['Glints', text, 'Slime'],

  'room-dark': ['Room, shadows', mix(back, 80, deep), 'Background'],
  'room-wall': ['Room, walls', mix(back, 62, deep), 'Background'],
  'room-sky': ['Room, top of the windows', mix(back, 55, deep), 'Background'],
  'room-dusk': ['Room, bottom of the windows', mix(accent, 72, back), 'Background'],
  'room-floor': ['Room, floor', mix(deep, 42, back), 'Background'],
  'haze-a': ['Colored haze, left', mix(accent, 40), 'Background'],
  'haze-b': ['Colored haze, right', mix(deep, 50), 'Background'],
  words: ['Big words', mix(accent, 55), 'Background'],
  ray: ['Light beams', mix(accent, 20), 'Background'],
  'ray-end': ['Light beams, far end', mix(deep, 3), 'Background'],
  ring: ['Light rings', accent, 'Background'],
  lamp: ['Room lights, main', accent, 'Background'],
  'lamp-low': ['Room lights, others', 'var(--accent-deep)', 'Background'],

  wheel: ['Wheel', mix(back, 95), 'Wheel'],
  'wheel-edge': ['Wheel edges', mix(text, 26), 'Wheel'],

  dusk: ['Window glass, top', '#0e0f20e2', 'Materials'],
  'dusk-low': ['Window glass, bottom', '#1a1222d4', 'Materials'],
  house: ['Houses', '#110e1d', 'Materials'],
  lit: ['Lit windows', '#ffcf8f', 'Materials'],
  lens: ['Instrument glass', '#07142a', 'Materials'],
  visor: ['Visor glass', '#0a0e26', 'Materials'],
  port: ['Porthole glass', '#08201f', 'Materials'],
  brass: ['Brass', '#c4a05c', 'Materials'],
  'brass-light': ['Brass, polished', '#f6e3b0', 'Materials'],
  'brass-dark': ['Brass, in the dark', '#241b0c', 'Materials'],
} satisfies Record<string, [name: string, from: string, group: string]>

export type Key = keyof typeof KEYS
export type Part = keyof typeof PARTS
export type Token = Key | Part
export const TOKENS = [...Object.keys(KEYS), ...Object.keys(PARTS)] as Token[]

/** What can be behind the panes. Looks have one of the first four. */
export type Backdrop = 'room' | 'words' | 'haze' | 'plain' | 'cover' | 'picture' | 'dome' | 'lofi' | 'orbit' | 'deep'
/** What isn't a color but still belongs to a look. */
export interface Shape {
  /** Pane corners, clockwise from the top left. */
  corner: string
  /** How each corner is cut: one word for all four, or one for each. */
  cut: string
  /** A line all the way round, or only the corners. */
  frame?: 'brackets'
  /** Edge thickness. */
  edge: string
  /** Corners of buttons and menus. */
  small: string
  smallCut: string
  /** Big headings and pane titles. */
  display: string
  backdrop: Backdrop
  rays: boolean
  /** Moves a hair every few minutes, so nothing burns into an OLED screen. */
  drift?: boolean
  /** Slime hangs off it: see src/slime. */
  drip?: boolean
  /** Its own picture for behind the panes. */
  wall?: string
}

/** Corners any look can wear instead of its own. */
export const CORNERS = {
  round: { corner: '14px', cut: 'round', small: '8px', smallCut: 'round' },
  soft: { corner: '30px', cut: 'squircle', small: '14px', smallCut: 'squircle' },
  chamfer: { corner: '16px', cut: 'bevel', small: '9px', smallCut: 'bevel' },
  notch: { corner: '12px', cut: 'notch', small: '5px', smallCut: 'notch' },
  scoop: { corner: '18px', cut: 'scoop', small: '8px', smallCut: 'scoop' },
  ticket: { corner: '0 18px 0 18px', cut: 'round scoop round scoop', small: '0 10px', smallCut: 'round scoop' },
  brackets: { corner: '0px', cut: 'round', small: '4px', smallCut: 'notch', frame: 'brackets' },
} as const satisfies Record<string, Partial<Shape>>
export type Corners = keyof typeof CORNERS
