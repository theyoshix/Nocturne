// What small Lunaris makes of what's said in the chat. She has a face for most of what the big one acts out: see ACTS in live.ts.
import { backend } from '../backend'
import { BLEP, EMBARRASSED, FLIRTY, FLUSTERED, GREMLIN, HAPPY, HUM, POUT, SHY, SING, SMUG, STARRY, SURPRISED, WINK } from './sitting'

/** Whoever has her sitting somewhere in the page. On a window she hears it from the backend. */
export const moods = new Set<(face: [number, number]) => void>()
/** The first that fits counts, so what's most particular comes first. */
const FACES: [RegExp, number, number][] = [
  [/\bwink/, WINK, 1800], [/\btongue|\bblep/, BLEP, 2200], [/\bfluster/, FLUSTERED, 3000], [/\bembarrass|\bcring|\bwinc/, EMBARRASSED, 2600], [/\bblush|\bshy/, SHY, 3000],
  [/\bcackl|\bmischie|\bevil/, GREMLIN, 2600], [/\bsmirk|\bsmug|\bsly/, SMUG, 3000], [/\bflirt|\bpurr/, FLIRTY, 3000], [/\bpout|\bhuff|\bglar|\bflat|\bpin(s|ned)\b/, POUT, 3000],
  [/\bdroop|\bsad|\bsigh|\bfrown|\bwilt|\blower|\bsniff/, SHY, 3500], [/\bgasp|\bsurpris|\bstartl|\bwiden|\bblink/, SURPRISED, 2200], [/\bexcit|\bsparkl|\blights? up|\bbounc|\bcheer/, STARRY, 3000],
  [/\bsing/, SING, 3000], [/\bhum/, HUM, 3000], [/\bsmil|\bgrin|\blaugh|\bgiggl|\bchuckl|\bbeam|\bhapp|\bears?\b|\btail\b|\bwav|\bnod/, HAPPY, 2600],
]
export function feel(face: number, ms: number) { for (const f of moods) f([face, ms]); backend.feel(face, ms) }
/** Follows an answer as it comes in, and has her do each gesture in it once. */
export function acting() {
  let done = 0
  return (text: string) => {
    const l = [...text.matchAll(/\*([^*\n]+)\*/g)].slice(done)
    done += l.length
    const last = l.at(-1), f = last && FACES.find(([is]) => is.test(last[1].toLowerCase()))
    if (f) feel(f[1], f[2])
  }
}
