// The plain view, for finding one track among thousands. Only the rows on
// screen exist, so it stays quick at any size.
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Album, Track } from '@/library'
import { time } from '@/lib/format'
import { coverOf, playTrack, useStore } from '@/store'

const ROW = 38
type Key = 'title' | 'artist' | 'album' | 'format' | 'duration'
interface Row { track: Track; album: Album; index: number }
const value = (r: Row, k: Key) => (k === 'album' ? r.album.title : r.track[k])

export function ListView() {
  const albums = useStore((s) => s.albums)
  const art = useStore((s) => s.art)
  const query = useStore((s) => s.query)
  const current = useStore((s) => s.current)
  const [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'artist', down: false })
  const scroller = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 800 })

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = albums.flatMap((album) => album.tracks.map((track, index): Row => ({ track, album, index })))
    const collator = new Intl.Collator(undefined, { numeric: true })
    return all
      .filter((r) => !q || `${r.track.title}\n${r.track.artist}\n${r.album.title}\n${r.album.genre}`.toLowerCase().includes(q))
      .sort((x, y) => {
        const a = value(x, sort.key)
        const b = value(y, sort.key)
        const main = typeof a === 'number' ? a - (b as number) : collator.compare(a, b as string)
        return (sort.down ? -main : main) || collator.compare(x.album.title, y.album.title) || x.index - y.index
      })
  }, [albums, query, sort])

  useLayoutEffect(() => {
    const el = scroller.current!
    const ro = new ResizeObserver(() => setView((v) => ({ ...v, height: el.clientHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    scroller.current!.scrollTop = 0
  }, [query, sort])

  const from = Math.max(0, Math.floor(view.top / ROW) - 8)
  const to = Math.min(rows.length, Math.ceil((view.top + view.height) / ROW) + 8)
  const head = (key: Key, label: string) => (
    <button onClick={() => setSort((s) => ({ key, down: s.key === key && !s.down }))} aria-label={`Sort by ${label}`}>
      {label} {sort.key === key && (sort.down ? '↓' : '↑')}
    </button>
  )

  return (
    <main className="list">
      <div className="row head">
        <span />
        {head('title', 'Title')}
        {head('artist', 'Artist')}
        {head('album', 'Album')}
        {head('format', 'Format')}
        {head('duration', 'Time')}
      </div>
      <div ref={scroller} className="rows" onScroll={(e) => setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}>
        <div style={{ height: rows.length * ROW, position: 'relative' }}>
          {rows.slice(from, to).map(({ track, album, index }, i) => (
            <button
              key={track.id}
              className="row"
              data-on={(current?.albumId === album.id && current.index === index) || undefined}
              style={{ position: 'absolute', top: (from + i) * ROW, height: ROW }}
              onClick={() => playTrack(album.id, index)}
            >
              <img src={coverOf(album, art[album.id])} alt="" draggable={false} />
              <span>{track.title}</span>
              <span>{track.artist}</span>
              <span>{album.title}</span>
              <span>{track.format}</span>
              <span>{time(track.duration)}</span>
            </button>
          ))}
        </div>
        {!rows.length && <p className="empty">{query ? `Nothing matches "${query}".` : 'Drop a music folder here to start.'}</p>}
      </div>
    </main>
  )
}
