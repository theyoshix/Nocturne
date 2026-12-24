// Build the player out of parts. The hull grows around whatever you bolt on.
import { albums, by, el, everyFrame, fillShelf, fitted, follow, icon, levels, player, seekWave, shuffled, time, tracks, transport } from '../shared.js'

const sub = (f) => { player.subs.add(f); f(); return () => player.subs.delete(f) }
// Each part: name, size in cells, and what it is. `live` parts draw every frame.
const PARTS = {
  cover: ['Cover slot', 3, 3, (b) => { const i = el('<img alt="" draggable="false">'); b.append(i); return sub(() => { const u = player.track.album.coverUrl; if (i.src !== u) i.src = u }) }],
  screen: ['Screen', 5, 1, (b) => { b.innerHTML = '<b></b><span></span>'; return sub(() => { const t = player.track; b.firstChild.textContent = t.title; b.lastChild.textContent = `${t.artist}  ${time(player.t)}` }) }],
  keys: ['Transport', 3, 1, (b) => { b.append(transport()) }],
  slam: ['Big switch', 2, 2, (b) => { const k = el('<button aria-label="Play or pause"></button>'); k.onclick = () => player.toggle(); b.append(k); return sub(() => { k.ariaPressed = String(player.on); k.innerHTML = player.on ? icon.pause : icon.play }) }],
  wave: ['Seek strip', 6, 1, (b) => { b.append(seekWave()) }],
  dial: ['Volume dial', 2, 2, (b) => {
    const k = el('<button role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100"><i></i><u></u></button>'); b.append(k)
    const turn = (v) => { player.vol = Math.max(0, Math.min(100, Math.round(v))); player.tell() }
    k.onpointerdown = (e) => { const s = { x: e.clientX, y: e.clientY, v: player.vol }; follow((m) => turn(s.v + (s.y - m.clientY + m.clientX - s.x) * 0.6)) }
    k.onkeydown = (e) => { const d = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key]; if (d) { e.preventDefault(); turn(player.vol + d) } }
    return sub(() => { k.style.setProperty('--v', player.vol); k.lastChild.textContent = player.vol; k.ariaValueNow = player.vol })
  }],
  needles: ['Needles', 4, 2, (b) => { b.innerHTML = '<canvas></canvas>' }, (cv, t, m) => {
    const [c, w, h] = fitted(cv), lv = levels(8, t || 2)
    for (const k of [0, 1]) {
      const want = lv[k * 2] * 0.75 + lv[k + 3] * 0.3; m[k] = (m[k] ?? 0) + (want - (m[k] ?? 0)) * (t ? 0.22 : 1)
      const x = w * (0.25 + k * 0.5), y = h * 1.02, r = Math.min(w * 0.22, h * 0.86)
      c.fillStyle = '#f5ecd2'; c.fillRect(x - w * 0.23, 6, w * 0.46, h - 12)
      for (let i = 0; i <= 10; i++) { const g = -Math.PI / 2 + (i / 10 - 0.5) * 1.7; c.strokeStyle = i > 7 ? '#e0231c' : '#17171c'; c.lineWidth = i > 7 ? 4 : 2.5; c.beginPath(); c.moveTo(x + Math.cos(g) * r * 0.82, y + Math.sin(g) * r * 0.82); c.lineTo(x + Math.cos(g) * r, y + Math.sin(g) * r); c.stroke() }
      const g = -Math.PI / 2 + (Math.min(1, m[k]) - 0.5) * 1.7
      c.strokeStyle = '#17171c'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(g) * r * 0.95, y + Math.sin(g) * r * 0.95); c.stroke()
    }
  }],
  leds: ['Light bars', 4, 2, (b) => { b.innerHTML = '<canvas></canvas>' }, (cv, t) => { const [c, w, h] = fitted(cv), n = Math.floor(w / 13), rows = Math.floor(h / 8), [a, b] = player.track.album.palette; levels(n, t || 2).forEach((v, i) => { for (let j = 0; j < rows; j++) { c.fillStyle = j / rows < v ? (j / rows > 0.6 ? '#fff' : j / rows > 0.32 ? b : a) : '#ffffff14'; c.fillRect((i * w) / n + 1, h - j * 8 - 7, w / n - 3, 5) } }) }],
  horn: ['Speaker', 3, 3, (b) => { b.innerHTML = '<i></i><i></i><i></i>' }, (box, t) => box.parentNode.style.setProperty('--b', t ? levels(8, t)[0] : 0)],
  shelf: ['Album rack', 5, 2, (b) => {
    const list = shuffled(albums, 12).slice(0, 10)
    b.innerHTML = list.map((a) => `<button data-id="${a.id}" title="${a.title}, ${a.artist}" aria-label="Play ${a.title}"><img alt="" draggable="false" src="${a.coverUrl}"></button>`).join('')
    b.onclick = (e) => { const k = e.target.closest('button'); if (k) player.play(albums.find((a) => a.id === k.dataset.id).tracks) }
  }],
  next: ['Up next', 3, 3, (b) => { b.onclick = (e) => { const k = e.target.closest('button'); if (k) player.go(+k.dataset.k) }; let was; return sub(() => { const key = `${player.i}/${player.queue.length}/${player.queue[0].id}`; if (key === was) return; was = key; b.innerHTML = player.queue.slice(player.i + 1, player.i + 6).map((t, i) => `<button data-k="${i + 1}">${t.title}</button>`).join('') || '<span>Nothing queued</span>' }) }],
  lever: ['Shuffle lever', 1, 2, (b) => { const k = el('<button aria-label="Shuffle what is next" aria-pressed="false"><i></i></button>'); k.onclick = () => { const on = k.ariaPressed !== 'true'; k.ariaPressed = String(on); if (on) { player.queue = [...player.queue.slice(0, player.i + 1), ...shuffled(player.queue.slice(player.i + 1), Date.now())]; player.tell() } }; b.append(k) }],
  fan: ['Cooling fan', 2, 2, (b) => { b.innerHTML = '<svg viewBox="-50 -50 100 100"><g>' + [0, 1, 2, 3, 4].map((i) => `<path transform="rotate(${i * 72})" d="M0 -8C-22 -20 -20 -42 4 -44C14 -34 12 -18 6 -5Z"/>`).join('') + '<circle r="10"/></g></svg>' }],
  plate: ['Hazard plate', 2, 1, () => {}],
  spike: ['Spikes', 3, 1, (b) => { b.innerHTML = '<svg viewBox="0 0 90 30" preserveAspectRatio="none"><path d="M0 30L9 2 18 30 27 2 36 30 45 2 54 30 63 2 72 30 81 2 90 30Z"/></svg>' }],
}
const HULLS = { Gunmetal: ['#3b4252', '#171a22'], Bone: ['#efe6d0', '#a69c84'], Toxic: ['#d9ff2e', '#6f9a00'], Blood: ['#e0142c', '#4d0610'], Violet: ['#8b4dff', '#2a0c66'], Black: ['#22222a', '#050507'] }
const GLOWS = ['#ff2e88', '#25f4ee', '#e8ff47', '#ff7a1a', '#9b5cff', '#ffffff']
const BUILDS = {
  Brute: ['Gunmetal', '#ff2e88', [['cover', 3, 1], ['screen', 6, 1], ['needles', 6, 2], ['slam', 10, 2], ['wave', 3, 4], ['keys', 9, 4], ['horn', 0, 2], ['horn', 12, 2], ['shelf', 4, 5], ['plate', 1, 1], ['plate', 12, 1], ['lever', 11, 5]]],
  Crab: ['Blood', '#ff7a1a', [['cover', 6, 2], ['leds', 2, 2], ['leds', 9, 2], ['wave', 4, 5], ['keys', 6, 6], ['slam', 1, 4], ['dial', 12, 4], ['spike', 1, 1], ['spike', 11, 1], ['screen', 5, 1], ['fan', 2, 6], ['fan', 11, 6]]],
  Spine: ['Toxic', '#25f4ee', [['screen', 1, 1], ['cover', 2, 2], ['slam', 5, 2], ['leds', 7, 3], ['wave', 5, 5], ['dial', 11, 4], ['next', 11, 1], ['plate', 3, 5], ['fan', 9, 1], ['keys', 6, 6], ['lever', 13, 4]]],
}

