import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { addPlays, albumById, pickArt, removeArt, setSize, togglePin, useStore, type Size } from '@/store'

const SIZES: [Size, string][] = [['small', 'S'], ['wide', 'Wide'], ['medium', 'M'], ['large', 'L']]

export function TileMenu() {
  const menu = useStore((s) => s.menu)
  return menu && <Menu key={`${menu.id}${menu.x}${menu.y}`} {...menu} />
}

function Menu({ id, x, y }: { id: string; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const album = albumById(id)
  const art = useStore((s) => s.art[id])
  const pinned = useStore((s) => s.pins.includes(id))
  const size = useStore((s) => s.sizes[id])
  const close = () => useStore.setState({ menu: null })

  useLayoutEffect(() => {
    const el = ref.current!
    // Kept on screen.
    el.style.left = `${Math.min(x, innerWidth - el.offsetWidth - 10)}px`
    el.style.top = `${Math.min(y, innerHeight - el.offsetHeight - 10)}px`
    const before = document.activeElement as HTMLElement | null
    el.querySelector('button')?.focus()
    return () => before?.isConnected ? before.focus({ preventScroll: true }) : undefined
  }, [])
  useEffect(() => {
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close()
    addEventListener('pointerdown', away)
    addEventListener('blur', close)
    addEventListener('resize', close)
    return () => {
      removeEventListener('pointerdown', away)
      removeEventListener('blur', close)
      removeEventListener('resize', close)
    }
  }, [])

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      return close()
    }
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    const all = [...ref.current!.querySelectorAll('button')]
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + by + all.length) % all.length].focus()
  }
  const item = (label: string, run: () => void) => (
    <button role="menuitem" onClick={() => { close(); run() }}>{label}</button>
  )

  return (
    <div ref={ref} className="menu" role="menu" aria-label={`Options for ${album?.title}`} onKeyDown={keys}>
      <div className="sizes" role="group" aria-label="Tile size">
        {SIZES.map(([s, label]) => (
          <button key={s} role="menuitemradio" aria-checked={size === s} aria-label={`Size: ${s}`} onClick={() => { setSize(id, s); close() }}>{label}</button>
        ))}
        <button role="menuitemradio" aria-checked={!size} aria-label="Size: automatic" onClick={() => { setSize(id, null); close() }}>Auto</button>
      </div>
      {item(pinned ? 'Unpin' : 'Pin to the front', () => togglePin(id))}
      <hr />
      {item('Change cover…', () => pickArt(id, 'cover'))}
      {art?.cover && item('Back to the original cover', () => void removeArt(id, 'cover'))}
      {item(art?.figure ? 'Change cut-out…' : 'Add a cut-out…', () => pickArt(id, 'figure'))}
      {art?.figure && item('Remove cut-out', () => void removeArt(id, 'figure'))}
      <hr />
      <small>Prototype only</small>
      {item('Add 10 plays', () => addPlays(id, 10))}
      {item('Reset plays', () => addPlays(id, -1e9))}
    </div>
  )
}
