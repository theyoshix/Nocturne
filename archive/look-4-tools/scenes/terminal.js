// Keyboard first. Typing always filters; nothing needs the mouse.
import { albums, by, long, player, rngBars, time, total } from '../shared.js'

const LEVEL = '▁▂▃▄▅▆▇█'
const HELP = [['jazz', 'any word'], ['<2020', 'before'], ['>2020', 'after'], ['24bit', 'hi-res'], ['forgotten', 'unheard 90 days']]

const matches = (a, q) => q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => {
  if (/^[<>]\d{4}$/.test(w)) return w[0] === '<' ? a.year < +w.slice(1) : a.year > +w.slice(1)
  if (/^[<>]\d{0,3}$/.test(w)) return true // still being typed
  if (w === '24bit') return a.hires
  if (w === 'forgotten') return a.daysAgo >= 90
  return `${a.title} ${a.artist} ${a.genre} ${a.year} ${a.tracks.map((t) => t.title).join(' ')}`.toLowerCase().includes(w)
})

export default (root) => {
  let list = [], at = 0, inside = false, tr = 0
  root.innerHTML = `
    <form class="prompt"><label for="q">find</label><input id="q" autocomplete="off" spellcheck="false" placeholder="type anything" autofocus><output></output></form>
    <div class="hints">${HELP.map(([w, d]) => `<button data-w="${w}"><b>${w}</b> ${d}</button>`).join('')}</div>
    <section class="list"><div class="tr th"><span>artist</span><span>album</span><span>year</span><span>genre</span><span>plays</span><span>heard</span></div><div class="rows" role="listbox" aria-label="Albums"></div></section>
    <section class="info"><canvas width="720" height="720"></canvas><h2></h2><p></p><div class="tracks" role="listbox" aria-label="Tracks"></div></section>
    <section class="now"><div class="line"><b></b><span></span></div><button class="wave" aria-label="Jump to a point in the track"></button><div class="line next"></div></section>
    <footer class="keys">${[['↑ ↓', 'move'], ['→ ←', 'tracks, albums'], ['enter', 'play'], ['shift+enter', 'queue'], ['ctrl+space', 'pause'], ['ctrl+→', 'skip'], ['esc', 'clear']].map(([k, d]) => `<span><kbd>${k}</kbd>${d}</span>`).join('')}</footer>`
  const $ = (s) => root.querySelector(s)
  const input = $('#q'), cv = $('canvas'), c = cv.getContext('2d')
  const small = document.createElement('canvas'); small.width = small.height = 60
  const sc = small.getContext('2d', { willReadFrequently: true })
  const most = Math.max(...albums.map((a) => a.plays))

  // the cover, as glowing dots
  let drawn
  const cover = async (a) => {
    drawn = a
    const img = new Image(); img.src = a.coverUrl; await img.decode()
    if (drawn !== a) return
    sc.drawImage(img, 0, 0, 60, 60)
    const px = sc.getImageData(0, 0, 60, 60).data
    c.clearRect(0, 0, 720, 720)
    for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) {
      const i = (y * 60 + x) * 4, l = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255, k = 1.25
      c.fillStyle = `rgb(${px[i] * k} ${px[i + 1] * k} ${px[i + 2] * k})`
      c.beginPath(); c.arc(x * 12 + 6, y * 12 + 6, 1.4 + Math.sqrt(l) * 5, 0, 7); c.fill()
    }
  }

  const rows = $('.rows')
  const detail = () => {
    const a = list[at]
    $('.info').classList.toggle('none', !a)
    if (!a) return
    root.style.setProperty('--c', `color-mix(in oklab, ${a.palette[0]} 62%, white)`)
    if (drawn !== a) cover(a)
    $('.info h2').textContent = a.title
    $('.info p').textContent = `${a.artist}, ${a.year}. ${a.tracks.length} tracks, ${long(total(a.tracks))}, ${a.format}`
    $('.tracks').innerHTML = a.tracks.map((t, i) => `<div role="option" data-i="${i}" aria-selected="${inside && i === tr}" class="${t === player.track ? 'playing' : ''}"><span>${String(i + 1).padStart(2, '0')}</span><span>${t.title}</span><span>${time(t.duration)}</span></div>`).join('')
    $('.tracks [aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }
  const move = () => {
    root.classList.toggle('inside', inside)
    ;[...rows.children].forEach((r, i) => (r.ariaSelected = String(i === at)))
    rows.children[at]?.scrollIntoView({ block: 'nearest' })
    detail()
  }
  const filter = () => {
    const keep = list[at]
    list = albums.filter((a) => matches(a, input.value)).sort((a, b) => a.artist.localeCompare(b.artist) || a.year - b.year)
    at = Math.max(0, list.indexOf(keep)); inside = false; tr = 0
    rows.innerHTML = list.map((a, i) => `<div class="tr" role="option" data-i="${i}"><span>${a.artist}</span><span>${a.title}</span><span>${a.year}</span><span>${a.genre}</span><span class="pl"><i>${'█'.repeat(Math.ceil((a.plays / most) * 8))}</i>${a.plays}</span><span>${a.daysAgo ? `${a.daysAgo}d ago` : 'today'}</span></div>`).join('') || '<p>Nothing matches. Esc clears it.</p>'
    $('.prompt output').textContent = `${list.length}/${albums.length}`
    move()
  }
  const go = (queue) => {
    const a = list[at]
    if (!a) return
    if (queue) player.add(inside ? [a.tracks[tr]] : a.tracks)
    else player.play(a.tracks, inside ? tr : 0)
    detail()
  }

  input.oninput = filter
  $('form').onsubmit = (e) => e.preventDefault()
  addEventListener('keydown', (e) => {
    if (e.target.matches('nav a, .hints button') && e.key === 'Enter') return
    const a = list[at], step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key]
    if (step && a) { e.preventDefault(); if (inside) tr = Math.max(0, Math.min(a.tracks.length - 1, tr + step)); else { at = Math.max(0, Math.min(list.length - 1, at + step)); tr = 0 } move() }
    else if (e.ctrlKey && e.key === ' ') { e.preventDefault(); player.toggle() }
    else if (e.ctrlKey && e.key === 'ArrowRight') { e.preventDefault(); player.go(1); detail() }
    else if (e.ctrlKey && e.key === 'ArrowLeft') { e.preventDefault(); player.go(-1); detail() }
    // Arrows still move the text cursor until it reaches the end.
    else if (e.key === 'ArrowRight' && a && !inside && input.selectionStart === input.value.length) { e.preventDefault(); inside = true; move() }
    else if (e.key === 'ArrowLeft' && inside) { e.preventDefault(); inside = false; move() }
    else if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey) }
    else if (e.key === 'Escape') { if (inside) { inside = false; move() } else { input.value = ''; filter() } input.focus() }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== input) input.focus()
  })
  $('.hints').onclick = (e) => {
    const w = e.target.closest('button')?.dataset.w
    if (!w) return
    const words = input.value.split(/\s+/).filter(Boolean)
    input.value = (words.includes(w) ? words.filter((x) => x !== w) : [...words.filter((x) => !(/^[<>]/.test(w) && x[0] === w[0])), w]).join(' ')
    filter(); input.focus()
  }
  rows.onclick = (e) => { const r = e.target.closest('.tr'); if (r) { at = +r.dataset.i; inside = false; tr = 0; move(); input.focus() } }
  rows.ondblclick = () => go(false)
  $('.tracks').onclick = (e) => { const r = e.target.closest('[data-i]'); if (r) { inside = true; tr = +r.dataset.i; go(false); move(); input.focus() } }

  // playback, all in text; the waveform is the seek bar
  let shown
  const wave = $('.wave')
  const now = () => {
    const t = player.track
    if (shown !== t) { shown = t; wave.innerHTML = rngBars(t.seed, 120).map((v) => `<i>${LEVEL[Math.min(7, Math.floor(v * 8))]}</i>`).join(''); if (list[at]) detail() }
    const n = (player.t / t.duration) * 120
    ;[...wave.children].forEach((x, i) => x.classList.toggle('past', i < n))
    $('.now b').textContent = `${player.on ? '▶' : '❚❚'} ${t.title}`
    $('.now .line span').textContent = `${t.artist}   ${time(player.t)} / ${time(t.duration)}   ${t.album.format}   exclusive`
    const next = player.queue.slice(player.i + 1)
    $('.now .next').textContent = next.length ? `next: ${next.slice(0, 4).map((x) => x.title).join(', ')}${next.length > 4 ? ` and ${next.length - 4} more` : ''}` : 'next: nothing queued'
  }
  wave.onclick = (e) => { if (!e.detail) return; const b = wave.getBoundingClientRect(); player.seek((e.clientX - b.left) / b.width) }
  player.play(by('Glasswork').tracks); player.t = 58
  filter(); at = list.indexOf(by('Glasswork')); move()
  player.subs.add(now); now()
  input.focus()
}
