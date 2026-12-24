// Terminals. Every tile is a slim device made of projected light: a hairline outline with cut corners, one amber emitter at the
// foot, round buttons floating just off the edge. The big one in the middle plays; flick an album into it.
import './term.css'
import '@fontsource/saira-semi-condensed/300.css'
import '@fontsource/saira-semi-condensed/500.css'
import { albums, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, playlists, power, rngBars, shuffled, time, total, verse } from '../shared.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, INK = '#f6ecd9', AMBER = '#ffb347'
/** The outline: cut corners, a step in the top edge and a bite out of each side. */
const outline = (w, h, c, o = 0) => { const k = c * 0.55, a = h * 0.6, b = h * 0.78, L = [[c, o], [w * 0.56, o], [w * 0.56 + k, o + k], [w - c - k, o + k], [w - o, c + k], [w - o, a], [w - o - k, a + k], [w - o - k, b], [w - o, b + k], [w - o, h - c], [w - c, h - o], [c, h - o], [o, h - c], [o, c]]; return `M${L.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z` }
const edge = (id, w, h, c, lit) => `<symbol id="${id}" viewBox="0 0 ${w} ${h}" overflow="visible"><path d="${outline(w, h, c)}" fill="url(#${lit ? 'body' : 'air'})" stroke="url(#${lit ? 'rim' : 'cold'})" stroke-width="${lit ? 1.3 : 0.9}"/><path d="${outline(w, h, c * 0.8, c * 0.32)}" fill="none" stroke="${INK}" stroke-opacity="${lit ? 0.22 : 0.12}" stroke-width=".7"/>
  <path d="M0 ${c * 2.4}V${c}L${c} 0H${c * 3}M${w} ${h - c * 2.2}V${h - c}L${w - c} ${h}M0 ${h - c * 2.2}V${h - c}L${c} ${h}" fill="none" stroke="#fff" stroke-width="${lit ? 2 : 1.3}"/>
  ${lit ? '' : '<!--'}<ellipse cx="${w / 2}" cy="${h}" rx="${w * 0.46}" ry="${c * 1.5}" fill="url(#pool)"/><rect x="${w / 2 - c * 1.3}" y="${h - c * 0.62}" width="${c * 2.6}" height="${c * 0.8}" fill="${AMBER}"/><rect x="${w / 2 - c * 0.8}" y="${h - c * 0.42}" width="${c * 1.6}" height="${c * 0.4}" fill="#fff6e0"/>${lit ? '' : `--><path d="M${w / 2 - c} ${h - 3}h${c * 2}" stroke="${INK}" stroke-opacity=".6" stroke-width="1.5"/>`}</symbol>`
/** A line drawing for each section, in a circle. */
const ring = (r) => `<circle cx="20" cy="20" r="${r}"/>`, poly = (n, r, t = -90) => `<path d="M${Array.from({ length: n }, (_, i) => { const a = (t + (i * 360) / n) * Math.PI / 180; return `${(20 + Math.cos(a) * r).toFixed(1)} ${(20 + Math.sin(a) * r).toFixed(1)}` }).join('L')}Z"/>`
const MARK = {
  All: '<path d="M12 12h6v6h-6zM22 12h6v6h-6zM12 22h6v6h-6zM22 22h6v6h-6z"/>', Ambient: ring(3) + ring(7) + ring(11), Classical: '<path d="M10 14h20M10 17h20M10 20h20M10 23h20M10 26h20"/><circle cx="17" cy="21.5" r="3" fill="currentColor"/>', Electronic: '<path d="M9 24v-8h6v8h6v-8h6v8h4"/>', Indie: poly(3, 11) + poly(3, 5),
  Jazz: '<circle cx="16" cy="18" r="6.5"/><circle cx="24" cy="18" r="6.5"/><circle cx="20" cy="24" r="6.5"/>', Synthwave: '<path d="M10 22a10 10 0 0 1 20 0zM10 25h20M12.500 28h15"/>', Techno: poly(6, 11) + '<path d="M20 9v22M10.500 14.500l19 11M10.500 25.500l19-11"/>', 'High-res': poly(4, 11) + poly(4, 6), Forgotten: ring(10) + '<path d="M20 13v7l5 4"/>',
}
const mark = (n, i = 0) => `<svg class="mk" viewBox="0 0 40 40">${ring(18.5)}${MARK[n] ?? poly(5 + (i % 4), 11) + poly(5 + (i % 4), 6, 90)}</svg>`

