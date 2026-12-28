// Menus around a cover: a dial with everything as near as everything else, and an arc that's read like a list. They're menu.ts's own
// buttons, only placed differently. The box is a single point in the middle, so a click beside them still closes the menu.
import './round.css'
import { $$, clamp, el } from './dom'

/** Where it is, how many there are, and whether an arc bends the other way because there's no room on its right. */
export interface Round { way: 'dial' | 'arc' | 'fan'; x: number; y: number; n: number; flip: boolean }
const OUT = 186, IN = 92, LIE = 139, TURN = Math.PI * 2, WIDE = 160, GO = 120, SUB = 200
/** The first is up left, and then they go around like a clock. */
const angle = (i: number, n: number) => ((i - 1) * TURN) / n
const at = (a: number, d: number) => [Math.sin(a) * d, -Math.cos(a) * d]
const items = (box: HTMLElement) => $$(':scope > button', box)
const bend = (r: number, y: number) => Math.sqrt(Math.max(0, r * r - y * y))

/** Too many, or too small a window, and it's a list after all. */
export const fits = (n: number) => n > 2 && n < 9 && innerWidth > 720 && innerHeight > 420

function put(box: HTMLElement, way: Round['way'], x: number, y: number, art = '') {
  box.classList.add('round', way); box.style.left = `${x}px`; box.style.top = `${y}px`
  if (art) { const c = el`<div class="cov"></div>`; c.style.backgroundImage = `url("${art}")`; box.prepend(c)
    // With the keyboard, what it does comes before the stars.
    box.append(...$$('.mk-row', box)) }
}
export function dial(box: HTMLElement, p: { x: number; y: number }, art: string): Round {
  const l = items(box), n = l.length, half = TURN / n / 2, gap = 0.018, x = clamp(p.x, 360, innerWidth - 360), y = clamp(p.y, OUT + 8, innerHeight - OUT - 8)
  put(box, 'dial', x, y, art)
  l.forEach((b, i) => {
    const a = angle(i, n), to = ([[-half + gap, IN], [-half + gap, OUT], [half - gap, OUT], [half - gap, IN]] as const).map(([d, r]) => at(a + d, r).map((v) => v.toFixed(1)).join(' ')), [lx, ly] = at(a, LIE)
    b.insertAdjacentHTML('afterbegin', `<svg class="wedge" viewBox="-190 -190 380 380" aria-hidden="true"><path d="M${to[0]}L${to[1]}A${OUT} ${OUT} 0 0 1 ${to[2]}L${to[3]}A${IN} ${IN} 0 0 0 ${to[0]}Z"/></svg>`)
    b.style.setProperty('--at-x', `${lx}px`); b.style.setProperty('--at-y', `${ly}px`)
  })
  const tick = (181 * TURN) / 120
  box.insertAdjacentHTML('beforeend', `<svg class="engraved" viewBox="-190 -190 380 380" aria-hidden="true">${[104, 118, 132, 146, 160, 172].map((r) => `<circle r="${r}"/>`).join('')}<circle class="ticks" r="181" stroke-dasharray="1.2 ${(tick - 1.2).toFixed(3)}"/></svg>`)
  return { way: 'dial', x, y, n, flip: false }
}
export function arc(box: HTMLElement, p: { x: number; y: number }, art: string): Round {
  const l = items(box), n = l.length, tall = ((n - 1) / 2) * 43, flip = p.x + GO + WIDE + SUB + 40 > innerWidth, x = clamp(p.x, 126, innerWidth - 126), y = clamp(p.y, Math.max(130, tall + 28), innerHeight - Math.max(144, tall + 28)), high = Math.max(GO, tall + 14)
  put(box, 'arc', x, y, art); box.classList.toggle('flip', flip)
  l.forEach((b, i) => { const by = i * 43 - tall; b.style.top = `${by - 19}px`; b.style[flip ? 'right' : 'left'] = `${GO * Math.sqrt(1 - (by / high) ** 2)}px` })
  // The stars go around the other side.
  $$('.mk-row button', box).forEach((b, i) => { const a = Math.PI + (i - 2.5) * 0.36; b.style.left = `${Math.cos(a) * (flip ? -98 : 98)}px`; b.style.top = `${Math.sin(a) * 98}px` })
  return { way: 'arc', x, y, n, flip }
}
/** What's inside one of them, outside of it. */
export function fan(box: HTMLElement, on: { box: HTMLElement; round?: Round }, from: HTMLElement): Round {
  const { way, x, y, n, flip } = on.round!, l = items(box), i = items(on.box).indexOf(from), many = l.length
  put(box, 'fan', x, y)
  if (way === 'arc') {
    const mid = clamp(from.offsetTop + 19, ((many - 1) / 2) * 43 + 27 - y, innerHeight - y - ((many - 1) / 2) * 43 - 27)
    box.classList.add('arc'); box.classList.toggle('flip', flip)
    l.forEach((b, k) => { const u = (k - (many - 1) / 2) * 43; b.style.top = `${mid + u - 19}px`; b.style[flip ? 'right' : 'left'] = `${GO + WIDE + 12 - (220 - bend(220, u))}px` })
    return { way: 'fan', x, y, n: many, flip }
  }
  const a = angle(i, n), side = Math.round(Math.sin(a) * 10), below = !side && Math.cos(a) < 0 && y + 214 + many * 42 < innerHeight, mid = clamp(at(a, 150)[1], ((many - 1) / 2) * 42 + 26 - y, innerHeight - y - ((many - 1) / 2) * 42 - 26)
  l.forEach((b, k) => {
    const by = below ? 214 + k * 42 : mid + (k - (many - 1) / 2) * 42, bx = below ? 0 : Math.max(bend(204, by), 60)
    b.style.top = `${by - 18}px`; b.classList.toggle('mid', below)
    b.style[side < 0 ? 'right' : 'left'] = `${bx}px`
  })
  return { way: 'fan', x, y, n: many, flip: side < 0 }
}
