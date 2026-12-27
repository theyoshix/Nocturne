// Shuffle, repeat and volume, together. Now playing has them, in the full window and in the small one. The Theater has only the volume.
import { stopping } from './actions'
import { $, el, icon } from './dom'
import { onMenu, type Item } from './menu'
import { player } from './player'
import { setPrefs, store } from './store'

export const nextRepeat = () => player.setRepeat(player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off')
const P = () => store.prefs

/** Makes a button, a slider and a number the volume. What comes back shows how loud it is, and only touches the page if that's changed. */
export function loudness(mute: HTMLButtonElement, vol: HTMLInputElement, says: HTMLElement) {
  mute.onclick = () => player.mute()
  vol.oninput = () => player.volume(Number(vol.value))
  let was = ''
  return () => {
    const g = player.guest?.g.name ?? '', at = player.level, low = player.dip !== null && !g, to = low ? store.options.duck_to : 1, key = `${at}${g}${player.dial}${player.dip}${to}`
    if (key === was) return
    was = key
    mute.classList.toggle('none', !at); mute.ariaLabel = mute.title = at ? 'Mute' : 'Sound back on'
    if (vol.value !== String(at)) vol.value = String(at)
    // While someone's talking the bar shows how loud it really is, and the handle where it goes back to.
    vol.style.setProperty('--at-vol', `${at * to}%`)
    says.textContent = String(at)
    vol.disabled = mute.disabled = !player.dial; vol.title = low ? `Lowered while people talk${player.dip ? ` on ${player.dip}` : ''}` : !player.dial ? `${g} has its own volume` : g ? `${g}’s volume` : 'Volume'
  }
}

export function mixer(): HTMLElement {
  const box = el`<div class="mix"><button class="ib" data-m="shuffle" aria-label="Shuffle" title="Shuffle">${icon.shuffle}</button><button class="ib" data-m="repeat">${icon.repeat}<small>1</small></button><button class="ib" data-m="mute" title="Mute">${icon.sound}</button><input type="range" min="0" max="100" aria-label="Volume" title="Volume"><output></output></div>`
  const shuffle = $('[data-m=shuffle]', box), rep = $('[data-m=repeat]', box), loud = loudness($<HTMLButtonElement>('[data-m=mute]', box), $<HTMLInputElement>('input', box), $('output', box))
  shuffle.onclick = () => player.setShuffle(!player.shuffle)
  rep.onclick = nextRepeat
  let was = ''
  const show = () => {
    loud()
    const key = `${player.shuffle}${player.repeat}`
    if (key === was) return
    was = key
    shuffle.ariaPressed = String(player.shuffle); rep.ariaPressed = String(player.repeat !== 'off'); rep.classList.toggle('one', player.repeat === 'one')
    rep.title = rep.ariaLabel = { off: 'Repeat: off', all: 'Repeat: the whole list', one: 'Repeat: this song' }[player.repeat]
  }
  player.subs.add(show)
  show()
  onMenu(shuffle, () => ({ title: 'Shuffle', items: [
    { say: 'Off', on: !player.shuffle, run: () => player.setShuffle(false) }, ...([['songs', 'Songs'], ['albums', 'Albums']] as const).map(([v, say]): Item => ({ say, on: player.shuffle && P().shuffle === v, run: () => { setPrefs({ shuffle: v }); player.setShuffle(true) } })), '-',
    ...([['none', 'No preference'], ['rated', 'Prefer top rated'], ['fresh', 'Prefer not played lately']] as const).map(([v, say]): Item => ({ say, on: P().favor === v, off: P().shuffle === 'albums', run: () => { setPrefs({ favor: v }); if (player.shuffle) player.setShuffle(true) } })),
  ] }))
  onMenu(rep, () => ({ title: 'Repeat', items: [
    ...([['off', 'Off'], ['all', 'The whole list'], ['one', 'This song']] as const).map(([v, say]): Item => ({ say, on: player.repeat === v, run: () => player.setRepeat(v) })), '-',
    ...([['off', 'Then stop'], ['like', 'Then similar'], ['loved', 'Then favorites'], ['any', 'Then anything']] as const).map(([v, say]): Item => ({ say, on: P().dj === v, off: player.repeat !== 'off', run: () => setPrefs({ dj: v }) })), '-', stopping(),
  ] }))
  return box
}
