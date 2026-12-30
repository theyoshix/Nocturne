// Lunaris's pane: what's been said, and what she'd like to do. Nothing in it moves unless she's busy, and she's still when nobody's talking.
import '../luna/lunaris.css'
import { alive, chosen, dress, place } from '../luna/art'
import type { Her } from '../luna/live'
import { who } from '../luna/who'
import { trackMenu } from '../actions'
import { $, $$, el, html, icon, long, many, time } from '../dom'
import { cover, total } from '../library'
import { ideas, luna, songs, type Bit, type Card } from '../lunaris'
import { onMenu, openMenu, type Item } from '../menu'
import { player } from '../player'
import { changed, moves, store } from '../store'
import type { View } from './view'

/** Her words: plain, but for gestures like *this*. */
const words = (s: string) => s.replace(/\*\*/g, '').split(/(\*[^*\n]+\*)/).map((x) => (/^\*[^*]+\*$/.test(x) ? html`<em>${x.slice(1, -1)}</em>` : html`${x}`))

/** Models to pick from, and the way to the rest of her settings. */
export const modelMenu = (): Item[] => {
  const now = luna.where(), l = luna.around ?? []
  return [
    ...l.flatMap((s): Item[] => s.models.slice(0, 12).map((m) => ({ say: m.name, note: s.name, on: now?.url === s.url && now.model === m.id, run: () => luna.use('here', s.url, m.id) }))),
    ...(l.length ? ['-' as const] : []), { say: 'Look again', run: () => void luna.look() }, { say: `${who.name} settings…`, run: () => luna.settings() },
  ]
}

function drawCard(c: Card): HTMLElement {
  const l = songs(c.ids), open = c.state === 'open', named = c.name !== undefined
  const e = el`<article class="cd ${c.state}"><header>${named && open ? html`<input type="text" maxlength="120" aria-label="Playlist name">` : html`<b>${c.name ?? c.title}</b>`}${c.ids.length > 0 && html`<small>${many(l.length, 'song')}, ${long(total(l))}</small>`}</header>${c.note && html`<p class="nt">${c.note}</p>`}${c.ids.length > 0 && html`<div class="sgs"></div>`}<footer></footer></article>`
  const name = e.querySelector('input'), list = e.querySelector('.sgs'), foot = $('footer', e)
  if (name) { name.value = c.name!; name.oninput = () => { c.name = name.value.trim() || c.name } }
  // A long one is shown whole, but only once it's asked for.
  const some = (all: boolean) => list?.replaceChildren(...(all ? l : l.slice(0, 60)).map((t) => {
    const r = el`<div class="tune"><img alt="" loading="lazy" src="${cover(t.album)}"><span><b>${t.title}</b><small>${t.artist}</small></span><time>${time(t.duration)}</time>${open && html`<button title="Leave out" aria-label="Leave out ${t.title}">${icon.close}</button>`}</div>`
    const x = r.querySelector('button')
    if (x) x.onclick = () => { c.ids = c.ids.filter((id) => id !== t.id); luna.say() }
    onMenu(r, () => trackMenu(t, () => player.play(songs(c.ids), c.ids.indexOf(t.id))))
    return r
  }), ...(!all && l.length > 60 ? [(() => { const b = el`<button class="mo-re">${many(l.length - 60, 'more song')}</button>`; b.onclick = () => some(true); return b })()] : []))
  some(false)
  const b = (say: string, run: () => void, main = false) => { const x = el`<button class="${main && 'go'}">${say}</button>`; x.onclick = run; foot.append(x); return x }
  if (open || c.state === 'busy') { const y = b(c.yes, () => void luna.decide(c, true), true) as HTMLButtonElement; y.disabled = c.state === 'busy' || (!l.length && !c.bare); (b(c.then ? 'Not now' : 'Discard', () => void luna.decide(c, false)) as HTMLButtonElement).disabled = c.state === 'busy' }
  else { foot.append(el`<span>${{ done: c.done, no: c.then ? 'Not allowed' : 'Discarded', undone: 'Undone', old: 'Replaced', open: '', busy: '' }[c.state]}</span>`); if (c.state === 'done' && c.undo) b('Undo', () => luna.undo(c)) }
  return e
}
function draw(b: Bit): HTMLElement {
  switch (b.k) {
    case 'you': return el`<p class="you">${b.text}</p>`
    case 'her': return el`<p class="her">${words(b.text)}</p>`
    case 'did': { const e = el`<p class="did">${b.text}</p>`; if (b.act) { const { say, run } = b.act, x = el`<button>${say}</button>`; x.onclick = () => { b.act = undefined; b.text = b.text.replace(/^Remembered/, 'Forgotten'); run(); luna.say() }; e.append(x) } return e }
    case 'oops': { const e = el`<p class="oops" role="alert"><span>${b.text}</span></p>`, x = (say: string, run: () => void) => { const y = el`<button>${say}</button>`; y.onclick = run; e.append(y) }; if (b.again) x('Try again', () => luna.again(b.again!)); if (b.settings) x('Settings', () => luna.settings()); return e }
    case 'card': return drawCard(b.card)
  }
}

