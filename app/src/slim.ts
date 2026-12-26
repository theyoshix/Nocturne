// The slim window: only what's playing, with no frame around it. Drag it anywhere, double-click it for the full window. The buttons
// show when the mouse is over it. While there's singing, the line that's being sung takes the title's place.
import { oozes } from './slime'
import { backend } from './backend'
import { $, $$, clamp, el, html, icon, time } from './dom'
import { cover } from './library'
import { hops, player } from './player'
import { signal } from './panes/radio'
import { changed, moves, store } from './store'
import { beats, due, getWords, lineNow, lookWords, over, pause, sung, words, wordSubs, type Beat } from './words'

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
    <img alt="" hidden><div class="tx"><b></b><span></span><div class="vox"></div></div>
    <div class="tri"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button><button aria-label="Mini" title="Mini">${icon.mini}</button><button aria-label="Full window" title="Full window">${icon.grow}</button></div>
    <i></i><input type="range" min="0" max="1000" aria-label="Position in song"></section>`
  root.append(box)
  const img = $<HTMLImageElement>('img', box), title = $('b', box), by = $('span', box), ln = $('.vox', box), line = $('i', box), pos = $<HTMLInputElement>('input', box), [prev, pp, next, other, big] = $('.tri', box).children as unknown as HTMLElement[]
  oozes(box, 'bar')
  let loud = 0
  prev.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); next.onclick = () => player.go(1); other.onclick = swap; big.onclick = full
  pos.oninput = () => player.seek((Number(pos.value) / 1000) * (player.track?.duration ?? 0))

  // ---- the line being sung
  let at = -1, said = -2, beat: Beat[] = [], bits: HTMLElement[] = [], reel: HTMLElement | null = null, mids: number[] = [], room = 0, wide = 0, sings = false
  const measure = () => { room = ln.clientWidth; wide = reel?.offsetWidth ?? 0; mids = bits.map((e) => e.offsetLeft + e.offsetWidth / 2) }
  /** Colors in the words as they come. A line that's too long moves along with them. */
  const reach = (k: number) => {
    said = k
    if (store.prefs.lyricWords) bits.forEach((e, j) => (e.className = j < k ? 'was' : j === k ? 'now' : ''))
    const x = wide > room && k >= 0 ? clamp(mids[Math.min(k, mids.length - 1)] - room * 0.4, 0, wide - room) : 0
    if (reel) reel.style.translate = x ? `${-x}px` : ''
    ln.style.setProperty('--at-left', x ? '14px' : '0px'); ln.style.setProperty('--at-right', wide - x > room + 1 ? '22px' : '0px')
  }
  const sing = () => {
    if (box.hidden) return
    const i = store.prefs.slimWords && player.on && !player.pod && words.lines.length ? lineNow() : -1, l = words.lines[i]
    if (i !== at) {
      at = i; said = -2; beat = i < 0 ? [] : beats(i)
      if (l?.text) {
        reel = el`<div class="${!store.prefs.lyricWords ? 'plain' : l.words.length ? '' : 'guess'}"></div>`
        bits = (beat.length ? beat : [{ at: 0, from: 0 }]).map((b, k) => { const e = document.createElement('i'); e.textContent = l.text.slice(k ? b.from : 0, beat[k + 1]?.from); return e })
        reel.append(...bits); ln.replaceChildren(reel)
        if (sings) { measure(); if (moves()) reel.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, 0, .1, 1)' }) }
      }
    }
    const now = i >= 0 && !pause(i, beat)
    if (now !== sings) { sings = now; box.classList.toggle('sings', now); under(); if (now) measure() }
    if (now) { const k = over(l) ? beat.length : sung(beat); if (k !== said) reach(k) }
    plan(beat)
  }
  const plan = due(box, () => sing())
  wordSubs.add(() => { at = -2; sing() })
  new ResizeObserver(() => { if (sings) { measure(); reach(said) } }).observe(ln)
  changed.add((kind, k) => { if (kind === 'prefs' && (k === 'slimWords' || k === 'lyricWords')) { at = -2; track() } })
  /** The small line: the artist, or what the song is while it's being sung. */
  const under = () => {
    const t = player.track, say = loud ? `Volume ${player.level}` : (player.live && signal()) || (sings && t ? `${t.title} · ${t.artist}` : (t?.artist ?? ''))
    if (by.textContent !== say) by.textContent = say
  }

  const tick = () => {
    if (box.hidden) return
    const t = player.track, part = t?.duration ? player.t / t.duration : 0, say = player.on ? 'Pause' : 'Play'
    pos.hidden = !!player.live || player.guest?.g.seek === false
    line.style.transform = `scaleX(${part.toFixed(4)})`
    if (!pos.matches(':active')) pos.value = String(part * 1000)
    pos.ariaValueText = `${time(player.t)} of ${time(t?.duration ?? 0)}`
    const [before, after] = hops(), p = player.pod, jumps = p ? `${store.prefs.podBack}/${store.prefs.podAhead}` : ''
    if (prev.dataset.of !== jumps) { prev.dataset.of = jumps; prev.innerHTML = p ? `<b>−${store.prefs.podBack}</b>` : icon.prev.html; next.innerHTML = p ? `<b>+${store.prefs.podAhead}</b>` : icon.next.html }
    if (prev.ariaLabel !== before) { prev.ariaLabel = before; next.ariaLabel = after }
    if (pp.ariaLabel !== say) { pp.ariaLabel = say; pp.innerHTML = (player.on ? icon.pause : icon.play).html }
    if (store.prefs.slimWords && !player.pod) lookWords(box)
    sing(); under()
  }
  const track = () => {
    if (box.hidden) return
    const t = player.track
    title.textContent = t?.title ?? 'Nothing playing'
    img.hidden = !t?.album.cover; if (!img.hidden) img.src = cover(t!.album)
    if (store.prefs.slimWords) getWords()
    tick()
  }
  player.subs.add((song) => (song ? track() : tick()))

  drags(box, full)
  box.onwheel = (e) => { player.volume(player.level - Math.sign(e.deltaY) * store.prefs.step); clearTimeout(loud); loud = window.setTimeout(() => { loud = 0; tick() }, 1200); tick() }
  // The window's too small to hold a menu, so the strip itself becomes one: a row of buttons, and what the one you're on does.
  let row: HTMLElement | null = null
  // Whoever sits on the edge is in front of this window, so they have to be told what's in front of them: the buttons and the bar.
  let near = false
  const front = () => backend.behind([...(near || box.querySelector(':focus-visible') ? [$('.tri', box), line] : []), ...(row ? [row] : [])].map((e) => { const r = e === line ? { left: 0, top: box.clientHeight - 5, right: box.clientWidth, bottom: box.clientHeight } : e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((v) => Math.round(v * devicePixelRatio)) }))
  box.onpointerenter = () => { near = true; front() }
  box.addEventListener('focusin', front); box.addEventListener('focusout', () => setTimeout(front))
  const shut = () => { if (row) { row.remove(); row = null; front() } }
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
    box.append(row); front()
    if (hint) b[at].focus({ preventScroll: true })
  }
  box.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); if (row) shut(); else offer() }
  box.onpointerleave = () => { near = false; shut(); front() }
  addEventListener('blur', shut)

  return { show(on: boolean) { box.hidden = !on; near = false; shut(); front(); track() } }
}