export default async (root) => {
  await fillShelf()
  let U = 60, parts = [], hull = 'Gunmetal', glow = GLOWS[0], build = false, uid = 0, sel = null
  const past = []
  root.innerHTML = `<div class="bay"><div class="rig3"><svg class="hull"><defs></defs><g></g></svg><div class="bits"></div></div></div>
    <header class="bench"><button class="mode"></button><div class="pre"><span>Start from</span>${Object.keys(BUILDS).map((k) => `<button data-b="${k}">${k}</button>`).join('')}</div><button class="undo">Undo</button></header>
    <aside class="bin"><h2>Parts</h2><div class="ps">${Object.entries(PARTS).map(([id, [n, w, h]]) => `<button data-p="${id}">${n}<i style="--w:${w};--h:${h}"></i></button>`).join('')}</div>
      <h2>Paint</h2><div class="sw1">${Object.entries(HULLS).map(([n, [a, b]]) => `<button data-h="${n}" title="${n}" aria-label="${n}" style="background:linear-gradient(135deg,${a},${b})"></button>`).join('')}</div>
      <h2>Glow</h2><div class="sw2">${GLOWS.map((g) => `<button data-g="${g}" aria-label="Glow ${g}" style="background:${g}"></button>`).join('')}</div></aside>`
  const $ = (s) => root.querySelector(s), bay = $('.bay'), bits = $('.bits')
  const size = (p) => PARTS[p.id].slice(1, 3)
  const cols = () => Math.floor((bay.clientWidth - 40) / U), rows = () => Math.floor((bay.clientHeight - 40) / U)
  const clash = (p, x, y) => { const [w, h] = size(p); return parts.some((o) => { if (o === p) return false; const [a, b] = size(o); return x < o.x + a && o.x < x + w && y < o.y + b && o.y < y + h }) }

  // ---- the hull: trace round the filled cells, then cut the corners
  const outline = () => {
    const has = new Set()
    for (const p of parts) { const [w, h] = size(p); for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) has.add(`${p.x + i},${p.y + j}`) }
    const from = new Map(), edge = (a, b) => { const k = a.join(); from.set(k, [...(from.get(k) ?? []), b]) }
    for (const k of has) {
      const [x, y] = k.split(',').map(Number)
      if (!has.has(`${x},${y - 1}`)) edge([x, y], [x + 1, y])
      if (!has.has(`${x + 1},${y}`)) edge([x + 1, y], [x + 1, y + 1])
      if (!has.has(`${x},${y + 1}`)) edge([x + 1, y + 1], [x, y + 1])
      if (!has.has(`${x - 1},${y}`)) edge([x, y + 1], [x, y])
    }
    let d = ''
    while (from.size) {
      const start = from.keys().next().value
      let at = start.split(',').map(Number), dir = null
      const loop = []
      do {
        const k = at.join(), outs = from.get(k)
        // Where two parts only touch at a corner, turn right to stay on this one.
        const i = outs.length > 1 && dir ? Math.max(0, outs.findIndex((o) => dir[0] * (o[1] - at[1]) - dir[1] * (o[0] - at[0]) > 0)) : 0
        const [to] = outs.splice(i, 1)
        if (!outs.length) from.delete(k)
        const nd = [to[0] - at[0], to[1] - at[1]]
        if (!dir || nd[0] !== dir[0] || nd[1] !== dir[1]) loop.push(at)
        at = to; dir = nd
      } while (at.join() !== start)
      const n = loop.length, c = 0.3
      const pts = loop.flatMap((p, i) => [loop[(i + n - 1) % n], loop[(i + 1) % n]].map((q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, k = Math.min(c, l / 2); return [(p[0] + ((q[0] - p[0]) / l) * k) * U, (p[1] + ((q[1] - p[1]) / l) * k) * U] }))
      d += `M${pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`
    }
    return d
  }
  const paint = () => {
    const [a, b] = HULLS[hull], d = outline()
    root.style.setProperty('--g', glow); root.style.setProperty('--h1', a); root.style.setProperty('--h2', b); root.style.setProperty('--u', `${U}px`)
    $('.hull defs').innerHTML = `<linearGradient id="hullf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
    $('.hull g').innerHTML = [[40, glow], [34, '#050507'], [27, 'url(#hullf)']].map(([w, c]) => `<path d="${d}" fill="${c}" stroke="${c}" stroke-width="${w}" stroke-linejoin="bevel"/>`).join('') + `<path d="${d}" fill="#0b0b10" stroke="#ffffff50" stroke-width="2"/>`
    for (const p of parts) {
      const [w, h] = size(p)
      p.el.style.cssText = `left:${p.x * U}px;top:${p.y * U}px;width:${w * U}px;height:${h * U}px`
      p.el.classList.toggle('sel', build && sel === p)
      p.el.querySelector('.box').inert = build
      p.el.querySelector('.off').hidden = !build
      p.el.tabIndex = build ? 0 : -1
    }
    root.classList.toggle('building', build)
    $('.mode').textContent = build ? 'Done, let me use it' : 'Rebuild it'
    $('.undo').disabled = !past.length
    root.querySelectorAll('[data-h]').forEach((x) => (x.ariaPressed = String(x.dataset.h === hull)))
    root.querySelectorAll('[data-g]').forEach((x) => (x.ariaPressed = String(x.dataset.g === glow)))
  }
  const centre = () => {
    if (!parts.length) return
    const x0 = Math.min(...parts.map((p) => p.x)), x1 = Math.max(...parts.map((p) => p.x + size(p)[0])), y0 = Math.min(...parts.map((p) => p.y)), y1 = Math.max(...parts.map((p) => p.y + size(p)[1]))
    $('.rig3').style.left = `${(bay.clientWidth - (x0 + x1) * U) / 2}px`; $('.rig3').style.top = `${(bay.clientHeight - (y0 + y1) * U) / 2 + 10}px`
  }

  // ---- parts on and off
  const mount = (id, x, y) => {
    const p = { id, x, y, key: ++uid, m: [] }, [name, , , make] = PARTS[id]
    p.el = el(`<div class="bit ${id}" aria-label="${name}"><div class="box"></div><button class="off" aria-label="Remove ${name}">${icon.close}</button></div>`)
    p.stop = make(p.el.firstChild)
    p.el.querySelector('.off').onclick = () => { save(); drop(p); paint() }
    p.el.onfocus = () => { if (build && sel !== p) { sel = p; paint() } }
    p.el.onpointerdown = (e) => {
      if (!build || e.button || e.target.closest('.off')) return
      e.preventDefault(); p.el.focus()
      const s = { x: e.clientX, y: e.clientY, px: p.x, py: p.y }
      let moved = false
      p.el.classList.add('held')
      follow((v) => {
        const nx = s.px + Math.round((v.clientX - s.x) / U), ny = s.py + Math.round((v.clientY - s.y) / U)
        if ((nx === p.x && ny === p.y) || clash(p, nx, ny)) return
        if (!moved) { save(); moved = true }
        p.x = nx; p.y = ny; paint()
      }, () => { p.el.classList.remove('held') })
    }
    p.el.onkeydown = (e) => {
      if (!build || e.target !== p.el) return
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (d) { e.preventDefault(); if (!clash(p, p.x + d[0], p.y + d[1])) { save(); p.x += d[0]; p.y += d[1]; paint() } }
      if (e.key === 'Delete' || e.key === 'Backspace') { save(); drop(p); paint() }
    }
    bits.append(p.el); parts.push(p)
    return p
  }
  const drop = (p) => { p.stop?.(); p.el.remove(); parts = parts.filter((o) => o !== p) }
  const state = () => JSON.stringify([hull, glow, parts.map((p) => [p.id, p.x, p.y])])
  const save = () => { past.push(state()); if (past.length > 80) past.shift() }
  const load = ([h, g, list], mid = true) => { for (const p of [...parts]) drop(p); hull = h; glow = g; for (const q of list) mount(...q); if (mid) { U = Math.max(30, Math.min(64, (bay.clientWidth - 70) / 15.4, (bay.clientHeight - 60) / 7.6)); centre() } paint() }
  // The free spot nearest the middle that touches what's already there.
  const add = (id) => {
    const [, w, h] = PARTS[id], fake = { id }
    const cx = parts.length ? parts.reduce((s, p) => s + p.x + size(p)[0] / 2, 0) / parts.length : 4, cy = parts.length ? parts.reduce((s, p) => s + p.y + size(p)[1] / 2, 0) / parts.length : 3
    const L = $('.rig3').offsetLeft, T = $('.rig3').offsetTop
    let best = null
    for (let y = -10; y < 22; y++) for (let x = -14; x < 32; x++) {
      if (clash(fake, x, y)) continue
      const seen = L + x * U > 16 && T + y * U > 16 && L + (x + w) * U < bay.clientWidth - 16 && T + (y + h) * U < bay.clientHeight - 16
      const touch = !parts.length || parts.some((o) => { const [a, b] = size(o); return (x < o.x + a && o.x < x + w && (y + h === o.y || o.y + b === y)) || (y < o.y + b && o.y < y + h && (x + w === o.x || o.x + a === x)) })
      const d = Math.hypot(x + w / 2 - cx, (y + h / 2 - cy) * 1.5) + (seen ? 0 : 50) + (touch ? 0 : 20)
      if (!best || d < best.d) best = { x, y, d }
    }
    save(); const p = mount(id, best.x, best.y); sel = p; paint(); p.el.focus({ preventScroll: true })
  }

  $('.mode').onclick = () => { build = !build; paint() }
  $('.undo').onclick = () => { if (past.length) load(JSON.parse(past.pop()), false) }
  $('.pre').onclick = (e) => { const b = e.target.dataset.b; if (b) { save(); load(BUILDS[b]) } }
  $('.bin').onclick = (e) => { const { p, h, g } = e.target.closest('button')?.dataset ?? {}; if (p) add(p); if (h) { save(); hull = h; paint() } if (g) { save(); glow = g; paint() } }
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('.undo').click() } })
  everyFrame((t) => { for (const p of parts) PARTS[p.id][4]?.(p.el.querySelector('canvas, i'), t, p.m) })

  let was
  player.play([...by('Overcast Disco').tracks, ...by('Afterimage').tracks]); player.t = 55
  player.subs.add(() => { const a = player.track.album; if (was !== a) { was = a; root.style.setProperty('--c', a.palette[0]); root.style.setProperty('--d', a.palette[1]) } }); player.tell()
  load(BUILDS.Brute)
  new ResizeObserver(() => { U = Math.max(30, Math.min(64, (bay.clientWidth - 70) / 15.4, (bay.clientHeight - 60) / 7.6)); centre(); paint() }).observe(bay)
}
