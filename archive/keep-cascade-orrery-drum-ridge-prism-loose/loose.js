// Loose. Separate panes of light hanging in the room, each fed by its own beam from the projector. Drag one by its name, stretch it by
// its corner, or pick a ready-made arrangement.
import { albums, el, fitted, follow } from '../shared.js'
import { clamp, cover, deck, keys, name, room, songs, soon, tone, wave } from './glow.js'
import { power, put, still } from './kit.js'
import './loose.css'

const PANES = { songs: 'Songs', play: 'Now playing', discs: 'Albums', kinds: 'Filters', next: 'Next', meter: 'Levels' }
// left, top, width and height, as parts of the room
const SETS = { Spread: { wide: { kinds: [0.012, 0.05, 0.13, 0.62], songs: [0.158, 0.02, 0.475, 0.7], discs: [0.65, 0.06, 0.335, 0.5], next: [0.67, 0.59, 0.27, 0.13], play: [0.09, 0.75, 0.58, 0.21], meter: [0.69, 0.76, 0.28, 0.19] }, tall: { songs: [0.02, 0.012, 0.72, 0.52], kinds: [0.765, 0.03, 0.215, 0.5], discs: [0.04, 0.55, 0.53, 0.235], next: [0.6, 0.555, 0.375, 0.1], meter: [0.6, 0.675, 0.36, 0.11], play: [0.02, 0.805, 0.96, 0.17] } },
  Stacked: { wide: { discs: [0.02, 0.03, 0.46, 0.68], songs: [0.27, 0.07, 0.5, 0.65], kinds: [0.8, 0.03, 0.13, 0.62], next: [0.74, 0.68, 0.23, 0.13], meter: [0.03, 0.74, 0.2, 0.2], play: [0.25, 0.75, 0.47, 0.21] }, tall: { discs: [0.015, 0.012, 0.6, 0.34], kinds: [0.66, 0.03, 0.27, 0.42], songs: [0.07, 0.22, 0.84, 0.47], next: [0.03, 0.7, 0.42, 0.09], meter: [0.52, 0.7, 0.44, 0.09], play: [0.02, 0.805, 0.96, 0.17] } },
  Focus: { wide: { songs: [0.13, 0.03, 0.74, 0.7], play: [0.13, 0.755, 0.74, 0.21] }, tall: { songs: [0.02, 0.012, 0.96, 0.77], play: [0.02, 0.8, 0.96, 0.175] } } }
