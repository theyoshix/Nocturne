// The cover, large, in a room lit by its own colors. The light breathes with the music, and that's all that moves: the graphics card only has to
// change how strong a few pictures are that it already has.
import { $, el } from '../dom'
import { cover as art } from '../library'
import { player } from '../player'
import type { Scene } from '.'

export function cover(box: HTMLElement): Scene {
  const e = el`<div class="s-cover"><div class="air"><canvas width="96" height="96"></canvas></div><div class="air hot"><canvas width="96" height="96"></canvas></div><div class="floor"></div><div class="stand"><img alt=""><img class="under" alt=""></div></div>`
  box.append(e)
  const [cool, hot] = e.querySelectorAll<HTMLElement>('.air'), stand = $('.stand', e)
  let of = ''
  return {
    draw(m) {
      hot.style.opacity = (Math.min(1, m.bass * 0.55 + m.beat * 0.12 * (1 - m.calm) + m.hit * 0.5) * (1 - m.dim * 0.9)).toFixed(3)
      cool.style.opacity = ((0.5 + m.loud * 0.3 + m.hit * 0.2) * (1 - m.dim * 0.75)).toFixed(3)
      stand.style.opacity = (1 - m.dim * 0.55).toFixed(3)
      stand.style.scale = (1 + m.bass * 0.012 + m.hit * 0.03).toFixed(4)
    },
    fresh(what) {
      if (what !== 'song') return
      const a = player.track?.album, src = a?.cover ? art(a, 640) : ''
      if (src === of) return
      of = src; e.classList.toggle('bare', !src)
      if (!src) return
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        if (of !== src) return
        for (const i of stand.querySelectorAll('img')) i.src = src
        // Blurred once, small, and only stretched after that.
        for (const cv of e.querySelectorAll('canvas')) { const c = cv.getContext('2d')!; c.filter = 'blur(9px) saturate(1.5)'; c.drawImage(img, -12, -12, 120, 120) }
        stand.animate([{ opacity: 0, transform: 'translateY(2%)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2, 0, .1, 1)' })
      }
      img.src = src
    },
    off() { e.remove() },
  }
}
