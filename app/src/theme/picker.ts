// Picking a color: how strong and how light in the square, which one on the strip, or its code.
import './picker.css'
import { $, clamp, el, follow } from '../dom'
import { lift } from '../menu'

type RGB = [number, number, number]
const toRgb = (h: number, s: number, v: number): RGB => { const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255) }; return [f(5), f(3), f(1)] }
const toHsv = ([r, g, b]: RGB): RGB => { const v = Math.max(r, g, b), d = v - Math.min(r, g, b), h = !d ? 0 : v === r ? ((g - b) / d) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, v ? d / v : 0, v / 255] }
const code = (c: RGB) => `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`
const read = (t: string): RGB | null => { let h = t.trim().replace(/^#/, ''); if (/^[\da-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join(''); return /^[\da-f]{6}$/i.test(h) ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB : null }

let close = () => {}
/** Opens beside something, and calls `set` with every color on the way. */
export function pickColor(by: HTMLElement, name: string, from: string, set: (hex: string) => void) {
  close()
  const box = el`<div class="pick" popover="manual" role="dialog" aria-label="${name}"><div class="sv" tabindex="0" role="slider" aria-label="Strength and lightness"><i></i></div><div class="hue" tabindex="0" role="slider" aria-label="Hue" aria-valuemin="0" aria-valuemax="359"><i></i></div><label><span></span><input type="text" maxlength="7" aria-label="Code"></label></div>`
  const sv = $('.sv', box), hue = $('.hue', box), text = $<HTMLInputElement>('input', box)
  let [h, s, v] = toHsv(read(from) ?? [128, 128, 128])
  const draw = () => {
    const c = code(toRgb(h, s, v))
    for (const [k, x] of Object.entries({ pure: code(toRgb(h, 1, 1)), now: c, s: `${s * 100}%`, v: `${100 - v * 100}%`, h: `${h / 3.6}%` })) box.style.setProperty(`--at-${k}`, x)
    if (document.activeElement !== text) text.value = c
    hue.ariaValueNow = String(Math.round(h)); sv.ariaValueText = `${Math.round(s * 100)}% strong, ${Math.round(v * 100)}% light`
    return c
  }
  const change = () => set(draw())
  const drag = (e: PointerEvent, on: HTMLElement, f: (x: number, y: number) => void) => { e.preventDefault(); on.focus(); const r = on.getBoundingClientRect(), at = (m: PointerEvent) => { f(clamp((m.clientX - r.left) / r.width, 0, 1), clamp((m.clientY - r.top) / r.height, 0, 1)); change() }; at(e); follow(at) }
  sv.onpointerdown = (e) => drag(e, sv, (x, y) => { s = x; v = 1 - y })
  hue.onpointerdown = (e) => drag(e, hue, (x) => { h = x * 359.9 })
  const keys = (e: KeyboardEvent, f: (x: number, y: number) => void) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const k = e.shiftKey ? 10 : 1; f(d[0] * k, d[1] * k); change() }
  sv.onkeydown = (e) => keys(e, (x, y) => { s = clamp(s + x / 100, 0, 1); v = clamp(v + y / 100, 0, 1) })
  hue.onkeydown = (e) => keys(e, (x, y) => { h = (h + (x + y) * 2 + 360) % 360 })
  text.oninput = () => { const c = read(text.value); if (c) { [h, s, v] = toHsv(c); change() } }
  const out = (e: PointerEvent) => { if (!box.contains(e.target as Node)) close() }
  const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape' && e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); close(); by.focus() }
  close = () => { document.removeEventListener('pointerdown', out, true); removeEventListener('resize', close); box.remove(); close = () => {} }
  box.addEventListener('keydown', esc)
  draw(); lift(box)
  const r = by.getBoundingClientRect(), H = box.offsetHeight
  box.style.left = `${clamp(r.left, 8, innerWidth - box.offsetWidth - 8)}px`
  box.style.top = `${r.bottom + 6 + H < innerHeight ? r.bottom + 6 : Math.max(8, r.top - H - 6)}px`
  setTimeout(() => { document.addEventListener('pointerdown', out, true); addEventListener('resize', close) })
  sv.focus()
}
