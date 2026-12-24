// Reads real music files: tags and embedded covers. An album without embedded
// art uses cover.jpg / folder.jpg beside it, then a drawn stand-in.
import type { Album, Track } from '@/library'
import { standInCover } from './coverArt'
import { thumbnail } from './images'
import { paletteFrom } from './palette'
import { hash } from './random'

export interface Found {
  file: File
  /** Folder path, used to keep albums apart and to find their cover file. */
  folder: string
}

const AUDIO = /\.(flac|mp3|m4a|aac|ogg|oga|opus|wav|aiff?|wma)$/i
const COVER = /^(cover|folder|front|album)\.(jpe?g|png|webp)$/i
export const isAudio = (f: File) => AUDIO.test(f.name)
export const isImage = (f: File) => f.type.startsWith('image/')

const dirname = (path: string) => path.split('/').slice(0, -1).join('/')

/** Everything in a drop, folders included. Call it synchronously from the drop event. */
export async function filesFromDrop(data: DataTransfer): Promise<Found[]> {
  const entries = [...data.items].filter((i) => i.kind === 'file').map((i) => ({ entry: i.webkitGetAsEntry(), file: i.getAsFile() }))
  const out: Found[] = []
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no))
      out.push({ file, folder: dirname(entry.fullPath) })
      return
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    // readEntries hands back at most 100 at a time.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (!batch.length) break
      for (const e of batch) await walk(e)
    }
  }
  for (const { entry, file } of entries) {
    if (entry) await walk(entry)
    else if (file) out.push({ file, folder: '' })
  }
  return out
}

export const filesFromInput = (list: FileList): Found[] =>
  [...list].map((file) => ({ file, folder: dirname(file.webkitRelativePath) }))

export async function importMusic(found: Found[], onProgress: (done: number, total: number) => void) {
  const { parseBlob, selectCover } = await import('music-metadata')
  const audio = found.filter((f) => isAudio(f.file))
  const groups = new Map<string, { title: string; artists: Set<string>; albumArtist?: string; year?: number; genre: string; folder: string; art?: Blob; tracks: (Track & { order: number })[] }>()
  let failed = 0

  for (const [i, { file, folder }] of audio.entries()) {
    onProgress(i, audio.length)
    try {
      const { common, format } = await parseBlob(file)
      const title = common.album ?? (folder.split('/').pop() || 'Loose tracks')
      const artist = common.artist ?? 'Unknown artist'
      // Without an album artist, the folder keeps a compilation together.
      const key = `${common.albumArtist ?? folder}|${title}`.toLowerCase()
      let group = groups.get(key)
      if (!group) {
        group = { title, artists: new Set(), albumArtist: common.albumArtist, year: common.year, genre: common.genres?.[0] ?? '', folder, tracks: [] }
        groups.set(key, group)
      }
      group.artists.add(artist)
      if (!group.art) {
        const picture = selectCover(common.picture)
        if (picture) group.art = new Blob([new Uint8Array(picture.data)], { type: picture.format })
      }
      const id = `file-${hash(key).toString(36)}/${hash(file.name).toString(36)}`
      if (group.tracks.some((t) => t.id === id)) continue
      const detail = format.lossless && format.sampleRate ? ` ${format.bitsPerSample ?? '?'}/${+(format.sampleRate / 1000).toFixed(1)}` : ''
      group.tracks.push({
        id,
        title: common.title ?? file.name.replace(/\.[^.]+$/, ''),
        artist,
        duration: format.duration ?? 0,
        seed: 0,
        file,
        format: `${file.name.split('.').pop()!.toUpperCase()}${detail}`,
        order: (common.discNumber ?? 1) * 1000 + (common.trackNumber ?? 999),
      })
    } catch (e) {
      console.warn('Could not read', file.name, e)
      failed++
    }
  }

  const albums: Album[] = []
  for (const [key, g] of groups) {
    const artist = g.albumArtist ?? (g.artists.size > 1 ? 'Various artists' : [...g.artists][0])
    let art: { url: string; palette: Album['palette'] } | undefined
    let artFrom: Album['artFrom'] = 'file'
    if (g.art) art = await thumbnail(g.art).catch(() => undefined)
    if (!art) {
      const beside = found.find((f) => f.folder === g.folder && COVER.test(f.file.name))
      if (beside) {
        art = await thumbnail(beside.file).catch(() => undefined)
        artFrom = 'folder'
      }
    }
    if (!art) {
      const { canvas, url } = await standInCover(g.title, artist, hash(key))
      art = { url, palette: paletteFrom(canvas) }
      artFrom = 'generated'
    }
    albums.push({
      id: `file-${hash(key).toString(36)}`,
      title: g.title,
      artist,
      year: g.year,
      genre: g.genre,
      tracks: g.tracks.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
      coverUrl: art.url,
      palette: art.palette,
      artFrom,
    })
  }
  return { albums, failed }
}
