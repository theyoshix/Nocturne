// The tag editor. The songs are on the left and what their files say is on the right; what you type goes for every song that's chosen.
// Nothing's written until Save, and then it can be undone.
import './tagedit.css'
import { sure } from './ask'
import { backend, type Edit, type Pic, type Said } from './backend'
import { $, $$, el, html, icon, many, rows, tell } from './dom'
import { findTags } from './findtags'
import { cover, lib, type Track } from './library'
import { suggest } from './native'

/** The most songs at once. */
export const MOST = 2000
const FIELDS: [key: string, name: string, kind?: 'short'][] = [
  ['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['albumArtist', 'Album artist'], ['genre', 'Genre'], ['year', 'Year', 'short'], ['bpm', 'BPM', 'short'],
  ['no', 'Track', 'short'], ['of', 'Of', 'short'], ['disc', 'Disc', 'short'], ['discs', 'Of', 'short'], ['composer', 'Composer'], ['comment', 'Comment'],
]
const RIGHT: Record<string, [RegExp, string]> = Object.fromEntries([...['no', 'of', 'disc', 'discs'].map((k) => [k, [/^\d{0,4}$/, 'Numbers only']]), ['bpm', [/^\d{0,3}$/, 'Numbers only']], ['year', [/^(\d{4}(-\d\d){0,2})?$/, 'Like 2021, or 2021-05-30']]])
/** How far saving is, for the editor that's open. */
let hear = (_n: number, _of: number) => {}
backend.on('tagging', ([n, of]) => hear(n, of))
const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)

export async function undoTags() {
  try {
    const r = await backend.undoTags()
    tell(`${r.saved ? `Put back ${many(r.saved, 'file')}.` : ''}${r.lost.length ? ` ${many(r.lost.length, 'file')} left alone: ${r.lost[0][2]}.` : ''}`.trim(), r.lost.length > 0)
  } catch (e) { oops(e) }
}

