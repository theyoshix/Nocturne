// Everything Lunaris can do has to be written down in docs/lunaris-tools.md, and nothing else.
import { readFileSync } from 'node:fs'
const code = readFileSync(new URL('../src/lunaris.ts', import.meta.url), 'utf8'), doc = readFileSync(new URL('../../docs/lunaris-tools.md', import.meta.url), 'utf8')
const has = [...code.matchAll(/^ {2}\{ name: '(\w+)', can:/gm)].map((m) => m[1]), says = [...doc.matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1])
const wrong = [...has.filter((n) => !says.includes(n)).map((n) => `${n} isn't in docs/lunaris-tools.md`), ...says.filter((n) => !has.includes(n)).map((n) => `${n} is in docs/lunaris-tools.md, but she can't do that`)]
if (!has.length || wrong.length) { console.error(`Tools: ${wrong.join('\n') || 'none found'}`); process.exit(1) }
console.log(`Tools: ${has.length}, all written down.`)
