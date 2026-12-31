// Lunaris's finished pictures may not change by accident. Their fingerprints are in lunaris/finished.json.
// A new picture is added with `node scripts/check-art.mjs --add`, which never replaces one that's there.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
const luna = new URL('../src/luna/', import.meta.url), list = new URL('./lunaris/finished.json', import.meta.url)
const known = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {}, now = {}
for (const f of readdirSync(luna).filter((f) => /^lunaris.*\.webp$/.test(f)).sort()) now[f] = createHash('sha256').update(readFileSync(new URL(f, luna))).digest('hex')
const added = Object.keys(now).filter((f) => !known[f])
if (process.argv.includes('--add')) { for (const f of added) known[f] = now[f]; writeFileSync(list, JSON.stringify(known, null, 1) + '\n') }
const wrong = [...Object.keys(known).filter((f) => now[f] !== known[f]).map((f) => `${f} ${now[f] ? 'has changed' : 'is gone'}`), ...(process.argv.includes('--add') ? [] : added.map((f) => `${f} is new: add it with --add`))]
if (wrong.length) { console.error(`Lunaris: ${wrong.join('\n')}`); process.exit(1) }
console.log(`Lunaris: ${Object.keys(known).length} pictures, all as they were.`)
