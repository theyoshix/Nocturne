import { booklet } from './booklet'
import { browse, cascade, tempo, wall } from './browse'
import { eqPane } from './equalizer'
import { history } from './history'
import { lists } from './lists'
import { lunaris } from './lunaris'
import { lyrics, play } from './playing'
import { podsPane } from './podcasts'
import { radioPane } from './radio'
import { ridge, songs } from './songs'
import { stars } from './stars'
import { board, tonight } from './tonight'
import type { View } from './view'
import { visual } from './visual'
import { wantsPane } from './wants'

/** Everything a pane can hold: its name, the least room it needs, and how to make one. */
export const PANES = {
  songs: { name: 'Songs', least: [200, 140], make: (b) => songs(b) },
  ridge: { name: 'Ridge', least: [200, 150], make: ridge },
  booklet: { name: 'Booklet', least: [220, 200], make: booklet },
  lists: { name: 'Playlists', least: [200, 150], make: lists },
  browse: { name: 'Browser', least: [200, 150], make: browse },
  cascade: { name: 'Cascade', least: [200, 150], make: cascade },
  wall: { name: 'Wall', least: [200, 130], make: wall },
  tempo: { name: 'Tempo', least: [180, 110], make: tempo },
  stars: { name: 'Star map', least: [210, 160], make: stars },
  tonight: { name: 'Tonight', least: [200, 140], make: tonight },
  board: { name: 'Departures', least: [180, 100], make: board },
  radio: { name: 'Radio', least: [220, 230], make: radioPane },
  pods: { name: 'Podcasts', least: [220, 220], make: podsPane },
  wants: { name: 'Want list', least: [200, 150], make: wantsPane },
  history: { name: 'History', least: [220, 190], make: history },
  vis: { name: 'Visualizer', least: [180, 110], make: visual },
  eq: { name: 'Equalizer', least: [230, 210], make: eqPane },
  lunaris: { name: 'Lunaris', least: [240, 230], make: lunaris },
  play: { name: 'Now playing', least: [220, 170], make: play },
  lyrics: { name: 'Lyrics', least: [150, 90], make: lyrics },
} satisfies Record<string, { name: string; least: [number, number]; make(box: HTMLElement): View }>
export type Kind = keyof typeof PANES
export const KINDS = Object.keys(PANES) as Kind[]
