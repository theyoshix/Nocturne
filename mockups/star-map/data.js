// A made-up library. Songs have only what Nocturne knows about real ones: tempo, key, energy, genre, artist, album, plays and when they were last on.
const GENRES = [
  ['Ambient', 72, 14, [120, 170, 255], ['Low Orbit', 'Halden', 'Pale Field', 'Isle of Noon']], ['Classical', 84, 24, [226, 214, 180], ['Orsolya Kamm', 'Vesper Quartet', 'Anton Reyl']], ['Lo-fi', 82, 32, [255, 176, 120], ['Rainy Kiosk', 'Tomo Beats', 'Late Laundry', 'Soft Static', 'Window Seat']],
  ['Jazz', 108, 40, [250, 200, 84], ['Ada Volt Trio', 'Marlow Finch', 'Blue Cellar', 'The Sevens']], ['Folk', 98, 36, [140, 214, 130], ['Marrow & Pine', 'Elsie Thorn', 'Harbor Kin']], ['Hip-hop', 92, 60, [206, 130, 255], ['Kasei Dial', 'Block Eleven', 'Moss Tape', 'Odd Hours']],
  ['Synthwave', 112, 66, [255, 92, 190], ['Rook & Wire', 'Mono Ghost', 'Night Shift', 'Chrome Lagoon', 'Seven Moons', 'Hex Parade']], ['J-pop', 134, 76, [255, 132, 150], ['Yuna Sol', 'Hoshi Club', 'Aoi Lane', 'Paper Comet', 'Miruku Days']], ['Rock', 128, 82, [255, 96, 84], ['Static Saints', 'Copper Weather', 'Glass Riot', 'The Hollow Kings']],
  ['Drum & bass', 172, 88, [80, 236, 190], ['Vanta', 'Loop Theory', 'Quick Silver', 'Nine Volt']],
]
const T1 = ['Paper', 'Static', 'Glass', 'Neon', 'Hollow', 'Midnight', 'Velvet', 'Phantom', 'Chrome', 'Late', 'Electric', 'Silver', 'Distant'], T2 = ['Mirage', 'Transit', 'Lagoon', 'Stairs', 'Engines', 'Arcade', 'Weather', 'Horizon', 'Garden', 'Satellites', 'Theater', 'Signal', 'Harbor', 'Runners', 'Letters', 'Window', 'Rivers']
function paint(a, b, i) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), r = rnd(i * 31 + 7), S = 160; c.width = c.height = S
  const g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, rgb(dark(a, 0.55))); g.addColorStop(1, rgb(dark(b, 0.5))); x.fillStyle = g; x.fillRect(0, 0, S, S)
  if (i % 4 === 0) for (let k = 8; k > 0; k--) { x.fillStyle = rgb(k % 2 ? a : dark(b, 0.25)); x.beginPath(); x.arc(S * (0.3 + r() * 0.05 + (i % 3) * 0.18), S * 0.55, k * 9, 0, TAU); x.fill() }
  if (i % 4 === 1) { x.fillStyle = rgb(light(b, 0.4)); x.beginPath(); x.arc(40 + r() * 80, 50, 26, 0, TAU); x.fill(); for (let k = 0; k < 6; k++) { x.fillStyle = rgb(dark(k % 2 ? a : b, k * 0.1)); x.beginPath(); x.moveTo(0, 76 + k * 14); for (let q = 0; q <= S; q += 20) x.lineTo(q, 76 + k * 14 - r() * 26); x.lineTo(S, S); x.lineTo(0, S); x.fill() } }
  if (i % 4 === 2) for (let k = 0; k < 11; k++) { x.fillStyle = rgb(r() < 0.5 ? a : b, 0.85); const w = 9 + r() * 18, h = 40 + r() * 100; x.fillRect(k * 15, S - h, w, h) }
  if (i % 4 === 3) { x.lineWidth = 7; for (let k = 0; k < 14; k++) { x.strokeStyle = rgb(k % 3 ? a : b, 0.9); x.beginPath(); x.moveTo(-10, k * 16 - 34); x.bezierCurveTo(50, k * 16 + 50, 100, k * 16 - 90, 180, k * 16); x.stroke() } }
  return c
}
/** Around the circle of fifths, a major key beside its relative minor. Neighbors on it go well together. */
const MAJOR = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'D♭', 'A♭', 'E♭', 'B♭', 'F'], MINOR = ['A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'E♭', 'B♭', 'F', 'C', 'G', 'D']
const keyName = (s) => (s.minor ? `${MINOR[s.key]} minor` : `${MAJOR[s.key]} major`)
function library(small) {
  const r = rnd(small ? 91 : 17), bell = () => (r() + r() + r()) / 1.5 - 1, artists = [], albums = [], songs = []
  GENRES.forEach(([genre, bpm, energy, color, names], g) => names.forEach((name) => {
    const A = { name, g, genre, color, albums: [], bpm: bpm + bell() * 12, energy: energy + bell() * 12, i: artists.length }, home = Math.floor(r() * 12), n = small ? 1 + (r() < 0.12) : 1 + Math.floor(r() * 4.4); artists.push(A)
    for (let k = 0; k < n; k++) {
      const a = color.map((v) => clamp(v + bell() * 90, 30, 255)), b = [r() * 255, r() * 220, 90 + r() * 165], al = { title: `${T1[Math.floor(r() * 13)]} ${T2[Math.floor(r() * 17)]}`, A, a, b, songs: [], pic: paint(a, b, albums.length), i: albums.length }
      al.url = al.pic.toDataURL('image/jpeg', 0.85); albums.push(al); A.albums.push(al)
      const m = small ? 1 + (r() < 0.32) + (r() < 0.1) * 3 : 4 + Math.floor(r() * 8)
      for (let q = 0; q < m; q++) {
        const e = clamp(A.energy + bell() * 24, 2, 99), s = { id: songs.length, title: `${T1[Math.floor(r() * 13)]} ${T2[Math.floor(r() * 17)]}`, A, al, g, genre, len: 130 + Math.floor(r() * 200), bpm: Math.round(clamp(A.bpm + bell() * 22 + (e - A.energy) * 0.3, 58, 188)), energy: Math.round(e), key: (home + [0, 0, 1, 11, 2, 7, 4][Math.floor(r() * 7)]) % 12, minor: r() < 0.55, plays: Math.floor(r() ** 3 * 90), ago: Math.floor(r() ** 1.6 * 420), love: r() < 0.09 }
        songs.push(s); al.songs.push(s)
      }
    }
  }))
  return { artists, albums, songs }
}
