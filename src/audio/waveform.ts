// The shape of a track, for the seek bar. Real files are decoded once, at a low
// rate; sample tracks have no recording, so theirs is made up from their seed.
import type { Track } from '@/library'
import { rng } from '@/lib/random'

export const POINTS = 260
const cache = new Map<string, Promise<Float32Array>>()

export function waveform(track: Track): Promise<Float32Array> {
  let found = cache.get(track.id)
  if (!found) cache.set(track.id, (found = track.file ? fromFile(track.file).catch(() => made(track)) : Promise.resolve(made(track))))
  return found
}

async function fromFile(file: File) {
  // Decoding needs the whole file in memory; not worth it for hour-long mixes.
  if (file.size > 150e6) throw new Error('Too big')
  const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer())
  const data = audio.getChannelData(0)
  const out = new Float32Array(POINTS)
  let top = 0.001
  for (let i = 0; i < POINTS; i++) {
    const from = Math.floor((i / POINTS) * data.length)
    const to = Math.floor(((i + 1) / POINTS) * data.length)
    let sum = 0
    for (let k = from; k < to; k++) sum += data[k] * data[k]
    out[i] = Math.sqrt(sum / Math.max(1, to - from))
    top = Math.max(top, out[i])
  }
  return out.map((v) => v / top)
}

function made(track: Track) {
  const r = rng(track.seed + 7)
  const parts = Array.from({ length: 9 }, () => r.range(0.35, 0.95))
  parts[0] = 0.25
  parts[8] = 0.3
  return Float32Array.from({ length: POINTS }, (_, i) => Math.min(1, parts[Math.floor((i / POINTS) * 9)] * r.range(0.45, 1.1)))
}
