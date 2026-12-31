// The picture at the top of each page. It shows what the settings under it do, and is only drawn again when something changes.
import { $, $$, el, fit, html, icon, long, many } from '../dom'
import { backend } from '../backend'
import { equalizer } from '../eqedit'
import { ACTS, keyOf, sayKey, sayKeys } from '../keys'
import { meets } from '../journey'
import { cover, lib, total, type Track } from '../library'
import { player, shapeOf, wantShapes } from '../player'
import { pods } from '../podcasts'
import { steps, untouched, type Step } from '../route'
import { moves, setPrefs, store } from '../store'
import { current, dress, ink, LOOKS, type LookId } from '../theme'
import { lineNow, words } from '../words'
import { portrait } from '../luna/sitting'
import { dressed, pose, SIT, who, worn } from '../luna/who'
import { choice, type Control } from './controls'
import { SCENES, sceneIds, sceneOr } from '../visual'
import { PICTURES } from '../visual/gallery'

/** Covers, most played first, behind the numbers. */
export function library(): Control {
  const e = el`<div class="s-lib"><div class="cvs" aria-hidden="true"></div><dl></dl></div>`
  let had = ''
  return { e, read() {
    const key = `${lib.all.length}:${lib.albums.length}`
    if (key === had) return
    had = key
    const plays = new Map(lib.albums.map((a) => [a, a.tracks.reduce((s, t) => s + t.plays, 0)])), l = [...lib.albums].sort((a, b) => plays.get(b)! - plays.get(a)!).slice(0, 36)
    $('.cvs', e).replaceChildren(...l.map((a) => el`<img alt="" src="${cover(a)}">`))
    const n = (v: string, say: string) => html`<div><dt>${say}</dt><dd>${v}</dd></div>`
    $('dl', e).innerHTML = html`${[n(lib.all.length.toLocaleString(), 'songs'), n(lib.albums.length.toLocaleString(), 'albums'), n(new Set(lib.all.map((t) => t.artist)).size.toLocaleString(), 'artists'), n(long(total(lib.all)), 'of music')]}`.html
  } }
}

/** The shows you follow, behind what there is to hear of them. */
export function shows(): Control {
  const e = el`<div class="s-lib"><div class="cvs" aria-hidden="true"></div><dl></dl></div>`
  return { e, read() {
    const l = pods.shows.filter((s) => s.cover), n = (v: string, say: string) => html`<div><dt>${say}</dt><dd>${v}</dd></div>`, sum = (f: (s: (typeof l)[0]) => number) => pods.shows.reduce((a, s) => a + f(s), 0).toLocaleString()
    if ($('.cvs', e).children.length !== l.length) $('.cvs', e).replaceChildren(...l.slice(0, 36).map((s) => el`<img alt="" src="${backend.cover(s.cover, 128)}">`))
    $('dl', e).innerHTML = html`${[n(pods.shows.length.toLocaleString(), 'podcasts'), n(sum((s) => s.fresh), 'new'), n(sum((s) => s.got), 'downloaded'), n(long(pods.wait.filter((x) => x.got || x.place).reduce((a, x) => a + x.secs - x.place, 0)), 'to hear')]}`.html
  } }
}