export default async function loose(root) {
  let A, size = '', set = 'Spread', top = 10, lvl = still.lv
  const pane = (k, html) => `<article class="pane pan" data-p="${k}" aria-label="${PANES[k]}"><header class="grip"><b>${PANES[k]}</b></header><div class="body">${html}</div><i class="size"></i></article>`
  const cols = () => { const w = A.$('.songs').clientWidth; if (!A.small) { const c = w < 600 ? 'few' : w < 900 ? 'mid' : 'all'; if (root.dataset.cols !== c) root.dataset.cols = c } A.box.dispatchEvent(new Event('scroll')) }
  function arrange(k) { set = k; const s = SETS[k][A.W < 1120 ? 'tall' : 'wide'], H = A.H; for (const p of A.$$('.pane')) { const r = s[p.dataset.p]; p.hidden = !r; if (r) { p.style.cssText = `left:${r[0] * A.W}px;top:${r[1] * (H - 44)}px;width:${r[2] * A.W}px;height:${r[3] * (H - 44)}px;z-index:${p.dataset.p === 'songs' ? 5 : 2}` } } for (const b of A.$$('.sets button')) b.ariaPressed = b.textContent === k; cols(); if (power.lite) draw(still) }
  function draw({ lv, lite }) {
    if (!A) return; lvl = lv; const [c, W, H] = fitted(A.$('.cv')), o = root.getBoundingClientRect(), x = W / 2, y = H - 14; c.globalCompositeOperation = 'lighter'
    if (!A.small) A.$$('.pane:not([hidden])').forEach((p, i) => { const b = p.getBoundingClientRect(), l = b.left - o.left, r = b.right - o.left, e = b.bottom - o.top, g = c.createLinearGradient(x, y, (l + r) / 2, e); g.addColorStop(0, tone.light); g.addColorStop(1, 'rgb(79 205 247 / .12)'); c.fillStyle = g; c.globalAlpha = p.classList.contains('held') ? 0.6 : 0.13 + (lite ? 0.1 : lv[i * 2] * 0.16); c.beginPath(); c.moveTo(x - 8, y); c.lineTo(l + 4, e); c.lineTo(r - 4, e); c.lineTo(x + 8, y); c.fill() })
    c.strokeStyle = tone.light; for (const [r, a] of [[60, 0.95], [82, 0.5], [110 + (lite ? 0 : lv[1] * 24), 0.25]]) { c.globalAlpha = a; c.lineWidth = 1.8; c.beginPath(); c.ellipse(x, y, r, r * 0.12, 0, 0, 7); c.stroke() }
    const M = A.$('.lv'); if (M.clientWidth) { const [d, w, h] = fitted(M), n = Math.max(8, Math.floor(w / 13)); d.fillStyle = tone.light; for (let i = 0; i < n; i++) { const v = lv[Math.floor((i / n) * 48)] * h; for (let q = 0; q < h; q += 7) { d.globalAlpha = q < v ? 0.95 : 0.1; d.fillRect(i * 13, h - q - 5, 10, 4.5) } } }
  }
  await deck(root, `<canvas class="cv"></canvas>${pane('discs', '<div class="grid"></div>')}${pane('kinds', '<div class="secs" aria-label="Filters"></div>')}${pane('next', soon)}${pane('meter', '<canvas class="lv"></canvas>')}${pane('play', `${cover}${name}${keys}<p class="fmt"></p>${wave}`)}${pane('songs', songs)}<div class="sets" aria-label="Arrangements">${Object.keys(SETS).map((k) => `<button>${k}</button>`).join('')}</div>`, {
    scene: (cv) => room(cv, { seed: 1103, floor: 0.84, warm: 0.14, glow: [0.5, 0.8] }),
    layout(api) { const first = !A; A = api; if (first) { wire(); for (const b of api.$$('.sets button')) b.onclick = () => arrange(b.textContent); api.$('.grid').append(...[...albums].sort((a, b) => a.artist.localeCompare(b.artist)).map((a) => { a.cd = el(`<button aria-label="Only ${a.title}, ${a.artist}" title="${a.title}, ${a.artist}"><img alt="" src="${a.coverUrl}"></button>`); a.cd.onclick = () => api.narrow(a.title, (t) => t.album === a); return a.cd })) } if (api.small) { for (const p of api.$$('.pane')) { p.style.cssText = ''; p.hidden = !['songs', 'play', 'kinds'].includes(p.dataset.p) } size = 's' } else if (size !== `${api.W}x${api.H}`) { size = `${api.W}x${api.H}`; queueMicrotask(() => arrange(set)); arrange(set) } },
    built(api) { const on = new Set(api.items.map((t) => t.album)); for (const a of albums) a.cd?.classList.toggle('dim', !on.has(a)) }, draw, track(t) { for (const a of albums) a.cd?.classList.toggle('now', a === t.album) },
  })
  cols()
  function wire() {
    for (const p of A.$$('.pane')) {
      p.addEventListener('pointerdown', () => { if (!A.small) p.style.zIndex = ++top }, true)
      const hold = (e, move) => { if (e.button || A.small) return; e.preventDefault(); const x = e.clientX, y = e.clientY, b = [p.offsetLeft, p.offsetTop, p.offsetWidth, p.offsetHeight]; p.classList.add('held'); follow((v) => { move(b, v.clientX - x, v.clientY - y); if (power.lite) draw(still) }, () => { p.classList.remove('held'); if (power.lite) draw(still) }) }
      p.querySelector('.grip').onpointerdown = (e) => hold(e, (b, x, y) => { p.style.left = `${clamp(b[0] + x, 80 - b[2], A.W - 80)}px`; p.style.top = `${clamp(b[1] + y, 0, A.H - 50)}px` })
      p.querySelector('.size').onpointerdown = (e) => hold(e, (b, x, y) => { const least = { songs: [420, 240], play: [430, 150], kinds: [130, 120], discs: [150, 130], next: [160, 86], meter: [130, 80] }[p.dataset.p]; p.style.width = `${Math.max(least[0], b[2] + x)}px`; p.style.height = `${Math.max(least[1], b[3] + y)}px`; if (p.dataset.p === 'songs') cols() })
    }
  }
}
