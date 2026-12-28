// The shelf once more: names in the middle, and a few ways for a cover to come out.
st.kind = 'spines'; st.move = 'slide'; st.fill = 'blur'
const build = show, group = (s) => all('#list .g').find((g) => g.ids.has(s))
show = (stay) => {
  if (stay && $('#list .g')?.ids) return pick()
  build(stay); const order = [...songs].sort(by[st.sort]), rows = all('#list .row'); rows.forEach((r, i) => (r.id = `s${order[i].id}`))
  const gs = all('#list .g'); let n = 0
  gs.forEach((g, i) => {
    const l = order.slice(n, n + all('.row', g).length); n += l.length; g.ids = new Set(l.map((s) => s.id)); if (st.sort !== 'album') return
    const al = l[0].al, h = l.length * 37 + 6, sp = $('.sp', g), wide = st.size === 'side' ? 190 : 224
    sp.replaceChildren(el(`<div class="face">${l.length > 2 ? `<em><span>${al.title}</span>${h > 240 ? `<small>${al.artist}</small>` : ''}</em>` : `<img alt="" src="${al.pic}">`}</div>`), el(`<div class="slot"><div class="case"><div class="fill"><i></i><i></i></div><i class="rec"></i><img alt="" src="${al.pic}"></div></div>`))
    g.fits = Math.min(h, wide); g.wide = wide; size(g)
    let wait = 0; sp.onmouseenter = () => { if (!g.classList.contains('now')) wait = setTimeout(() => { const l = $('#list').getBoundingClientRect(), r = sp.getBoundingClientRect(), v = g.wide, y = clamp(r.top + (r.height - v) / 2, l.top + 6, l.bottom - v - 6); g.style.setProperty('--top', `${Math.round(y - r.top)}px`); sp.classList.add('out') }, 90) }; sp.onmouseleave = () => { clearTimeout(wait); sp.classList.remove('out') }
    sp.onclick = () => { if (g.classList.contains('now')) return; clearTimeout(wait); st.on = l[0].id; pick() }
  })
  see()
}
/** Playing, a cover's no taller than its songs. A look at one's as big as they get. */
function size(g) { const on = g.classList.contains('now'), v = on ? g.fits : g.wide; g.style.setProperty('--open', `${v}px`); g.style.setProperty('--room', `${g.fits + (st.move === 'record' ? Math.round(g.fits * 0.29) : 0)}px`) }
function pick() {
  all('#list .row.on').forEach((r) => r.classList.remove('on')); $(`#s${st.on}`).classList.add('on')
  const to = group(st.on); all('#list .g').forEach((g) => { const on = g === to; if (on === g.classList.contains('now')) return; $('.sp', g).classList.remove('out'); g.classList.toggle('now', on); if (st.sort === 'album' && on) size(g); else if (st.sort === 'album') setTimeout(() => { if (!g.classList.contains('now')) size(g) }, st.slow ? 4000 : 800) })
}
/** Names and the open cover stay in the middle of what's showing. */
function see() { const b = $('#list').getBoundingClientRect(); all('#list .sp em').forEach((e) => { const r = e.parentElement.getBoundingClientRect(), a = Math.max(0, b.top - r.top), z = Math.max(0, r.bottom - b.bottom), h = Math.max(Math.min(150, r.height), r.height - a - z); e.style.setProperty('--from', `${Math.min(a, r.height - h)}px`); e.style.setProperty('--seen', `${h}px`) })
  for (const g of all('#list .g')) { if (!g.fits) continue; const r = g.getBoundingClientRect(), H = r.height - 2, a = Math.max(0, b.top - r.top), z = Math.max(0, r.bottom - b.bottom); g.style.setProperty('--cy', `${Math.round(clamp(a + (H - a - z - g.fits) / 2, 0, H - g.fits))}px`) } }
$('#list').onscroll = see; addEventListener('resize', see)
const dressList = () => { $('#list').classList.add(`m-${st.move}`, `f-${st.fill}`); $('#list').classList.toggle('slow', !!st.slow) }, again = show; show = (stay) => { again(stay); dressList() }
const go = () => { if (st.sort !== 'album') return; const i = songs[st.on].al.i, to = albums[(i + 1) % albums.length]; st.on = songs.find((s) => s.al === to).id; pick(); const g = group(st.on), l = $('#list'), y = g.offsetTop - l.offsetTop; if (y < l.scrollTop || y + g.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTo({ top: y - 90, behavior: 'smooth' }) }
$('#next').onclick = go; $('#slow').onclick = (e) => { st.slow = !st.slow; e.currentTarget.ariaPressed = st.slow; dressList() }
for (const [k, name] of [['slide', 'Slide'], ['record', 'Record']]) { const b = el(`<button aria-pressed="${st.move === k}">${name}</button>`); b.onclick = () => { st.move = k; all('#moves button').forEach((x) => (x.ariaPressed = x === b)); show(); requestAnimationFrame(() => { const g = $('#list .g.now'); if (!g || st.sort !== 'album') return; g.classList.remove('now'); setTimeout(() => g.classList.add('now'), 60 + 0) }) }; $('#moves').append(b) }
for (const [k, name] of [['blur', 'Blur'], ['mirror', 'Mirror'], ['crop', 'Crop'], ['gap', 'Gap']]) { const b = el(`<button aria-pressed="${st.fill === k}">${name}</button>`); b.onclick = () => { $('#list').classList.replace(`f-${st.fill}`, `f-${k}`); st.fill = k; all('#fills button').forEach((x) => (x.ariaPressed = x === b)) }; $('#fills').append(b) }
show()
