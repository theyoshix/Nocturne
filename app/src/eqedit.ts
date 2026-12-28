// The equalizer's window: the curve with a handle for every band, exact numbers for the one that's chosen, and the buttons over it. It's the same
// in its pane and at the top of its settings page. The sums are in eq.ts.
import './eqedit.css'
import { ask, sure } from './ask'
import { backend, type Band } from './backend'
import { $, clamp, el, fit, follow, html, icon, many, tell } from './dom'
import { along, band, follows, HIGH, LAYOUTS, lifter, lifts, LOW, meet, MOST, place, PRESETS, readEq, SIDES, steeps, TYPES, writeEq } from './eq'
import { openMenu, type Item } from './menu'
import { player } from './player'
import { changed, setAudio, setPrefs, store, type Preset } from './store'
import { ink } from './theme'

const oops = (e: unknown) => tell(`Couldn’t do that: ${e}.`), same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
interface Shape { bands: Band[]; pre: number }
const now = (): Shape => ({ bands: store.audio.bands, pre: store.audio.eq_pre })
export const presets = (): Preset[] => [...PRESETS, ...store.prefs.presets]
/** The preset it's set to, if it's exactly one. */
export const preset = () => presets().find((p) => p.pre === store.audio.eq_pre && same(p.bands, store.audio.bands))

// ---- changing it, and going back. Everything that changes the bands goes through here
let undo: Shape[] = [], redo: Shape[] = [], was: Shape | null = null
/** `keep` is false while something's still being dragged, so a drag is one step to undo. Changing it while it's off leaves it off: only `wake`,
 *  for a preset or an import you picked, turns it on. */
export function setEq(v: Partial<Shape>, keep = true, wake = false) {
  was ??= structuredClone(now())
  setAudio({ ...(v.bands && { bands: v.bands }), ...(v.pre !== undefined && { eq_pre: v.pre }), eq_on: wake || store.audio.eq_on }, keep)
  if (!keep || same(was, now())) return
  undo = [...undo.slice(-99), was]; redo = []; was = structuredClone(now())
}
const step = (from: Shape[], to: Shape[]) => { const s = from.pop(); if (!s) return; to.push(now()); was = s; setAudio({ bands: s.bands, eq_pre: s.pre }) }
export const undoEq = () => step(undo, redo), redoEq = () => step(redo, undo)
// Another device, another sound: there's nothing to go back to.
changed.add((kind, k) => { if (kind === 'audio' && k === 'device' && store.prefs.eqEach) { undo = []; redo = []; was = null } })
export const toggleEq = () => { setAudio({ eq_on: !store.audio.eq_on }); tell(store.audio.eq_on ? 'Equalizer on.' : 'Equalizer off.', false) }
export const wearPreset = (p: Preset) => setEq({ bands: structuredClone(p.bands), pre: p.pre }, true, true)
/** The next preset along, or the one before. */
export const nextPreset = (by: number) => { const l = presets(), i = l.findIndex((p) => p === preset()), p = l[(i + by + l.length) % l.length]; wearPreset(p); tell(`Equalizer: ${p.name}.`, false) }
export const savePreset = () => void ask('Preset name', store.prefs.presets.some((p) => p === preset()) ? preset()!.name : '').then((name) => { if (name) setPrefs({ presets: [...store.prefs.presets.filter((p) => p.name !== name), { name, bands: structuredClone(store.audio.bands), pre: store.audio.eq_pre }] }) })
/** Two settings side by side, to hear one against the other. */
export function flip() {
  const { eqOther, eqSlot } = store.prefs, mine = structuredClone(now())
  setPrefs({ eqOther: mine, eqSlot: eqSlot === 'A' ? 'B' : 'A' })
  setEq(eqOther ? structuredClone(eqOther) : mine)
}
function take(text: string) {
  const r = readEq(text)
  if (!r) return tell('There’s no equalizer setting in that.')
  setEq({ bands: r.bands, pre: r.pre }, true, true)
  tell(`${many(r.bands.length, 'band')} imported${r.lost ? `, ${many(r.lost, 'line')} skipped` : ''}.`, r.lost > 0)
}
const importing = (): Item[] => [{ say: 'From a file…', run: () => void backend.readText().then((t) => t !== null && take(t), oops) }, { say: 'From the clipboard', run: () => void backend.clipboard().then(take, oops) }]
const exporting = (): Item[] => [{ say: 'To a file…', run: () => void backend.writeText(`${preset()?.name ?? 'Equalizer'}.txt`, writeEq(store.audio.bands, store.audio.eq_pre)).then((ok) => ok && tell('Saved.', false), oops) }, { say: 'To the clipboard', run: () => void navigator.clipboard.writeText(writeEq(store.audio.bands, store.audio.eq_pre)).then(() => tell('Copied.', false), oops) }]
const layouts = (): Item[] => [...Object.keys(LAYOUTS).map(Number).map((n): Item => ({ say: `${n} bands`, run: () => {
  // Left and right can't both be followed by the same bands, so each side gets its own only where there's room.
  const { bands } = store.audio, apart = bands.some((b) => b.on && b.side !== 'both'), go = () => { setPrefs({ eqLock: true }); setEq({ bands: apart && n * 2 <= MOST ? (['left', 'right'] as const).flatMap((s) => follows(n, lifter(bands, s)).map((b) => ({ ...b, side: s }))) : follows(n, lifter(bands)) }) }
  if (apart && n * 2 > MOST) void sure('Use the same bands for both sides?', 'There isn’t room for this many on each. The left side’s curve is kept.', 'Use them').then((ok) => ok && go()); else go()
} })), '-', { say: 'Free bands', on: !store.prefs.eqLock, run: () => setPrefs({ eqLock: false }) }]
export const presetItems = (): Item[] => { const p = preset(); return [...presets().map((x): Item => ({ say: x.name, on: x === p, run: () => wearPreset(x) })), '-', { say: 'Save preset…', run: savePreset }, ...(p && store.prefs.presets.includes(p) ? [{ say: `Delete ${p.name}`, run: () => setPrefs({ presets: store.prefs.presets.filter((x) => x !== p) }) }] : [])] }

