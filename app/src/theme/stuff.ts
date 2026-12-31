// What a pane can be made of, in the looks whose panes have versions of their own (see src/dress). A material says what the
// main colors are there, and the rest is worked out from those again.
import { changes, current } from './index'
import { KEYS, PARTS, type Part, type Token } from './tokens'

const mix = (a: string, percent: number, b = 'transparent') => `color-mix(in srgb, ${a} ${percent}%, ${b})`
const lamp = 'var(--lamp)', low = 'var(--lamp-low)', lit = 'var(--lit)', lens = 'var(--lens)', visor = 'var(--visor)', port = 'var(--port)', brass = 'var(--brass)', shiny = 'var(--brass-light)', shade = 'var(--brass-dark)', black = '#000', white = '#fff'

const STUFF = {
  glass: { back: lens, panel: mix(lens, 70), head: lens, sunk: mix(lens, 62), edge: mix(lamp, 62), rule: mix(lamp, 17), hill: mix(low, 20, lens), 'hill-foot': mix(lens, 80), block: mix(low, 24, lens), 'block-now': mix(lamp, 34, lens), board: mix(lens, 45), shade: mix(black, 62) },
  window: {
    back: 'var(--house)', panel: 'var(--dusk)', head: 'var(--house)', sunk: mix(black, 34), accent: lit, 'accent-deep': mix(lit, 62, 'var(--house)'), 'on-accent': 'var(--house)', spark: lit, edge: mix(lamp, 40), rule: mix(white, 10), line: mix(white, 20), 'button-edge': mix(white, 26), menu: mix('var(--house)', 88, white), shade: mix(black, 62),
    'selected-a': mix(lit, 36), 'selected-b': mix(lit, 9), 'on-selected': 'var(--text)', amount: lit, hill: 'var(--house)', 'hill-foot': 'var(--house)', 'hill-line': mix(lamp, 62, 'var(--house)'), moon: mix(lit, 62, white), 'moon-dark': mix(white, 9), block: mix('var(--house)', 82, white), 'block-now': mix(lit, 32, 'var(--house)'), 'block-edge': mix(lamp, 46, 'var(--house)'), 'block-now-edge': lit, lane: mix(white, 4), board: mix(black, 30), scroll: mix(lit, 45),
  },
  visor: { back: visor, panel: mix(visor, 72), head: visor, sunk: mix(black, 34), edge: mix(lamp, 62), rule: mix(lamp, 13), line: mix(lamp, 34), 'selected-a': mix(lamp, 42), 'selected-b': mix(lamp, 6), 'on-selected': 'var(--text)', 'wave-played': mix(lamp, 72, white), 'wave-left': mix('var(--dim)', 38), 'wave-head': white, hill: mix(low, 20, visor), 'hill-foot': mix(visor, 80), block: mix(low, 24, visor), 'block-now': mix(lamp, 38, visor), board: mix(visor, 50), shade: mix(black, 62) },
  port: {
    back: port, panel: mix(port, 74), head: port, sunk: mix(black, 36), accent: shiny, 'accent-deep': brass, 'on-accent': shade, spark: shiny, edge: mix(brass, 72), rule: mix(brass, 20), line: mix(brass, 46), 'button-edge': mix(brass, 80), menu: mix(port, 90, black), shade: mix(black, 62), 'selected-a': shiny, 'selected-b': brass, 'on-selected': shade, amount: brass, scroll: mix(brass, 60),
    'wave-played': mix(lamp, 80, white), 'wave-left': mix('var(--dim)', 34), 'wave-head': shiny, hill: mix(lamp, 22, port), 'hill-foot': mix(port, 80), 'hill-line': mix(lamp, 74, white), 'lyric-now': shiny, block: mix(low, 18, port), 'block-now': mix(brass, 52, port), 'block-edge': mix(brass, 70), 'block-now-edge': shiny, board: mix(black, 32),
  },
} satisfies Record<string, Partial<Record<Token, string>>>
export type Stuff = keyof typeof STUFF

const AGAIN = ['Panes', 'Lists and buttons', 'Lyrics', 'Visuals']
/** Styles that give everything in a pane the colors of what it's made of. */
export function stuffStyles(): string {
  const mine = changes()[current()] ?? {}
  return (Object.entries(STUFF) as [Stuff, Partial<Record<Token, string>>][]).map(([k, own]) => {
    const set = [...Object.keys(KEYS).filter((t) => own[t as Token]), ...Object.keys(PARTS).filter((t) => own[t as Token] || (AGAIN.includes(PARTS[t as Part][2]) && !mine[t as Token]))]
    return `[data-stuff=${k}] { ${set.map((t) => `--${t}: ${own[t as Token] ?? PARTS[t as Part][1]};`).join(' ')} color: var(--text); }`
  }).join('\n')
}
