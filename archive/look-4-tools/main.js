// Mockups to click around in, not the app: no sound, and nothing is saved.
// ?s=<name> picks one.
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/600.css'
import '@fontsource/tektur/500.css'
import '@fontsource/tektur/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/700.css'

const scenes = {
  patchbay: ['Patchbay', () => import('./scenes/patchbay.js')],
  loadouts: ['Loadouts', () => import('./scenes/loadouts.js')],
  terminal: ['The terminal', () => import('./scenes/terminal.js')],
}
const asked = new URLSearchParams(location.search).get('s')
const now = Object.hasOwn(scenes, asked ?? '') ? asked : 'patchbay'
document.querySelector('nav').innerHTML = Object.entries(scenes)
  .map(([id, [name]]) => `<a href="?s=${id}" ${id === now ? 'aria-current="page"' : ''}>${name}</a>`)
  .join('')
const view = document.getElementById('view')
view.className = now
const [name, open] = scenes[now]
await (await open()).default(view)
document.title = `${name} (ready)`
