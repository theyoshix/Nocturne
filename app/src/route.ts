// How the sound gets from the file to the speakers: what each step does to it, if anything.
import { lifts } from './eq'
import { player } from './player'
import { store } from './store'

const khz = (n: number) => `${+(n / 1000).toFixed(1)} kHz`, NAMES: Record<string, string> = { WV: 'WavPack', OPUS: 'Opus', DSF: '', DFF: '' }
const by = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)} dB`
export interface Step { id: 'file' | 'sing' | 'speed' | 'level' | 'eq' | 'volume' | 'mixer' | 'device'; name: string; say: string; /** Whether the sound comes out of it different. */ changes: boolean }

function file(): string {
  if (player.guest) return player.guest.g.name
  if (player.live) { const { codec, kbps } = player.live.track.format ? { codec: player.live.track.format, kbps: player.live.track.kbps } : { codec: '', kbps: 0 }; return [codec, kbps ? `${kbps} kbps` : '', player.route && player.signal === 'on' ? khz(player.route.rate_in) : ''].filter(Boolean).join(' ') || 'Station' }
  if (player.pod) return ['Episode', player.route ? khz(player.route.rate_in) : ''].filter(Boolean).join(', ')
  const t = player.track!, dsd = t.bits === 1, name = NAMES[t.format] ?? t.format
  return (dsd ? [name, `DSD${Math.round(t.rate / (t.rate % 44100 ? 48000 : 44100))}`] : [name, t.bits ? `${t.bits}-bit` : t.kbps ? `${t.kbps} kbps` : '', t.rate ? khz(t.rate) : '']).filter(Boolean).join(' ')
}
/** What's wrong with a lossless file, going by how it sounds. */
export const FLAWS = ['', 'looks made from a lossy file', 'looks upsampled', '16-bit sound in a 24-bit file']
/** What the equalizer page does to the sound, in a few words. Empty when it's all off. */
export const shaping = () => { const a = store.audio; return [a.eq_on && (a.bands.some((b) => b.on && (b.db || !lifts(b))) || a.eq_pre) && 'equalizer', a.feed && 'crossfeed', a.mono && 'mono', !a.mono && a.balance && 'balance'].filter(Boolean).join(', ') }
export function steps(): Step[] {
  const t = player.track, r = player.route, a = store.audio, own = a.mode === 'exclusive', shaped = shaping()
  const rate = r?.out.rate ?? 0, dsd = t?.bits === 1, moved = !!t && !!r && (dsd || r.rate_in !== rate), narrow = !!r && r.out.kind === 'I16' && (r.bits_in ?? 32) > 16
  // Another program goes to Windows by itself, past everything here.
  if (player.guest) return [{ id: 'file', name: 'App', say: file(), changes: false }, { id: 'mixer', name: 'Windows mixer', say: 'Shared', changes: true }]
  return [
    { id: 'file', name: player.live ? 'Station' : 'File', say: t ? `${file()}${t.flaw ? `, ${FLAWS[t.flaw]}` : ''}` : 'Nothing playing', changes: false },
    ...(player.voice < 1 ? [{ id: 'sing' as const, name: 'Vocals', say: `${Math.round(player.voice * 100)}%`, changes: true }] : []),
    ...(player.speed !== 1 ? [{ id: 'speed' as const, name: 'Speed', say: `${+player.speed.toFixed(2)}×, same pitch`, changes: true }] : []),
    { id: 'level', name: 'Loudness', say: a.level === 'off' ? 'Off' : r && t ? by(r.gain) : 'On', changes: a.level !== 'off' && (!r || r.gain !== 0) },
    { id: 'eq', name: 'Equalizer', say: shaped ? shaped.charAt(0).toUpperCase() + shaped.slice(1) : 'Off', changes: !!shaped },
    { id: 'volume', name: 'Volume', say: String(player.vol), changes: player.vol < 100 },
    // Windows' mixer turns everything into its own format, whatever comes in.
    { id: 'mixer', name: own ? 'Direct' : 'Windows mixer', say: !r ? (own ? 'Exclusive' : 'Shared') : `${khz(rate)}${narrow ? ', 16-bit' : ''}${own && moved ? ', converted' : ''}`, changes: !own || moved || narrow || (!!r && r.ch_in !== r.out.ch) },
  ]
}
/** Whether every sample gets to the device as it is in the file. */
export const untouched = () => !player.guest && !!player.track && !!player.route?.out.exclusive && !steps().some((s) => s.changes)
/** The same, on one line. */
export function route(): string {
  const t = player.track, r = player.route
  if (!t) return ''
  if (player.guest) return `Playing in ${file()}`
  if (!r || (player.live && player.signal !== 'on')) return file()
  return `${file()} → ${untouched() ? 'exclusive, untouched' : r.out.exclusive ? `exclusive${t.bits === 1 || r.rate_in !== r.out.rate ? `, ${khz(r.out.rate)}` : ''}` : `Windows mixer, ${khz(r.out.rate)}`}`
}
