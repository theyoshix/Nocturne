// What a show says about an episode. Rust has already boiled its page down to plain text, with links marked by three characters nobody
// types. Here the links and the times in it become things to press.
import { backend, type Episode } from './backend'
import { $$, el, html, type Markup } from './dom'

const BIT = /\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003|(https?:\/\/[^\s<>"“”]+[^\s<>"“”.,;:!?)\]])|(?<![\d:.])((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)(?![\d:]|\s*[ap]\.?m)/gi
const secs = (s: string) => s.split(':').reduce((n, x) => n * 60 + Number(x), 0)
/** `go` is told which second was pressed. Without an episode, times are only words. */
export function notesOf(text: string, e: Episode | null, go: (at: number) => void): HTMLElement {
  const line = (s: string): Markup[] => {
    const out: Markup[] = []
    let from = 0
    for (const m of s.matchAll(BIT)) {
      if (m.index > from) out.push(html`${s.slice(from, m.index)}`)
      from = m.index + m[0].length
      const url = m[1] ?? m[3]
      if (url !== undefined) out.push(html`<button class="lk" data-url="${url}" title="${url}">${m[2]?.trim() || url}</button>`)
      else { const at = secs(m[4]); out.push(e && (!e.secs || at < e.secs) ? html`<button class="tc" data-at="${at}" title="Play from here">${m[4]}</button>` : html`${m[4]}`) }
    }
    if (from < s.length) out.push(html`${s.slice(from)}`)
    return out
  }
  const box = el`<div class="notes">${text.split('\n').map((s) => (s.trim() ? html`<p>${line(s)}</p>` : html`<p class="gap"></p>`))}</div>`
  for (const b of $$('.lk', box)) b.onclick = () => backend.openLink(b.dataset.url!)
  for (const b of $$('.tc', box)) b.onclick = () => go(Number(b.dataset.at))
  return box
}
/** Where the parts of an episode start, if its notes list them: at least three times, one after the other. */
export function partsOf(text: string, length: number): number[] {
  const l: number[] = []
  for (const s of text.split('\n')) { const m = /^[\s•([-]*((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)(?!\d)/.exec(s.replace(/\u0001[^\u0002]*\u0002|\u0003/g, '')); if (m) { const at = secs(m[1]); if (at < length && at > (l.at(-1) ?? -1)) l.push(at) } }
  return l.length > 2 ? l : []
}

/** The notes of whatever's asked for, once each while it's the latest. */
let kept: { id: number; text: Promise<string> } | null = null
export const notesFor = (e: Episode) => { if (kept?.id !== e.id) kept = { id: e.id, text: backend.notes(e.id).catch(() => '') }; return kept.text }
