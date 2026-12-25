// The wheel. Q opens it (or another key, if you've chosen one) around the mouse, and everything on it is a button: what's under the pointer lights up, and that's what a click
// gets. Holding Q works too: point at something and let go. Rolling the mouse wheel changes the volume.
import { PATHS, $, $$, clamp, el, html, many } from './dom'
import { cover, lib } from './library'
import { closeMenu } from './menu'
import { combo, keyOf } from './keys'
import { backend } from './backend'
import { kind, player } from './player'
import { pods } from './podcasts'
import { store } from './store'

interface Kid { name: string; sub: string; img?: string; run(): void }
interface Entry { name: string; icon: keyof typeof PATHS; run?(): void; kids?: Kid[] }
type Spot = { i: number; j: number | null }
const RAD = Math.PI / 180, STEP = 27, GAP = 2.5, SIZE = 740
/** The two rings, from the middle out. Drawing and pointing both go by these. */
const NEAR = [110, 204], FAR = [212, 348], BETWEEN = (NEAR[1] + FAR[0]) / 2
const pt = (a: number, r: number) => [Math.cos(a * RAD) * r, Math.sin(a * RAD) * r].map((v) => v.toFixed(1))
const cell = (a: number, half: number, r0: number, r1: number) => { const g0 = GAP / r0 / RAD, g1 = GAP / r1 / RAD, p = (x: number, r: number) => pt(x, r).join(' '); return `M${p(a - half + g1, r1)}A${r1} ${r1} 0 0 1 ${p(a + half - g1, r1)}L${p(a + half - g0, r0)}A${r0} ${r0} 0 0 0 ${p(a - half + g0, r0)}Z` }
const angle = (i: number) => i * 45 - 90, off = (a: number, b: number) => ((a - b + 540) % 360) - 180

