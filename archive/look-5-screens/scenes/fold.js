// Covers edge to edge. Opening one folds its whole row around it.
import { hueOf } from '/src/lib/palette.ts'
import { albums, by, el, everyFrame, fillShelf, fitted, genres, icon, levels, long, player, seekWave, time, total, transport } from '../shared.js'

const SORTS = {
  Colour: (a, b) => hueOf(a.palette) - hueOf(b.palette),
  'Most played': (a, b) => b.plays - a.plays,
  Newest: (a, b) => b.year - a.year,
  Artist: (a, b) => a.artist.localeCompare(b.artist) || a.year - b.year,
}

export default async (root) => {
  await fillShelf()
  let sort = 'Colour', genre = '', size = 150, open = [], hover = null, shown = []
  root.innerHTML = `
    <header class="top"><input type="search" placeholder="Search ${albums.length} albums" aria-label="Search">
      <div class="gen">${['', ...genres].map((g) => `<button data-g="${g}">${g || 'Everything'}</button>`).join('')}</div>
      <label>Sort <select>${Object.keys(SORTS).map((s) => `<option>${s}</option>`).join('')}</select></label>
      <label>Size <input type="range" min="84" max="280" value="${size}"></label></header>
    <section class="wall"><div class="inner"></div><p class="none" hidden>No albums match that.</p></section>
    <footer class="deck"><div class="line"><div class="who"><b></b><span></span></div><div class="next"></div></div></footer>`
  const $ = (s) => root.querySelector(s)
  const wall = $('.wall'), inner = $('.inner'), deck = $('.deck')
  deck.prepend(seekWave()); $('.line').prepend(transport())

  const tiles = new Map(albums.map((a) => {
    const t = el(`<article class="t" data-id="${a.id}"><img alt="" draggable="false" src="${a.coverUrl}"><button class="hit" aria-label="Open ${a.title} by ${a.artist}"><b>${a.title}</b><span>${a.artist}</span></button></article>`)
    t.style.setProperty('--c', a.palette[0]); t.style.setProperty('--d', a.palette[1])
    inner.append(t)
    return [a.id, t]
  }))
  const meter = el('<canvas class="meter"></canvas>')

  // ---- where everything goes
  const layout = (settle) => {
    const W = wall.clientWidth, H = wall.clientHeight, n = shown.length
    if (!n) { inner.style.height = 0; return }
    // Few enough to fit? Make them bigger until they fill the wall.
    let cols = Math.max(1, Math.round(W / size))
    while (cols > 1 && Math.ceil(n / (cols - 1)) * (W / (cols - 1)) <= H) cols--
    root.classList.toggle('few', W / cols > 200)
    const rows = Math.ceil(n / cols), base = Math.floor(n / rows), extra = n % rows
    let y = 0, k = 0, goal = null
    for (let r = 0; r < rows; r++) {
      const row = shown.slice(k, (k += base + (r < extra ? 1 : 0)))
      const big = row.find((a) => a.id === open.at(-1)), strip = row.filter((a) => a !== big && open.includes(a.id))
      const has = big || strip.length
      const h = has ? Math.min(Math.max(330, H * 0.68), 500, Math.max(330, H)) : Math.min(Math.max(W / row.length, rows * (W / cols) < H ? H / rows : 0), H)
      const wide = big ? (W < 760 ? W : Math.min(W * 0.8, Math.max(W * 0.64, h + 430))) : 0
      const sw = W < 760 ? 0 : 132
      const rest = row.filter((a) => a !== big && !strip.includes(a))
      const room = Math.max(0, W - wide - strip.length * sw), pull = has && hover && rest.some((a) => a.id === hover) ? 4 : 0
      let x = 0
      for (const a of row) {
        const w = a === big ? wide : strip.includes(a) ? sw : (room * (a.id === hover && pull ? 1 + pull : 1)) / (rest.length + pull)
        const t = tiles.get(a.id)
        t.style.cssText += `;left:${x}px;top:${y}px;width:${w + 0.6}px;height:${h + 0.6}px;--h:${h}px`
        t.classList.toggle('sliver', !!has && a !== big && !strip.includes(a))
        t.classList.toggle('strip', strip.includes(a))
        x += w
      }
      if (big) goal = y - (H - h) / 2
      y += h
    }
    inner.style.height = `${y}px`
    if (settle && goal != null) wall.scrollTo({ top: goal, behavior: document.body.classList.contains('lite') ? 'auto' : 'smooth' })
  }

  const inside = (a) => {
    const p = el(`<div class="in"><img class="bleed" alt="" src="${a.coverUrl}"><div class="art"><img alt="" src="${a.coverUrl}"></div>
      <div class="info"><h2>${a.title}</h2><p>${a.artist}, ${a.year}. ${a.genre}, ${long(total(a.tracks))}, ${a.format}</p>
        <div class="acts"><button class="go">${icon.play}Play</button><button class="q">${icon.add}Queue</button><button class="x" aria-label="Close">${icon.close}</button></div>
        <ol>${a.tracks.map((t, i) => `<li><button data-i="${i}"><i>${i + 1}</i><b>${t.title}</b><span>${time(t.duration)}</span></button></li>`).join('')}</ol></div></div>`)
    p.querySelector('.go').onclick = () => player.play(a.tracks)
    p.querySelector('.q').onclick = (e) => { player.add(a.tracks); e.currentTarget.lastChild.textContent = 'Queued' }
    p.querySelector('.x').onclick = () => shut(a.id)
    p.querySelector('ol').onclick = (e) => { const b = e.target.closest('button'); if (b) player.play(a.tracks, +b.dataset.i) }
    return p
  }
  const sync = (settle) => {
    for (const [id, t] of tiles) {
      const on = open.at(-1) === id
      if (on && !t.querySelector('.in')) t.append(inside(albums.find((a) => a.id === id)))
      if (!on) t.querySelector('.in')?.remove()
      t.classList.toggle('open', on)
    }
    layout(settle); mark()
  }
  const show = (id) => { hover = null; open = [...open.filter((x) => x !== id), id].slice(-3); sync(true) }
  const shut = (id) => { open = open.filter((x) => x !== id); sync(true); tiles.get(id).querySelector('.hit').focus({ preventScroll: true }) }

  const filter = () => {
    const q = $('.top input').value.trim().toLowerCase()
    shown = albums.filter((a) => (!genre || a.genre === genre) && `${a.title} ${a.artist} ${a.year} ${a.genre} ${a.tracks.map((t) => t.title).join(' ')}`.toLowerCase().includes(q)).sort(SORTS[sort])
    const keep = new Set(shown.map((a) => a.id))
    open = open.filter((id) => keep.has(id))
    for (const [id, t] of tiles) t.classList.toggle('gone', !keep.has(id))
    $('.none').hidden = shown.length > 0
    root.querySelectorAll('[data-g]').forEach((b) => (b.ariaPressed = String(b.dataset.g === genre)))
    sync(true)
  }

  $('.top input').oninput = filter
  $('.gen').onclick = (e) => { const b = e.target.closest('button'); if (b) { genre = b.dataset.g; filter() } }
  $('.top select').onchange = (e) => { sort = e.target.value; filter() }
  $('.top [type=range]').oninput = (e) => { size = +e.target.value; layout() }
  inner.onclick = (e) => { const h = e.target.closest('.hit'); if (h) show(h.parentNode.dataset.id) }
  inner.addEventListener('pointerover', (e) => {
    const t = e.target.closest('.t'), id = t?.classList.contains('sliver') ? t.dataset.id : null
    if (id !== hover) { hover = id; layout() }
  })
  inner.addEventListener('pointerleave', () => { if (hover) { hover = null; layout() } })
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (open.length) shut(open.at(-1)); else if (e.target === $('.top input')) { e.target.value = ''; filter() } }
    if (e.key === '/' && !e.target.matches('input')) { e.preventDefault(); $('.top input').focus() }
  })
  new ResizeObserver(() => layout()).observe(wall)

  // ---- what's playing
  let was
  const mark = () => {
    const t = player.track, a = t.album
    for (const b of root.querySelectorAll('.in ol button')) b.classList.toggle('on', open.at(-1) === a.id && a.tracks[+b.dataset.i] === t)
    const tile = tiles.get(a.id)
    if (meter.parentNode !== tile) { meter.parentNode?.classList.remove('playing'); tile.append(meter); tile.classList.add('playing') }
  }
  const now = () => {
    const t = player.track
    const key = `${t.id}${player.queue.length}${player.i}`
    if (was === key) return
    was = key
    root.style.setProperty('--c', t.album.palette[0]); root.style.setProperty('--d', t.album.palette[1])
    $('.who b').textContent = t.title; $('.who span').textContent = `${t.artist}, ${t.album.title}`
    $('.next').innerHTML = player.queue.slice(player.i + 1, player.i + 7).map((x, k) => `<button data-k="${k + 1}" title="${x.title}, ${x.artist}" aria-label="Skip to ${x.title}"><img alt="" src="${x.album.coverUrl}"></button>`).join('')
    mark()
  }
  $('.who').onclick = () => { if (!shown.includes(player.track.album)) { genre = ''; $('.top input').value = ''; filter() } show(player.track.album.id) }
  $('.next').onclick = (e) => { const b = e.target.closest('button'); if (b) player.go(+b.dataset.k) }
  everyFrame((t) => {
    if (!meter.clientWidth) return
    const [c, w, h] = fitted(meter), n = Math.max(4, Math.min(48, Math.floor(w / 9))), a = player.track.album.palette
    levels(n, t || 2).forEach((v, i) => { c.fillStyle = i % 2 ? a[0] : a[1]; c.fillRect((i * w) / n, h - v * h, w / n - 2, v * h) })
  })

  const pick = ['Moonlit Protocol', 'Overcast Disco', 'Afterimage', 'Neon Umbrella', 'Glasswork', 'Concrete Botany', 'Small Gravity']
  player.play(pick.map((x, i) => by(x).tracks[i % 5])); player.t = 64
  player.subs.add(now); now()
  open = [by('Overcast Disco').id]
  filter()
}