/** The end of this song and the start of the next, the way they'll really meet. */
export function joining(): Control {
  const e = el`<div class="s-join"><canvas></canvas><p class="a"></p><p class="b"></p><p class="c"></p></div>`, cv = $<HTMLCanvasElement>('canvas', e), [a, b, says] = $$('p', e)
  const draw = () => {
    const x = player.queue[player.i] ?? lib.items[0], y = player.queue[player.i + 1] ?? lib.items[lib.at(x) + 1], { between, cross, mix, gap, cross_album } = store.audio
    a.textContent = x ? x.title : 'This song'; b.textContent = y ? y.title : 'The next one'
    const same = !!x && !!y && x.album === y.album && !cross_album && between !== 'straight', mixed = between === 'mix' && !!x && !!y && meets(x.bpm, y.bpm)
    // How many bars it'll be is only settled once both have been listened to. This is what's usual.
    const over = same || between === 'straight' ? 0 : mixed ? ({ short: 8, auto: 16, long: 32 }[mix] * 60) / x.bpm : between === 'gap' ? -gap : cross
    says.textContent = same ? 'Same album: gapless' : mixed ? `Mix, ${{ short: '1 or 2', auto: '1 to 8', long: '4 or 8' }[mix]} bars` : between === 'mix' ? `${x?.bpm && y?.bpm ? 'Tempos too far apart' : 'No steady beat'}: ${cross} s crossfade` : over > 0 ? `${over} s crossfade` : over < 0 ? `${gap} s gap` : 'Gapless'
    if (x && y) wantShapes('join', [x, y])
    if (!cv.offsetWidth) return
    const [c, w, h] = fit(cv), SEEN = 46, mid = h / 2, k = w / SEEN, end = SEEN / 2 + over / 2, start = end - over, bar = 0.5
    const wave = (t: Track | undefined, at: number) => { const s = t && shapeOf(t); return t && s?.length ? (s[Math.min(s.length - 1, Math.max(0, Math.floor((at / t.duration) * s.length)))] / 255) : 0.12 + 0.3 * Math.abs(Math.sin(at * 1.7) * Math.cos(at * 0.6)) }
    const fade = (at: number) => (over > 0 && at > start && at < end ? (at - start) / over : at < end ? 0 : 1)
    if (over) { c.fillStyle = ink('curve-grid'); c.fillRect(Math.min(start, end) * k, 0, Math.abs(over) * k, h) }
    if (mixed && !same) { c.fillStyle = ink('fade-new'); for (let t = start; t <= end + 0.01; t += 240 / x!.bpm) c.fillRect(Math.round(t * k), mid - 7, 2, 14) }
    for (let at = 0; at < SEEN; at += bar) {
      // This song above the line, the next one below it, so both can be seen where they overlap.
      if (at < end) { const v = wave(x, (x?.duration ?? 200) - (end - at)) * Math.cos((fade(at) * Math.PI) / 2) * (mid - 36); c.fillStyle = ink('fade-old'); c.fillRect(at * k, mid - 1 - v, bar * k - 2, v) }
      if (at >= start) { const v = wave(y, at - start) * Math.sin(((over > 0 ? fade(at) : 1) * Math.PI) / 2) * (mid - 36); c.fillStyle = ink('fade-new'); c.fillRect(at * k, mid + 1, bar * k - 2, v) }
    }
    c.fillStyle = ink('curve-grid'); c.fillRect(0, mid - 1, w, 2)
    if (over > 0) for (const [color, f, up] of [[ink('fade-old'), Math.cos, -1], [ink('fade-new'), Math.sin, 1]] as const) { c.strokeStyle = color; c.lineWidth = 2.5; c.beginPath(); for (let i = 0; i <= 24; i++) c.lineTo((start + (over * i) / 24) * k, mid + up * f((i / 24) * (Math.PI / 2)) * (mid - 32)); c.stroke() }
  }
  return { e, read: draw }
}

/** Everything the sound goes through on its way out. What changes it is lit. */
export function path(go: (page: string, row?: string) => void): Control {
  const e = el`<div class="s-path"><div class="steps"></div><p></p></div>`
  const to: Record<Step['id'], [string, string?]> = { file: ['about'], sing: ['lyrics'], speed: ['podcasts', 'Speed'], level: ['sound', 'Leveling'], eq: ['eq'], volume: ['sound', 'Volume curve'], mixer: ['sound', 'Mode'], device: ['sound', 'Device'] }
  return { e, read() {
    const l = steps()
    $('.steps', e).replaceChildren(...l.flatMap((s, i) => { const b = el<HTMLButtonElement>`<button class="${s.changes && 'lit'}" ${s.id === 'file' && html`disabled`}><small>${s.name}</small><b>${s.say}</b></button>`; b.onclick = () => { const { eq_on, mono, feed, balance } = store.audio; go(...(s.id === 'eq' && !eq_on && (mono || feed || balance) ? (['sound', mono ? 'Mono' : feed ? 'Crossfeed' : 'Balance'] as [string, string]) : to[s.id])) }; return i ? [el`<i class="${l[i - 1].changes && 'lit'}"></i>`, b] : [b] }))
    const does = l.filter((s) => s.changes).map((s) => (s.id === 'mixer' ? (store.audio.mode === 'shared' ? 'Windows’ mixer' : 'the device’s own format') : s.name.toLowerCase()))
    $('p', e).textContent = !player.track ? 'Play a song to see its signal path.' : untouched() ? 'Bit-perfect' : does.length ? `Changed by ${does.length > 1 ? `${does.slice(0, -1).join(', ')} and ${does.at(-1)}` : does[0]}` : 'No processing'
  } }
}

