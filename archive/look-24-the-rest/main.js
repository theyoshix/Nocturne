// Mockups to click around in, not the app: no sound, and nothing is saved.
// ?s=<name> picks one. These were archived on 2026-12-24; this folder has its own copy of the code they share.
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/500.css'
import '@fontsource/tektur/700.css'
import { power } from './shared.js'

const scenes = {
  sketches: ['Sketches', () => import('./scenes/sketches.js')],
  folio: ['Folio', () => import('./scenes/folio.js')],
  kin: ['Light: kin', () => import('./scenes/kin.js')],
  arc: ['Projector: arc', () => import('./scenes/arc.js')],
  carousel: ['Projector: carousel', () => import('./scenes/carousel.js')],
  tablet: ['Tablet', () => import('./scenes/tablet.js')],
  thrower: ['Projector table', () => import('./scenes/thrower.js')],
  voxel: ['Voxel', () => import('./scenes/voxel.js')],
  loom: ['Loom', () => import('./scenes/loom.js')],
  orrery: ['Orrery', () => import('./scenes/orrery.js')],
  drum: ['Drum', () => import('./scenes/drum.js')],
  prism: ['Prism', () => import('./scenes/prism.js')],
  fan: ['Fan', () => import('./scenes/fan.js')],
  globe: ['Globe', () => import('./scenes/globe.js')],
  pocket: ['Pocket', () => import('./scenes/pocket.js')],
  beam: ['Beam', () => import('./scenes/beam.js')],
  core: ['Core', () => import('./scenes/core.js')],
  field: ['Songfield', () => import('./scenes/field.js')],
  term: ['Terminals', () => import('./scenes/term.js')],
  holo: ['Holograms', () => import('./scenes/holo.js')],
  lunaris: ['Lunaris moves in', () => import('./scenes/lunaris.js')],
}
const asked = new URLSearchParams(location.search).get('s')
const now = Object.hasOwn(scenes, asked ?? '') ? asked : 'sketches'
// Most mockups redraw all the time, which is heavy on the processor, so they start in Lite until you choose Overdrive.
// These only draw when something changes, so they start with their motion on.
if (sessionStorage.getItem('mock-lite') === null) power.lite = !['sketches', 'folio', 'kin', 'arc', 'carousel', 'tablet', 'thrower'].includes(now)
const nav = document.querySelector('nav')
nav.innerHTML = Object.entries(scenes)
  .map(([id, [name]]) => `<a href="?s=${id}" ${id === now ? 'aria-current="page"' : ''}>${name}</a>`)
  .join('') + '<button></button>'
const toggle = nav.querySelector('button')
const label = () => { toggle.textContent = power.lite ? 'Lite' : 'Overdrive'; toggle.ariaLabel = `Power: ${toggle.textContent}. Switch`; document.body.classList.toggle('lite', power.lite) }
toggle.onclick = () => { power.set(!power.lite); label() }
label()
const view = document.getElementById('view')
view.className = now
const [name, open] = scenes[now]
await (await open()).default(view)
document.title = `${name} (ready)`
