// The wheel, over the combined player: hold Q or the right mouse button, flick, let go. Adapted from the kept wheel.js.
import { albums, el, player } from './depth.js'
const rad = Math.PI / 180, STEP = 27, HOLD = 2.5
const ICON = { play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', next: 'M16 5h2v14h-2zM4 5v14l11-7z', prev: 'M6 5h2v14H6zM20 5v14L9 12z', queue: 'M3 5h18v3H3zM3 11h18v3H3zM3 17h11v3H3z', albums: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z', look: 'M12 2a10 10 0 1 0 0 20zM14 2.200v19.600A10 10 0 0 0 14 2.200z', lay: 'M3 3h18v7H3zM3 12h10v9H3zM15 12h6v9h-6z', small: 'M3 3h18v18H3zM12 12v7h7v-7z' }
const pt = (a, r) => `${(Math.cos(a * rad) * r).toFixed(1)} ${(Math.sin(a * rad) * r).toFixed(1)}`, cell = (a, half, r0, r1) => { const g0 = 180 / Math.PI * HOLD / r0, g1 = 180 / Math.PI * HOLD / r1; return `M${pt(a - half + g1, r1)}A${r1} ${r1} 0 0 1 ${pt(a + half - g1, r1)}L${pt(a + half - g0, r0)}A${r0} ${r0} 0 0 0 ${pt(a - half + g0, r0)}Z` }
const angle = (i) => i * 45 - 90, off = (a, b) => ((a - b + 540) % 360) - 180