const hz = (v: number) => (v < 1000 ? `${+v.toFixed(v < 100 ? 1 : 0)}` : `${+(v / 1000).toFixed(v < 10000 ? 2 : 1)}k`), signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(+v.toFixed(1))}`
/** A pitch as people write it: 80, 1.2k, 1,200 Hz. */
const readHz = (s: string) => { const m = s.replace(/,(\d{3})/g, '$1').replace(',', '.').match(/([\d.]+)\s*(k?)/i); return m ? Number(m[1]) * (m[2] ? 1000 : 1) : NaN }
const readNum = (s: string) => Number(s.replace('−', '-').replace(',', '.').match(/-?\d*\.?\d+/)?.[0] ?? NaN)

export function equalizer() {
  const box = el`<div class="eqw">
    <div class="eq-bar"><button class="sw" role="switch" aria-label="Equalizer"><i></i></button><button class="pre" aria-haspopup="menu"></button><button class="ab" title="Compare two settings"></button><button class="un" aria-label="Undo" title="Undo">${icon.undo}</button><button class="re" aria-label="Redo" title="Redo">${icon.redo}</button><i class="gap"></i><button class="lay" aria-haspopup="menu">Bands</button><button class="imp" aria-haspopup="menu">Import</button><button class="exp" aria-haspopup="menu">Export</button></div>
    <div class="graph"><canvas class="live"></canvas><canvas class="line"></canvas><div class="dots"></div><button class="span" title="Range"></button><p class="hint">Double-click to add a band</p></div>
    <div class="one"><button class="sw" role="switch" aria-label="Band on"><i></i></button><select class="kind" aria-label="Type">${Object.entries(TYPES).map(([k, say]) => html`<option value="${k}">${say}</option>`)}</select><label>Freq<input class="hz" type="text" aria-label="Frequency"></label><label class="l-db">Gain<input class="db" type="text" aria-label="Gain"></label><label>Q<input class="q" type="text" aria-label="Q"></label><select class="steep" aria-label="Slope">${[1, 2, 3, 4].map((n) => html`<option value="${n}">${n * 12} dB/oct</option>`)}</select><select class="side" aria-label="Channel">${Object.entries(SIDES).map(([k, say]) => html`<option value="${k}">${say === 'Both' ? 'Both sides' : say}</option>`)}</select><button class="rm">Delete</button></div>
    <div class="one none"><span></span><button class="add">Add band</button></div></div>`
  const graph = $('.graph', box), line = $<HTMLCanvasElement>('.line', box), live = $<HTMLCanvasElement>('.live', box), dots = $('.dots', box), one = $('.one', box), none = $('.none', box), TOP = 18, FOOT = 28, EDGE = 14
  let at = -1, H = 0, W = 0
  const bands = () => store.audio.bands, span = () => store.prefs.eqSpan
  const X = (v: number) => EDGE + place(v) * (W - EDGE * 2), Y = (db: number) => TOP + ((span() - db) / (span() * 2)) * (H - TOP - FOOT)
  const toHz = (x: number) => clamp(along((x - EDGE) / (W - EDGE * 2)), LOW, HIGH), toDb = (y: number) => clamp(span() - ((y - TOP) / (H - TOP - FOOT)) * span() * 2, -span(), span())
  const change = (i: number, v: Partial<Band>, keep = true) => { if (bands()[i]) setEq({ bands: bands().map((b, k) => (k === i ? { ...b, ...v } : b)) }, keep) }
  const drop = (i: number) => { at = -1; setEq({ bands: bands().filter((_, k) => k !== i) }) }
  function add(v: Partial<Band> = {}) {
    if (bands().length >= MOST) return tell(`${MOST} bands is the most there can be.`)
    at = bands().length
    setEq({ bands: [...bands(), band(v)] }); dots.children[at] && (dots.children[at] as HTMLElement).focus({ preventScroll: true })
  }
  /** Where a handle sits. Bands that don't lift anything sit on the line. */
  const height = (b: Band) => clamp(lifts(b) ? b.db : 0, -span(), span())
  const tidy = (b: Partial<Band>): Partial<Band> => ({ ...b, ...(b.hz !== undefined && { hz: +b.hz.toPrecision(b.hz < 1000 ? 3 : 4) }), ...(b.db !== undefined && { db: Math.round(b.db * 10) / 10 }), ...(b.q !== undefined && { q: +clamp(b.q, 0.1, 30).toPrecision(3) }) })

  function bandMenu(i: number): Item[] {
    const b = bands()[i]
    return [
      { say: 'Type', more: () => Object.entries(TYPES).map(([k, say]) => ({ say, on: b.kind === k, run: () => change(i, { kind: k as Band['kind'] }) })) },
      { say: 'Channel', more: () => Object.entries(SIDES).map(([k, say]) => ({ say, on: b.side === k, run: () => change(i, { side: k as Band['side'] }) })) },
      { say: b.on ? 'Turn off' : 'Turn on', run: () => change(i, { on: !b.on }) },
      { say: 'Duplicate', off: bands().length >= MOST, run: () => add(tidy({ ...b, hz: Math.min(HIGH, b.hz * 1.25) })) }, '-', { say: 'Delete', run: () => drop(i) },
    ]
  }
  function handles() {
    const l = bands()
    while (dots.children.length > l.length) dots.lastElementChild!.remove()
    while (dots.children.length < l.length) {
      const i = dots.children.length, d = el`<div role="slider" tabindex="0" aria-orientation="vertical"><i>${i + 1}</i></div>`
      d.onfocus = () => { if (at !== i) { at = i; draw() } }
      d.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openMenu({ title: `Band ${i + 1}`, items: bandMenu(i) }, e.button === 2 ? { x: e.clientX, y: e.clientY } : d) }
      d.onkeydown = (e) => {
        const b = bands()[i], up = { ArrowUp: 0.5, ArrowDown: -0.5, PageUp: 3, PageDown: -3 }[e.key], on = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
        if (e.ctrlKey || e.altKey) return
        if (e.key === 'Delete' || e.key === 'Backspace') drop(i)
        else if (e.key === 'Home') change(i, { db: 0 })
        else if (up) change(i, lifts(b) ? { db: clamp(Math.round((b.db + up) * 10) / 10, -30, 30) } : tidy({ q: b.q * 2 ** (up / 4) }))
        else if (on) change(i, tidy({ hz: clamp(b.hz * 2 ** (on / 12), LOW, HIGH) }))
        else return
        e.preventDefault(); e.stopPropagation()
      }
      dots.append(d)
    }
    if (at >= l.length) at = -1
    l.forEach((b, i) => {
      const d = dots.children[i] as HTMLElement
      d.style.transform = `translate(${X(clamp(b.hz, LOW, HIGH)).toFixed(1)}px, ${Y(height(b)).toFixed(1)}px)`
      d.className = `${i === at ? 'at' : ''} ${b.on ? '' : 'off'} ${l.length > 16 ? 'wee' : ''}`
      d.ariaLabel = `Band ${i + 1}, ${TYPES[b.kind]}, ${hz(b.hz)}Hz`; d.ariaValueMin = '-30'; d.ariaValueMax = '30'; d.ariaValueNow = String(b.db); d.ariaValueText = lifts(b) ? `${signed(b.db)} dB` : `Q ${b.q}`
    })
  }
  function draw() {
    const { eq_on } = store.audio, l = bands(), b = l[at], p = preset()
    box.classList.toggle('off', !eq_on)
    const sw = $('.eq-bar .sw', box); sw.ariaChecked = String(eq_on)
    $('.pre', box).textContent = p?.name ?? (l.length ? 'Custom' : 'Flat'); $('.ab', box).replaceChildren(...['A', 'B'].map((s) => el`<b class="${s === store.prefs.eqSlot && 'on'}">${s}</b>`))
    $<HTMLButtonElement>('.un', box).disabled = !undo.length; $<HTMLButtonElement>('.re', box).disabled = !redo.length
    $('.span', box).textContent = `±${span()} dB`
    $('.hint', box).hidden = l.length > 0
    one.hidden = !b; none.hidden = !!b
    $('span', none).textContent = l.length ? `${many(l.length, 'band')}. Click one to edit it.` : 'No bands'
    if (b) {
      const put = (q: string, v: string) => { const f = $<HTMLInputElement>(q, one); if (document.activeElement !== f || f instanceof HTMLSelectElement) f.value = v }
      $('.sw', one).ariaChecked = String(b.on)
      put('.kind', b.kind); put('.hz', `${hz(b.hz)}${b.hz < 1000 ? ' Hz' : 'Hz'}`); put('.db', `${signed(b.db)} dB`); put('.q', String(+b.q.toFixed(2))); put('.steep', String(b.steep)); put('.side', b.side)
      $('.l-db', one).hidden = !lifts(b); $('.steep', one).hidden = !steeps(b)
    }
    if (!graph.offsetWidth || !graph.offsetHeight) return
    const [c, w, h] = fit(line); W = w; H = h
    handles()
    // The lines, and what they stand for.
    const s = span(), every = s / (h > 210 ? 4 : 2)
    c.font = `500 15px ${getComputedStyle(box).fontFamily}`; c.textBaseline = 'middle'
    c.strokeStyle = ink('curve-grid'); c.lineWidth = 1; c.beginPath()
    for (let db = -s; db <= s; db += every) { c.moveTo(0, Y(db)); c.lineTo(w, Y(db)) }
    const marks = w > 620 ? [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000] : [50, 200, 1000, 5000, 20000]
    for (const v of marks) { c.moveTo(X(v), TOP); c.lineTo(X(v), h - FOOT) }
    c.stroke()
    c.fillStyle = ink('dim')
    for (const v of marks) { c.textAlign = v === marks[0] && v === 20 ? 'left' : v === 20000 ? 'right' : 'center'; c.fillText(v < 1000 ? String(v) : `${v / 1000}k`, v === 20 ? 4 : v === 20000 ? w - 4 : X(v), h - 12) }
    c.textAlign = 'right'
    for (let db = -s + every; db < s; db += every) if (db) c.fillText(signed(db), w - 6, Y(db) - 9)
    c.lineWidth = 1.5; c.strokeStyle = ink('line'); c.beginPath(); c.moveTo(0, Y(0)); c.lineTo(w, Y(0)); c.stroke()
    // The curve. When the sides differ, the right one is dashed.
    const trace = (f: (v: number) => number) => { c.beginPath(); for (let x = 0; x <= w + 2; x += 2) { const y = Y(clamp(f(clamp(along((x - EDGE) / (w - EDGE * 2)), 14, 21500)), -s * 1.3, s * 1.3)); if (x) c.lineTo(x, y); else c.moveTo(x, y) } }
    c.save(); c.beginPath(); c.rect(0, 0, w, h - FOOT + 4); c.clip()
    c.globalAlpha = eq_on ? 1 : 0.4; c.lineJoin = 'round'
    if (b?.on) { trace(lifter([b], b.side === 'right' ? 'right' : 'left')); c.lineTo(w, Y(0)); c.lineTo(0, Y(0)); c.fillStyle = ink('curve-fill'); c.fill() }
    trace(lifter(l)); if (!b?.on) { c.lineTo(w, Y(0)); c.lineTo(0, Y(0)); c.fillStyle = ink('curve-fill'); c.fill(); trace(lifter(l)) }
    c.strokeStyle = ink('curve'); c.lineWidth = 3; c.stroke()
    if (l.some((x) => x.on && x.side !== 'both')) { trace(lifter(l, 'right')); c.strokeStyle = ink('text'); c.setLineDash([9, 6]); c.lineWidth = 2.4; c.stroke() }
    c.restore(); c.globalAlpha = 1
    run()
  }

  // ---- by hand
  graph.onpointerdown = (e) => {
    if (e.button || (e.target as Element).closest('button')) return
    e.preventDefault()
    const r = graph.getBoundingClientRect(), k = r.width / W, spot = (m: PointerEvent): [number, number] => [(m.clientX - r.left) / k, (m.clientY - r.top) / k], hit = (e.target as Element).closest<HTMLElement>('.dots > div')
    const [x0, y0] = spot(e), lock = store.prefs.eqLock
    if (!hit && !lock) { at = -1; (document.activeElement as HTMLElement | null)?.blur(); return draw() }
    if (hit) {
      const i = [...dots.children].indexOf(hit), b = bands()[i], from = [X(clamp(b.hz, LOW, HIGH)) - x0, Y(height(b)) - y0]
      at = i; hit.focus({ preventScroll: true }); draw()
      let moved = false
      follow((m) => {
        const [x, y] = spot(m)
        if (!moved && Math.hypot(x - x0, y - y0) < 3) return
        moved = true
        // Shift keeps it at its pitch, and so does having the bands locked.
        change(i, tidy({ ...(!lock && !m.shiftKey && { hz: toHz(x + from[0]) }), ...(lifts(b) && { db: toDb(y + from[1]) }) }), false)
      }, () => { if (moved) setEq({}) })
      return
    }
    // Locked: every band you pass comes to you, so a whole curve can be drawn in one go.
    let last = x0, high = y0
    // Where the curve should go, at each band. Everywhere you don't draw, it stays where it was.
    const first = bands(), goal = first.map((b) => lifter(first, b.side === 'right' ? 'right' : 'left')(b.hz))
    const paint = (x: number, y: number) => {
      const l = bands(), [a, b] = [Math.min(last, x), Math.max(last, x)], near = l.reduce((n, v, i) => (Math.abs(X(v.hz) - x) < Math.abs(X(l[n].hz) - x) ? i : n), 0)
      // A quick stroke skips places, so the bands in between get the line between them.
      const x1 = last, y1 = high, on = (v: number) => (x === x1 ? y : y1 + (y - y1) * clamp((v - x1) / (x - x1), 0, 1))
      last = x; high = y
      if (l.length) { at = near; l.forEach((v, i) => { if (i === near || (X(v.hz) >= a && X(v.hz) <= b)) goal[i] = toDb(on(X(v.hz))) }); setEq({ bands: meet(first, goal) }, false) }
    }
    paint(x0, y0)
    follow((m) => paint(...spot(m)), () => setEq({}))
  }
  graph.ondblclick = (e) => {
    if ((e.target as Element).closest('button')) return
    const hit = (e.target as Element).closest('.dots > div'), r = graph.getBoundingClientRect(), k = r.width / W
    if (hit) { const i = [...dots.children].indexOf(hit); if (lifts(bands()[i])) change(i, { db: 0 }) }
    else if (!store.prefs.eqLock) add(tidy({ hz: toHz((e.clientX - r.left) / k), db: toDb((e.clientY - r.top) / k) }))
  }
  // The wheel makes the chosen band wider or narrower. With none chosen it scrolls the page, as anywhere.
  let settle = 0
  graph.addEventListener('wheel', (e) => {
    const hit = (e.target as Element).closest('.dots > div'), i = hit ? [...dots.children].indexOf(hit) : at, b = bands()[i]
    if (!b) return
    e.preventDefault(); at = i
    change(i, tidy({ q: b.q * 2 ** (-Math.sign(e.deltaY) / 6) }), false)
    clearTimeout(settle); settle = window.setTimeout(() => setEq({}), 300)
  }, { passive: false })

  // ---- by number
  const field = (q: string, read: (s: string) => number, put: (v: number) => Partial<Band>, bump: (b: Band, by: number) => Partial<Band>) => {
    const f = $<HTMLInputElement>(q, one)
    const go = () => { const v = read(f.value); if (Number.isFinite(v)) change(at, tidy(put(v))) }
    f.onfocus = () => f.select()
    f.onchange = go; f.onblur = () => draw()
    f.onkeydown = (e) => {
      const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]
      if (e.key === 'Enter') { go(); f.blur() } else if (by && bands()[at]) { change(at, tidy(bump(bands()[at], e.shiftKey ? by * 5 : by))); f.blur(); f.focus() } else return
      e.preventDefault(); e.stopPropagation()
    }
  }
  field('.hz', readHz, (v) => ({ hz: clamp(v, 10, 24000) }), (b, by) => ({ hz: clamp(b.hz * 2 ** (by / 24), 10, 24000) }))
  field('.db', readNum, (v) => ({ db: clamp(v, -30, 30) }), (b, by) => ({ db: clamp(b.db + by * 0.1, -30, 30) }))
  field('.q', readNum, (v) => ({ q: v }), (b, by) => ({ q: b.q * 2 ** (by / 12) }))
  $('.sw', one).onclick = () => change(at, { on: !bands()[at].on })
  for (const [q, k] of [['.kind', 'kind'], ['.side', 'side']] as const) { const f = $<HTMLSelectElement>(q, one); f.onchange = () => change(at, { [k]: f.value }) }
  const steep = $<HTMLSelectElement>('.steep', one); steep.onchange = () => change(at, { steep: Number(steep.value) })
  $('.rm', one).onclick = () => drop(at)
  $('.add', box).onclick = () => { setPrefs({ eqLock: false }); add() }

  // ---- over it
  const menu = (q: string, items: () => Item[]) => { const b = $(q, box); b.onclick = (e) => openMenu({ items: items() }, b, e.detail === 0) }
  menu('.pre', presetItems); menu('.lay', layouts); menu('.imp', importing); menu('.exp', exporting)
  // After a click it lets go of the keyboard, or Space for pausing would switch it back.
  $('.eq-bar .sw', box).onclick = (e) => { setAudio({ eq_on: !store.audio.eq_on }); if (e.detail) (e.currentTarget as HTMLElement).blur() }
  $('.ab', box).onclick = flip; $('.un', box).onclick = undoEq; $('.re', box).onclick = redoEq
  $('.span', box).onclick = () => setPrefs({ eqSpan: span() === 12 ? 24 : span() === 24 ? 6 : 12 })
  box.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.altKey || (e.target as Element).closest('input')) return
    if (e.code === 'KeyZ') (e.shiftKey ? redoEq : undoEq)(); else if (e.code === 'KeyY') redoEq(); else return
    e.preventDefault(); e.stopPropagation()
  })

  // ---- what's playing, behind the curve. Only while it plays, this can be seen, and you're in the window
  let going = false, asked = 0, had: number[] = []
  const looking = () => { const full = document.querySelector('.mp.max'), d = document.querySelector('dialog[open]'); return box.isConnected && player.on && store.prefs.eqLive && document.hasFocus() && !document.hidden && live.offsetWidth > 0 && (!d || d.contains(box)) && (!full || full.contains(box) || !!d) }
  const clear = () => { had = []; if (live.width) fit(live) }
  function run() { if (going || !looking()) { if (!going) clear(); return } going = true; requestAnimationFrame(frame) }
  function frame(t: number) {
    if (!looking()) { going = false; return clear() }
    if (t - asked < 40) return void requestAnimationFrame(frame)
    asked = t
    const n = clamp(Math.round(W / 7), 40, 220)
    void backend.spectrum(n).then((v) => {
      if (!looking() || !W) return
      // Up at once, down slowly, so it can be read.
      had = v.map((d, i) => Math.max(d, (had.length === v.length ? had[i] : -120) - 2.2))
      const [c, w, h] = fit(live), y = (d: number) => TOP + clamp(-d / 84, 0, 1) * (h - TOP - FOOT)
      c.beginPath(); c.moveTo(EDGE, h - FOOT); had.forEach((d, i) => c.lineTo(EDGE + (i / (n - 1)) * (w - EDGE * 2), y(d))); c.lineTo(w - EDGE, h - FOOT); c.closePath()
      c.fillStyle = ink('spectrum'); c.fill()
    }, () => {}).finally(() => requestAnimationFrame(frame))
  }
  // The one in settings is made afresh each time, so this one stops listening once it's been taken away.
  let shown = false
  const here = () => { if (box.isConnected) shown = true; else if (shown) { removeEventListener('focus', wake); player.subs.delete(wake); changed.delete(hear) } return box.isConnected }
  const wake = () => { if (here() && box.offsetWidth) run() }
  const hear = (kind: string, k: string) => { if (here() && ((kind === 'audio' && /^(eq|bands)/.test(k)) || (kind === 'prefs' && (/^eq/.test(k) || k === 'presets')))) draw() }
  addEventListener('focus', wake); player.subs.add(wake); changed.add(hear)
  return { box, draw: () => { here(); draw() } }
}
