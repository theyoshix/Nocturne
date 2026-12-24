import { AnimatePresence, motion } from 'motion/react'
import { Ellipsis, Pause, Pin, Play } from 'lucide-react'
import { memo, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { levels, onFrame } from '@/audio/engine'
import { TIERS, tierIndex, type Album } from '@/library'
import { coverOf, paletteOf, toggleAlbum, useStill, useStore, type CustomArt, type Size } from '@/store'
import { AlbumPanel } from './AlbumPanel'

interface Props {
  album: Album
  size: Size
  span: { cols: number; rows: number }
  open: boolean
  /** Changes whenever the board's arrangement does, so every tile glides to its new place. */
  layoutKey: string
}

export const Tile = memo(function Tile({ album, size, span, open, layoutKey }: Props) {
  const art = useStore((s) => s.art[album.id])
  const plays = useStore((s) => s.plays[album.id] ?? 0)
  const current = useStore((s) => s.current?.albumId === album.id)
  const levelUp = useStore((s) => (s.levelUp?.id === album.id ? s.levelUp : null))
  const [a, b, c] = paletteOf(album, art)
  const tier = tierIndex(plays)
  const ref = useRef<HTMLDivElement>(null)
  const still = useStill()

  // The playing tile moves with the music, by CSS variables and not by React.
  useEffect(() => {
    if (!current || still) return
    const el = ref.current!
    const stop = onFrame(() => {
      el.style.setProperty('--bass', levels.bass.toFixed(3))
      el.style.setProperty('--treble', levels.treble.toFixed(3))
    })
    return () => {
      stop()
      el.style.removeProperty('--bass')
      el.style.removeProperty('--treble')
    }
  }, [current, still])

  return (
    <motion.div
      ref={ref}
      layout="position"
      layoutDependency={layoutKey}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      className="slot"
      data-album={album.id}
      data-size={size}
      data-tier={TIERS[tier].id}
      data-open={open || undefined}
      data-current={current || undefined}
      style={{ gridColumn: `span ${span.cols}`, gridRow: `span ${span.rows}`, '--a': a, '--b': b, '--c': c } as CSSProperties}
    >
      {open ? <AlbumPanel album={album} art={art} plays={plays} /> : <Card album={album} art={art} tier={tier} current={current} />}
      <AnimatePresence>
        {levelUp && (
          <motion.div
            key={levelUp.key}
            className="levelUp"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 1.5, ease: 'easeIn' }}
            onAnimationComplete={() => useStore.setState((s) => (s.levelUp?.key === levelUp.key ? { levelUp: null } : {}))}
          >
            <i />
            <i />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
})

function Card({ album, art, tier, current }: { album: Album; art?: CustomArt; tier: number; current: boolean }) {
  const playing = useStore((s) => current && s.playing)
  const pinned = useStore((s) => s.pins.includes(album.id))
  const cover = coverOf(album, art)
  const card = useRef<HTMLDivElement>(null)

  const move = (e: PointerEvent) => {
    const el = card.current!
    // The slot stays flat, so its box is steady while the card tilts.
    const r = el.parentElement!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    const set = (k: string, v: string) => el.style.setProperty(k, v)
    set('--px', `${x * 100}%`)
    set('--py', `${y * 100}%`)
    set('--dx', `${(x - 0.5) * r.width}px`)
    set('--dy', `${(y - 0.5) * r.height}px`)
    set('--angle', `${Math.atan2(y - 0.5, x - 0.5)}rad`)
    set('--hyp', `${Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2)}`)
    set('--rx', `${(0.5 - y) * 18}deg`)
    set('--ry', `${(x - 0.5) * 18}deg`)
  }
  const light = () => useStore.setState({ litId: album.id })
  const leave = () => {
    card.current!.removeAttribute('style')
    unlight()
  }
  const unlight = () => useStore.setState((s) => (s.litId === album.id ? { litId: null } : {}))
  // An opened or filtered-out card never gets its pointerleave.
  useEffect(() => unlight, [])

  return (
    <div
      ref={card}
      className="card"
      onPointerEnter={light}
      onPointerMove={move}
      onPointerLeave={leave}
      onFocus={light}
      onBlur={unlight}
      onContextMenu={(e) => {
        e.preventDefault()
        // From the keyboard's menu key there's no pointer position.
        const r = e.currentTarget.getBoundingClientRect()
        useStore.setState({ menu: { id: album.id, x: e.clientX || r.left + 20, y: e.clientY || r.top + 20 } })
      }}
    >
      <div className="clip">
        <div className="wash" style={{ backgroundImage: `url(${cover})` }} />
        <img className="cover" src={cover} alt="" draggable={false} />
        <div className="foil" />
      </div>
      <div className="edge" />
      {art?.figure && (
        <div className="figureClip">
          <img src={art.figure} alt="" draggable={false} />
        </div>
      )}
      <button className="hit" aria-label={`Open ${album.title} by ${album.artist}`} onClick={() => useStore.setState({ openId: album.id, litId: null })} />
      <div className="label">
        <strong>{album.title}</strong>
        <span>{album.artist}</span>
      </div>
      {tier > 0 && (
        <span className="gem" title={TIERS[tier].name}>
          {'◆'.repeat(tier)}
        </span>
      )}
      {pinned && <Pin className="pinMark" size={13} aria-label="Pinned" />}
      <div className="glare" />
      <button className="round play" aria-label={playing ? `Pause ${album.title}` : `Play ${album.title}`} onClick={() => toggleAlbum(album.id)}>
        {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
      </button>
      <button
        className="round more"
        aria-label={`Options for ${album.title}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          useStore.setState({ menu: { id: album.id, x: r.left, y: r.bottom + 6 } })
        }}
      >
        <Ellipsis size={16} />
      </button>
    </div>
  )
}
