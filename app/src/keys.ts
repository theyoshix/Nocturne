// Everything a key can do. Each has a key for when Nocturne's in front, and can have another that works in any program.
import { setOptions, setPrefs, store } from './store'

export interface Act { name: string; group: string; /** Its key, unless you've chosen another. */ key: string; run(): void; /** When its key is for this. Otherwise it's left for whatever else wants it. */ when?(): boolean }
export const ACTS: Record<string, Act> = {}
export const keyOf = (id: string) => store.prefs.keys[id] ?? ACTS[id]?.key ?? ''

/** Keys go by where they are on the keyboard, written the way Windows wants them for shortcuts that work everywhere. */
export const combo = (e: KeyboardEvent) => [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super', e.code].filter(Boolean).join('+')
export const alone = (e: KeyboardEvent) => /^(Control|Alt|Shift|Meta|OS)/.test(e.code) || !e.code
const SAY: Record<string, string> = { Super: 'Win', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: '’', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', PageUp: 'Page up', PageDown: 'Page down', Escape: 'Esc' }
// What's printed on the keys, which isn't the same on every keyboard.
let printed: { get(code: string): string | undefined } | undefined
void (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<typeof printed> } }).keyboard?.getLayoutMap().then((m) => (printed = m), () => {})
export const sayKey = (c: string) => SAY[c] ?? (printed?.get(c)?.toUpperCase() || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '))
export const sayKeys = (c: string) => c.split('+').map(sayKey)

/** Does what a key is for. Says whether it was for anything. */
export function pressed(e: KeyboardEvent): boolean {
  const c = combo(e), id = Object.keys(ACTS).find((k) => keyOf(k) === c && ACTS[k].when?.() !== false)
  // The wheel and the voice listen for their own keys, because they can be held.
  if (!id || id === 'wheel' || id === 'talk') return false
  ACTS[id].run()
  return true
}
/** Gives a key to something. Whatever had it before goes without. */
export function assign(id: string, c: string, everywhere: boolean) {
  const now = everywhere ? store.options.keys : Object.fromEntries(Object.keys(ACTS).map((k) => [k, keyOf(k)])), had = c ? Object.keys(now).find((k) => k !== id && now[k] === c) : undefined
  if (everywhere) { const l = { ...now }; if (had) delete l[had]; if (c) l[id] = c; else delete l[id]; void setOptions({ keys: l }) }
  else setPrefs({ keys: { ...store.prefs.keys, ...(had && { [had]: '' }), [id]: c } })
  return had && ACTS[had].name
}
