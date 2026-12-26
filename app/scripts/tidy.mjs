// Keeps src-tauri/target from growing forever: Rust never deletes what older builds left there. Runs before every app:build. Everything in
// there can be built again, so the worst that can happen is a slower build.
import { closeSync, openSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DAY = 864e5, MOST = 8e9
const target = fileURLToPath(new URL('../src-tauri/target', import.meta.url))
const list = (d) => { try { return readdirSync(d, { withFileTypes: true }) } catch { return [] } }
const stat = (f) => { try { return statSync(f) } catch { return null } }
const size = (d) => list(d).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : stat(join(d, e.name))?.size ?? 0), 0)
/** A program that's running can't be written to. */
const runs = (f) => { try { closeSync(openSync(f, 'r+')); return false } catch { return true } }
let freed = 0
/** What's in use can't be deleted, and stays for next time. */
const drop = (p) => { const n = stat(p)?.isDirectory() ? size(p) : (stat(p)?.size ?? 0); try { rmSync(p, { recursive: true, force: true }); freed += n } catch { /* in use */ } }

for (const profile of ['debug', 'release']) {
  const home = join(target, profile)
  for (const d of [home, join(home, 'deps')]) {
    for (const e of list(d)) if (/^nocturne-(old|before)\b.*\.exe$/.test(e.name) && !runs(join(d, e.name))) drop(join(d, e.name))
    // Windows won't let a running program be replaced, but it can be renamed, so the build can go ahead while Nocturne's open.
    const exe = join(d, 'nocturne.exe')
    if (stat(exe) && runs(exe)) try { renameSync(exe, join(d, `nocturne-old-${Date.now()}.exe`)) } catch { /* the build will say so */ }
  }
  for (const e of list(join(home, 'incremental'))) { const p = join(home, 'incremental', e.name); if (Date.now() - (stat(p)?.mtimeMs ?? Date.now()) > DAY) drop(p) }
  // Every change to a library leaves the old one behind. Once that's too much it all goes, and is built again. The list of what's
  // been built goes first, so that nothing half deleted is taken for finished.
  if (size(join(home, 'deps')) > MOST) for (const d of ['.fingerprint', 'incremental', 'build', 'deps']) drop(join(home, d))
}
if (freed > 1e6) console.log(`Tidied up ${(freed / 1e9).toFixed(1)} GB of old build files.`)
