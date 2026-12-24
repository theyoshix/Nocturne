// Codex. An open book of light. The right page is the song list, the left page is the album you're looking at, and the thumb tabs down
// the edge jump to a letter, year or genre. Going to another part of the library turns the pages.
import { el, player, power, time } from '../shared.js'
import { deck, room, songs, tone } from './glow.js'
import { binOf, ink, label, looking, wash } from './hue.js'
import { chips, ply, put } from './kit.js'
import { fitted } from '../shared.js'
import './codex.css'

export default async function codex(root) {
  let A, G, on, bin = -1, wait = 0
  function open(a) {
    if (!a || a === on) return; on = a; const p = A.$('.left')
    p.querySelector('.art').src = a.coverUrl; p.querySelector('h2').textContent = a.title; p.querySelector('.who').textContent = `${a.artist}, ${a.year}`; p.querySelector('.what').textContent = `${a.genre}, ${a.format}, last played ${a.daysAgo} days ago`
    p.querySelector('ol').replaceChildren(...a.tracks.map((t, i) => { const b = el(`<li><button><i>${i + 1}</i><b>${t.title}</b><i>${time(t.duration)}</i></button></li>`); b.t = t; b.firstChild.onclick = () => player.play(a.tracks, i); return b })); mark()
  }
  const mark = () => { for (const l of A?.$$('.left li') ?? []) l.classList.toggle('on', l.t === player.track) }
  function turn(back) { const n = performance.now(); if (power.lite || A.small || n - wait < 130) return; wait = n; const leaf = el('<div class="leaf"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>'); A.$('.book').append(leaf); leaf.animate([{ transform: 'rotateY(0deg)', opacity: 0.9 }, { transform: 'rotateY(-90deg)', opacity: 1, offset: 0.5 }, { transform: 'rotateY(-180deg)', opacity: 0.2 }], { duration: 520, direction: back ? 'reverse' : 'normal', easing: 'ease-in-out' }).onfinish = () => leaf.remove() }
  const moved = (api) => { if (!api.items.length || !api.$('.thumbs')) return; const i = looking(api); open(api.items[i].album); const b = api.view === 'songs' ? binOf(api, i) : 0; if (b !== bin) { if (bin >= 0) turn(b < bin); bin = b } api.bins.forEach((x, k) => { if (x.tab) x.tab.ariaCurrent = k === b }) }
  await deck(root, `${wash}<canvas class="cv"></canvas>${chips}<div class="book"><section class="left pan" aria-label="Album"><img class="art" alt=""><div class="info"><h2></h2><p class="who"></p><p class="what"></p></div><ol></ol></section><div class="right">${songs}</div><div class="thumbs" aria-label="Jump to"></div></div>${ply}`, {
    scene: (cv) => room(cv, { seed: 1303, floor: 0.82, warm: 0.06, glow: [0.5, 0.6] }),
    layout(api) { A = api; ink(root, 'violet'); const { W, H, small } = api, w = small ? W - 40 : Math.min(1330, W - 90), left = small ? 0 : W < 1120 ? 0.36 : 0.42; G = { w, top: 56, h: H - (small ? 206 : 236) }; put(root, { bl: small ? 8 : (W - w) / 2 - 8, bw: w, bh: G.h, lw: w * left }) },
    built(api) { bin = -1; let last = -99; const h = G.h - 26; api.$('.thumbs').replaceChildren(...api.bins.map((x, k) => { const y = (k / api.bins.length) * h; x.tab = el(`<button style="top:${y.toFixed(1)}px;height:${(h / api.bins.length - 2).toFixed(1)}px" aria-label="${api.sort.name} ${x.b}, ${x.n} songs">${y - last >= 19 ? label(api, x).replace(' bpm', '') : ''}</button>`); if (y - last >= 19) last = y; x.tab.onclick = () => api.goTo(x.i); return x.tab })); moved(api) },
    moved, track: () => mark(),
    draw({ lv, lite }) { if (!G || A.small) return; const [c, W] = fitted(A.$('.cv')), y = G.top + G.h + 6; c.globalCompositeOperation = 'lighter'; const x = A.small ? W / 2 : (W - G.w) / 2 - 8 + G.w * (W < 1120 ? 0.36 : 0.42); const g = c.createLinearGradient(0, y, 0, G.top); g.addColorStop(0, tone.light); g.addColorStop(1, '#0000'); c.fillStyle = g; for (let i = 0; i < 26; i++) { const u = (i / 25 - 0.5) * 2, v = lite ? 0.3 : lv[i]; c.globalAlpha = 0.03 + v * 0.1; c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x + u * G.w * 0.62 - 12, G.top); c.lineTo(x + u * G.w * 0.62 + 12, G.top); c.lineTo(x + 3, y); c.fill() } },
  })
}
