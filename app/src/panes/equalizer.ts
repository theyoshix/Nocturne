// The equalizer in a pane. It's the same one as in settings.
import { equalizer } from '../eqedit'
import type { View } from './view'

export function eqPane(b: HTMLElement): View {
  const { box, draw } = equalizer()
  b.append(box)
  return { size: draw, skin: draw }
}
