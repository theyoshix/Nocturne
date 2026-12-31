// Now playing, and the words.
import { covers, marked, marks, nowMenu, stationMenu, stopping } from '../actions'
import { clock, clockTime, MOODS, THENS, timing, type Mood, type Then } from '../clock'
import { designed, designItems } from '../designs'
import { moonAt, stuffOf } from '../dress'
import { $, el, fit, icon, time } from '../dom'
import { cover, lib } from '../library'
import { onMenu, openMenu, type Item } from '../menu'
import { means } from '../pointed'
import { ACTS } from '../keys'
import { mixer } from '../mix'
import { notesFor, notesOf, partsOf } from '../notes'
import { byline, hops, player, shapeOf, shapeSubs, wantShapes } from '../player'
import { pods } from '../podcasts'
import { route } from '../route'
import { changed, moves, store } from '../store'
import { ink } from '../theme'
import { oozes } from '../slime'
import { signal } from './radio'
import { beats, due, getWords, lineNow, lookWords, noWords, over, sung, toLine, words, wordsMenu, wordSubs, type Beat } from '../words'
import type { View } from './view'

export function play(box: HTMLElement): View {
  box.append(
    el`<button class="art" aria-label="Cover" aria-haspopup="menu"><img alt=""></button>`, el`<div class="tx"><h1></h1><p class="by"><span></span><span class="gv"></span></p><p class="ly"></p></div>`,
    el`<div class="tri"><button aria-label="Previous">${icon.prev}</button><button class="pp"></button><button aria-label="Next">${icon.next}</button></div>`, mixer(),
    el`<div class="wv"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position in song"></div>`, el`<p class="tt"><span></span><span class="how"></span><span></span></p>`,
  )
  const cv = $<HTMLCanvasElement>('canvas', box), pos = $<HTMLInputElement>('.wv input', box), pp = $('.pp', box), line = $('.ly', box), art = $('.art', box), [prev, , next] = $('.tri', box).children as unknown as HTMLElement[]
  const [now, how, end] = $('.tt', box).children as unknown as HTMLElement[]
  const big = el`<button class="ib big" aria-label="Theater" title="Theater">${icon.hall}</button>`
  big.onclick = () => ACTS.hall?.run(); $('.mix', box).append(big)
  prev.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); next.onclick = () => player.go(1)
  oozes(art, 'cover')
  const scene = designed(box)
  const give = $('.gv', box)
  give.onclick = (e) => { if (player.track) marked(e, player.track) }
  const given = () => { const t = player.track; give.innerHTML = t ? marks(t).html : '' }
  pos.oninput = () => player.seek((Number(pos.value) / 1000) * (player.track?.duration ?? 0))
  art.onclick = () => { const t = player.track; if (player.live) openMenu(stationMenu(player.live.s), art); else if ((player.pod || player.guest) && t) openMenu(nowMenu(t), art); else if (t) openMenu({ items: [{ say: 'Show this album', run: () => lib.only('album', t.album) }, ...covers(t.album)] }, art) }
  means(art, () => (player.mine ? { is: 'album', v: player.mine.album } : null))
  onMenu(box, () => { const m = player.track && nowMenu(player.track); if (box.classList.contains('k-mini')) return m ? { ...m, by: art } : null; return m ? { ...m, items: [...m.items, '-', { say: 'Design', icon: 'look', more: designItems }], by: art } : { items: designItems() } })

  // ---- a new song's entrance: its cover forms out of light, its title settles letter by letter, and its shape is drawn from the left. It's
  // over in under a second, and then nothing's left running.
  const TITLE = 520, SWEEP = 760, h1 = $('h1', box)
  let last = -1, titled = 0, swept = 0, waits = 0, going = 0, title = ''
  const enter = (img: HTMLImageElement) => {
    titled = performance.now(); swept = 0; waits = titled + 2500
    if (!img.hidden && !scene.on) void img.decode().then(() => img.animate([{ opacity: 0, filter: 'brightness(2.6) saturate(.3) blur(16px)', scale: '1.12' }, { opacity: 1, filter: 'brightness(1.7) saturate(.8) blur(5px)', scale: '1.05', offset: 0.45 }, { opacity: 1, filter: 'none', scale: '1' }], { duration: 680, easing: 'cubic-bezier(.2, 0, .2, 1)' }), () => {})
    begin(); going ||= requestAnimationFrame(step)
  }
  /** The shape may only be known a moment later. */
  const begin = () => { if (!waits) return; if (performance.now() > waits) { waits = 0; return } const m = player.mine; if (m && shapeOf(m)?.length) { waits = 0; swept = performance.now(); going ||= requestAnimationFrame(step) } }
  const step = () => {
    going = 0
    const now = performance.now(), f = titled ? (now - titled) / TITLE : 1
    if (f < 1) {
      // Letters that haven't settled are others from the same title, so it stays about as wide.
      const l = [...title], pool = l.filter((c) => c.trim()), done = Math.floor(f * (l.length + 1))
      h1.textContent = l.map((c, i) => (i < done || !c.trim() ? c : pool[(i * 7 + Math.floor(now / 45) * 3) % pool.length])).join('')
    } else if (titled) { titled = 0; h1.textContent = title }
    if (swept && now - swept >= SWEEP) swept = 0
    if (!player.live && !player.pod) draw(true)
    if (titled || swept) going = requestAnimationFrame(step)
  }
  /** How far a bar has grown, for the one at `x` from 0 to 1. */
  const grown = (x: number, now: number) => { if (!swept) return 1; const k = Math.min(1, Math.max(0, (now - swept - x * SWEEP * 0.6) / (SWEEP * 0.4))); return 1 - (1 - k) ** 3 }

  let drawn = ''
  const draw = (force = false) => {
    const t = player.track
    if (scene.draw(force)) { drawn = ''; return }
    if (!cv.offsetWidth) return
    if (player.live) return scale(force)
    if (player.pod) return ruler(force)
    const m = player.mine, s = m && shapeOf(m)
    if (player.guest && !s?.length) return marks10(force)
    const made = stuffOf(box), city = made === 'port', wide = city ? 9 : 4, n = Math.floor(cv.offsetWidth / wide), f = t?.duration ? player.t / t.duration : 0, key = `${t?.id}:${Math.round(f * n * 4)}`
    if (!force && key === drawn) return
    drawn = key
    const [c, w, h] = fit(cv), a = ink('wave-played'), b = ink('wave-left')
    const at = performance.now()
    for (let i = 0; i < n; i++) { const v = Math.max(2, s?.length ? grown(i / n, at) * (s[Math.floor((i / n) * s.length)] / 255) * h * 0.94 : 2); c.fillStyle = i / n < f ? a : b
      // In Deep Station it's the skyline outside: every tower goes up in whole floors, with a narrower top.
      if (city) { const up = Math.max(1, Math.round((v / h) * 8)) * (h / 8); c.beginPath(); c.rect(i * 9, h - up * 0.82, 7, up * 0.82); c.rect(i * 9 + 2, h - up, 3, up * 0.18 + 0.5); c.fill() } else c.fillRect(i * 4, (h - v) / 2, 2.4, v) }
    if (t && made === 'visor') { c.fillStyle = ink('wave-head'); c.shadowColor = ink('lamp'); c.shadowBlur = 14; c.beginPath(); c.arc(Math.min(w - 6, Math.max(6, f * w)), h / 2, 5.5, 0, 7); c.fill(); c.shadowBlur = 0 } else if (t) { c.fillStyle = ink('wave-head'); c.fillRect(f * w - 1, 0, 2.5, h) }
  }
  /** For the radio, a tuning scale instead, with the needle where the station is on your dial. Drawn once, then left alone. */
  const scale = (force: boolean) => {
    const { s } = player.live!, l = player.kept, k = l.findIndex((x) => x.url === s.url), at = k < 0 ? [...s.url].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997 : (k + 0.5) / l.length, key = `${at}:${player.signal}`
    if (!force && key === drawn) return
    drawn = key
    const [c, w, h] = fit(cv), n = Math.floor(w / 7), a = ink('wave-played'), b = ink('wave-left'), on = player.signal === 'on'
    for (let i = 0; i <= n; i++) { const v = h * (i % 10 ? (i % 5 ? 0.26 : 0.46) : 0.78); c.fillStyle = on && Math.abs(i / n - at) < 0.09 ? a : b; c.fillRect(i * 7, (h - v) / 2, 2, v) }
    c.fillStyle = ink('wave-head'); c.fillRect(at * w - 1, 0, 2.5, h)
  }
  /** For an episode, a ruler: a mark for every minute, taller for every five and ten, and one for each part its notes list. The shape of
   *  an hour's talk says little, and working one out means going through the whole file. */
  let parts: number[] = [], partsFor = 0
  /** The same for a song from another program that isn't in your library: nobody's heard its shape, so it gets a mark for every few seconds. */
  const marks10 = (force: boolean) => {
    const t = player.track!, d = t.duration, f = d ? player.t / d : 0, w0 = cv.offsetWidth, key = `guest${t.id}:${Math.round(f * w0)}:${d}`
    if (!force && key === drawn) return
    drawn = key
    const [c, w, h] = fit(cv), a = ink('wave-played'), b = ink('wave-left'), every = [1, 2, 5, 10, 30].find((s) => (s / (d || 240)) * w >= 7) ?? 60, mid = h / 2
    for (let i = 0, at = 0; at < (d || 240); i++, at += every) { const v = h * (i % 10 ? (i % 5 ? 0.22 : 0.42) : 0.72), x = (at / (d || 240)) * w; c.fillStyle = d && x <= f * w ? a : b; c.fillRect(x, mid - v / 2, 2, v) }
    if (d) { c.fillStyle = ink('wave-head'); c.fillRect(f * w - 1, 0, 2.5, h) }
  }
  const ruler = (force: boolean) => {
    const t = player.track!, { e } = player.pod!, d = Math.max(1, t.duration), f = player.t / d, w0 = cv.offsetWidth
    if (partsFor !== e.id) { partsFor = e.id; parts = []; void notesFor(e).then((s) => { if (partsFor === e.id && player.pod) { parts = partsOf(s, e.secs); if (parts.length) draw(true) } }) }
    const key = `pod${e.id}:${Math.round(f * w0)}`
    if (!force && key === drawn) return
    drawn = key
    const [c, w, h] = fit(cv), a = ink('wave-played'), b = ink('wave-left'), every = [60, 120, 300, 600, 1200].find((s) => (s / d) * w >= 5) ?? 3600, mid = h / 2
    for (let i = 0, at = 0; at < d; i++, at += every) { const v = h * (i % 10 ? (i % 5 ? 0.22 : 0.42) : 0.72), x = (at / d) * w; c.fillStyle = x <= f * w ? a : b; c.fillRect(x, mid - v / 2, 2, v) }
    c.fillStyle = b; c.fillRect(0, mid - 1.5, w, 3); c.fillStyle = a; c.fillRect(0, mid - 1.5, f * w, 3)
    for (const at of parts) { const x = (at / d) * w; c.fillStyle = x <= f * w ? a : ink('accent'); c.beginPath(); c.moveTo(x, mid - 7); c.lineTo(x + 7, mid); c.lineTo(x, mid + 7); c.lineTo(x - 7, mid); c.fill() }
    c.fillStyle = ink('wave-head'); c.fillRect(f * w - 1, 0, 2.5, h)
  }
  shapeSubs.add((id) => { if (id === player.mine?.id) { begin(); draw(true) } })
  changed.add((kind, k) => { if (kind === 'prefs' && k === 'design') { scene.moved(); draw(true) } })
  const sing = () => { const s = words.lines[lineNow()]?.text ?? ''; if (line.textContent !== s) line.textContent = s; plan() }
  const plan = due(box, () => sing())
  wordSubs.add(sing)
  const tick = () => {
    const t = player.track, d = t?.duration ?? 0, l = player.live, g = player.guest?.g
    sing(); draw(); moonAt(art, d && !l ? player.t / d : 0)
    pos.hidden = !!l || (!!g && !g.seek)
    ;(prev as HTMLButtonElement).disabled = !!g && !g.prev; (next as HTMLButtonElement).disabled = !!g && !g.next
    if (document.activeElement !== pos || !pos.matches(':active')) pos.value = String(d ? (player.t / d) * 1000 : 0)
    pos.ariaValueText = `${time(player.t)} of ${time(d)}`
    now.textContent = l && !l.name ? '' : t ? time(player.t) : ''; end.textContent = l ? (player.signal === 'on' ? 'Live' : '') : t && d ? time(d) : ''
    const p = player.pod, [before, after] = hops()
    // Going forward in an episode is by half a minute or so, and the buttons say how far.
    const jumps = p ? `${store.prefs.podBack}/${store.prefs.podAhead}` : ''
    if (prev.dataset.of !== jumps) { prev.dataset.of = jumps; prev.innerHTML = p ? `<b>−${store.prefs.podBack}</b>` : icon.prev.html; next.innerHTML = p ? `<b>+${store.prefs.podAhead}</b>` : icon.next.html }
    if (prev.ariaLabel !== before) { prev.ariaLabel = prev.title = before; next.ariaLabel = next.title = after }
    if (p && d) end.textContent = `−${time((d - player.t) / player.speed)}`
    const stop = player.last ? `Stops after this ${p ? 'episode' : 'song'}` : player.sleepAt ? `Stops in ${Math.max(1, Math.round((player.sleepAt - Date.now()) / 60000))} min` : clock.says
    const r = stop || (l && signal()) || route(); how.classList.toggle('soon', !!stop); if (how.textContent !== r) how.textContent = r
    const say = player.on ? 'Pause' : 'Play'
    if (pp.ariaLabel !== say) { pp.ariaLabel = say; pp.innerHTML = (player.on ? icon.pause : icon.play).html }
  }
  const track = () => {
    const t = player.track
    const i = $<HTMLImageElement>('img', art); i.hidden = !t?.album.cover; if (!i.hidden) i.src = cover(t!.album, 640)
    title = t?.title ?? 'Nothing playing'
    const id = t?.id ?? -1, fresh = id !== last && last !== -1 && !!t
    last = id
    if (fresh) { titled = swept = waits = 0 }
    if (!titled) h1.textContent = title
    if (fresh && moves() && !document.hidden && cv.offsetWidth) enter(i)
    $('.by span', box).textContent = t ? byline(t) : lib.all.length ? 'Pick a song, or press play for the whole list.' : ''
    given()
    // An episode's only gone through if its loudness is wanted.
    const m = player.guest ? player.mine : t
    if (m && (!player.pod || store.audio.level !== 'off')) wantShapes('play', [m])
    getWords(); tick()
  }
  how.onclick = () => { if (clock.mood && !player.sleepAt) openMenu({ title: clock.says, items: [{ say: 'Arrive', note: clockTime(clock.due), more: () => timing(clock.due, (due) => clock.change({ due })) }, ...(Object.keys(MOODS) as Mood[]).map((mood): Item => ({ say: MOODS[mood][0], on: mood === clock.mood, run: () => clock.change({ mood }) })), '-', ...(Object.entries(THENS) as [Then, string][]).map(([then, say]): Item => ({ say, on: then === clock.then, run: () => clock.change({ then }) })), '-', { say: 'End the journey', run: () => clock.end() }] }, how); else if (player.last || player.sleepAt) openMenu({ items: (stopping() as { more(): Item[] }).more() }, how) }
  return { tick, track, fresh: track, marks: given, size: () => { if (scene.on) scene.moved(); else draw(true) }, skin: () => draw(true), rest: scene.rest }
}

