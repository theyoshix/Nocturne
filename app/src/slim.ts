// The slim window: only what's playing, with no frame around it. Drag it anywhere, double-click it for the full window. The buttons
// show when the mouse is over it.
import { backend } from './backend'
import { $, $$, el, html, icon, time } from './dom'
import { cover } from './library'
import { hops, player } from './player'
import { signal } from './panes/radio'
import { store } from './store'

/** Any part that isn't there to be used moves the window. Two clicks bring back the full one. */
export function drags(box: HTMLElement, full: () => void, not = '.none-such') {
  const used = (e: Event) => !!(e.target as Element).closest(`button, input, ${not}`)
  box.onpointerdown = (e) => {
    if (e.button || used(e)) return
    const move = (m: PointerEvent) => { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 3) { stop(); backend.window('drag') } }
    const stop = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', stop) }
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', stop)
  }
  box.ondblclick = (e) => { if (!used(e)) full() }
}

/** What right-clicking it offers. */
export interface Act { say: string; icon: keyof typeof icon; on?: boolean; /** Stays open, to show that it's changed. */ stay?: boolean; run(): void }
export function slim(root: HTMLElement, full: () => void, swap: () => void, acts: () => Act[]) {
  const box = el`<section class="slim" aria-label="Now playing" hidden>
    <img alt="" hidden><div class="tx"><b></b><span></span></div>
    <div class="tri"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button><button aria-label="Mini" title="Mini">${icon.mini}</button><button aria-label="Full window" title="Full window">${icon.grow}</button></div>
    <i></i><input type="range" min="0" max="1000" aria-label="Position in song"></section>`
  root.append(box)
  const img = $<HTMLImageElement>('img', box), title = $('b', box), by = $('span', box), line = $('i', box), pos = $<HTMLInputElement>('input', box), [prev, pp, next, other, big] = $('.tri', box).children as unknown as HTMLElement[]
  let loud = 0
  prev.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); next.onclick = () => player.go(1); other.onclick = swap; big.onclick = full
  pos.oninput = () => player.seek((Number(pos.value) / 1000) * (player.track?.duration ?? 0))

  const tick = () => {
    if (box.hidden) return
    const t = player.track, part = t?.duration ? player.t / t.duration : 0, say = player.on ? 'Pause' : 'Play'
    pos.hidden = !!player.live
    line.style.transform = `scaleX(${part.toFixed(4)})`
    if (!pos.matches(':active')) pos.value = String(part * 1000)
    pos.ariaValueText = `${time(player.t)} of ${time(t?.duration ?? 0)}`
    const [before, after] = hops(), p = player.pod, jumps = p ? `${store.prefs.podBack}/${store.prefs.podAhead}` : ''
    if (prev.dataset.of !== jumps) { prev.dataset.of = jumps; prev.innerHTML = p ? `<b>−${store.prefs.podBack}</b>` : icon.prev.html; next.innerHTML = p ? `<b>+${store.prefs.podAhead}</b>` : icon.next.html }
    if (prev.ariaLabel !== before) { prev.ariaLabel = before; next.ariaLabel = after }
    if (pp.ariaLabel !== say) { pp.ariaLabel = say; pp.innerHTML = (player.on ? icon.pause : icon.play).html }
    const under = loud ? `Volume ${player.vol}` : (player.live && signal()) || (t?.artist ?? '')
    if (by.textContent !== under) by.textContent = under
  }
  const track = () => {
    if (box.hidden) return
    const t = player.track
    title.textContent = t?.title ?? 'Nothing playing'
    img.hidden = !t?.album.cover; if (!img.hidden) img.src = cover(t!.album)
    tick()
  }
  player.subs.add((song) => (song ? track() : tick()))

  drags(box, full)
  box.onwheel = (e) => { player.volume(player.vol - Math.sign(e.deltaY) * store.prefs.step); clearTimeout(loud); loud = window.setTimeout(() => { loud = 0; tick() }, 1200); tick() }
  // The window's too small to hold a menu, so the strip itself becomes one: a row of buttons, and what the one you're on does.
  let row: HTMLElement | null = null
  const shut = () => { row?.remove(); row = null }
  const offer = (at = 0, hint = '') => {
    const l = acts()
    shut()
    row = el`<div class="acts" role="menu"><div>${l.map((a) => html`<button role="menuitem" aria-label="${a.say}" class="${a.on && 'lit'}">${icon[a.icon]}</button>`)}</div><p></p></div>`
    const says = $('p', row), b = $$('button', row)
    says.textContent = hint || player.track?.title || 'Nocturne'
    b.forEach((x, i) => {
      x.onpointerenter = x.onfocus = () => { says.textContent = l[i].say }
      x.onclick = () => { l[i].run(); if (l[i].stay) offer(i, acts()[i].say); else shut() }
    })
    row.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) b.at((b.indexOf(document.activeElement as HTMLElement) + d) % b.length)?.focus(); else if (e.key === 'Escape') shut(); else return; e.preventDefault(); e.stopPropagation() }
    box.append(row)
    if (hint) b[at].focus({ preventScroll: true })
  }
  box.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); if (row) shut(); else offer() }
  box.onpointerleave = shut
  addEventListener('blur', shut)

  return { show(on: boolean) { box.hidden = !on; shut(); track() } }
}
