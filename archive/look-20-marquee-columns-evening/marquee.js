// Marquee: one huge thing at a time. The song you point at takes over the screen: its cover as light, and whatever you're
// sorting by in enormous letters. Its waveform is drawn across the cover before you play it; click anywhere on that to
// start from there. The light takes its colour from the cover, and the strip on the right is your whole library in colour.
import { clamp, COLS, el, fit, keys, library, nextUp, player, playing, rngBars, rowList, SPARK, time, tools, value, icon } from './depth.js'
import { calm, stage } from './lum.js'
import './marquee.css'

export default async function (root) {
  const lib = await library(), mid = stage(root, 'den'); let of, rows = [], at = 0, over = false, py = 0, shape, aim = -1
  mid.append(el('<div class="art1" aria-hidden="true"><img alt=""><img alt=""></div>'), el('<section class="say1"><h1></h1><h2></h2><p></p><div class="shape1"><canvas></canvas><i hidden></i><b hidden></b></div></section>'), el('<header class="top1"></header>'), el('<div class="roll1" tabindex="0" role="listbox" aria-label="Songs"></div>'), el('<div class="sky1"><canvas></canvas><p class="lit" hidden></p></div>'))
  const $ = (q) => mid.querySelector(q), top = $('.top1'), by = el('<div class="words9" role="group" aria-label="Sort by"></div>'), roll = $('.roll1'), [h1, h2, sub, box] = $('.say1').children, pics = $('.art1').children, sky = $('.sky1'), tag = sky.querySelector('p'); top.append(tools(lib), by)

  // The big one
  const look = (t) => {
    if (!t || (t === of && h1.dataset.k === lib.sort.k)) return; const fresh = t.album !== of?.album; of = t; h1.dataset.k = lib.sort.k; const big = String(value(t, lib.sort.k)); h1.textContent = big; h1.style.setProperty('--fit', clamp(11 / Math.max(...big.split(' ').map((w) => w.length), big.length / 2.6), 0.45, 1)); h2.textContent = lib.sort.k === 'title' ? t.artist : t.title; sub.textContent = lib.sort.k === 'title' ? `${t.album.title}, ${t.album.year}, ${t.album.format}` : `${t.artist}, ${t.album.title}, ${t.album.year}`
    if (fresh) { const [a, b] = pics[0].classList.contains('show') ? pics : [pics[1], pics[0]]; b.src = t.album.coverUrl; b.classList.add('show'); a.classList.remove('show'); root.style.setProperty('--tint', `color-mix(in srgb, ${t.album.palette[0]} 42%, #9beaff)`) } shape = rngBars(t.seed, 300); aim = -1; draw(); list.paint()
  }
  const draw = () => { if (!of || !box.offsetWidth) return; const [c, w, h] = fit(box.firstChild), n = Math.floor(w / 5), now = of === player.track, f = now ? player.t / of.duration : -1; for (let i = 0; i < n; i++) { const v = Math.max(3, shape[Math.floor((i / n) * 300)] * h); c.fillStyle = i / n < Math.max(f, aim) ? '#fff' : '#e6faff8c'; c.fillRect(i * 5, (h - v) / 2, 3, v) } if (now) { c.fillStyle = SPARK; c.fillRect(f * w - 1, 0, 3, h) } }
  const pip = box.children[1], when = box.lastChild; const frac = (e) => { const b = box.getBoundingClientRect(); return clamp((e.clientX - b.left) / b.width, 0, 0.999) }
  box.onpointermove = (e) => { aim = frac(e); pip.hidden = when.hidden = false; pip.style.left = when.style.left = `${aim * 100}%`; when.textContent = time(aim * of.duration); draw() }; box.onpointerleave = () => { aim = -1; pip.hidden = when.hidden = true; draw() }
  box.onclick = (e) => { if (of !== player.track) player.play(lib.items, lib.at(of)); player.seek(frac(e)) }

  // The songs
  const list = rowList(roll, { h: 38,
    make(i) { const x = rows[i]; if (x.bin) return el(`<div class="head1"><b>${x.bin.full}${lib.sort.k === 'bpm' ? ' bpm' : ''}</b><span>${x.bin.n}</span></div>`); const t = x.t, r = el(`<div class="row1" role="option"><b>${t.title}</b><i>${t.artist}</i><span>${lib.sort.k === 'length' ? '' : lib.sort.num ? value(t, lib.sort.k) : `${t.bpm} bpm`}</span><span>${time(t.duration)}</span><button class="plus" tabindex="-1" title="Play next" aria-label="Play ${t.title} next">${icon.add}</button></div>`)
      r.onclick = (e) => { at = i; if (e.target.closest('.plus')) nextUp(t); else player.play(lib.items, lib.at(t)); look(t) }; return r },
    mark(r, i) { const t = rows[i].t; if (t) { r.classList.toggle('on', t === player.track); r.classList.toggle('see', t === of) } } })
  const under = (i) => { i = clamp(i, 0, rows.length - 1); return rows[i]?.t ?? rows[i + 1]?.t }
  const seen = calm(() => over && look(under(Math.floor((roll.scrollTop + py) / list.h)))); roll.addEventListener('pointermove', (e) => { over = true; py = e.clientY - roll.getBoundingClientRect().top; seen() }); roll.addEventListener('pointerleave', () => (over = false))
  roll.addEventListener('scroll', () => { look(under(Math.floor((roll.scrollTop + (over ? py : roll.clientHeight * 0.3)) / list.h))); here() }, { passive: true })
  roll.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key]; if (d) { let i = clamp(rows.findIndex((x) => x.t === of) + d, 0, rows.length - 1); if (!rows[i].t) i = clamp(i + Math.sign(d) || 1, 1, rows.length - 1); over = true; py = i * list.h - roll.scrollTop + 4; const y = i * list.h; if (y < roll.scrollTop + 40 || y > roll.scrollTop + roll.clientHeight - 60) { py = roll.clientHeight * 0.4; roll.scrollTop = y - py + 10 } look(rows[i].t) } else if (e.key === 'Enter' && of) player.play(lib.items, lib.at(of)); else return; e.preventDefault() }

  // The whole library in colour, in the order it's sorted: point to see, press or drag to go
  const cv = sky.firstChild, here = () => { const n = rows.length * list.h || 1; sky.style.setProperty('--a', roll.scrollTop / n); sky.style.setProperty('--b', Math.min(1, roll.clientHeight / n)) }
  const paint = () => { if (!cv.offsetHeight) return; const [c, w, h] = fit(cv), n = rows.length; let was = ''; for (let y = 0; y < h; y++) { const x = rows[Math.floor((y / h) * n)], t = x?.t; if (!x) return; c.fillStyle = t ? t.album.palette[0] : '#0000'; c.fillRect(0, y, w, 1.2); was = c.fillStyle } }
  const spot = (e) => { const b = sky.getBoundingClientRect(), f = clamp((e.clientY - b.top) / b.height, 0, 0.999), t = under(Math.floor(f * rows.length)); if (!t) return; tag.hidden = false; tag.style.top = `${clamp(f * b.height - 18, 0, b.height - 40)}px`; tag.textContent = value(t, lib.sort.k); look(t); if (e.buttons || e.type === 'pointerdown') { roll.scrollTop = f * rows.length * list.h - roll.clientHeight * 0.3 } }
  sky.onpointermove = spot; sky.onpointerdown = (e) => { sky.setPointerCapture(e.pointerId); spot(e) }; sky.onpointerleave = () => (tag.hidden = true)

  const fresh = () => {
    by.innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${lib.sort === c}">${c.name}${lib.sort === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of by.children) b.onclick = () => lib.order(b.dataset.k)
    rows = []; const whole = lib.sort.k === 'album'; let last; for (const [i, t] of lib.items.entries()) { const b = whole ? t.album.title : lib.bins.find((x) => x.i === i); if (whole ? b !== last : b) rows.push({ bin: whole ? { full: b, n: t.album.year } : b }); last = b; rows.push({ t }) }
    list.set(rows.length); roll.querySelector('.none')?.remove(); if (!rows.length) roll.append(el('<p class="none">Nothing matches. Clear the search or the genre.</p>'))
    const p = Math.max(0, rows.findIndex((x) => x.t === player.track)); list.show(p, true); of = null; look(rows[p]?.t ?? rows[p + 1]?.t); paint(); here()
  }
  lib.subs.add(fresh); new ResizeObserver(() => { list.paint(); paint(); draw(); here() }).observe(roll); playing(root, (t) => { list.paint(); if (!over) look(t) }); let sec = -1; player.subs.add(() => { if (of === player.track && sec !== (sec = Math.floor(player.t))) draw() }); fresh(); keys(root)
}