/** `more()` hands over the player's own entries: arrangements, looks and the small mode. */
export function wheel(root, more) {
  const veil = el('<div class="veil" hidden><svg class="ring" viewBox="-370 -370 740 740"></svg><div class="hub"><small></small><b></b><span></span></div></div>'), ring = veil.firstChild; root.append(veil); let open = false, stick = false, hot = null, list = [], from, back
  const items = () => { const m = more(); return [
    { name: player.on ? 'Pause' : 'Play', icon: player.on ? 'pause' : 'play', run: () => player.toggle() },
    { name: 'Up next', icon: 'queue', kids: player.queue.slice(player.i + 1, player.i + 5).map((x, k) => ({ name: x.title, sub: x.artist, img: x.album.coverUrl, run: () => player.play(player.queue, player.i + k + 1) })) },
    { name: 'Skip', icon: 'next', run: () => player.go(1) },
    { name: 'Albums', icon: 'albums', kids: [...albums].sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 5).map((a) => ({ name: a.title, sub: a.artist, img: a.coverUrl, run: () => player.play(a.tracks) })) },
    { name: 'Looks', icon: 'look', kids: m.looks }, { name: 'Panes', icon: 'lay', kids: m.sets }, { name: 'Back', icon: 'prev', run: () => player.go(-1) }, m.small] }
  const draw = () => {
    let s = `<circle class="volbg" r="98"/><circle class="vol" r="98" pathLength="100" stroke-dasharray="${player.vol} 100"/>`
    list.forEach((it, i) => { const on = hot?.i === i, [x, y] = pt(angle(i), 157).split(' '); s += `<g class="cell ${on ? 'on' : ''}" data-i="${i}"><path d="${cell(angle(i), 22.5, 110, 204)}"/><g transform="translate(${x} ${y})"><path class="ic" d="${ICON[it.icon]}" transform="translate(-14 -22) scale(1.16)"/><text y="24">${it.name}</text></g></g>`
      if (on) it.kids?.forEach((k, j) => { const b = angle(i) + (j - (it.kids.length - 1) / 2) * STEP, [kx, ky] = pt(b, 280).split(' '); s += `<g class="cell kid ${hot.j === j ? 'on' : ''}" data-i="${i}" data-j="${j}"><path d="${cell(b, STEP / 2, 212, 348)}"/>${k.img ? `<image href="${k.img}" x="${kx - 45}" y="${ky - 45}" width="90" height="90"/>` : `<text x="${kx}" y="${+ky + 6}" class="big">${k.name}</text>`}</g>` }) })
    ring.innerHTML = s; const it = hot && list[hot.i], k = it && hot.j != null ? it.kids[hot.j] : null, [a, b, c] = veil.lastChild.children; a.textContent = k ? it.name : hot ? '' : `Volume ${player.vol}`; b.textContent = k?.name ?? it?.name ?? player.track.title; c.textContent = k?.sub ?? (it ? (it.kids ? (it.kids.length ? 'Keep going outwards' : 'Nothing queued') : '') : player.track.artist)
  }
  const show = (s, at) => { back = document.activeElement; list = items(); open = true; stick = s; hot = null; veil.hidden = false; from = at; draw() }
  const close = (act) => { if (!open) return; open = false; veil.hidden = true; back?.focus?.({ preventScroll: true }); if (act && hot) { const it = list[hot.i]; (hot.j != null ? it.kids[hot.j] : it).run?.() } }
  let mouse = { x: innerWidth / 2, y: innerHeight / 2 }
  addEventListener('pointermove', (e) => {
    mouse = { x: e.clientX, y: e.clientY }; if (!open) return; const b = ring.getBoundingClientRect(), z = b.width / 740, o = stick ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : from, x = (e.clientX - o.x) / z, y = (e.clientY - o.y) / z, r = Math.hypot(x, y), a = Math.atan2(y, x) / rad, was = JSON.stringify(hot)
    if (r < 46) hot = null; else { const kids = hot && list[hot.i].kids, o1 = hot && off(a, angle(hot.i)); const stay = r > 206 && kids?.length && Math.abs(o1) < (kids.length * STEP) / 2 + 6, i = stay ? hot.i : (Math.round((a + 90) / 45) + 8) % 8, n = list[i].kids?.length; hot = { i, j: r > 206 && n ? Math.max(0, Math.min(n - 1, Math.floor(off(a, angle(i)) / STEP + n / 2))) : null } } if (JSON.stringify(hot) !== was) draw()
  })
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'q' && !e.repeat && !e.ctrlKey && !e.metaKey && !open && !e.target.matches?.('input, select')) show(false, mouse); if (!open) return; if (e.key === 'Escape') return close(); if (!stick) return
    const turn = { ArrowRight: 1, ArrowLeft: -1 }[e.key], kids = hot && list[hot.i].kids; if (turn) hot = hot?.j != null ? { i: hot.i, j: (hot.j + turn + kids.length) % kids.length } : { i: hot ? (hot.i + turn + 8) % 8 : 0, j: null }; if (e.key === 'ArrowUp') hot = !hot ? { i: 0, j: null } : kids?.length ? { i: hot.i, j: hot.j ?? 0 } : hot; if (e.key === 'ArrowDown') hot = hot?.j != null ? { i: hot.i, j: null } : null
    if (e.key.startsWith('Arrow')) { e.preventDefault(); draw() } if (e.key === 'Enter' && hot) { e.preventDefault(); if (kids && hot.j == null) { if (kids.length) { hot.j = 0; draw() } } else close(true) }
  }, true)
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'q' && open && !stick) close(true) }); addEventListener('blur', () => { if (!stick) close() })
  root.addEventListener('contextmenu', (e) => e.preventDefault()); root.addEventListener('pointerdown', (e) => { if (e.button === 2 && !open) { root.setPointerCapture(e.pointerId); show(false, { x: e.clientX, y: e.clientY }) } }); root.addEventListener('pointerup', (e) => { if (e.button === 2 && open && !stick) close(true) })
  root.addEventListener('wheel', (e) => { if (!open) return; e.preventDefault(); player.vol = Math.max(0, Math.min(100, player.vol - Math.sign(e.deltaY) * 5)); draw() }, { passive: false, capture: true })
  veil.onclick = (e) => { if (!stick) return; const c = e.target.closest('.cell'); if (!c) return close(); hot = { i: +c.dataset.i, j: c.dataset.j ? +c.dataset.j : null }; if (list[hot.i].kids && hot.j == null) return draw(); close(true) }
  return { show: () => show(true), open: () => open }
}
