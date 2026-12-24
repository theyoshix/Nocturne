// An album opened in place: the grid makes room, and it unfolds from its cover.
import { motion } from 'motion/react'
import { ImagePlus, Pause, Play, RotateCcw, Sparkles, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { TIERS, tierIndex, type Album } from '@/library'
import { time } from '@/lib/format'
import { coverOf, pickArt, playTrack, removeArt, toggle, toggleAlbum, useStore, type CustomArt } from '@/store'

export function AlbumPanel({ album, art, plays }: { album: Album; art?: CustomArt; plays: number }) {
  const currentIndex = useStore((s) => (s.current?.albumId === album.id ? s.current.index : -1))
  const playing = useStore((s) => s.playing && s.current?.albumId === album.id)
  const cover = coverOf(album, art)
  const tier = tierIndex(plays)
  const next = TIERS[tier + 1]
  const total = album.tracks.reduce((s, t) => s + t.duration, 0)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const root = closeRef.current!.closest('.slot')!
    closeRef.current!.focus({ preventScroll: true })
    // Once the tiles have settled: scrolling mid-glide fights the animation.
    const t = setTimeout(() => root.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260)
    return () => clearTimeout(t)
  }, [])

  return (
    <motion.section
      className="panel"
      aria-label={`${album.title} by ${album.artist}`}
      initial={{ clipPath: 'inset(0% 72% 0% 0% round 18px)', opacity: 0.4 }}
      animate={{ clipPath: 'inset(-20% 0% 0% 0% round 18px)', opacity: 1 }}
      transition={{ type: 'spring', stiffness: 190, damping: 28 }}
    >
      <div className="clip">
        <div className="wash" style={{ backgroundImage: `url(${cover})` }} />
      </div>
      <div className="edge" />
      <div className="panelArt">
        <div className="clip">
          <img className="cover" src={cover} alt={`Cover of ${album.title}`} draggable={false} />
          <div className="foil" />
        </div>
        {art?.figure && (
          <div className="figureClip">
            <img src={art.figure} alt="" draggable={false} />
          </div>
        )}
      </div>
      <div className="panelInfo">
        <h2>{album.title}</h2>
        <p>{[album.artist, album.year, album.genre].filter(Boolean).join(' · ')}</p>
        <p className="dim">
          {album.tracks.length} tracks, {Math.max(1, Math.round(total / 60))} min
          {album.artFrom === 'generated' && !art?.cover && '. No cover found, so this one was drawn for it.'}
        </p>
        <div className="tier">
          <span>
            <b>{TIERS[tier].name}</b>
            {next ? `${plays} of ${next.at} plays to ${next.name}` : `${plays} plays`}
          </span>
          <div className="meter">
            <i style={{ width: `${next ? ((plays - TIERS[tier].at) / (next.at - TIERS[tier].at)) * 100 : 100}%` }} />
          </div>
        </div>
        <div className="actions">
          <button className="primary" onClick={() => toggleAlbum(album.id)}>
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button onClick={() => pickArt(album.id, 'cover')}>
            <ImagePlus size={15} /> Cover
          </button>
          <button onClick={() => pickArt(album.id, 'figure')}>
            <Sparkles size={15} /> Cut-out
          </button>
          {art?.cover && (
            <button onClick={() => void removeArt(album.id, 'cover')}>
              <RotateCcw size={15} /> Original cover
            </button>
          )}
          {art?.figure && (
            <button onClick={() => void removeArt(album.id, 'figure')}>
              <X size={15} /> Remove cut-out
            </button>
          )}
        </div>
      </div>
      <ol className="tracks">
        {album.tracks.map((t, i) => (
          <motion.li key={t.id} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 + Math.min(i, 14) * 0.022 }}>
            <button data-on={i === currentIndex || undefined} onClick={() => (i === currentIndex ? toggle() : playTrack(album.id, i))}>
              <span className="n">{i === currentIndex ? playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" /> : i + 1}</span>
              <span className="t">
                {t.title}
                {t.artist !== album.artist && <em>{t.artist}</em>}
              </span>
              <span className="d">{time(t.duration)}</span>
            </button>
          </motion.li>
        ))}
      </ol>
      <button ref={closeRef} className="round close" aria-label="Close album" onClick={() => useStore.setState({ openId: null })}>
        <X size={17} />
      </button>
    </motion.section>
  )
}