export function eq(): Control { const { box, draw } = equalizer(); new ResizeObserver(draw).observe(box); return { e: box, read: draw } }

/** A few real lines, looking the way the Lyrics pane will. */
export function sample(): Control {
  const e = el`<div class="s-words"></div>`, SOME = ['Streetlight folding into the rain', 'I left my name on the last train', 'Every window hums a different key']
  return { e, read() {
    const { lyricSize, lyricAlign, lyricWords } = store.prefs, at = Math.max(1, lineNow()), own = words.lines.slice(at - 1, at + 2).map((l) => l.text || '♪'), l = own.length === 3 ? own : SOME
    e.style.setProperty('--at-size', `${lyricSize}px`); e.classList.toggle('middle', lyricAlign === 'middle')
    const bits = l[1].split(' '), k = Math.floor(bits.length / 2)
    e.replaceChildren(el`<p>${l[0]}</p>`, el`<p class="on">${lyricWords ? bits.map((w, i) => html`<i class="${i < k ? 'was' : i === k ? 'now' : ''}">${w} </i>`) : l[1]}</p>`, el`<p>${l[2]}</p>`)
  } }
}

/** Every look, wearing its own colors. */
export function looks(wear: (id: LookId) => void): Control {
  const e = el`<div class="s-looks" role="radiogroup" aria-label="Look">${Object.entries(LOOKS).map(([k, l]) => html`<button role="radio" data-l="${k}"><span class="mini" aria-hidden="true"><u></u><s><i></i><i class="on"></i><i></i><i></i></s><s><img alt=""><em></em></s><q></q></span><b>${l.name}</b></button>`)}</div>`
  const l = $$('[data-l]', e)
  for (const b of l) b.onclick = () => wear(b.dataset.l as LookId)
  return { e, read() {
    const t = player.track ?? lib.items[0]
    for (const b of l) { const on = b.dataset.l === current(), i = $<HTMLImageElement>('img', b); b.ariaChecked = String(on); dress($('.mini', b), b.dataset.l as LookId); i.hidden = !t; if (t && i.src !== cover(t.album)) i.src = cover(t.album) }
  } }
}

