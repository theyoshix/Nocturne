// EXPERIMENT: Holographic albums. Picking an album lifts its cover off the pane in a beam of its own light, and its songs fan out beside it.
// The wheel and the arrows turn the fan. Nothing moves by itself once it's open.
import { albumMenu, trackMenu } from './actions'
import { $, clamp, el, html, icon, long, many, time } from './dom'
import { cover, lib, total, type Album } from './library'
import { after, onMenu } from './menu'
import { player } from './player'
import { moves, store } from './store'
import { shine } from './theme'

const STEP = 46, EASE = 'cubic-bezier(.2, 0, .1, 1)'
let due = 0

/** For a click on an album, before it's picked: the pane may be drawn again then. A second click plays it, so this waits to see if there is one. */
export function lift(a: Album, tile: HTMLElement, clicks = 1) {
  clearTimeout(due)
  if (!store.prefs.holo || clicks > 1 || !a.tracks.length) return
  const r = ($('img', tile) ?? tile).getBoundingClientRect()
  due = window.setTimeout(() => { if (lib.pick.album === a && !document.querySelector('dialog[open]')) open(a, r) }, 260)
}

function open(a: Album, from: DOMRect) {
  const l = a.tracks, wide = innerWidth >= 720, size = Math.round(wide ? clamp(Math.min(innerWidth * 0.26, innerHeight * 0.42), 170, 340) : clamp(innerHeight * 0.24, 90, 200))
  const cx = wide ? Math.round(clamp(innerWidth / 2 - size * 0.95, size * 0.6 + 16, 1e4)) : Math.round(size / 2 + 18), cy = Math.round(wide ? innerHeight / 2 - 40 : size / 2 + 26)
  const d = el<HTMLDialogElement>`<dialog class="holo ${!wide && 'slight'}" aria-label="${a.title}">
    <svg class="beam" width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="holo-beam" gradientUnits="userSpaceOnUse" x1="${from.x + from.width / 2}" y1="${from.y + from.height / 2}" x2="${cx}" y2="${cy}"><stop offset="0"/><stop offset="1"/></linearGradient></defs><path fill="url(#holo-beam)" d="${beam(from, cx, cy, size)}"/></svg>
    <i class="pit"></i><button class="cv" aria-label="Play ${a.title}"><img alt="" src="${cover(a, 640)}"><i></i></button>
    <div class="what"><h2>${a.title}</h2><p>${[a.artist, a.year || ''].filter(Boolean).join(', ')}</p><p>${many(l.length, 'song')}, ${long(total(l))}</p><div><button class="go">${icon.play}Play</button><button class="add">Add to queue</button></div></div>
    <div class="fan" tabindex="0" role="listbox" aria-label="Songs"></div></dialog>`
  const cv = $('.cv', d), fan = $('.fan', d), pit = $('.pit', d), what = $('.what', d), set = (k: string, v: string) => d.style.setProperty(k, v)
  set('--at-glow', shine(a.palette?.[0] ?? '')); set('--at-glow-b', shine(a.palette?.[1] ?? a.palette?.[0] ?? ''))
  Object.assign(pit.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.width}px`, height: `${from.height}px` })
  Object.assign(cv.style, { left: `${cx - size / 2}px`, top: `${cy - size / 2}px`, width: `${size}px`, height: `${size}px` })
  Object.assign(what.style, wide ? { left: `${cx - size * 0.6}px`, top: `${cy + size / 2 + 18}px`, width: `${size * 1.09}px` } : { left: `${size + 38}px`, top: '26px', right: '16px' })
  const left = wide ? cx + size / 2 + 56 : 18, top = wide ? 24 : size + 56, room = innerHeight - top - 24, H = Math.min(room, Math.max(l.length, 3) * STEP + 12)
  Object.assign(fan.style, { left: `${left}px`, top: `${wide ? clamp(cy - H / 2, top, innerHeight - H - 24) : top}px`, height: `${H}px`, width: `${Math.min(wide ? 480 : 1e4, innerWidth - left - 40)}px` })

  // ---- the fan. Song `at` is the one that's marked, and `mid` is the place in the middle: it turns when there are more songs than fit.
  const fits = Math.floor(H / STEP), most = Math.max(0, l.length - fits)
  let at = Math.max(0, l.indexOf(player.mine!)), off = clamp(at - Math.floor(fits / 2), 0, most)
  const cards = l.map((t, i) => {
    const e = el`<div class="so" role="option" aria-selected="false"><u>${t.no || i + 1}</u><b>${t.title}</b>${t.artist !== a.artist && html`<small>${t.artist}</small>`}<span>${time(t.duration)}</span></div>`
    e.onclick = () => { at = i; player.play(l, i); lay() }
    e.onpointermove = () => { if (at !== i) { at = i; lay() } }
    onMenu(e, () => { at = i; lay(); const m = trackMenu(t, () => player.play(l, i)); return { ...m, items: after(m.items, shut) } })
    return e
  })
  fan.append(...cards)
  const lay = () => cards.forEach((e, i) => {
    const k = i - off - (fits - 1) / 2 + (l.length < fits ? (fits - l.length) / 2 : 0), n = k / Math.max(3, fits / 2), seen = i >= off && i < off + fits
    // Out along an arc, each turned a little further than the one before.
    e.style.translate = `${(-(n * n) * (wide ? 54 : 16)).toFixed(1)}px ${(H / 2 + k * STEP - 20).toFixed(1)}px`; e.style.rotate = `${(n * (wide ? 5 : 1.5)).toFixed(2)}deg`
    e.style.opacity = seen ? '1' : '0'; e.style.visibility = seen ? '' : 'hidden'
    e.classList.toggle('at', i === at); e.ariaSelected = String(i === at); e.classList.toggle('on', l[i] === player.mine)
  })
  const turn = (by: number) => { const was = off; off = clamp(off + by, 0, most); if (off !== was) lay() }
  const go = (i: number) => { at = clamp(i, 0, l.length - 1); off = clamp(off, at - fits + 1, at); lay() }
  d.addEventListener('wheel', (e) => { e.preventDefault(); turn(Math.sign(e.deltaY)) }, { passive: false })
  fan.onkeydown = (e) => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + fits, PageUp: at - fits, Home: 0, End: l.length - 1 }[e.key]
    if (to !== undefined) go(to); else if (e.key === 'Enter') { player.play(l, at); lay() } else if (e.key === ' ') player.toggle(); else return
    e.preventDefault(); e.stopPropagation()
  }

  // The cover turns towards the mouse, and the light slides over it.
  const tilt = (x: number, y: number) => { set('--at-ry', `${(x * 16).toFixed(1)}deg`); set('--at-rx', `${(-y * 12).toFixed(1)}deg`); set('--at-sheen', `${(50 + x * 60).toFixed(0)}%`) }
  tilt(wide ? 0.7 : 0, 0)
  d.onpointermove = (e) => tilt(clamp((e.clientX - cx) / (innerWidth / 2), -1, 1), clamp((e.clientY - cy) / (innerHeight / 2), -1, 1))

  // ---- up, and down again
  const down = [{ translate: '0 0', scale: '1' }, { translate: `${from.x + from.width / 2 - cx}px ${from.y + from.height / 2 - cy}px`, scale: `${from.width / size}` }]
  let going = false
  const track = () => { if (!d.isConnected) return void player.subs.delete(track); lay() }
  const shut = (then?: () => void) => {
    if (going) return
    going = true; player.subs.delete(track)
    const end = () => { d.close(); d.remove(); then?.() }
    if (!moves()) return end()
    d.classList.add('going')
    cv.animate(down, { duration: 200, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' })
    setTimeout(end, 190)
  }
  cv.onclick = $('.go', d).onclick = () => { player.play(l); lay() }
  $('.add', d).onclick = () => shut(() => player.add(l))
  onMenu(cv, () => { const m = albumMenu(a); return { ...m, items: after(m.items, shut) } })
  d.addEventListener('cancel', (e) => { e.preventDefault(); shut() })
  d.addEventListener('click', (e) => { if (!(e.target as Element).closest('.cv, .what, .so, .menu')) shut() })
  addEventListener('resize', () => { if (d.isConnected) { going = true; d.close(); d.remove() } }, { once: true })
  player.subs.add(track)
  document.body.append(d)
  lay(); d.showModal(); fan.focus({ preventScroll: true })
  if (!moves()) return
  cv.animate([...down].reverse(), { duration: 420, easing: EASE })
  for (const e of [$('.beam', d), pit]) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 })
  what.animate([{ opacity: 0, translate: '0 14px' }, {}], { duration: 260, delay: 220, easing: EASE, fill: 'backwards' })
  cards.slice(off, off + fits).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateX(-140px) scaleX(.5)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 170 + i * Math.min(24, 260 / fits), easing: EASE, fill: 'backwards' }))
}
/** Light from the edges of where the cover was to the edges of where it is. */
function beam(f: DOMRect, cx: number, cy: number, size: number) {
  const ax = f.x + f.width / 2, ay = f.y + f.height / 2, d = Math.hypot(cx - ax, cy - ay) || 1, nx = -(cy - ay) / d, ny = (cx - ax) / d, a = f.width / 2, b = size / 2
  return `M${ax + nx * a} ${ay + ny * a}L${cx + nx * b} ${cy + ny * b}L${cx - nx * b} ${cy - ny * b}L${ax - nx * a} ${ay - ny * a}Z`
}
