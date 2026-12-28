// Fails if a color is written down anywhere but src/theme, if a style uses a color that doesn't exist, or if a token isn't used.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const files = readdirSync('src', { recursive: true }).map((f) => join('src', f)).filter((f) => /\.(ts|css|html)$/.test(f)).concat('index.html', 'phone.html').map((f) => f.replaceAll('\\', '/'))
const NAMES = 'aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|dark\\w+|deeppink|deepskyblue|dimgr[ae]y|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gr[ae]y|green|greenyellow|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lawngreen|light(?:blue|coral|cyan|green|gr[ae]y|pink|salmon|yellow)|lime|limegreen|linen|magenta|maroon|midnightblue|moccasin|navy|olive|orange|orangered|orchid|peru|pink|plum|purple|rebeccapurple|red|rosybrown|royalblue|salmon|seagreen|sienna|silver|skyblue|slateblue|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|yellow|yellowgreen'
const literal = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklab|oklch|lab|lch)\(/gi, named = new RegExp(`(?<![\\w-])(?:${NAMES})(?![\\w-(])`, 'gi')
const tokens = readFileSync('src/theme/tokens.ts', 'utf8').split('export type Key')[0], known = new Set([...tokens.matchAll(/^  '?([a-z][a-z-]*)'?: (?:'|\[)/gm)].map((m) => m[1])), used = new Set()
const bad = []

for (const f of files) {
  const text = readFileSync(f, 'utf8')
  for (const m of text.matchAll(/var\(--([\w-]+)|(?:ink|token|tone)\('([\w-]+)'\)/g)) used.add(m[1] ?? m[2])
  // Covers for the pretend library are pictures, not the app's colors.
  if (f.startsWith('src/theme/') || f.startsWith('src/dev/')) continue
  const css = f.endsWith('.css'), own = new Set([...text.matchAll(/--([\w-]+):/g)].map((m) => m[1]))
  text.split('\n').forEach((line, i) => {
    const code = css ? line.replace(/\/\*.*?\*\//g, '') : line.replace(/(^|\s)\/\/.*$|^\s*(\/?\*).*$/g, '')
    // In code only quoted words can be colors; in styles only what follows a colon.
    const words = css ? code.replace(/url\([^)]*\)|'[^']*'/g, '').replace(/(^|[{;}])[^:{};]*(?=\{)/g, '$1') : [...code.matchAll(/'([a-z]+)'/gi)].map((m) => m[1]).join(' ')
    for (const m of [...code.matchAll(literal), ...words.matchAll(named)]) bad.push(`${f}:${i + 1}  ${m[0]} is written in. Use a token from src/theme/tokens.ts`)
    if (css) for (const m of code.matchAll(/var\(--([\w-]+)/g)) if (!known.has(m[1]) && !own.has(m[1]) && !m[1].startsWith('shape-') && !m[1].startsWith('album-') && !m[1].startsWith('at-')) bad.push(`${f}:${i + 1}  --${m[1]} isn't a token`)
  })
}
// Nothing of the browser's own: src/native.ts and src/theme/picker.ts have ours.
for (const f of files.filter((f) => f.endsWith('.ts'))) readFileSync(f, 'utf8').split('\n').forEach((line, i) => { const m = line.match(/type="(color|date|time|file|datetime-local|month|week)"|<datalist|<select[^>]*(multiple|size=)|\b(window\.)?(alert|confirm|prompt)\(['"`]/); if (m) bad.push(`${f}:${i + 1}  ${m[0]} looks like the browser's own. Use ours: src/native.ts, src/ask.ts or src/theme/picker.ts`) })
for (const t of known) if (!used.has(t)) bad.push(`src/theme/tokens.ts  ${t} isn't used anywhere`)
if (bad.length) { console.error(bad.join('\n') + `\n\n${bad.length} to fix.`); process.exit(1) }
console.log(`Colors: ${known.size} tokens, ${files.length} files, none written in by hand.`)
