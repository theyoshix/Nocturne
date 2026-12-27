// Where somebody's singing in a song, how far their mouth's open and when they hold a note, so Lunaris can sing along. The helper that finds the
// singing for karaoke goes through a song once while she's on stage (src-tauri/src/audio/choir.rs), and leaves a byte for every 40 ms.
import { backend } from '../backend'
import { player } from '../player'
import { store } from '../store'

/** Seconds to a byte, what one says if nobody's listened to that bit yet, and how long there has to be no singing for it to be a break. */
const SLOT = 1760 / 44100, UNHEARD = 255, BREAK = 100
/** How long before the sound her mouth moves, as mouths do. */
const EARLY = 0.03

export interface Sung { /** 0 is shut, 0.5 half open and 1 open. */ mouth: number; /** She's holding a note. */ held: boolean; /** Nobody sings for a few seconds around here. */ free: boolean }
const it = { id: 0, all: false, asked: 0, busy: false, raw: new Uint8Array(), mouth: new Uint8Array(), held: new Uint8Array(), free: new Uint8Array() }
let gone = 0

/** What there is while the helper's still on its way to this part of the song. */
const SOON: Sung = { mouth: 0, held: false, free: false }

/** Turns loudness and vowels into what a mouth does. Loud is what's loud in this song. */
function read(raw: Uint8Array) {
  const n = raw.length, level = (i: number) => (i < 0 || i >= n || raw[i] === UNHEARD ? 0 : raw[i] >> 3)
  const l = [...raw].filter((b) => b !== UNHEARD && b >> 3 > 6).map((b) => b >> 3).sort((a, b) => a - b), loud = l.length > 25 ? l[Math.floor(l.length * 0.85)] : 22
  const mouth = new Uint8Array(n), held = new Uint8Array(n), free = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const v = level(i)
    // Far below the rest it's an echo, or something that isn't singing at all.
    if (v < Math.max(4, loud - 12)) continue
    let top = 0
    for (let k = i - 4; k <= i + 4; k++) top = Math.max(top, level(k))
    // Between two syllables it gets quieter for a moment.
    mouth[i] = Math.max(0, ((raw[i] & 7) > 2 || v >= loud ? 2 : 1) - (top - v > 6 ? 2 : top - v > 3 ? 1 : 0))
  }
  // One short sound with nothing around it isn't singing.
  for (let i = 0, from = -1, end = -99; i <= n; i++) if (i < n && mouth[i]) { if (from < 0) from = i } else if (from >= 0) { if (i - from < 4 && from - end > 12 && !mouth.subarray(i, i + 12).some(Boolean)) mouth.fill(0, from, i); else end = i; from = -1 }
  // A note that's held stays about as loud for most of a second.
  for (let i = 0, from = 0; i <= n; i++) if (i === n || !mouth[i] || Math.abs(level(i) - level(i - 1)) > 2) { if (i - from > 20) held.fill(1, from + 8, i); from = i + 1 }
  for (let i = 0, from = 0; i <= n; i++) if (i === n || mouth[i] || raw[i] === UNHEARD) { if (i - from > BREAK) free.fill(1, from + 12, i - 12); from = i + 1 }
  Object.assign(it, { raw, mouth, held, free })
}

function ask(id: number) {
  const now = performance.now()
  if (it.id !== id) { Object.assign(it, { id, all: false, asked: 0 }); read(new Uint8Array()) }
  if (it.all || it.busy || now - it.asked < 700) return
  it.asked = now; it.busy = true
  void backend.lips(id, player.t).then((b) => { it.busy = false; if (it.id === id) { it.all = b[0] === 1; if (b.length - 1 !== it.raw.length || b.subarray(1).some((v, i) => v !== it.raw[i])) read(b.slice(1)) } }, () => { it.busy = false; if (it.id === id) it.all = true })
}

/** What whoever's singing does right now, null if there's no telling, as on the radio or without the model, and `soon` before it's been found.
 *  Asking is what has it looked for, and a few seconds after the last time that stops. */
export function lips(): (Sung & { soon?: boolean }) | null {
  clearTimeout(gone); gone = window.setTimeout(() => backend.hushLips(), 4000)
  const id = player.track?.id ?? 0
  if (player.aside || id <= 0) return null
  ask(id)
  const i = Math.floor((player.t - store.prefs.late + EARLY) / SLOT)
  if (i < 0 || i >= it.raw.length || it.raw[i] === UNHEARD) return !it.all ? { ...SOON, soon: true } : it.raw.length ? SOON : null
  return { mouth: it.mouth[i] / 2, held: !!it.held[i], free: !!it.free[i] }
}