export function lyrics(box: HTMLElement): View {
  // `hands` is when you last scrolled. For a few seconds after that it's left where you put it.
  let at = -2, said = -2, beat: Beat[] = [], bits: HTMLElement[] = [], hands = -1e9, notes = 0
  const list = el`<div class="lines"></div>`
  box.append(list)
  const plain = (i: number) => { const p = list.children[i], l = words.lines[i]; if (p && l) p.textContent = l.text || '♪' }
  /** The line being sung is split into its words. The others stay whole. */
  const split = (i: number) => {
    const p = list.children[i], l = words.lines[i]
    beat = beats(i); bits = []; said = -2
    if (!p || !l || !beat.length || !store.prefs.lyricWords) return
    p.classList.toggle('guess', !l.words.length)
    bits = beat.map((b, k) => { const e = document.createElement('i'); e.textContent = l.text.slice(k ? b.from : 0, beat[k + 1]?.from); return e })
    p.replaceChildren(...bits)
  }
  const center = (jump: boolean) => {
    const p = list.children[at] as HTMLElement | undefined
    if (!p || performance.now() - hands < 4000) return
    // The list goes straight to its place, then glides there from where it was. That's the graphics card's work, not the processor's, and
    // it still happens when Windows' own animations are off, which stops ordinary smooth scrolling.
    const was = box.scrollTop - new DOMMatrix(getComputedStyle(list).transform).m42
    box.scrollTop = list.offsetTop + p.offsetTop - box.clientHeight / 2 + p.offsetHeight / 2
    const by = box.scrollTop - was
    for (const g of list.getAnimations()) g.cancel()
    if (!jump && store.prefs.glide !== 'off' && Math.abs(by) > 0.5 && Math.abs(by) < box.clientHeight) list.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3, 0, .15, 1)' })
  }
  const sing = (jump = false) => {
    const i = words.lines.length ? lineNow() : -1
    if (i !== at) {
      plain(at); list.children[at]?.classList.remove('on')
      jump ||= at === -2
      at = i
      list.children[i]?.classList.add('on')
      split(i); center(jump)
    }
    const k = over(words.lines[i]) ? beat.length : sung(beat)
    if (k !== said) { said = k; bits.forEach((e, j) => (e.className = j < k ? 'was' : j === k ? 'now' : '')) }
    plan(beat)
  }
  const plan = due(box, () => sing())
  const tick = () => { if (player.pod) return; lookWords(box); sing() }
  const none = () => { const { say, act } = noWords(), p = el`<p class="none">${say}</p>`; if (act) { const b = el`<button>${act.say}</button>`; b.onclick = act.run; p.append(b) } return p }
  const build = () => {
    at = -2; hands = -1e9
    const p = player.pod
    box.classList.toggle('about', !!p)
    if (p) {
      // An episode has no words to follow, but it has notes. They're only put up once.
      if (notes === p.e.id) return
      notes = p.e.id; box.scrollTop = 0; list.replaceChildren()
      return void notesFor(p.e).then((text) => { if (notes === p.e.id && player.pod) list.replaceChildren(text ? notesOf(text, p.e, (s) => { const now = player.pod; if (now?.e.id === p.e.id) pods.play(now.e, s) }) : el`<p class="none">No notes came with this episode.</p>`) })
    }
    notes = 0
    box.scrollTop = 0
    list.replaceChildren(...(words.lines.length ? words.lines.map((l) => { if (l.at === null) return el`<p>${l.text}</p>`; const b = el`<button title="Go to this line">${l.text || '♪'}</button>`; b.onclick = () => { hands = -1e9; toLine(l) }; return b }) : [none()]))
    sing()
  }
  const look = () => { box.style.setProperty('--at-size', `${store.prefs.lyricSize}px`); box.classList.toggle('middle', store.prefs.lyricAlign === 'middle') }
  look()
  changed.add((kind, k) => { if (kind === 'prefs' && k.startsWith('lyric')) { look(); if (box.offsetWidth) build() } })
  box.addEventListener('wheel', () => (hands = performance.now()), { passive: true })
  wordSubs.add(build)
  onMenu(box, wordsMenu)
  return { tick, size() { center(true) }, track() { getWords(); build() } }
}
