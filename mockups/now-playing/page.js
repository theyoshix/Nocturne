// The page around the versions: picking one, dragging panes, and playing pretend music.
const SIZES = { wide: [940, 360], tall: [440, 640], small: [500, 170] }
Object.assign(now, { since: -1e4, was: 0, turned: 0, kind: { holo: 0, lofi: 0 }, size: 'all', ...JSON.parse(sessionStorage.now ?? '{}') })
const save = () => { sessionStorage.now = JSON.stringify({ look: now.look, kind: now.kind, size: now.size, k: now.k, t: now.t, on: now.on, lit: now.lit }) }
let panes = []
const theirs = () => VERSIONS.filter((v) => v.look === now.look), which = () => theirs()[now.kind[now.look]]

function build() {
  const v = which(), stage = $('#stage'), W = innerWidth, H = innerHeight - 56; stage.replaceChildren(); document.documentElement.dataset.look = now.look
  const all = now.size === 'all', room = (p) => ({ ...p })
  // All three together when there's room, the way they'd sit next to other panes.
  const [w1, h1] = SIZES.wide, [w2, h2] = SIZES.tall, [w3, h3] = SIZES.small, left = (W - w1 - w2 - 32) / 2, top = 56 + Math.max(8, (H - h2) / 2)
  const spots = all ? { wide: [left, top], small: [left + (w1 - w3) / 2, top + h1 + 56], tall: [left + w1 + 32, top] } : { [now.size]: [(W - SIZES[now.size][0]) / 2, 56 + (H - SIZES[now.size][1]) / 2] }
  panes = Object.entries(spots).map(([size, [x, y]]) => {
    const [w, h] = SIZES[size], p = el(`<section class="pane ${v.cls}" data-size="${size}" style="left:${Math.max(8, x)}px;top:${y}px;width:${w}px;height:${h}px"><div class="shape"><canvas></canvas><div class="in">${v.html}</div><div class="sheen"></div><div class="rim"></div></div><b class="tab">Now playing</b><i class="em"></i><i class="em"></i><i class="em"></i><i class="em"></i></section>`)
    stage.append(p); const cv = $('canvas', p), me = Object.create(v); let drag = null
    const spot = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.x, e.clientY - b.y] }
    const act = (r, e) => { if (r?.seek !== undefined) now.t = r.seek * now.song.len; else if (r?.turn && drag) now.t = clamp(drag.t + (e.clientX - drag.x) * r.turn, 0, now.song.len - 0.1); wake() }
    p.onpointerdown = (e) => {
      if (e.target.closest('button, input, label')) return
      const at = spot(e), r = me.point(...at, size, true); if (r?.go) return jump(r.go)
      p.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, t: now.t, turn: r?.turn, seek: r?.seek !== undefined, l: p.offsetLeft, o: p.offsetTop }; if (r) act(r, e); else p.classList.add('held')
    }
    p.onpointermove = (e) => {
      if (!drag) { const was = me.over, r = me.point(...spot(e), size); p.style.cursor = r ? (r.turn ? 'ew-resize' : 'pointer') : 'grab'; if (was !== me.over) wake(); return }
      if (drag.turn) act({ turn: drag.turn }, e); else if (drag.seek) act(me.point(...spot(e), size), e)
      else { p.style.left = `${drag.l + e.clientX - drag.x}px`; p.style.top = `${drag.o + e.clientY - drag.y}px`; shine(p) }
    }
    p.onpointerup = p.onpointercancel = () => { drag = null; p.classList.remove('held') }
    return { p, cv, me, size }
  })
  sync(); lightAll()
}
const lightAll = () => { const [a, b] = hues(), r = document.documentElement.style; r.setProperty('--a', rgb(light(a, 0.25))); r.setProperty('--b', rgb(light(b, 0.25))); r.setProperty('--a-low', rgb(a, 0.3)); r.setProperty('--a-deep', rgb(dark(a, 0.55))); r.setProperty('--b-low', rgb(b, 0.3)); for (const { p } of panes) shine(p) }

