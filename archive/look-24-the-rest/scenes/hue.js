// Shared by the fourth set of light layouts: other cold colours of light, and what the list is looking at.
import { clamp, tone } from './glow.js'
import './hue.css'

const INKS = { aqua: ['#86f3e3', '#3fdcc8', '#22ad9e'], violet: ['#c9c0ff', '#9f90ff', '#7a68ea'], ice: ['#d6efff', '#a3d3f2', '#6aa9d4'], royal: ['#b3cbff', '#7fa5ff', '#4f7cf0'] }
export const wash = '<div class="wash"></div>'
/** Turns the light, and the room it falls on, to another cold colour. */
export const ink = (root, name) => { const [a, b, c] = INKS[name]; for (const [k, v] of [['light', a], ['mid', b], ['deep', c]]) root.style.setProperty(`--${k}`, v); tone.light = a }
/** Where the list is: the chosen song if it's in view, otherwise the first one showing. */
export const looking = (api) => { const a = Math.ceil(api.first() - 0.3), n = Math.floor(api.box.clientHeight / api.rowH); return clamp(api.cur >= a && api.cur < a + n ? api.cur : a, 0, Math.max(0, api.items.length - 1)) }
export const label = (api, x) => (api.sort.tag ? api.sort.tag(x.b) : String(x.b))
/** The group of songs that song i belongs to. */
export const binOf = (api, i) => Math.max(0, api.bins.findLastIndex((x) => x.i <= i))
