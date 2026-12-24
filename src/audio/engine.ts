// The prototype's sound, through the browser: enough to drive the visuals and
// hear your own files. The real player replaces this file with the Rust
// engine; everything above it only uses play/pause/seek/position and `levels`.
import type { Track } from '@/library'
import { Synth } from './synth'

export const BANDS = 32

/** How loud the music is right now, 0..1, smoothed for the visuals. */
export const levels = { bass: 0, mid: 0, treble: 0, bands: new Float32Array(BANDS), /** Counts up on every beat. */ beats: 0 }

let ctx: AudioContext | null = null
let analyser: AnalyserNode
let input: GainNode
let volumeNode: GainNode
let element: HTMLAudioElement
let volume = 0.7
let spectrum: Uint8Array<ArrayBuffer>

let track: Track | null = null
let genre = ''
let synth: Synth | null = null
let synthFrom = 0
let synthStarted = 0
let playing = false
/** Goes up with every play or seek, so a slow start can tell it was overtaken. */
let turn = 0

export const events = {
  onEnded: () => {},
  onError: (_message: string) => {},
  /** Real seconds heard since the last call. */
  onHeard: (_seconds: number) => {},
  onDuration: (_track: Track, _seconds: number) => {},
}

function setup(): AudioContext {
  if (ctx) return ctx
  ctx = new AudioContext()
  input = ctx.createGain()
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -8
  analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = 0.55
  // The default ceiling (-30 dB) clips on any loud bass.
  analyser.maxDecibels = -8
  spectrum = new Uint8Array(analyser.frequencyBinCount)
  volumeNode = ctx.createGain()
  volumeNode.gain.value = volume ** 2
  // Measured before the volume, so the room still dances when it's quiet.
  input.connect(limiter).connect(analyser).connect(volumeNode).connect(ctx.destination)
  element = new Audio()
  ctx.createMediaElementSource(element).connect(input)
  element.addEventListener('ended', () => playing && events.onEnded())
  element.addEventListener('loadedmetadata', () => track?.file && Number.isFinite(element.duration) && events.onDuration(track, element.duration))
  return ctx
}

function startSynth(at: number) {
  synth?.stop()
  synthFrom = at
  synthStarted = ctx!.currentTime
  synth = new Synth(ctx!, input, track!.seed, genre, at)
}

function halt() {
  synth?.stop()
  synth = null
  if (element?.src) {
    element.pause()
    URL.revokeObjectURL(element.src)
    element.removeAttribute('src')
  }
}

export async function play(next: Track, albumGenre: string) {
  const mine = ++turn
  const audio = setup()
  halt()
  track = next
  genre = albumGenre
  playing = true
  await audio.resume()
  if (mine !== turn) return
  if (!next.file) return startSynth(0)
  element.src = URL.createObjectURL(next.file)
  try {
    await element.play()
  } catch {
    if (mine === turn) events.onError(`The browser can't play "${next.title}" (${next.format}). The real engine will.`)
  }
}

export function pause() {
  playing = false
  if (track?.file) element.pause()
  // Freezes the clock, and the notes already scheduled with it.
  else void ctx?.suspend()
}

export async function resume() {
  if (!track || !ctx) return
  playing = true
  await ctx.resume()
  if (track.file && playing) await element.play().catch(() => {})
}

export function seek(seconds: number) {
  if (!track || !ctx) return
  if (track.file) element.currentTime = seconds
  else startSynth(seconds)
}

export function position(): number {
  if (!track || !ctx) return 0
  if (track.file) return element.currentTime
  return Math.max(0, Math.min(track.duration, synthFrom + ctx.currentTime - synthStarted))
}

export function setVolume(v: number) {
  volume = v
  // Squared, because loudness isn't linear.
  if (ctx) volumeNode.gain.setTargetAtTime(v ** 2, ctx.currentTime, 0.015)
}

function measure() {
  const live = playing && ctx?.state === 'running'
  if (live) analyser.getByteFrequencyData(spectrum)
  const top = live ? spectrum.length * 0.75 : 0
  for (let i = 0; i < BANDS; i++) {
    let v = 0
    if (live) {
      // Log-spaced, like hearing.
      const from = Math.floor(2 * (top / 2) ** (i / BANDS))
      const to = Math.max(from + 1, Math.floor(2 * (top / 2) ** ((i + 1) / BANDS)))
      for (let k = from; k < to; k++) v = Math.max(v, spectrum[k])
      v = (v / 255) ** 1.6
    }
    const old = levels.bands[i]
    levels.bands[i] = v > old ? old + (v - old) * 0.6 : old + (v - old) * 0.12
  }
  const mean = (a: number, b: number) => {
    let s = 0
    for (let i = a; i < b; i++) s += levels.bands[i]
    return s / (b - a)
  }
  levels.bass = fit(0, mean(0, 7))
  levels.mid = fit(1, mean(7, 19))
  levels.treble = fit(2, mean(19, 30))
  // A beat is the bass jumping well above where it just was.
  const now = performance.now()
  if (live && levels.bass > 0.55 && levels.bass - bassTrail > 0.28 && now - lastBeat > 230) {
    levels.beats++
    lastBeat = now
  }
  bassTrail += (levels.bass - bassTrail) * 0.18
}

/**
 * Each range against its own recent past, so quiet recordings move the room as
 * much as loud ones, and a beat stands out from a steady hum.
 */
let bassTrail = 0
let lastBeat = 0
const peaks = [0.15, 0.15, 0.15]
const means = [0, 0, 0]
function fit(i: number, v: number) {
  peaks[i] = Math.max(0.15, v, peaks[i] * 0.9985)
  means[i] += (v - means[i]) * 0.012
  const floor = means[i] * 0.75
  return Math.max(0, Math.min(1, (v - floor) / Math.max(0.08, peaks[i] - floor)))
}

// On a timer, not on frames: a minimised window draws none, but keeps playing.
let ticked = performance.now()
setInterval(() => {
  const now = performance.now()
  if (playing && ctx?.state === 'running') events.onHeard((now - ticked) / 1000)
  ticked = now
  // The synth has no "ended" event; the clock says when.
  if (playing && track && !track.file && synth && position() >= track.duration) events.onEnded()
}, 250)

// One frame loop for everything that moves with the music. It only runs while
// something listens: in Lite nothing does, so nothing is drawn.
type Frame = (dt: number) => void
const listeners = new Set<Frame>()
let last = 0
let frame = 0
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  measure()
  listeners.forEach((f) => f(dt))
  frame = listeners.size ? requestAnimationFrame(loop) : 0
}

export function onFrame(f: Frame) {
  listeners.add(f)
  if (!frame) frame = requestAnimationFrame(loop)
  return () => void listeners.delete(f)
}
