import { AnimatePresence, motion } from 'motion/react'
import { Ellipsis, Pause, Pin, Play } from 'lucide-react'
import { memo, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { TIERS, tierIndex, type Album } from '@/library'
import { coverOf, paletteOf, toggleAlbum, useLite, useStore, type CustomArt, type Size } from '@/store'
import { AlbumPanel } from './AlbumPanel'
import { Disc, SpectrumRing } from './Disc'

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

  return (
    <motion.div
      layout="position"
      layoutDependency={layoutKey}
      transition={{ type: 'spring', stiffness: 300, damping: 32 }}
      className="slot"
      data-album={album.id}
      data-size={size}
      data-tier={TIERS[tier].id}
      data-open={open || undefined}
      data-current={current || undefined}
      style={{ gridColumn: `span ${span.cols}`, gridRow: `span ${span.rows}`, '--a': a, '--b': b, '--c': c } as CSSProperties}
    >
      {open ? <AlbumPanel album={album} art={art} plays={plays} /> : <Cartridge album={album} art={art} tier={tier} current={current} wide={size === 'wide'} />}
      <AnimatePresence>
        {levelUp && (
          <motion.div
            key={levelUp.key}
            className="levelUp"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 1.3, ease: 'easeIn' }}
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

function Cartridge({ album, art, tier, current, wide }: { album: Album; art?: CustomArt; tier: number; current: boolean; wide: boolean }) {
  const playing = useStore((s) => current && s.playing)
  const pinned = useStore((s) => s.pins.includes(album.id))
  const lite = useLite()
  const cover = coverOf(album, art)
  const ref = useRef<HTMLDivElement>(null)

  const light = () => useStore.setState({ litId: album.id })
  const unlight = () => useStore.setState((s) => (s.litId === album.id ? { litId: null } : {}))
  const enter = (e: PointerEvent) => {
    // At the right edge of the window the disc comes out on the left.
    const r = e.currentTarget.getBoundingClientRect()
    ref.current!.toggleAttribute('data-flip', r.right + r.width * 0.42 > innerWidth)
    light()
  }
  // An opened or filtered-out tile never gets its pointerleave.
  useEffect(() => unlight, [])

  return (
    <div
      ref={ref}
      className="cart"
      onPointerEnter={enter}
      onPointerLeave={unlight}
      onFocus={light}
      onBlur={unlight}
      onContextMenu={(e) => {
        e.preventDefault()
        // From the keyboard's menu key there's no pointer position.
        const r = e.currentTarget.getBoundingClientRect()
        useStore.setState({ menu: { id: album.id, x: e.clientX || r.left + 20, y: e.clientY || r.top + 20 } })
      }}
    >
      {!wide && !current && <Disc cover={cover} className="eject" />}
      <div className="shell">
        {wide && !current && <Disc cover={cover} className="peek" />}
        <div className="window">
          <img className="cover" src={cover} alt="" draggable={false} />
          {current && (
            <div className="bay">
              {!lite && <SpectrumRing palette={paletteOf(album, art)} />}
              <Disc cover={cover} spinning={playing} className="docked" />
            </div>
          )}
          <div className="glass" />
        </div>
        {wide && <strong className="side">{album.title}</strong>}
        <div className="strip">
          <span className="title">
            <strong>{album.title}</strong>
            <em>{album.artist}</em>
          </span>
          <span className="code">{[album.year, album.genre].filter(Boolean).join(' / ')}</span>
          <span className="pips" title={`${TIERS[tier].name} disc`}>
            {TIERS.slice(1).map((t, i) => <i key={t.id} data-on={i < tier || undefined} />)}
          </span>
        </div>
      </div>
      {art?.figure && (
        <div className="figureClip">
          <img src={art.figure} alt="" draggable={false} />
        </div>
      )}
      <button className="hit" aria-label={`Open ${album.title} by ${album.artist}`} onClick={() => useStore.setState({ openId: album.id, litId: null })} />
      {pinned && <Pin className="pinMark" size={13} aria-label="Pinned" />}
      <button className="key play" aria-label={playing ? `Pause ${album.title}` : `Play ${album.title}`} onClick={() => toggleAlbum(album.id)}>
        {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
      </button>
      <button
        className="key more"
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
