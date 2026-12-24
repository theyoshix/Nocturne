// Mockups to click around in, not the app: no sound, and nothing is saved.
// ?s=<name> picks one.
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/500.css'
import '@fontsource/tektur/700.css'
import { power } from './shared.js'

const scenes = {
  infect: ['Infection', () => import('./scenes/infect.js')],
  net: ['The Net', () => import('./scenes/net.js')],
  versus: ['Character Select', () => import('./scenes/versus.js')],
  market: ['The Exchange', () => import('./scenes/market.js')],
  zoom: ['Deep Zoom', () => import('./scenes/zoom.js')],
}
const asked = new URLSearchParams(location.search).get('s')
const now = Object.hasOwn(scenes, asked ?? '') ? asked : 'infect'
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
