// What Windows is told, for its media panel, the icon by the clock and the button in the taskbar.
import { backend } from './backend'
import { player } from './player'
import { changed, store } from './store'

export function desk() {
  let key = '', at = 0, when = 0, part: number | null | undefined, on: boolean | undefined
  const say = () => {
    const t = player.track, now = performance.now(), k = `${t?.id ?? 0}:${t?.title}:${t?.album.cover}:${player.on}:${store.options.media}`
    // Windows counts along by itself, so it only needs telling when something's different.
    if (k !== key || Math.abs(player.t - at - (player.on ? (now - when) / 1000 : 0)) > 2.5) {
      key = k; at = player.t; when = now
      backend.now({ title: t?.title ?? '', artist: t?.artist ?? '', album: t?.album.title ?? '', cover: t?.album.cover ?? '', on: player.on, at, length: t?.duration ?? 0 })
    }
    const p = store.prefs.taskbar && t?.duration ? Math.min(100, Math.round((player.t / t.duration) * 100)) : null
    if (p !== part || (p !== null && player.on !== on)) { part = p; on = player.on; backend.progress(p, on) }
  }
  player.subs.add(say)
  changed.add((kind, k) => { if (k === 'taskbar' || (kind === 'options' && k === 'media')) say() })
  say()
}