export function wheel(root: HTMLElement, more: () => { looks: Kid[]; sets: Kid[]; sizes: Kid[] }, able: () => boolean) {
  const veil = el`<div class="veil" hidden><svg class="ring" viewBox="-370 -370 740 740"></svg><div class="hub"><small></small><b></b><span></span></div></div>`, ring = veil.firstElementChild!, [ha, hb, hc] = $('.hub', veil).children
  root.append(veil)
  let open = false, hot: Spot | null = null, list: Entry[] = [], back: Element | null = null, mouse = { x: innerWidth / 2, y: innerHeight / 2 }
  /** Whose choices are fanned out, and a wait before swapping them for another's. */
  let fan: number | null = null, wait = 0
  /** Since when Q has been held down, and where the mouse was then. */
  let held = 0, start = mouse

  const entries = (): Entry[] => {
    const m = more(), recent = [...lib.albums].map((a) => ({ a, t: Math.max(...a.tracks.map((t) => t.played || 0)) })).sort((x, y) => y.t - x.t).slice(0, 5).map((x) => x.a)
    return [
      { name: player.on ? 'Pause' : 'Play', icon: player.on ? 'pause' : 'play', run: () => player.toggle() },
      player.live ? { name: 'Stations', icon: 'radio', kids: player.kept.filter((s) => s.url !== player.live!.s.url).slice(0, 5).map((s) => ({ name: s.name, sub: kind(s), img: s.cover && backend.cover(s.cover, 128), run: () => player.tune(s) })) } : player.pod ? { name: 'To hear', icon: 'pods', kids: pods.ahead.slice(0, 5).map((e) => { const s = pods.show(e.show)!; return { name: e.title, sub: s.name, img: s.cover && backend.cover(s.cover, 128), run: () => pods.play(e) } }) } : { name: 'Up next', icon: 'queue', kids: player.queue.slice(player.i + 1, player.i + 5).map((x, k) => ({ name: x.title, sub: x.artist, img: cover(x.album), run: () => player.jump(player.i + k + 1) })) },
      { name: player.pod ? `+${store.prefs.podAhead} s` : 'Skip', icon: 'next', run: () => player.go(1) },
      { name: 'Albums', icon: 'albums', kids: recent.map((a) => ({ name: a.title, sub: a.artist, img: cover(a), run: () => player.play(a.tracks) })) },
      { name: 'Looks', icon: 'look', kids: m.looks }, { name: 'Panes', icon: 'lay', kids: m.sets }, { name: player.pod ? `−${store.prefs.podBack} s` : 'Back', icon: 'prev', run: () => player.go(-1) }, { name: 'Size', icon: 'small', kids: m.sizes },
    ]
  }
  const draw = () => {
    ring.innerHTML = html`<circle class="volbg" r="98"/><circle class="vol" r="98" pathLength="100"/>${list.map((it, i) => {
      const [x, y] = pt(angle(i), 157), kids = (i === fan && it.kids) || []
      return html`<g class="cell ${kids.length > 0 && 'of'}" data-at="${i}"><path d="${cell(angle(i), 22.5, NEAR[0], NEAR[1])}"/><g transform="translate(${x} ${y})"><path class="ic" d="${PATHS[it.icon]}" transform="translate(-14 -22) scale(1.16)"/><text y="24">${it.name}</text></g></g>${kids.map((k, j) => {
        const b = angle(i) + (j - (kids.length - 1) / 2) * STEP, [kx, ky] = pt(b, 280)
        return html`<g class="cell kid" data-at="${i}.${j}"><path d="${cell(b, STEP / 2, FAR[0], FAR[1])}"/>${k.img ? html`<image href="${k.img}" x="${Number(kx) - 45}" y="${Number(ky) - 45}" width="90" height="90"/>` : html`<text x="${kx}" y="${Number(ky) + 6}" class="big">${k.name}</text>`}</g>`
      })}`
    })}`.html
    light()
  }
  /** What's lit, and what the middle says about it. */
  const light = () => {
    const name = hot && (hot.j === null ? `${hot.i}` : `${hot.i}.${hot.j}`), it = hot && list[hot.i], k = it && hot!.j !== null ? it.kids?.[hot!.j!] : null
    for (const c of $$('.cell', veil)) c.classList.toggle('on', c.dataset.at === name)
    $('.vol', ring).setAttribute('stroke-dasharray', `${player.level} 100`)
    veil.classList.toggle('can', !!hot)
    ha.textContent = k ? it!.name : hot ? '' : `Volume ${player.level}`
    hb.textContent = k?.name ?? it?.name ?? player.track?.title ?? 'Nocturne'
    hc.textContent = k?.sub ?? (it ? (it.kids ? (it.kids.length ? many(it.kids.length, 'choice') : 'Nothing here yet') : '') : (player.track?.artist ?? ''))
  }
  const spread = (i: number) => { clearTimeout(wait); const f = list[i].kids?.length ? i : null; if (f !== fan) { fan = f; draw() } }

  /** What's drawn at a point in the window. */
  const at = (x: number, y: number): Spot | null => {
    const b = ring.getBoundingClientRect(), z = b.width / SIZE, dx = (x - b.left) / z - SIZE / 2, dy = (y - b.top) / z - SIZE / 2, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx) / RAD
    if (r >= NEAR[0] - 1 && r < BETWEEN) return { i: (Math.round((a + 90) / 45) + 8) % 8, j: null }
    if (fan === null || r < BETWEEN || r > FAR[1] + 1) return null
    const n = list[fan].kids!.length, j = Math.floor(off(a, angle(fan)) / STEP + n / 2)
    return j >= 0 && j < n ? { i: fan, j } : null
  }
  const point = () => {
    const h = at(mouse.x, mouse.y)
    if (h?.i === hot?.i && h?.j === hot?.j) return
    hot = h
    clearTimeout(wait)
    // On the way out to a far choice the pointer can clip the next cell along, so its choices wait a moment before taking over.
    if (h && h.j === null && h.i !== fan) { if (fan === null) spread(h.i); else wait = window.setTimeout(() => spread(h.i), 140) }
    light()
  }

  const close = () => { if (!open) return; clearTimeout(wait); open = false; held = 0; veil.hidden = true; if (back instanceof HTMLElement) back.focus({ preventScroll: true }) }
  /** Does what's lit. Something with choices fans them out and stays; pressing nothing puts the wheel away. */
  const act = () => {
    const h = hot, it = h && list[h.i]
    if (h && it?.kids && h.j === null) return spread(h.i)
    close()
    if (h && it) (h.j === null ? it : it.kids![h.j]).run?.()
  }
  /** Around a point, or as near to it as the whole wheel fits. */
  const show = (x: number, y: number) => {
    closeMenu()
    back = document.activeElement; list = entries(); open = true; hot = fan = null; veil.hidden = false
    const r = ring.getBoundingClientRect().width / 2, w = veil.clientWidth, h = veil.clientHeight
    const fits = (v: number, long: number) => `${Math.round(long < r * 2 ? long / 2 : clamp(v, r, long - r))}px`
    veil.style.setProperty('--at-x', fits(x, w)); veil.style.setProperty('--at-y', fits(y, h))
    draw(); point()
  }

  addEventListener('pointermove', (e) => { mouse = { x: e.clientX, y: e.clientY }; if (open) point() })
  addEventListener('keydown', (e) => {
    const q = combo(e) === keyOf('wheel')
    if (!open) {
      if (!q || e.repeat || !able() || (e.target as Element).closest('input:not([type=range]), select, textarea') || document.querySelector('dialog[open]')) return
      show(mouse.x, mouse.y); held = performance.now(); start = mouse
      return
    }
    if (q) { if (!e.repeat) close(); return }
    if (e.key === 'Escape') { e.stopPropagation(); return close() }
    const turn = { ArrowRight: 1, ArrowLeft: -1 }[e.key], n = hot ? (list[hot.i].kids?.length ?? 0) : 0
    if (turn) hot = hot && hot.j !== null ? { i: hot.i, j: (hot.j + turn + n) % n } : { i: hot ? (hot.i + turn + 8) % 8 : 0, j: null }
    else if (e.key === 'ArrowUp') hot = !hot ? { i: 0, j: null } : n ? { i: hot.i, j: hot.j ?? 0 } : hot
    else if (e.key === 'ArrowDown') hot = hot && hot.j !== null ? { i: hot.i, j: null } : null
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation()
      if (hot && hot.j === null && n) { hot = { i: hot.i, j: 0 }; spread(hot.i); light() } else if (hot) act()
      return
    } else return
    e.preventDefault()
    if (hot) spread(hot.i)
    light()
  }, true)
  // A tap leaves the wheel open for clicking. Held while pointing at something, letting go chooses it.
  addEventListener('keyup', (e) => {
    if (!keyOf('wheel').endsWith(e.code) || !open || !held) return
    const tap = performance.now() - held < 250 || Math.hypot(mouse.x - start.x, mouse.y - start.y) < 5
    held = 0
    if (!tap) act()
  })
  addEventListener('blur', () => { if (held) close() })
  root.addEventListener('wheel', (e) => { if (!open) return; e.preventDefault(); player.volume(player.level - Math.sign(e.deltaY) * store.prefs.step); light() }, { passive: false, capture: true })
  veil.onpointerdown = (e) => { if (e.button === 2) return close(); if (e.button) return; mouse = { x: e.clientX, y: e.clientY }; point(); clearTimeout(wait); held = 0 }
  veil.onclick = (e) => { mouse = { x: e.clientX, y: e.clientY }; point(); act() }
  return { show: () => show(innerWidth / 2, innerHeight / 2), get open() { return open } }
}
