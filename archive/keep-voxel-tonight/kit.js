// Pieces for the third set of light layouts, on top of glow.js (which is saved as it was).
import { cover, keys, name, soon, wave } from './glow.js'
import './kit.css'
export { power } from '../shared.js'

const rest = `${name}${keys}<p class="fmt"></p>${soon}${wave}</section>`
export const bare = `<section class="ply" aria-label="Now playing">${rest}`
export const ply = `<section class="ply" aria-label="Now playing">${cover}${rest}`
export const chips = '<div class="secs top" aria-label="Filters"></div>'
/** Sets --name on the root; numbers are pixels. */
export const put = (root, o) => { for (const [k, v] of Object.entries(o)) root.style.setProperty(`--${k}`, typeof v === 'number' ? `${v}px` : v) }
/** The albums in the list, in the order they first appear. */
export const lineup = (api) => [...new Set(api.items.map((t) => t.album))]
/** What a scene draws with in Lite, where nothing moves by itself. */
export const still = { now: 0, f: 0, lite: true, lv: Array(48).fill(0.35), bars: [] }
