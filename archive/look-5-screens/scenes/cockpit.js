// The album in the middle, everything else wrapped around it. Pick a panel and
// it swings to the front while the rest bank away.
import { albums, by, el, everyFrame, fillShelf, fitted, icon, levels, long, player, seekWave, shuffled, time, total, tracks, transport } from '../shared.js'

const PANELS = { library: 'Library', queue: 'Up next', signal: 'Signal path', lyrics: 'Lyrics', spectrum: 'Spectrum' }
const WORDS = ['Streetlight folding into the rain', 'I left my name on the last train', 'Every window hums a different key', 'Nobody up there is looking for me', 'Count the floors until the noise is gone', 'Wires singing what the wind got wrong', 'Hold the signal, hold it low', 'There is one more place to go', 'Paint the static on my skin', 'Let the slow blue morning in', 'We were louder than the sea', 'Say it back in time to me']

export default async (root) => {
  await fillShelf()
  let front = null
  const eq = { on: false }, out = { exclusive: true, vol: 100 }
  root.innerHTML = `<div class="haze"><img alt=""></div><canvas class="grid"></canvas>
    <div class="ship">
      <div class="core"><svg viewBox="-200 -200 400 400" aria-hidden="true"></svg><img alt=""><div class="name"><h1></h1><p></p></div></div>
      ${Object.entries(PANELS).map(([id, name]) => `<section class="p ${id}" data-p="${id}"><header><h2>${name}</h2><button class="grow" aria-label="Bring ${name} forward">${icon.grow}</button></header><div class="body"></div></section>`).join('')}
      <section class="p dash"><div class="body"></div></section>
    </div>`
  const $ = (s) => root.querySelector(s)
  const body = (id) => $(`.${id} .body`)

  // ---- panels to the front and back
  const bring = (id) => {
    front = front === id ? null : id
    $('.ship').classList.toggle('busy', !!front)
    root.querySelectorAll('[data-p]').forEach((p) => {
      const on = p.dataset.p === front, b = p.querySelector('.grow')
      p.classList.toggle('front', on)
      b.ariaLabel = on ? `Send ${PANELS[p.dataset.p]} back` : `Bring ${PANELS[p.dataset.p]} forward`
      b.innerHTML = on ? icon.close : icon.grow
    })
    if (front === 'library') $('.library input').focus({ preventScroll: true })
  }
  root.addEventListener('click', (e) => {
    const p = e.target.closest('[data-p]')
    if (e.target.closest('.grow')) return bring(p.dataset.p)
    if (p && front !== p.dataset.p && !e.target.closest('button,input,a')) return bring(p.dataset.p)
    if (!p && front && !e.target.closest('.dash')) bring(front)
  })
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && front) bring(front)
    if (!e.target.matches('input') && !e.ctrlKey && +e.key >= 1 && +e.key <= 5) bring(Object.keys(PANELS)[e.key - 1])
  })

  // ---- library
  body('library').innerHTML = `<input type="search" placeholder="Search ${albums.length} albums" aria-label="Search albums"><div class="covers"></div>`
  const fill = () => {
    const q = $('.library input').value.trim().toLowerCase()
    $('.covers').innerHTML = albums.filter((a) => `${a.title} ${a.artist} ${a.genre} ${a.year}`.toLowerCase().includes(q)).sort((a, b) => b.plays - a.plays)
      .map((a) => `<button data-id="${a.id}" title="${a.title}, ${a.artist}"><img alt="" loading="lazy" src="${a.coverUrl}"><b>${a.title}</b><span>${a.artist}</span></button>`).join('') || '<p>No albums match that.</p>'
  }
  $('.library input').oninput = fill
  $('.covers').onclick = (e) => { const b = e.target.closest('button'); if (b) { player.play(albums.find((a) => a.id === b.dataset.id).tracks); if (front) bring(front) } }
  fill()

  // ---- queue
  body('queue').innerHTML = '<p class="sum"></p><ol></ol>'
  const queue = () => {
    const rest = player.queue.slice(player.i + 1)
    $('.sum').textContent = rest.length ? `${rest.length} tracks, ${long(total(rest))}` : 'Nothing queued. Pick an album from the library.'
    $('.queue ol').innerHTML = rest.map((t, k) => `<li><button class="to" data-k="${k + 1}"><img alt="" src="${t.album.coverUrl}"><span><b>${t.title}</b>${t.artist}</span><i>${time(t.duration)}</i></button><button class="cut" data-k="${k + 1}" aria-label="Remove ${t.title}">${icon.close}</button></li>`).join('')
  }
  $('.queue ol').onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.classList.contains('to')) player.go(+b.dataset.k)
    else { player.queue.splice(player.i + +b.dataset.k, 1); player.tell() }
  }

  // ---- signal path: what happens to the sound, and what isn't bit-perfect
  const signal = () => {
    const a = player.track.album, clean = !eq.on && out.exclusive && out.vol === 100
    const steps = [
      ['File', a.format, ''],
      ['EQ', eq.on ? 'Night curve' : 'Off', 'eq', eq.on],
      ['Volume', out.vol === 100 ? 'Full' : `${out.vol}%`, 'vol', out.vol < 100],
      ['Output', out.exclusive ? 'Exclusive' : 'Shared', 'out', !out.exclusive],
    ]
    body('signal').innerHTML = `<div class="path">${steps.map(([n, v, act, bad]) => `<${act ? 'button' : 'div'} class="st ${bad ? 'bad' : ''}" ${act ? `data-a="${act}"` : ''}><b>${n}</b><span>${v}</span></${act ? 'button' : 'div'}>`).join('')}</div>
      <p>${clean ? 'Bit-perfect all the way through' : 'Not bit-perfect. The lit steps change the sound.'}</p>`
  }
  body('signal').onclick = (e) => {
    const k = e.target.closest('[data-a]')?.dataset.a
    if (!k) return
    if (k === 'eq') eq.on = !eq.on
    if (k === 'vol') out.vol = out.vol === 100 ? 60 : 100
    if (k === 'out') out.exclusive = !out.exclusive
    signal(); body('signal').querySelector(`[data-a=${k}]`).focus()
  }

  // ---- lyrics
  let verse = []
  const lyrics = () => {
    const at = Math.floor((player.t / player.track.duration) * verse.length)
    ;[...body('lyrics').children].forEach((x, i) => { const c = i === at ? 'on' : i < at ? 'past' : ''; if (x.className !== c) { x.className = c; if (c === 'on') body('lyrics').scrollTo({ top: x.offsetTop - body('lyrics').clientHeight / 2 + x.offsetHeight / 2, behavior: document.body.classList.contains('lite') ? 'auto' : 'smooth' }) } })
  }
  body('lyrics').onclick = (e) => { const i = [...body('lyrics').children].indexOf(e.target.closest('button')); if (i >= 0) player.seek((i + 0.02) / verse.length) }

  // ---- dash
  body('dash').append(transport(), seekWave(), el('<span class="clock"></span>'))
  body('spectrum').innerHTML = '<canvas></canvas>'

  const ring = $('.core svg'), N = 144
  ring.innerHTML = Array.from({ length: N }, (_, i) => { const a = (i / N) * 360 - 90, long = i % 12 === 0; return `<path transform="rotate(${a})" d="M${long ? 172 : 180} 0H194"/>` }).join('')
  let was, wasQ, lit = -1
  const now = () => {
    const t = player.track, a = t.album
    if (was !== t) {
      was = t
      root.style.setProperty('--c', a.palette[0]); root.style.setProperty('--d', a.palette[1]); root.style.setProperty('--e', a.palette[2])
      $('.core img').src = $('.haze img').src = a.coverUrl
      $('h1').textContent = t.title; $('.name p').textContent = `${t.artist}, ${a.title}, ${a.year}`
      const first = t.seed % WORDS.length & ~1
      verse = Array.from({ length: 12 }, (_, i) => WORDS[(first + i) % WORDS.length])
      body('lyrics').innerHTML = verse.map((l) => `<button>${l}</button>`).join('')
      signal()
    }
    const key = `${player.i}/${player.queue.length}/${player.queue[0].id}`
    if (wasQ !== key) { wasQ = key; queue() }
    const n = Math.floor((player.t / t.duration) * N)
    if (n !== lit) { lit = n; [...ring.children].forEach((x, i) => x.classList.toggle('on', i <= n)) }
    $('.clock').textContent = `${time(player.t)} / ${time(t.duration)}`
    lyrics()
  }

  player.play([by('Neon Umbrella').tracks[0], ...shuffled(tracks.filter((t) => ['Synthwave', 'Electronic', 'Techno'].includes(t.album.genre)), 9).slice(0, 22)]); player.t = 71

  // ---- the parts that move
  let mx = 0, my = 0, x = 0, y = 0
  root.addEventListener('pointermove', (e) => { const b = root.getBoundingClientRect(); mx = (e.clientX - b.left) / b.width - 0.5; my = (e.clientY - b.top) / b.height - 0.5 })
  let flow = 0, then = 0
  everyFrame((t) => {
    const lite = !t, lv = levels(56, t || 2), [col, col2] = player.track.album.palette
    x += (mx - x) * 0.07; y += (my - y) * 0.07
    $('.ship').style.transform = lite || front ? '' : `rotateY(${x * 7}deg) rotateX(${-y * 5}deg)`
    $('.core').style.setProperty('--b', lite ? 0 : lv[1])
    // a tunnel of light, running towards you with the bass
    flow += Math.min(0.05, t - then) * (player.on ? 0.25 + lv[1] * 0.5 : 0.03); then = t
    const [c, w, h] = fitted($('.grid')), cx = w * (0.5 - x * 0.06), cy = h * (0.44 - y * 0.05)
    c.lineWidth = 1.5
    for (let i = 0; i < 14; i++) {
      const z = ((i - (flow % 1) + 1) / 14) ** 2.4 * 1.25 + 0.02, a = Math.min(1, z * 1.5)
      const s = (1.3 - z) ** 6 * 0.9 + 0.06
      c.globalAlpha = (1 - a) * 0.8; c.strokeStyle = i % 3 ? col : col2
      const rw = w * s * 0.95, rh = h * s * 1.05, k = Math.min(rw, rh) * 0.28
      c.beginPath(); c.moveTo(cx - rw + k, cy - rh); c.lineTo(cx + rw - k, cy - rh); c.lineTo(cx + rw, cy - rh + k); c.lineTo(cx + rw, cy + rh - k); c.lineTo(cx + rw - k, cy + rh); c.lineTo(cx - rw + k, cy + rh); c.lineTo(cx - rw, cy + rh - k); c.lineTo(cx - rw, cy - rh + k); c.closePath(); c.stroke()
    }
    c.globalAlpha = 0.35; c.strokeStyle = col
    for (const [px, py] of [[-1, -1.2], [1, -1.2], [-1, 1.2], [1, 1.2], [-1.3, 0], [1.3, 0], [-0.4, -1.3], [0.4, -1.3], [-0.4, 1.3], [0.4, 1.3]]) { c.beginPath(); c.moveTo(cx + px * w * 0.06, cy + py * h * 0.06); c.lineTo(cx + px * w, cy + py * h); c.stroke() }
    c.globalAlpha = 1
    const cv = body('spectrum').firstChild
    if (!cv.clientWidth) return
    const [s, sw, sh] = fitted(cv), cell = Math.max(5, Math.min(11, sh / 22)), rows = Math.floor(sh / cell), n = lv.length
    lv.forEach((v, i) => { for (let j = 0; j < rows; j++) { const on = j / rows < v; s.fillStyle = on ? (j / rows > 0.62 ? '#fff' : j / rows > 0.34 ? col2 : col) : '#ffffff12'; s.fillRect((i * sw) / n + 1, sh - (j + 1) * cell, sw / n - 2, cell - 2) } })
  })

  player.subs.add(now); now()
}
