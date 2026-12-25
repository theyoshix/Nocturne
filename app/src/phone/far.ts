// The Rust side, as seen from a phone: a few questions over the network. Whatever else the shared code asks for does nothing here.
import type { Backend, RawList, Shelf } from '../backend'

export interface Far { shelf: Shelf; lists: RawList[]; /** The PC's look, as JSON. */ look: string; /** How much of a song makes a play. */ part: number; secs: number }
export const post = (path: string, body: unknown = '') => fetch(path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), keepalive: true })
/** Everything there is to play, or null if this phone isn't paired. */
export async function ask(): Promise<Far | null> { const r = await fetch('/api/shelf'); if (r.status === 401) return null; if (!r.ok) throw r.statusText; return r.json() as Promise<Far> }

export function far(): Backend {
  const does: Record<string, unknown> = {
    real: true, cover: (name: string, size: number) => `/cover/${name}-${size}.jpg`,
    love: (ids: number[], on: boolean) => { for (const id of ids) void post('/api/love', { id, on }).catch(() => {}) },
  }
  return new Proxy(does, { get: (l, k) => (k in l ? l[k as string] : () => {}) }) as unknown as Backend
}
