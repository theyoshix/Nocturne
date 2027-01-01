// Lunaris's settings: which model she uses, what she may do, and what leaves this PC. Also the window that shows a request before it goes.
import { addArt, alive, built, chosen, dress, dropArt, frameArt } from './art'
import { addMascot, become, cast, who } from './who'
import { sure } from '../ask'
import { lay } from '../crop'
import { backend, type Model } from '../backend'
import { $, $$, el, html, icon, many, tell } from '../dom'
import { CLOUDS, luna, sentence, type Can, type From, type Luna, type May } from '../lunaris'
import { button, choice, text, toggle, type Bind, type Control } from '../settings/controls'
import type { Card, Page, Row } from '../settings/pages'
import { moves, PREFS, setPrefs, store, type Prefs } from '../store'

const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`)
const p = () => store.prefs.luna, put = (v: Partial<Luna>) => setPrefs({ luna: { ...p(), ...v } })
/** Where the models are, going by what's chosen, whether or not one's been picked. */
const spot = () => { const { from, other, way } = p(); return from === 'here' ? null : from === 'other' ? { url: other, way } : CLOUDS[from] }

/** Shows everything that's about to be sent, exactly as it'll be sent. */
luna.show = (host, body) => new Promise((done) => {
  const d = el<HTMLDialogElement>`<dialog class="smart sending" aria-label="Send this?"><header><h2>Send this to ${host}?</h2></header><pre tabindex="0"></pre><footer><button value="no">Don’t send</button><button value="all">Send, and don’t ask again in this chat</button><button value="send" class="yes">Send</button></footer></dialog>`
  $('pre', d).textContent = JSON.stringify(JSON.parse(body), null, 2)
  for (const b of $$<HTMLButtonElement>('button', d)) b.onclick = () => d.close(b.value)
  const back = document.activeElement
  d.onclose = () => { d.remove(); if (back instanceof HTMLElement) back.focus({ preventScroll: true }); done((d.returnValue || 'no') as 'send' | 'all' | 'no') }
  document.body.append(d); d.showModal(); $('.yes', d).focus()
  // What's new is at the end.
  $('pre', d).scrollTop = 1e9
})

const stage = (): Control => {
  const e = el`<div class="s-luna"><i><img alt=""></i><div><h3>${who.name}</h3><p></p><small></small></div></div>`
  return { e, read() { dress($<HTMLImageElement>('img', e), 'body', chosen(), 0.62); const at = luna.where(); $('p', e).textContent = at?.model ?? 'No model chosen'; $('small', e).textContent = !at ? '' : p().from === 'here' ? `${at.name}, on this PC` : at.name } }
}

/** Models at an address, asked for once, and what went wrong if it did. */
const lists = new Map<string, Model[] | string>()
export function lunarisPage(refresh: () => void, small: Card[]): Page {
  const load = async () => { const s = spot(); if (!s?.url) return; lists.set(s.url, 'Loading…'); refresh(); lists.set(s.url, await backend.aiModels(s.way, s.url).catch((e) => sentence(e))); refresh() }
  const models = (): Control => {
    const e = el`<div class="mods"></div>`
    let had = ''
    const group = (l: Model[], from: From, url: string) => { const g = el`<div class="of" role="radiogroup" aria-label="Model">${l.map((m) => html`<button role="radio" data-m="${m.id}" title="${m.id}">${m.name}</button>`)}</div>`; for (const b of $$('button', g)) { b.ariaChecked = String(p().models[url] === b.dataset.m && (from !== 'here' || p().here === url)); b.onclick = () => luna.use(from, url, b.dataset.m!) } return g }
    return { e, read() {
      if (!luna.around && p().from === 'here') void luna.look().then(refresh)
      const s = spot(), key = JSON.stringify([p(), luna.around, s && lists.get(s.url)])
      if (key === had) return
      had = key
      if (!s) {
        if (!luna.around) return e.replaceChildren(el`<p>Looking…</p>`)
        const b = el`<button class="bt">Look again</button>`
        b.onclick = () => { luna.around = null; refresh() }
        return e.replaceChildren(...(luna.around.length ? luna.around.map((x) => { const d = el`<div><h4>${x.name}</h4></div>`; d.append(x.models.length ? group(x.models, 'here', x.url) : el`<p>Running, but it has no models yet.</p>`); return d }) : [el`<p>None found. Start LM Studio, Ollama or KoboldCpp, then look again.</p>`]), el`<div></div>`), void e.lastElementChild!.append(b)
      }
      const l = lists.get(s.url), b = el`<button class="bt">${Array.isArray(l) ? 'Reload' : 'Load models'}</button>`, d = el`<div></div>`
      ;(b as HTMLButtonElement).disabled = !s.url || l === 'Loading…'; b.onclick = () => void load(); d.append(b)
      const now = p().models[s.url]
      e.replaceChildren(...(Array.isArray(l) ? [l.length ? group(l, p().from, s.url) : el`<p>No models there.</p>`] : [...(l ? [el`<p>${l}</p>`] : []), ...(now ? [group([{ id: now, name: now }], p().from, s.url)] : [])]), d)
    } }
  }
  const key = (): Control => {
    const e = el`<div class="key"></div>`
    let at = '', has: boolean | null = null, had = ''
    const draw = () => {
      if (has) { const b = el`<button class="bt">Remove</button>`; b.onclick = () => void backend.aiKey(at, null).then(() => { has = false; draw() }, oops); return e.replaceChildren(el`<span>Saved in Windows</span>`, b) }
      const i = el<HTMLInputElement>`<input type="password" autocomplete="off" maxlength="2000" placeholder="API key" aria-label="API key">`, b = el`<button class="bt">Save</button>`
      const keep = () => { const v = i.value.trim(), url = at; if (!v) return; i.value = ''; void backend.aiKey(url, v).then(() => { if (at === url) { has = true; draw(); void load() } }, oops) }
      b.onclick = keep; i.onkeydown = (x) => { if (x.key === 'Enter') { x.preventDefault(); keep() } }
      e.replaceChildren(i, b)
    }
    return { e, read() { at = spot()?.url ?? ''; if (at === had) return; had = at; has = false; draw(); if (at) void backend.aiPlace(at).then((x) => { if (had === at) { has = x.key; draw() } }, () => {}) } }
  }
  const notes = (): Control => {
    const e = el`<div class="notes"></div>`
    let had = '-'
    return { e, read() {
      const k = JSON.stringify(luna.notes)
      if (k === had) return
      had = k
      e.replaceChildren(...(luna.notes.length ? luna.notes.map((n) => { const r = el`<div><span>${n}</span><button title="Forget" aria-label="Forget this">${icon.close}</button></div>`; $('button', r).onclick = () => { luna.keep(luna.notes.filter((x) => x !== n)); refresh() }; return r }) : [el`<p>Nothing remembered.</p>`]))
    } }
  }
  const pictures = (): Control => {
    const e = el`<div class="walls arts"></div>`
    let had = ''
    return { e, read() {
      const { arts, artCrops } = store.prefs, key = JSON.stringify([arts, artCrops])
      if (key !== had) {
        had = key
        const more = el`<button>Add…</button>`
        more.onclick = () => void addArt().catch(oops)
        e.replaceChildren(...[...built(), ...arts].map((n) => {
          const w = el`<span><button aria-label="${who.own[n]?.say ?? 'Picture'}" data-a="${n}"><img alt=""></button><div class="on"><button class="rm cr" title="Crop" aria-label="Crop picture">${icon.crop}</button>${!who.own[n] && html`<button class="rm" title="Remove" aria-label="Remove picture">${icon.close}</button>`}</div></span>`
          dress($<HTMLImageElement>('img', w), 'body', n)
          $('button', w).onclick = () => setPrefs({ art: n })
          $('.cr', w).onclick = () => void frameArt(n).catch(oops)
          const x = w.querySelector<HTMLElement>('.rm:not(.cr)')
          if (x) x.onclick = () => void dropArt(n).catch(oops)
          return w
        }), more)
      }
      for (const b of $$('[data-a]', e)) b.ariaPressed = String(b.dataset.a === chosen())
    } }
  }
  /** Who's here. Another one brings everything along: name, pictures, background and looks. */
  const mascots = (): Control => {
    const e = el`<div class="walls arts cast"></div>`, more = el`<button>Add…</button>`
    more.onclick = () => void addMascot().catch(oops)
    e.append(...cast.map((m) => {
      const w = el`<span><button data-m="${m.id}" aria-label="${m.name}"><img alt=""><b>${m.name}</b></button>${m.id && html`<div class="on"><button class="rm" title="Remove" aria-label="Remove ${m.name}">${icon.close}</button></div>`}</span>`, i = $<HTMLImageElement>('img', w), b = $('button', w), x = w.querySelector<HTMLElement>('.rm')
      i.onload = () => lay(i, m.face); i.src = m.src
      b.ariaPressed = String(m.id === who.id)
      b.onclick = () => { if (m.id !== who.id) void become(m.id).catch(oops) }
      if (x) x.onclick = () => void sure(`Remove ${m.name}?`, 'The file it came from stays where it is.', 'Remove').then(async (y) => { if (!y) return; await backend.dropMascot(m.id); if (m.id === who.id) await become(''); else w.remove() }).catch(oops)
      return w
    }), more)
    return { e, read() {} }
  }
  const bind = <K extends keyof Luna>(k: K): Bind<Luna[K]> => ({ get: () => p()[k], set: (v) => put({ [k]: v }), first: PREFS.luna[k] })
  const row = <T>(name: string, note: Row['note'], b: Bind<T>, make: (b: Bind<T>) => Control, more: Partial<Row> = {}): Row => ({ name, note, make: () => make(b), undo: { changed: () => b.get() !== b.first, back: () => b.set(b.first, true) }, ...more })
  const may = (k: Can, name: string, note: string, also: string) => row<May>(name, note, { get: () => p().can[k], set: (v) => put({ can: { ...p().can, [k]: v } }), first: PREFS.luna.can[k] }, (b) => { const c = choice(b, [['on', 'Allow'], ['ask', 'Ask'], ['off', 'Off']]); c.e.classList.add('may'); return c }, { also: `permission allow ask ${also}` })
  const local: Bind<boolean> = { get: () => !luna.cloud, set: (on) => void luna.allow(!on).then(() => { if (on && p().from in CLOUDS) put({ from: 'here' }); refresh() }, oops), first: true }
  const away = () => p().from !== 'here'
  luna.subs.add((t) => { if (!t) refresh() })
  return {
    id: 'lunaris', name: who.name, icon: 'lunaris', say: () => (!luna.where() ? 'No model' : p().from === 'here' ? 'This PC' : luna.where()!.name), stage, cards: [
      { title: 'Mascot', wide: true, rows: [{ name: 'Mascot', note: 'Changes the name, pictures, background and colors. Add one with a .mascot file.', under: true, make: mascots, also: 'lunaris skin character companion theme add file' }] },
      ...small,
      { title: 'Permissions', rows: [
        may('search', 'Search', 'Titles, artists, albums, genres, plays and ratings.', 'library look'), may('lists', 'Playlists', 'New ones, and adding to yours.', 'create'), may('queue', 'Queue', 'Adding songs, and changing what comes next.', 'next'), may('play', 'Playback', 'Play, pause and skip. Volume, shuffle, hearts and other small things never ask, and have an Undo.', 'control'),
        may('app', 'Nocturne', 'Looks, panes, arrangements, visualizers and the small windows. Each has an Undo.', 'app layout show open'),
        { name: 'Never allowed', note: 'Files, tags, deleting anything, and all other settings.', make: () => ({ e: el`<span></span>`, read() {} }), also: 'permission security' },
      ] },
      { title: 'Conversation', rows: [
        row<Luna['chat']>('Replies', 'Short sticks to your music. Chatty talks about anything. You can ask for either in the chat.', bind('chat'), (b) => { const c = choice(b, [['short', 'Short'], ['chatty', 'Chatty']]); c.e.classList.add('may'); return c }, { also: 'talk personality chat tone verbose' }),
      ] },
      { title: 'Memory', rows: [
        row('Memory', 'Notes about your taste, for later chats. Chats aren’t saved.', bind('remember'), toggle, { also: 'remember history notes' }),
        { name: 'Notes', note: '', under: true, when: () => p().remember || luna.notes.length > 0, make: notes, also: 'remember forget' },
        { name: 'Forget everything', note: '', when: () => luna.notes.length > 0, make: () => button('Forget…', () => void sure('Forget everything?', `${many(luna.notes.length, 'note')} will be deleted.`, 'Forget').then((y) => { if (y) { luna.keep([]); refresh() } })), also: 'wipe clear delete memory' },
      ] },
      { title: 'Language model', wide: true, rows: [
        row('Local models only', 'This PC and your own network.', local, toggle, { also: 'cloud online internet offline claude openai privacy' }),
        row('Review cloud requests', 'Shows what will be sent before it leaves.', bind('review'), toggle, { when: () => luna.cloud, also: 'confirm ask send online privacy' }),
        // The ones on the internet are only here once they're allowed.
        { ...row<From>('Source', () => '', bind('from'), (b) => { const all = choice(b, [['here', 'This PC'], ['other', 'Address'], ['claude', 'Claude'], ['openai', 'OpenAI'], ['router', 'OpenRouter']]); return { e: all.e, read() { all.read(); $$('button', all.e).forEach((x, i) => (x.hidden = i > 1 && !luna.cloud)) } } }, { also: 'llm ai language model provider lm studio ollama koboldcpp claude openai openrouter server' }) },
        row('Address', 'Such as http://192.168.1.20:1234/v1', bind('other'), (b) => text({ ...b, set: (v) => b.set(v.trim().replace(/\/+$/, ''), true) }, 'http://'), { under: true, when: () => p().from === 'other', also: 'url endpoint server' }),
        row('Type', '', bind('way'), (b) => choice(b, [['openai', 'OpenAI-compatible'], ['claude', 'Claude']]), { when: () => p().from === 'other', also: 'api format' }),
        { name: 'API key', note: () => (p().from === 'other' ? 'Only if the server needs one. Over plain http, it’s only sent to this PC.' : 'Kept in Windows Credential Manager and only sent to this server.'), under: true, when: away, make: key, also: 'token password secret' },
        { name: 'Models', note: `${who.name} needs one that can use tools.`, under: true, make: models, also: 'llm ai language model choose' },
      ] },
      { title: 'Picture', wide: true, rows: [{ name: `${who.name}’s picture`, note: 'A transparent PNG or WebP, or a Vis Anima model.', under: true, make: pictures, also: 'art portrait avatar image face character anima model live2d' },
        row<Prefs['artMoves']>('Motion', () => (moves() ? '' : 'Animations are off, so she stays still.'), { get: () => store.prefs.artMoves, set: (v) => setPrefs({ artMoves: v }), first: PREFS.artMoves }, (b) => choice(b, [['talk', 'While talking'], ['always', 'Always'], ['off', 'Off']]), { when: () => alive(), also: 'live animate move dance gesture vis anima' })] },
    ],
  }
}