export function lunaris(box: HTMLElement): View {
  box.append(el`<div class="lu"><figure><div><img alt="${who.name}"></div></figure>
    <div class="lu-bar"><i><img alt=""></i><span><b>${who.name}</b><button class="which" aria-haspopup="menu" title="Model"></button></span><button class="new" title="New chat" aria-label="New chat">${icon.add}</button></div>
    <div class="say" role="log" aria-label="Chat with ${who.name}"></div>
    <form><textarea rows="1" maxlength="4000" placeholder="Ask ${who.name}" aria-label="Ask ${who.name}"></textarea><button title="Send" aria-label="Send"></button></form></div>`)
  const say = $('.say', box), form = $('form', box), text = $<HTMLTextAreaElement>('textarea', box), go = $<HTMLButtonElement>('form button', box), which = $('.which', box), fresh = $<HTMLButtonElement>('.new', box)
  /** What each thing in the chat looked like when it was last drawn, so only what's different is drawn again. */
  let had: { b: Bit; key: string; e: HTMLElement }[] = [], asks: string[] | null = null, empty = ''
  const key = (b: Bit) => (b.k === 'card' ? `${b.card.state}:${b.card.ids.join()}:${!!b.card.undo}` : b.k === 'did' ? `${b.text}${!!b.act}` : b.text)

  /** Before anything's been said: what she needs, or what you could ask. */
  const hello = () => {
    const at = luna.where(), k = `${!!at}:${luna.around?.map((s) => s.url + s.models.length).join() ?? '?'}:${store.prefs.luna.from}`
    if (empty === k && say.querySelector('.hi')) return
    empty = k
    const e = el`<div class="hi"></div>`, b = (t: string, run: (x: HTMLElement) => void, cls = '') => { const x = el`<button class="${cls}">${t}</button>`; x.onclick = () => run(x); e.append(x) }
    if (at) { e.append(el`<p>What are we listening to?</p>`); for (const q of (asks ??= ideas())) b(q, () => void luna.send(q)) }
    else if (!luna.around) e.append(el`<p>Looking for a model on this PC…</p>`)
    else if (luna.around.some((s) => s.models.length)) { e.append(el`<p>Which model should ${who.name} use?</p><small>It runs on this PC. Nothing is sent anywhere.</small>`); for (const s of luna.around) for (const m of s.models.slice(0, 6)) b(`${m.name} · ${s.name}`, () => luna.use('here', s.url, m.id)); b('More…', () => luna.settings(), 'soft') }
    else { e.append(el`<p>${who.name} needs a language model.</p>`, el`<small>${luna.around.length ? `${luna.around[0].name} is running, but has no model yet. Download one there` : 'Start LM Studio, Ollama or KoboldCpp on this PC'}, then look again.</small>`); b('Look again', () => void luna.look()); b('Settings', () => luna.settings(), 'soft') }
    say.replaceChildren(e); had = []
  }
  // ---- the way she moves, while there's room for all of her
  const stand = $('figure div', box), still = $<HTMLImageElement>('figure img', box)
  let her: Her | null = null, of = '', turn = 0, waved = false, told: Bit | null = null
  const leave = () => { turn++; her?.off(); her = null; of = '' }
  const live = () => {
    const name = chosen()
    if (!stand.offsetWidth) return leave()
    place(stand, still, name)
    if (!alive(name) || store.prefs.artMoves === 'off' || !moves()) return leave()
    if (of === `:${name}`) return her?.size()
    leave(); of = `:${name}`
    const mine = turn
    // What's already been said isn't acted out again.
    told = luna.talk.at(-1) ?? null
    // The still picture has to be there first: she's put exactly where it is.
    void Promise.all([import('../luna/live'), still.decode().catch(() => {})]).then(([l]) => (mine === turn ? l.bring(stand, still, name, () => { if (mine === turn) { leave(); live() } }) : null)).then((h) => {
      if (mine !== turn) return h?.off()
      her = h
      if (!waved && !luna.talk.length) her?.hello()
      waved = true; act()
    }).catch((e) => { if (mine === turn) { her = null; console.warn('Lunaris stays still:', e) } })
  }
  const act = () => {
    if (!her) return
    const b = luna.talk.at(-1)
    if (b?.k === 'her' && b !== told) her.says(b.text); else if (b?.k !== 'her') { told = null; her.says('') }
    her.thinks(!!luna.busy && b?.k !== 'her' && luna.busy !== 'Waiting for you')
  }
  new ResizeObserver(live).observe(stand)
  stand.onclick = () => her?.poke()
  stand.onpointermove = (e) => her?.look({ x: e.clientX, y: e.clientY })
  stand.onpointerleave = () => her?.look(null)

  const near = () => say.scrollHeight - say.scrollTop - say.clientHeight < 60
  const build = (only = false) => {
    if (!box.offsetWidth) return
    act()
    const l = luna.talk, stay = !near()
    if (only) { const h = had.at(-1), b = l.at(-1); if (h && h.b === b && b.k === 'her') { h.e.innerHTML = html`${words(b.text)}`.html; h.key = b.text; if (!stay) say.scrollTop = say.scrollHeight; return } }
    const at = luna.where(), busy = !!luna.busy
    const p = store.prefs.luna
    which.textContent = at ? `${at.model.split('/').at(-1)!.replace(/\.gguf$/i, '')} · ${p.from === 'here' ? 'This PC' : at.name}` : 'No model'
    go.innerHTML = (busy ? icon.stop : icon.send).html; go.ariaLabel = go.title = busy ? 'Stop' : 'Send'; go.classList.toggle('busy', busy); go.disabled = !busy && !at
    text.disabled = !at; fresh.disabled = !l.length
    if (!l.length) return hello()
    asks = null
    if (!had.length) say.replaceChildren()
    const next = l.map((b, i) => { const h = had[i], k = key(b); return h && h.b === b && h.key === k ? h : { b, key: k, e: draw(b) } })
    next.forEach((n, i) => { const old = had[i]?.e; if (old === n.e) return; if (old?.isConnected) { const y = old.querySelector('.sgs')?.scrollTop ?? 0; old.replaceWith(n.e); const s = n.e.querySelector('.sgs'); if (s) s.scrollTop = y } else say.append(n.e) })
    for (const h of had.slice(next.length)) h.e.remove()
    had = next
    const old = say.querySelector('.now')
    if (busy) { const n = old ?? el`<p class="now"></p>`; n.textContent = `${luna.busy}…`; say.append(n) } else old?.remove()
    if (!stay || l.at(-1)?.k === 'you' || (l.at(-1)?.k === 'card' && busy)) say.scrollTop = say.scrollHeight
  }
  const tall = () => { text.style.height = '0'; text.style.height = `${Math.min(text.scrollHeight, 130)}px` }
  const send = () => { if (luna.busy || !text.value.trim()) return; const v = text.value; text.value = ''; tall(); void luna.send(v) }
  form.onsubmit = (e) => { e.preventDefault(); if (luna.busy) luna.stop(); else send() }
  text.oninput = () => { tall(); her?.listens() }
  text.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } else if (e.key === 'Escape' && luna.busy) { e.preventDefault(); luna.stop() } }
  fresh.onclick = () => { luna.fresh(); text.focus() }
  which.onclick = () => openMenu({ title: 'Model', items: modelMenu() }, which)
  onMenu(box, () => ({ title: who.name, items: [{ say: 'New chat', off: !luna.talk.length, run: () => luna.fresh() }, { say: 'Model', more: modelMenu }, { say: `${who.name} settings…`, run: () => luna.settings() }] }))
  const art = () => { dress(still, 'body'); const laid = still.onload; still.onload = (e) => { laid?.call(still, e); live() }; dress($<HTMLImageElement>('.lu-bar img', box), 'face'); live() }
  art()
  luna.subs.add(build)
  changed.add((kind, k) => { if (kind !== 'prefs') return; if (k === 'luna') build(); else if (k === 'art' || k === 'artCrops') art(); else if (k === 'artMoves' || k === 'glide') live() })
  // Nothing's looked for until she's first on screen.
  const seen = () => { build(); tall(); if (box.offsetWidth && !luna.around) void luna.look() }
  return { size: seen, fresh: () => { if ($$('.cd', say).length || !luna.talk.length) build() } }
}
