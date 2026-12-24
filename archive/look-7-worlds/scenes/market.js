// Your listening as a stock market. Playing an album is buying in; neglect it and it crashes.
import './market.css'
import { albums, by, dock, el, everyFrame, fillShelf, fitted, genres, icon, levels, player, power, shuffled, squarify } from '../shared.js'
import { hash, rng } from '/src/lib/random.ts'

const DAYS = 90, UP = '#2dff9b', DOWN = '#ff3b6b'
const price = (p) => p.toFixed(2), pct = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
const code = (a) => a.title.replace(/[^A-Za-z ]/g, '').split(' ').map((w, _, l) => (l.length > 1 ? w.slice(0, 2) : w.slice(0, 4))).join('').slice(0, 5).toUpperCase()

/** Puts the trading floor inside `box`. */
export async function market(box) {
  // A made-up past that fits each album's real numbers: plays push the price up, silence lets it fall.
  const stocks = albums.map((a) => {
    const r = rng(hash(`${a.id}m`)), days = []
    let p = 6 + a.plays * r.range(0.5, 1.1)
    for (let d = DAYS; d >= 0; d--) {
      const n = d === a.daysAgo ? r.int(1, 4) : d > a.daysAgo && r.next() < Math.min(0.5, 0.05 + a.plays / 260) ? r.int(1, 3) : 0
      const o = p; p = Math.max(1, p * (1 + 0.034 * n - 0.0065 + r.range(-0.018, 0.018)))
      days.push({ o, c: p, h: Math.max(o, p) * (1 + r.range(0, 0.018)), l: Math.min(o, p) * (1 - r.range(0, 0.018)), n, ago: d })
    }
    return { a, days, code: code(a), get p() { return days.at(-1).c } }
  })
  const seen = new Set(); for (const s of stocks) { let c = s.code, i = 2; while (seen.has(c)) c = s.code.slice(0, 4) + i++; seen.add((s.code = c)) }
  const of = (a) => stocks.find((s) => s.a === a)
  let span = 30, sel = of(player.track.album), sort = 'up', sector = ''
  const move = (s, d = span) => s.p / s.days[DAYS - d].c - 1

  box.innerHTML = `<div class="tape" aria-hidden="true"><div></div></div>
    <section class="idx"></section>
    <section class="big"><header></header><div class="plot"><canvas></canvas><output hidden></output></div></section>
    <section class="map"><header><h2>The whole market</h2><p>Bigger means more plays. Green is rising, red is falling.</p></header><div class="tiles"></div></section>
    <section class="list"><header><div class="seg" data-g="sort"><button data-v="up">Climbing</button><button data-v="down">Crashing</button><button data-v="cheap">Bargains</button></div></header><div class="rows2"></div></section>
    <section class="wire"><h2>Breaking</h2><div></div></section>`
  const $ = (s) => box.querySelector(s), plot = $('.plot canvas'), tip = $('.plot output')
  const col = (v) => (v >= 0 ? UP : DOWN)
  const spark = (s, d) => { const l = s.days.slice(-d), hi = Math.max(...l.map((x) => x.c)), lo = Math.min(...l.map((x) => x.c)); return `<svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${l.map((x, i) => `${((i / (l.length - 1)) * 100).toFixed(1)},${(28 - ((x.c - lo) / (hi - lo || 1)) * 26).toFixed(1)}`).join(' ')}" stroke="${col(move(s, d))}"/></svg>` }
  const arrow = (v) => `<em style="color:${col(v)}">${v >= 0 ? '▲' : '▼'} ${pct(Math.abs(v)).replace('+', '')}</em>`

  const head = () => {
    const s = sel, a = s.a
    box.style.setProperty('--k', a.palette[0])
    $('.big header').innerHTML = `<img alt="" src="${a.coverUrl}"><div class="t"><h1>${a.title}</h1><p>${s.code}, ${a.artist}, ${a.genre} ${a.year}</p></div><div class="pr"><b>${price(s.p)}</b>${arrow(move(s))}</div><div class="buy"><button data-buy>${icon.play}<b>Buy</b> plays it now</button><button data-hold>${icon.add}<b>Hold</b> queues it</button></div><div class="seg" data-g="span">${[[7, 'Week'], [30, 'Month'], [90, '3 months']].map(([v, n]) => `<button data-v="${v}" aria-pressed="${span === v}">${n}</button>`).join('')}</div>`
  }
  const index = () => {
    const sum = (l, d) => l.reduce((t, s) => t + s.days[DAYS - d].c, 0)
    const all = sum(stocks, 0), then = sum(stocks, span)
    $('.idx').innerHTML = `<button data-s="" aria-pressed="${!sector}"><span>Your taste</span><b>${all.toFixed(0)}</b>${arrow(all / then - 1)}</button>` + genres.map((g) => { const l = stocks.filter((s) => s.a.genre === g); return `<button data-s="${g}" aria-pressed="${sector === g}"><span>${g}</span><b>${sum(l, 0).toFixed(0)}</b>${arrow(sum(l, 0) / sum(l, span) - 1)}</button>` }).join('')
  }
  const inn = () => stocks.filter((s) => !sector || s.a.genre === sector)
  const list = () => {
    const l = sort === 'cheap' ? inn().filter((s) => s.a.plays > 15).sort((a, b) => a.p / a.a.plays - b.p / b.a.plays) : inn().sort((a, b) => (sort === 'up' ? move(b) - move(a) : move(a) - move(b)))
    $('.rows2').innerHTML = l.slice(0, 24).map((s) => `<button data-id="${s.a.id}" class="${s === sel ? 'on' : ''}"><img alt="" src="${s.a.coverUrl}"><div><b>${s.a.title}</b><span>${sort === 'cheap' ? `${s.a.plays} plays, ${s.a.daysAgo} days ago` : s.a.artist}</span></div>${spark(s, span)}<div class="n"><b>${price(s.p)}</b>${arrow(move(s))}</div></button>`).join('')
    box.querySelectorAll('[data-g=sort] button').forEach((b) => (b.ariaPressed = String(b.dataset.v === sort)))
  }
  const map = () => {
    const t = $('.tiles'), W = t.clientWidth, H = t.clientHeight
    if (!W) return
    const l = inn().sort((a, b) => b.a.plays - a.a.plays).slice(0, 48).map((s) => ({ s, v: s.a.plays + 6 }))
    squarify(l, 0, 0, W, H)
    t.innerHTML = l.map(({ s, x, y, w, h }) => { const m = move(s), k = Math.min(1, Math.abs(m) * 2.4 + 0.25); return `<button data-id="${s.a.id}" class="${s === sel ? 'on' : ''}" aria-label="${s.a.title}, ${pct(m)}" title="${s.a.title}, ${pct(m)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--m:${col(m)};--k:${k}"><img alt="" src="${s.a.coverUrl}">${w > 58 && h > 44 ? `<b>${s.code}</b>${h > 62 ? `<span>${pct(m)}</span>` : ''}` : ''}</button>` }).join('')
  }
  const tape = () => { const l = shuffled(stocks, 4).slice(0, 26).map((s) => `<span>${s.code} <b>${price(s.p)}</b> ${arrow(move(s, 7))}</span>`).join(''); $('.tape div').innerHTML = l + l }
  const wire = () => {
    const w = [...stocks].sort((a, b) => move(b, 7) - move(a, 7)), old = [...stocks].sort((a, b) => b.a.daysAgo - a.a.daysAgo), top = [...stocks].sort((a, b) => b.p - a.p), g = genres.map((n) => { const l = stocks.filter((s) => s.a.genre === n); return [n, l.reduce((t, s) => t + move(s, 7), 0) / l.length] }).sort((a, b) => b[1] - a[1])
    const row = (s, text) => `<button data-id="${s.a.id}"><img alt="" src="${s.a.coverUrl}"><span>${text}</span></button>`
    $('.wire div').innerHTML = row(w[0], `<b>${w[0].a.title}</b> up ${pct(move(w[0], 7)).slice(1)} this week. Neighbours have been informed.`) + row(old[0], `Panic selling as <b>${old[0].a.title}</b> enters day ${old[0].a.daysAgo} of silence.`) + row(top[0], `<b>${top[0].a.title}</b> still the most expensive thing you own at ${price(top[0].p)}.`) + row(w.at(-1), `<b>${w.at(-1).a.title}</b> down ${pct(-move(w.at(-1), 7)).slice(1)}. Analysts say "just play it".`) + row(stocks.find((s) => s.a.genre === g[0][0]), `<b>${g[0][0]}</b> leads the week. Experts blame the weather.`) + row(old[3], `Investors rediscover <b>${old[3].a.title}</b>, then get distracted.`)
  }

  let hover = null
  const chart = (t) => {
    const [c, w, h] = fitted(plot)
    if (!w) return
    const l = sel.days.slice(-span), R = 62, B = 26, pw = w - R, ph = h - B, hi = Math.max(...l.map((d) => d.h)) * 1.02, lo = Math.min(...l.map((d) => d.l)) * 0.98, Y = (v) => ph - ((v - lo) / (hi - lo)) * ph, bw = pw / l.length, X = (i) => (i + 0.5) * bw
    c.font = '15px "Saira Semi Condensed"'; c.textBaseline = 'middle'
    for (let i = 0; i < 5; i++) { const v = lo + ((hi - lo) * (i + 0.5)) / 5; c.fillStyle = '#ffffff1c'; c.fillRect(0, Y(v), pw, 1); if (Math.abs(Y(v) - Y(l.at(-1).c)) > 20) { c.fillStyle = '#c4cad8'; c.fillText(price(v), pw + 8, Y(v)) } }
    c.textAlign = 'center'; for (const i of [0, 1, 2, 3]) { const k = Math.round((i / 3) * (l.length - 1)), d = l[k].ago; c.textAlign = i === 0 ? 'left' : i === 3 ? 'right' : 'center'; c.fillStyle = '#c4cad8'; c.fillText(d ? `${d} days ago` : 'Today', i === 0 ? 0 : i === 3 ? pw : X(k), h - 11) } c.textAlign = 'left'
    const g = c.createLinearGradient(0, 0, 0, ph); g.addColorStop(0, sel.a.palette[0] + '90'); g.addColorStop(1, sel.a.palette[0] + '00')
    c.beginPath(); c.moveTo(0, ph); l.forEach((d, i) => c.lineTo(X(i), Y(d.c))); c.lineTo(pw, Y(l.at(-1).c)); c.lineTo(pw, ph); c.fillStyle = g; c.fill()
    l.forEach((d, i) => {
      if (d.n) { c.fillStyle = sel.a.palette[1]; c.globalAlpha = 0.6; const v = d.n * 13; c.fillRect(X(i) - bw * 0.36, ph - v, bw * 0.72, v); c.globalAlpha = 1 }
      c.fillStyle = col(d.c - d.o); c.fillRect(X(i) - 1, Y(d.h), 2, Y(d.l) - Y(d.h)); const y = Math.min(Y(d.o), Y(d.c)); c.fillRect(X(i) - bw * 0.34, y, bw * 0.68, Math.max(2, Math.abs(Y(d.o) - Y(d.c))))
    })
    const y = Y(l.at(-1).c), live = sel.a === player.track?.album && player.on
    c.setLineDash([5, 5]); c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(0, y); c.lineTo(pw, y); c.stroke(); c.setLineDash([])
    if (live) { const r = 7 + levels(8, t || 2)[0] * 16; c.fillStyle = `${UP}55`; c.beginPath(); c.arc(X(l.length - 1), y, r, 0, 7); c.fill() }
    c.fillStyle = '#fff'; c.fillRect(pw + 2, y - 12, R - 2, 24); c.fillStyle = '#000'; c.font = '600 16px "Saira Semi Condensed"'; c.fillText(price(l.at(-1).c), pw + 8, y)
    tip.hidden = hover === null
    if (hover !== null) { const i = Math.max(0, Math.min(l.length - 1, Math.floor(hover / bw))), d = l[i]; c.fillStyle = '#ffffff60'; c.fillRect(X(i), 0, 1, ph); tip.textContent = `${d.ago ? `${d.ago} days ago` : 'Today'}: ${price(d.c)}, ${d.n ? `played ${d.n} ${d.n > 1 ? 'times' : 'time'}` : 'not played'}`; tip.style.left = `${Math.min(X(i) + 10, w - 250)}px` }
  }
  plot.onpointermove = (e) => { hover = e.offsetX; if (power.lite) chart(0) }; plot.onpointerleave = () => { hover = null; if (power.lite) chart(0) }

  const all = () => { head(); index(); list(); map(); chart(0) }
  const pick = (s) => { sel = s; head(); box.querySelectorAll('.rows2 button, .tiles button').forEach((b) => b.classList.toggle('on', b.dataset.id === s.a.id)); chart(0) }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const d = b.dataset, g = b.parentNode.dataset?.g
    if (d.id) pick(stocks.find((s) => s.a.id === d.id))
    else if ('buy' in d) { player.play(sel.a.tracks); const t = sel.days.at(-1); t.n++; t.c *= 1.04; t.h = Math.max(t.h, t.c); all(); wire() }
    else if ('hold' in d) { player.add(sel.a.tracks); b.lastChild.textContent = ' queued' }
    else if ('s' in d) { sector = d.s; index(); list(); map() }
    else if (g === 'span') { span = +d.v; all() }
    else if (g === 'sort') { sort = d.v; list() }
  })
  box.addEventListener('dblclick', (e) => { const id = e.target.closest('[data-id]')?.dataset.id; if (id) $('[data-buy]').click() })

  // While something plays, its price creeps up.
  let beat = 0
  const live = () => {
    if (!box.isConnected && beat) return player.subs.delete(live)
    if (!player.on || ++beat % 4) return
    const s = of(player.track.album); if (!s) return
    const d = s.days.at(-1); d.c *= 1.0006; d.h = Math.max(d.h, d.c)
    if (s === sel) { $('.pr').innerHTML = `<b>${price(s.p)}</b>${arrow(move(s))}`; if (power.lite) chart(0) }
  }
  player.subs.add(live)
  tape(); wire(); all()
  everyFrame((t) => { if (box.isConnected || !t) chart(t) })
  new ResizeObserver(() => { map(); chart(0) }).observe(box)
}

export default async (root) => {
  await fillShelf()
  player.play(by('Afterimage').tracks); player.t = 62
  const box = el('<div class="market-in"></div>')
  root.append(box, dock(root))
  await market(box)
}
