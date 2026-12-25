// New music: what's in a zip, or in songs that were dropped by themselves, before any of it goes into the library. Nothing's written until Add.
import './parcels.css'
import { backend, type Arrival } from './backend'
import { $, $$, el, html, icon, many, tell, time } from './dom'
import { lib } from './library'
import { player } from './player'

let hear = (_n: number, _of: number) => {}, open = false
backend.on('unpacking', ([n, of]) => hear(n, of))
const size = (b: number) => (b >= 1 << 30 ? `${(b / (1 << 30)).toFixed(1)} GB` : `${Math.max(1, Math.round(b / (1 << 20)))} MB`)
const up = (e: unknown) => { const s = String(e); return `${s.charAt(0).toUpperCase()}${s.slice(1)}.` }

export async function unpack(paths: string[]) {
  if (open || document.querySelector('dialog[open]')) return tell('Finish what’s open first.')
  open = true
  const d = el<HTMLDialogElement>`<dialog class="smart parcel" aria-label="New music"><header><h2>New music</h2><p role="status">Reading…</p><button class="no">Cancel</button><button class="yes" disabled>Add</button></header><div class="run"><i></i></div><div class="body"></div></dialog>`
  const yes = $<HTMLButtonElement>('.yes', d), says = $('header p', d), run = $('.run', d), bar = $('.run i', d), body = $('.body', d)
  let busy = true
  const work = (on: boolean) => { busy = on; run.classList.toggle('on', on); bar.style.scale = '0 1' }
  hear = (n, of) => { bar.style.scale = `${of ? n / of : 0} 1` }
  // While something's going on, leaving means calling that off. What's been written by then is taken away again.
  const leave = () => { if (busy) backend.stopFiling(); else d.close() }
  $('.no', d).onclick = leave
  d.oncancel = (e) => { e.preventDefault(); leave() }
  d.onclose = () => { d.remove(); open = false; hear = () => {} }
  document.body.append(d)
  work(true)
  d.showModal()

  const p = await backend.lookThrough(paths).catch((e) => { if (String(e) !== 'stopped') tell(up(e)); return null })
  work(false)
  if (!p?.albums.length) { d.close(); if (p) tell(p.bad.length ? `${p.bad[0][0]}: ${p.bad[0][1]}.` : 'There’s no music in that.'); return }
  // Songs you have that are just as good start out unticked.
  const picks = p.albums.map((a) => new Set(a.songs.flatMap((s, i) => (s.had ? [] : [i])))), cards: HTMLElement[] = []
  const count = () => {
    const n = picks.reduce((s, x) => s + x.size, 0)
    yes.disabled = busy || !n || !p.folders.length
    yes.textContent = n ? `Add ${many(n, 'song')}` : 'Add'
    cards.forEach((c, k) => {
      const all = $('.all', c), of = p.albums[k].songs.length
      all.ariaChecked = picks[k].size === of ? 'true' : picks[k].size ? 'mixed' : 'false'
      $$('.song', c).forEach((b, i) => (b.ariaChecked = String(picks[k].has(i))))
    })
  }
  const card = (a: Arrival, k: number) => {
    const who = (s: Arrival['songs'][number]) => [s.artist !== a.artist && s.artist, s.had && `You have it, ${s.had}`].filter(Boolean).join('. ')
    const e = el`<section><div class="art">${a.cover ? html`<img alt="" src="${backend.cover(a.cover, 640)}">` : icon.albums}</div>
      <div class="what"><button class="all" role="checkbox" title="All of it, or none"><i>${icon.tick}</i><b>${a.title}</b></button><p>${[a.artist, a.year || ''].filter(Boolean).join(', ')}</p><p class="dim">${[many(a.songs.length, 'song'), a.format, size(a.size)].join(', ')}</p>
        <div class="to">${p.folders.length > 1 && html`<select aria-label="Music folder">${p.folders.map((f) => html`<option value="${f}">${f}</option>`)}</select>`}${p.folders.length ? html`<input type="text" aria-label="Folder" spellcheck="false" maxlength="240" title="${p.folders.length === 1 ? `In ${p.folder}` : 'Folder'}">` : html`<button class="pick">Choose music folder…</button>`}</div></div>
      <div class="songs">${a.songs.map((s) => html`<button class="song" role="checkbox"><i>${icon.tick}</i><u>${s.no || ''}</u><span><b>${s.title}</b>${who(s) && html`<small>${who(s)}</small>`}</span><time>${s.secs ? time(s.secs) : ''}</time></button>`)}</div></section>`
    const pick = picks[k], into = e.querySelector('select'), to = e.querySelector('input'), ask = e.querySelector<HTMLButtonElement>('.pick')
    if (into) { into.value = p.folder; into.onchange = () => { p.folder = into.value; for (const s of $$<HTMLSelectElement>('select', body)) s.value = p.folder } }
    if (to) { to.value = a.to; to.oninput = () => (a.to = to.value) }
    // Without a music folder there's nowhere to put it yet.
    if (ask) ask.onclick = () => void backend.addFolder().then((l) => { if (!l?.length) return; p.folders = l; p.folder = l[0]; fill() }, (x) => tell(up(x)))
    $('.all', e).onclick = () => { if (busy) return; const full = pick.size === a.songs.length; pick.clear(); if (!full) a.songs.forEach((_, i) => pick.add(i)); count() }
    $$('.song', e).forEach((b, i) => (b.onclick = () => { if (busy) return; if (!pick.delete(i)) pick.add(i); count() }))
    return e
  }
  const fill = () => { cards.splice(0, cards.length, ...p.albums.map(card)); body.replaceChildren(...cards, ...p.bad.map(([n, why]) => el`<p class="bad"><b>${n}</b>: ${why}.</p>`), ...(p.left ? [el`<p class="dim">${many(p.left, 'other file')} left out.</p>`] : [])); count() }
  d.classList.toggle('one', p.albums.length === 1)
  says.textContent = p.albums.length > 1 ? many(p.albums.length, 'album') : ''
  fill()
  yes.focus()
  yes.onclick = async () => {
    work(true); count(); says.classList.remove('bad'); says.textContent = 'Adding…'
    try {
      const ids = await backend.fileAway(p.albums.map((a, k) => ({ folder: p.folder, to: a.to, songs: [...picks[k]].sort((x, y) => x - y) })))
      lib.fill(await backend.shelf()); player.refresh()
      work(false); d.close()
      const l = ids.flatMap((id) => lib.byId.get(id) ?? []), albums = [...new Set(l.map((t) => t.album))]
      if (albums.length === 1) lib.only('album', albums[0])
      tell(`${albums.length === 1 ? `“${albums[0].title}”` : many(albums.length, 'album')} added.`, false, { say: 'Play', run: () => player.play(l) })
    } catch (e) { work(false); count(); says.textContent = String(e) === 'stopped' ? 'Stopped. Nothing was added.' : up(e); says.classList.add('bad') }
  }
}
