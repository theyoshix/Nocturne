// Projector, carousel: the albums stand in a ring on the table, in the order of the list. Turn the ring and the songs
// follow; scroll the songs and the ring turns with them.
import { clamp, el, keys, library, player, playing, room, songTable, strip, pose, tools } from './depth.js'
import './carousel.css'

const N = 18, STEP = 360 / N
export default async function (root) {
  const lib = await library(); root.append(el('<div class="d3"><div class="world"><div class="floor"></div><div class="spin"></div><section class="songs7 glass"></section></div><div class="lab7"><b></b><span></span></div></div>'))
  const $ = (q) => root.querySelector(q), world = $('.world'), spin = $('.spin'), pane = $('.songs7'), lab = $('.lab7'), table = songTable(lib, { h: 38, pick: (w) => (w > 860 ? ['title', 'artist', 'album', 'genre', 'year', 'bpm', 'length'] : w > 620 ? ['title', 'artist', 'album', 'year', 'length'] : w > 480 ? ['title', 'artist', 'album', 'length'] : ['title', 'artist', 'length']) }), body = table.querySelector('.body')
  $('.d3').prepend(room('den')); pane.append(tools(lib), table); $('.d3').append(strip())
  let order = [], first = [], pos = 0, to = 0, id = 0, last = 0, R = 300, S = 130, quiet = 0; const live = new Map()
  const stand = () => {
    for (const [j, b] of live) if (Math.abs(j - pos) > N / 2 - 0.5 || !order[j]) { b.remove(); live.delete(j) }
    for (let j = Math.max(0, Math.ceil(pos - N / 2 + 0.5)); j < Math.min(order.length, pos + N / 2 - 0.5); j++) { let b = live.get(j); if (!b) { const a = order[j]; b = el(`<button class="card7" aria-label="${a.title}, ${a.artist}" title="${a.title}, ${a.artist}"><img alt="" src="${a.coverUrl}"></button>`); b.onclick = () => { if (!moved) turn(j, true) }; live.set(j, b); spin.append(b) } const d = j - pos, g = Math.max(0, 1 - Math.abs(d)); b.style.transform = `rotateY(${(d * STEP).toFixed(2)}deg) translateZ(${(R + g * S * 0.55).toFixed(1)}px) translateY(${(-g * S * 0.16).toFixed(1)}px) scale(${(1 + g * 0.34).toFixed(3)})`; b.style.opacity = (1 - 0.6 * (Math.abs(d) / (N / 2))).toFixed(2) }
    const a = order[Math.round(pos)]; lab.hidden = !a; if (a && lab.firstChild.textContent !== a.title) { lab.firstChild.textContent = a.title; lab.lastChild.textContent = `${a.artist}, ${a.year}, ${a.tracks.length} songs` }
  }
  const step = (now) => { id = requestAnimationFrame(step); if (now - last < 32) return; last = now; pos += (to - pos) * 0.3; if (Math.abs(to - pos) < 0.01) { pos = to; cancelAnimationFrame(id); id = 0 } stand() }
  const turn = (j, lead) => { to = clamp(j, 0, Math.max(0, order.length - 1)); if (Math.abs(to - pos) > N) pos = to - Math.sign(to - pos) * 8; if (lead) { quiet = performance.now() + 400; table.jump(first[Math.round(to)]) } id ||= requestAnimationFrame(step) }
  const fresh = () => { const seen = new Map(); lib.items.forEach((t, i) => { if (!seen.has(t.album)) seen.set(t.album, i) }); order = [...seen.keys()]; first = [...seen.values()]; for (const b of live.values()) b.remove(); live.clear(); to = pos = Math.max(0, order.indexOf(player.track?.album)); stand() }
  body.addEventListener('scroll', () => { if (performance.now() < quiet) return; const t = lib.items[Math.min(lib.items.length - 1, Math.round(body.scrollTop / 38) + Math.floor((body.clientHeight * 0.3) / 38))], j = order.indexOf(t?.album); if (j >= 0 && j !== to) turn(j) }, { passive: true })
  // Drag or scroll the ring
  let from, moved; const d3 = $('.d3'); d3.addEventListener('pointerdown', (e) => { moved = false; if (!e.target.closest('.songs7, .strip')) from = { x: e.clientX, to } }); addEventListener('pointermove', (e) => { if (!from) return; const d = (from.x - e.clientX) / (S * 0.75); if (Math.abs(d) > 0.08) moved = true; if (moved) { to = clamp(from.to + d, 0, order.length - 1); id ||= requestAnimationFrame(step) } }); addEventListener('pointerup', () => { if (from && moved) turn(Math.round(to), true); from = null })
  d3.addEventListener('wheel', (e) => { if (!e.target.closest('.songs7')) turn(Math.round(to) + Math.sign(e.deltaY), true) }, { passive: true })
  const layout = () => { const w = root.clientWidth, h = root.clientHeight, sm = w < 600, wide = w > 1050, foot = sm ? 104 : 90; root.classList.toggle('sm', sm); R = Math.min(w * 0.46, 560); S = sm ? 88 : wide ? 144 : 122; const W = Math.min(w - (sm ? 24 : 90), 1180), H = h - foot - (sm ? 262 : wide ? 290 : 330); world.style.cssText += `;width:${w}px;height:${h}px`; pane.style.cssText = `left:${(w - W) / 2}px;top:22px;width:${W}px;height:${H}px`; root.style.setProperty('--S', `${S}px`)
    const y = h - foot - (sm ? 78 : wide ? 152 : 128) - S / 2; spin.style.cssText = `left:${w / 2}px;top:${y}px;transform:translateZ(${-R}px) rotateX(-13deg)`; const d = R * 2.3; $('.floor').style.cssText = `width:${d}px;height:${d}px;left:${w / 2 - d / 2}px;top:${y - d / 2}px;transform:translateZ(${-R}px) rotateX(-13deg) translateY(${S * 0.56}px) rotateX(90deg)`; lab.style.bottom = `${foot + 8}px`; stand() }
  lib.subs.add(fresh); layout(); fresh(); new ResizeObserver(layout).observe(root); playing(root, (t) => { const j = order.indexOf(t.album); if (j >= 0) turn(j) }); pose(world, 0, 0); keys(root, (e) => { if (e.key === 'ArrowLeft') turn(Math.round(to) - 1, true); else if (e.key === 'ArrowRight') turn(Math.round(to) + 1, true); else return false; return true })
}
