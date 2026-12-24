// Glass stack: genres, artists, albums and songs are four panes standing one behind another. Going narrower brings the
// next pane through to you; the ones you came from stay visible behind it, and you can step back to any of them.
import { albums, buttons, el, genres, keys, library, player, playing, room, songTable, tilt, tools, wave } from './depth.js'
import './panes.css'

const P = 1400, GAP = 190
export default async function (root) {
  const lib = await library(), pick = { genre: '', artist: '', album: '' }, KS = ['genre', 'artist', 'album', 'songs'], names = ['Genres', 'Artists', 'Albums', 'Songs']
  root.append(el(`<div class="d3"><div class="world">${names.map((n, i) => `<section class="pane3 glass" data-i="${i}" aria-label="${n}"><header><h2>${n}</h2><span class="which"></span><button class="clear" hidden>Clear</button></header><div class="fill"></div><button class="step" aria-label="Back to ${n}"></button></section>`).join('')}
    <footer class="play3 glass"><img data-n="cover" alt=""><div class="txt"><b data-n="title"></b><span data-n="by"></span></div>${buttons}<div class="wave3"></div><p><span data-n="time"></span> of <span data-n="long"></span></p></footer></div></div>`))
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], world = $('.world'), pane = $$('.pane3'), fill = pane.map((p) => p.querySelector('.fill')); $('.d3').prepend(room('hall')); $('.wave3').replaceWith(wave())
  let at = 3, H = 0, strip = 54
  const fits = (a, skip) => (skip === 'genre' || !pick.genre || a.genre === pick.genre) && (skip === 'artist' || !pick.artist || a.artist === pick.artist)
  const bar = tools(lib); bar.querySelector('select').remove(); fill[3].append(bar, songTable(lib, { h: 40, pick: (w) => (w > 860 ? ['title', 'artist', 'album', 'genre', 'year', 'bpm', 'length'] : w > 620 ? ['title', 'artist', 'album', 'year', 'length'] : w > 480 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) }))

  const stand = () => {
    pane.forEach((p, i) => { const d = at - i, k = P / (P + GAP * Math.max(0, d)), y = (-H / 2 - strip * d) / k + H / 2; p.classList.toggle('past', d > 0); p.classList.toggle('ahead', d < 0); p.style.transform = d < 0 ? 'translate3d(0,60px,520px)' : `translate3d(0,${y.toFixed(1)}px,${-GAP * d}px)`; p.querySelector('.step').hidden = d <= 0; p.inert = d < 0; for (const c of [fill[i], p.querySelector('.clear')]) c.inert = d !== 0 })
  }
  const go = (i) => { at = i; stand(); if (i === 3) root.querySelector('.body').focus({ preventScroll: true }); else pane[i].querySelector('.opt3[aria-pressed=true]')?.focus({ preventScroll: true }) }
  const count = (l) => l.reduce((s, a) => s + a.tracks.length, 0)
  const choose = (k, v) => { pick[k] = v; const i = KS.indexOf(k); for (const n of KS.slice(i + 1, 3)) pick[n] = ''; sync(); go(k === 'album' ? 3 : i + 1) }
  const draw = () => {
    const opt = (k, v, html) => { const b = el(`<button class="opt3" aria-pressed="${pick[k] === v}">${html}</button>`); b.onclick = () => choose(k, v); return b }, stack = (l) => `<span class="fan3">${l.slice(0, 4).map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}</span>`
    fill[0].replaceChildren(...['', ...genres].map((g) => { const l = albums.filter((a) => !g || a.genre === g); return opt('genre', g, `${stack(l)}<b>${g || 'All genres'}</b><span>${count(l)} songs</span>`) }))
    const pool = albums.filter((a) => fits(a, 'artist')); fill[1].replaceChildren(...['', ...[...new Set(pool.map((a) => a.artist))].sort()].map((n) => { const l = pool.filter((a) => !n || a.artist === n); return opt('artist', n, `${stack(l)}<b>${n || 'All artists'}</b><span>${l.length} ${l.length === 1 ? 'album' : 'albums'}, ${count(l)} songs</span>`) }))
    const al = albums.filter((a) => fits(a)); fill[2].replaceChildren(opt('album', '', `<em>All ${al.length}</em><b>All albums</b><span>${count(al)} songs</span>`), ...al.map((a) => opt('album', a.id, `<img alt="" src="${a.coverUrl}"><b>${a.title}</b><span>${a.artist}, ${a.year}</span>`)))
  }
  const sync = () => {
    draw(); lib.tests.clear(); if (pick.genre || pick.artist) lib.tests.set('who', (t) => fits(t.album)); if (pick.album) lib.tests.set('album', (t) => t.album.id === pick.album); lib.build()
    const said = [pick.genre || 'All', pick.artist || 'All', albums.find((a) => a.id === pick.album)?.title ?? 'All', [albums.find((a) => a.id === pick.album)?.title ?? pick.artist, !pick.artist && !pick.album && pick.genre].filter(Boolean)[0] ?? 'Everything']
    pane.forEach((p, i) => { p.querySelector('.which').textContent = said[i]; const c = p.querySelector('.clear'); c.hidden = i === 3 ? !(pick.genre || pick.artist || pick.album) : !pick[KS[i]]; c.textContent = i === 3 ? 'Show everything' : 'Clear' })
  }
  pane.forEach((p, i) => { p.querySelector('.step').onclick = () => go(i); p.querySelector('.clear').onclick = () => { if (i === 3) pick.genre = pick.artist = pick.album = ''; else for (const n of KS.slice(i, 3)) pick[n] = ''; sync() } })
  const layout = () => {
    const w = root.clientWidth, h = root.clientHeight, sm = w < 600, W = Math.min(w - (sm ? 24 : 90), 1240); strip = sm ? 44 : 54; H = h - strip * 3 - (sm ? 186 : 172); root.classList.toggle('sm', sm); world.style.cssText += `;left:${(w - W) / 2}px;top:${strip * 3 + 22}px;width:${W}px;height:${H}px`; stand()
  }
  sync(); layout(); new ResizeObserver(layout).observe(root); tilt(root, world, { rx: 1, ry: -2, up: 1.2, by: 6 }); playing(root)
  keys(root, (e) => { if (e.key === 'ArrowLeft' && at > 0) go(at - 1); else if (e.key === 'ArrowRight' && at < 3) go(at + 1); else if (e.key === 'Escape' && at < 3) go(3); else return false; return true })
}
