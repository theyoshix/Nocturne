// The designs of Now playing. A design draws behind the pane's own names and buttons, round where the cover and the song's shape would be,
// so whatever the pane can do works in all of them. Without one, nothing in here runs.
import './designs.css'
import { $, el, fit } from '../dom'
import { cover, type Album, type Track } from '../library'
import type { Item } from '../menu'
import { player, shapeOf } from '../player'
import { moves, setPrefs, store } from '../store'
import { tone } from '../theme/tones'
import { chart, eyepiece, orrery } from './glass'
import { clamp, type Box, type Design, type Now } from './paint'
import { rainy } from './rainy'

export const DESIGNS = { orrery, eyepiece, chart, rainy } satisfies Record<string, Design>
export type DesignId = 'plain' | keyof typeof DESIGNS
export const designs: [DesignId, string][] = [['plain', 'Standard'], ...(Object.entries(DESIGNS) as [DesignId, Design][]).map(([k, d]): [DesignId, string] => [k, d.name])]
export const designItems = (): Item[] => designs.map(([k, say]) => ({ say, on: (store.prefs.design ?? 'plain') === k, run: () => setPrefs({ design: k }) }))
const picked = (): Design | null => (DESIGNS as Record<string, Design>)[store.prefs.design] ?? null

const CHANGE = 750, FRAME = 1000 / 30
/** Covers that are being drawn with. Only a few are kept. */
const pics = new Map<string, HTMLImageElement>()
function pic(a: Album | undefined, size: 128 | 640, ready: () => void): HTMLImageElement | null {
  const src = a?.cover ? cover(a, size) : ''; if (!src) return null
  let i = pics.get(src); if (!i) { i = new Image(); i.onload = ready; i.src = src; pics.set(src, i); if (pics.size > 10) pics.delete(pics.keys().next().value!) }
  return i
}

