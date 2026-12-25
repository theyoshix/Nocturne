// Draws an address as a square a phone's camera can read (a QR code). Only what an address needs: bytes, up to 106 of them, with a sixth of it
// spare in case of glare.

/** For each size: how many blocks it's split into, how many bytes each holds, and how many more are there to check them. */
const SIZES = [[1, 16, 10], [1, 28, 16], [1, 44, 26], [2, 32, 18], [2, 43, 24], [4, 27, 16]]
const POW = [1], LOG: number[] = []
for (let i = 0; i < 255; i++) { LOG[POW[i]] = i; POW.push(POW[i] * 2 > 255 ? (POW[i] * 2) ^ 285 : POW[i] * 2) }
const times = (a: number, b: number) => (a && b ? POW[(LOG[a] + LOG[b]) % 255] : 0)

/** The bytes that let a reader put right what it misread. */
function check(data: number[], n: number): number[] {
  let by = [1]
  for (let i = 0; i < n; i++) by = [...by, 0].map((v, j) => v ^ times(by[j - 1] ?? 0, POW[i]))
  const rest = [...data, ...Array<number>(n).fill(0)]
  data.forEach((_, i) => { const k = rest[i]; by.forEach((v, j) => (rest[i + j] ^= times(v, k))) })
  return rest.slice(data.length)
}
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]
/** How hard a pattern is to read: long runs, solid squares, and an uneven share of dark. */
function strain(m: boolean[][]) {
  const n = m.length
  let bad = 0, dark = 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (m[y][x]) dark++; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) bad += 3 }
  for (const at of [(a: number, b: number) => m[a][b], (a: number, b: number) => m[b][a]]) for (let a = 0; a < n; a++) {
    let run = 0, line = ''
    for (let b = 0; b < n; b++) { run = b && at(a, b) === at(a, b - 1) ? run + 1 : 1; if (run === 5) bad += 3; else if (run > 5) bad++; line += at(a, b) ? '1' : '0' }
    bad += 40 * (line.match(/(?=10111010000|00001011101)/g)?.length ?? 0)
  }
  return bad + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10
}

/** Rows of dark (true) and light. `mask` is for tests; the easiest one to read is picked otherwise. */
export function qr(text: string, mask?: number): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)], v = SIZES.findIndex(([b, d]) => b * d - 2 >= bytes.length)
  if (v < 0) throw new Error('too long for a code')
  const [blocks, each, more] = SIZES[v], n = 21 + v * 4
  // How long it is, the bytes, and filler.
  const bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}0000`
  const data = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))
  for (let i = 0; data.length < blocks * each; i++) data.push(i % 2 ? 17 : 236)
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * each, (i + 1) * each)), checks = parts.map((p) => check(p, more))
  const mixed = [parts, checks].flatMap((l) => l[0].flatMap((_, i) => l.map((p) => p[i]))).map((b) => b.toString(2).padStart(8, '0')).join('')

  const m: (boolean | undefined)[][] = Array.from({ length: n }, () => Array(n).fill(undefined))
  const box = (cx: number, cy: number, r: number, light: number[]) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (m[cy + y] && cx + x >= 0 && cx + x < n) m[cy + y][cx + x] = !light.includes(Math.max(Math.abs(x), Math.abs(y))) }
  for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) box(x, y, 4, [2, 4])
  if (v) box(n - 7, n - 7, 2, [1])
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = i % 2 === 0
  /** Which pattern was used, written twice. */
  const label = (k: number) => {
    let r = k
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 1335)
    const w = ((k << 10) | r) ^ 21522, bit = (i: number) => ((w >> i) & 1) === 1
    for (let i = 0; i < 15; i++) { m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = bit(i); m[8][i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i] = bit(i) }
    m[n - 8][8] = true
  }
  label(0)
  // Up and down in strips two wide, from the right, going around what's there.
  const free: [number, number][] = []
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) { if (right === 6) right = 5; for (let i = 0; i < n; i++) for (const x of [right, right - 1]) { const y = up ? n - 1 - i : i; if (m[y][x] === undefined) free.push([x, y]) } }
  const wear = (k: number) => { label(k); free.forEach(([x, y], i) => (m[y][x] = (mixed[i] === '1') !== MASKS[k](x, y))); return m.map((r) => [...r]) as boolean[][] }
  return mask !== undefined ? wear(mask) : MASKS.map((_, k) => wear(k)).reduce((a, b) => (strain(b) < strain(a) ? b : a))
}
