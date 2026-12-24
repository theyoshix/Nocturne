import { paletteFrom, type Palette } from './palette'

/** Reads an image and tells whether it's a cut-out (has a see-through background). */
export async function inspectImage(blob: Blob): Promise<{ palette: Palette; cutout: boolean }> {
  const bitmap = await createImageBitmap(blob)
  try {
    const n = 64
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = n
    const c = canvas.getContext('2d', { willReadFrequently: true })!
    c.drawImage(bitmap, 0, 0, n, n)
    const { data } = c.getImageData(0, 0, n, n)
    let clear = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] < 20) clear++
    return { palette: paletteFrom(bitmap), cutout: clear / (n * n) > 0.12 }
  } finally {
    bitmap.close()
  }
}

/** Embedded art can be several megabytes; the board only needs a thumbnail. */
export async function thumbnail(blob: Blob): Promise<{ url: string; palette: Palette }> {
  const bitmap = await createImageBitmap(blob)
  const side = Math.min(bitmap.width, bitmap.height)
  const size = Math.min(640, side)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  c.imageSmoothingQuality = 'high'
  c.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
  if (!out) throw new Error('Could not read the cover')
  return { url: URL.createObjectURL(out), palette: paletteFrom(canvas) }
}
