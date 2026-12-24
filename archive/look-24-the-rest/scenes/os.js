// The player as its own small desktop. Albums are windows.
import { albums, by, el, everyFrame, fillShelf, fitted, icon, levels, long, player, playlists, seekWave, shuffled, time, total, tracks, transport } from '../shared.js'

/** `guest` can live among the windows: it's told when they move, and music can be dropped on it. */
export default async (root, guest) => {
  await fillShelf()
  const lists = playlists()
  root.innerHTML = `<div class="paper"><div class="glow"></div><div class="words" aria-hidden="true"></div></div>
    <div class="icons"></div><div class="wins"></div><div class="snap" hidden></div>
    <footer class="task"><button class="all">All music</button><div class="tabs"></div><button class="tidy">Tidy up</button>
      <div class="mini"><button class="art" aria-label="Open the album that's playing"><img alt=""></button><div class="nm"><b></b><span></span></div></div></footer>`
  const $ = (s) => root.querySelector(s)
  $('.mini').append(transport(), seekWave())
  const area = $('.wins')

  // ---- windows
  let wins = [], top = 1
  const paint = (w) => { w.el.style.cssText = `left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${w.z * 2};--c:${w.col};--d:${w.col2 ?? w.col}`; w.el.hidden = w.min; w.el.classList.toggle('focus', w === wins.reduce((a, b) => (!b.min && (!a || b.z > a.z) ? b : a), null)); guest?.moved(w) }
  const all = () => {
    wins.forEach(paint)
    $('.tabs').replaceChildren(...wins.map((w) => { const b = el(`<button aria-pressed="${w.el.classList.contains('focus')}" style="--c:${w.col}">${w.img ? `<img alt="" src="${w.img}">` : ''}<span>${w.title}</span></button>`); b.onclick = () => { if (w.el.classList.contains('focus')) { w.min = true; all() } else focus(w) }; return b }))
  }
  const focus = (w) => { if (w.min || w.z !== top) { w.min = false; w.z = ++top; all() } }
  const close = (w) => { w.stop?.(); w.el.remove(); wins = wins.filter((x) => x !== w); all(); guest?.moved() }
  const full = (w, box) => { if (w.back) { Object.assign(w, w.back); w.back = null } else { w.back = { x: w.x, y: w.y, w: w.w, h: w.h }; Object.assign(w, box ?? { x: 0, y: 0, w: area.clientWidth, h: area.clientHeight }) } all() }

  const open = (key, make, at) => {
    const had = wins.find((w) => w.key === key)
    if (had) return focus(had), had
    const W = area.clientWidth, H = area.clientHeight, o = make(), k = wins.length % 6
    const w = { key, min: false, z: ++top, ...o }
    w.w = Math.min(o.w, W); w.h = Math.min(o.h, H)
    w.x = Math.max(0, Math.min(W - w.w, at?.x ?? 170 + k * 44)); w.y = Math.max(0, Math.min(H - w.h, at?.y ?? 24 + k * 36))
    w.el = el(`<section class="win" aria-label="${o.title}"><header><b>${o.title}</b><i></i><button class="mn" aria-label="Minimise"><svg viewBox="0 0 24 24"><path d="M4 16h16v4H4z"/></svg></button><button class="mx" aria-label="Fill the screen">${icon.grow}</button><button class="cl" aria-label="Close">${icon.close}</button></header><div class="cont"></div><div class="rs"></div></section>`)
    w.el.querySelector('.cont').append(o.body)
    w.el.querySelector('.cl').onclick = () => close(w)
    w.el.querySelector('.mn').onclick = () => { w.min = true; all() }
    w.el.querySelector('.mx').onclick = () => full(w)
    w.el.addEventListener('pointerdown', () => focus(w), true)
    w.el.querySelector('header').addEventListener('dblclick', (e) => { if (!e.target.closest('button')) full(w) })
    w.el.querySelector('header').addEventListener('pointerdown', (e) => move(e, w))
    w.el.querySelector('.rs').addEventListener('pointerdown', (e) => { const s = { w: w.w - e.clientX, h: w.h - e.clientY }; track(e, (v) => { w.back = null; w.w = Math.max(260, s.w + v.clientX); w.h = Math.max(180, s.h + v.clientY); paint(w) }) })
    area.append(w.el); wins.push(w); all()
    return w
  }
  const track = (e, on, done) => {
    e.preventDefault()
    root.classList.add('drag')
    const up = (v) => { root.classList.remove('drag'); removeEventListener('pointermove', on); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); done?.(v) }
    addEventListener('pointermove', on); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  // Edges snap: sides to half, top to full.
  const move = (e, w) => {
    if (e.button || e.target.closest('button')) return
    const b = area.getBoundingClientRect(), s = { x: e.clientX, y: e.clientY }
    let from = { x: w.x, y: w.y }, zone = null, moved = false
    track(e, (v) => {
      if (!moved && Math.hypot(v.clientX - s.x, v.clientY - s.y) < 4) return
      if (!moved && w.back) { const f = (s.x - b.left - w.x) / w.w; Object.assign(w, { w: w.back.w, h: w.back.h }); from = { x: s.x - b.left - w.w * f, y: w.y }; w.back = null }
      moved = true
      w.x = from.x + v.clientX - s.x; w.y = Math.max(0, from.y + v.clientY - s.y); paint(w)
      const W = b.width, H = b.height, px = v.clientX - b.left, py = v.clientY - b.top
      zone = px < 14 ? { x: 0, y: 0, w: W / 2, h: H } : px > W - 14 ? { x: W / 2, y: 0, w: W / 2, h: H } : py < 8 ? { x: 0, y: 0, w: W, h: H } : null
      $('.snap').hidden = !zone
      if (zone) $('.snap').style.cssText = `left:${zone.x}px;top:${zone.y}px;width:${zone.w}px;height:${zone.h}px`
    }, () => {
      $('.snap').hidden = true
      if (zone) { w.x = from.x; w.y = from.y; full(w, zone) }
      w.x = Math.max(80 - w.w, Math.min(b.width - 80, w.x)); w.y = Math.min(b.height - 40, w.y); paint(w)
    })
  }
  const tidy = () => {
    const on = wins.filter((w) => !w.min), W = area.clientWidth, H = area.clientHeight
    if (!on.length) return
    const rows = W < 700 ? on.length : on.length < 3 ? 1 : on.length < 9 ? 2 : 3, per = on.length / rows
    let i = 0
    for (let r = 0; r < rows; r++) { const n = Math.round(per * (r + 1)) - Math.round(per * r); for (let k = 0; k < n; k++) Object.assign(on[i++], { back: null, x: (W / n) * k, y: (H / rows) * r, w: W / n, h: H / rows }) }
    all()
  }

  // ---- dragging music: onto Up next to queue it, onto the desktop to open it
  const lift = (e, list, img, name, then) => {
    if (e.button || e.pointerType === 'touch') return
    const s = { x: e.clientX, y: e.clientY }
    let g
    track(e, (v) => {
      if (!g && Math.hypot(v.clientX - s.x, v.clientY - s.y) < 6) return
      if (!g) { g = el(`<div class="lift"><img alt="" src="${img}"><b>${name}</b></div>`); document.body.append(g) }
      g.style.translate = `${v.clientX + 8}px ${v.clientY + 8}px`
      root.querySelector('.win .qu')?.classList.toggle('over', !!document.elementFromPoint(v.clientX, v.clientY)?.closest('.qu'))
    }, (v) => {
      if (!g) return
      g.remove(); root.querySelector('.qu')?.classList.remove('over')
      addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true }); setTimeout(() => dispatchEvent(new Event('click')))
      const at = document.elementFromPoint(v.clientX, v.clientY)
      if (at?.closest('.guest')) guest.give(list, img)
      else if (at?.closest('.qu')) player.add(list)
      else if (!at?.closest('.win,.task')) { const b = area.getBoundingClientRect(); then?.({ x: v.clientX - b.left - 60, y: v.clientY - b.top - 16 }) }
    })
  }

  const rows = (list, art) => `<ol class="rows">${list.map((t, i) => `<li><button data-i="${i}">${art ? `<img alt="" loading="lazy" src="${t.album.coverUrl}">` : `<i>${i + 1}</i>`}<b>${t.title}</b><span>${art ? t.artist : ''}</span><u>${time(t.duration)}</u></button></li>`).join('')}</ol>`
  const playRows = (box, list) => {
    box.addEventListener('click', (e) => { const b = e.target.closest('.rows button'); if (b) player.play(list, +b.dataset.i) })
    box.addEventListener('pointerdown', (e) => { const b = e.target.closest('.rows button'), t = b && list[+b.dataset.i]; if (t) lift(e, [t], t.album.coverUrl, t.title, (at) => album(t.album, at)) })
  }

  const album = (a, at) => open(a.id, () => {
    const b = el(`<div class="alb"><img class="bleed" alt="" src="${a.coverUrl}"><div class="side"><img alt="" draggable="false" src="${a.coverUrl}"><div class="acts"><button class="go">${icon.play}Play</button><button class="ad">${icon.add}Queue</button></div><p>${a.artist}<br>${a.year}, ${a.genre}<br>${long(total(a.tracks))}, ${a.format}</p></div>${rows(a.tracks)}</div>`)
    b.querySelector('.go').onclick = () => player.play(a.tracks)
    b.querySelector('.ad').onclick = () => player.add(a.tracks)
    b.querySelector('.side > img').addEventListener('pointerdown', (e) => lift(e, a.tracks, a.coverUrl, a.title))
    playRows(b, a.tracks)
    return { title: a.title, col: a.palette[0], col2: a.palette[1], img: a.coverUrl, w: 560, h: 372, body: b }
  }, at)
  const folder = (l) => open(l.name, () => {
    const b = el(`<div class="fol"><div class="acts"><button class="go">${icon.play}Play</button><p>${l.tracks.length} tracks, ${long(total(l.tracks))}</p></div>${rows(l.tracks, true)}</div>`)
    b.querySelector('.go').onclick = () => player.play(l.tracks)
    playRows(b, l.tracks)
    return { title: l.name, col: l.col, w: 420, h: 400, body: b }
  })
  const library = () => open('library', () => {
    const b = el(`<div class="lib"><input type="search" placeholder="Search ${albums.length} albums" aria-label="Search albums"><div class="covers"></div></div>`)
    const fill = () => { const q = b.querySelector('input').value.trim().toLowerCase(); b.querySelector('.covers').innerHTML = albums.filter((a) => `${a.title} ${a.artist} ${a.genre} ${a.year}`.toLowerCase().includes(q)).map((a) => `<button data-id="${a.id}" title="${a.title}, ${a.artist}" aria-label="Open ${a.title}"><img alt="" draggable="false" src="${a.coverUrl}"></button>`).join('') || '<p>No albums match that.</p>' }
    b.querySelector('input').oninput = fill
    const of = (e) => albums.find((a) => a.id === e.target.closest('.covers button')?.dataset.id)
    b.querySelector('.covers').addEventListener('click', (e) => { const a = of(e); if (a) album(a) })
    b.querySelector('.covers').addEventListener('pointerdown', (e) => { const a = of(e); if (a) lift(e, a.tracks, a.coverUrl, a.title, (at) => album(a, at)) })
    fill()
    return { title: 'All music', col: '#e8ff47', w: 520, h: 430, body: b }
  })
  const upnext = () => open('queue', () => {
    const b = el('<div class="qu"></div>')
    let was
    const draw = () => {
      const key = `${player.i}/${player.queue.length}/${player.queue[0].id}`
      if (was === key) return
      was = key
      const rest = player.queue.slice(player.i + 1)
      b.innerHTML = `<p>${rest.length ? `${rest.length} tracks, ${long(total(rest))}` : 'Nothing queued'}. Drop music here to add it.</p>${rows(rest, true)}`
    }
    b.onclick = (e) => { const r = e.target.closest('.rows button'); if (r) player.go(+r.dataset.i + 1) }
    player.subs.add(draw); draw()
    return { title: 'Up next', col: '#47d7ff', w: 330, h: 380, body: b, stop: () => player.subs.delete(draw) }
  })
  let scope = null
  const visual = () => open('visual', () => { scope = el('<canvas class="scope"></canvas>'); return { title: 'Visualizer', col: '#ff4fc8', w: 460, h: 230, body: scope, stop: () => (scope = null) } })

  // ---- desktop
  const icons = $('.icons')
  const add = (name, html, go, col) => { const b = el(`<button style="--c:${col}">${html}<span>${name}</span></button>`); b.onclick = go; icons.append(b) }
  const mosaic = (l) => `<div class="fd">${[...new Set(l.tracks.map((t) => t.album))].slice(0, 4).map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}</div>`
  add('Up next', `<div class="gl">${icon.next}</div>`, upnext, '#47d7ff')
  add('Visualizer', '<div class="gl"><svg viewBox="0 0 24 24"><path d="M3 12h3v8H3zM8 5h3v15H8zM13 9h3v11h-3zM18 3h3v17h-3z"/></svg></div>', visual, '#ff4fc8')
  for (const l of lists) add(l.name, mosaic(l), () => folder(l), l.col)
  $('.all').onclick = library; $('.tidy').onclick = tidy
  $('.mini .art').onclick = () => album(player.track.album)

  let was
  const now = () => {
    const t = player.track
    if (was === t) return
    was = t
    root.style.setProperty('--c', t.album.palette[0]); root.style.setProperty('--d', t.album.palette[1]); root.style.setProperty('--e', t.album.palette[2])
    $('.mini img').src = t.album.coverUrl; $('.nm b').textContent = t.title; $('.nm span').textContent = t.artist
    const line = `${t.title} / ${t.artist} / `.repeat(5)
    $('.words').innerHTML = Array.from({ length: 7 }, (_, i) => `<div style="--n:${i}">${line}</div>`).join('')
    playing()
  }
  const playing = () => root.querySelectorAll('.alb .rows b').forEach((b) => b.closest('button').classList.toggle('on', b.textContent === player.track.title && b.closest('.win').ariaLabel === player.track.album.title))
  everyFrame((t) => {
    if (!scope?.clientWidth) return
    const [c, w, h] = fitted(scope), n = Math.floor(w / 9), a = player.track.album.palette
    levels(n, t || 2).forEach((v, i) => { const y = v * h * 0.48; c.fillStyle = v > 0.6 ? '#fff' : i % 3 ? a[0] : a[1]; c.fillRect(i * 9 + 1, h / 2 - y, 7, y * 2 + 2) })
  })

  player.play([by('Afterimage').tracks[0], ...shuffled(tracks.filter((t) => t.album.genre === 'Synthwave'), 5).slice(0, 14)]); player.t = 48
  player.subs.add(now); now()
  const W = area.clientWidth, H = area.clientHeight
  if (W > 900) {
    library(); Object.assign(wins.at(-1), { x: W - Math.min(560, W * 0.42) - 16, y: 16, w: Math.min(560, W * 0.42), h: H * 0.6 })
    visual(); Object.assign(wins.at(-1), { x: W * 0.13, y: H - 236, w: W * 0.36, h: 220 })
    upnext(); Object.assign(wins.at(-1), { x: W - 350 - 60, y: H * 0.42, w: 350, h: H * 0.55 })
    album(by('Afterimage')); Object.assign(wins.at(-1), { x: W * 0.17, y: 34, w: Math.min(600, W * 0.46), h: Math.min(390, H * 0.6) })
    all()
  } else album(by('Afterimage'), { x: 0, y: 0 })
  playing()
  new ResizeObserver(() => { for (const w of wins) { w.w = Math.min(w.w, area.clientWidth); w.h = Math.min(w.h, area.clientHeight); w.x = Math.max(0, Math.min(w.x, area.clientWidth - 90)); w.y = Math.max(0, Math.min(w.y, area.clientHeight - 40)) } all() }).observe(area)
  return { area, album, open, add, lists, wins: () => wins, paint: all }
}