const BOARD: [string, number?][][] = [
  [['Escape', 1.3], ...Array.from({ length: 12 }, (_, i): [string] => [`F${i + 1}`]), ['Delete', 1.3]],
  [['Backquote'], ...'1234567890'.split('').map((d): [string] => [`Digit${d}`]), ['Minus'], ['Equal'], ['Backspace', 2]],
  [['Tab', 1.5], ...'QWERTYUIOP'.split('').map((d): [string] => [`Key${d}`]), ['BracketLeft'], ['BracketRight'], ['Backslash', 1.5]],
  [['CapsLock', 1.8], ...'ASDFGHJKL'.split('').map((d): [string] => [`Key${d}`]), ['Semicolon'], ['Quote'], ['Enter', 2.3]],
  [['ShiftLeft', 2.3], ...'ZXCVBNM'.split('').map((d): [string] => [`Key${d}`]), ['Comma'], ['Period'], ['Slash'], ['ArrowUp'], ['ShiftRight', 1.8]],
  [['ControlLeft', 1.5], ['MetaLeft', 1.3], ['AltLeft', 1.3], ['Space', 5.6], ['AltRight', 1.3], ['ArrowLeft'], ['ArrowDown'], ['ArrowRight'], ['ControlRight', 1.4]],
]
const CAPS: Record<string, string> = { Escape: 'Esc', Delete: 'Del', Backspace: '⌫', Tab: 'Tab', CapsLock: 'Caps', Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Win', AltLeft: 'Alt', AltRight: 'Alt', Space: '' }
/** Every visualizer, for the pane or the Theater. */
export function scenes(): Control {
  const e = el`<div class="s-vis"><div></div><div role="radiogroup" aria-label="Visualizer"></div></div>`, l = sceneIds()
  let where: 'vis' | 'hall' = 'vis'
  const place = choice<'vis' | 'hall'>({ get: () => where, set: (v) => { where = v; read() }, first: 'vis' }, [['vis', 'Pane'], ['hall', 'Theater']])
  place.e.ariaLabel = 'Where'
  e.firstElementChild!.replaceWith(place.e)
  const tiles = l.map((id) => { const b = el`<button class="tile" role="radio"><img alt="" draggable="false" src="${PICTURES[id] ?? ''}"><b>${SCENES[id].name}</b></button>`; b.onclick = () => setPrefs({ [where]: id }); return b })
  e.lastElementChild!.append(...tiles)
  function read() { place.read(); const now = sceneOr(store.prefs[where], 'cover'); tiles.forEach((b, i) => (b.ariaChecked = String(l[i] === now))) }
  return { e, read }
}

/** A keyboard with everything that does something lit up. */
export function keyboard(): Control {
  const e = el`<div class="s-keys"><div aria-hidden="true">${BOARD.map((r) => html`<div>${r.map(([c, w]) => html`<span data-c="${c}" style="flex-grow:${w ?? 1}"></span>`)}</div>`)}</div><p></p></div>`, says = $('p', e)
  let uses = new Map<string, string[]>()
  const rest = () => (says.textContent = 'Hover a lit key to see what it does.')
  for (const k of $$('[data-c]', e)) { k.onpointerenter = () => { const l = uses.get(k.dataset.c!); if (l) says.textContent = l.join('  ·  ') }; k.onpointerleave = rest }
  return { e, read() {
    uses = new Map()
    const add = (c: string, say: string) => { const code = c.split('+').at(-1)!; uses.set(code, [...(uses.get(code) ?? []), `${sayKeys(c).join(' ')}: ${say}`]) }
    for (const [id, a] of Object.entries(ACTS)) { if (keyOf(id)) add(keyOf(id), a.name); if (store.options.keys[id]) add(store.options.keys[id], `${a.name}, anywhere`) }
    const mods = new Set([...Object.keys(ACTS).map(keyOf), ...Object.values(store.options.keys)].flatMap((c) => c.split('+').slice(0, -1))), mod: Record<string, string> = { ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', ShiftLeft: 'Shift', ShiftRight: 'Shift', MetaLeft: 'Super' }
    for (const k of $$('[data-c]', e)) { const c = k.dataset.c!; k.textContent = CAPS[c] ?? sayKey(c); k.className = uses.has(c) ? 'lit' : mods.has(mod[c]) ? 'half' : '' }
    rest()
  } }
}

/** The small window over a game, as see-through as it's set to get. */
export function floating(): Control {
  const e = el`<div class="s-tiny" aria-hidden="true"><svg viewBox="0 0 800 160" preserveAspectRatio="none"><path d="M0 60L90 24 160 66 250 10 340 70 430 34 520 76 620 20 700 58 800 30V160H0z"/><path class="near" d="M0 120L120 84 210 118 330 90 450 128 560 96 690 124 800 100V160H0z"/></svg><div class="fl"><img alt=""><img class="pk" alt="" ><span><b></b><small></small></span><i></i><ul></ul></div><p></p></div>`
  return { e, read() {
    const p = store.prefs, t = player.track ?? lib.items[0], i = $<HTMLImageElement>('img', e), box = $('.fl', e)
    i.hidden = !t; if (t) i.src = cover(t.album)
    $('b', e).textContent = t?.title ?? 'Nothing playing'; $('small', e).textContent = t?.artist ?? ''
    box.classList.toggle('mini-one', p.tiny === 'mini'); box.style.opacity = String(p.fade ? p.fadeTo : 1)
    const her = pose(), pk = $<HTMLImageElement>('.pk', e)
    pk.hidden = !p.peek || p.tiny === 'mini' || !her
    if (her && pk.dataset.of !== her.file + (her.file === SIT ? worn() : '')) { pk.dataset.of = her.file + (her.file === SIT ? worn() : ''); pk.className = `pk${her.file === SIT ? ' sits' : her.file ? ' up' : ''}`; if (her.file === SIT) void portrait(dressed(who).small!, dressed(who).dry).then((s) => { if (pk.dataset.of?.startsWith(SIT)) pk.src = s }, () => {}); else pk.src = her.src }
    $('ul', e).replaceChildren(...(player.queue.length ? player.queue.slice(player.i + 1, player.i + 4) : lib.items.slice(1, 4)).map((x) => el`<li>${x.title}</li>`))
    $('p', e).textContent = `${p.fade ? `Fades after ${p.fadeAfter} s` : 'Always solid'}${p.through ? ', clickthrough' : ''}`
  } }
}

/** A small Windows desktop with Nocturne in all the places it shows up. */
export function desktop(): Control {
  const e = el`<div class="s-desk" aria-hidden="true"><div class="win"><span class="mini"><u></u><s><i></i><i class="on"></i><i></i><i></i></s><s><img alt=""><em></em></s><q></q></span></div><div class="fly"><img alt=""><span><b></b><small></small><i>${icon.prev}${icon.play}${icon.next}</i></span></div><div class="task"><span class="start"></span><span class="app"><i></i></span><span class="app no"></span><span class="app no"></span><span class="gap"></span><span class="dot"></span><time></time></div><p></p></div>`
  return { e, read() {
    const { options: o, prefs: p } = store, t = player.track ?? lib.items[0], hides = o.close === 'hide' || o.min === 'hide'
    $('.fly', e).classList.toggle('off', !o.media); $('.dot', e).classList.toggle('off', !(o.tray || hides))
    $('.app i', e).style.transform = `scaleX(${p.taskbar ? (player.track?.duration ? player.t / player.track.duration : 0.4) : 0})`
    for (const i of $$<HTMLImageElement>('img', e)) { i.hidden = !t; if (t) i.src = cover(t.album) }
    $('.fly b', e).textContent = t?.title ?? 'Nothing playing'; $('.fly small', e).textContent = t?.artist ?? ''
    $('time', e).textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    $('p', e).textContent = [o.boot ? (o.quiet && (o.tray || hides) ? 'Starts minimized with Windows' : 'Starts with Windows') : '', o.close === 'hide' ? 'Closes to tray' : 'Closes fully'].filter(Boolean).join(', ')
  } }
}

/** The phone's player, with what's on. */
export function pocket(): Control {
  const e = el`<div class="s-phone" aria-hidden="true"><div class="ph"><img class="far" alt=""><img alt=""><b></b><small></small><s><i></i></s><q>${icon.prev}<u>${icon.play}</u>${icon.next}</q></div><p></p></div>`
  return { e, read() {
    const t = player.track ?? lib.items[0], o = store.options
    for (const i of $$<HTMLImageElement>('img', e)) { i.hidden = !t; if (t) i.src = cover(t.album, 640) }
    $('b', e).textContent = t?.title ?? 'Nothing playing'; $('small', e).textContent = t?.artist ?? ''
    $('i', e).style.transform = `scaleX(${player.track?.duration ? player.t / player.track.duration : 0.4})`
    $('.ph', e).classList.toggle('off', !o.phone); $('p', e).textContent = o.phone ? 'On' : 'Off'
  } }
}

/** What you've listened to. */
export function heard(): Control {
  const e = el`<div class="s-heard"><div class="tops"></div><dl></dl></div>`
  return { e, read() {
    const plays = lib.all.reduce((s, t) => s + t.plays, 0), time = lib.all.reduce((s, t) => s + t.plays * t.duration, 0), by = new Map<string, { n: number; t: Track }>()
    for (const t of lib.all) if (t.plays) { const x = by.get(t.artist); if (!x) by.set(t.artist, { n: t.plays, t }); else { x.n += t.plays; if (t.plays > x.t.plays) x.t = t } }
    const tops = [...by].sort((a, b) => b[1].n - a[1].n).slice(0, 5), n = (v: string, say: string) => html`<div><dt>${say}</dt><dd>${v}</dd></div>`
    $('.tops', e).replaceChildren(...tops.map(([who, x]) => el`<figure><img alt="" src="${cover(x.t.album, 640)}"><figcaption><b>${who}</b>${many(x.n, 'play')}</figcaption></figure>`))
    $('dl', e).innerHTML = html`${[n(plays.toLocaleString(), 'songs played'), n(long(time), 'of listening'), n(lib.all.filter((t) => t.love).length.toLocaleString(), 'hearts'), n(lib.all.filter((t) => !t.plays).length.toLocaleString(), 'never played')]}`.html
  } }
}
/** Pages slide in, unless things aren't supposed to move. */
export const arrive = (e: HTMLElement) => { if (moves()) e.animate([{ opacity: 0, transform: 'translateY(8px)' }, {}], { duration: 160, easing: 'ease-out' }) }
