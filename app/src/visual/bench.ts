// What the visualizers share: a canvas, the sound as something the graphics card can look things up in, and colors from the look or the cover.
import { el } from '../dom'
import { player } from '../player'
import { store } from '../store'
import { cardless, covers, darkroom, free, lamp, light, sharp, surface, token, type Rgb } from '../theater/gl'
import type { Stage } from '../theater'
import { audible, listener, WAVE } from './sound'

export type Inks = Record<'back' | 'low' | 'high' | 'peak' | 'beam' | 'line', Rgb>
export function bench(box: HTMLElement, stage: Stage, most = 2560 * 1440) {
  const [cv, gl, hdr] = surface(box, stage.lost, stage.wake), room = darkroom(gl), fine = sharp(gl, most), bare = gl.createVertexArray(), sound = listener(), art = covers(gl, 512, stage.wake)
  const note = el`<p class="deaf" hidden>Only Nocturne’s own sound can be drawn.</p>`
  box.append(note)
  const strip = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); return t }
  const pitch = strip(), wave = strip()
  const send = (t: WebGLTexture, unit: number, w: number, v: Float32Array) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, w, 1, 0, gl.RG, gl.FLOAT, v) }
  let peak = 1
  const me = {
    every: cardless(gl) ? 0.1 : 0, cv, gl, room, fine, sound, art, W: 1, H: 1, ink: {} as Inks, src: '',
    /** Hears what's playing. After this unit 1 holds the pitches and unit 2 the wave. */
    begin(count: number, dt: number, calm: number) {
      sound.hear(count, dt, calm)
      send(pitch, 1, count, sound.bands); send(wave, 2, WAVE, sound.wave)
      const sized = fine.fit(cv, me.W, me.H)
      peak = hdr.open()
      fine.begin(); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(bare)
      return sized
    },
    /** Opens the place to draw light in. */
    paint() { room.open(cv.width, cv.height); gl.bindVertexArray(bare); gl.disable(gl.BLEND) },
    end(glow: number) { room.develop(glow, peak, Math.max(...me.ink.back) < 0.002 ? 1 : 0); fine.end(); hdr.show() },
    fresh(what: 'song' | 'size' | 'skin') {
      if (what === 'size') { me.W = Math.max(8, box.clientWidth); me.H = Math.max(8, box.clientHeight) }
      const t = player.track, p = t?.album.palette
      note.hidden = audible()
      me.ink = { back: token('stage'), low: token('vis-low'), high: token('vis-high'), peak: token('vis-peak'), beam: token('vis-beam'), line: token('stage-line') }
      if (store.prefs.visCover && p?.[0]) { const a = lamp(p), b = light(p[1] ?? p[0]); Object.assign(me.ink, { high: a, beam: a, low: b.map((v, i) => v * 0.75 + a[i] * 0.12) }) }
    },
    off() { art.off(); note.remove(); hdr.off(); free(cv, gl) },
  }
  return me
}
/** Something every one of them has in its menu. */
export const tinted = (run: () => void) => ({ say: 'Cover colors', on: store.prefs.visCover, run })
