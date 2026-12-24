// Playlists built by plugging modules together. Every module takes any number of
// cables and passes on the tracks that get through it.
import { albums, artists, by, el, genres, long, player, playerBar, shuffled, time, total, tracks } from '../shared.js'

const NS = 'http://www.w3.org/2000/svg'
const WIDE = 196
const JACK = 25

const sortBy = {
  'most played': (a, b) => b.album.plays - a.album.plays,
  'least played': (a, b) => a.album.plays - b.album.plays,
  'newest first': (a, b) => b.album.year - a.album.year,
  'oldest first': (a, b) => a.album.year - b.album.year,
  'shortest first': (a, b) => a.duration - b.duration,
}
// controls: [setting, choices, words before, words after]
const TYPES = {
  library: { name: 'Everything', kind: 'source', does: 'Your whole library', run: () => tracks },
  genre: { name: 'Genre', kind: 'source', does: 'All of one genre', set: { genre: 'Jazz' }, controls: [['genre', genres]], run: (_, s) => tracks.filter((t) => t.album.genre === s.genre) },
  artist: { name: 'Artist', kind: 'source', does: 'All of one artist', set: { artist: 'Kasei District' }, controls: [['artist', artists]], run: (_, s) => tracks.filter((t) => t.artist === s.artist) },
  album: { name: 'Album', kind: 'source', hidden: true, set: { id: '' }, run: (_, s) => albums.find((a) => a.id === s.id).tracks },
  rested: { name: 'Not played lately', kind: 'filter', does: 'Skip what you heard recently', set: { days: 90 }, controls: [['days', [7, 30, 90, 180, 365], 'for', 'days']], run: (l, s) => l.filter((t) => t.album.daysAgo >= s.days) },
  years: { name: 'Years', kind: 'filter', does: 'Before or after a year', set: { side: 'before', year: 2020 }, controls: [['side', ['before', 'after']], ['year', [2010, 2015, 2018, 2020, 2022, 2024]]], run: (l, s) => l.filter((t) => (s.side === 'before' ? t.album.year < s.year : t.album.year > s.year)) },
  hires: { name: '24-bit only', kind: 'filter', does: 'Only high-resolution files', run: (l) => l.filter((t) => t.album.hires) },
  length: { name: 'Track length', kind: 'filter', does: 'Short or long tracks', set: { side: 'under', min: 4 }, controls: [['side', ['under', 'over']], ['min', [2, 3, 4, 5], '', 'min']], run: (l, s) => l.filter((t) => (s.side === 'under' ? t.duration < s.min * 60 : t.duration > s.min * 60)) },
  shuffle: { name: 'Shuffle', kind: 'order', does: 'Mix up the order', set: { seed: 1 }, run: (l, s) => shuffled(l, s.seed) },
  sort: { name: 'Sort', kind: 'order', does: 'Put them in order', set: { by: 'least played' }, controls: [['by', Object.keys(sortBy)]], run: (l, s) => [...l].sort(sortBy[s.by]) },
  turns: { name: 'Take turns', kind: 'order', does: 'One from each cable, in turn', run: (_, _s, lists) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i])).flat().filter(Boolean) },
  limit: { name: 'Stop after', kind: 'order', does: 'Keep only the first few', set: { n: 20 }, controls: [['n', [5, 10, 20, 50, 100], '', 'tracks']], run: (l, s) => l.slice(0, s.n) },
  out: { name: 'Playlist', kind: 'out', does: 'Name it and play it', set: { name: 'New playlist' }, run: (l) => l },
}
const KINDS = [['source', 'Start with'], ['filter', 'Let through'], ['order', 'Arrange'], ['out', 'Finish']]

