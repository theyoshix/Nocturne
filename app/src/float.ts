// How the small windows behave on top of other things: see-through once you've left them alone, solid when you come back, and out of the
// mouse's way altogether if you want that. Windows does the fading, so nothing in here runs while it's just sitting there.
import { backend } from './backend'
import { changed, moves, store } from './store'

let on = false, over = false, front = false, wait = 0, turn = 0

/** Whether you're using it: the mouse is on it, or it's what you switched to while the mouse goes through it. */
const busy = () => over || (store.prefs.through && front)
const put = (solid: number) => backend.veil(solid, on && store.prefs.through, moves()).catch(() => false)
async function wake() {
  const me = ++turn
  clearTimeout(wait)
  if (!on) return
  front = await put(1)
  if (me !== turn) return
  if (store.prefs.fade && !busy()) wait = window.setTimeout(() => void put(store.prefs.fadeTo), store.prefs.fadeAfter * 1000)
}
/** Starts and stops it. The full window is never see-through. */
export function float(small: boolean) { const was = on; on = small; over = false; if (on || was) void (on ? wake() : (turn++, clearTimeout(wait), put(1))) }

const page = document.documentElement
page.addEventListener('pointerenter', () => { over = true; void wake() })
page.addEventListener('pointerleave', () => { over = false; void wake() })
// Going somewhere else counts as leaving, even if the window never saw the mouse go.
backend.on('front', (is) => { if (!is) over = false; void wake() })
addEventListener('keydown', () => { if (on && !busy()) void wake() })
changed.add((kind, k) => { if (kind === 'prefs' && on && (k === 'through' || k.startsWith('fade'))) void wake() })
