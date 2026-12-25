// The lyrics of the song that's on: what came with it, what was looked up online, and choosing between them.
import { backend, type Line, type Match, type Words } from './backend'
import { $, el, tell, time } from './dom'
import type { Do, Item, Menu } from './menu'
import { player } from './player'
import { store } from './store'

type From = Words['from'] | 'looking' | 'trouble' | ''
export const words = { lines: [] as Line[], from: '' as From, of: 0, why: '', shift: 0, more: false, lookup: false, settings: () => {}, karaoke: () => {} }
export const wordSubs = new Set<() => void>()
let since = 0

const put = (id: number, w: { lines?: Line[]; from: From; shift?: number; more?: boolean }, why = '') => { if (id !== words.of) return; words.lines = w.lines ?? []; words.from = w.from; words.shift = w.shift ?? 0; words.more = w.more ?? false; words.why = why; for (const f of wordSubs) f() }
export function getWords() {
  const id = player.guest ? player.guest.g.of : player.aside ? 0 : (player.track?.id ?? 0)
  if (id === words.of) return
  words.of = id; words.lines = []; words.from = ''; words.shift = 0; words.more = false; since = performance.now()
  if (id) void backend.lyrics(id).then((w) => put(id, w), () => {})
}
/** Looks online for a song that has none, once it's been on for a moment and only while the Lyrics pane can be seen: not when it's
 *  closed, behind a pane that fills the window, or away in the slim window. Skipping through songs asks for nothing. */
export function lookWords(pane: HTMLElement) {
  if (!(words.from === 'unknown' || words.more) || !words.lookup || !player.on || performance.now() - since < 1500 || !seen(pane)) return
  if (!words.more) return look(false)
  // There are some already. Only change them if better ones turn up.
  words.more = false
  const id = words.of
  void backend.findLyrics(id, false).then((w) => put(id, w), () => {})
}
export const seen = (e: HTMLElement) => { const full = document.querySelector<HTMLElement>('.mp.max'); return !document.hidden && e.offsetWidth > 0 && (!full?.offsetWidth || full.contains(e)) }
function look(again: boolean) { const id = words.of; put(id, { from: 'looking' }); void backend.findLyrics(id, again).then((w) => put(id, w), (e) => put(id, { from: 'trouble' }, String(e))) }
export async function setLookup(on: boolean) {
  await backend.lookup(on)
  words.lookup = on
  if (words.from === 'trouble' || words.from === 'looking') words.from = 'unknown'
  put(words.of, { ...words })
}

// ---- where the singing is
/** Lines light up a little early, so there's time to read them. Words only by about what the screen takes to show them. */
const LINE = 0.35, WORD = 0.04
/** Seconds into the lyrics, which can be nudged against the song. Wireless headphones play everything a little late, so lyrics can wait too. */
const now = () => player.t - words.shift - store.prefs.late
export const wordTime = now
/** The line being sung, if the lyrics come with times. */
export const lineNow = () => { let k = -1; const t = now() + LINE; words.lines.forEach((l, i) => { if (l.at !== null && l.at <= t) k = i }); return k }
export const toLine = (l: Line) => player.seek(l.at! + words.shift)

export interface Beat { at: number; from: number }
/** When each word of a line comes. If only the line has a time they're guessed, from how long each word takes to say. Measured on 5,000
 *  words with real times: half the guesses are within a quarter of a second, but one in ten is over a second out. */
export function beats(i: number): Beat[] {
  const l = words.lines[i]
  if (!l || l.at === null || l.words.length) return l?.words ?? []
  const parts = [...l.text.matchAll(/\S+\s*/g)], bits = parts.length > 1 || l.text.length < 8 ? parts.map((m) => ({ from: m.index, s: m[0] })) : [...l.text].reduce<{ from: number; s: string }[]>((a, s) => [...a, { from: a.length ? a.at(-1)!.from + a.at(-1)!.s.length : 0, s }], [])
  const size = bits.map(({ s }) => Math.max(1, s.match(/[aeiouyà-æè-ïò-öù-ý]+/gi)?.length ?? 0) + 0.08 * s.trim().length + 0.2), all = size.reduce((a, b) => a + b, 0)
  const gap = (words.lines[i + 1]?.at ?? Infinity) - l.at, long = Math.min(gap * 0.7, all * 0.216)
  let done = 0
  return bits.map(({ from }, k) => { const at = l.at! + (long * done) / all; done += size[k]; return { at, from } })
}
export const sung = (b: Beat[]) => { const t = now() + WORD; let k = -1; b.forEach((w, i) => { if (w.at <= t) k = i }); return k }
/** Over, with the next line still to come. */
export const over = (l: Line | undefined) => !!l && l.end !== null && l.end <= now()

/** Nothing's being sung: a break, or long after a line and long before the next. Where a line ends is mostly a guess. */
export function pause(i: number, b: Beat[]) {
  const l = words.lines[i]
  if (!l?.text || l.at === null) return true
  const done = l.end ?? (b.at(-1)?.at ?? l.at) + 2
  return now() > done && (words.lines[i + 1]?.at ?? Infinity) - done > 6
}

/** Calls `f` right when the next line or word is due. In between, nothing runs. Reports arrive twice a second, so it never plans further. */
export function due(box: HTMLElement, f: () => void) {
  let timer = 0
  return (b: Beat[] = []) => {
    clearTimeout(timer)
    if (!player.on || !words.lines.length) return
    const t = now(), l = words.lines[lineNow()]
    let next = 0.6
    const soon = (at: number) => { if (at > 0.001 && at < next) next = at }
    for (const x of words.lines) if (x.at !== null) soon(x.at - LINE - t)
    for (const w of b) soon(w.at - WORD - t)
    if (l?.end != null) soon(l.end - t)
    if (next < 0.6) timer = window.setTimeout(() => { if (player.on && seen(box)) f() }, next * 1000 + 2)
  }
}

