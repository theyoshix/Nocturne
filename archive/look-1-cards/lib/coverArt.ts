// Covers drawn in code: art for the sample albums, and the stand-in for any
// real album that has none, so the board never shows a grey square.
import { rng } from './random'

export type CoverStyle = 'sun' | 'contour' | 'blocks' | 'orbit' | 'bloom' | 'peaks' | 'halftone' | 'shards' | 'arches' | 'rain' | 'mono'

const SIZE = 640

export function drawCover(style: CoverStyle, hue: number, seed: number, label?: { title: string; artist: string }) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  const r = rng(seed)
  const hsl = (dh: number, s: number, l: number, a = 1) => `hsl(${(hue + dh + 360) % 360} ${s}% ${l}% / ${a})`
  const wash = (from: string, to: string, angle = 90) => {
    const a = (angle * Math.PI) / 180
    const g = c.createLinearGradient(
      SIZE / 2 - (Math.cos(a) * SIZE) / 2, SIZE / 2 - (Math.sin(a) * SIZE) / 2,
      SIZE / 2 + (Math.cos(a) * SIZE) / 2, SIZE / 2 + (Math.sin(a) * SIZE) / 2,
    )
    g.addColorStop(0, from)
    g.addColorStop(1, to)
    c.fillStyle = g
    c.fillRect(0, 0, SIZE, SIZE)
  }
  const disc = (x: number, y: number, radius: number, fill: string | CanvasGradient) => {
    c.fillStyle = fill
    c.beginPath()
    c.arc(x, y, radius, 0, Math.PI * 2)
    c.fill()
  }
  const glow = (x: number, y: number, radius: number, colour: string, clear: string) => {
    const g = c.createRadialGradient(x, y, 0, x, y, radius)
    g.addColorStop(0, colour)
    g.addColorStop(1, clear)
    c.fillStyle = g
    c.fillRect(0, 0, SIZE, SIZE)
  }
  let ink = '#fff'

  switch (style) {
    case 'sun': {
      wash(hsl(-30, 70, 14), hsl(20, 85, 52))
      const x = r.range(230, 410)
      for (let i = 6; i >= 0; i--) disc(x, 330, 90 + i * 34, hsl(30 - i * 9, 92, 68 - i * 6, 0.32 + (6 - i) * 0.08))
      for (let i = 0; i < 9; i++) {
        c.fillStyle = hsl(-20, 70, 12 + i, 0.9)
        c.fillRect(0, 400 + i * 28, SIZE, 5 + i * 2.6)
      }
      break
    }
    case 'contour': {
      wash(hsl(0, 45, 9), hsl(30, 55, 15), 45)
      const cx = r.range(180, 460)
      const cy = r.range(180, 460)
      const ph = [r.range(0, 6), r.range(0, 6), r.range(0, 6)]
      for (let i = 1; i < 26; i++) {
        c.strokeStyle = hsl(i * 5, 85, 66 - i * 0.7)
        c.lineWidth = i % 5 === 0 ? 4 : 1.8
        c.beginPath()
        for (let k = 0; k <= 120; k++) {
          const a = (k / 120) * Math.PI * 2
          const R = i * 19 * (1 + 0.2 * Math.sin(a * 2 + ph[0] + i * 0.05) + 0.13 * Math.sin(a * 3 + ph[1]) + 0.06 * Math.sin(a * 5 + ph[2] + i * 0.12))
          c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
        }
        c.stroke()
      }
      break
    }
    case 'blocks': {
      c.fillStyle = hsl(40, 45, 90)
      c.fillRect(0, 0, SIZE, SIZE)
      ink = hsl(0, 60, 14)
      const n = 4
      const u = SIZE / n
      const colours = [hsl(0, 78, 52), hsl(185, 60, 34), hsl(45, 90, 58), hsl(0, 55, 17)]
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          c.save()
          c.translate(x * u + u / 2, y * u + u / 2)
          c.rotate((r.int(0, 3) * Math.PI) / 2)
          c.fillStyle = r.pick(colours)
          c.beginPath()
          const kind = r.int(0, 4)
          if (kind === 0) c.rect(-u / 2, -u / 2, u, u)
          else if (kind === 1) { c.moveTo(-u / 2, -u / 2); c.arc(-u / 2, -u / 2, u, 0, Math.PI / 2) }
          else if (kind === 2) c.arc(0, 0, u / 2, 0, Math.PI * 2)
          else if (kind === 3) { c.moveTo(-u / 2, -u / 2); c.lineTo(u / 2, -u / 2); c.lineTo(-u / 2, u / 2) }
          c.fill()
          c.restore()
        }
      break
    }
    case 'orbit': {
      wash(hsl(0, 60, 7), hsl(40, 65, 16), 60)
      for (let i = 0; i < 130; i++) disc(r.next() * SIZE, r.next() * SIZE, r.range(0.5, 2.2), `rgb(255 255 255 / ${r.range(0.2, 0.9)})`)
      const g = c.createRadialGradient(260, 250, 10, 320, 320, 150)
      g.addColorStop(0, hsl(30, 95, 82))
      g.addColorStop(0.5, hsl(0, 80, 52))
      g.addColorStop(1, hsl(-30, 75, 18))
      disc(320, 320, 145, g)
      c.lineWidth = 3
      for (let i = 0; i < 5; i++) {
        c.strokeStyle = hsl(i * 22, 85, 72, 0.75)
        c.beginPath()
        c.ellipse(320, 320, 195 + i * 30, 48 + i * 13, -0.42, i ? 0 : 0.1, Math.PI * (i ? 2 : 1.02))
        c.stroke()
        const a = r.range(0, 6.28)
        const ex = Math.cos(a) * (195 + i * 30)
        const ey = Math.sin(a) * (48 + i * 13)
        disc(320 + ex * Math.cos(-0.42) - ey * Math.sin(-0.42), 320 + ex * Math.sin(-0.42) + ey * Math.cos(-0.42), 7 + i, hsl(i * 28, 95, 75))
      }
      break
    }
    case 'peaks': {
      wash(hsl(20, 55, 20), hsl(-20, 80, 68))
      disc(r.range(200, 450), 210, 74, hsl(-10, 90, 90))
      for (let i = 0; i < 6; i++) {
        c.fillStyle = hsl(10 + i * 6, 50, 46 - i * 8)
        c.beginPath()
        c.moveTo(0, SIZE)
        let y = 285 + i * 55
        for (let x = 0; x <= SIZE; x += 32) {
          y += r.range(-36, 36)
          y = Math.min(330 + i * 58, Math.max(240 + i * 55, y))
          c.lineTo(x, y)
        }
        c.lineTo(SIZE, SIZE)
        c.fill()
      }
      break
    }
    case 'halftone': {
      wash(hsl(0, 85, 56), hsl(25, 90, 62), 30)
      const cx = r.range(200, 440)
      const cy = r.range(200, 440)
      for (let y = 0; y < 34; y++)
        for (let x = 0; x < 34; x++) {
          const px = x * 20 + (y % 2) * 10
          const py = y * 20
          const d = Math.hypot(px - cx, py - cy)
          const v = 0.5 + 0.5 * Math.sin(d / 38)
          disc(px, py, 1 + v * 10 * Math.max(0.15, 1 - d / 560), hsl(-160, 70, 13))
        }
      break
    }
    case 'shards': {
      wash(hsl(0, 60, 12), hsl(60, 70, 30), 120)
      for (let i = 0; i < 34; i++) {
        const a = r.range(0, 6.28)
        const l = r.range(180, 560)
        const w = r.range(0.04, 0.2)
        c.fillStyle = hsl(r.range(-40, 80), 88, r.range(40, 78), 0.42)
        c.beginPath()
        c.moveTo(320, 340)
        c.lineTo(320 + Math.cos(a) * l, 340 + Math.sin(a) * l)
        c.lineTo(320 + Math.cos(a + w) * l * 0.85, 340 + Math.sin(a + w) * l * 0.85)
        c.fill()
      }
      break
    }
    case 'arches': {
      wash(hsl(0, 40, 88), hsl(30, 55, 76))
      ink = hsl(0, 55, 16)
      for (let i = 0; i < 7; i++) {
        const w = 270 - i * 38
        c.fillStyle = hsl(i * 13, 68, i % 2 ? 72 - i * 3 : 40 - i * 3)
        c.beginPath()
        c.moveTo(320 - w, SIZE)
        c.lineTo(320 - w, 370)
        c.arc(320, 370, w, Math.PI, 0)
        c.lineTo(320 + w, SIZE)
        c.fill()
      }
      break
    }
    case 'rain': {
      wash(hsl(0, 55, 8), hsl(20, 60, 24))
      for (let i = 0; i < 60; i++) disc(r.next() * SIZE, r.range(320, 640), r.range(8, 52), hsl(r.pick([0, 45, 170, 200]), 92, 64, 0.17))
      c.lineCap = 'round'
      for (let i = 0; i < 190; i++) {
        const x = r.next() * SIZE
        const y = r.next() * SIZE
        const l = r.range(20, 100)
        c.strokeStyle = hsl(r.range(-10, 40), 80, 82, r.range(0.12, 0.6))
        c.lineWidth = r.range(1, 3)
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x - l * 0.16, y + l)
        c.stroke()
      }
      break
    }
    case 'bloom':
    case 'mono': {
      const s = style === 'mono' ? 0 : 88
      c.fillStyle = hsl(0, s * 0.6, 14)
      c.fillRect(0, 0, SIZE, SIZE)
      for (let i = 0; i < 8; i++) {
        const dh = r.range(-70, 70)
        const l = style === 'mono' ? r.range(10, 82) : r.range(42, 66)
        glow(r.next() * SIZE, r.next() * SIZE, r.range(200, 430), hsl(dh, s, l, 0.85), hsl(dh, s, l, 0))
      }
    }
  }

  // Paper grain, so flat colour doesn't look like a web gradient.
  const grain = c.getImageData(0, 0, SIZE, SIZE)
  for (let i = 0; i < grain.data.length; i += 4) {
    const n = (r.next() - 0.5) * 20
    grain.data[i] += n
    grain.data[i + 1] += n
    grain.data[i + 2] += n
  }
  c.putImageData(grain, 0, 0)

  if (label) {
    c.fillStyle = ink
    c.textBaseline = 'top'
    c.font = '700 46px "Chakra Petch", sans-serif'
    const words = label.title.toUpperCase().split(' ')
    let line = ''
    let y = 84
    for (const word of words) {
      if (line && c.measureText(`${line} ${word}`).width > 560) {
        c.fillText(line, 36, y)
        y += 48
        line = word
      } else line = line ? `${line} ${word}` : word
    }
    c.fillText(line, 36, y)
    c.font = '500 22px "Chakra Petch", sans-serif'
    c.fillText(label.artist, 38, y + 54)
  }
  return canvas
}

export function canvasUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((done, fail) =>
    canvas.toBlob((b) => (b ? done(URL.createObjectURL(b)) : fail(new Error('Could not draw a cover'))), 'image/jpeg', 0.9),
  )
}

/** The stand-in for an album with no art: its own colours, and its name. */
export async function standInCover(title: string, artist: string, seed: number) {
  const r = rng(seed)
  const style = r.pick(['bloom', 'contour', 'shards', 'orbit', 'arches', 'peaks'] as const)
  const canvas = drawCover(style, r.int(0, 359), seed, { title, artist })
  return { canvas, url: await canvasUrl(canvas) }
}
