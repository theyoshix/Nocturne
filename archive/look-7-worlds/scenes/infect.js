// Night OS, but whatever you play takes over the whole system.
import './infect.css'
import { albums, el, player, power, shuffled } from '../shared.js'
import { market } from './market.js'
import { net } from './net.js'
import os from './os.js'

const STRAINS = {
  Techno: ['foundry', 'Foundry'], Ambient: ['dream', 'Dreamglass'], Synthwave: ['grid', 'Sunset Grid'], Jazz: ['deco', 'Velvet Deco'],
  Electronic: ['circuit', 'Circuit'], Indie: ['acid', 'Acid Pop'], Classical: ['halo', 'Halo'],
}

export default async (root) => {
  root.classList.add('os')
  const desk = await os(root)
  root.querySelector('.paper').append(el('<div class="wall" aria-hidden="true"><i></i><i></i><i></i></div>'))

  // Apps that live on this desktop.
  const app = (key, title, col, make, w, h) => () => desk.open(key, () => { const body = el(`<div class="${key} inwin"></div>`); setTimeout(() => make(body)); return { title, col, w, h, body } })
  desk.add('The Net', '<div class="gl"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 2c1.500 0 3 2.500 3.400 6H8.600C9 6.500 10.500 4 12 4zM4.300 10a8 8 0 013.200-4.600A14 14 0 006.600 10zm0 4h2.300c.2 1.800.5 3.300 1 4.600A8 8 0 014.300 14zM12 20c-1.500 0-3-2.500-3.400-6h6.800C15 17.500 13.500 20 12 20zm4.500-1.400c.5-1.300.8-2.800 1-4.600h2.200a8 8 0 01-3.200 4.600zM17.500 10a14 14 0 00-1-4.600A8 8 0 0119.700 10z"/></svg></div>', app('net', 'The Net', '#ff3df0', net, 760, 540), '#ff3df0')
  desk.add('Exchange', '<div class="gl"><svg viewBox="0 0 24 24"><path d="M5 3h2v4h2v9H7v5H5v-5H3V7h2zM16 2h2v5h2v7h-2v6h-2v-6h-2V7h2z"/></svg></div>', app('market', 'The Exchange', '#2dff9b', market, 860, 560), '#2dff9b')

  const btn = el('<button class="strain" aria-haspopup="true" aria-expanded="false"></button>')
  const menu = el(`<div class="strains" hidden><label><input type="checkbox"> Keep this look, whatever plays</label><p>Or try one on:</p><div>${Object.entries(STRAINS).map(([g, [id, n]]) => `<button data-g="${g}"><b>${n}</b><span>${g}</span></button>`).join('')}</div></div>`)
  root.querySelector('.tidy').before(btn); root.append(menu)
  const keep = menu.querySelector('input')
  let genre = null, running

  const wear = (g, from) => {
    if (g === genre) return
    const first = genre === null
    genre = g
    const put = () => {
      root.dataset.strain = STRAINS[g][0]
      btn.textContent = STRAINS[g][1]
      menu.querySelectorAll('button').forEach((b) => (b.ariaPressed = String(b.dataset.g === g)))
      desk.paint()
    }
    if (first || power.lite || !document.startViewTransition) return put()
    // It breaks out of the album's window and eats its way across the screen.
    const b = (from ?? root.querySelector('.mini .art')).getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), N = 72
    const shape = (r, rough) => `polygon(${Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2, q = r * (1 + rough * (i % 2 ? 1 : 0.1) * (0.4 + 0.6 * Math.abs(Math.sin(i * 7.3)))); return `${(x + Math.cos(a) * q).toFixed(1)}px ${(y + Math.sin(a) * q).toFixed(1)}px` }).join(',')})`
    running?.skipTransition()
    const v = (running = document.startViewTransition(put))
    v.ready.then(() => document.documentElement.animate({ clipPath: [shape(0, 0), shape(R * 0.22, 0.7), shape(R * 0.55, 0.45), shape(R * 1.08, 0.2)] }, { duration: 1000, easing: 'cubic-bezier(.5, 0, .4, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {})
    v.finished.catch(() => {})
  }
  const home = () => desk.wins().find((w) => w.key === player.track.album.id && !w.min)?.el
  const show = (on) => { menu.hidden = !on; btn.ariaExpanded = String(on) }
  btn.onclick = () => show(menu.hidden)
  menu.onclick = (e) => { const b = e.target.closest('button'); if (b) wear(b.dataset.g, b) }
  keep.onchange = () => { if (!keep.checked) wear(player.track.album.genre, home()) }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { show(false); btn.focus() } })
  addEventListener('pointerdown', (e) => { if (!e.target.closest('.strains,.strain')) show(false) })

  // One of everything, so Next always changes the world.
  const mix = Object.keys(STRAINS).map((g, i) => shuffled(albums.filter((a) => a.genre === g), i + 3)[0].tracks[0])
  const mine = player.track
  player.queue = [mine, ...mix.filter((t) => t.album.genre !== 'Techno'), ...mix.filter((t) => t.album.genre === 'Techno')]; player.i = 0; player.t = 48
  let was
  player.subs.add(() => { if (was === player.track) return; was = player.track; if (!keep.checked) wear(was.album.genre, home()) })
  player.tell()
}
