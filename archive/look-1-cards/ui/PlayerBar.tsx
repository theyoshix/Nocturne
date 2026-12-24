import { Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react'
import { useEffect, useRef, type CSSProperties } from 'react'
import { BANDS, levels, onFrame, position, seek } from '@/audio/engine'
import { time } from '@/lib/format'
import { albumById, coverOf, paletteOf, setVolume, step, toggle, useStore } from '@/store'

export function PlayerBar() {
  const current = useStore((s) => s.current)
  const playing = useStore((s) => s.playing)
  const volume = useStore((s) => s.volume)
  const art = useStore((s) => (s.current ? s.art[s.current.albumId] : undefined))
  useStore((s) => s.albums)
  const album = albumById(current?.albumId)
  const track = current && album?.tracks[current.index]
  const slider = useRef<HTMLInputElement>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const bars = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  useEffect(() => {
    let shown = -1
    return onFrame(() => {
      if (!slider.current) return
      const max = Number(slider.current.max)
      if (!dragging.current) {
        const p = position()
        slider.current.value = String(p)
        slider.current.style.setProperty('--fill', `${(p / max) * 100}%`)
        if (Math.floor(p) !== shown) {
          shown = Math.floor(p)
          clock.current!.textContent = p < 1 ? '0:00' : time(p)
        }
      }
      for (let i = 0; i < bars.current!.children.length; i++)
        (bars.current!.children[i] as HTMLElement).style.transform = `scaleY(${0.06 + levels.bands[Math.floor((i / 24) * BANDS)] * 0.94})`
    })
  }, [])

  const [a, b] = album ? paletteOf(album, art) : ['#b69cff', '#e4dcff']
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
            <span>
              <strong>{track.title}</strong>
              <em>{track.artist}</em>
            </span>
          </>
        ) : (
          <span>
            <strong>Nothing playing</strong>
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
      <div className="seek">
        <span ref={clock}>0:00</span>
        <div>
          <div className="bars" ref={bars} aria-hidden>{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
          <input
            ref={slider}
            type="range"
            aria-label="Position"
            min={0}
            max={track?.duration || 1}
            step={0.1}
            defaultValue={0}
            disabled={!track}
            onInput={(e) => {
              dragging.current = true
              const el = e.currentTarget
              el.style.setProperty('--fill', `${(Number(el.value) / Number(el.max)) * 100}%`)
              clock.current!.textContent = Number(el.value) < 1 ? '0:00' : time(Number(el.value))
            }}
            onPointerUp={(e) => commit(e.currentTarget)}
            onKeyUp={(e) => commit(e.currentTarget)}
            onBlur={(e) => commit(e.currentTarget)}
          />
        </div>
        <span>{track ? time(track.duration) : '0:00'}</span>
      </div>
      <label className="volume">
        <Volume2 size={17} aria-hidden />
        <input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={volume} style={{ '--fill': `${volume * 100}%` } as CSSProperties} onChange={(e) => setVolume(Number(e.target.value))} />
      </label>
    </footer>
  )

  function commit(el: HTMLInputElement) {
    if (!dragging.current) return
    dragging.current = false
    seek(Number(el.value))
  }
}