export default async function term(root) {
  await fillShelf()
  const lists = playlists(), seen = new Set()
  player.queue = shuffled(albums, 5).filter((a) => !seen.has(a.genre) && seen.add(a.genre)).concat(shuffled(albums, 11)).slice(0, 26).map((a, i) => a.tracks[i % a.tracks.length])
  player.i = 0; player.t = 61; player.on = true
  root.innerHTML = `<div class="room"></div><svg class="defs" aria-hidden="true"><defs><linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="${INK}" stop-opacity=".55"/><stop offset=".7" stop-color="${INK}" stop-opacity=".5"/><stop offset="1" stop-color="${AMBER}"/></linearGradient><linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe0e6" stop-opacity=".05"/><stop offset=".7" stop-color="#0b0e10" stop-opacity=".22"/><stop offset="1" stop-color="${AMBER}" stop-opacity=".17"/></linearGradient><linearGradient id="cold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".3" stop-color="${INK}" stop-opacity=".4"/><stop offset="1" stop-color="${INK}" stop-opacity=".6"/></linearGradient><filter id="light" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1"><feColorMatrix values="1.08 0 0 0 .02  0 1.08 0 0 .02  0 0 1.08 0 .02  .55 .95 .4 0 -.06"/></filter><linearGradient id="air" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6f2f4" stop-opacity=".09"/><stop offset=".5" stop-color="#e6f2f4" stop-opacity=".015"/><stop offset="1" stop-color="#e6f2f4" stop-opacity=".05"/></linearGradient><radialGradient id="pool"><stop offset="0" stop-color="${AMBER}" stop-opacity=".75"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient></defs><g class="shapes"></g></svg>
    <header><input type="search" placeholder="Search" aria-label="Search your music"><p class="count" aria-live="polite"></p><button class="rd up" aria-label="Scroll up"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button><button class="rd down" aria-label="Scroll down"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></header>
    <div class="space"><div class="side l"></div><div class="side r"></div><section class="dev" aria-label="Player"><svg class="edge"><use href="#dev"/></svg><div class="pic"></div><div class="pane" hidden></div><div class="head"><h1></h1><p></p></div><p class="line"></p><canvas class="wv"></canvas><input class="seek" type="range" min="0" max="1000" aria-label="Position"><div class="t"><time></time><time></time></div><div class="cells"><canvas></canvas><canvas></canvas><p class="fmt"></p></div>
      <div class="ctl"><button class="rd pp"></button><button class="rd" aria-label="Previous">${icon.prev}</button><button class="rd" aria-label="Next">${icon.next}</button><i></i><button class="rd md" data-m="queue" aria-label="Up next"><svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h9"/></svg></button><button class="rd md" data-m="words" aria-label="Lyrics"><svg viewBox="0 0 24 24"><path d="M5 6h14v10h-7l-4 3v-3H5z"/></svg></button><button class="rd md" data-m="album" aria-label="This album"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/></svg></button></div><div class="chips" aria-label="Next songs"></div></section></div>
    <div class="secs"></div><p class="none">Nothing matches that search.</p>`
  const $ = (q) => root.querySelector(q), space = $('.space'), dev = $('.dev'), pane = $('.pane'), find = $('header input'), pic = $('.pic'), seek = $('.seek'), pp = $('.pp'), h1 = $('h1'), chips = $('.chips'), [spec, scope] = root.querySelectorAll('.cells canvas')
  let G = null, list = albums, at = 0, mode = null, shown = null

  // ---- albums, each on its own small terminal
  for (const a of albums) {
    const w = rngBars(a.tracks[0].seed, 26), b = (a.b = el(`<div class="tile"><svg class="edge"><use class="c" href="#slab"/><use class="h" href="#hot"/></svg><img class="art" alt="" draggable="false" src="${a.coverUrl}"><div class="tx"><b>${a.title}</b><span>${a.artist}</span></div><div class="sp">${mark(a.genre)}<svg class="wf" viewBox="0 0 104 24" preserveAspectRatio="none"><path d="${w.map((v, i) => `M${i * 4 + 2} ${(12 - v * 11).toFixed(1)}V${(12 + v * 11).toFixed(1)}`).join('')}"/></svg></div><button class="pick" aria-label="${a.title}, ${a.artist}"></button><button class="rd go" aria-label="Play ${a.title}">${icon.play}</button><button class="rd add" aria-label="Play ${a.title} next">${icon.add}</button></div>`))
    b.querySelector('.pick').onclick = (e) => { if (!e.detail) show(a) }; b.querySelector('.go').onclick = () => send(a); b.querySelector('.add').onclick = () => next(a)
  }
  const sections = [{ name: 'All', test: () => true }, { name: 'High-res', test: (a) => a.hires }, { name: 'Forgotten', test: (a) => a.daysAgo > 270 }, ...genres.map((g) => ({ name: g, test: (a) => a.genre === g })), ...lists.map((l) => ({ name: l.name, test: (a) => l.tracks.some((t) => t.album === a) }))]
  let filter = sections[0]
  $('.secs').append(...sections.map((f, i) => { f.b = el(`<button>${mark(f.name, i)}<span>${f.name}</span></button>`); f.b.onclick = () => { filter = f; find.value = ''; sift() }; return f.b }))
  function sift() {
    const q = find.value.trim().toLowerCase(), hit = (s) => s.toLowerCase().includes(q)
    list = albums.filter((a) => filter.test(a) && (!q || hit(a.title) || hit(a.artist) || a.tracks.some((t) => hit(t.title)))).sort((a, b) => a.daysAgo - b.daysAgo)
    for (const f of sections) f.b.ariaCurrent = f === filter; root.classList.toggle('empty', !list.length); at = 0; place()
  }

  // ---- layout
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, small = W < 640, top = 60, foot = 84, gut = small ? 50 : 66, dw = small ? W - gut * 2 - 6 : clamp(W * 0.27, 262, 420), dh = small ? 420 : H - top - foot - 14, sideW = small ? W - 24 : (W - dw) / 2 - gut - 22, area = small ? H - top - foot - dh - 16 : dh
    const cols = small ? 3 : Math.max(1, Math.round((sideW + 12) / 124)), w = (sideW - (cols - 1) * 12) / cols, rows = Math.max(1, Math.round(area / Math.max(w * 2.05, small ? 0 : 246))), h = Math.min(area / rows - 12, w * 2.6)
    G = { W, H, small, top, foot, dw, dh, cols, rows, w, h, pitch: (area + 12) / rows, per: cols * (small ? 1 : 2) }
    $('.shapes').innerHTML = edge('slab', w, h, 9) + edge('hot', w, h, 9, true) + edge('dev', dw, dh, 20, true); const st = root.style; for (const [k, v] of Object.entries({ w, h, dw, dh, gut, sideW, area, out: small ? 0 : (dw / 2 + gut) * sideW * 0.2 / 1500 + 4 })) st.setProperty(`--${k}`, `${v.toFixed(1)}px`)
    dev.style.left = `${(W - dw) / 2}px`; dev.style.top = `${top}px`; const [l, r] = [$('.side.l'), $('.side.r')]; l.style.left = '14px'; l.style.top = r.style.top = `${small ? top + dh + 16 : top}px`; r.style.left = small ? '12px' : `${W - 14 - sideW}px`
    root.classList.toggle('small', small); place(); fit(); again()
  }
  function place() {
    if (!G) return; const lines = Math.ceil(list.length / G.per), max = Math.max(0, lines - G.rows); at = clamp(at, 0, max); const drop = (Math.max(0, G.rows - Math.max(1, lines)) * G.pitch) / 2, pos = new Map(list.map((a, i) => [a, i]))
    for (const a of albums) {
      const i = pos.get(a), row = i === undefined ? null : Math.floor(i / G.per) - at, c = i === undefined ? 0 : i % G.per, on = row !== null && row >= 0 && row < G.rows, left = !G.small && c < G.cols, col = left ? c : c - (G.small ? 0 : G.cols), b = a.b, host = left ? $('.side.l') : $('.side.r')
      if (i !== undefined && b.parentNode !== host) { b.style.transition = 'none'; host.append(b); b.offsetWidth; b.style.transition = '' }
      if (row !== null) b.style.transform = `translate3d(${(col * (G.w + 12)).toFixed(1)}px,${(row * G.pitch + drop).toFixed(1)}px,${on ? 0 : -160}px)`; b.classList.toggle('off', !on)
    }
    $('.count').textContent = list.length ? `${at * G.per + 1} to ${Math.min(list.length, (at + G.rows) * G.per)} of ${list.length}` : ''; $('.up').disabled = at === 0; $('.down').disabled = at >= max
  }
  const step = (by) => { at += by; place() }
  $('.up').onclick = () => step(-G.rows); $('.down').onclick = () => step(G.rows); let wheel = 0
  root.addEventListener('wheel', (e) => { const s = e.target.closest('.secs'); if (s) { s.scrollLeft += e.deltaY || e.deltaX; return } if (e.target.closest('.pane') || Math.abs((wheel += e.deltaY)) < 60) return; step(Math.sign(wheel)); wheel = 0 }, { passive: true })
  find.oninput = () => { filter = sections[0]; sift() }

  // ---- the big one
  let was, said, bars = []
  const fit = () => { h1.style.fontSize = ''; const s = parseFloat(getComputedStyle(h1).fontSize); if (h1.scrollWidth > h1.clientWidth) h1.style.fontSize = `${Math.max(20, (s * h1.clientWidth) / h1.scrollWidth)}px` }
  const picture = (a) => { if (pic.lastChild?.src === a.coverUrl) return; const n = el(`<img alt="" draggable="false" src="${a.coverUrl}">`), old = [...pic.children]; pic.append(n); if (power.lite || !old.length) { old.forEach((o) => o.remove()); return } n.animate([{ clipPath: 'inset(100% 0 0 0)', filter: 'brightness(2.2)' }, { clipPath: 'inset(0)', filter: 'brightness(1)' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => old.forEach((o) => o.remove())) }
  const row = (t, i, go, who) => { const r = el(`<button class="tr"><b>${t.title}${who ? `<i>${t.artist}</i>` : ''}</b><time>${time(t.duration)}</time></button>`); r.onclick = go; r.classList.toggle('live', t === player.track); return r }
  function fill() {
    const a = shown ?? was.album; dev.classList.toggle('open', !!mode); pane.hidden = !mode; picture(mode === 'album' ? a : was.album); for (const b of root.querySelectorAll('.md')) b.ariaPressed = b.dataset.m === mode
    if (mode === 'album') { const box = el(`<div><h2>${a.title}</h2><p>${a.artist}, ${a.year}, ${a.format}</p><div class="do"><button>${icon.play}Play</button><button>${icon.add}<span>Play next</span></button><button>${icon.close}Close</button></div></div>`), [p, q, x] = box.querySelectorAll('button'); p.onclick = () => { turn(null); player.play(a.tracks) }; q.onclick = () => { next(a); q.lastChild.textContent = 'Added' }; x.onclick = () => turn(null); pane.replaceChildren(box, ...a.tracks.map((t, i) => row(t, i, () => player.play(a.tracks, i)))) }
    if (mode === 'queue') { const rest = player.queue.slice(player.i + 1); pane.replaceChildren(el(`<div><h2>Up next</h2><p>${rest.length ? `${rest.length} tracks, ${long(total(rest))}` : 'Nothing queued'}</p></div>`), ...rest.map((t, i) => row(t, i, () => player.play(player.queue, player.i + 1 + i), true))) }
    if (mode === 'words') pane.replaceChildren(el(`<div class="words">${verse(was).map((w) => `<p>${w}</p>`).join('')}</div>`)); said = null
  }
  const turn = (m, a = null) => { mode = m; shown = a; if (!a) root.querySelector('.tile.sel')?.classList.remove('sel'); fill(); tell(); pane.scrollTop = 0 }
  const show = (a) => { turn('album', a); root.querySelectorAll('.tile.sel').forEach((n) => n.classList.remove('sel')); a.b.classList.add('sel') }
  for (const b of root.querySelectorAll('.md')) b.onclick = () => turn(mode === b.dataset.m && !shown ? null : b.dataset.m)
  const next = (a) => { player.queue.splice(player.i + 1, 0, ...a.tracks); if (mode === 'queue') fill(); chip(); tell(); flash() }
  const flash = () => { if (!power.lite) chips.animate([{ filter: 'brightness(2.6)' }, { filter: 'brightness(1)' }], 600) }
  /** An album is thrown across into the player. */
  function send(a, from = a.b.querySelector('.art').getBoundingClientRect()) {
    const to = pic.getBoundingClientRect(), o = root.getBoundingClientRect(); turn(null); player.play(a.tracks); if (power.lite) return
    const g = el(`<img class="fly" alt="" src="${a.coverUrl}">`), box = (r) => ({ left: `${r.x - o.x}px`, top: `${r.y - o.y}px`, width: `${r.width}px`, height: `${r.height}px` }); root.append(g); g.animate([{ ...box(from), opacity: 1 }, { ...box(to), opacity: 0.2 }], { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.then(() => g.remove())
  }
  let sig = ''
  function chip() { const n = player.queue.slice(player.i + 1).filter((t, i, q) => !i || t.album !== q[i - 1].album).slice(0, G?.small ? 4 : 6), s = n.map((t) => t.album.title + t.title).join(); if (s === sig) return; sig = s; chips.replaceChildren(...n.map((t, i) => { const b = el(`<button style="--i:${i}" aria-label="Play ${t.title}, ${t.artist}"><img alt="" draggable="false" src="${t.album.coverUrl}"><span><b>${t.title}</b>${t.artist}</span></button>`); b.onclick = () => player.play(player.queue, player.queue.indexOf(t, player.i + 1)); return b })) }
  const tell = () => {
    const t = player.track; if (!t) return
    if (t !== was) { was = t; bars = rngBars(t.seed, 90); h1.textContent = t.title; $('.head p').textContent = `${t.artist}, ${t.album.title}`; $('.fmt').innerHTML = `<b>${t.album.format.replace(/^\w+ /, '')}</b>${t.album.format.split(' ')[0]}`; for (const a of albums) a.b.classList.toggle('live', a === t.album); fit(); fill(); chip() }
    const v = verse(t), n = Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length)); if (said !== v[n]) { said = v[n]; $('.line').textContent = said; const p = pane.querySelectorAll('.words p'); p.forEach((q, i) => q.classList.toggle('on', i === n)); if (p[n]) pane.scrollTo({ top: p[n].offsetTop - pane.clientHeight * 0.4, behavior: power.lite ? 'auto' : 'smooth' }) }
    const [a, b] = root.querySelectorAll('.t time'); a.textContent = time(player.t); b.textContent = time(t.duration); if (document.activeElement !== seek) seek.value = (player.t / t.duration) * 1000; seek.ariaValueText = `${time(player.t)} of ${time(t.duration)}`
    const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } again()
  }
  seek.oninput = () => player.seek(seek.value / 1000); pp.onclick = () => player.toggle(); { const [, p, n] = root.querySelectorAll('.ctl button'); p.onclick = () => player.go(-1); n.onclick = () => player.go(1) }

  // ---- pick one up and throw it
  let hold = null
  root.addEventListener('pointerdown', (e) => { const n = e.target.closest('.pick'); if (e.button || !n) return; e.preventDefault(); hold = { a: albums.find((a) => a.b === n.parentNode), x: e.clientX, y: e.clientY } })
  addEventListener('pointermove', (e) => {
    if (!hold) return; if (!hold.g) { if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < 8) return; hold.g = el(`<img class="fly held" alt="" src="${hold.a.coverUrl}">`); root.append(hold.g); root.classList.add('drag') }
    const o = root.getBoundingClientRect(), d = dev.getBoundingClientRect(); Object.assign(hold.g.style, { left: `${e.clientX - o.x - 60}px`, top: `${e.clientY - o.y - 60}px` }); const inX = e.clientX > d.left - 20 && e.clientX < d.right + 60; hold.over = !inX || e.clientY > d.bottom ? null : e.clientX > d.right - 14 ? 'queue' : 'play'; dev.dataset.over = hold.over ?? ''
  })
  const drop = (e) => { if (!hold) return; const h = hold, r = h.g?.getBoundingClientRect(); hold = null; h.g?.remove(); root.classList.remove('drag'); dev.dataset.over = ''; if (e.type !== 'pointerup') return; if (!h.g) show(h.a); else if (h.over === 'play') send(h.a, r); else if (h.over === 'queue') next(h.a) }
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop)
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (mode) turn(null); else if (find.value) { find.value = ''; sift() } else find.blur(); return }
    if (e.target.matches('input') || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === '/') { e.preventDefault(); find.focus() } else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); player.toggle() } else if (e.key === 'ArrowRight') player.go(1); else if (e.key === 'ArrowLeft') player.go(-1); else if (e.key === 'ArrowDown') step(1); else if (e.key === 'ArrowUp') step(-1)
  })

  // ---- what moves: a slight turn with the pointer, and the meters
  let look = [0, 0], eye = [0, 0]
  root.addEventListener('pointermove', (e) => { look = [(e.clientX / G.W - 0.5) * 4, -(e.clientY / G.H - 0.5) * 3] }); root.addEventListener('pointerleave', () => { look = [0, 0] })
  function draw(t) {
    if (!G || !was) return; const lv = levels(48, t), f = player.t / was.duration
    eye = eye.map((v, i) => (power.lite ? 0 : mix(v, look[i], 0.08))); space.style.transform = `rotateX(${eye[1].toFixed(2)}deg) rotateY(${eye[0].toFixed(2)}deg)`; $('.room').style.translate = `${(-eye[0] * 3).toFixed(1)}px ${(eye[1] * 3).toFixed(1)}px`
    { const [c, w, h] = fitted($('.wv')), n = bars.length, m = h / 2, s = w / n; for (let i = 0; i < n; i++) { const x = (i + 0.5) * s, done = i / n < f, v = Math.max(1.5, bars[i] * m * 0.92 * (done || !player.on ? 1 : 0.86 + lv[i % 48] * 0.14)); c.globalAlpha = done ? 1 : 0.42; c.fillStyle = done ? AMBER : INK; c.fillRect(x - 0.8, m - v, 1.6, v * 2) } c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(f * w - 1, 0, 2, h); c.beginPath(); c.moveTo(f * w - 5, 0); c.lineTo(f * w + 5, 0); c.lineTo(f * w, 6); c.fill() }
    { const [c, w, h] = fitted(spec), n = 24; c.fillStyle = INK; for (let i = 0; i < n; i++) { const v = lv[i * 2] * (h - 4); c.globalAlpha = 0.85; c.fillRect((i / n) * w, h - v, w / n - 2, v); c.globalAlpha = 0.2; c.fillRect((i / n) * w, 0, w / n - 2, h) } }
    { const [c, w, h] = fitted(scope), r = h / 2 - 2; c.translate(w / 2, h / 2); c.strokeStyle = INK; c.lineWidth = 1; for (const k of [1, 0.6]) { c.globalAlpha = 0.45; c.beginPath(); c.arc(0, 0, r * k, 0, 7); c.stroke() } c.globalAlpha = 1; c.strokeStyle = AMBER; c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, q = r * (0.42 + lv[i % 48] * 0.5 * Math.abs(Math.sin(i * 0.7 + t))); c.lineTo(Math.cos(a) * q, Math.sin(a) * q) } c.stroke() }
  }
  let due = false
  function again() { if (power.lite && !due) { due = true; requestAnimationFrame(() => { due = false; draw(performance.now() / 1000) }) } }
  await document.fonts.ready; layout(); sift(); player.subs.add(tell); tell(); new ResizeObserver(layout).observe(root); everyFrame(draw)
}
