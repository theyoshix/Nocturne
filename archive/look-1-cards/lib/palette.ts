// Three colours from a cover: the accent, and two that go with it. They light
// the room, the tile's rim and its text, so they're kept bright enough to
// read on black whatever the cover looks like.
export type Palette = [string, string, string]

const BINS = 24

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

export function hslHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

export function hexRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
}

export function hueOf(palette: Palette): number {
  const [r, g, b] = hexRgb(palette[0])
  const [h, s] = toHsl(r * 255, g * 255, b * 255)
  // Greys go to the end.
  return s < 0.18 ? 400 : h
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function paletteFrom(image: CanvasImageSource): Palette {
  const size = 48
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size)

  const bins = Array.from({ length: BINS }, () => ({ weight: 0, x: 0, y: 0, s: 0, l: 0 }))
  let colour = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const [h, s, l] = toHsl(data[i], data[i + 1], data[i + 2])
    // Vivid mid-tones count most; near-black and near-white hardly at all.
    const w = s * (1 - Math.abs(2 * l - 1)) ** 0.7
    colour += w
    const bin = bins[Math.floor((h / 360) * BINS) % BINS]
    bin.weight += w
    bin.x += Math.cos((h * Math.PI) / 180) * w
    bin.y += Math.sin((h * Math.PI) / 180) * w
    bin.s += s * w
    bin.l += l * w
  }
  // A black-and-white cover gets moonlight, not an invented colour.
  if (colour / (size * size) < 0.035) return ['#c9d2e8', '#8f9bb8', '#5d6680']

  const found: { h: number; s: number; l: number }[] = []
  for (const bin of [...bins].sort((a, b) => b.weight - a.weight)) {
    if (!bin.weight) break
    const h = ((Math.atan2(bin.y, bin.x) * 180) / Math.PI + 360) % 360
    if (found.some((f) => Math.abs(((f.h - h + 540) % 360) - 180) < 26)) continue
    found.push({ h, s: bin.s / bin.weight, l: bin.l / bin.weight })
    if (found.length === 3) break
  }
  while (found.length < 3) found.push({ ...found[0], h: (found[0].h + found.length * 24) % 360 })
  return found.map(({ h, s, l }, i) =>
    hslHex(h, clamp(s, 0.5, 0.95), i === 0 ? clamp(l, 0.62, 0.74) : clamp(l, 0.5, 0.68)),
  ) as Palette
}
