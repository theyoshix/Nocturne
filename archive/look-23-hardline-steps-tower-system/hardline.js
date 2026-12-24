// Hardline: flat, loud and hard-cut. No glow, no glass, no room. The song that's playing takes a third of the screen as a poster in two
// inks; everything below is slanted bars, with a huge marker for where you are in the sort.
import { buttons, clamp, COLS, icon, keys, library, long, mount, nextUp, player, playing, rowList, seek, total, value } from './fresh.js'
import './hardline.css'

export default async function (root) {
  const lib = await library({ sort: 'artist' }), d = mount(root, `<section class="poster"><img data-n="cover" alt=""><h1 data-n="title"></h1><p><b data-n="artist"></b><span data-n="album"></span><span data-n="format"></span></p><div class="deck">${buttons}<em><span data-n="time"></span>/<span data-n="long"></span></em></div></section>
    <nav class="cuts" role="group" aria-label="Sort by"></nav><section class="list"><aside><b></b><span></span><div class="jump" role="group" aria-label="Jump to"></div></aside><div class="bars" tabindex="0" aria-label="Songs"></div></section><footer class="after"><b>Next</b><div></div><input type="search" placeholder="Search" aria-label="Search songs"></footer>`)
  const $ = (q) => d.querySelector(q), bars = $('.bars'), big = $('aside b'), many = $('aside span'), jump = $('.jump'), h1 = $('h1'); let sel = 0, bin = -1
  $('.deck').append(seek((c, w, h, f, s) => { const n = Math.floor(w / 9); for (let i = 0; i < n; i++) { const v = Math.max(5, s[Math.floor((i / n) * 300)] * h), x = i * 9; c.fillStyle = i / n < f ? '#d6ff3d' : '#f5f0ff59'; c.beginPath(); c.moveTo(x + 5, h - v); c.lineTo(x + 10, h - v); c.lineTo(x + 5, h); c.lineTo(x, h); c.fill() } }))
  const list = rowList(bars, {
    h: 38, make(i) { const t = lib.items[i], k = lib.sort.k, first = lib.bins[lib.binOf(i)].i === i, r = document.createElement('div'); r.className = `cut ${first ? 'first' : ''}`; r.innerHTML = `<img alt="" src="${t.album.coverUrl}"><b>${t.title}</b><span>${t.artist}</span><span class="al">${t.album.title}</span><em>${['title', 'artist', 'album', 'length'].includes(k) ? `${t.album.year}` : value(t, k)}</em><time>${value(t, 'length')}</time><button class="plus" tabindex="-1" aria-label="Play ${t.title} next" title="Play next">${icon.add}</button>`
      r.onclick = (e) => { sel = i; if (e.target.closest('.plus')) { nextUp(t); r.classList.add('did'); setTimeout(() => r.classList.remove('did'), 700) } else player.play(lib.items, i); list.paint() }; return r },
    mark(r, i) { r.classList.toggle('on', lib.items[i] === player.track); r.classList.toggle('at', i === sel) },
    moved(l) { const n = lib.binOf(Math.ceil(l.first)); if (n === bin) return; bin = n; const b = lib.bins[n]; big.textContent = b?.text ?? ''; big.style.fontSize = `${clamp(330 / Math.max(1.6, (b?.text ?? '').length), 34, 190)}px`; many.textContent = b ? `${b.full !== b.text ? `${b.full}, ` : ''}${b.n} song${b.n > 1 ? 's' : ''}` : ''; for (const x of jump.children) x.ariaCurrent = +x.dataset.a <= n && n < +x.dataset.z },
  })
  const fresh = () => {
    $('.cuts').innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${c === lib.sort}">${c.name}${c === lib.sort ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of $('.cuts').children) b.onclick = () => lib.order(b.dataset.k)
    const step = Math.max(1, Math.ceil(lib.bins.length / 28)); jump.replaceChildren(...lib.bins.filter((_, i) => i % step === 0).map((b, i) => { const e = document.createElement('button'); e.textContent = b.text.slice(0, 5); e.ariaLabel = b.full; e.dataset.a = i * step; e.dataset.z = (i + 1) * step; e.onclick = () => { list.show(b.i, false); bars.scrollTop = b.i * 38; list.paint() }; return e }))
    bin = -1; sel = Math.max(0, lib.at(player.track)); list.set(lib.items.length); list.show(sel, true); if (!lib.items.length) bars.firstChild.innerHTML = '<p class="none">Nothing matches.</p>'
  }; lib.subs.add(fresh); fresh()
  const size = () => { h1.style.fontSize = '100px'; h1.style.fontSize = `${clamp((100 * (h1.parentNode.clientWidth - (root.clientWidth < 600 ? 28 : 60))) / h1.scrollWidth, 40, root.clientHeight * (root.clientWidth < 600 ? 0.1 : 0.17))}px` }
  let key; const next = () => { const l = player.queue.slice(player.i + 1, player.i + 13), k = l.map((t) => t.id).join(); if (k === key) return; key = k; $('.after div').replaceChildren(...l.map((t, i) => { const b = document.createElement('button'); b.title = `${t.title}, ${t.artist}`; b.ariaLabel = `Skip to ${t.title}`; b.innerHTML = `<img alt="" src="${t.album.coverUrl}">`; b.onclick = () => { player.i += i + 1; player.t = 0; player.on = true; player.tell() }; return b })) }
  bars.onkeydown = (e) => { const k = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key]; if (k) { sel = clamp(sel + k, 0, lib.items.length - 1); list.show(sel) } else if (e.key === 'Enter') player.play(lib.items, sel); else return; e.preventDefault() }
  $('[type=search]').oninput = (e) => lib.find(e.target.value); playing(root, () => { size(); list.paint() }); player.subs.add(next); next(); new ResizeObserver(() => { size(); list.paint() }).observe(d); document.fonts.ready.then(size); keys(root)
}
