// Departures. The library as a station board made of light. The big sign says what's playing and how long until each of the next songs
// leaves. Sort or filter, and the letters flip over to their new places.
import { el, player, power, time } from '../shared.js'
import { cover, deck, keys, name, room, songs, soon, wave } from './glow.js'
import { ink, wash } from './hue.js'
import { chips, put } from './kit.js'
import './board.css'

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
export default async function board(root) {
  let A, last = '', turn = 0
  /** Letters roll to their word from the left. They're all in place within a quarter of a second. */
  function flip(nodes) { if (power.lite) return; const it = nodes.map((n) => [n, n.dataset.w ?? (n.dataset.w = n.textContent)]), me = ++turn, t0 = performance.now(); const step = () => { const k = (performance.now() - t0) / 230; for (const [n, w] of it) n.textContent = k >= 1 || me !== turn ? w : [...w].map((ch, i) => (ch === ' ' || i / w.length < k * 1.2 - 0.2 ? ch : ABC[(Math.random() * 36) | 0])).join(''); if (k < 1 && me === turn) requestAnimationFrame(step) }; step() }
  function next() {
    if (!A) return; let left = player.track.duration - player.t; const q = player.queue.slice(player.i + 1, player.i + 5), list = q.map((t) => { const s = left; left += t.duration; return [t, s < 60 ? 'Next' : `${Math.round(s / 60)} min`] }), key = list.map(([t, s]) => t.id + s).join(); if (key === last) return; last = key
    A.$('.dep').replaceChildren(...list.map(([t, s], i) => { const b = el(`<button aria-label="Play ${t.title} now"><b>${s}</b><span>${t.title}</span><i>${t.artist}</i></button>`); b.onclick = () => player.play(player.queue, player.i + 1 + i); return b }))
  }
  await deck(root, `${wash}<section class="sign pan" aria-label="Now playing">${cover}${name}${keys}<p class="fmt"></p>${wave}<div class="dep" aria-label="Leaving next"></div>${soon}</section>${chips}${songs}`, {
    scene: (cv) => room(cv, { seed: 1901, floor: 0.9, warm: 0.05, glow: [0.5, 0.1] }),
    layout(api) { A = api; ink(root, 'ice'); const { W, H, small } = api, sh = small ? 210 : 196, st = sh + (small ? 58 : 64); api.$('.songs').classList.add('at'); put(root, { gh: sh, sl: small ? 8 : 16, sw: W - (small ? 16 : 32), st, sh: H - st - 14 }) },
    built(api) { const h = api.box.clientHeight / api.rowH; flip(api.$$('.row').slice(0, h + 3).flatMap((r) => [...r.querySelectorAll('.c-title b, .c-artist button, .c-album button, .c-genre, .c-year, .c-length')])) }, draw: next, track(t) { queueMicrotask(() => { const h = root.querySelector('h1'); h.dataset.w = t.title; next() }) },
  })
}
