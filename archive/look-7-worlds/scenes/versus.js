// Artists as a fighting game roster. Pick one, or pick two and let them fight over the queue.
import './versus.css'
import art from '../lunaris.png'
import { fighter } from '../fighters.js'
import { albums, artists, dock, fillShelf, icon, long, player, shuffled, time, total } from '../shared.js'

export default async (root) => {
  await fillShelf()
  const cast = artists.map((name, i) => {
    const own = albums.filter((a) => a.artist === name).sort((a, b) => b.plays - a.plays), all = own.flatMap((a) => a.tracks), plays = own.reduce((s, a) => s + a.plays, 0), last = Math.min(...own.map((a) => a.daysAgo))
    return { name, i, own, all, plays, last, col: own[0].palette[0], col2: own[0].palette[1], top: shuffled(own[0].tracks, 3).slice(0, 4), face: name === 'Lunaris' ? `<img class="fighter" alt="Lunaris" draggable="false" src="${art}">` : fighter(name, own[0]) }
  })
  const most = Math.max(...cast.map((c) => c.plays)), deep = Math.max(...cast.map((c) => c.all.length))
  const stats = (c) => [['Loved', c.plays / most, `${c.plays} plays`], ['Deep', c.all.length / deep, `${c.all.length} tracks`], ['Fresh', Math.max(0.04, 1 - c.last / 120), c.last ? `${c.last} days ago` : 'today'], ['Pure', c.own.filter((a) => a.hires).length / c.own.length, `${Math.round((c.own.filter((a) => a.hires).length / c.own.length) * 100)}% high-res`]]
  let at = artists.indexOf('Kasei District'), one = null, two = null, bias = 50, mix = [], seed = 1

  root.innerHTML = `<div class="ring2"><div class="side2 left"></div><div class="side2 right"></div><h1 class="call" aria-live="polite"></h1>
      <div class="roster" role="group" aria-label="Artists">${cast.map((c) => `<button data-i="${c.i}" aria-label="${c.name}" style="--a:${c.col};--b:${c.col2}"><span><img class="bg" alt="" src="${c.own[0].coverUrl}">${c.face}</span></button>`).join('')}</div>
      <div class="keys2"></div>
      <div class="fight" hidden></div></div>`
  root.append(dock(root))
  const $ = (s) => root.querySelector(s), cells = [...root.querySelectorAll('.roster button')]
  const splash = (c) => `<div class="burst" style="background-image:url(${c.own[0].coverUrl})"></div><div class="who3">${c.face}</div>
    <div class="card3"><h2>${c.name}</h2><dl>${stats(c).map(([n, v, t]) => `<dt>${n}</dt><dd><i style="width:${Math.max(4, v * 100)}%"></i><span>${t}</span></dd>`).join('')}</dl>
    <div class="moves"><h3>Signature moves</h3>${c.top.map((t, k) => `<button data-c="${c.i}" data-m="${k}">${icon.play}<b>${t.title}</b><u>${time(t.duration)}</u></button>`).join('')}</div></div>`
  const put = (sel, c) => { const b = $(sel); if (b.dataset.c === String(c?.i ?? '')) return; b.dataset.c = c?.i ?? ''; b.innerHTML = c ? splash(c) : '<div class="who3 empty">?</div>'; if (c) { b.style.setProperty('--a', c.col); b.style.setProperty('--b', c.col2) } b.classList.remove('in'); void b.offsetWidth; b.classList.add('in') }

  const draw = () => {
    const c = cast[at]
    put('.left', one ?? c); put('.right', one ? two ?? (c === one ? null : c) : null)
    cells.forEach((b, i) => { b.classList.toggle('cur', i === at); b.classList.toggle('p1', cast[i] === one); b.classList.toggle('p2', cast[i] === two); b.tabIndex = i === at ? 0 : -1 })
    $('.call').textContent = one ? 'Who are they up against?' : 'Choose your artist'
    $('.keys2').innerHTML = one ? `<button data-do="solo">${icon.play}Just play ${one.name}</button><button data-do="any">Surprise me</button><button data-do="back">Back</button>` : `<button data-do="ok">Pick ${c.name}</button><button data-do="any">Surprise me</button>`
    root.classList.toggle('second', !!one)
    $('.fight').hidden = !two; $('.ring2').classList.toggle('vs', !!two)
  }
  const makeMix = () => {
    const a = shuffled(one.all, seed), b = shuffled(two.all, seed + 1), out = []
    for (let i = 0, owed = 0; i < 16; i++) { owed += bias / 100; const l = owed >= 0.5 && a.length ? (owed -= 1, a) : b; out.push(l.shift() ?? a.shift()) }
    mix = out.filter(Boolean)
  }
  const fight = () => {
    makeMix()
    const side = (c) => total(mix.filter((t) => t.artist === c.name))
    $('.fight').innerHTML = `<div class="hp"><div class="h1"><b>${one.name}</b><i><u></u></i></div><strong>VS</strong><div class="h2"><b>${two.name}</b><i><u></u></i></div></div>
      <div class="mixer"><label for="bias">Who gets more of the queue?</label><input id="bias" type="range" min="10" max="90" value="${bias}" style="--v:${bias}%;--a:${one.col};--b:${two.col}"><div class="odds"><span>${one.name}: ${long(side(one))}</span><span>${two.name}: ${long(side(two))}</span></div>
      <ol>${mix.map((t, i) => `<li class="${t.artist === one.name ? 'w1' : 'w2'}"><button data-q="${i}"><img alt="" src="${t.album.coverUrl}"><b>${t.title}</b><u>${time(t.duration)}</u></button></li>`).join('')}</ol>
      <div class="keys3"><button data-do="fight" class="go2">Fight</button><button data-do="again">Rematch</button><button data-do="back">Back</button></div></div>`
    $('.fight').style.setProperty('--a', one.col); $('.fight').style.setProperty('--b', two.col)
    $('#bias').oninput = (e) => { bias = +e.target.value; fight(); $('#bias').focus() }
    health()
  }
  // Health is how much music each side has left to play.
  const health = () => {
    if (!two || !mix.length) return
    const run = player.queue.length === mix.length && player.queue[0] === mix[0]
    ;[one, two].forEach((c, k) => { const all = total(mix.filter((t) => t.artist === c.name)), gone = run ? total(mix.slice(0, player.i).filter((t) => t.artist === c.name)) + (player.track.artist === c.name ? player.t : 0) : 0; const u = root.querySelectorAll('.hp u')[k]; if (u) u.style.width = `${(1 - gone / all) * 100}%` })
    root.querySelectorAll('.fight li button').forEach((b, i) => b.classList.toggle('on', run && i === player.i))
  }
  const choose = () => { const c = cast[at]; if (!one) one = c; else if (c !== one) { two = c; seed = Date.now(); bias = 50; draw(); return fight() } draw() }
  const acts = {
    ok: choose, solo: () => player.play(shuffled(one.all, Date.now())), any: () => { let n; do n = Math.floor(Math.random() * cast.length); while (n === at || cast[n] === one); at = n; draw(); cells[at].focus({ preventScroll: true }) },
    back: () => { if (two) two = null; else one = null; draw(); cells[at].focus({ preventScroll: true }) },
    fight: () => { player.play(mix); health() }, again: () => { seed = Date.now(); fight() },
  }
  const step2 = (dx, dy) => {
    const b = cells[at].getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
    let best = null
    cells.forEach((c, i) => { const r = c.getBoundingClientRect(), ex = r.x + r.width / 2 - x, ey = r.y + r.height / 2 - y, along = ex * dx + ey * dy, off = Math.abs(ex * dy) + Math.abs(ey * dx); if (i !== at && along > 5) { const s = along + off * 2.5; if (!best || s < best.s) best = { i, s } } })
    if (best) { at = best.i; draw(); cells[at].focus({ preventScroll: true }) }
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b?.dataset
    if (!b) return
    if (d.do) acts[d.do]()
    else if (d.i) { at = +d.i; choose() }
    else if (d.m) player.play(cast[d.c].top, +d.m)
    else if (d.q) { player.play(mix, +d.q); health() }
  })
  $('.roster').addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b && e.pointerType === 'mouse' && +b.dataset.i !== at) { at = +b.dataset.i; draw() } })
  const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && one) return acts.back()
    if (two || e.target.closest('input')) return
    if (DIR[e.key]) { e.preventDefault(); step2(...DIR[e.key]) }
    else if (e.key === 'Enter' && !e.target.closest('button')) choose()
  })
  // A controller: stick or d-pad to move, bottom button to pick, right button to go back.
  let held = ''
  const pad = () => {
    const p = [...navigator.getGamepads()].find(Boolean)
    if (!p) return
    const on = (i) => p.buttons[i]?.pressed, [x, y] = p.axes
    const k = on(14) || x < -0.6 ? 'ArrowLeft' : on(15) || x > 0.6 ? 'ArrowRight' : on(12) || y < -0.6 ? 'ArrowUp' : on(13) || y > 0.6 ? 'ArrowDown' : on(0) ? 'ok' : on(1) ? 'back' : ''
    if (k !== held) { held = k; if (k === 'ok') two ? acts.fight() : choose(); else if (k === 'back') { if (one) acts.back() } else if (k && !two) step2(...DIR[k]) }
  }
  let polling
  addEventListener('gamepadconnected', () => { polling ??= setInterval(pad, 33) })

  player.play(cast[at].own[0].tracks); player.t = 33
  player.subs.add(health)
  draw(); cells[at].focus({ preventScroll: true })
}
