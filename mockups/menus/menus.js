// The song menu as it is, and with fewer things in it: as a list, a dial and an arc. And the small window that goes with each.
const P = { play: '<path d="M7 4.500v15l12-7.500z"/>', next: '<path d="M4 6h11M4 12h7M4 18h7M15 12v8l6-4z"/>', queue: '<path d="M4 6h16M4 12h16M4 18h8M18 15v6M15 18h6"/>', list: '<path d="M9 18V6l10-2v11"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="15" r="2.500"/>', go: '<path d="M5 12h14M13 6l6 6-6 6"/>', edit: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>' }
const ic = (k) => `<svg class="ic" viewBox="0 0 24 24">${P[k]}</svg>`, menu = $('#menu'), M = { way: 'list', at: null, what: null }
const mine = (al) => `--a:${al.a.join(' ')};--d:${dark(al.a, 0.52).map(Math.round).join(' ')};--pic:url(${al.pic})`
function what(s, album) {
  const al = s.al, lists = ['New playlist…', 'Late nights', 'Rainy days', 'Focus', 'Gym'], n = by && songs.filter((x) => x.al === al).length
  return { s, al, name: album ? al.title : s.title, acts: [{ k: 'play', say: 'Play' }, { k: 'next', say: 'Next' }, { k: 'queue', say: 'Queue' }],
    rows: [{ k: 'list', say: 'Playlist', more: lists }, { k: 'go', say: 'Go to', more: [...(album ? [] : [al.title]), s.artist, 'Electronic', 'Explorer'] }, { k: 'edit', say: 'Edit', more: album ? ['Tags…', 'Cover…', 'Convert…'] : ['Tags…', `Tags of all ${n}…`, 'Convert…'] }] }
}
const close = () => { menu.replaceChildren(); $('#veil').hidden = true }
const did = (say) => { close(); if (say === 'New playlist…') return small(); const t = $('#tip'); t.textContent = say; clearTimeout(did.t); did.t = setTimeout(() => (t.textContent = 'Right-click any song or spine'), 1400) }
/** Stars and a heart, wherever a shape puts them. */
function stars(w) {
  const l = [1, 2, 3, 4, 5].map((n) => { const b = el(`<button>★</button>`); b.onclick = () => { w.s.stars = w.s.stars === n ? 0 : n; paint(w.s.stars) }; b.onmouseenter = () => paint(n); b.onmouseleave = () => paint(w.s.stars); return b }), h = el(`<button class="ht">♥</button>`)
  const paint = (n) => l.forEach((b, i) => b.classList.toggle('lit', i < n)); paint(w.s.stars); h.classList.toggle('lit', !!w.s.love); h.onclick = () => { w.s.love = !w.s.love; h.classList.toggle('lit', w.s.love) }
  return [...l, h]
}
const rated = (w) => { const d = el('<div class="st"></div>'); d.append(...stars(w)); return d }
let wait = 0
/** Points at `b`. With something open beside it that waits a little, as the way there leads across other rows. */
const aim = (b, f, busy) => { b.onmouseenter = (v) => { clearTimeout(wait); if (v && busy()) wait = setTimeout(() => f(v), 160); else f(v ?? {}) }; b.addEventListener('mouseleave', () => clearTimeout(wait)); b.onclick = (v) => { clearTimeout(wait); f(v) } }
const hot = (b, others) => { others().forEach((x) => x.classList.remove('hot')); b.classList.add('hot') }

const WAYS = {
  today: ['Today', (w, x, y) => {
    const b = el(`<div class="today"><p>${w.name}</p></div>`); b.append(rated(w))
    for (const i of ['Play', 'Play next', 'Add to queue', '-', 'Add to playlist  ›', 'Edit tags…', 'Convert…', 'Show its album', `Only ${w.s.artist}`, 'Only Electronic', '-', 'Show in Explorer', 'Edit tags of all 55…', '-', 'Add pane…', 'Arrangement  ›']) { const r = i === '-' ? el('<hr>') : el(`<button class="rw">${i}</button>`); if (i !== '-') { r.onmouseenter = () => hot(r, () => all('.rw', b)); r.onmouseleave = () => r.classList.remove('hot'); r.onclick = () => did(i) } b.append(r) }
    menu.append(b); b.style.left = `${clamp(x, 8, innerWidth - 280)}px`; b.style.top = `${clamp(y, 52, innerHeight - b.offsetHeight - 8)}px`
  }],
  list: ['List', (w, x, y) => {
    const e = el(`<div style="position:absolute"><div class="today"><p>${w.name}</p></div></div>`), box = $('.today', e), flip = x + 480 > innerWidth, every = () => all(':scope > .rw', box), shut = () => $('.sub', e)?.remove()
    box.append(rated(w)); menu.append(e)
    for (const q of [{ say: 'Play' }, { say: 'Play next' }, { say: 'Add to queue' }, '-', ...w.rows]) {
      if (q === '-') { box.append(el('<hr>')); continue }
      const r = el(`<button class="rw"><span>${q.say}</span>${q.more ? '<span>›</span>' : ''}</button>`); box.append(r)
      aim(r, (v) => { if (r.classList.contains('hot') && q.more && $('.sub', e)) return; hot(r, every); shut(); if (!q.more) { if (v.type === 'click') did(q.say); return }
        const s = el('<div class="today sub"></div>'); for (const m of q.more) { const k = el(`<button class="rw">${m}</button>`); k.onmouseenter = () => { clearTimeout(wait); hot(k, () => all('.rw', s)) }; k.onmouseleave = () => k.classList.remove('hot'); k.onclick = () => did(m); s.append(k) }
        e.append(s); s.style.width = '200px'; s.style.left = `${flip ? -203 : 273}px`; s.style.top = `${Math.min(r.offsetTop - 7, innerHeight - 8 - s.offsetHeight - e.offsetTop)}px` }, () => !!$('.sub', e))
    }
    e.style.left = `${clamp(x, flip ? 211 : 8, innerWidth - 280)}px`; e.style.top = `${clamp(y, 52, innerHeight - box.offsetHeight - 8)}px`
  }],
  dial: ['Dial', (w, x, y) => {
    const its = [w.acts[1], w.acts[2], w.rows[0], w.rows[1], w.rows[2], w.acts[0]], A = TAU / 6, R = 186, r = 92, at = (a, d) => [Math.sin(a) * d, -Math.cos(a) * d], g = 0.018
    x = clamp(x, 350, innerWidth - 350); y = clamp(y, 246, innerHeight - 200)
    const wedge = (i) => { const a = (i - 0.5) * A + g, b = (i + 0.5) * A - g, p = [at(a, r), at(a, R), at(b, R), at(b, r)].map((q) => q.map((v) => v.toFixed(1)).join(' ')); return `M${p[0]}L${p[1]}A${R} ${R} 0 0 1 ${p[2]}L${p[3]}A${r} ${r} 0 0 0 ${p[0]}Z` }
    const e = el(`<div class="dial" style="${mine(w.al)};left:${x}px;top:${y}px"><svg class="disc" viewBox="-190 -190 380 380">${its.map((_, i) => `<path class="seg1" d="${wedge(i)}"/>`).join('')}${[104, 118, 132, 146, 160, 174].map((q) => `<circle class="groove" r="${q}"/>`).join('')}<circle class="ring" r="181" stroke-width="5" stroke-dasharray="1.200 ${(181 * TAU / 120 - 1.2).toFixed(3)}"/></svg><div class="mid"><b>${w.name}</b></div></div>`), segs = all('.seg1', e); $('.mid', e).append(rated(w))
    const labels = its.map((q, i) => { const [lx, ly] = at(i * A, 139), l = el(`<div class="lb" style="left:${lx}px;top:${ly}px">${ic(q.k)}${q.say}</div>`); e.append(l); return l })
    const on = (i) => { segs.forEach((s, k) => s.classList.toggle('hot', k === i)); labels.forEach((s, k) => s.classList.toggle('hot1', k === i)); all('.pill', e).forEach((q) => q.remove()); const more = its[i]?.more; if (!more) return
      const side = Math.round(Math.sin(i * A) * 10) / 10, flat = side === 0
      more.forEach((m, k) => { const u = k - (more.length - 1) / 2, py = flat ? 214 + k * 42 : at(i * A, 150)[1] + u * 42, px = flat ? 0 : Math.sign(side) * Math.max(Math.sqrt(Math.max(0, 204 ** 2 - py * py)), 60), b = el(`<button class="pill ${flat ? 'm' : side < 0 ? 'l' : ''}" style="left:${px}px;top:${py}px;--fx:${-Math.sign(side) * 40}px;--fy:0px;animation-delay:${k * 22}ms">${m}</button>`); b.onmouseenter = () => hot(b, () => all('.pill', e)); b.onmouseleave = () => b.classList.remove('hot'); b.onclick = () => did(m); e.append(b) })
      // Downward ones go above the edge of the window.
      if (flat) { const over = y + 214 + more.length * 42 - innerHeight + 20; if (over > 0) all('.pill', e).forEach((b, k) => { b.classList.remove('m'); const py = 36 + k * 42; b.style.top = `${py}px`; b.style.left = `${Math.sqrt(Math.max(0, 204 ** 2 - py * py)) + (py > 180 ? 40 : 0)}px` }) } }
    segs.forEach((s, i) => { s.onmouseenter = () => on(i); s.onclick = () => its[i].more || did(its[i].say) }); menu.append(e); e.on = on
  }],
  arc: ['Arc', (w, x, y) => {
    const its = [...w.acts, ...w.rows], flip = x + 520 > innerWidth, f = flip ? -1 : 1; x = clamp(x, 122, innerWidth - 122); y = clamp(y, 180, innerHeight - 140)
    const e = el(`<div class="arc ${flip ? 'flip' : ''}" style="${mine(w.al)};left:${x}px;top:${y}px"><div class="cov"></div><b class="nm">${w.name}</b></div>`)
    stars(w).forEach((b, i) => { const a = Math.PI + (i - 2.5) * 0.36; b.classList.add('star'); b.style.cssText = `left:${Math.cos(a) * 98 * f}px;top:${Math.sin(a) * 98}px;animation-delay:${i * 25}ms`; e.append(b) })
    const bend = (R, py) => Math.sqrt(Math.max(0, R * R - py * py)), put = (q, R, py, wide, k, sub) => { const b = el(`<button class="it ${sub ? 'sub' : ''}">${q.k ? ic(q.k) : ''}<span>${q.say}</span>${q.more ? (flip ? '‹' : '›') : ''}</button>`), px = bend(R, py); b.style.cssText = `top:${py - 19}px;width:${wide}px;${flip ? 'right' : 'left'}:${px}px;animation-delay:${k * 24}ms`; e.append(b); return b }
    const main = [], clear = () => all('.sub', e).forEach((q) => q.remove())
    its.forEach((q, i) => { const py = (i - 2.5) * 43, b = put(q, 120, py, 148, i); main.push(b); aim(b, (v) => { if (!q.more) { clear(); hot(b, () => main); if (v.type === 'click') did(q.say); return } if (b.classList.contains('hot') && $('.sub', e)) return; hot(b, () => main); clear()
      const n = q.more.length, mid = clamp(py, 60 - y + n * 21, innerHeight - y - n * 21 - 10); q.more.forEach((m, k) => { const u = (k - (n - 1) / 2) * 43, s = put({ say: m }, 0, mid + u, 200, k, true); s.style[flip ? 'right' : 'left'] = `${120 + 148 + 12 - (220 - bend(220, u))}px`; s.onmouseenter = () => { clearTimeout(wait); hot(s, () => all('.sub', e)) }; s.onmouseleave = () => s.classList.remove('hot'); s.onclick = () => did(m) }) }, () => !!$('.sub', e)) })
    menu.append(e)
  }],
}
/** The small window: a name for a playlist. */
function small() {
  close(); $('#veil').hidden = false; const al = songs[st.on].al, x = innerWidth / 2, y = innerHeight / 2, inside = '<h2>New playlist</h2><div class="field">Rainy nights</div><div class="btns"><button class="no">Cancel</button><button class="yes">Save</button></div>'
  const e = M.way === 'dial' ? el(`<div style="position:absolute;left:${x}px;top:${y}px"><div class="w lens">${inside}<svg class="tk" viewBox="-215 -215 430 430"><circle r="199" fill="none" stroke="var(--lit)" stroke-width="9" opacity=".7" stroke-dasharray="1.400 ${(199 * TAU / 120 - 1.4).toFixed(3)}"/></svg></div></div>`)
    : M.way === 'arc' ? el(`<div style="position:absolute;left:${x}px;top:${y}px;${mine(al)}"><div class="w bow"><div class="knob"></div>${inside}</div></div>`)
    : el(`<div class="w box" style="left:${x - 230}px;top:${y - 100}px">${inside}</div>`)
  all('.btns button', e).forEach((b) => (b.onclick = close)); menu.append(e)
}
const open = () => { close(); WAYS[M.way][1](M.what, ...M.at) }
addEventListener('contextmenu', (e) => { e.preventDefault(); const r = e.target.closest('#list .row'), sp = e.target.closest('#list .sp'); if (!r && !sp) return close(); const s = r ? songs[+r.id.slice(1)] : songs.find((q) => sp.closest('.g').ids.has(q.id)); M.at = [e.clientX, e.clientY]; M.what = what(s, !r); open() })
addEventListener('pointerdown', (e) => { if (!e.button && !e.target.closest('#menu, #bar') && (menu.firstChild)) close() }); addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
for (const [k, [name]] of Object.entries(WAYS)) { const b = el(`<button aria-pressed="${k === M.way}">${name}</button>`); b.onclick = () => { M.way = k; all('#ways button').forEach((x) => (x.ariaPressed = x === b)); open() }; $('#ways').append(b) }
$('#win').onclick = small; $('#slower').onclick = (e) => { const v = document.documentElement.classList.toggle('slowly'); e.currentTarget.ariaPressed = v }
M.at = [innerWidth * 0.3, innerHeight * 0.4]; M.what = what(songs[11]); open()
