// Tablet, browser: three trays are sunk into the glass above the songs. Genres, artists and albums narrow each other
// and the list, all in one view, with bars showing how much music each one holds.
import { albums, block, el, genres, keys, library, playing, songTable, strip, pose, tools } from './depth.js'
import './browser.css'

export default async function (root) {
  const lib = await library(), { world, face } = block(root, 'loft', 130), pick = { genre: '', artist: '', album: '' }
  const trays = el('<div class="trays"></div>'), tray = ['Genres', 'Artists', 'Albums'].map((n, i) => { const t = el(`<section class="tray" data-i="${i}" aria-label="${n}"><h2>${n}</h2><div class="lot"></div></section>`); trays.append(t); return t.lastChild }); world.insertBefore(trays, face)
  const bar = tools(lib), clear = el('<button class="clear">Show everything</button>'), low = el('<div class="low"></div>'); bar.querySelector('select').replaceWith(clear); low.append(bar, songTable(lib, { h: 38, pick: (w) => (w > 1100 ? ['title', 'artist', 'album', 'genre', 'year', 'bpm', 'plays', 'length'] : w > 640 ? ['title', 'artist', 'album', 'year', 'length'] : w > 480 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) })); face.append(low, strip())
  const count = (l) => l.reduce((s, a) => s + a.tracks.length, 0), ok = (a, skip) => (skip === 'genre' || !pick.genre || a.genre === pick.genre) && (skip === 'artist' || !pick.artist || a.artist === pick.artist)
  const set = (k, v) => { pick[k] = pick[k] === v ? '' : v; if (k !== 'album') pick.album = ''; if (k === 'genre' && pick.artist && !albums.some((a) => ok(a))) pick.artist = ''; sync() }
  const bars = (box, k, names, pool) => { const n = names.map((x) => count(pool.filter((a) => a[k] === x))), most = Math.max(...n); const y = box.scrollTop; box.replaceChildren(...names.map((x, i) => { const b = el(`<button class="line5" aria-pressed="${pick[k] === x}" style="--n:${n[i] / most}"><b>${x}</b><span>${n[i]}</span></button>`); b.onclick = () => set(k, x); return b })); box.scrollTop = y }
  const sync = () => {
    bars(tray[0], 'genre', genres, albums); const pool = albums.filter((a) => ok(a, 'artist')); bars(tray[1], 'artist', [...new Set(pool.map((a) => a.artist))].sort(), pool)
    tray[2].replaceChildren(...albums.filter((a) => ok(a)).map((a) => { const b = el(`<button class="alb5" aria-pressed="${pick.album === a.id}" title="${a.title}, ${a.artist}, ${a.year}"><img alt="" src="${a.coverUrl}"><b>${a.title}</b></button>`); b.onclick = () => set('album', a.id); return b }))
    lib.tests.clear(); if (pick.genre || pick.artist) lib.tests.set('who', (t) => ok(t.album)); if (pick.album) lib.tests.set('album', (t) => t.album.id === pick.album); clear.hidden = !lib.tests.size; lib.build()
  }
  clear.onclick = () => { pick.genre = pick.artist = pick.album = ''; sync() }; sync(); playing(root); pose(world, 2, root.clientWidth < 600 ? -2 : -5); keys(root)
}
