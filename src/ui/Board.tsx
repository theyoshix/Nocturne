import { motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { arrange, useStore, type Size } from '@/store'
import { Tile } from './Tile'

const GAP = 14
const MIN_CELL = 148
/** Must match --strip in styles.css. */
const STRIP = 26
const SPANS: Record<Size, [number, number]> = { small: [1, 1], wide: [2, 1], medium: [2, 2], large: [3, 3] }

export function Board() {
  const parts = useStore(useShallow((s) => ({ albums: s.albums, art: s.art, plays: s.plays, sizes: s.sizes, pins: s.pins, sort: s.sort, grow: s.grow, query: s.query })))
  const openId = useStore((s) => s.openId)
  const tiles = useMemo(() => arrange(parts), [parts])
  const grid = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const el = grid.current!
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const cols = Math.max(2, Math.floor((width + GAP) / (MIN_CELL + GAP)))
  const cell = (width - GAP * (cols - 1)) / cols
  // Each row carries a label strip, so the cover above it stays exactly square.
  const row = cell + STRIP
  const narrow = width < 760
  const layoutKey = `${cols}|${Math.round(width)}|${openId}|${tiles.map((t) => t.album.id + t.size).join()}`
  // Tall enough for the cover and a good stretch of tracks, in whole cells.
  const panelRows = Math.ceil(((narrow ? 720 : 430) + GAP) / (row + GAP))

  return (
    <motion.main layoutScroll className="scroller">
      <div ref={grid} className="grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridAutoRows: row, gap: GAP }}>
        {width > 0 &&
          tiles.map(({ album, size }) => {
            const open = album.id === openId
            // On a two-column board a large tile would be the whole screen.
            const fit = size === 'large' && cols < 4 ? 'medium' : size
            const [c, r] = SPANS[fit]
            return <Tile key={album.id} album={album} size={fit} open={open} span={open ? { cols, rows: panelRows } : { cols: c, rows: r }} layoutKey={layoutKey} />
          })}
      </div>
      {!tiles.length && <p className="empty">{parts.query ? `Nothing matches "${parts.query}".` : 'Drop a music folder here to start.'}</p>}
    </motion.main>
  )
}
