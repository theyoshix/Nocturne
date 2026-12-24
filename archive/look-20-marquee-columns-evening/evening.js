// Evening: draw how the night should feel. Across is time, up is tempo. Pull the line into a shape and the songs rearrange
// themselves to fit it, each one a column of light as wide as it is long, with its cover on top and its real clock time below.
import { clamp, el, fit, genres, hash, keys, library, player, playing, rowList, SPARK, time } from './depth.js'
import { calm, stage } from './lum.js'
import './evening.css'

const N = 72, LOW = 60, HIGH = 140, SHAPES = { 'Slow build': (x) => 66 + 68 * x ** 1.3, 'Peak late': (x) => 72 + 62 * Math.exp(-(((x - 0.7) / 0.2) ** 2)), 'Wind down': (x) => 128 - 62 * x ** 0.8, Waves: (x) => 98 + 30 * Math.sin(x * 12.5 - 1.2) }, clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
export default async function (root) {
  const lib = await library(), mid = stage(root, 'loft'), start = Date.now(), only = new Set(), ban = new Set(), pics = new Map(); let mins = 60, shape = 'Peak late', plan = [], hot = -1, sent = null; const line = Array.from({ length: N }, (_, i) => SHAPES[shape](i / (N - 1)))
  mid.append(el(`<header class="top3"><div class="words9 len3" role="group" aria-label="How long"></div><div class="words9 shp3" role="group" aria-label="Shape"></div><button class="go3">Play it</button></header>`), el('<div class="field3" role="img" aria-label="Tempo through the evening"><canvas></canvas><div class="tip3 lit" hidden></div></div>'), el('<div class="mid3"><div class="words9 gen3" role="group" aria-label="Genres to use"></div><p></p></div>'), el('<div class="run3" tabindex="0" role="listbox" aria-label="Running order"></div>'))
  const $ = (q) => mid.querySelector(q), field = $('.field3'), cv = field.firstChild, tip = $('.tip3'), run = $('.run3'), say = $('.mid3 p'), want = (x) => { const f = clamp(x, 0, 1) * (N - 1), i = Math.floor(f); return line[i] + ((line[i + 1] ?? line[i]) - line[i]) * (f - i) }

  // Fill the shape: for each moment the song closest to the line, not repeating an artist too soon, and keeping what already fits
  const fill = () => {
    const pool = lib.all.filter((t) => !ban.has(t.id) && (!only.size || only.has(t.album.genre))), used = new Set(), was = plan, out = []; let s = 0; const end = mins * 60
    while (s < end - 60 && used.size < pool.length) { const w = want((s + 100) / end), i = out.length, lately = out.slice(-4).map((x) => x.t.artist); let best, low = 1e9; for (const t of pool) { if (used.has(t)) continue; const d = Math.abs(t.bpm - w) + (lately.includes(t.artist) ? 14 : 0) + (hash(t.id) % 100) / 28 - (was[i]?.t === t ? 5 : 0) - t.plays / 40; if (d < low) { low = d; best = t } } used.add(best); out.push({ t: best, s }); s += best.duration } plan = out
    const len = plan.length ? plan.at(-1).s + plan.at(-1).t.duration : 0; say.textContent = plan.length ? `${plan.length} songs, ends at ${clock(new Date(start + len * 1000))}` : 'No songs'; list.set(plan.length); draw()
  }
  const X = (s, w) => (s / (mins * 60)) * w, Y = (b, h) => h - 34 - ((b - LOW) / (HIGH - LOW)) * (h - 104), pic = (a) => { let i = pics.get(a); if (!i) { i = new Image(); i.onload = later; i.src = a.coverUrl; pics.set(a, i) } return i.complete && i.naturalWidth ? i : null }; let id = 0; const later = () => { id ||= requestAnimationFrame(() => { id = 0; draw() }) }
  const draw = () => {
    if (!cv.offsetWidth) return; const [c, w, h] = fit(cv), floor = h - 28, f = "'Saira Semi Condensed'"; c.font = `400 15px ${f}`; c.textBaseline = 'middle'
    for (const b of [60, 80, 100, 120, 140]) { c.fillStyle = '#8fe6ff26'; c.fillRect(0, Y(b, h), w, 1) }
    c.fillStyle = '#b3d2df'; c.textAlign = 'left'; for (const b of [80, 100, 120]) c.fillText(`${b} bpm`, 6, Y(b, h) - 10)
    plan.forEach(({ t, s }, i) => { const x = X(s, w), e = Math.min(w, X(s + t.duration, w)), W = e - x - 2, y = Y(t.bpm, h), S = Math.min(W, 46), g = c.createLinearGradient(0, y, 0, floor), tint = t.album.palette[0], now = sent && t === player.track, on = i === hot || now; c.globalAlpha = on ? 1 : hot >= 0 ? 0.55 : 0.85; g.addColorStop(0, tint); g.addColorStop(1, '#0a3a5000'); c.fillStyle = g; c.fillRect(x, y, W, floor - y); c.fillStyle = on ? '#fff' : '#d9f7ff'; c.fillRect(x, y - 1, W, on ? 3 : 1.5); const p = pic(t.album); if (p) c.drawImage(p, x, y - S - 3, S, S); if (on) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(x, y - S - 3, S, S) } if (now) { c.fillStyle = SPARK; c.fillRect(X(s + player.t, w) - 1, y, 2.5, floor - y) } }); c.globalAlpha = 1
    c.beginPath(); for (let i = 0; i < N; i++) c.lineTo((i / (N - 1)) * w, Y(line[i], h)); c.lineJoin = 'round'; c.strokeStyle = '#43c6ee66'; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke()
    c.fillStyle = '#c9f3ff'; c.fillRect(0, floor, w, 1); const step = mins > 120 ? 30 : mins > 60 ? 20 : 10; c.fillStyle = '#cfe9f3'; for (let m = 0; m < mins; m += step) { c.textAlign = 'left'; c.fillText(clock(new Date(start + m * 60000)), X(m * 60, w) + 4, h - 12) }
  }
  const list = rowList(run, { h: 40,
    make(i) { const { t, s } = plan[i], r = el(`<div class="row3" role="option"><time>${clock(new Date(start + s * 1000))}</time><img alt="" src="${t.album.coverUrl}"><b>${t.title}</b><span class="a3">${t.artist}</span><span class="g3">${t.album.genre}</span><span>${t.bpm} bpm</span><span>${time(t.duration)}</span><button title="Swap for another song like it" aria-label="Swap ${t.title}">Swap</button></div>`); r.onclick = (e) => { if (e.target.closest('button')) { ban.add(t.id); fill() } else begin(i) }; r.onpointerenter = () => { hot = i; list.paint(); draw() }; return r },
    mark(r, i) { r.classList.toggle('see', i === hot); r.classList.toggle('on', !!sent && plan[i]?.t === player.track) } }); run.onpointerleave = () => { hot = -1; list.paint(); draw() }
  run.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { hot = clamp(hot + d, 0, plan.length - 1); list.show(hot); draw() } else if (e.key === 'Enter' && plan[hot]) begin(hot); else return; e.preventDefault() }
  const begin = (i = 0) => { if (!plan.length) return; sent = plan; player.play(plan.map((x) => x.t), i); list.paint(); draw() }; $('.go3').onclick = () => begin()

  // Pull the line. A quick click on a column starts the evening there instead
  let last = null, went = false; const spot = (e) => { const b = cv.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width, 0, 1), clamp(LOW + ((b.height - 34 - (e.clientY - b.top)) / (b.height - 104)) * (HIGH - LOW), LOW, HIGH)] }, find = (x) => plan.findIndex((p) => x * mins * 60 >= p.s && x * mins * 60 < p.s + p.t.duration)
  cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); last = [...spot(e), e.clientX, e.clientY]; went = false; tip.hidden = true }
  cv.onpointermove = (e) => { const [x, b] = spot(e); if (last) { if (!went && Math.hypot(e.clientX - last[2], e.clientY - last[3]) < 5) return; went = true; hot = -1; const [i, j] = [last[0], x].map((v) => Math.round(v * (N - 1))), n = Math.abs(j - i); for (let k = 0; k <= n; k++) { const at = i + Math.sign(j - i) * k, v = last[1] + (b - last[1]) * (n ? k / n : 1); for (let m = -3; m <= 3; m++) if (line[at + m] !== undefined) line[at + m] += (v - line[at + m]) * (1 - Math.abs(m) / 4) ** 1.5 } last[0] = x; last[1] = b; if (shape) { shape = ''; words() } fill(); return }
    const i = find(x); if (i !== hot) { hot = i; seen() } tip.hidden = i < 0; if (i >= 0) { const { t, s } = plan[i]; if (tip.dataset.i !== t.id) { tip.dataset.i = t.id; tip.innerHTML = `<b>${t.title}</b><span>${t.artist}</span><span>${t.bpm} bpm, starts ${clock(new Date(start + s * 1000))}</span>` } const w = cv.offsetWidth; tip.style.left = `${clamp(x * w - tip.offsetWidth / 2, 4, w - tip.offsetWidth - 4)}px`; const y = Y(t.bpm, cv.offsetHeight); tip.style.top = `${y > 160 ? y - 56 - tip.offsetHeight - 8 : y + 16}px` } }
  cv.onpointerup = (e) => { if (last && !went) { const i = find(spot(e)[0]); if (i >= 0) begin(i) } last = null }; cv.onpointercancel = () => (last = null); cv.onpointerleave = () => { if (last) return; hot = -1; tip.hidden = true; list.paint(); draw() }

  const seen = calm(() => { list.paint(); if (hot >= 0) list.show(hot); draw() }, 80), words = () => {
    const put = (q, l, on, f) => $(q).replaceChildren(...l.map((x) => { const b = el(`<button aria-pressed="${on(x)}">${x}</button>`); b.onclick = () => { f(x); words(); fill() }; return b })), T = { '1 hour': 60, '2 hours': 120, '4 hours': 240 }
    put('.len3', Object.keys(T), (x) => T[x] === mins, (x) => (mins = T[x])); put('.shp3', Object.keys(SHAPES), (x) => x === shape, (x) => { shape = x; line.forEach((_, i) => (line[i] = SHAPES[x](i / (N - 1)))) }); put('.gen3', ['Any genre', ...genres], (x) => (x === 'Any genre' ? !only.size : only.has(x)), (x) => { if (x === 'Any genre') only.clear(); else if (!only.delete(x)) only.add(x) })
  }
  words(); new ResizeObserver(() => { list.paint(); draw() }).observe(field); playing(root, () => { list.paint(); draw() }); let sec = -1; player.subs.add(() => { if (sent && sec !== (sec = Math.floor(player.t / 5))) draw() }); fill(); keys(root)
}
