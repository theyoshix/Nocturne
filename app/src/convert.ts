// Copies of songs in another format, for a phone, a car or another program. The songs themselves are only read.
import './convert.css'
import { backend, type Format } from './backend'
import { $, el, html, many, tell } from './dom'
import type { Track } from './library'
import { choice } from './settings/controls'
import { setPrefs, store } from './store'

const NAMES: [Format, string][] = [['flac', 'FLAC'], ['wav', 'WAV'], ['mp3', 'MP3'], ['aac', 'AAC']]
const up = (e: unknown) => { const s = String(e); return `${s.charAt(0).toUpperCase()}${s.slice(1)}.` }
let hear = (_n: number, _of: number) => {}
backend.on('unpacking', ([n, of]) => hear(n, of))

export function convert(songs: Track[]) {
  if (document.querySelector('dialog[open]')) return tell('Finish what’s open first.')
  const l = [...new Set(songs)], back = document.activeElement
  const d = el<HTMLDialogElement>`<dialog class="smart convert" aria-label="Convert"><header><h2>Convert</h2><p role="status"></p><button class="no">Cancel</button><button class="yes">Convert</button></header><div class="run"><i></i></div>
    <div class="body"><div class="f"><b>Format</b></div><div class="q"><b>Quality</b></div><div><b>Folder</b><button class="where"></button></div></div><div class="lost" hidden></div></dialog>`
  const yes = $<HTMLButtonElement>('.yes', d), no = $('.no', d), says = $('header p', d), run = $('.run', d), bar = $('.run i', d), where = $<HTMLButtonElement>('.where', d), lost = $('.lost', d)
  let busy = false
  const set = (v: Partial<typeof store.prefs.convert>) => { if (busy) return; setPrefs({ convert: { ...store.prefs.convert, ...v } }); read() }
  const to = choice<Format>({ get: () => store.prefs.convert.to, set: (to) => set({ to }), first: 'flac' }, NAMES)
  const kbps = choice<number>({ get: () => store.prefs.convert.kbps, set: (kbps) => set({ kbps }), first: 256 }, [128, 192, 256, 320].map((n) => [n, `${n} kbps`]))
  to.e.ariaLabel = 'Format'; kbps.e.ariaLabel = 'Quality'
  $('.f', d).append(to.e); $('.q', d).append(kbps.e)
  const read = () => {
    const c = store.prefs.convert
    to.read(); kbps.read()
    $('.q', d).classList.toggle('off', c.to !== 'mp3' && c.to !== 'aac'); $('.q', d).inert = c.to !== 'mp3' && c.to !== 'aac'
    where.textContent = c.folder || 'Choose a folder…'
    yes.disabled = busy || !c.folder || !l.length
  }
  const work = (on: boolean) => { busy = on; run.classList.toggle('on', on); bar.style.scale = '0 1'; $('.body', d).inert = on; no.textContent = on ? 'Stop' : 'Cancel'; read() }
  const status = (s: string, bad = false) => { says.textContent = s; says.classList.toggle('bad', bad) }
  const leave = () => { if (busy) { status('Stopping…'); backend.stopFiling() } else d.close() }
  no.onclick = leave
  d.oncancel = (e) => { e.preventDefault(); leave() }
  d.onclose = () => { d.remove(); hear = () => {}; if (back instanceof HTMLElement) back.focus({ preventScroll: true }) }
  where.onclick = () => void backend.pickOut().then((folder) => { if (folder) set({ folder }) }, (e) => status(up(e), true))
  yes.onclick = async () => {
    const { to, kbps, folder } = store.prefs.convert
    lost.hidden = true
    work(true); status('Converting…')
    hear = (n, of) => { bar.style.scale = `${of ? n / of : 0} 1` }
    try {
      const r = await backend.convert({ ids: l.map((t) => t.id), to, kbps, folder })
      work(false)
      const said = [r.stopped && 'Stopped', r.made || !r.had ? `${many(r.made, 'song')} converted` : '', r.had && `${r.had.toLocaleString()} already there`].filter(Boolean).join(', ')
      if (r.lost.length) {
        no.textContent = 'Close'
        status(said)
        lost.replaceChildren(el`<h3>${many(r.lost.length, 'song')} couldn’t be converted</h3>`, ...r.lost.slice(0, 200).map(([n, why]) => el`<p>${html`<b>${n}</b>`}: ${why}.</p>`))
        lost.hidden = false
      } else { d.close(); tell(`${said}.`, false, { say: 'Show', run: () => void backend.showOut(folder).catch((e) => tell(up(e))) }) }
    } catch (e) { work(false); status(up(e), true) }
  }
  document.body.append(d)
  status(many(l.length, 'song')); read()
  d.showModal()
  ;(yes.disabled ? where : yes).focus()
}
