import { Feather, FolderPlus, LayoutGrid, List, Search, Zap } from 'lucide-react'
import { useRef } from 'react'
import { filesFromInput } from '@/lib/importer'
import { addMusic, setPower, useLite, useStore, type Sort } from '@/store'

const SORTS: [Sort, string][] = [['plays', 'Most played'], ['artist', 'Artist'], ['title', 'Title'], ['year', 'Year'], ['colour', 'Colour']]

export function Header() {
  const { view, sort, grow, query, importing } = useStore()
  const lite = useLite()
  const folder = useRef<HTMLInputElement>(null)
  return (
    <header className="header">
      <h1>Nocturne</h1>
      <label className="search">
        <Search size={15} aria-hidden />
        <input id="search" type="search" placeholder="Search" aria-label="Search your music" value={query} onChange={(e) => useStore.setState({ query: e.target.value, openId: null })} />
        <kbd>/</kbd>
      </label>
      {view === 'board' && (
        <>
          <div className="segments" role="group" aria-label="Order">
            {SORTS.map(([id, label]) => (
              <button key={id} aria-pressed={sort === id} onClick={() => useStore.setState({ sort: id })}>{label}</button>
            ))}
          </div>
          <button className="chip" aria-pressed={grow} title="Your most-played albums get bigger tiles" onClick={() => useStore.setState({ grow: !grow })}>Grow with plays</button>
        </>
      )}
      <span className="spacer" />
      <div className="segments power" role="group" aria-label="Power">
        <button aria-pressed={!lite} title="Everything on" onClick={() => setPower('overdrive')}><Zap size={14} /> Overdrive</button>
        <button aria-pressed={lite} title="Light on the PC, for playing beside a game" onClick={() => setPower('lite')}><Feather size={14} /> Lite</button>
      </div>
      <button className="chip" disabled={!!importing} onClick={() => folder.current!.click()}>
        <FolderPlus size={15} /> {importing ?? 'Add music'}
      </button>
      <input ref={folder} type="file" hidden multiple {...{ webkitdirectory: '' }} onChange={(e) => { if (e.target.files?.length) void addMusic(filesFromInput(e.target.files)); e.target.value = '' }} />
      <div className="segments" role="group" aria-label="View">
        <button aria-label="Tiles" aria-pressed={view === 'board'} onClick={() => useStore.setState({ view: 'board' })}><LayoutGrid size={16} /></button>
        <button aria-label="List" aria-pressed={view === 'list'} onClick={() => useStore.setState({ view: 'list' })}><List size={16} /></button>
      </div>
    </header>
  )
}
