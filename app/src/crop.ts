// Cropping: a background, or the parts of Lunaris's picture. The picture itself is never cut: only which part of it shows is remembered, so it can always be changed back.
import './crop.css'
import { backend } from './backend'
import { $, $$, clamp, el, follow, html } from './dom'
import { who } from './luna/who'
import { setPrefs, store } from './store'
import { current, LOOKS } from './theme'
import type { Shape } from './theme/tokens'

/** Which part shows, from 0 to 1 of the picture's width and height. */
export interface Part { x: number; y: number; w: number; h: number }
const ALL: Part = { x: 0, y: 0, w: 1, h: 1 }, LEAST = 0.05
const whole = (r: Part) => r.w > 0.998 && r.h > 0.998, same = (a: Part, b: Part) => (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.002)

/**
 * Lays a picture over a box so that a part of it covers the box, or fits in it and stands at the bottom. The whole picture's there, and what's not
 * wanted is hidden: drawing only a part of one isn't smooth when it's small. `shape` is the box's height for its width, and what fits may be `over`
 * times as wide as the box.
 */
export function lay(img: HTMLImageElement, p: Part = ALL, shape = 1, cover = true, over = 1) {
  const tall = (img.naturalHeight || 1) / (img.naturalWidth || 1), high = shape / (p.h * tall), w = cover ? Math.max(high, 1 / p.w) : Math.min(high, over / p.w), h = (w * tall) / shape, at = (n: number) => `${n * 100}%`
  Object.assign(img.style, { position: 'absolute', maxWidth: 'none', width: at(w), height: at(h), left: at(0.5 - (p.x + p.w / 2) * w), top: at(cover ? 0.5 - (p.y + p.h / 2) * h : 1 - (p.y + p.h) * h), clipPath: whole(p) ? '' : `inset(${at(p.y)} ${at(1 - p.x - p.w)} ${at(1 - p.y - p.h)} ${at(p.x)})` })
}

/** Pulls a side or a corner of `s`. `k` is the width for each unit of height, when the shape is fixed, and the far side stays where it is. */
export function pull(s: Part, dx: number, dy: number, mx: number, my: number, k: number | null): Part {
  const ax = dx > 0 ? s.x : dx < 0 ? s.x + s.w : s.x + s.w / 2, ay = dy > 0 ? s.y : dy < 0 ? s.y + s.h : s.y + s.h / 2
  const W = dx > 0 ? 1 - ax : dx < 0 ? ax : 2 * Math.min(ax, 1 - ax), H = dy > 0 ? 1 - ay : dy < 0 ? ay : 2 * Math.min(ay, 1 - ay)
  let w = s.w + dx * mx, h = s.h + dy * my
  if (k) { w = dx && dy ? Math.max(w, h * k) : dy ? h * k : w; const most = Math.min(W, H * k); w = clamp(w, Math.min(most, Math.max(LEAST, LEAST * k)), most); h = w / k }
  else { w = dx ? clamp(w, Math.min(LEAST, W), W) : s.w; h = dy ? clamp(h, Math.min(LEAST, H), H) : s.h }
  return { x: dx > 0 ? ax : dx < 0 ? ax - w : ax - w / 2, y: dy > 0 ? ay : dy < 0 ? ay - h : ay - h / 2, w, h }
}
/** The biggest part of that shape around the middle of `s`, no bigger than `s` unless it's the whole picture. */
function fitted(s: Part, k: number): Part {
  const w = Math.min(s.w, s.h * k), h = w / k
  return { w, h, x: clamp(s.x + (s.w - w) / 2, 0, 1 - w), y: clamp(s.y + (s.h - h) / 2, 0, 1 - h) }
}

const HANDS: [string, number, number][] = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]]

/** A background's picture. The one without a name comes with Lunaris, or whoever's in her place. */
export const wall = (name: string, small?: boolean) => (name ? backend.wall(name, small) : ((LOOKS[current()].shape as Shape).wall ?? who.room))
export function cropWall(name: string) {
  crop({ src: wall(name), parts: [{ say: '', part: store.prefs.wallCrops[name] ?? ALL, all: ALL }], shapes: [['Free', null], ['Window', innerWidth / innerHeight], ['16:9', 16 / 9], ['21:9', 21 / 9], ['4:3', 4 / 3], ['1:1', 1]],
    done([r]) { const { [name]: _, ...rest } = store.prefs.wallCrops; setPrefs({ wallCrops: whole(r) ? rest : { ...rest, [name]: r }, wall: name, scene: 'picture' }) } })
}