export function editTags(l: Track[]) {
  const songs = [...new Map(l.map((t) => [t.id, t])).values()].filter((t) => lib.byId.has(t.id)).slice(0, MOST)
  if (!songs.length || document.querySelector('.tags')) return
  const one = songs.length === 1
  const d = el<HTMLDialogElement>`<dialog class="smart tags ${one && 'one'}" aria-label="Edit tags"><header><h2>Edit tags</h2><p role="status">Reading…</p><button class="online" title="Search MusicBrainz for tags and a cover" disabled>Find online…</button><button class="no">Cancel</button><button class="yes" disabled>Save</button></header>
    <div class="body"><section class="songs"><div class="bar"><button class="all">Select all</button><button class="number" title="Numbers the selected songs from 1, in this order">Number tracks</button></div><div class="list" role="listbox" aria-multiselectable="true" aria-label="Songs" tabindex="0"></div></section>
    <section class="form"><div class="art"><button aria-label="Change cover" title="Change cover"><img alt=""></button><p></p><div><button class="swap">Change…</button><button class="drop">Remove</button></div></div>
    <div class="fields">${FIELDS.map(([k, name, kind]) => html`<div class="field ${kind} f-${k}" data-k="${k}"><span>${name}<button type="button" class="back" title="Undo" aria-label="Undo ${name}" hidden>${icon.undo}</button><button type="button" class="wipe" title="Clear for all" aria-label="Clear ${name} for all" hidden>${icon.close}</button></span><input type="text" maxlength="2000" aria-label="${name}"><small></small></div>`)}</div><p class="file"></p></section></div></dialog>`
  const says = $('header p', d), save = $<HTMLButtonElement>('.yes', d), img = $<HTMLImageElement>('.art img', d), about = $('.art p', d), file = $('.file', d)
  /** What the files say, and what's been typed since. */
  const said = new Map<number, Said>(), typed = new Map<number, Record<string, string>>(), arts = new Map<number, (Pic & { path: string }) | ''>(), failed = new Map<number, string>()
  let on = new Set(songs.map((t) => t.id)), from = 0, busy = true
  const was = (id: number, k: string) => said.get(id)?.words[k] ?? '', now = (id: number, k: string) => typed.get(id)?.[k] ?? was(id, k)
  const put = (id: number, k: string, v: string | null) => { const t = typed.get(id) ?? {}; if (v === null || v.trim() === was(id, k).trim()) delete t[k]; else t[k] = v; if (Object.keys(t).length) typed.set(id, t); else typed.delete(id) }
  const free = () => [...on].filter((id) => said.has(id) && !said.get(id)!.stuck), changed = (id: number) => typed.has(id) || arts.has(id)
  const mixed = (k: string, of = now) => { const l = [...on]; return l.some((id) => of(id, k) !== of(l[0], k)) }

  // ---- the songs
  const list = rows($('.list', d), {
    h: 34,
    make: (i) => { const t = songs[i], r = el`<div class="song" role="option"><i></i><b></b><span></span><u></u></div>`; r.onpointerdown = (e) => { if (!e.button) choose(i, e.ctrlKey, e.shiftKey) }; r.dataset.id = String(t.id); return r },
    mark: (r, i) => {
      const id = songs[i].id, why = failed.get(id) ?? said.get(id)?.stuck
      r.ariaSelected = String(on.has(id)); r.classList.toggle('bad', !!why); r.classList.toggle('new', changed(id)); r.title = why ? why.charAt(0).toUpperCase() + why.slice(1) : ''
      $('i', r).textContent = now(id, 'no'); $('b', r).textContent = now(id, 'title') || said.get(id)?.file || songs[i].title; $('span', r).textContent = now(id, 'artist'); $('u', r).ariaLabel = why ?? (changed(id) ? 'Changed' : '')
    },
  })
  function choose(i: number, ctrl = false, shift = false) {
    const id = songs[i].id
    if (shift) { const [a, b] = from < i ? [from, i] : [i, from]; on = new Set([...(ctrl ? on : []), ...songs.slice(a, b + 1).map((t) => t.id)]) } else { from = i; if (!ctrl) on = new Set([id]); else if (!on.delete(id)) on.add(id); if (!on.size) on.add(id) }
    show()
  }
  $('.list', d).onkeydown = (e) => {
    const k = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (k) { const i = Math.max(0, Math.min(songs.length - 1, from + k)); if (e.shiftKey) { on.add(songs[i].id); from = i; show() } else choose(i); list.show(i) } else if (e.ctrlKey && e.code === 'KeyA') everything(); else return
    e.preventDefault()
  }
  const everything = () => { on = new Set(songs.map((t) => t.id)); show() }
  $('.all', d).onclick = everything
  $('.number', d).onclick = () => { const l = songs.filter((t) => on.has(t.id) && !said.get(t.id)?.stuck); l.forEach((t, i) => { put(t.id, 'no', String(i + 1)); put(t.id, 'of', String(l.length)) }); show() }

  // ---- what they say
  const fields = $$('.field', d).map((e) => {
    const k = e.dataset.k!, input = $<HTMLInputElement>('input', e), back = $('.back', e), wipe = $('.wipe', e), note = $('small', e)
    const read = (typing = false) => {
      const many = mixed(k), v = many ? '' : now([...on][0], k), dirty = free().some((id) => typed.get(id)?.[k] !== undefined)
      if (!typing) input.value = v
      input.placeholder = many ? (e.classList.contains('short') ? 'Mixed' : 'Multiple values') : dirty && !v ? 'Empty' : ''
      input.disabled = busy || !free().length
      back.hidden = !dirty; wipe.hidden = !many
      const bad = RIGHT[k] && !RIGHT[k][0].test(input.value.trim()) ? RIGHT[k][1] : ''
      e.classList.toggle('dirty', dirty); e.classList.toggle('wrong', !!bad); note.textContent = bad
    }
    // Typing something and rubbing it out again leaves different values as different as they were. Clearing them all has a button.
    input.oninput = () => { const v = input.value, keep = !v && mixed(k, was); for (const id of free()) put(id, k, keep ? null : v); read(true); count(); list.paint() }
    $('span', e).onclick = (x) => { if (x.target === x.currentTarget) input.focus() }
    back.onclick = (x) => { x.preventDefault(); for (const id of free()) put(id, k, null); show() }
    wipe.onclick = (x) => { x.preventDefault(); for (const id of free()) put(id, k, ''); show() }
    const known: Record<string, () => string[]> = { artist: () => lib.all.map((t) => t.artist), albumArtist: () => lib.albums.map((a) => a.artist), album: () => lib.albums.map((a) => a.title), genre: () => lib.all.map((t) => t.genre) }
    let names: string[] | undefined
    // What the chosen songs say comes first, then what's in the library.
    suggest(input, () => [...new Set([...(mixed(k) ? [...on].map((id) => now(id, k)) : []), ...(known[k] ? (names ??= [...new Set(known[k]())].filter(Boolean).sort()) : [])])].filter(Boolean))
    return { k, input, read }
  })
  const art = () => {
    const l = [...on], pic = (id: number) => { const a = arts.get(id); return a === undefined ? (said.get(id)?.pic ?? null) : a || null }, first = pic(l[0]), same = l.every((id) => pic(id)?.name === first?.name), song = lib.byId.get(l[0])
    img.classList.toggle('dim', !same || !first)
    img.src = first ? backend.cover(first.name, 640) : song && arts.get(l[0]) !== '' ? cover(song.album, 640) : ''
    img.hidden = !img.getAttribute('src')
    about.textContent = busy ? '' : !same ? 'Multiple covers' : first ? `${first.w} × ${first.h}, ${first.size >= 1e6 ? `${(first.size / 1048576).toFixed(1)} MB` : `${Math.round(first.size / 1024)} KB`}` : arts.get(l[0]) === '' ? 'Removed' : 'Not in the file'
    for (const b of $$<HTMLButtonElement>('.art button', d)) b.disabled = busy || !free().length
    const drop = $<HTMLButtonElement>('.drop', d), undo = free().some((id) => arts.has(id))
    drop.textContent = undo ? 'Undo' : 'Remove'; drop.disabled ||= !undo && !l.some((id) => pic(id))
    drop.onclick = () => { for (const id of free()) if (undo) arts.delete(id); else if (pic(id)) arts.set(id, ''); show() }
  }
  const pick = () => void backend.findPic().then((p) => { if (!p) return; for (const id of free()) arts.set(id, p); show() }, oops)
  $('.swap', d).onclick = pick; $('.art > button', d).onclick = pick

  // Only fills in what's here. It's still Save that writes it.
  $('.online', d).onclick = () => {
    const ids = free(); if (!ids.length) return
    findTags(ids.map((id) => ({ id, words: Object.fromEntries(FIELDS.map(([k]) => [k, now(id, k)])), secs: lib.byId.get(id)?.duration ?? 0, pic: arts.get(id) === undefined ? (said.get(id)?.pic ?? null) : arts.get(id) || null })), ({ ids, set, cover }) => {
      for (const [id, l] of set) for (const [k, v] of Object.entries(l)) put(id, k, v)
      if (cover) for (const id of ids) arts.set(id, cover)
      show()
    })
  }

  const wrong = () => [...typed.values()].some((t) => Object.entries(t).some(([k, v]) => RIGHT[k] && !RIGHT[k][0].test(v.trim())))
  const count = () => {
    const n = songs.filter((t) => changed(t.id)).length
    if (!busy) says.textContent = failed.size ? `Couldn’t save ${many(failed.size, 'song')}: ${[...failed.values()][0]}` : n ? `${many(n, 'song')} changed` : on.size < songs.length ? `${on.size} of ${songs.length} selected` : one ? '' : many(songs.length, 'song')
    says.classList.toggle('bad', !!failed.size); save.disabled = busy || !n || wrong()
  }
  function show() {
    for (const f of fields) f.read()
    const id = [...on][0], x = said.get(id)
    file.textContent = on.size > 1 ? '' : x?.stuck ? `${x.file}. Can’t be changed: ${x.stuck}.` : (x?.file ?? '')
    $<HTMLButtonElement>('.number', d).disabled = busy || free().length < 2; $<HTMLButtonElement>('.online', d).disabled = busy || !free().length
    art(); count(); list.paint()
  }

  // ---- saving
  hear = (n, of) => { if (busy && of > 1) says.textContent = `Saving ${n} of ${of}…` }
  async function write() {
    if (save.disabled) return
    const edits = songs.filter((t) => changed(t.id)).map((t): Edit => { const a = arts.get(t.id); return { id: t.id, set: typed.get(t.id) ?? {}, ...(a !== undefined && { cover: a && a.path }) } })
    busy = true; failed.clear(); show(); says.textContent = 'Saving…'
    try {
      const r = await backend.writeTags(edits), left = new Map(r.lost.map((l) => [l[0], l[2]]))
      busy = false
      if (r.saved) tell(`Saved ${many(r.saved, 'song')}.`, false, { say: 'Undo', run: () => void undoTags() })
      if (!r.lost.length) { typed.clear(); arts.clear(); return d.close() }
      // The ones that didn't work stay, with what was typed, to try again.
      for (const e of edits) { const why = left.get(e.id); if (why) failed.set(e.id, why); else { typed.delete(e.id); arts.delete(e.id) } }
      for (const s of await backend.readTags(edits.map((e) => e.id))) said.set(s.id, s)
    } catch (e) { busy = false; oops(e) }
    show()
  }
  save.onclick = () => void write()
  const leave = async () => { if (busy && said.size) return; if (!songs.some((t) => changed(t.id)) || (await sure('Discard changes?', 'Nothing has been saved.', 'Discard'))) d.close() }
  $('.no', d).onclick = () => void leave()
  d.addEventListener('cancel', (e) => { if (e.target !== d) return; e.preventDefault(); void leave() })
  d.addEventListener('keydown', (e) => { if (e.ctrlKey && (e.code === 'KeyS' || e.code === 'Enter')) { e.preventDefault(); void write() } })
  d.onclose = (e) => { if (e.target !== d) return; hear = () => {}; d.remove() }
  document.body.append(d)
  d.showModal()
  list.set(songs.length); show()
  void backend.readTags(songs.map((t) => t.id)).then((l) => { for (const s of l) said.set(s.id, s); busy = false; show(); if (one) fields[0].input.select(); else $('.list', d).focus() }, (e) => { oops(e); d.close() })
}