export function designed(box: HTMLElement) {
  // They're drawn for the pane. The mini window has no place for one: nothing there says how large it is, so it'd grow every time it's drawn.
  const wanted = () => (box.classList.contains('k-mini') ? null : picked())
  const still = el<HTMLCanvasElement>`<canvas class="scene"></canvas>`, live = el<HTMLCanvasElement>`<canvas class="scene"></canvas>`, next = el`<div class="nexts"></div>`, pos = $<HTMLInputElement>('.wv input', box)
  let d: Design | null = null, key = '', id = -1, since = -1e9, was: Album | undefined, album: Album | undefined, turned = 0, last = 0, going = 0, away = false, spots: { art: Box; wave: Box; gap: Box | null } | null = null
  /** Puts on whichever design's chosen. Says whether there is one. */
  const wear = () => {
    const n = wanted(); if (n === d) return !!d
    d = n; key = ''; spots = null; box.classList.toggle('designed', !!d); for (const k of ['glass', 'dark']) box.classList.toggle(`on-${k}`, d?.on === k); box.classList.toggle('round', !!d?.round); box.classList.toggle('turns', !!d?.drag); if (d) box.dataset.design = store.prefs.design; else delete box.dataset.design
    if (!d) { still.remove(); live.remove(); next.remove(); return false }
    box.prepend(still, live); box.append(next); live.hidden = !d.live; return true
  }
  const place = () => {
    const o = box.getBoundingClientRect(), k = o.width / box.offsetWidth || 1, at = (e: Element | Range): Box => { const r = e.getBoundingClientRect(); return { x: (r.x - o.x) / k, y: (r.y - o.y) / k, w: r.width / k, h: r.height / k } }
    const art = at($('.art', box)), wave = at($('.wv', box)), tx = at($('.tx', box)), tri = at($('.tri', box)), long = (q: string) => { const r = document.createRange(); r.selectNodeContents($(q, box)); return at(r) }
    // A name that's cut short takes up all the room there is.
    const from = Math.min(tx.x + tx.w, Math.max(...['h1', '.by', '.ly'].map((q) => { const r = long(q); return r.x + r.w }))) + 28, w = tri.x - 24 - from
    return { art, wave, gap: w > 210 && tri.y < wave.y && tri.y < tx.y + tx.h ? { x: from, y: 0, w, h: wave.y } : null }
  }
  const now = (cv: HTMLCanvasElement): Now => {
    const [c, w, h] = fit(cv), t = player.track, m = player.mine, s = (m && shapeOf(m)) || null, onAir = !!player.live, len = t?.duration ?? 0, name = t ? `${t.artist}${t.album.title}${t.title}` : ''
    let seed = 7; for (const x of name) seed = (seed * 31 + x.charCodeAt(0)) % 99991
    // Without its shape, it's the same quiet everywhere, a little uneven.
    const loud = (f: number) => (s?.length ? s[Math.floor(clamp(f, 0, 0.9999) * s.length)] / 255 : 0.34 + 0.12 * Math.sin(f * 61 + seed) * Math.sin(f * 23))
    const peak = (a: number, b: number) => { let v = 0; for (let i = 0; i <= 6; i++) v = Math.max(v, loud(a + ((b - a) * i) / 6)); return v }
    const e = moves() ? 1 - (1 - clamp((performance.now() - since) / CHANGE)) ** 3 : 1, big = () => { key = ''; draw() }
    return { c, w, h, ...(spots ??= place()), f: onAir ? (player.signal === 'on' ? 1 : 0) : len ? clamp(player.t / len) : 0, len, t: player.t, live: onAir, loud, peak, seed, a: tone('lamp'), b: tone('lamp-low'), cover: pic(album, 640, big), was: e < 1 ? pic(was, 640, big) : null, e, album: album?.title ?? '', turned, glass: !!box.closest('[data-stuff=window]'),
      next: player.aside ? [] : player.queue.slice(player.i + 1, player.i + 4).map((x: Track) => ({ img: pic(x.album, 128, big), name: x.title })) }
  }
  const busy = () => performance.now() - since < CHANGE && moves()
  const spins = () => !!d?.live && player.on && moves() && !away && !document.hidden && box.offsetWidth > 0
  const step = (at: number) => {
    going = 0
    if (!d) return
    if (at - last < FRAME - 4) { going = requestAnimationFrame(step); return }
    if (spins()) turned += Math.min(0.1, (at - last) / 1000)
    last = at
    if (busy()) { key = ''; paint() } else if (key.endsWith('~')) { key = ''; paint() } else if (d.live) d.live(now(live))
    if (busy() || spins()) going = requestAnimationFrame(step)
  }
  const wake = () => { if (!going && (busy() || spins())) { last = performance.now() - FRAME; going = requestAnimationFrame(step) } }
  function paint() {
    if (!d || !box.offsetWidth) return
    const n = now(still); d.draw(n); if (d.live) d.live(now(live))
    // Said with a mark at the end while a song's coming in, so it's drawn once more when that's done.
    key = `${id} ${Math.round(n.f * n.wave.w * 2)}${busy() ? '~' : ''}`
    const h = d.hits ?? []; while (next.children.length > h.length) next.lastElementChild!.remove()
    h.forEach(([x, y, r], i) => {
      let b = next.children[i] as HTMLElement | undefined; if (!b) { b = el`<button></button>`; const k = i + 1; b.onclick = () => player.jump(player.i + k); next.append(b) }
      const name = n.next[i]?.name ?? ''; if (b.title !== name) { b.title = name; b.ariaLabel = `Play ${name}` } Object.assign(b.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${r * 2}px`, height: `${r * 2}px` })
    })
  }
  function draw(force = false) {
    if (!wear()) return false
    away = false
    const t = player.track, now = t?.id ?? -1
    if (now !== id || t?.album !== album) { if (now !== id && id !== -1 && box.offsetWidth) since = performance.now(); was = album; album = t?.album; id = now; spots = null; key = '' }
    const w = spots?.wave.w ?? 1, f = player.live ? 1 : t?.duration ? player.t / t.duration : 0
    if (force || key !== `${id} ${Math.round(clamp(f) * w * 2)}`) paint()
    wake(); return true
  }
  // An engraved barrel's turned by hand, so it goes by how far you pull it.
  const wv = $('.wv', box)
  wv.addEventListener('pointerdown', (e) => {
    if (!d?.drag || !player.track?.duration || pos.hidden || e.button) return
    e.preventDefault(); wv.setPointerCapture(e.pointerId); const x = e.clientX, t = player.t, per = d.drag(now(still)); paint()
    const move = (v: PointerEvent) => { player.seek(clamp(t + (v.clientX - x) * per, 0, player.track!.duration - 0.2)); draw(true) }, up = () => { wv.removeEventListener('pointermove', move); wv.removeEventListener('pointerup', up); wv.removeEventListener('pointercancel', up) }
    wv.addEventListener('pointermove', move); wv.addEventListener('pointerup', up); wv.addEventListener('pointercancel', up)
  })
  return { get on() { return !!wanted() }, draw, /** The pane was laid out again. */ moved() { spots = null; draw(true) }, rest() { away = true } }
}
