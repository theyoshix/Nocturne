// Finding tags and a cover online, for the songs that are chosen in the tag editor. What's asked is what's in the boxes at the top, and only when
// this window's opened or Search is pressed. What you tick goes into the tag editor, which is still where it's saved, or not.
import './findtags.css'
import { backend, type Hit, type Pic, type Whole } from './backend'
import { $, $$, el, html, icon, many } from './dom'

export interface Subject { id: number; words: Record<string, string>; secs: number; pic: Pic | null }
export interface Picked { /** The songs that were found. */ ids: number[]; set: Map<number, Record<string, string>>; cover: (Pic & { path: string }) | null }
interface Row { name: string; keys: string[]; on: boolean; /** Song, key, what it says, what it would say. */ l: [number, string, string, string][] }

/** Curly quotes and the like aren't worth changing a file for. */
const flat = (s: string) => s.normalize('NFKC').replace(/[‘’ʼ`]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑‒–—]/g, '-').replace(/\s+/g, ' ').trim()
const foreign = (s: string) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(s)

function compare(songs: Subject[], w: Whole): Row[] {
  const mine = new Map(songs.map((s) => [s.id, s])), said = w.tracks.filter((t) => t.song !== null && mine.has(t.song))
  const row = (name: string, keys: string[], of: (t: Whole['tracks'][number], k: string, was: string) => string): Row => {
    const l = said.flatMap((t) => keys.map((k): Row['l'][number] => { const was = mine.get(t.song!)!.words[k] ?? ''; return [t.song!, k, was, of(t, k, was)] })).filter(([, , was, to]) => to && flat(was) !== flat(to))
    // To begin with, a genre you've chosen stays, and so does a name that's written in our letters when the one that was found isn't.
    return { name, keys, l, on: l.length > 0 && !l.some(([, , was, to]) => was && (keys[0] === 'genre' || (foreign(to) && !foreign(was)))) }
  }
  return [
    row('Title', ['title'], (t) => t.title), row('Artist', ['artist'], (t) => t.artist), row('Album', ['album'], () => w.album), row('Album artist', ['albumArtist'], () => w.artist), row('Genre', ['genre'], () => w.genre),
    row('Year', ['year'], (_, _k, was) => (was.length > 4 ? (w.date.length < was.length && was.startsWith(w.date) ? was : w.date) : w.date.slice(0, 4))),
    row('Track', ['no', 'of'], (t, k) => String(k === 'no' ? t.no : t.of)), ...(w.discs > 1 ? [row('Disc', ['disc', 'discs'], (t, k) => String(k === 'disc' ? t.disc : w.discs))] : []),
  ].filter((r) => r.l.length)
}

export function findTags(songs: Subject[], done: (p: Picked) => void) {
  const one = songs.length === 1, first = songs[0].words
  /** What most of them say. */
  const most = (k: string) => { const n = new Map<string, number>(); for (const s of songs) { const v = s.words[k]; if (v) n.set(v, (n.get(v) ?? 0) + 1) } return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' }
  const d = el<HTMLDialogElement>`<dialog class="smart finds" aria-label="Find tags online"><header><h2>Find tags online</h2><p role="status"></p><button class="no">Cancel</button><button class="yes" disabled>Use</button></header>
    <form>${one && html`<label><span>Title</span><input name="title" type="text" maxlength="300"></label>`}<label><span>Artist</span><input name="artist" type="text" maxlength="300"></label><label><span>Album</span><input name="album" type="text" maxlength="300"></label><button>Search</button></form>
    <div class="body"><div class="list" role="listbox" aria-label="Results"></div><section aria-live="polite"></section></div></dialog>`
  const says = $('header p', d), use = $<HTMLButtonElement>('.yes', d), form = $<HTMLFormElement>('form', d), box = (k: string) => form.elements.namedItem(k) as HTMLInputElement, who = box('artist'), album = box('album'), what = one ? box('title') : album, list = $('.list', d), side = $('section', d)
  if (one) what.value = first.title || ''
  album.value = most('album'); who.value = one ? first.artist || '' : most('albumArtist') || most('artist')
  let turn = 0, ids: number[] = [], rows: Row[] = [], cover: (Pic & { path: string }) | null = null, art = false
  const tell = (s: string, bad = false) => { says.textContent = s; says.classList.toggle('bad', bad) }
  const fail = (e: unknown) => tell(`${String(e).charAt(0).toUpperCase()}${String(e).slice(1)}.`, true)
  const ready = () => { use.disabled = !rows.some((r) => r.on) && !(cover && art) }

  async function search() {
    const now = ++turn
    list.replaceChildren(); side.replaceChildren(); rows = []; cover = null; ready(); tell('Searching…')
    try {
      const l = await backend.findTags({ title: one ? what.value : '', album: album.value, artist: who.value, songs: songs.length, secs: one ? songs[0].secs : 0 })
      if (now !== turn) return
      tell(l.length ? many(l.length, 'result') : 'Nothing found.')
      list.replaceChildren(...l.map((f) => { const b = el`<button role="option" aria-selected="false"><b>${f.title}</b><span>${f.artist}</span><small>${[f.date.slice(0, 4), f.kind, f.songs ? many(f.songs, 'song') : ''].filter(Boolean).join(', ')}</small></button>`; b.onclick = () => void look(f, b); return b }))
      const b = $<HTMLButtonElement>('button', list); if (l.length) void look(l[0], b)
    } catch (e) { if (now === turn) fail(e) }
  }
  async function look(f: Hit, b: HTMLElement) {
    const now = ++turn
    for (const x of $$('button', list)) x.ariaSelected = String(x === b)
    rows = []; cover = null; ready(); side.replaceChildren(el`<p class="wait">Loading…</p>`)
    try {
      const w = await backend.openAlbum(f.id, f.recording, songs.map((s) => ({ id: s.id, title: s.words.title ?? '', no: Number(s.words.no) || 0, disc: Number(s.words.disc) || 0, secs: s.secs })))
      if (now !== turn) return
      rows = compare(songs, w); ids = w.tracks.flatMap((t) => (t.song === null ? [] : [t.song])); draw(w, ids.length); ready()
      const c = await backend.findCover(f.id, f.group).catch(() => null)
      if (now !== turn) return
      cover = c; draw(w, ids.length, true); ready()
    } catch (e) { if (now === turn) { side.replaceChildren(); fail(e) } }
  }
  const tick = (on: boolean, name: string, press: (on: boolean) => void) => { const b = el`<button class="tick" role="checkbox" aria-checked="${String(on)}"><i>${icon.tick}</i><b>${name}</b></button>`; b.onclick = () => { const v = b.ariaChecked !== 'true'; b.ariaChecked = String(v); press(v); ready() }; return b }
  function draw(w: Whole, found: number, looked = false) {
    if (!found) { side.replaceChildren(el`<p class="wait">${one ? 'Your song isn’t on this one.' : 'None of your songs are on this one.'}</p>`); return }
    const was = songs[0].pic, same = songs.every((s) => s.pic?.name === was?.name), size = (p: Pic) => `${p.w} × ${p.h}`
    const box = el`<div class="cover"><div class="pic">${was && same ? html`<img src="${backend.cover(was.name, 640)}" alt="">` : ''}</div><i>→</i><div class="pic">${cover && html`<img src="${backend.cover(cover.name, 640)}" alt="">`}</div><p>${was ? (same ? size(was) : 'Multiple covers') : 'No cover'}</p><p>${cover ? size(cover) : looked ? 'No cover' : 'Loading…'}</p></div>`
    if (cover && same && cover.name === was?.name) cover = null
    // One that's bigger than what's there is probably wanted.
    if (cover) { const c = cover; art = !songs.some((s) => s.pic && s.pic.w >= c.w); box.prepend(tick(art, 'Cover', (v) => { art = v })) }
    side.replaceChildren(
      ...(found < songs.length ? [el`<p class="some">${`${found} of ${many(songs.length, 'song')} matched. The rest stay as they are.`}</p>`] : []),
      box,
      ...rows.map((r) => {
        // One line if they all change the same way, otherwise one for each song.
        const to = new Set(r.l.map((x) => x[3])), from = new Set(r.l.map((x) => x[2])), pairs = r.keys.length > 1
        const lines = pairs ? [...new Set(r.l.map((x) => x[0]))].map((id) => { const s = songs.find((x) => x.id === id)!, t = w.tracks.find((x) => x.song === id)!, [a, b] = r.keys, say = (n?: string, of?: string) => [n || '–', of].filter(Boolean).join(' of '); return [say(s.words[a], s.words[b]), r.name === 'Track' ? say(String(t.no), String(t.of)) : say(String(t.disc), String(w.discs)), id] as const }) : to.size === 1 && from.size === 1 ? [[r.l[0][2], r.l[0][3], 0] as const] : r.l.map((x) => [x[2], x[3], x[0]] as const)
        const some = new Set(r.l.map((x) => x[0])), few = !pairs && r.keys[0] !== 'title' && lines.length === 1 && some.size < found ? (some.size > 1 ? many(some.size, 'song') : songs.find((s) => some.has(s.id))!.words.title) : ''
        const e = el`<div class="row"><div class="lines">${few && html`<p><u>${few}</u></p>`}${lines.map(([a, b, id]) => html`<p>${pairs && !one && id ? html`<u>${songs.find((s) => s.id === id)!.words.title ?? ''}</u>` : ''}<span class="${!a && 'none'}">${a || 'Empty'}</span><i>→</i><b>${b}</b></p>`)}</div></div>`
        e.prepend(tick(r.on, r.name, (v) => { r.on = v })); return e
      }),
      ...(rows.length || cover ? [] : [el`<p class="wait">Your tags already match.</p>`]),
    )
  }
  use.onclick = () => {
    const set: Picked['set'] = new Map()
    for (const r of rows) if (r.on) for (const [id, k, , to] of r.l) set.set(id, { ...set.get(id), [k]: to })
    const c = art ? cover : null
    d.close(); done({ ids, set, cover: c })
  }
  form.onsubmit = (e) => { e.preventDefault(); if (what.value.trim()) void search(); else what.focus() }
  $('.no', d).onclick = () => d.close()
  d.onclose = (e) => { if (e.target !== d) return; turn = -1; d.remove() }
  document.body.append(d); d.showModal()
  if (what.value.trim()) { list.focus(); void search() } else what.focus()
}
