// An album loaded into the deck: its disc comes out of the cartridge, and the
// panels snap out around it.
import { motion } from 'motion/react'
import { ImagePlus, Pause, Play, RotateCcw, UserRoundPlus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { TIERS, tierIndex, type Album } from '@/library'
import { time } from '@/lib/format'
import { coverOf, paletteOf, pickArt, playTrack, removeArt, toggle, toggleAlbum, useLite, useStore, type CustomArt } from '@/store'
import { Disc, SpectrumRing } from './Disc'

const SNAP = { type: 'spring', stiffness: 420, damping: 34 } as const

export function AlbumPanel({ album, art, plays }: { album: Album; art?: CustomArt; plays: number }) {
  const currentIndex = useStore((s) => (s.current?.albumId === album.id ? s.current.index : -1))
  const playing = useStore((s) => s.playing && s.current?.albumId === album.id)
  const lite = useLite()
  const cover = coverOf(album, art)
  const tier = tierIndex(plays)
  const next = TIERS[tier + 1]
  const total = album.tracks.reduce((s, t) => s + t.duration, 0)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const root = closeRef.current!.closest('.slot')!
    closeRef.current!.focus({ preventScroll: true })
    // Once the tiles have settled: scrolling mid-glide fights the animation.
    const t = setTimeout(() => root.scrollIntoView({ block: 'nearest', behavior: lite ? 'instant' : 'smooth' }), 260)
    return () => clearTimeout(t)
  }, [])

  return (
    <section className="deck" aria-label={`${album.title} by ${album.artist}`}>
      <motion.div className="frame" initial={{ clipPath: 'inset(49% 0% 49% 0%)' }} animate={{ clipPath: 'inset(0% 0% 0% 0%)' }} transition={{ duration: 0.26, ease: [0.2, 0.9, 0.3, 1] }} />
      <motion.div className="dock" initial={{ opacity: 0, x: -50 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SNAP, delay: 0.08 }}>
        <div className="dockDisc">
          {playing && !lite && <SpectrumRing palette={paletteOf(album, art)} />}
          <Disc cover={cover} spinning={playing} />
        </div>
        <div className="sleeve">
          <img className="cover" src={cover} alt={`Cover of ${album.title}`} draggable={false} />
          <div className="glass" />
          {art?.figure && (
            <div className="figureClip">
              <img src={art.figure} alt="" draggable={false} />
            </div>
          )}
        </div>
      </motion.div>
      <motion.div className="readout" initial={{ opacity: 0, x: -36 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SNAP, delay: 0.16 }}>
        <h2>{album.title}</h2>
        <p>{[album.artist, album.year, album.genre].filter(Boolean).join(' / ')}</p>
        <p className="dim">
          {album.tracks.length} tracks, {Math.max(1, Math.round(total / 60))} min
          {album.artFrom === 'generated' && !art?.cover && '. No cover found, so this one was drawn for it.'}
        </p>
        <div className="tier">
          <span>
            <b>{TIERS[tier].name} disc</b>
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
          <button onClick={() => pickArt(album.id, 'cover')}><ImagePlus size={15} /> Cover</button>
          <button onClick={() => pickArt(album.id, 'figure')}><UserRoundPlus size={15} /> Cut-out</button>
          {art?.cover && <button onClick={() => void removeArt(album.id, 'cover')}><RotateCcw size={15} /> Original cover</button>}
          {art?.figure && <button onClick={() => void removeArt(album.id, 'figure')}><X size={15} /> Remove cut-out</button>}
        </div>
      </motion.div>
      <ol className="tracks">
        {album.tracks.map((t, i) => (
          <li key={t.id} style={{ animationDelay: `${200 + Math.min(i, 16) * 34}ms` }}>
            <button data-on={i === currentIndex || undefined} onClick={() => (i === currentIndex ? toggle() : playTrack(album.id, i))}>
              <span className="n">{i === currentIndex ? playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" /> : String(i + 1).padStart(2, '0')}</span>
              <span className="t">
                {t.title}
                {t.artist !== album.artist && <em>{t.artist}</em>}
              </span>
              <span className="d">{time(t.duration)}</span>
            </button>
          </li>
        ))}
      </ol>
      <button ref={closeRef} className="key close" aria-label="Close album" onClick={() => useStore.setState({ openId: null })}>
        <X size={17} />
      </button>
    </section>
  )
}
