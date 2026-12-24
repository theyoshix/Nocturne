// Console. A mixing desk for the library. Each channel shows how your songs spread out over the years, tempos, plays and lengths, with
// two faders to say which part you want. The list follows while you slide.
import { el, fitted, follow, genres, time } from '../shared.js'
import { clamp, deck, room, songs, tone, WHITE } from './glow.js'
import { bare, ply, power, put, still } from './kit.js'
import './console.css'

const CH = [{ k: 'year', name: 'Year', lo: 2004, hi: 2026, step: 1, get: (t) => t.album.year, say: String }, { k: 'bpm', name: 'Tempo', lo: 60, hi: 140, step: 4, get: (t) => t.bpm, say: (v) => `${v}` }, { k: 'plays', name: 'Plays', lo: 0, hi: 180, step: 10, get: (t) => t.plays, say: String }, { k: 'length', name: 'Length', lo: 90, hi: 345, step: 15, get: (t) => t.duration, say: time }]
export default async function desk(root) {
  let A, mine = ''
  for (const c of CH) { c.n = Math.round((c.hi - c.lo) / c.step) + 1; c.a = 0; c.b = c.n - 1 }
  const at = (c, i) => c.lo + i * c.step, full = (c) => c.a === 0 && c.b === c.n - 1, idx = (c, v) => clamp(Math.floor((v - c.lo) / c.step), 0, c.n - 1)
  const words = (c) => { const u = { bpm: ' bpm', plays: ' plays' }[c.k] ?? ''; return c.a === c.b ? c.say(at(c, c.a)) + u : `${c.say(at(c, c.a))} to ${c.say(at(c, c.b))}${u}` }
  function apply() { const use = CH.filter((c) => !full(c)).map((c) => ({ get: c.get, a: c.a, b: c.b, c })); mine = use.map((u) => words(u.c)).join(', '); if (use.length) A.narrow(mine, (t) => use.every((u) => { const i = idx(u.c, u.get(t)); return i >= u.a && i <= u.b })); else A.$('.only')?.click(); show() }
  function show() { for (const c of CH) { const s = c.el; s.style.setProperty('--a', c.a / c.n); s.style.setProperty('--b', (c.b + 1) / c.n); const [x, y] = s.querySelectorAll('.fd'); for (const [n, i] of [[x, c.a], [y, c.b]]) { n.ariaValueNow = i; n.ariaValueText = c.say(at(c, i)); n.firstChild.textContent = c.say(at(c, i)) } s.classList.toggle('set', !full(c)) } }
  function draw({ lv, lite }) {
    if (!A) return; for (const c of CH) { const cv = c.el.querySelector('canvas'), [g, w, h] = fitted(cv), top = Math.max(...c.all), bh = h / c.n; g.globalCompositeOperation = 'lighter'
      c.all.forEach((n, i) => { const y = h - (i + 1) * bh, on = i >= c.a && i <= c.b, want = c.now[i] / top; c.v[i] = lite ? want : c.v[i] + (want - c.v[i]) * 0.16; g.fillStyle = tone.light; g.globalAlpha = 0.16; g.fillRect(0, y + 1, (n / top) * w, bh - 2); g.globalAlpha = on ? 0.85 : 0.2; g.fillRect(0, y + 1, c.v[i] * w * (lite ? 1 : 0.95 + lv[i % 48] * 0.12), bh - 2) }) }
    const [g, w, h] = fitted(A.$('.vu')); for (let s = 0; s < 2; s++) { const n = 34, v = (lite ? 0.5 : Math.min(1, lv[s + 1] * 0.8 + 0.25)) * n; for (let i = 0; i < n; i++) { g.fillStyle = i > 27 ? WHITE : tone.light; g.globalAlpha = i < v ? 0.95 : 0.13; g.fillRect((i / n) * w, s * (h / 2) + 1, w / n - 3, h / 2 - 4) } }
  }
  const channels = `<div class="desk pan"><div class="chs">${CH.map((c) => `<div class="ch" data-k="${c.k}"><h2>${c.name}</h2><div class="well"><canvas></canvas><i class="zone"></i><button class="fd lo" role="slider" aria-label="${c.name}, from" aria-valuemin="0" aria-valuemax="${c.n - 1}"><span></span></button><button class="fd hi" role="slider" aria-label="${c.name}, to" aria-valuemin="0" aria-valuemax="${c.n - 1}"><span></span></button></div><button class="all">All</button></div>`).join('')}</div><canvas class="vu" aria-hidden="true"></canvas><div class="secs" aria-label="Filters"></div></div>`
  await deck(root, `${channels}${songs}${ply}`, {
    scene: (cv) => room(cv, { seed: 1511, floor: 0.84, warm: 0.1, glow: [0.3, 0.8] }),
    layout(api) { const first = !A, { W, H, small } = api, top = W < 1120, dw = small ? W - 16 : top ? W - 32 : 560, dh = small ? 262 : top ? 372 : H - 190; if (first) { for (const c of CH) { c.el = root.querySelector(`[data-k=${c.k}].ch`); c.all = Array(c.n).fill(0); for (const t of api.all) c.all[idx(c, c.get(t))]++; c.now = [...c.all]; c.v = [...c.all].map(() => 0) } } A = api; api.$('.songs').classList.add('at'); put(root, { dw, dh, sl: small ? 8 : top ? 16 : dw + 34, sw: top ? dw : W - dw - 52, st: small ? 278 : top ? 400 : 16, sh: H - (small ? 278 + 146 : top ? 400 + 170 : 190) }); if (first) wire(); show() },
    built(api) { if (mine && api.$('.only')?.textContent !== mine) { mine = ''; for (const c of CH) { c.a = 0; c.b = c.n - 1 } show() } for (const c of CH) { c.now.fill(0); for (const t of api.items) c.now[idx(c, c.get(t))]++ } if (power.lite) draw(still) }, draw,
  })
  function wire() {
    for (const c of CH) {
      const well = c.el.querySelector('.well'), [lo, hi] = c.el.querySelectorAll('.fd'), set = (end, i) => { if (end === 'a') c.a = clamp(i, 0, c.b); else c.b = clamp(i, c.a, c.n - 1); apply() }
      well.onpointerdown = (e) => { e.preventDefault(); const r = well.getBoundingClientRect(), to = (v) => (1 - (v.clientY - r.top) / r.height) * c.n, p = to(e), end = e.target.closest('.lo') ? 'a' : e.target.closest('.hi') ? 'b' : Math.abs(p - c.a) < Math.abs(p - c.b - 1) ? 'a' : 'b'; const go = (v) => { const q = Math.round(to(v)); set(end, end === 'a' ? q : q - 1) }; if (!e.target.closest('.fd')) go(e); (end === 'a' ? lo : hi).focus({ preventScroll: true }); follow(go) }
      for (const [n, end] of [[lo, 'a'], [hi, 'b']]) n.onkeydown = (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); set(end, c[end] + d) } }
      c.el.querySelector('.all').onclick = () => { c.a = 0; c.b = c.n - 1; apply() }
    }
  }
}