const hide = (on: boolean) => { const id = words.of; void backend.hideLyrics(id, on).then((w) => put(id, w), (e) => tell(`Couldn’t do that: ${e}.`)) }
const search = (say: string): Do => (words.lookup ? { say, run: choose } : { say: 'Find lyrics online…', run: () => words.settings() })

/** What to say when there aren't any, and what can be done about it. */
export function noWords(): { say: string; act?: Do } {
  const s = words.lookup ? search('Search for them…') : undefined
  if (player.live) return { say: 'Stations don’t say how far into a song they are, so there are no lyrics to follow here.' }
  switch (words.from) {
    case 'unknown': { const say = player.guest ? `${player.guest.g.name} doesn’t pass its lyrics on.` : 'No lyrics came with this song.'; return words.lookup ? { say } : { say, act: { say: 'Find online…', run: () => words.settings() } } }
    case 'untagged': return { say: 'This song isn’t tagged with a title and artist, so it can’t be looked up.', act: s }
    case 'looking': return { say: 'Looking for lyrics…' }
    case 'missing': return { say: 'LRCLIB doesn’t have lyrics for this one.', act: s }
    case 'instrumental': return { say: 'Instrumental.' }
    case 'hidden': return { say: 'You removed the lyrics.', act: { say: 'Restore', run: () => hide(false) } }
    case 'trouble': return { say: `${words.why.charAt(0).toUpperCase()}${words.why.slice(1)}.`, act: { say: 'Try again', run: () => look(true) } }
    default: return { say: '' }
  }
}
const nudge = (by: number) => { const id = words.of; void backend.shiftLyrics(id, Math.round((words.shift + by) * 10) / 10).then((w) => put(id, w), (e) => tell(`Couldn’t do that: ${e}.`)) }
export function wordsMenu(): Menu | null {
  const t = player.track
  if (!t || !words.of) return null
  const f = words.from, items: Item[] = []
  if (words.lines.length) items.push({ say: 'Karaoke', note: 'K', run: () => words.karaoke() }, '-', search('Choose different lyrics…'), { say: f === 'web' ? 'Remove these lyrics' : 'Hide these lyrics', run: () => hide(true) })
  else {
    if (f === 'hidden') items.push({ say: 'Restore lyrics', run: () => hide(false) })
    if (words.lookup && (f === 'missing' || f === 'trouble' || f === 'unknown')) items.push({ say: 'Search again', run: () => look(true) })
    items.push(search('Search for lyrics…'))
  }
  if (words.lines.some((l) => l.at !== null)) {
    const s = words.shift, off = s ? `${Math.abs(s).toFixed(1)} s ${s < 0 ? 'sooner' : 'later'} now` : ''
    items.push('-', { say: 'Lyrics earlier', note: s < 0 ? off : '0.2 s', run: () => nudge(-0.2) }, { say: 'Lyrics later', note: s > 0 ? off : '0.2 s', run: () => nudge(0.2) })
    if (s) items.push({ say: 'Reset timing', run: () => nudge(-s) })
    items.push('-', { say: words.lines.some((l) => l.words.length) ? 'Every word is timed' : 'Only lines are timed: words are a guess', off: true, run() {} })
  }
  if (f === 'web') items.push({ say: 'From LRCLIB', off: true, run() {} })
  return { title: t.title, items }
}

// ---- choosing
let box: HTMLDialogElement | undefined
function choose() {
  const t = player.track, id = words.of
  if (!t || !id) return
  box?.remove()
  const d = (box = el<HTMLDialogElement>`<dialog class="set find" aria-label="Search for lyrics"><header><b>Lyrics for ${t.title}</b><button class="done">Close</button></header><div class="body"><form><input type="search" aria-label="Song and artist"><button class="main">Search</button></form><p role="status"></p><div class="found"></div></div></dialog>`)
  const q = $<HTMLInputElement>('input', d), says = $('p', d), list = $('.found', d)
  let turn = 0
  const go = () => {
    const me = ++turn
    list.replaceChildren(); says.textContent = 'Looking…'
    void backend.searchLyrics(q.value).then((l) => { if (me === turn) { says.textContent = l.length ? (t.duration ? `This song is ${time(t.duration)} long. Lyrics for one of the same length fit best.` : '') : 'Nothing found. Try fewer words.'; list.replaceChildren(...l.map(row)) } }, (e) => { if (me === turn) says.textContent = `That didn’t work: ${e}.` })
  }
  const row = (m: Match) => {
    const b = el<HTMLButtonElement>`<button><span><b>${m.title}</b><small>${[m.artist, m.album].filter(Boolean).join(', ')}</small></span><span><b>${time(m.duration)}</b><small>${m.instrumental ? 'Instrumental' : m.words ? 'Follows every word' : m.timed ? 'Follows every line' : 'Doesn’t follow'}</small></span></button>`
    b.onclick = () => { b.disabled = true; void backend.pickLyrics(id, m.id).then((w) => { put(id, w); d.close() }, (e) => { b.disabled = false; says.textContent = `That didn’t work: ${e}.` }) }
    return b
  }
  q.value = t.artist === 'Unknown artist' ? t.title : `${t.title} ${t.artist}`
  $('form', d).onsubmit = (e) => { e.preventDefault(); go() }
  $('.done', d).onclick = () => d.close()
  d.onclick = (e) => { if (e.target === d) d.close() }
  d.onclose = () => { turn++; d.remove() }
  $('#app').append(d)
  d.showModal()
  go()
}
