// The player with no window: loose pieces on your own desktop. They rest behind
// your work, and one key brings them forward.
import { machine, skinOf } from '../machines.js'
import { albums, by, el, everyFrame, fillShelf, fitted, gameScene, levels, movable, player, shuffled, time, tracks, verse } from '../shared.js'

export default async (root) => {
  await fillShelf()
  let mode = 'rest', game = false
  const bars = (n, seed) => Array.from({ length: n }, (_, i) => { const k = (i * 37 + seed * 11) % 100; return `<i style="margin-left:${(k % 4) * 22}px;width:${18 + ((k * 7) % 52)}%;background:${['#7aa2ff', '#8be0a4', '#e6c07b', '#8a93a8'][k % 4]}"></i>` }).join('')
  root.innerHTML = `<div class="desk"></div>
    <div class="layer"><canvas class="low"></canvas><div class="song"></div><div class="fan"></div><div class="line"></div></div>
    <div class="apps"><section class="app a1"><header>Your editor</header><div>${bars(24, 1)}</div></section><section class="app a2"><header>Your browser</header><div class="web"><b></b>${bars(9, 5)}</div></section></div>
    <canvas class="game" hidden></canvas>
    <footer class="tb"><span></span><button data-k="front"><kbd>G</kbd> <b>Bring it forward</b></button><button data-k="hide"><kbd>H</kbd> <b>Hide it</b></button><button data-k="game"><b>Start a game</b></button></footer>
    <p class="hint" hidden>The player got out of the way. In a game, <a href="?s=wheel">the wheel</a> does the job.</p>`
  const $ = (s) => root.querySelector(s), layer = $('.layer')
  const set = (m) => {
    mode = m
    root.dataset.mode = game ? 'game' : m
    $('[data-k=front] b').textContent = m === 'front' ? 'Send it back' : 'Bring it forward'
    $('[data-k=hide] b').textContent = m === 'hide' ? 'Show it' : 'Hide it'
    $('[data-k=game] b').textContent = game ? 'Quit the game' : 'Start a game'
    $('.game').hidden = $('.hint').hidden = !game
    $('[data-k=front]').disabled = $('[data-k=hide]').disabled = game
    if (game) gameScene($('.game'))
  }
  const act = { front: () => set(mode === 'front' ? 'rest' : 'front'), hide: () => set(mode === 'hide' ? 'rest' : 'hide'), game: () => { game = !game; set(mode) } }
  $('.tb').onclick = (e) => act[e.target.closest('button')?.dataset.k]?.()
  addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.repeat || game) return; const k = e.key.toLowerCase(); if (k === 'g') act.front(); if (k === 'h') act.hide(); if (k === 'escape' && mode === 'front') set('rest') })
  addEventListener('resize', () => game && gameScene($('.game')))
  root.querySelectorAll('.app').forEach((a) => movable(a, { grab: () => { root.querySelectorAll('.app').forEach((o) => (o.style.zIndex = o === a ? 2 : 1)) } }))

  // ---- the pieces
  let m
  const W0 = () => layer.clientWidth, H0 = () => layer.clientHeight
  const body = (a) => {
    const old = m?.el, x = old ? old.offsetLeft + old.offsetWidth / 2 : W0() * 0.77, y = old ? old.offsetTop + old.offsetHeight / 2 : H0() * 0.31
    m?.stop()
    skinOf(a).size = Math.max(0.6, Math.min(1, W0() / 1500))
    m = machine(a)
    layer.append(m.el)
    m.el.style.left = `${x - m.el.offsetWidth / 2}px`; m.el.style.top = `${Math.max(6, y - m.el.offsetHeight / 2)}px`
    movable(m.el)
  }
  for (const s of ['.song', '.fan', '.line']) movable($(s))
  const fan = [...albums].sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 9)
  $('.fan').innerHTML = fan.map((a, i) => `<button data-id="${a.id}" style="--i:${i - 4}" title="${a.title}, ${a.artist}" aria-label="Play ${a.title}"><img alt="" src="${a.coverUrl}"></button>`).join('')
  $('.fan').onclick = (e) => { const b = e.target.closest('button'); if (b) player.play(albums.find((a) => a.id === b.dataset.id).tracks) }
  $('.line').onclick = (e) => { const b = e.target.closest('button'); if (b) player.go(+b.dataset.k) }
  $('.song').onclick = (e) => { const b = e.target.closest('button'); if (b) player.seek((+b.dataset.k + 0.02) / 12) }

  let was, key, at = -1, words
  const now = () => {
    const t = player.track, a = t.album
    if (was !== t) {
      if (was?.album !== a) body(a)
      was = t; words = verse(t); at = -1
      for (const [k, c] of [['--c', 0], ['--d', 1], ['--e', 2]]) root.style.setProperty(k, a.palette[c])
    }
    const k = `${player.i}/${player.queue.length}/${player.queue[0].id}`
    if (key !== k) { key = k; $('.line').innerHTML = player.queue.slice(player.i + 1, player.i + 7).map((x, i) => `<button data-k="${i + 1}" style="--i:${i};--c:${x.album.palette[0]}"><img alt="" src="${x.album.coverUrl}"><b>${x.title}</b><span>${time(x.duration)}</span></button>`).join('') }
    const n = Math.floor((player.t / t.duration) * 12)
    if (n !== at) { at = n; $('.song').innerHTML = [n - 1, n, n + 1, n + 2].map((i) => (words[i] ? `<button data-k="${i}" class="${i === n ? 'on' : ''}">${words[i]}</button>` : '')).join('') }
  }
  const start = by('Overcast Disco')
  Object.assign(skinOf(start), { shape: 1, finish: 0 })
  player.play([start.tracks[1], ...shuffled(tracks.filter((t) => t.album.genre === 'Synthwave'), 3).slice(0, 12)]); player.t = 47
  everyFrame((t) => {
    const cv = $('.low')
    if (!cv.clientWidth || mode === 'hide' || game) return
    const [c, w, h] = fitted(cv), n = Math.floor(w / 15), a = player.track.album.palette
    levels(n, t || 2).forEach((v, i) => { const y = v * h; c.fillStyle = i % 4 ? a[0] : a[1]; c.beginPath(); c.moveTo(i * 15, h); c.lineTo(i * 15 + y * 0.18, h - y); c.lineTo(i * 15 + 11 + y * 0.18, h - y); c.lineTo(i * 15 + 11, h); c.fill() })
  })
  player.subs.add(now); now(); set('rest')
}
