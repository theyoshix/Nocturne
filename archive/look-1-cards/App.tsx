import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { filesFromDrop, isAudio, isImage } from './lib/importer'
import { allArt } from './lib/db'
import { inspectImage } from './lib/images'
import { sampleLibrary } from './library'
import { Room } from './room/Room'
import { addArt, addMusic, albumById, applyArt, dismiss, setMotion, systemStill, toast, toggle, useStill, useStore } from './store'
import { Board } from './ui/Board'
import { Header } from './ui/Header'
import { ListView } from './ui/ListView'
import { PlayerBar } from './ui/PlayerBar'
import { TileMenu } from './ui/TileMenu'

let booted = false
async function boot() {
  if (booted) return
  booted = true
  const { albums, plays, lunarisId } = await sampleLibrary()
  useStore.setState((s) => ({
    albums,
    ready: true,
    plays: { ...plays, ...s.plays },
    // One sample shows what a cut-out does.
    art: { [lunarisId]: { figure: '/sample/lunaris.png' } },
  }))
  if (systemStill()) toast('Windows has animations turned off, so this is the still version.', { label: 'Turn motion on', run: () => setMotion(true) })
  for (const { id, slot, blob } of await allArt()) {
    const palette = slot === 'cover' ? (await inspectImage(blob).catch(() => null))?.palette : undefined
    if (slot === 'cover' && !palette) continue
    await applyArt(id, slot, blob, palette)
  }
}

export function App() {
  const ready = useStore((s) => s.ready)
  const view = useStore((s) => s.view)
  const toasts = useStore((s) => s.toasts)
  const still = useStill()
  const dropping = useDrops()
  useKeys()
  usePaste()
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-still', still)
  }, [still])
  useEffect(() => {
    boot().catch((e) => {
      console.error(e)
      toast('Something went wrong while loading. Your saved covers may be missing.')
    })
  }, [])

  return (
    <MotionConfig reducedMotion={still ? 'always' : 'never'}>
      <Room />
      <div className="app">
        <Header />
        {ready ? view === 'board' ? <Board /> : <ListView /> : <main />}
        <PlayerBar />
      </div>
      <TileMenu />
      {dropping && <div className="dropHint">{dropping}</div>}
      <div className="toasts" role="status">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout className="toast" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
              {t.text}
              {t.action && <button onClick={() => { dismiss(t.id); t.action!.run() }}>{t.action.label}</button>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

/** Images dropped on an album become its art; music dropped anywhere is added. */
function useDrops() {
  const [hint, setHint] = useState<string | null>(null)
  useEffect(() => {
    let target: Element | null = null
    const aim = (el: Element | null) => {
      if (el === target) return
      target?.removeAttribute('data-drop')
      target = el
      target?.setAttribute('data-drop', '')
    }
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      const image = e.dataTransfer.items[0]?.type.startsWith('image/')
      const album = (e.target as Element).closest?.('[data-album]') ?? null
      aim(image ? album : null)
      setHint(!image ? 'Drop to add this music' : album ? `New art for ${albumById(album.getAttribute('data-album'))?.title}` : 'Drop the image on an album')
    }
    const end = () => {
      aim(null)
      setHint(null)
    }
    const leave = (e: DragEvent) => !e.relatedTarget && end()
    const drop = async (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      const id = (e.target as Element).closest?.('[data-album]')?.getAttribute('data-album')
      end()
      try {
        const found = await filesFromDrop(e.dataTransfer)
        const image = found.find((f) => isImage(f.file))
        if (found.some((f) => isAudio(f.file))) await addMusic(found)
        else if (image && id) await addArt(id, image.file)
        else toast(image ? 'Drop the image on an album to use it there.' : 'No music or images found there.')
      } catch (err) {
        console.warn(err)
        toast("That couldn't be read.")
      }
    }
    addEventListener('dragover', over)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    return () => {
      removeEventListener('dragover', over)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', drop)
    }
  }, [])
  return hint
}

/** Ctrl+V puts a copied image on the album under the pointer, or the open one. */
function usePaste() {
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const image = [...(e.clipboardData?.files ?? [])].find(isImage)
      if (!image) return
      e.preventDefault()
      const { litId, openId } = useStore.getState()
      const id = litId ?? openId
      if (id) void addArt(id, image)
      else toast('Point at an album, or open one, then paste.')
    }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  }, [])
}

function useKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = el.matches('input:not([type=range])')
      if (e.key === ' ' && !typing && !el.matches('button')) {
        e.preventDefault()
        toggle()
      } else if (e.key === '/' && !typing) {
        e.preventDefault()
        document.getElementById('search')?.focus()
      } else if (e.key === 'Escape') {
        if (typing) {
          useStore.setState({ query: '' })
          el.blur()
          return
        }
        const { openId } = useStore.getState()
        if (!openId) return
        useStore.setState({ openId: null })
        // Back to the tile it came from.
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-album="${CSS.escape(openId)}"] .hit`)?.focus({ preventScroll: true }))
      }
    }
    addEventListener('keydown', down)
    return () => removeEventListener('keydown', down)
  }, [])
}
