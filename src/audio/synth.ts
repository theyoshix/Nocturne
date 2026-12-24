// Plays the sample tracks: a small generative band (kick, hat, bass, arp,
// pads), different for every track and the same every time you play it.
import { rng } from '@/lib/random'

const SCALES = [
  [0, 2, 3, 5, 7, 8, 10],
  [0, 2, 3, 5, 7, 9, 10],
  [0, 2, 4, 5, 7, 9, 11],
]
const PROGRESSIONS = [
  [0, 5, 2, 6],
  [0, 3, 5, 4],
  [0, 2, 5, 3],
  [5, 3, 0, 4],
]
/** Scheduled this far ahead, so a busy or hidden tab doesn't drop notes. */
const AHEAD_S = 1.3

export class Synth {
  private bus: GainNode
  private echo: DelayNode
  private feedback: GainNode
  private noise: AudioBuffer
  private timer: number
  private nextStep: number
  private t0: number
  private readonly stepS: number
  private readonly part: ReturnType<Synth['compose']>
  private ctx: AudioContext

  constructor(ctx: AudioContext, out: AudioNode, seed: number, genre: string, from: number) {
    this.ctx = ctx
    this.part = this.compose(seed, genre)
    this.stepS = 60 / this.part.bpm / 4
    this.t0 = ctx.currentTime + 0.06 - from
    this.nextStep = Math.ceil(from / this.stepS)

    this.bus = ctx.createGain()
    this.bus.gain.setValueAtTime(0, ctx.currentTime)
    this.bus.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 0.08)
    this.bus.connect(out)
    this.echo = ctx.createDelay(1)
    this.echo.delayTime.value = Math.min(0.9, this.stepS * 3)
    this.feedback = ctx.createGain()
    this.feedback.gain.value = 0.38
    this.echo.connect(this.feedback).connect(this.echo)
    this.echo.connect(this.bus)

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1

    this.timer = window.setInterval(() => this.schedule(), 60)
    this.schedule()
  }

  private compose(seed: number, genre: string) {
    const r = rng(seed)
    const calm = genre === 'Ambient' || genre === 'Classical'
    const bpm = calm ? r.int(62, 78) : genre === 'Techno' ? r.int(122, 130) : genre === 'Jazz' ? r.int(84, 100) : r.int(92, 116)
    return {
      bpm,
      calm,
      kick: calm ? [] : genre === 'Techno' || genre === 'Synthwave' ? [0, 4, 8, 12] : r.pick([[0, 6, 10], [0, 7, 8], [0, 10]]),
      hat: calm ? [] : genre === 'Techno' ? [2, 6, 10, 14] : r.pick([[4, 12], [2, 6, 10, 14], [0, 3, 6, 8, 11, 14]]),
      root: 40 + r.int(0, 9),
      scale: r.pick(SCALES),
      chords: r.pick(PROGRESSIONS),
      arp: Array.from({ length: 16 }, () => (r.next() < (calm ? 0.35 : 0.6) ? r.int(0, 6) : -1)),
      bass: Array.from({ length: 16 }, (_, i) => i === 0 || r.next() < (calm ? 0.04 : 0.3)),
      lead: r.pick(['triangle', 'square', 'sawtooth'] as const),
    }
  }

  private note(degree: number, octave: number) {
    const { scale, root } = this.part
    const o = Math.floor(degree / 7)
    return 440 * 2 ** ((root + scale[((degree % 7) + 7) % 7] + 12 * (o + octave) - 69) / 12)
  }

  private voice(type: OscillatorType, freq: number, at: number, length: number, gain: number, cutoff: number, echo = false, attack = 0.006) {
    const { ctx } = this
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freq
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(gain, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0008, at + length)
    osc.connect(filter).connect(g).connect(this.bus)
    if (echo) g.connect(this.echo)
    osc.start(at)
    osc.stop(at + length + 0.02)
  }

  private schedule() {
    const { ctx, part } = this
    // After a long stall, skip what was missed instead of playing it all at once.
    this.nextStep = Math.max(this.nextStep, Math.ceil((ctx.currentTime - this.t0) / this.stepS))
    for (;;) {
      const at = this.t0 + this.nextStep * this.stepS
      if (at > ctx.currentTime + AHEAD_S) break
      const step = this.nextStep++ % 16
      const bar = Math.floor((this.nextStep - 1) / 16)
      const chord = part.chords[bar % 4]
      // The band builds: arp from bar 2, drums from bar 4, a breather every 16.
      const drums = bar >= 4 && bar % 16 < 14
      if (step === 0)
        for (const d of [0, 2, 4]) this.voice('sawtooth', this.note(chord + d, 1) * (1 + d * 0.001), at, this.stepS * 17, 0.05, part.calm ? 700 : 950, true, this.stepS * 4)
      if (part.bass[step]) this.voice('triangle', this.note(chord, 0), at, this.stepS * (part.calm ? 9 : 2.6), 0.32, 420)
      if (bar >= 2 && part.arp[step] >= 0) this.voice(part.lead, this.note(chord + part.arp[step], 2), at, this.stepS * 2.4, part.lead === 'triangle' ? 0.12 : 0.045, 2600, true)
      if (drums && part.kick.includes(step)) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.frequency.setValueAtTime(150, at)
        osc.frequency.exponentialRampToValueAtTime(42, at + 0.11)
        g.gain.setValueAtTime(0.75, at)
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.26)
        osc.connect(g).connect(this.bus)
        osc.start(at)
        osc.stop(at + 0.28)
      }
      if (drums && part.hat.includes(step)) {
        const src = ctx.createBufferSource()
        src.buffer = this.noise
        const hp = ctx.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = 7200
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.14, at)
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.06)
        src.connect(hp).connect(g).connect(this.bus)
        src.start(at)
        src.stop(at + 0.08)
      }
    }
  }

  stop() {
    clearInterval(this.timer)
    const { bus, echo, feedback, ctx } = this
    bus.gain.cancelScheduledValues(ctx.currentTime)
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
    setTimeout(() => {
      bus.disconnect()
      echo.disconnect()
      feedback.disconnect()
    }, 200)
  }
}
