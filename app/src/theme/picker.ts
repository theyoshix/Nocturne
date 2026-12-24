// Picking a color, all of it drawn here: how strong and how light in the square, which one on the first strip, how solid on the second, its
// numbers, and colors worth using again.
import './picker.css'
import { $, $$, clamp, el, follow, html, icon } from '../dom'
import { lift } from '../menu'
import { setPrefs, store } from '../store'

type Three = [number, number, number]
const toRgb = ([h, s, v]: Three): Three => { const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255) }; return [f(5), f(3), f(1)] }
const toHsv = ([r, g, b]: Three): Three => { const v = Math.max(r, g, b), d = v - Math.min(r, g, b), h = !d ? 0 : v === r ? ((g - b) / d) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, v ? d / v : 0, v / 255] }
const code = (c: Three) => `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`
const read = (t: string): Three | null => { let h = t.trim().replace(/^#/, ''); if (/^[\da-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join(''); return /^[\da-f]{6}$/i.test(h) ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Three : null }
/** The three ways of writing a color down: what its boxes are called, how far they go, and there and back. */
const WAYS = {
  Hex: null,
  RGB: { of: ['Red', 'Green', 'Blue'], most: [255, 255, 255], out: (c: Three) => toRgb(c) as number[], back: (n: Three) => toHsv(n) },
  HSL: {
    of: ['Hue', 'Saturation', 'Lightness'], most: [360, 100, 100],
    out: ([h, s, v]: Three): number[] => { const l = v * (1 - s / 2), m = Math.min(l, 1 - l); return [Math.round(h), Math.round(m ? ((v - l) / m) * 100 : 0), Math.round(l * 100)] },
    back: ([h, s, l]: Three): Three => { const L = l / 100, v = L + (s / 100) * Math.min(L, 1 - L); return [h % 360, v ? 2 * (1 - L / v) : 0, v] },
  },
}
type Way = keyof typeof WAYS

export interface Color { hex: string; alpha: number }
export interface Picking {
  name: string; from: Color
  /** Called with every color on the way. */
  set(c: Color): void
  /** Puts it back the way it was when this opened, or the way it came. Both say what color that turned out to be. */
  back(): Color; reset(): Color
  /** Rows of colors to choose from. */
  sets: [string, string[]][]
}

let close = () => {}, way: Way = 'Hex'
export function pickColor(by: HTMLElement, o: Picking) {
  close()
  const box = el`<div class="pick" popover="manual" role="dialog" aria-label="${o.name}"><header><b>${o.name}</b><button class="x" title="Close" aria-label="Close">${icon.close}</button></header>
    <div class="sv" tabindex="0" role="slider" aria-label="Strength and lightness"><i></i></div>
    <div class="strip hue" tabindex="0" role="slider" aria-label="Hue" aria-valuemin="0" aria-valuemax="359"><i></i></div>
    <div class="strip al" tabindex="0" role="slider" aria-label="Opacity" aria-valuemin="0" aria-valuemax="100"><i></i></div>
    <div class="ways" role="radiogroup" aria-label="Format">${Object.keys(WAYS).map((w) => html`<button role="radio">${w}</button>`)}</div>
    <div class="nums"></div><div class="sets"></div>
    <footer><button class="was" title="Before" aria-label="Before"></button><span class="now" title="Now"></span><button class="re">Reset</button></footer></div>`
  const sv = $('.sv', box), hue = $('.hue', box), al = $('.al', box), nums = $('.nums', box), sets = $('.sets', box)
  let c: Three = [0, 0, 0], a = 1, changed = false
  // A gray has no hue of its own, so the strip stays where it was.
  const take = (x: Color) => { const n = toHsv(read(x.hex) ?? [128, 128, 128]); c = [n[1] ? n[0] : c[0], n[1], n[2]]; a = x.alpha }
  const draw = () => {
    const now = code(toRgb(c))
    for (const [k, x] of Object.entries({ pure: code(toRgb([c[0], 1, 1])), now, solid: String(a), s: `${c[1] * 100}%`, v: `${100 - c[2] * 100}%`, h: `${c[0] / 3.6}%`, a: `${a * 100}%` })) box.style.setProperty(`--at-${k}`, x)
    const w = WAYS[way], l = $$<HTMLInputElement>('input', nums), v = [...(w ? w.out(c).map(String) : [now]), String(Math.round(a * 100))]
    l.forEach((i, n) => { if (document.activeElement !== i) i.value = v[n] })
    hue.ariaValueNow = String(Math.round(c[0])); al.ariaValueNow = String(Math.round(a * 100)); sv.ariaValueText = `${Math.round(c[1] * 100)}% strong, ${Math.round(c[2] * 100)}% light`
    return now
  }
  const change = () => { changed = true; o.set({ hex: draw(), alpha: a }) }

  // ---- its numbers
  const boxes = () => {
    const w = WAYS[way], one = (name: string, say: string, most: number, f: (n: number) => void) => {
      const l = el`<label><input type="text" maxlength="${most ? 3 : 7}" aria-label="${name}"><small>${say}</small></label>`, i = $<HTMLInputElement>('input', l)
      const put = (n: number) => { f(clamp(n, 0, most)); change() }
      i.oninput = () => { if (!most) { const x = read(i.value); if (x) { take({ hex: code(x), alpha: a }); change() } } else if (/^\d+$/.test(i.value.trim())) put(Number(i.value)) }
      i.onfocus = () => i.select()
      i.onblur = () => void draw()
      if (most) i.onkeydown = (e) => { const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!by) return; e.preventDefault(); const n = clamp(Number(i.value) + by * (e.shiftKey ? 10 : 1), 0, most); i.value = String(n); put(n) }
      return l
    }
    nums.replaceChildren(...(w ? w.of.map((name, n) => one(name, name[0], w.most[n], (v) => { const x = w.out(c) as Three; x[n] = v; const b = w.back(x); c = [b[1] || way === 'HSL' ? b[0] : c[0], b[1], b[2]] })) : [one('Hex', '', 0, () => {})]), one('Opacity', '%', 100, (v) => { a = v / 100 }))
    $$('.ways button', box).forEach((b) => { b.ariaChecked = String(b.textContent === way); b.tabIndex = b.textContent === way ? 0 : -1 })
    draw()
  }
  $$('.ways button', box).forEach((b) => (b.onclick = () => { way = b.textContent as Way; boxes() }))
  $('.ways', box).onkeydown = (e) => { const by = { ArrowRight: 1, ArrowLeft: 2 }[e.key], l = Object.keys(WAYS) as Way[]; if (by) { e.preventDefault(); way = l[(l.indexOf(way) + by) % 3]; boxes(); $$('.ways button', box)[l.indexOf(way)].focus() } }

  // ---- colors to choose from
  sets.append(...[...o.sets, ['Recent', store.prefs.inks] as [string, string[]]].filter(([, l]) => l.length).map(([name, l]) => {
    const r = el`<div role="group" aria-label="${name}"><small>${name}</small></div>`
    r.append(...[...new Set(l)].slice(0, 12).map((x) => { const b = el`<button title="${x}" aria-label="${x}"></button>`; b.style.setProperty('--at-one', x); b.onclick = () => { take({ hex: x, alpha: a }); change() }; return b }))
    return r
  }))

  const drag = (e: PointerEvent, on: HTMLElement, f: (x: number, y: number) => void) => { e.preventDefault(); on.focus(); const r = on.getBoundingClientRect(), at = (m: PointerEvent) => { f(clamp((m.clientX - r.left) / r.width, 0, 1), clamp((m.clientY - r.top) / r.height, 0, 1)); change() }; at(e); follow(at) }
  sv.onpointerdown = (e) => drag(e, sv, (x, y) => { c = [c[0], x, 1 - y] })
  hue.onpointerdown = (e) => drag(e, hue, (x) => { c = [x * 359.9, c[1], c[2]] })
  al.onpointerdown = (e) => drag(e, al, (x) => { a = Math.round(x * 100) / 100 })
  const keys = (e: KeyboardEvent, f: (x: number, y: number) => void) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const k = e.shiftKey ? 10 : 1; f(d[0] * k, d[1] * k); change() }
  sv.onkeydown = (e) => keys(e, (x, y) => { c = [c[0], clamp(c[1] + x / 100, 0, 1), clamp(c[2] + y / 100, 0, 1)] })
  hue.onkeydown = (e) => keys(e, (x, y) => { c = [(c[0] + (x + y) * 2 + 360) % 360, c[1], c[2]] })
  al.onkeydown = (e) => keys(e, (x, y) => { a = clamp(a + (x + y) / 100, 0, 1) })
  $('.was', box).onclick = () => { changed = false; take(o.back()); draw() }
  $('.re', box).onclick = () => { changed = false; take(o.reset()); draw() }

  const out = (e: PointerEvent) => { const t = e.target as Element; if (!box.contains(t) && !t.closest('.menu, .behind')) close() }
  const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape' && !(e.key === 'Enter' && (e.target as Element).tagName !== 'BUTTON')) return; e.preventDefault(); e.stopPropagation(); close(); by.focus() }
  $('.x', box).onclick = () => { close(); by.focus() }
  close = () => {
    document.removeEventListener('pointerdown', out, true); removeEventListener('resize', close); box.remove(); close = () => {}
    if (changed) { const x = code(toRgb(c)); setPrefs({ inks: [x, ...store.prefs.inks.filter((y) => y !== x)].slice(0, 12) }) }
  }
  box.addEventListener('keydown', esc)
  take(o.from)
  box.style.setProperty('--at-was', o.from.hex); box.style.setProperty('--at-was-solid', String(o.from.alpha))
  boxes(); lift(box)
  const r = by.getBoundingClientRect(), H = box.offsetHeight
  box.style.left = `${clamp(r.left, 8, Math.max(8, innerWidth - box.offsetWidth - 8))}px`
  box.style.top = `${r.bottom + 6 + H < innerHeight ? r.bottom + 6 : clamp(r.top - H - 6, 8, Math.max(8, innerHeight - H - 8))}px`
  // Neither above nor below: beside it, so the color being changed stays in sight.
  if (r.bottom + 6 + H >= innerHeight && r.top - H - 6 < 8 && r.right + box.offsetWidth + 16 < innerWidth) box.style.left = `${r.right + 8}px`
  setTimeout(() => { if (box.isConnected) { document.addEventListener('pointerdown', out, true); addEventListener('resize', close) } })
  sv.focus()
}
