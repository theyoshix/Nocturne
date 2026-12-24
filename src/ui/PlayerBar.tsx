import { Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { albumById, coverOf, paletteOf, setVolume, step, toggle, useStore } from '@/store'
import { Waveform } from './Waveform'

/** The app's own colours, until an album lends it others. */
const IDLE: [string, string] = ['#b8ff2e', '#eaffc2']

export function PlayerBar() {
  const current = useStore((s) => s.current)
  const playing = useStore((s) => s.playing)
  const volume = useStore((s) => s.volume)
  const art = useStore((s) => (s.current ? s.art[s.current.albumId] : undefined))
  useStore((s) => s.albums)
  const album = albumById(current?.albumId)
  const track = current && album ? album.tracks[current.index] : undefined
  const [a, b] = album ? paletteOf(album, art) : IDLE

  return (
    <footer className="player" style={{ '--a': a, '--b': b } as CSSProperties}>
      <button
        className="now"
        disabled={!album}
        aria-label={album ? `Show ${album.title}` : 'Nothing playing'}
        onClick={() => useStore.setState({ view: 'board', query: '', openId: album!.id })}
      >
        {album && track ? (
          <>
            <img src={coverOf(album, art)} alt="" draggable={false} />
            {/* The key restarts the glitch on every new track. */}
            <span key={track.id} className="glitch">
              <strong data-text={track.title}>{track.title}</strong>
              <em>{track.artist} / {track.format}</em>
            </span>
          </>
        ) : (
          <span>
            <strong>No disc loaded</strong>
            <em>Pick an album, or press Space</em>
          </span>
        )}
      </button>
      <div className="transport">
        <button aria-label="Previous" disabled={!track} onClick={() => step(-1)}><SkipBack size={18} fill="currentColor" /></button>
        <button className="big" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
          {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
        </button>
        <button aria-label="Next" disabled={!track} onClick={() => step(1)}><SkipForward size={18} fill="currentColor" /></button>
      </div>
      <Waveform track={track} colours={[a, b]} />
      <label className="volume">
        <Volume2 size={17} aria-hidden />
        <input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={volume} style={{ '--fill': `${volume * 100}%` } as CSSProperties} onChange={(e) => setVolume(Number(e.target.value))} />
      </label>
    </footer>
  )
}