/** Everything that only changes when something's picked. */
function sync() {
  const s = now.song, set = (k, f) => { for (const e of document.querySelectorAll(`[data-is=${k}]`)) f(e) }
  set('title', (e) => { e.textContent = s.title }); set('by', (e) => { e.textContent = `${s.artist} · ${s.album}` }); set('len', (e) => { e.textContent = time(s.len) }); set('cover', (e) => { e.src = s.cover.toDataURL() })
  for (const b of document.querySelectorAll('[data-do=play]')) b.innerHTML = now.on ? ICON.pause : ICON.play
  for (const k of ['mix', 'loop']) for (const b of document.querySelectorAll(`[data-do=${k}]`)) b.setAttribute('aria-pressed', now[k])
  for (const i of document.querySelectorAll('.vol input')) { i.value = now.vol * 100; i.style.setProperty('--v', `${now.vol * 100}%`) }
  const seg = (id, l, on, pick) => $(id).replaceChildren(...l.map(([k, n]) => { const b = el(`<button aria-pressed="${k === on}">${n}</button>`); b.onclick = () => { pick(k); save(); bar(); build(); void paintRoom() }; return b }))
  const bar = () => {
    seg('#looks', [['holo', 'Hologram'], ['lofi', 'LoFi']], now.look, (k) => { now.look = k }); seg('#kinds', theirs().map((v, i) => [i, v.name]), now.kind[now.look], (i) => { now.kind[now.look] = i }); seg('#sizes', [['all', 'All'], ['wide', 'Wide'], ['tall', 'Tall'], ['small', 'Small']], now.size, (k) => { now.size = k })
    $('#light').setAttribute('aria-pressed', now.lit); $('#covers').replaceChildren(...SONGS.map((x, i) => { const b = el(`<button aria-label="${x.title}" aria-pressed="${i === now.k}"></button>`); b.style.backgroundImage = `url(${x.cover.toDataURL()})`; b.onclick = () => jump(i - now.k); return b }))
  }
  bar(); wake()
}
function jump(n) { if (!n) return; now.was = now.k; now.k = (now.k + n + SONGS.length) % SONGS.length; now.t = 0; now.since = performance.now(); save(); sync(); lightAll(); void paintRoom() }
const DO = { play() { now.on = !now.on; save(); sync() }, next: () => jump(1), prev() { if (now.t > 4) { now.t = 0; wake() } else jump(-1) }, mix() { now.mix = !now.mix; sync() }, loop() { now.loop = !now.loop; sync() } }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) DO[b.dataset.do]() })
document.addEventListener('input', (e) => { if (e.target.closest('.vol')) { now.vol = e.target.value / 100; for (const i of document.querySelectorAll('.vol input')) { i.value = now.vol * 100; i.style.setProperty('--v', `${now.vol * 100}%`) } } })
document.addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); DO.play() } else if (e.key === 'n') DO.next(); else if (theirs()[e.key - 1]) { now.kind[now.look] = e.key - 1; save(); build() } })
$('#light').onclick = () => { now.lit = !now.lit; save(); sync(); lightAll(); void paintRoom() }

// ---- one clock for all of it, which stops when the music does
let going = 0, last = 0, said = ''
const wake = () => { going ||= requestAnimationFrame(step) }
function step(at) {
  going = 0
  const gone = Math.min(0.1, (at - last) / 1000); last = at
  if (now.on && gone > 0) { now.t += gone; now.turned += gone; if (now.t >= now.song.len) { if (now.loop) now.t = 0; else jump(1) } }
  for (const { cv, me, size } of panes) { const [c, w, h] = fit(cv); me.draw(c, w, h, size) }
  const t = time(now.t); if (t !== said) { said = t } for (const e of document.querySelectorAll('[data-is=at]')) if (e.textContent !== t) e.textContent = t
  if (now.on || performance.now() - now.since < 800) wake()
}
addEventListener('resize', () => build())
void document.fonts.ready.then(() => { build(); void paintRoom() })
