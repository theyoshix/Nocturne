// What a setting looks like. Each one shows what's stored and stores what you choose, and `read` brings it up to date without building
// it again, so nothing loses its place while you're using it.
import { $, $$, clamp, el, html } from '../dom'

export interface Control { e: HTMLElement; read(): void }
/** Where a setting is kept, and how it came. */
export interface Bind<T> { get(): T; /** `keep` is false while something's still being dragged. */ set(v: T, keep: boolean): void; first: T }

export function toggle(b: Bind<boolean>): Control {
  const e = el<HTMLButtonElement>`<button class="sw" role="switch"><i></i></button>`
  e.onclick = () => b.set(!b.get(), true)
  return { e, read() { e.ariaChecked = String(b.get()) } }
}
/** A few choices, side by side. */
export function choice<T extends string | number>(b: Bind<T>, of: [T, string][]): Control {
  const e = el`<div class="seg" role="radiogroup">${of.map(([, say]) => html`<button role="radio">${say}</button>`)}</div>`, l = $$('button', e)
  l.forEach((x, i) => (x.onclick = () => b.set(of[i][0], true)))
  e.onkeydown = (v) => { const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[v.key]; if (!by) return; v.preventDefault(); const i = clamp(of.findIndex(([k]) => k === b.get()) + by, 0, of.length - 1); b.set(of[i][0], true); l[i].focus() }
  return { e, read() { l.forEach((x, i) => { const on = of[i][0] === b.get(); x.ariaChecked = String(on); x.tabIndex = on ? 0 : -1 }) } }
}
export function slider(b: Bind<number>, o: { min: number; max: number; step: number; say(v: number): string; /** Where a mark goes. */ mark?: number }): Control {
  const e = el`<div class="sl-r"><input type="range" min="${o.min}" max="${o.max}" step="${o.step}"><output></output></div>`, i = $<HTMLInputElement>('input', e), out = $('output', e), part = (v: number) => (v - o.min) / (o.max - o.min)
  const show = (v: number) => { out.textContent = o.say(v); i.ariaValueText = o.say(v); e.style.setProperty('--at-part', String(part(v))) }
  if (o.mark !== undefined) { e.classList.add('mid'); e.style.setProperty('--at-mark', String(part(o.mark))) }
  i.oninput = () => { show(Number(i.value)); b.set(Number(i.value), false) }
  i.onchange = () => b.set(Number(i.value), true)
  return { e, read() { const v = b.get(); if (!i.matches(':active')) i.value = String(v); show(v) } }
}
export function list(b: Bind<string>, of: () => [string, string][]): Control {
  const e = el<HTMLSelectElement>`<select></select>`
  let had = ''
  e.onchange = () => b.set(e.value, true)
  return { e, read() { const l = of(), key = JSON.stringify(l); if (key !== had) { had = key; e.replaceChildren(...l.map(([v, say]) => el`<option value="${v}">${say}</option>`)) } e.value = b.get() } }
}
export function text(b: Bind<string>, hint: string): Control {
  const e = el<HTMLInputElement>`<input type="text" maxlength="200" placeholder="${hint}">`
  e.onchange = () => b.set(e.value, true)
  return { e, read() { if (document.activeElement !== e) e.value = b.get() } }
}
export function button(say: string | (() => string), run: () => void, off = () => false, main = false): Control {
  const e = el<HTMLButtonElement>`<button class="bt ${main && 'main'}"></button>`
  e.onclick = run
  return { e, read() { e.textContent = typeof say === 'string' ? say : say(); e.disabled = off() } }
}
export function buttons(...l: Control[]): Control { const e = el`<div class="bts"></div>`; e.append(...l.map((x) => x.e)); return { e, read() { for (const x of l) x.read() } } }
