// Writes src-tauri/notices.txt: the licenses of everything Nocturne is made with, which goes in the installer.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc'], { cwd: 'src-tauri', maxBuffer: 1 << 28 }))
/** Each text once, with everything it belongs to. */
const texts = new Map(), bare = []
const add = (name, dir) => {
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|copyright|unlicense)/i.test(f) && /^[^.]*$|\.(txt|md)$|-[^.]*$/i.test(f))
  let any = false
  for (const f of files) try { const t = readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim(); texts.set(t, [...(texts.get(t) ?? []), name]); any = true } catch { /* a folder */ }
  return any
}
for (const p of meta.packages) if (p.source && !add(`${p.name} ${p.version}`, dirname(p.manifest_path))) bare.push(`${p.name} ${p.version}: ${p.license ?? 'see its page'}${p.authors.length ? `, by ${p.authors.join(', ')}` : ''} (${p.repository ?? `https://crates.io/crates/${p.name}`})`)
for (const n of Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies)) if (existsSync(`node_modules/${n}`)) add(n, `node_modules/${n}`) || bare.push(n)
add('WavPack', 'src-tauri/vendor/wavpack')

const line = '\n\n' + '-'.repeat(78) + '\n\n'
writeFileSync('src-tauri/notices.txt', ['Nocturne is made with the following. Thank you, all of you.', ...[...texts].map(([t, who]) => `${[...new Set(who)].join(', ')}\n\n${t}`), `These came without a license file of their own:\n\n${bare.join('\n')}\n`].join(line))
console.log(`Licenses: ${texts.size} texts, ${bare.length} without one of their own`)