/** One part to crop, with shapes to choose from, or a few parts that each have a shape of their own. `all` is what Reset goes back to. */
export interface Job { src: string; parts: { say: string; part: Part; all: Part; shape?: number }[]; shapes?: [string, number | null][]; done(parts: Part[]): void }
export function crop({ src, parts, shapes: SHAPES, done }: Job) {
  const d = el<HTMLDialogElement>`<dialog class="smart cropper" aria-label="Crop"><header><h2>Crop</h2><output></output><button class="no">Cancel</button><button class="yes">Save</button></header>
    <div class="table"><div class="photo"><img alt=""><div class="cut" tabindex="0" role="group" aria-label="Crop area. Arrow keys move it, plus and minus resize it."><i></i>${HANDS.map(([n]) => html`<u class="${n}"></u>`)}</div></div></div>
    <footer><div class="shapes" role="radiogroup" aria-label="${SHAPES ? 'Shape' : 'Part'}">${(SHAPES?.map(([say]) => say) ?? parts.map((p) => p.say)).map((say) => html`<button role="radio">${say}</button>`)}</div><button class="all">Reset</button></footer></dialog>`
  const img = $<HTMLImageElement>('img', d), cut = $('.cut', d), photo = $('.photo', d), table = $('.table', d), out = $('output', d), shapes = $$('.shapes button', d)
  // `shape` is the button that's down: a shape, or else which part this is.
  const l = parts.map((p) => p.part), at = () => (SHAPES ? 0 : shape)
  let r = l[0], shape = 0
  const k = () => { const a = SHAPES ? SHAPES[shape][1] : (parts[shape].shape ?? null); return a && (a * img.naturalHeight) / img.naturalWidth }
  const draw = () => {
    Object.assign(cut.style, { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` })
    out.textContent = `${Math.round(r.w * img.naturalWidth).toLocaleString()} × ${Math.round(r.h * img.naturalHeight).toLocaleString()}`
    shapes.forEach((b, i) => { b.ariaChecked = String(i === shape); b.tabIndex = i === shape ? 0 : -1 })
    $<HTMLButtonElement>('.all', d).disabled = same(r, parts[at()].all)
  }
  // As big as there's room for, in its own shape.
  const size = () => { const s = Math.min(table.clientWidth / img.naturalWidth, table.clientHeight / img.naturalHeight); photo.style.width = `${img.naturalWidth * s}px`; photo.style.height = `${img.naturalHeight * s}px` }
  const move = (x: number, y: number) => { r = { ...r, x: clamp(x, 0, 1 - r.w), y: clamp(y, 0, 1 - r.h) }; draw() }
  const grow = (by: number) => { const a = k(), w = clamp(r.w * by, LEAST, a ? Math.min(1, a) : 1), h = a ? w / a : clamp(r.h * by, LEAST, 1); r = { w, h, x: clamp(r.x + (r.w - w) / 2, 0, 1 - w), y: clamp(r.y + (r.h - h) / 2, 0, 1 - h) }; draw() }
  const pick = (i: number) => { l[at()] = r; shape = i; if (!SHAPES) r = l[i]; const a = k(); if (a) r = fitted(r, a); draw() }
  shapes.forEach((b, i) => (b.onclick = () => { pick(i); cut.focus() }))
  $('.shapes', d).onkeydown = (e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); pick((shape + by + shapes.length) % shapes.length); shapes[shape].focus() } }
  const drag = (e: PointerEvent, f: (mx: number, my: number) => void) => { e.preventDefault(); const b = photo.getBoundingClientRect(), { clientX: x, clientY: y } = e; follow((m) => { f((m.clientX - x) / b.width, (m.clientY - y) / b.height); draw() }) }
  photo.onpointerdown = (e) => {
    if (e.button) return
    const s = r, t = e.target as HTMLElement, hand = HANDS.find(([n]) => t.tagName === 'U' && t.className === n)
    cut.focus()
    if (hand) return drag(e, (x, y) => { r = pull(s, hand[1], hand[2], x, y, k()) })
    // Pressing outside it brings it there.
    if (!cut.contains(t)) { const b = photo.getBoundingClientRect(); move((e.clientX - b.left) / b.width - r.w / 2, (e.clientY - b.top) / b.height - r.h / 2) }
    const was = r
    drag(e, (x, y) => move(was.x + x, was.y + y))
  }
  table.onwheel = (e) => grow(e.deltaY > 0 ? 1.05 : 1 / 1.05)
  cut.onkeydown = (e) => {
    const n = e.shiftKey ? 0.05 : 0.005, by = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key]
    if (by) move(r.x + by[0], r.y + by[1])
    else if (e.key === '+' || e.key === '=') grow(1.05)
    else if (e.key === '-') grow(1 / 1.05)
    else if (e.key === 'Enter') $('.yes', d).click()
    else return
    e.preventDefault()
  }
  $('.all', d).onclick = () => { if (SHAPES) shape = 0; r = parts[at()].all; draw() }
  $('.no', d).onclick = () => d.close()
  $('.yes', d).onclick = () => { l[at()] = r; done(l); d.close() }
  const eye = new ResizeObserver(size), back = document.activeElement
  d.onclose = () => { eye.disconnect(); d.remove(); if (back instanceof HTMLElement) back.focus({ preventScroll: true }) }
  img.onload = () => { size(); draw(); eye.observe(table) }
  img.src = src
  document.body.append(d)
  d.showModal()
  cut.focus({ preventScroll: true })
}
