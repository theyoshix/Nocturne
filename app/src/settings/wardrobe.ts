// What there is to wear, as pictures of whoever's wearing it. They're put together from the same parts as in the window, so a new outfit only
// needs a line in pages.ts.
import { $, clamp, el } from '../dom'
import { CALM, HIGH, sheet, WIDE } from '../luna/sitting'
import { IDOL, idol, still } from '../theater/idol'
import type { Bind, Control } from './controls'

type Picture = { of: string; draw(): Promise<OffscreenCanvas> }
/** One thing to wear, with one picture or a few next to each other. */
export interface Wear<T> { v: T; say: string; pics: Picture[] }

/** A whole number of the screen's dots for each of theirs. */
const dot = () => Math.max(1, Math.round(devicePixelRatio * 1.34)) / devicePixelRatio
const cut = (bytes: Uint8Array, wide: number, high: number, from: number, to: number, left = 0, w = wide) => { const c = new OffscreenCanvas(w, to - from); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes), wide, high), -left, -from); return c }
/** Sitting down: all of them, only their legs with what's next to them, or nothing but their feet. */
export const seat = (src: string, show: 'all' | 'legs' | 'feet' = 'all'): Picture => ({ of: `${show} ${src}`, async draw() { const s = await sheet(src), b = s({ ...CALM, down: true }); return show === 'feet' ? cut(b, s.wide, HIGH, 118, HIGH, s.wide - WIDE + 5, 60) : cut(b, s.wide, HIGH, show === 'all' ? 32 : 118, HIGH) } })
/** On stage, down to her knees. */
export const sung = (name: 'star' | 'candy'): Picture => ({ of: name, async draw() { return cut((await idol(name))(still()), IDOL.wide, IDOL.high, 0, 162) } })

export function wardrobe<T extends string>(b: Bind<T>, of: () => Wear<T>[], small = false): Control {
  const e = el`<div class="s-wear ${small && 'small'}" role="radiogroup"></div>`
  let l: { w: Wear<T>; b: HTMLElement; had: string }[] = [], had = ''
  e.onkeydown = (v) => { const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[v.key]; if (!by) return; v.preventDefault(); const i = clamp(l.findIndex((x) => x.w.v === b.get()) + by, 0, l.length - 1); b.set(l[i].w.v, true); l[i].b.focus() }
  return { e, read() {
    const now = of(), key = now.map((w) => w.v).join()
    if (key !== had) {
      had = key; l = now.map((w) => { const x = el`<button role="radio"><span aria-hidden="true"></span><b>${w.say}</b></button>`; x.onclick = () => b.set(w.v, true); return { w, b: x, had: '' } })
      e.replaceChildren(...l.map((x) => x.b))
    }
    l.forEach((x, i) => {
      const w = now[i], on = w.v === b.get(), is = w.pics.map((p) => p.of).join('|')
      x.w = w; x.b.ariaChecked = String(on); x.b.tabIndex = on ? 0 : -1
      if (is === x.had) return
      x.had = is
      void Promise.all(w.pics.map((p) => p.draw())).then((pics) => {
        if (x.had !== is) return
        $('span', x.b).replaceChildren(...pics.map((p) => { const c = el<HTMLCanvasElement>`<canvas></canvas>`; c.width = p.width; c.height = p.height; c.style.width = `${p.width * dot()}px`; c.getContext('2d')!.drawImage(p, 0, 0); const i = el`<i></i>`; i.append(c); return i }))
      }, () => {})
    })
  } }
}