export default (root) => {
  let n = 0
  let nodes = []
  let wires = [] // [from id, to id]
  let sel = null
  const els = new Map()
  const past = []
  const view = { x: 0, y: 0, z: 1 }

  root.innerHTML = `
    <aside class="kit"></aside>
    <section class="board" aria-label="Patch canvas"><div class="world"><svg class="cables"></svg></div>
      <div class="tools"><button data-do="undo">Undo</button><button data-do="fit">Fit to view</button></div></section>
    <aside class="result"><header><h2></h2><p></p><button class="go">Play</button></header><ol></ol></aside>
    <div class="shelf" aria-label="Albums"></div>`
  root.append(playerBar())
  const board = root.querySelector('.board'), world = root.querySelector('.world'), cables = root.querySelector('.cables')
  const $ = (s) => root.querySelector(s)
  const node = (id) => nodes.find((x) => x.id === id)

  // ---- changes, with undo
  const save = () => { past.push(JSON.stringify({ nodes, wires, sel })); if (past.length > 100) past.shift() }
  const undo = () => { if (!past.length) return; ({ nodes, wires, sel } = JSON.parse(past.pop())); for (const e of els.values()) e.remove(); els.clear(); draw() }
  const make = (type, x, y, set = {}) => { const m = { id: ++n, type, x, y, set: { ...TYPES[type].set, ...set } }; nodes.push(m); return m }
  const upstream = (id, of) => id === of || wires.some(([a, b]) => b === of && upstream(id, a))
  const fits = (a, b) => a !== b && TYPES[node(b).type].kind !== 'source' && TYPES[node(a).type].kind !== 'out' && !upstream(b, a) && !wires.some(([x, y]) => x === a && y === b)
  const remove = (id) => {
    save()
    // Close the gap, so taking a module out doesn't break the chain.
    const from = wires.filter((w) => w[1] === id).map((w) => w[0]), to = wires.filter((w) => w[0] === id).map((w) => w[1])
    nodes = nodes.filter((x) => x.id !== id)
    wires = wires.filter((w) => !w.includes(id))
    for (const a of from) for (const b of to) if (fits(a, b)) wires.push([a, b])
    els.get(id).remove(); els.delete(id)
    sel = to[0] ?? from[0] ?? null
    draw()
    els.get(sel)?.focus({ preventScroll: true })
  }
  const free = (x, y) => { while (nodes.some((m) => Math.abs(m.x - x) < WIDE && Math.abs(m.y - y) < 96)) y += 110; return y }
  /** From the kit: slot in after the selected module. */
  const add = (type, set) => {
    save()
    const s = sel && node(sel), kind = TYPES[type].kind
    if (s && kind === 'source') {
      const m = make(type, s.x - 250, free(s.x - 250, s.y), set)
      if (fits(m.id, s.id)) wires.push([m.id, s.id])
      sel = m.id
    } else if (s && TYPES[s.type].kind !== 'out') {
      const after = kind === 'out' ? [] : wires.filter((w) => w[0] === s.id)
      const m = make(type, s.x + 250, s.y, set)
      if (after.length) for (const d of nodes) if (d !== m && upstream(s.id, d.id) && d !== s) d.x += 250
      m.y = free(m.x, m.y - 0.01)
      wires = wires.filter((w) => !after.includes(w))
      wires.push([s.id, m.id], ...after.map((w) => [m.id, w[1]]))
      sel = m.id
    } else if (s && kind !== 'out') {
      // A playlist is the end of the line, so slot in just before it.
      const into = wires.filter((w) => w[1] === s.id), m = make(type, s.x, s.y, set)
      s.x += 250; s.y = free(s.x, s.y)
      wires = wires.filter((w) => !into.includes(w))
      wires.push(...into.map((w) => [w[0], m.id]), [m.id, s.id])
      sel = m.id
    } else {
      const b = board.getBoundingClientRect(), p = toWorld(b.left + b.width / 2, b.top + b.height / 3)
      sel = make(type, p.x - WIDE / 2, free(p.x - WIDE / 2, p.y), set).id
    }
    draw(); reveal(node(sel))
  }

  // ---- working out what gets through
  let memo
  const out = (id) => {
    if (!memo.has(id)) {
      const m = node(id), lists = wires.filter((w) => w[1] === id).map((w) => out(w[0]))
      const into = [...new Set(lists.flat())]
      memo.set(id, { into, got: [...new Set(TYPES[m.type].run(into, m.set, lists))] })
    }
    return memo.get(id).got
  }

  // ---- view
  const toWorld = (cx, cy) => { const b = board.getBoundingClientRect(); return { x: (cx - b.left - view.x) / view.z, y: (cy - b.top - view.y) / view.z } }
  const place = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`; board.style.setProperty('--gx', `${view.x}px`); board.style.setProperty('--gy', `${view.y}px`); board.style.setProperty('--gz', `${28 * view.z}px`) }
  const fit = () => {
    if (!nodes.length) return
    const x0 = Math.min(...nodes.map((m) => m.x)), y0 = Math.min(...nodes.map((m) => m.y)), x1 = Math.max(...nodes.map((m) => m.x + WIDE)), y1 = Math.max(...nodes.map((m) => m.y + 110))
    const w = board.clientWidth, h = board.clientHeight
    view.z = Math.min(1.1, (w - 70) / (x1 - x0), (h - 110) / (y1 - y0))
    view.x = (w - (x0 + x1) * view.z) / 2; view.y = (h - 40 - (y0 + y1) * view.z) / 2 + 40
    place()
  }
  const reveal = (m) => {
    const l = m.x * view.z + view.x, t = m.y * view.z + view.y
    if (l < 10 || t < 50 || l + WIDE * view.z > board.clientWidth - 10 || t + 110 * view.z > board.clientHeight - 10) fit()
  }

  // ---- drawing
  const colour = (id) => {
    const m = node(id)
    if (m.type === 'album') return albums.find((a) => a.id === m.set.id).palette[0]
    if (TYPES[m.type].kind === 'source') return ['#ffb02e', '#ff4f8b', '#35e0c2', '#8d7bff', '#ff7847', '#4db8ff', '#c6f04b'][(m.type === 'genre' ? genres.indexOf(m.set.genre) : m.id) % 7]
    const from = wires.find((w) => w[1] === id)
    return from ? colour(from[0]) : '#8a8f9c'
  }
  const curve = (x0, y0, x1, y1) => { const w = x1 - x0, d = w > 0 ? Math.max(14, w * 0.42) : 90, sag = 16 + Math.abs(w) * 0.09; return `M${x0} ${y0}C${x0 + d} ${y0 + sag} ${x1 - d} ${y1 + sag} ${x1} ${y1}` }
  const path = (cls, d, col) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', cls); p.setAttribute('d', d); if (col) p.style.stroke = col; return p }

  const build = (m) => {
    const T = TYPES[m.type]
    const e = el(`<article class="mod ${T.kind}" tabindex="0"><header><b></b><button class="x" aria-label="Remove">×</button></header><div class="face"></div><output></output>${T.kind === 'source' ? '' : '<i class="jack in"></i>'}${T.kind === 'out' ? '' : '<i class="jack out" title="Drag to another module"></i>'}</article>`)
    e.querySelector('b').textContent = T.name
    const face = e.querySelector('.face')
    if (m.type === 'album') { const a = albums.find((x) => x.id === m.set.id); face.innerHTML = `<img alt="" draggable="false" src="${a.coverUrl}"><span>${a.title}</span>` }
    else if (m.type === 'out') { const i = el('<input type="text" aria-label="Playlist name" maxlength="40">'); i.value = m.set.name; i.onfocus = save; i.oninput = () => { m.set.name = i.value; side() }; face.append(i) }
    else if (m.type === 'shuffle') { const b = el('<button>Shuffle again</button>'); b.onclick = () => { save(); m.set.seed++; draw() }; face.append(b) }
    else for (const [key, list, before = '', after = ''] of T.controls ?? []) {
      const s = el(`<label>${before} <select aria-label="${T.name}: ${key}">${list.map((v) => `<option>${v}</option>`).join('')}</select> ${after}</label>`)
      const box = s.querySelector('select')
      box.value = m.set[key]
      box.onchange = () => { save(); m.set[key] = typeof list[0] === 'number' ? Number(box.value) : box.value; draw() }
      face.append(s)
    }
    if (!face.childNodes.length) face.textContent = T.does
    e.querySelector('.x').onclick = () => remove(m.id)
    e.onfocus = () => { if (sel !== m.id) { sel = m.id; draw() } }
    e.dataset.id = m.id
    world.append(e)
    els.set(m.id, e)
    return e
  }

  let loose = null // a cable being dragged
  const draw = () => {
    memo = new Map()
    for (const m of nodes) {
      const e = els.get(m.id) ?? build(m), got = out(m.id), into = memo.get(m.id).into
      e.style.left = `${m.x}px`; e.style.top = `${m.y}px`
      e.style.setProperty('--c', colour(m.id))
      e.classList.toggle('sel', m.id === sel)
      e.classList.toggle('can', !!loose && fits(loose.from, m.id))
      e.classList.toggle('cannot', !!loose && loose.from !== m.id && !fits(loose.from, m.id))
      const plugged = TYPES[m.type].kind === 'source' || wires.some((w) => w[1] === m.id)
      e.querySelector('output').textContent = !plugged ? 'Nothing plugged in' : TYPES[m.type].kind === 'filter' ? `${got.length} of ${into.length} get through` : `${got.length} tracks`
    }
    cables.replaceChildren()
    for (const w of wires) {
      const a = node(w[0]), b = node(w[1]), d = curve(a.x + WIDE, a.y + JACK, b.x, b.y + JACK), g = document.createElementNS(NS, 'g')
      g.append(path('edge', d), path('core', d, colour(a.id)), path('hit', d))
      const tip = document.createElementNS(NS, 'title'); tip.textContent = 'Click to unplug'; g.append(tip)
      g.onclick = () => { save(); wires = wires.filter((x) => x !== w); draw() }
      cables.append(g)
    }
    if (loose) { const a = node(loose.from), d = curve(a.x + WIDE, a.y + JACK, loose.x, loose.y); cables.append(path('edge', d), path('core', d, colour(a.id))) }
    $('[data-do=undo]').disabled = !past.length
    side()
  }

  let listed = []
  const side = () => {
    const m = node(sel) ?? nodes.find((x) => x.type === 'out')
    listed = m ? out(m.id) : []
    const box = $('.result')
    box.style.setProperty('--c', m ? colour(m.id) : '#888')
    $('.result h2').textContent = !m ? 'Nothing here yet' : m.type === 'out' ? m.set.name || 'Untitled' : `After “${m.type === 'album' ? albums.find((a) => a.id === m.set.id).title : TYPES[m.type].name}”`
    $('.result p').textContent = listed.length ? `${listed.length} tracks, ${long(total(listed))}` : m ? 'No tracks get this far' : 'Add something from the left'
    $('.result .go').disabled = !listed.length
    $('.result ol').innerHTML = listed.slice(0, 80).map((t, i) => `<li><button data-i="${i}"><img alt="" loading="lazy" src="${t.album.coverUrl}"><span><b>${t.title}</b>${t.artist}, ${t.album.year}</span><i>${time(t.duration)}</i></button></li>`).join('') + (listed.length > 80 ? `<li class="more">and ${listed.length - 80} more</li>` : '')
  }
  $('.result .go').onclick = () => player.play(listed)
  $('.result ol').onclick = (e) => { const b = e.target.closest('button'); if (b) player.play(listed, Number(b.dataset.i)) }

  // ---- pointer: move modules, pull cables, pan
  const track = (move, done) => {
    const up = (e) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); done?.(e) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const under = (e) => { const m = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.mod'); return m ? Number(m.dataset.id) : null }
  const menu = (e, from) => {
    const b = board.getBoundingClientRect(), p = toWorld(e.clientX, e.clientY)
    const box = el(`<div class="menu">${Object.entries(TYPES).filter(([, T]) => T.kind !== 'source').map(([id, T]) => `<button data-t="${id}">${T.name}</button>`).join('')}</div>`)
    box.style.left = `${Math.min(e.clientX - b.left, b.width - 180)}px`
    board.append(box)
    box.style.top = `${Math.max(4, Math.min(e.clientY - b.top, b.height - box.offsetHeight - 4))}px`
    box.querySelector('button').focus()
    const shut = () => { box.remove(); removeEventListener('pointerdown', away, true) }
    const away = (x) => { if (!box.contains(x.target)) shut() }
    addEventListener('pointerdown', away, true)
    box.onkeydown = (x) => { if (x.key === 'Escape') shut() }
    box.onclick = (x) => { const t = x.target.dataset.t; if (!t) return; shut(); save(); const m = make(t, p.x, p.y - JACK); wires.push([from, m.id]); sel = m.id; draw() }
  }
  board.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button,select,input,.menu,.hit')) return
    const id = under(e)
    if (e.target.classList.contains('out') && id) {
      e.preventDefault()
      loose = { from: id, ...toWorld(e.clientX, e.clientY) }; draw()
      return track((v) => { Object.assign(loose, toWorld(v.clientX, v.clientY)); draw() }, (v) => {
        const to = under(v), from = loose.from
        loose = null
        if (to && fits(from, to)) { save(); wires.push([from, to]) }
        draw()
        if (!to && v.type === 'pointerup' && board.contains(document.elementFromPoint(v.clientX, v.clientY))) menu(v, from)
      })
    }
    if (id) {
      const m = node(id), from = { x: m.x, y: m.y }, at = toWorld(e.clientX, e.clientY)
      let moved = false
      if (sel !== id) { sel = id; draw() }
      return track((v) => {
        const p = toWorld(v.clientX, v.clientY)
        if (!moved && Math.hypot(p.x - at.x, p.y - at.y) < 4) return
        if (!moved) { save(); moved = true }
        m.x = from.x + p.x - at.x; m.y = from.y + p.y - at.y; draw()
      })
    }
    const s = { x: view.x - e.clientX, y: view.y - e.clientY }
    board.classList.add('pan')
    track((v) => { view.x = s.x + v.clientX; view.y = s.y + v.clientY; place() }, () => board.classList.remove('pan'))
  })
  board.addEventListener('wheel', (e) => {
    e.preventDefault()
    const p = toWorld(e.clientX, e.clientY), b = board.getBoundingClientRect()
    view.z = Math.min(1.8, Math.max(0.35, view.z * Math.exp(-e.deltaY / 700)))
    view.x = e.clientX - b.left - p.x * view.z; view.y = e.clientY - b.top - p.y * view.z
    place()
  }, { passive: false })
  addEventListener('keydown', (e) => {
    const typing = e.target.matches('input[type=text],select')
    if (!typing && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo() }
    if (e.target.matches('.mod')) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(Number(e.target.dataset.id)) }
      const d = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, -14], ArrowDown: [0, 14] }[e.key]
      if (d) { e.preventDefault(); if (!e.repeat) save(); const m = node(Number(e.target.dataset.id)); m.x += d[0]; m.y += d[1]; draw() }
    }
  })
  $('.tools').onclick = (e) => ({ undo, fit })[e.target.dataset.do]?.()

  // ---- the kit and the album shelf
  $('.kit').innerHTML = KINDS.map(([k, title]) => `<h3>${title}</h3>${Object.entries(TYPES).filter(([, T]) => T.kind === k && !T.hidden).map(([id, T]) => `<button class="${k}" data-t="${id}" title="${T.does}">${T.name}</button>`).join('')}`).join('') + '<p>Slots into the chain at the selected module. Or pull a cable from any jack.</p>'
  $('.kit').onclick = (e) => { const t = e.target.closest('button')?.dataset.t; if (t) add(t) }
  $('.shelf').innerHTML = albums.map((a) => `<button data-id="${a.id}" title="${a.title}, ${a.artist}" aria-label="Add ${a.title}"><img alt="" draggable="false" src="${a.coverUrl}"></button>`).join('')
  let dropped = false
  $('.shelf').onclick = (e) => { const b = e.target.closest('button'); if (b && !dropped) add('album', { id: b.dataset.id }); dropped = false }
  $('.shelf').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button')
    dropped = false
    if (!b || e.button || e.pointerType === 'touch') return
    let ghost
    const over = () => root.querySelectorAll('.mod.can').forEach((m) => m.classList.remove('can'))
    track((v) => {
      if (!ghost && Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 6) return
      if (!ghost) { ghost = el(`<img class="ghost" alt="" src="${b.firstElementChild.src}">`); document.body.append(ghost) }
      ghost.style.translate = `${v.clientX - 32}px ${v.clientY - 32}px`
      over()
      const id = under(v)
      if (id && TYPES[node(id).type].kind !== 'source') els.get(id).classList.add('can')
    }, (v) => {
      if (!ghost) return
      ghost.remove(); over(); dropped = true
      setTimeout(() => (dropped = false))
      const at = document.elementFromPoint(v.clientX, v.clientY)
      if (v.type !== 'pointerup' || !board.contains(at)) return
      const id = under(v), p = toWorld(v.clientX, v.clientY)
      save()
      const hit = id && TYPES[node(id).type].kind !== 'source' ? node(id) : null
      const m = hit ? make('album', hit.x - 250, free(hit.x - 250, hit.y + 110), { id: b.dataset.id }) : make('album', p.x - WIDE / 2, p.y - 40, { id: b.dataset.id })
      if (hit) wires.push([m.id, hit.id])
      sel = m.id
      draw(); reveal(m)
    })
  })

  // ---- a patch to start from
  const m = (...a) => make(...a).id
  const jazz = m('genre', 0, 0), old = m('rested', 250, 0, { days: 30 }), amb = m('genre', 0, 150, { genre: 'Ambient' }), yr = m('years', 250, 150, { side: 'after', year: 2015 })
  const turns = m('turns', 500, 70), lim = m('limit', 750, 70), late = m('out', 1000, 70, { name: 'Late writing' })
  const tech = m('genre', 0, 310, { genre: 'Techno' }), extra = m('album', 250, 310, { id: by('Moonlit Protocol').id }), shuf = m('shuffle', 500, 310), raid = m('out', 750, 310, { name: 'Raid night' })
  wires = [[jazz, old], [amb, yr], [old, turns], [yr, turns], [turns, lim], [lim, late], [tech, shuf], [extra, shuf], [shuf, raid]]
  sel = late
  draw(); fit()
  if (view.z < 0.62) { // too small to read: start on the playlist end instead
    view.z = 0.62; view.x = board.clientWidth - (1000 + WIDE + 24) * view.z; view.y = board.clientHeight / 2 - 230 * view.z; place()
  }
  player.play(out(late)); player.t = 42; player.tell()
  addEventListener('resize', fit)
}
