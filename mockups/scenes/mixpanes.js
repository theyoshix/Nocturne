// What can go inside a pane of the combined player. Each one is built once, the first time it's shown, and gets: the song changing
// (`track`), the song's position (`tick`), the list changing (`fresh`) and its own size changing (`size`). They only hear about it
// while they're on screen, and none of them draws anything by itself.
import { albums, clamp, COLS, el, fit, genres, icon, long, nextUp, player, rngBars, rowList, time, total, value, verse } from './depth.js'

export const KINDS = { songs: 'Songs', ridge: 'Ridge', booklet: 'Booklet', browse: 'Browser', cascade: 'Cascade', wall: 'Wall', tempo: 'Tempo', tonight: 'Tonight', board: 'Departures', play: 'Now playing', lyrics: 'Lyrics' }
export const LEAST = { songs: [300, 170], ridge: [320, 170], booklet: [330, 220], browse: [340, 160], cascade: [340, 160], wall: [320, 150], tempo: [200, 120], tonight: [380, 236], board: [200, 120], play: [280, 124], lyrics: [170, 110] }
/** The colours the drawings use. A skin fills these in. */
export const ink = { light: '#8fe6ff', hot: '#eafbff', spark: '#ff9a5c', fill: '#0c3a51', deep: '#071a26' }
const esc = (s) => String(s).replaceAll('"', '&quot;'), plus = (t) => `<button class="plus" tabindex="-1" aria-label="Play ${esc(t.title)} next" title="Play next">${icon.add}</button>`

const N = 64, shapes = new Map(), shape = (t) => { let s = shapes.get(t.id); if (!s) { const b = rngBars(t.seed, N); s = b.map((v, i) => ((b[i - 1] ?? 0) + v * 2 + (b[i + 1] ?? 0)) / 4 * Math.sin((Math.PI * (i + 0.5)) / N) ** 0.45); shapes.set(t.id, s) } return s }
const COLW = { title: 'minmax(0,1.5fr)', artist: 'minmax(0,1fr)', album: 'minmax(0,1.1fr)', genre: '92px', year: '50px', bpm: '72px', plays: '72px', length: '50px' }

