// Your own art, kept in the browser (IndexedDB), keyed by album. The music
// files themselves are never written to.
export type ArtSlot = 'cover' | 'figure'

const open = () =>
  new Promise<IDBDatabase>((done, fail) => {
    const req = indexedDB.open('music-player-prototype', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('art')
    req.onsuccess = () => done(req.result)
    req.onerror = () => fail(req.error)
  })

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((done, fail) => {
      const tx = db.transaction('art', mode)
      const req = work(tx.objectStore('art'))
      tx.oncomplete = () => done(req.result)
      tx.onerror = tx.onabort = () => fail(tx.error ?? req.error)
    })
  } finally {
    db.close()
  }
}

export const saveArt = (id: string, slot: ArtSlot, blob: Blob) => run('readwrite', (s) => s.put(blob, `${slot}:${id}`))
export const deleteArt = (id: string, slot: ArtSlot) => run('readwrite', (s) => s.delete(`${slot}:${id}`))

export async function allArt(): Promise<{ id: string; slot: ArtSlot; blob: Blob }[]> {
  const keys = (await run('readonly', (s) => s.getAllKeys())) as string[]
  const blobs = (await run('readonly', (s) => s.getAll())) as Blob[]
  return keys.map((key, i) => {
    const cut = key.indexOf(':')
    return { slot: key.slice(0, cut) as ArtSlot, id: key.slice(cut + 1), blob: blobs[i] }
  })
}
