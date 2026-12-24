// Mockups to click around in, not the app: no sound, and nothing is saved.
// ?s=<name> picks one.
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/500.css'
import '@fontsource/tektur/700.css'
import { power } from './shared.js'

const scenes = {
  mix: ['Combined', () => import('./scenes/mix.js')],
  booklet: ['Tablet: booklet', () => import('./scenes/booklet.js')],
  browser: ['Tablet: browser', () => import('./scenes/browser.js')],
  tonight: ['Tonight', () => import('./scenes/tonight.js')],
  board: ['Departures', () => import('./scenes/board.js')],
  cascade: ['Cascade', () => import('./scenes/cascade.js')],
  ridge: ['Ridge', () => import('./scenes/ridge.js')],
  loose: ['Loose', () => import('./scenes/loose.js')],
  wall: ['Wall', () => import('./scenes/wall.js')],
  slate: ['Terminals, refined', () => import('./scenes/slate.js')],
  strip: ['The Strip', () => import('./scenes/strip.js')],
  os: ['Night OS', () => import('./scenes/os.js')],
  rig: ['The rig (minimalist)', () => import('./scenes/rig.js')],
  wheel: ['The wheel', () => import('./scenes/wheel.js')],
}
const asked = new URLSearchParams(location.search).get('s')
const now = Object.hasOwn(scenes, asked ?? '') ? asked : 'mix'
// Most mockups redraw all the time, which is heavy on the processor, so they start in Lite until you choose Overdrive.
// These only draw when something changes, so they start with their motion on.
if (sessionStorage.getItem('mock-lite') === null) power.lite = !['mix', 'booklet', 'browser'].includes(now)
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
