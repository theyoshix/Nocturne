import { canvasUrl, drawCover, standInCover, type CoverStyle } from './lib/coverArt'
import { paletteFrom, type Palette } from './lib/palette'
import { hash, rng } from './lib/random'

export interface Track {
  id: string
  title: string
  artist: string
  /** Seconds; 0 while unknown. */
  duration: number
  seed: number
  /** A real file. Sample tracks have none: the synth plays them. */
  file?: File
  format: string
}

export interface Album {
  id: string
  title: string
  artist: string
  year?: number
  genre: string
  tracks: Track[]
  coverUrl: string
  palette: Palette
  artFrom: 'sample' | 'file' | 'folder' | 'generated'
}

export const TIERS = [
  { id: 'plain', name: 'Plain', at: 0 },
  { id: 'etched', name: 'Etched', at: 10 },
  { id: 'galaxy', name: 'Galaxy', at: 40 },
  { id: 'holo', name: 'Holo', at: 100 },
] as const
export type TierId = (typeof TIERS)[number]['id']

export const tierIndex = (plays: number) => TIERS.findLastIndex((t) => plays >= t.at)

type Sample = [title: string, artist: string, year: number, genre: string, style: CoverStyle | null, hue: number, plays: number]

// Made-up albums by made-up artists. style null: no art, so it gets a stand-in.
const SAMPLES: Sample[] = [
  ['Moonlit Protocol', 'Lunaris', 2026, 'Synthwave', 'bloom', 262, 137],
  ['Paper Suns', 'The Quiet Arcade', 2019, 'Indie', 'sun', 18, 64],
  ['Low Tide Radio', 'Marrow & Pine', 2021, 'Ambient', 'peaks', 205, 43],
  ['Concrete Botany', 'Odd Harbour', 2017, 'Electronic', 'blocks', 8, 112],
  ['Small Gravity', 'Vesper Lane', 2023, 'Ambient', 'orbit', 225, 28],
  ['Topographies', 'Ilse Varga', 2015, 'Classical', 'contour', 150, 9],
  ['Neon Umbrella', 'Kasei District', 2022, 'Synthwave', 'rain', 300, 38],
  ['Halogen Hearts', 'Static Orchard', 2020, 'Indie', 'halftone', 345, 21],
  ['Cathedral of Ants', 'Brass Meridian', 2012, 'Jazz', 'arches', 28, 16],
  ['Glasswork', 'Nine Lanterns', 2024, 'Electronic', 'shards', 175, 55],
  ['Demos, Unlabelled', 'Tomas Reed', 2009, 'Indie', null, 0, 3],
  ['Winter Engines', 'Halden', 2018, 'Techno', 'mono', 0, 12],
  ['Orchard Static', 'Static Orchard', 2016, 'Indie', 'bloom', 95, 7],
  ['Saltwater Clocks', 'Marrow & Pine', 2024, 'Ambient', 'contour', 192, 19],
  ['Afterimage', 'Kasei District', 2025, 'Techno', 'sun', 285, 97],
  ['The Long Corridor', 'Ilse Varga', 2020, 'Classical', 'arches', 215, 5],
  ['Tin Can Astronomy', 'Vesper Lane', 2018, 'Electronic', 'orbit', 12, 31],
  ['Foxglove', 'Nine Lanterns', 2021, 'Indie', 'halftone', 280, 14],
  ['Night Market', 'Brass Meridian', 2023, 'Jazz', 'rain', 32, 48],
  ['Fieldnotes', 'Odd Harbour', 2014, 'Ambient', 'peaks', 110, 6],
  ['Overcast Disco', 'The Quiet Arcade', 2024, 'Synthwave', 'shards', 325, 26],
  ['Live at the Boiler Room Stairs', 'Halden', 2022, 'Techno', null, 0, 2],
  ['Primary Colours for Adults', 'Odd Harbour', 2020, 'Electronic', 'blocks', 205, 34],
  ['Ember Season', 'Tomas Reed', 2023, 'Indie', 'peaks', 12, 11],
  ['Velvet Math', 'Brass Meridian', 2017, 'Jazz', 'bloom', 350, 1],
  ['Soft Machinery', 'Halden', 2025, 'Techno', 'contour', 330, 8],
]

const FIRST = ['Slow', 'Borrowed', 'Paper', 'Second', 'Hollow', 'Silver', 'Late', 'Blue', 'Quiet', 'Electric', 'Falling', 'Distant', 'Open', 'Broken', 'Northern', 'Warm', 'Invisible', 'Tender', 'Last', 'Golden']
const SECOND = ['Signal', 'Rooms', 'Weather', 'Staircase', 'Harbour', 'Motion', 'Letters', 'Garden', 'Lights', 'Machine', 'Tide', 'Windows', 'Parade', 'Shadow', 'Avenue', 'Bloom', 'Theory', 'Horizon', 'Echo', 'Season']

function sampleTracks(albumId: string, artist: string): Track[] {
  const r = rng(hash(albumId))
  const used = new Set<string>()
  return Array.from({ length: r.int(7, 12) }, (_, i) => {
    let title = ''
    do title = r.next() < 0.3 ? r.pick(SECOND) : `${r.pick(FIRST)} ${r.pick(SECOND)}`
    while (used.has(title))
    used.add(title)
    return { id: `${albumId}/${i}`, title, artist, duration: r.int(95, 340), seed: hash(`${albumId}${i}`), format: 'Synth' }
  })
}

export async function sampleLibrary() {
  // Covers carry lettering, so the font has to be in before they're drawn.
  await Promise.allSettled([document.fonts.load('700 46px "Chakra Petch"'), document.fonts.load('500 22px "Chakra Petch"')])
  const plays: Record<string, number> = {}
  const albums = await Promise.all(
    SAMPLES.map(async ([title, artist, year, genre, style, hue, count]): Promise<Album> => {
      const id = `sample-${hash(artist + title).toString(36)}`
      plays[id] = count
      const seed = hash(title)
      let canvas: HTMLCanvasElement
      let coverUrl: string
      if (style) {
        canvas = drawCover(style, hue, seed)
        coverUrl = await canvasUrl(canvas)
      } else ({ canvas, url: coverUrl } = await standInCover(title, artist, seed))
      return { id, title, artist, year, genre, tracks: sampleTracks(id, artist), coverUrl, palette: paletteFrom(canvas), artFrom: style ? 'sample' : 'generated' }
    }),
  )
  return { albums, plays, lunarisId: albums[0].id }
}
