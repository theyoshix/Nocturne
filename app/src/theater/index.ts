// The Theater: one picture that moves with the music, over the whole screen, and karaoke on top of any of them if you like. What's behind it
// rests meanwhile. It draws sixty times a second at most, only while there's something to see, and not at all once the music's stopped.
import './theater.css'
import { loudness, nextRepeat } from '../mix'
import { backend } from '../backend'
import { $, $$, clamp, el, icon, tell, time } from '../dom'
import { out } from '../luna/who'
import { onMenu, type Item } from '../menu'
import { hops, player } from '../player'
import { signal } from '../panes/radio'
import { singer } from '../singer'
import { moves, store, setPrefs } from '../store'
import { onColors } from '../theme'
import { SCENES, sceneIds, sceneOr, type SceneId } from '../visual'
import { gallery } from '../visual/gallery'
import { karaoke } from './karaoke'
import { moods, type Mood } from './mood'

/** What a scene can ask of the Theater: to go on drawing, and to be made again because the graphics card lost it. */
export interface Stage { wake(): void; lost(): void; /** Whether a mascot, or the second one, can be seen somewhere else already. */ elsewhere?(second: boolean): boolean }
export interface Scene {
  /** The least time between two pictures, where there's no graphics card to draw them. */
  every?: number
  /** Nothing's playing, and it's left as it is: in how many milliseconds something small moves anyway, or 0. */
  rest?(): number
  draw(m: Mood, dt: number): void
  /** The song, the size of the window or the colors have changed. */
  fresh(what: 'song' | 'size' | 'skin'): void
  off(): void
  /** It was in a pane, and now it's in the Theater. */
  enter?(): void
  /** What rolling the mouse wheel does, if it isn't the volume. */
  wheel?(by: number): void
  /** What it adds to the right-click menu. */
  menu?(): Item[]
  /** It says what's playing by itself. That can depend on the size of the window. */
  titled?: boolean
}

