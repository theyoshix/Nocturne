// Every album opens as its own machine. Roll, repaint and resize them.
import { FINISHES, machine, SHAPES, skinOf } from '../machines.js'
import { albums, by, el, fillShelf, movable, player } from '../shared.js'

export default async (root) => {
  await fillShelf()
  root.innerHTML = `<div class="room"></div><section class="floor"></section>
    <aside class="edit"><h2></h2><div class="k shape"></div><div class="k fin"></div>
      <div class="do"><button data-do="roll">Roll the details</button><button data-do="swap">Shift the colours</button><button data-do="all">Surprise me</button><button data-do="shut">Put it away</button></div>
      <label>Size <input type="range" min="55" max="150"></label></aside>
    <footer class="rack" aria-label="Albums"></footer>`
  const $ = (s) => root.querySelector(s), floor = $('.floor')
  const out = new Map()
  let sel, z = 1
  const pick = (m) => {
    sel = m
    m.el.style.zIndex = ++z
    for (const o of out.values()) o.el.classList.toggle('sel', o === m)
    const s = skinOf(m.album)
    $('.edit h2').textContent = m.album.title
    $('.shape').innerHTML = SHAPES.map((n, i) => `<button data-i="${i}" aria-pressed="${i === s.shape}">${n}</button>`).join('')
    $('.fin').innerHTML = FINISHES.map((n, i) => `<button data-i="${i}" aria-pressed="${i === s.finish}">${n}</button>`).join('')
    $('.edit input').value = s.size * 100
    $('.edit').style.setProperty('--c', m.album.palette[0])
    $('.edit').hidden = false
  }
  const change = (o) => {
    const e = sel.el, x = e.offsetLeft + e.offsetWidth / 2, y = e.offsetTop + e.offsetHeight / 2
    Object.assign(skinOf(sel.album), o); sel.draw()
    e.style.left = `${x - e.offsetWidth / 2}px`; e.style.top = `${y - e.offsetHeight / 2}px`
    pick(sel)
  }
  const open = (a, x, y) => {
    if (!out.has(a.id)) {
      const m = machine(a)
      floor.append(m.el); out.set(a.id, m)
      const W = floor.clientWidth, H = floor.clientHeight
      const w = m.el.offsetWidth, h = m.el.offsetHeight
      if (x == null) {
        // Wherever it covers the least of what's already out.
        let best = Infinity
        for (let i = 0; i <= 8; i++) for (let j = 0; j <= 5; j++) {
          const px = ((W - w) * i) / 8, py = (Math.max(0, H - h) * j) / 5
          const over = [...out.values()].reduce((s, o) => (o === m ? s : s + Math.max(0, Math.min(px + w, o.el.offsetLeft + o.el.offsetWidth) - Math.max(px, o.el.offsetLeft)) * Math.max(0, Math.min(py + h, o.el.offsetTop + o.el.offsetHeight) - Math.max(py, o.el.offsetTop))), 0)
          if (over < best) { best = over; x = px; y = py }
        }
      }
      m.el.style.left = `${Math.max(0, Math.min(W - w, x))}px`
      m.el.style.top = `${Math.max(0, Math.min(H - h, y))}px`
      movable(m.el, { grab: () => pick(m) })
      m.el.addEventListener('pointerdown', () => sel !== m && pick(m), true)
    }
    pick(out.get(a.id)); mark()
  }
  const shut = () => { sel.stop(); out.delete(sel.album.id); sel = [...out.values()].at(-1); if (sel) pick(sel); else $('.edit').hidden = true; mark() }
  $('.shape').onclick = (e) => { const i = e.target.dataset.i; if (i) change({ shape: +i }) }
  $('.fin').onclick = (e) => { const i = e.target.dataset.i; if (i) change({ finish: +i }) }
  const any = (n) => Math.floor(Math.random() * n)
  $('.do').onclick = (e) => ({ roll: () => change({ roll: any(1e6) }), swap: () => change({ swap: (skinOf(sel.album).swap + 1) % 3 }), all: () => change({ shape: any(6), finish: any(4), swap: any(3), roll: any(1e6) }), shut })[e.target.dataset.do]?.()
  $('.edit input').oninput = (e) => change({ size: e.target.value / 100 })
  $('.rack').innerHTML = albums.map((a) => `<button data-id="${a.id}" title="${a.title}, ${a.artist}" aria-label="Open ${a.title}"><img alt="" loading="lazy" src="${a.coverUrl}"></button>`).join('')
  $('.rack').onclick = (e) => { const b = e.target.closest('button'); if (b) open(albums.find((a) => a.id === b.dataset.id)) }
  const mark = () => root.querySelectorAll('.rack button').forEach((b) => b.classList.toggle('out', out.has(b.dataset.id)))

  let was
  const now = () => { const a = player.track.album; if (was === a) return; was = a; root.style.setProperty('--c', a.palette[0]); root.style.setProperty('--d', a.palette[1]) }
  player.play(by('Afterimage').tracks, 2); player.t = 88
  player.subs.add(now); now()
  const W = floor.clientWidth, H = floor.clientHeight, wide = W > 1050
  const fit = wide ? Math.min(1, W / 1500, H / 700) : Math.min(1, Math.sqrt((W * H) / 1.25e6), W / 420)
  const first = [['Moonlit Protocol', 4, 0, 0.02, 0.04], ['Concrete Botany', 3, 2, 0.2, 0.68], ['Glasswork', 1, 0, 0.49, 0.36], ['Overcast Disco', 5, 1, 0.2, 0.02], ['Afterimage', 2, 1, 0.5, 0.0]]
  for (const [t, shape, finish, x, y] of W > 500 ? first : first.slice(-2)) {
    Object.assign(skinOf(by(t)), { shape, finish, size: 0.94 * Math.max(0.55, fit) })
    if (wide) open(by(t), x * W, y * H); else open(by(t))
  }
}
