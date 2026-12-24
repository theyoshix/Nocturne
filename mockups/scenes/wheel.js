// A radial menu over whatever you're doing. Hold, flick, let go.
import { albums, by, gameScene, player, shuffled, time, tracks } from '../shared.js'

const NS = 'http://www.w3.org/2000/svg'
const rad = Math.PI / 180
const LISTS = [['Late writing', '#35e0c2', 'Ambient'], ['Neon miles', '#9d8bff', 'Synthwave'], ['Raid night', '#ff5a4f', 'Techno'], ['Slow Sunday', '#ffb52e', 'Jazz']]
const HEART = 'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 4-3 7-10 13z'
const ICON = { play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', next: 'M16 5h2v14h-2zM4 5v14l11-7z', prev: 'M6 5h2v14H6zM20 5v14L9 12z', heart: HEART, queue: 'M3 5h18v3H3zM3 11h18v3H3zM3 17h11v3H3z', albums: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z', load: 'M12 2l9 5v10l-9 5-9-5V7zM12 7l-4.500 2.500v5L12 17l4.500-2.500v-5z', mute: 'M3 9h4l6-5v16l-6-5H3zM16 9l5 6M21 9l-5 6' }

export default (root) => {
  let playlist = 'Raid night', open = false, sticky = false, hot = null, muted = false
  const loved = new Set()
  let d = { x: 0, y: 0 }, from = { x: 0, y: 0 }
  root.innerHTML = `<canvas class="game"></canvas>
    <div class="how"><b>Hold <kbd>Q</kbd> or the right mouse button</b><span>Flick towards what you want and let go. Scroll while it's open for volume.</span><button>Open it without holding</button></div>
    <div class="hud"><img alt=""><div><b></b><span></span><i></i></div></div>
    <div class="said" role="status"></div>
    <div class="veil" hidden><svg class="ring" viewBox="-370 -370 740 740"></svg><div class="hub"><small></small><b></b><span></span></div></div>`
  const $ = (s) => root.querySelector(s)
  const ring = $('.ring'), veil = $('.veil')

  const paint = () => gameScene($('.game'))
  paint(); addEventListener('resize', paint)

  let quiet
  const say = (text) => { $('.said').textContent = text; $('.said').classList.add('on'); clearTimeout(quiet); quiet = setTimeout(() => $('.said').classList.remove('on'), 2200) }

  const items = () => {
    const t = player.track
    return [
      { name: player.on ? 'Pause' : 'Play', icon: player.on ? 'pause' : 'play', run: () => { player.toggle(); say(player.on ? 'Playing' : 'Paused') } },
      { name: 'Up next', icon: 'queue', kids: player.queue.slice(player.i + 1, player.i + 5).map((x, k) => ({ name: x.title, sub: x.artist, img: x.album.coverUrl, run: () => { player.i += k + 1; player.t = 0; player.on = true; player.tell(); say(`Jumped to ${x.title}`) } })) },
      { name: 'Skip', icon: 'next', run: () => { player.go(1); say(`Playing ${player.track.title}`) } },
      { name: 'Albums', icon: 'albums', kids: [...albums].sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 5).map((a) => ({ name: a.title, sub: a.artist, img: a.coverUrl, run: () => { player.play(a.tracks); say(`Playing ${a.title}`) } })) },
      { name: loved.has(t.id) ? 'Unlove' : 'Love', icon: 'heart', run: () => { loved.has(t.id) ? loved.delete(t.id) : loved.add(t.id); say(loved.has(t.id) ? `Loved ${t.title}` : `No longer loved: ${t.title}`); hud() } },
      { name: 'Playlists', icon: 'load', kids: LISTS.map(([name, col, genre]) => ({ name, col, sub: name === playlist ? 'On now' : genre, run: () => { playlist = name; player.play(shuffled(tracks.filter((x) => x.album.genre === genre), 3)); say(`Playing ${name}`) } })) },
      { name: 'Back', icon: 'prev', run: () => { player.go(-1); say(`Playing ${player.track.title}`) } },
      { name: muted ? 'Unmute' : 'Mute', icon: 'mute', run: () => { muted = !muted; say(muted ? 'Muted' : 'Sound on'); hud() } },
    ]
  }
  const STEP = 27
  const pt = (a, r) => `${(Math.cos(a * rad) * r).toFixed(1)} ${(Math.sin(a * rad) * r).toFixed(1)}`
  const cell = (a, half, r0, r1) => { const g0 = 180 / Math.PI * 2.5 / r0, g1 = 180 / Math.PI * 2.5 / r1; return `M${pt(a - half + g1, r1)}A${r1} ${r1} 0 0 1 ${pt(a + half - g1, r1)}L${pt(a + half - g0, r0)}A${r0} ${r0} 0 0 0 ${pt(a - half + g0, r0)}Z` }
  const angle = (i) => i * 45 - 90
  const kidAngle = (i, j, n) => angle(i) + (j - (n - 1) / 2) * STEP

  let list = []
  const draw = () => {
    if (!open) return
    const accent = LISTS.find((s) => s[0] === playlist)[1]
    veil.style.setProperty('--c', accent)
    let s = `<circle class="volbg" r="98" pathLength="100"/><circle class="vol" r="98" pathLength="100" stroke-dasharray="${muted ? 0 : player.vol} 100"/>`
    list.forEach((it, i) => {
      const on = hot?.i === i, a = angle(i), [x, y] = pt(a, 157).split(' ')
      s += `<g class="cell ${on ? 'on' : ''}" data-i="${i}"><path d="${cell(a, 22.5, 110, 204)}"/><g transform="translate(${x} ${y})"><path class="ic ${it.icon}" d="${ICON[it.icon]}" transform="translate(-14 -22) scale(1.16)"/><text y="24">${it.name}</text></g></g>`
      if (on) it.kids?.forEach((k, j) => {
        const b = kidAngle(i, j, it.kids.length), [kx, ky] = pt(b, 280).split(' ')
        s += `<g class="cell kid ${hot.j === j ? 'on' : ''}" data-i="${i}" data-j="${j}" style="--k:${k.col ?? accent}"><path d="${cell(b, STEP / 2, 212, 348)}"/>${k.img ? `<image href="${k.img}" x="${kx - 45}" y="${ky - 45}" width="90" height="90"/>` : `<text x="${kx}" y="${+ky + 6}" class="big">${k.name}</text>`}</g>`
      })
    })
    if (!sticky && (d.x || d.y)) { const l = Math.min(98, Math.hypot(d.x, d.y)), a = Math.atan2(d.y, d.x) / rad; s += `<circle class="dot" r="7" cx="${pt(a, l).split(' ')[0]}" cy="${pt(a, l).split(' ')[1]}"/>` }
    ring.innerHTML = s
    const it = hot && list[hot.i], k = it && hot.j != null ? it.kids[hot.j] : null, t = player.track
    $('.hub small').textContent = k ? it.name : hot ? '' : muted ? 'Muted' : `Volume ${player.vol}`
    $('.hub b').textContent = k?.name ?? it?.name ?? t.title
    $('.hub span').textContent = k?.sub ?? (it ? (it.kids ? (it.kids.length ? 'Keep going outwards' : 'Nothing queued') : '') : t.artist)
  }
  const aim = () => {
    const r = Math.hypot(d.x, d.y), a = Math.atan2(d.y, d.x) / rad
    if (r < 46) hot = null
    else {
      const kids = hot && list[hot.i].kids, off = hot ? ((a - angle(hot.i) + 540) % 360) - 180 : 0
      if (r > 206 && kids?.length && Math.abs(off) < (kids.length * STEP) / 2 + 6) hot = { i: hot.i, j: Math.max(0, Math.min(kids.length - 1, Math.floor(off / STEP + kids.length / 2))) }
      else {
        const i = (Math.round((a + 90) / 45) + 8) % 8, n = list[i].kids?.length
        const o = ((a - angle(i) + 540) % 360) - 180
        hot = { i, j: r > 206 && n ? Math.max(0, Math.min(n - 1, Math.floor(o / STEP + n / 2))) : null }
      }
    }
    draw()
  }
  const show = (stick) => { list = items(); open = true; sticky = stick; hot = null; d = { x: 0, y: 0 }; veil.hidden = false; $('.said').classList.remove('on'); root.classList.toggle('held', !stick); draw() }
  const close = (act) => {
    if (!open) return
    open = false; veil.hidden = true; root.classList.remove('held')
    if (!act || !hot) return
    const it = list[hot.i];
    (hot.j != null ? it.kids[hot.j] : it).run?.()
  }
  const size = () => ring.getBoundingClientRect().width / 740

  let mouse = { x: innerWidth / 2, y: innerHeight / 2 }
  addEventListener('pointermove', (e) => {
    mouse = { x: e.clientX, y: e.clientY }
    if (!open) return
    if (sticky) { const b = ring.getBoundingClientRect(); from = { x: b.left + b.width / 2, y: b.top + b.height / 2 } }
    d = { x: (e.clientX - from.x) / size(), y: (e.clientY - from.y) / size() }
    aim()
  })
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'q' && !e.repeat && !e.ctrlKey && !e.metaKey && !open) { from = mouse; show(false) }
    if (!open) return
    if (e.key === 'Escape') { close(); $('.how button').focus() }
    if (!sticky) return
    const turn = { ArrowRight: 1, ArrowLeft: -1 }[e.key], kids = hot && list[hot.i].kids
    if (turn) hot = hot?.j != null ? { i: hot.i, j: (hot.j + turn + kids.length) % kids.length } : { i: hot ? (hot.i + turn + 8) % 8 : 0, j: null }
    if (e.key === 'ArrowUp') hot = !hot ? { i: 0, j: null } : kids?.length ? { i: hot.i, j: hot.j ?? 0 } : hot
    if (e.key === 'ArrowDown') hot = hot?.j != null ? { i: hot.i, j: null } : null
    if (turn || e.key.startsWith('Arrow')) { e.preventDefault(); draw() }
    if (e.key === 'Enter' && hot) {
      e.preventDefault()
      if (list[hot.i].kids && hot.j == null) { if (kids.length) { hot.j = 0; draw() } } else { close(true); $('.how button').focus() }
    }
  })
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'q' && open && !sticky) close(true) })
  addEventListener('blur', () => { if (!sticky) close() })
  root.addEventListener('contextmenu', (e) => e.preventDefault())
  root.addEventListener('pointerdown', (e) => { if (e.button === 2 && !open) { from = { x: e.clientX, y: e.clientY }; root.setPointerCapture(e.pointerId); show(false) } })
  root.addEventListener('pointerup', (e) => { if (e.button === 2 && open && !sticky) close(true) })
  root.addEventListener('wheel', (e) => { if (!open) return; e.preventDefault(); muted = false; player.vol = Math.max(0, Math.min(100, player.vol - Math.sign(e.deltaY) * 5)); draw(); hud() }, { passive: false })
  $('.how button').onclick = (e) => { e.stopPropagation(); show(true) }
  veil.onclick = (e) => {
    if (!sticky) return
    const c = e.target.closest('.cell')
    if (!c) return close()
    // Tapping an outer-ring group opens it instead of closing the wheel.
    hot = { i: Number(c.dataset.i), j: c.dataset.j ? Number(c.dataset.j) : null }
    if (list[hot.i].kids && hot.j == null) return draw()
    close(true)
  }

  const hud = () => {
    const t = player.track
    if ($('.hud img').src !== t.album.coverUrl) $('.hud img').src = t.album.coverUrl
    $('.hud b').textContent = `${loved.has(t.id) ? '♥ ' : ''}${t.title}`
    $('.hud span').textContent = `${player.on ? '' : 'Paused, '}${time(player.t)}, ${muted ? 'muted' : `volume ${player.vol}`}`
    $('.hud i').style.width = `${(player.t / t.duration) * 100}%`
  }
  player.vol = 30
  player.play([...by('Winter Engines').tracks, ...by('Soft Machinery').tracks], 1); player.t = 75
  player.subs.add(hud); hud()
}