export function theater(root: HTMLElement, rest: (on: boolean) => void) {
  const box = el`<section class="hall" aria-label="Theater" hidden><div class="view"></div><div class="cap"><h1></h1><p></p></div>
    <footer><input class="pos" type="range" min="0" max="1000" aria-label="Position in song">
      <div class="tri"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div>
      <div class="what"><b></b><span></span></div><time></time>
      <label class="voc" hidden><span>Vocals</span><input type="range" min="0" max="100" aria-label="Vocals"><output></output></label>
      <div class="snd"><button>${icon.sound}</button><input type="range" min="0" max="100" aria-label="Volume"><output></output></div>
      <button class="mic" aria-pressed="false" title="Karaoke">${icon.pods}<span>Karaoke</span></button>
      <button class="pick" title="Visualizers" aria-expanded="false">${icon.look}<span></span></button>
      <button class="shut" aria-label="Close" title="Close">${icon.close}</button></footer></section>`
  root.append(box)
  const view = $('.view', box), cap = $('.cap', box), pos = $<HTMLInputElement>('.pos', box), [prev, pp, next] = $('.tri', box).children as unknown as HTMLElement[], voc = $('.voc', box), slide = $<HTMLInputElement>('input', voc), mic = $('.mic', box), pick = $('.pick', box), foot = $('footer', box), what = $('.what', box), sound = loudness($<HTMLButtonElement>('.snd button', box), $<HTMLInputElement>('.snd input', box), $('.snd output', box))
  const sing = karaoke(box)
  let open = false, full = true, leaving = false, singing = false, scene: Scene | null = null, turn = 0, raf = 0, last = 0, still = 0, idle = 0, loud = 0, flat = false, awake = false, mood = moods(), /** The gallery's in front of it. */ hushed = false

  // ---- drawing
  const loop = (now: number) => {
    raf = 0
    if (!open || leaving || document.hidden || hushed) return
    const dt = (now - last) / 1000
    if (dt < Math.max(0.0125, scene?.every ?? 0)) return ask()
    last = now
    const s = Math.min(dt, 0.1), m = mood(s, singing)
    scene?.draw(m, s)
    if (singing) sing.draw()
    // Once the music stops the picture settles, and then it's left as it is.
    still = player.on ? 0 : still + dt
    if (still < 3) ask(); else dream()
  }
  /** Only what's small moves then, and just when it does: everything else stands still. */
  let nods = 0
  const dream = () => { clearTimeout(nods); const ms = scene?.rest?.() ?? 0; if (ms) nods = window.setTimeout(() => { if (open && !raf && !document.hidden && !hushed && !player.on) { now(); dream() } }, ms) }
  /** Right away, for when there'd be nothing to see until the next one: a canvas that's just been made, or has changed size, is empty. */
  const now = () => { if (open && scene && !hushed) { scene.draw(mood(0.001, singing), 0.001); if (singing) sing.draw() } }
  const ask = () => { raf ||= requestAnimationFrame(loop) }
  const wake = () => { if (!open || leaving || hushed) return; still = 0; if (!raf) { last = performance.now() - 17; ask() } }
  document.addEventListener('visibilitychange', wake)

  const tools: Stage = { wake, lost: () => setTimeout(() => open && void put(sceneOr(store.prefs.hall, 'cover')), 600) }
  const fresh = (what: 'song' | 'size' | 'skin') => { if (!scene) return; scene.fresh(what); cap.classList.toggle('off', !!scene.titled) }
  const put = async (id: SceneId) => {
    const me = ++turn
    if (id === 'strip') out(true)
    scene?.off(); scene = null; view.replaceChildren()
    $('span', pick).textContent = SCENES[id].name; box.dataset.scene = id
    try { const s = await SCENES[id].make(view, tools); if (me !== turn || !open) return s.off(); scene = s; fresh('size'); fresh('song'); fresh('skin'); now(); wake() }
    catch (e) { if (me === turn) { console.error(e); tell(`${SCENES[id].name} won’t run here: ${e instanceof Error ? e.message : e}.`); if (id !== 'cover') choose('cover') } }
  }
  const set = (id: SceneId) => { setPrefs({ hall: id }); return put(id) }
  const choose = (id: SceneId) => { shelf.stop(); void set(id) }
  const shelf = gallery(box, view, { now: () => sceneOr(store.prefs.hall, 'cover'), pick: set, hush(quiet) { hushed = quiet; if (!quiet && open) { fresh('size'); if (singing) sing.size(); now(); wake() } },
    open: (is) => { pick.setAttribute('aria-expanded', String(is)); if (open) stir() },
    // With the mouse nothing's left chosen in the bar, because it'd stay up for that.
    back: () => { if (document.activeElement?.matches(':focus-visible')) pick.focus({ preventScroll: true }) } })

  // ---- karaoke
  /** Other programs' sound never comes through here, and an episode is all voice. */
  const able = () => !player.guest && !player.pod
  const send = (keep = true) => { const v = store.prefs.vocals; slide.value = String(v); slide.style.setProperty('--at-vol', `${v}%`); $('output', voc).textContent = flat ? 'Mono' : `${v}%`; player.voice = open && singing ? v / 100 : 1; backend.sing(open && singing, v / 100); if (keep) setPrefs({ vocals: v }) }
  const mike = (on: boolean) => { singing = on; mic.ariaPressed = String(on); voc.hidden = !on; box.classList.toggle('singing', on); sing.show(on); send(false); wake(); if (on) void singer.offer().catch(console.error) }
  let had = false
  singer.subs.add(() => {
    $('span', mic).textContent = singer.at === null ? 'Karaoke' : `Karaoke ${Math.round(singer.at * 100)}%`
    // It's just arrived, so this song is looked at again with it.
    if (singer.have && !had && open && singing) { backend.sing(false, 1); send(false) }
    had = singer.have
  })
  slide.oninput = () => { store.prefs.vocals = Number(slide.value); send(false) }
  slide.onchange = () => send()
  backend.on('flat', (on) => { flat = on; voc.title = on ? 'This song is mono, so its vocals can’t be told apart' : ''; if (open) send(false) })

  // ---- the bar, which leaves when the mouse does
  const stir = () => { clearTimeout(idle); box.classList.remove('idle'); idle = window.setTimeout(() => { if (open && !shelf.open && !foot.matches(':hover, :focus-within')) box.classList.add('idle') }, 2600) }
  box.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) stir() })
  box.addEventListener('pointerdown', stir)
  // Not a menu that's just opened over it, though.
  foot.addEventListener('pointerleave', () => { const e = document.activeElement; if (e instanceof HTMLElement && foot.contains(e)) e.blur(); stir() })
  const tick = () => {
    if (!open) return
    const t = player.track, say = player.on ? 'Pause' : 'Play', part = t?.duration ? player.t / t.duration : 0
    pos.hidden = !!player.live || player.guest?.g.seek === false
    if (!pos.matches(':active')) pos.value = String(part * 1000)
    pos.style.setProperty('--at-vol', `${(Number(pos.value) / 10).toFixed(2)}%`)
    pos.ariaValueText = `${time(player.t)} of ${time(t?.duration ?? 0)}`
    $('time', box).textContent = player.live ? '' : `${time(player.t)} / ${time(t?.duration ?? 0)}`
    const [before, after] = hops(); prev.ariaLabel = prev.title = before; next.ariaLabel = next.title = after
    if (pp.ariaLabel !== say) { pp.ariaLabel = say; pp.innerHTML = (player.on ? icon.pause : icon.play).html }
    const line = loud ? `Volume ${player.level}` : (player.live && signal()) || (t?.artist ?? '')
    if ($('span', what).textContent !== line) $('span', what).textContent = line
    if (player.on !== awake) backend.awake((awake = player.on))
    if (player.on || still < 3) wake()
    voc.classList.toggle('dead', flat || !able()); sound()
  }
  const track = () => {
    if (!open) return
    const t = player.track
    $('b', what).textContent = $('h1', cap).textContent = t?.title ?? 'Nothing playing'
    $('p', cap).textContent = t ? [t.artist, player.live || player.pod ? '' : t.album.title].filter(Boolean).join(' – ') : ''
    if (!player.pod && !player.live) flat = false
    fresh('song'); sing.track(); tick(); wake(); send(false)
  }
  player.subs.add((song) => (song ? track() : tick()))
  onColors(() => { fresh('skin'); wake() })
  new ResizeObserver(() => { if (open && !leaving) { fresh('size'); sing.size(); now(); wake() } }).observe(box)

  /** The bar says how loud it is for a moment. */
  const volume = (by: number) => { player.volume(clamp(player.level + by * store.prefs.step, 0, 100)); if (!open) return; clearTimeout(loud); loud = window.setTimeout(() => { loud = 0; tick() }, 1200); tick() }
  const fill = () => { if (open && !leaving) backend.full((full = !full)) }
  /** The next scene in the list, or the one before. */
  const go = (by: number) => { if (!open) return; const l = sceneIds(), i = l.indexOf(sceneOr(store.prefs.hall, 'cover')); choose(l[(i + by + l.length) % l.length]) }
  prev.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); next.onclick = () => player.go(1)
  pos.oninput = () => { player.seek((Number(pos.value) / 1000) * (player.track?.duration ?? 0)); tick() }
  mic.onclick = () => mike(!singing)
  const scenes = (): Item[] => sceneIds().map((id, i) => ({ say: SCENES[id].name, note: i < 9 ? String(i + 1) : undefined, on: id === store.prefs.hall, run: () => choose(id) }))
  pick.onclick = () => shelf.toggle(); foot.addEventListener('pointerenter', shelf.ready, { once: true })
  view.ondblclick = () => leave()
  $('.shut', box).onclick = () => leave()
  box.addEventListener('wheel', (e) => {
    if ((e.target as Element).closest('.sheet, .gal')) return
    if (scene?.wheel && !singing && !(e.target as Element).closest('.snd')) { scene.wheel(Math.sign(e.deltaY)); return wake() }
    volume(-Math.sign(e.deltaY)); stir()
  }, { passive: true })
  onMenu(box, () => ({ items: [
    ...scenes(), '-', ...(scene?.menu?.() ?? []), { say: 'Karaoke', note: 'K', on: singing, run: () => mike(!singing) }, { say: 'Full screen', note: 'F11', on: full, run: fill }, '-',
    { say: player.on ? 'Pause' : 'Play', note: 'Space', run: () => player.toggle() }, { say: hops()[1], note: 'Ctrl →', run: () => player.go(1) }, { say: hops()[0], note: 'Ctrl ←', run: () => player.go(-1) },
    { say: `Repeat: ${{ off: 'off', all: 'the list', one: 'this song' }[player.repeat]}`, run: nextRepeat }, '-', { say: 'Close', note: 'Esc', run: () => leave() },
  ] }))
  addEventListener('keydown', (e) => {
    if (!open || document.querySelector('dialog[open], .menu')) return
    // Whatever a key does, the bar comes up to show it.
    if (e.key !== 'Escape') stir()
    const n = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !e.repeat && /^Digit[1-9]$/.test(e.code) ? sceneIds()[Number(e.code.slice(5)) - 1] : undefined
    if (n && n !== store.prefs.hall) choose(n)
  })
  addEventListener('keydown', (e) => { if (open && e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], .menu, .veil:not([hidden])')) { e.preventDefault(); if (shelf.open) shelf.toggle(); else leave() } })

  function show(mic = false) {
    if (!open) {
      was = dims(); open = true; shown = false; box.hidden = false; document.body.classList.add('inhall'); rest(true)
      mood = moods(); flat = false; awake = false
      full = true; backend.full(true)
      void put(sceneOr(store.prefs.hall, 'cover'))
      stir(); track()
    }
    if (mic !== singing) mike(mic)
  }
  /** What's behind it is shown again, but for now it's still in front. */
  let shown = true
  const uncover = () => { if (shown) return; shown = true; document.body.classList.remove('inhall'); rest(false); out(false) }
  /** The picture stops where it is and stays in front while the window goes back to its size and everything behind it is laid out and painted, once, at
   *  the size it's going to be. Only then does it fade, so there's nothing left to do while anything moves. */
  async function leave() {
    if (!open || leaving) return
    leaving = true; cancelAnimationFrame(raf); raf = 0; clearTimeout(nods)
    const mine = ++goes, over = () => mine !== goes || !open
    if (full) { backend.full((full = false)); await settled() }
    if (over()) return
    box.classList.add('going'); uncover()
    await frames(2)
    const l = $$<HTMLImageElement>('main img', root).filter((i) => i.offsetWidth && !i.complete)
    await Promise.race([Promise.allSettled(l.map((i) => i.decode())), new Promise((done) => setTimeout(done, 250))])
    await calm()
    if (over()) return
    if (moves()) await Promise.race([new Promise((done) => setTimeout(done, 600)), box.animate([{ opacity: 0.999 }, { opacity: 0 }], { duration: 260, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {})])
    if (!over()) close()
  }
  let goes = 0
  const frames = (n: number) => new Promise<void>((done) => { const late = setTimeout(done, 100), f = () => { if (n--) requestAnimationFrame(f); else { clearTimeout(late); done() } }; f() })
  /** Once two pictures in a row have come on time, or it's taken too long. */
  async function calm() { let n = 0, t = performance.now(); const until = t + 250; while (n < 2 && t < until) { await frames(1); const u = performance.now(); n = u - t < 22 ? n + 1 : 0; t = u } }
  /** How big the window was before. It can pass through another size on the way back. Maximized, it can be as big as the screen already, and then
   *  nothing's coming to wait for. */
  let was = ''
  const dims = () => `${innerWidth} ${innerHeight}`
  const settled = () => new Promise<void>((done) => {
    if (dims() === was) return done()
    const end = () => { clearTimeout(late); clearTimeout(quiet); removeEventListener('resize', on); done() }, late = window.setTimeout(end, 300)
    let quiet = 0
    const on = () => { clearTimeout(quiet); if (dims() === was) end(); else quiet = window.setTimeout(end, 80) }
    addEventListener('resize', on)
  })
  function close() {
    if (!open) return
    leaving = false; goes++; shelf.stop()
    if (singing) mike(false)
    open = false; turn++; cancelAnimationFrame(raf); raf = 0; clearTimeout(idle)
    scene?.off(); scene = null; view.replaceChildren()
    box.hidden = true; box.classList.remove('going'); for (const a of box.getAnimations()) a.cancel()
    uncover()
    if (full) backend.full(false)
    backend.awake(false)
  }
  return { show, close, volume, fill, turn: go, get open() { return open && !shown }, get singing() { return singing }, /** What its two keys do. */ toggle: () => { if (open) void leave(); else show() }, karaoke: () => (open ? mike(!singing) : show(true)) }
}
export type Theater = ReturnType<typeof theater>
