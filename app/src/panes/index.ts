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
  songs: { name: 'Songs', least: [300, 170], make: (b) => songs(b) },
  ridge: { name: 'Ridge', least: [320, 170], make: ridge },
  booklet: { name: 'Booklet', least: [330, 220], make: booklet },
  lists: { name: 'Playlists', least: [230, 170], make: lists },
  browse: { name: 'Browser', least: [340, 160], make: browse },
  cascade: { name: 'Cascade', least: [340, 160], make: cascade },
  wall: { name: 'Wall', least: [320, 150], make: wall },
  tempo: { name: 'Tempo', least: [200, 120], make: tempo },
  stars: { name: 'Star map', least: [280, 200], make: stars },
  tonight: { name: 'Tonight', least: [380, 200], make: tonight },
  board: { name: 'Departures', least: [200, 120], make: board },
  radio: { name: 'Radio', least: [340, 240], make: radioPane },
  pods: { name: 'Podcasts', least: [340, 240], make: podsPane },
  wants: { name: 'Want list', least: [230, 170], make: wantsPane },
  history: { name: 'History', least: [330, 200], make: history },
  vis: { name: 'Visualizer', least: [260, 150], make: visual },
  eq: { name: 'Equalizer', least: [380, 260], make: eqPane },
  lunaris: { name: 'Lunaris', least: [300, 260], make: lunaris },
  play: { name: 'Now playing', least: [300, 140], make: play },
  lyrics: { name: 'Lyrics', least: [170, 110], make: lyrics },
} satisfies Record<string, { name: string; least: [number, number]; make(box: HTMLElement): View }>
export type Kind = keyof typeof PANES
export const KINDS = Object.keys(PANES) as Kind[]
