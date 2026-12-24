// Swell: every song you own on one screen, each a thin line of light. Move the mouse through them and the lines around it
// swell until you can read them. Point at a genre, or search, and only those stay lit.
import { clamp, COLS, el, fit, genres, keys, library, nextUp, player, playing, SPARK, value } from './depth.js'
import { stage } from './lum.js'
import './swell.css'

const SIZE = [42, 30, 27, 25, 23, 20, 16, 12, 9], NEAR = (d) => SIZE[Math.abs(d)] ?? 0
export default async function (root) {
  const lib = await library(), mid = stage(root, 'hall'), pics = new Map()
  mid.append(el('<header class="top8"><input type="search" placeholder="Search" aria-label="Search songs"><div class="words9 gen" role="group" aria-label="Genre"></div></header>'), el('<div class="words9 by8" role="group" aria-label="Sort by"></div>'), el('<div class="field8" tabindex="0" role="application" aria-label="All songs. Arrow keys move, Enter plays, N plays next"><canvas></canvas><p class="sr" aria-live="polite"></p></div>'))
  const $ = (q) => root.querySelector(q), box = $('.field8'), cv = $('.field8 canvas'), by = $('.by8'), gen = $('.gen'), find = $('[type=search]'), sr = $('.sr'); let at = 0, cols = 6, rows = 1, wide = [], id = 0, last = 0, genre = '', peek = '', q = '', most = 1
  const lit = (t) => { const g = peek || genre; return (!g || t.album.genre === g) && (!q || [t.title, t.artist, t.album.title].some((s) => s.toLowerCase().includes(q))) }
  const pic = (a) => { let i = pics.get(a); if (!i) { i = new Image(); i.onload = ask; i.src = a.coverUrl; pics.set(a, i) } return i.complete ? i : null }
  const len = (t) => { const g = lib.sort.num && lib.sort.k !== 'year' ? lib.sort.get(t) : t.duration; return 0.25 + 0.75 * (g / most) }
  // How wide the column being read is; the others share what's left
  const goal = (W) => { const F = Math.min(W * (cols < 4 ? 0.74 : cols < 8 ? 0.52 : 0.36), 560), f = Math.floor(at / rows); return Array.from({ length: cols }, (_, i) => (i === f ? F : (W - F) / (cols - 1))) }
  const draw = () => {
    const [c, W, H] = fit(cv), f = Math.floor(at / rows), r = at % rows, g = goal(W); if (wide.length !== cols) wide = g; let moving = false; wide = wide.map((w, i) => { const d = g[i] - w; if (Math.abs(d) > 0.6) { moving = true; return w + d * 0.6 } return g[i] })
    let x = 0; c.textBaseline = 'middle'; const f0 = "'Saira Semi Condensed'"
    for (let k = 0; k < cols; k++) {
      const n = Math.min(rows, lib.items.length - k * rows); if (n <= 0) break; const w = wide[k], here = k === f, inner = w - 14; let lens = 0, cnt = 0; if (here) for (let j = Math.max(0, r - 8); j <= Math.min(n - 1, r + 8); j++) { lens += NEAR(j - r); cnt++ }
      const thin = here ? (H - 6 - lens) / Math.max(1, rows - cnt) : (H - 6) / rows; let y = 3, bin
      for (let j = 0; j < n; j++) {
        const i = k * rows + j, t = lib.items[i], big = here && Math.abs(j - r) <= 8, h = big ? NEAR(j - r) : thin, on = lit(t), now = t === player.track, a = on ? 1 : 0.13, m = y + h / 2
        if (big && h > 14) {
          if (j === r) { c.fillStyle = '#8fe6ff4d'; c.fillRect(x, y, inner, h); c.fillStyle = '#fff'; c.fillRect(x, y, 3, h) } const left = x + 12, px = j === r ? 23 : h * 0.68, end = x + inner - 8; c.globalAlpha = on ? (j === r ? 1 : 0.55 + h / 70) : 0.3
          c.textAlign = 'right'; c.font = `400 ${Math.min(px, 17)}px ${f0}`; c.fillStyle = '#cfeefa'; c.fillText(value(t, lib.sort.num ? lib.sort.k : 'length'), end, m); c.textAlign = 'left'; const room2 = inner - 100, two = inner > 330; c.save(); c.beginPath(); c.rect(left, y, two ? room2 * 0.55 : room2, h); c.clip(); c.font = `${j === r ? 600 : 500} ${px}px ${f0}`; c.fillStyle = now ? SPARK : '#fff'; c.fillText(t.title, left, m); c.restore()
          if (two) { c.save(); c.beginPath(); c.rect(left + room2 * 0.58, y, room2 * 0.42, h); c.clip(); c.font = `400 ${Math.min(px, 17)}px ${f0}`; c.fillStyle = '#b3d9e8'; c.fillText(t.artist, left + room2 * 0.58, m); c.restore() } c.globalAlpha = 1
        } else {
          c.globalAlpha = a * (here ? 0.95 : 0.8); c.fillStyle = now ? '#fff' : t.album.tint; c.fillRect(x, y + 0.5, inner * len(t), Math.max(1.2, h - 1.6)); c.globalAlpha = 1; if (now) { c.fillStyle = SPARK; c.fillRect(x + inner * len(t) + 3, y - 1, 5, Math.max(4, h)) }
        } y += h
      } x += w
    }
    // What the lines are sorted by, where each part starts, on the columns you're not reading
    const s = lib.items[at]; if (s) { const p = pic(s.album), S = Math.min(132, wide[f] * 0.36), X = wide.slice(0, f).reduce((p2, v) => p2 + v, 0) + wide[f] - 14 - S; lab(s, p, X, S) }
    return moving
  }
  const card = el('<div class="card8 lit"><img alt=""><p></p></div>'); box.append(card)
  const lab = (s) => { const i = card.firstChild; if (i.src !== s.album.coverUrl) i.src = s.album.coverUrl; const say = `${s.album.title}, ${s.album.year}`; if (card.lastChild.textContent !== say) card.lastChild.textContent = say; const W = box.clientWidth, f = Math.floor(at / rows), g = goal(W), x = g.slice(0, f).reduce((p, v) => p + v, 0), low = (at % rows) / rows < 0.5; card.style.transform = `translate(${Math.round(x + g[f] - 14 - card.offsetWidth)}px,${low ? box.clientHeight - card.offsetHeight - 14 : 14}px)`; const say2 = `${s.title}, ${s.artist}`; if (sr.textContent !== say2) sr.textContent = say2 }
  const step = (now) => { id = 0; if (now - last < 30) return ask(); last = now; if (draw()) ask() }
  const ask = () => { id ||= requestAnimationFrame(step) }
  const to = (i) => { i = clamp(i, 0, lib.items.length - 1); if (i !== at) { at = i; ask() } }
  const point = (e) => { const b = cv.getBoundingClientRect(), k = clamp(Math.floor(((e.clientX - b.left) / b.width) * cols), 0, cols - 1), r = clamp(Math.floor(((e.clientY - b.top) / b.height) * rows), 0, rows - 1); const i = k * rows + Math.min(r, lib.items.length - k * rows - 1); for (let d = 0; d < rows; d++) for (const j of [i + d, i - d]) if (Math.floor(j / rows) === k && lib.items[j] && lit(lib.items[j])) return to(j); to(i) }
  cv.onpointermove = point; cv.onpointerdown = (e) => { if (e.pointerType !== 'mouse') point(e) }; cv.onclick = () => player.play(lib.items, at); cv.oncontextmenu = (e) => { e.preventDefault(); nextUp(lib.items[at]) }; box.onpointerleave = () => to(Math.max(0, lib.at(player.track)))
  box.addEventListener('wheel', (e) => { let i = at, d = Math.sign(e.deltaY); do i += d; while (lib.items[i] && !lit(lib.items[i])); if (lib.items[i]) to(i) }, { passive: true })
  box.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rows, ArrowLeft: -rows }[e.key]; if (d) { let i = at + d; while (Math.abs(d) === 1 && lib.items[i] && !lit(lib.items[i])) i += d; if (lib.items[i]) to(i) } else if (e.key === 'Enter') player.play(lib.items, at); else if (e.key === 'n') nextUp(lib.items[at]); else return; e.preventDefault() }
  const chips = () => { gen.replaceChildren(...['', ...genres].map((g) => { const b = el(`<button aria-pressed="${genre === g}">${g || 'Everything'}</button>`); b.onclick = () => { genre = genre === g ? '' : g; chips(); ask() }; b.onpointerenter = () => { peek = g; ask() }; b.onpointerleave = () => { peek = ''; ask() }; return b })) }
  const fresh = () => { const cell = {}; most = Math.max(...lib.items.map((t) => (lib.sort.num && lib.sort.k !== 'year' ? lib.sort.get(t) : t.duration))); for (const t of lib.items) if (!t.album.tint) t.album.tint = cell[t.album.id] ??= `color-mix(in srgb, ${t.album.palette[0]} 46%, #9fe6ff)`; at = Math.max(0, lib.at(player.track)); by.innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${lib.sort === c}">${c.name}${lib.sort === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of by.children) b.onclick = () => lib.order(b.dataset.k); ask() }
  const layout = () => { const w = root.clientWidth; cols = w < 600 ? 3 : w > 1050 ? 9 : 6; rows = Math.ceil(lib.items.length / cols); wide = []; ask() }
  find.oninput = () => { q = find.value.toLowerCase().trim(); const i = lib.items.findIndex(lit); if (q && i >= 0) at = i; ask() }; lib.subs.add(fresh); fresh(); chips(); layout(); new ResizeObserver(layout).observe(box); playing(root, () => { if (!box.matches(':hover')) to(Math.max(0, lib.at(player.track))); ask() }); keys(root)
}
