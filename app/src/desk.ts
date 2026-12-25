// What Windows is told, for its media panel, the icon by the clock and the button in the taskbar.
import { backend } from './backend'
import { player } from './player'
import { changed, store } from './store'

export function desk() {
  let key = '', at = 0, when = 0, part: number | null | undefined, on: boolean | undefined
  const say = () => {
    // Only what's playing here. What other programs play, they say themselves.
    const { track: t, on: going, t: place } = player.ours, now = performance.now(), k = `${t?.id ?? 0}:${t?.title}:${t?.album.cover}:${going}:${store.options.media}`
    // Windows counts along by itself, so it only needs telling when something's different.
    if (k !== key || Math.abs(place - at - (going ? (now - when) / 1000 : 0)) > 2.5) {
      key = k; at = place; when = now
      backend.now({ title: t?.title ?? '', artist: t?.artist ?? '', album: t?.album.title ?? '', cover: t?.album.cover ?? '', on: going, at, length: t?.duration ?? 0 })
    }
    const d = player.track?.duration, p = store.prefs.taskbar && d ? Math.min(100, Math.round((player.t / d) * 100)) : null
    if (p !== part || (p !== null && player.on !== on)) { part = p; on = player.on; backend.progress(p, on) }
  }
  player.subs.add(say)
  changed.add((kind, k) => { if (k === 'taskbar' || (kind === 'options' && k === 'media')) say() })
  say()
}