/** Songs and Ridge: the same sortable list. Ridge draws each song's sound as a mountain, one in front of the next. */
function table(box, { lib, F }, hills) {
  box.append(el(`<div class="tl"><input type="search" placeholder="Search" aria-label="Search songs"><div class="chips"></div><span class="cnt"></span></div>`), el('<div class="hd"></div>'), el(`<div class="bd"><div class="ls" tabindex="0" role="listbox" aria-label="Songs"></div>${hills ? '<canvas class="hl"></canvas>' : ''}</div>`))
  const [bar, hd, bd] = box.children, find = bar.firstChild, chips = bar.children[1], cnt = bar.lastChild, body = bd.firstChild, cv = bd.children[1], H = hills ? 40 : 36; let cols = [], at = 0
  const list = rowList(body, {
    h: H, make(i) { const t = lib.items[i], r = el(`<div class="rw" role="option"><img alt="" src="${t.album.coverUrl}">${cols.map((c) => `<span class="c-${c}">${value(t, c)}</span>`).join('')}${hills ? '<i class="hs"></i>' : ''}${plus(t)}${hills ? '<u></u>' : ''}</div>`); r.onclick = (e) => { at = i; if (e.target.closest('.plus')) { nextUp(t); r.classList.add('did'); setTimeout(() => r.classList.remove('did'), 700) } else player.play(lib.items, i); list.paint() }; return r },
    mark(r, i) { r.classList.toggle('on', lib.items[i] === player.track); r.classList.toggle('at', i === at); r.ariaSelected = i === at }, moved: () => ridge(),
  })
  const ridge = () => {
    if (!hills || !cv.offsetWidth) return; const [c, w, h] = fit(cv), top = body.scrollTop, a = Math.max(0, Math.floor(top / H) - 1), b = Math.min(lib.items.length, Math.ceil((top + h) / H) + 1), amp = H * 1.45; c.lineJoin = 'round'
    for (let i = a; i < b; i++) { const t = lib.items[i], y = (i + 1) * H - top - 3, on = t === player.track, s = shape(t); c.beginPath(); c.moveTo(0, y); for (let q = 0; q < N; q++) c.lineTo(((q + 0.5) / N) * w, y - s[q] * amp); c.lineTo(w, y); const g = c.createLinearGradient(0, y - amp, 0, y); g.addColorStop(0, on ? ink.light : ink.fill); g.addColorStop(1, ink.deep); c.globalAlpha = on ? 1 : 0.92; c.fillStyle = g; c.fill(); c.strokeStyle = on ? ink.hot : ink.light; c.globalAlpha = on ? 1 : 0.75; c.lineWidth = on ? 2.4 : 1.3; c.stroke() }
  }
  const head = () => { hd.innerHTML = '<i></i>' + cols.map((c) => `<button class="c-${c}" data-k="${c}" aria-pressed="${lib.sort.k === c}">${COLS.find((x) => x.k === c).name}${lib.sort.k === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join('') + '<i></i>'; for (const b of hd.querySelectorAll('button')) b.onclick = () => lib.order(b.dataset.k) }
  const fresh = () => {
    head(); list.set(lib.items.length); const p = lib.at(player.track); at = Math.max(0, p); list.show(at, true); if (!lib.items.length) body.firstChild.append(el('<p class="none">Nothing matches. Clear the search or a filter.</p>'))
    chips.replaceChildren(...F.on().map(([k, v, say]) => { const b = el(`<button aria-label="Stop showing only ${esc(say)}">${say} ×</button>`); b.onclick = () => F.set(k, v); return b })); cnt.textContent = `${lib.items.length} ${lib.items.length === 1 ? 'song' : 'songs'}${box.offsetWidth > 620 ? `, ${long(total(lib.items))}` : ''}`; if (document.activeElement !== find) find.value = lib.q; ridge()
  }
  const size = () => { const w = box.offsetWidth, x = hills ? 0.62 : 1, want = w * x > 900 ? ['title', 'artist', 'album', 'genre', 'year', 'bpm', 'plays', 'length'] : w * x > 640 ? ['title', 'artist', 'album', 'year', 'bpm', 'length'] : w * x > 440 ? ['title', 'artist', 'album', 'length'] : w * x > 250 ? ['title', 'artist', 'length'] : ['title', 'length']; if (want.join() !== cols.join()) { cols = want; box.style.setProperty('--cols', cols.map((c) => COLW[c]).join(' ') + (hills ? ` ${Math.round(w * 0.36)}px` : '')); fresh() } else { if (hills) box.style.setProperty('--cols', cols.map((c) => COLW[c]).join(' ') + ` ${Math.round(w * 0.36)}px`); list.paint() } if (cv) { cv.style.width = `${Math.round(w * 0.36)}px`; ridge() } }
  find.oninput = () => lib.find(find.value)
  body.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key]; if (d) { at = clamp(at + d, 0, lib.items.length - 1); list.show(at) } else if (e.key === 'Enter' && lib.items[at]) player.play(lib.items, at); else return; e.preventDefault() }
  return { fresh, size, skin: ridge, track: () => list.paint(), tick: hills && (() => { const u = body.querySelector('.on u'); if (u) u.style.left = `calc(100% - 44px - ${(cv.offsetWidth * (1 - player.t / player.track.duration)).toFixed(1)}px)` }) }
}

/** Booklet: chapters like sleeve notes. The cover stays beside its songs while you read through them. */
function booklet(box, { lib }) {
  box.append(el('<div class="sb" role="group" aria-label="Sort by"></div>'), el('<div class="rd" tabindex="0" aria-label="Songs"><div class="pg"></div></div>'), el('<div class="rl" role="group" aria-label="Jump to"></div>')); const [by, read, rail] = box.children, page = read.firstChild, live = new Map(), ROW = 32; let chap = [], sel = -1, C = 130
  const mark = () => { for (const n of page.querySelectorAll('.sg')) { const i = +n.dataset.i; n.classList.toggle('on', lib.items[i] === player.track); n.classList.toggle('at', i === sel) } }
  const one = (c) => { const covers = [...new Set(c.list.map((t) => t.album))].slice(0, 4), e = el(`<section class="ch" style="top:${c.y}px;height:${c.h - 26}px"><button class="cv ${covers.length > 1 ? 'four' : ''}" aria-label="Play ${esc(c.name)}">${covers.map((a) => `<img alt="" src="${a.coverUrl}">`).join('')}</button><div><h2>${c.name}</h2><p>${c.album ? `<b>${c.album.artist}</b> ${c.album.year}, ${c.album.genre}` : `${c.list.length} songs, ${long(total(c.list))}`}</p>${c.list.map((t, i) => `<div class="sg" data-i="${c.from + i}"><i>${c.album ? t.no : ''}</i><b>${t.title}</b><span>${c.album ? (['bpm', 'plays'].includes(lib.sort.k) ? value(t, lib.sort.k) : `${t.bpm} bpm`) : t.artist}</span><span class="n">${time(t.duration)}</span>${plus(t)}</div>`).join('')}</div></section>`); e.firstChild.onclick = () => player.play(lib.items, c.from); page.append(e); return e }
  const paint = () => { const y = read.scrollTop, H = read.clientHeight; let more; for (const [c, n] of live) if (c.y + c.h < y - 60 || c.y > y + H + 60) { n.remove(); live.delete(c) } for (const c of chap) if (!live.has(c) && c.y + c.h >= y - 60 && c.y <= y + H + 60) { live.set(c, one(c)); more = 1 } if (more) mark() }
  const go = (i, mid) => { const c = chap.findLast((x) => x.from <= i); if (c) read.scrollTop = c.y + (mid ? clamp((i - c.from) * ROW - read.clientHeight * 0.4, -10, 1e9) : -10); paint() }
  const fresh = () => {
    const whole = ['album', 'artist', 'genre', 'year'].includes(lib.sort.k); chap = []; sel = -1; C = box.offsetWidth < 480 ? 96 : box.offsetWidth < 700 ? 140 : 200; box.style.setProperty('--C', `${C}px`)
    lib.items.forEach((t, i) => { const k = whole ? t.album : lib.sort.bin(t), c = chap.at(-1); if (c?.k === k) c.list.push(t); else chap.push({ k, from: i, list: [t], album: whole && t.album, name: whole ? t.album.title : lib.bins.find((b) => b.i === i)?.full ?? '' }) }); let y = 10; for (const c of chap) { c.y = y; c.h = Math.max(C, 58 + c.list.length * ROW) + 26; y += c.h } page.style.height = `${y}px`; live.clear(); page.replaceChildren(); if (!chap.length) page.append(el('<p class="none">Nothing matches. Clear the search or a filter.</p>'))
    by.innerHTML = COLS.map((c) => `<button data-k="${c.k}" aria-pressed="${lib.sort === c}">${c.name}${lib.sort === c ? (lib.down ? ' ↓' : ' ↑') : ''}</button>`).join(''); for (const b of by.children) b.onclick = () => lib.order(b.dataset.k)
    let said; const marks = lib.bins.filter((b) => { const s = b.text !== said; said = b.text; return s }), step = Math.ceil(marks.length / Math.max(4, Math.floor(rail.clientHeight / 19))); rail.replaceChildren(...marks.filter((_, i) => i % step === 0).map((b) => { const e = el(`<button title="${esc(b.full)}">${b.text.slice(0, 4)}</button>`); e.onclick = () => go(b.i); return e })); go(Math.max(0, lib.at(player.track)), true)
  }
  page.onclick = (e) => { const s = e.target.closest('.sg'); if (!s) return; sel = +s.dataset.i; if (e.target.closest('.plus')) nextUp(lib.items[sel]); else player.play(lib.items, sel); mark() }; read.addEventListener('scroll', paint, { passive: true })
  read.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { sel = clamp((sel < 0 ? lib.at(player.track) : sel) + d, 0, lib.items.length - 1); const n = page.querySelector(`[data-i="${sel}"]`); n ? n.scrollIntoView({ block: 'nearest' }) : go(sel, true); paint(); mark() } else if (e.key === 'Enter' && lib.items[sel]) player.play(lib.items, sel); else return; e.preventDefault() }
  return { fresh, size: fresh, track: mark }
}

const count = (l, f) => { const m = new Map(); for (const t of l) { const k = f(t); m.set(k, (m.get(k) ?? 0) + 1) } return m }
const keepScroll = (b, nodes) => { const y = b.scrollTop; b.replaceChildren(...nodes); b.scrollTop = y }
/** Names with a bar for how much music each holds. */
const names = (box, F, k, all) => { const m = count(F.pool(k), (t) => (k === 'genre' ? t.album.genre : t.artist)), most = Math.max(1, ...m.values()); keepScroll(box, (all ?? [...m.keys()].sort()).map((x) => { const n = m.get(x) ?? 0, b = el(`<button class="ln" aria-pressed="${F.pick[k] === x}" style="--n:${n / most}" ${n ? '' : 'disabled'}><b>${x}</b><span>${n}</span></button>`); b.onclick = () => F.set(k, x); return b })) }
const shelf = (F) => [...count(F.pool('album'), (t) => t.album)].sort((a, b) => a[0].title.localeCompare(b[0].title))

/** Browser: genres, artists and album covers. */
function browse(box, { F }) {
  box.append(...['Genres', 'Artists', 'Albums'].map((n) => el(`<section class="ty" aria-label="${n}"><h2>${n}</h2><div class="lt"></div></section>`))); const [g, a, c] = [...box.querySelectorAll('.lt')], now = () => { for (const b of c.children) b.classList.toggle('now', b.a === player.track.album) }
  return { track: now, fresh() { names(g, F, 'genre', genres); names(a, F, 'artist'); keepScroll(c, shelf(F).map(([x]) => { const b = el(`<button class="al" aria-pressed="${F.pick.album === x}" title="${esc(`${x.title}, ${x.artist}, ${x.year}`)}"><img alt="" src="${x.coverUrl}"><b>${x.title}</b></button>`); b.a = x; b.onclick = () => F.set('album', x); return b })); now() } }
}

/** Cascade: what you pick in one column shines through onto the next. */
function cascade(box, { F }) {
  box.append(el('<canvas></canvas>'), ...['genre', 'artist', 'album'].map((k) => el(`<div class="cl" role="group" aria-label="${k}s"></div>`))); const cv = box.firstChild, cols = [...box.querySelectorAll('.cl')], KS = ['genre', 'artist', 'album']
  const beams = () => {
    if (!cv.offsetWidth) return; const [c] = fit(cv), o = box.getBoundingClientRect(), at = (n) => { const b = n.getBoundingClientRect(); return { l: b.left - o.left, r: b.right - o.left, t: b.top - o.top, b: b.bottom - o.top } }
    cols.forEach((col, i) => { const on = col.querySelector('[aria-pressed=true]'); if (!on) return; const p = at(col), b = at(on), n = cols[i + 1] ? at(cols[i + 1]) : { l: o.width, t: 0, b: o.height }, t = clamp(b.t, p.t + 2, p.b - 8), e = clamp(b.b, t + 4, p.b - 2), g = c.createLinearGradient(p.r, 0, n.l, 0); g.addColorStop(0, ink.light); g.addColorStop(1, ink.light + '22'); c.fillStyle = g; c.globalAlpha = 0.75; c.beginPath(); c.moveTo(p.r - 1, t); c.lineTo(n.l + 1, n.t + 4); c.lineTo(n.l + 1, n.b - 4); c.lineTo(p.r - 1, e); c.fill() })
  }
  for (const c of cols) c.addEventListener('scroll', beams, { passive: true })
  return { size: beams, skin: beams, fresh() {
    let list = F.pool(...KS); KS.forEach((k, i) => { const get = (t) => (k === 'genre' ? t.album.genre : k === 'artist' ? t.artist : t.album), m = [...count(list, get)].sort((a, b) => (a[0].title ?? a[0]).localeCompare(b[0].title ?? b[0])), most = Math.max(1, ...m.map((x) => x[1])), had = F.pick[k]
      keepScroll(cols[i], [[null, list.length], ...m].map(([v, n]) => { const b = el(`<button class="ln" aria-pressed="${had === v || (!had && !v)}" style="--n:${v ? n / most : 0}">${v?.coverUrl ? `<img alt="" src="${v.coverUrl}">` : ''}<b>${v ? v.title ?? v : `All ${m.length} ${k}${m.length === 1 ? '' : 's'}`}</b><span>${n}</span></button>`); b.onclick = () => (v ? F.set(k, v, true) : had && F.set(k, had, true)); return b }))
      const on = cols[i].querySelector('[aria-pressed=true]'); if (on && (on.offsetTop < cols[i].scrollTop || on.offsetTop + 34 > cols[i].scrollTop + cols[i].clientHeight)) cols[i].scrollTop = on.offsetTop - 40; if (had) list = list.filter((t) => get(t) === had) }); beams() } }
}

/** Wall: every album, stacked on the year it came out. */
function wall(box, { F }) {
  const lo = Math.min(...albums.map((a) => a.year)), hi = Math.max(...albums.map((a) => a.year)), years = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), tiles = new Map()
  const cols = years.map((y) => { const c = el(`<div class="yr"><div></div><button aria-pressed="false" aria-label="${y}">’${String(y).slice(2)}</button></div>`), l = albums.filter((a) => a.year === y); c.lastChild.onclick = () => F.set('year', y); c.lastChild.disabled = !l.length; for (const a of l) { const b = el(`<button title="${esc(`${a.title}, ${a.artist}`)}" aria-label="Only ${esc(a.title)}"><img alt="" src="${a.coverUrl}"></button>`); b.onclick = () => F.set('album', a); c.firstChild.append(b); tiles.set(a, b) } return c }); box.append(...cols)
  const most = Math.max(...years.map((y) => albums.filter((a) => a.year === y).length)), now = () => { for (const [a, b] of tiles) b.classList.toggle('now', a === player.track.album) }
  return { track: now, size() { const w = box.offsetWidth / years.length - 3, h = box.offsetHeight - 40, two = Math.min((w - 2) / 2, h / Math.ceil(most / 2) - 2), s1 = Math.min(w, h / most - 2), pair = two > s1; box.classList.toggle('two', pair); box.style.setProperty('--s', `${Math.max(8, pair ? two : s1).toFixed(1)}px`) }, fresh() { const on = new Set(F.pool('album', 'year').map((t) => t.album)); for (const [a, b] of tiles) { b.classList.toggle('dim', !on.has(a) || !!(F.pick.album && F.pick.album !== a) || !!(F.pick.year && F.pick.year !== a.year)); b.ariaPressed = F.pick.album === a } years.forEach((y, i) => (cols[i].lastChild.ariaPressed = F.pick.year === y)); now() } }
}

/** Tempo: how many songs there are at each speed. Every point is a filter. */
function tempo(box, { F }) {
  const B = Array.from({ length: 9 }, (_, i) => 60 + i * 10); box.append(el('<canvas></canvas>'), el('<div class="bins"></div>')); const cv = box.firstChild; box.lastChild.append(...B.map((b) => { const e = el(`<button aria-label="${b} beats a minute"><span>${b}</span></button>`); e.onclick = () => F.set('bpm', b); return e })); let v = B.map(() => 0)
  const draw = () => { if (!cv.offsetWidth) return; const [c, w, h] = fit(cv), top = Math.max(1, ...v), X = (i) => ((i + 0.5) / 9) * w, Y = (n) => h - 26 - (n / top) * (h - 44); c.strokeStyle = ink.light; c.globalAlpha = 0.2; c.beginPath(); for (let x = 0; x <= w; x += w / 18) { c.moveTo(x, 0); c.lineTo(x, h - 24) } for (let y = 4; y < h - 24; y += 16) { c.moveTo(0, y); c.lineTo(w, y) } c.stroke(); c.beginPath(); v.forEach((n, i) => c[i ? 'lineTo' : 'moveTo'](X(i), Y(n))); c.globalAlpha = 1; c.lineWidth = 2.4; c.strokeStyle = ink.hot; c.stroke(); c.lineTo(X(8), h - 25); c.lineTo(X(0), h - 25); c.fillStyle = ink.light; c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1; v.forEach((n, i) => { const on = F.pick.bpm === B[i]; c.fillStyle = on ? ink.spark : ink.hot; c.beginPath(); c.arc(X(i), Y(n), on ? 6 : 3.6, 0, 7); c.fill() }) }
  return { size: draw, skin: draw, fresh() { const m = count(F.pool('bpm'), F.beat); v = B.map((b) => m.get(b) ?? 0); [...box.lastChild.children].forEach((e, i) => { e.ariaPressed = F.pick.bpm === B[i]; e.disabled = !v[i]; e.title = `${v[i]} songs` }); draw() } }
}

/** Tonight: what's coming on a real clock, a lane for each genre. The whole strip slides as one piece. */
function tonight(box, { F }) {
  box.append(el('<div class="nms" aria-label="Genres"></div>'), el('<div class="tk"><div class="sl"></div><i class="hd1"></i><b class="nw"></b><span class="ends"></span></div>')); const [nms, tk] = box.children, slide = tk.firstChild, clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); let G, key = '', d0 = 0, t0 = 0
  nms.append(...genres.map((g) => { const b = el(`<button>${g}</button>`); b.onclick = () => F.set('genre', g); return b }))
  const lay = () => {
    const from = Math.max(0, player.i - 2), q = player.queue.slice(from, player.i + 22); key = q.map((t) => t.id).join() + player.i; d0 = Date.now(); t0 = player.t; let at = -total(player.queue.slice(from, player.i)); const { lh, pps } = G, yy = (l) => (l + 0.5) * lh
    const it = q.map((t, i) => { const o = { t, at, n: from + i, l: genres.indexOf(t.album.genre) }; at += t.duration; return o }), end = at * pps, step = 300, first = Math.ceil((d0 / 1000 - 600) / step) * step; let s = '', marks = ''
    for (let i = 0; i < it.length - 1; i++) { const a = it[i], b = it[i + 1], x = b.at * pps - 3, y0 = yy(a.l), y1 = yy(b.l); s += `<path class="${a.n === player.i ? 'go' : ''}" d="M${x} ${y0}C${x + 26} ${y0} ${x - 26} ${y1} ${x + 5} ${y1}"/>` }
    for (let k = first; (k - d0 / 1000 + t0) * pps < end; k += step) { const x = ((k - d0 / 1000 + t0) * pps).toFixed(1); marks += `<i class="mk" style="left:${x}px"></i><span class="tm" style="left:${x}px">${clock(k * 1000)}</span>` }
    slide.innerHTML = `${marks}<svg width="1" height="1">${s}</svg>`; slide.append(...it.map((o) => { const b = el(`<button class="bk${o.n === player.i ? ' live' : o.n < player.i ? ' past' : ''}" style="left:${(o.at * pps).toFixed(1)}px;top:${o.l * lh + 2}px;width:${(o.t.duration * pps - 4).toFixed(1)}px;height:${lh - 5}px" title="${esc(`${o.t.title}, ${o.t.artist}`)}" aria-label="Play ${esc(o.t.title)}"><img alt="" src="${o.t.album.coverUrl}"><b>${o.t.title}</b></button>`); b.onclick = () => player.play(player.queue, o.n); return b })); tk.querySelector('.ends').textContent = `Ends ${clock(d0 + (total(player.queue.slice(player.i)) - player.t) * 1000)}`
  }
  const tick = () => { if (!G || !player.track) return; const from = Math.max(0, player.i - 2); if (player.queue.slice(from, player.i + 22).map((t) => t.id).join() + player.i !== key || Math.abs((Date.now() - d0) / 1000 - (player.t - t0)) > 20) lay(); slide.style.transform = `translateX(${(G.x - player.t * G.pps).toFixed(1)}px)`; const n = tk.querySelector('.nw'), c = clock(Date.now()); if (n.textContent !== c) n.textContent = c }
  return { tick, track: tick, size() { const w = tk.offsetWidth, h = box.offsetHeight; G = { lh: Math.floor((h - 24) / genres.length), pps: w > 900 ? 1 : 0.8, x: Math.round(w * 0.16) }; box.style.setProperty('--lh', `${G.lh}px`); box.style.setProperty('--x', `${G.x}px`); key = ''; tick() }, fresh() { [...nms.children].forEach((b) => (b.ariaPressed = F.pick.genre === b.textContent)) } }
}

/** Departures: what's leaving next, and in how long. The letters roll over when it changes. */
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
function board(box) {
  let was = '', n = 5, turn = 0
  const flip = () => { const it = [...box.querySelectorAll('.f')].map((e) => [e, e.textContent]), me = ++turn, s = performance.now(); const step = () => { if (me !== turn) return; const k = (performance.now() - s) / 260; for (const [e, w] of it) e.textContent = k >= 1 ? w : [...w].map((ch, i) => (ch === ' ' || i / w.length < k * 1.2 - 0.2 ? ch : ABC[(Math.random() * 36) | 0])).join(''); if (k < 1) requestAnimationFrame(step) }; if (!document.body.classList.contains('lite')) step() }
  const tick = () => {
    let left = player.track.duration - player.t; const l = player.queue.slice(player.i + 1, player.i + 1 + n).map((t) => { const s = left; left += t.duration; return [t, s < 60 ? 'Next' : `${Math.round(s / 60)} min`] }), k = l.map((x) => x[0].id).join(); const bs = box.children
    if (k !== was || !l.length) { was = k; box.replaceChildren(...(l.length ? l.map(([t, s], i) => { const b = el(`<button aria-label="Play ${esc(t.title)} now" title="${esc(`${t.title}, ${t.artist}`)}"><u>${s}</u><img alt="" src="${t.album.coverUrl}"><span><b class="f">${t.title}</b><small>${t.artist}</small></span></button>`); b.onclick = () => player.play(player.queue, player.i + 1 + i); return b }) : [el('<p class="none">Nothing after this one. Press + on a song to add it.</p>')])); flip() }
    else l.forEach(([, s], i) => { const u = bs[i].firstChild; if (u.textContent !== s) u.textContent = s })
  }
  return { tick, track: tick, size() { const k = clamp(Math.floor(box.offsetHeight / 50), 1, 12); if (k !== n) n = k; tick() } }
}

/** Now playing. */
function play(box) {
  box.append(el(`<img class="art" alt="">`), el('<div class="tx"><h1></h1><p class="by"></p><p class="ly"></p></div>'), el(`<div class="tri"><button aria-label="Previous">${icon.prev}</button><button></button><button aria-label="Next">${icon.next}</button></div>`), el('<div class="wv"><canvas></canvas><input type="range" min="0" max="1000" aria-label="Position in song"></div>'), el('<p class="tt"><span></span><span></span></p>'))
  const $ = (q) => box.querySelector(q), cv = $('canvas'), inp = $('input'), [a, pp, b] = $('.tri').children; a.onclick = () => player.go(-1); pp.onclick = () => player.toggle(); b.onclick = () => player.go(1); inp.oninput = () => player.seek(inp.value / 1000); let last, line, of, bars
  const draw = (force) => { const t = player.track; if (!cv.offsetWidth) return; const n = Math.floor(cv.offsetWidth / 4), f = player.t / t.duration, at = Math.round(f * n * 4); if (force !== true && of === t && at === last) return; if (of !== t) { of = t; bars = rngBars(t.seed, 400) } last = at; const [c, w, h] = fit(cv); for (let i = 0; i < n; i++) { const on = i / n < f, v = Math.max(2, bars[Math.floor((i / n) * 400)] * h * 0.94); c.fillStyle = on ? ink.hot : ink.light; c.globalAlpha = on ? 1 : 0.45; c.fillRect(i * 4, (h - v) / 2, 2.4, v) } c.globalAlpha = 1; c.fillStyle = ink.spark; c.fillRect(f * w - 1, 0, 2.5, h) }
  const tick = () => { const t = player.track, f = player.t / t.duration, v = verse(t)[Math.min(11, Math.floor(f * 12))]; if (v !== line) $('.ly').textContent = line = v; draw(); inp.value = f * 1000; inp.ariaValueText = `${time(player.t)} of ${time(t.duration)}`; const [x, y] = $('.tt').children; x.textContent = time(player.t); y.textContent = time(t.duration); const s = player.on ? 'Pause' : 'Play'; if (pp.ariaLabel !== s) { pp.ariaLabel = s; pp.innerHTML = player.on ? icon.pause : icon.play } }
  return { tick, size: () => draw(true), skin: () => draw(true), track() { const t = player.track; $('.art').src = t.album.coverUrl; $('h1').textContent = t.title; $('.by').textContent = `${t.artist}, ${t.album.title}`; tick() } }
}

function lyrics(box) {
  let at = -1; const tick = () => { const i = Math.min(11, Math.floor((player.t / player.track.duration) * 12)); if (i === at) return; at = i; [...box.children].forEach((p, k) => p.classList.toggle('on', k === i)); const p = box.children[i]; if (p) box.scrollTop = p.offsetTop - box.clientHeight / 2 + p.offsetHeight / 2 }
  return { tick, size() { at = -1; tick() }, track() { at = -1; box.replaceChildren(...verse(player.track).map((l, i) => { const b = el(`<button title="Go to this line">${l}</button>`); b.onclick = () => player.seek((i + 0.02) / 12); return b })); tick() } }
}
export const MAKE = { songs: table, ridge: (b, x) => table(b, x, true), booklet, browse, cascade, wall, tempo, tonight, board, play, lyrics }
