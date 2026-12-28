// Three ways for an album to be more than a word in a column. Each has to make sense when it's not sorted by album too.
const all = (s, e = document) => [...e.querySelectorAll(s)], st = { kind: 'bands', sort: 'album', look: 'holo', size: 'wide', on: 9, open: -1 }
const ALBUMS = [
  ['Chrome Tongues', 'Mono Ghost', 2019, [236, 92, 190], [120, 214, 92], 9], ['Night Shift', 'Hex Parade', 2021, [90, 236, 226], [92, 120, 244], 7], ['Late Trains', 'Marrow & Pine', 2014, [255, 92, 96], [255, 206, 92], 10],
  ['Velvet Districts', 'Rook & Wire', 2023, [164, 122, 255], [255, 120, 170], 2], ['White Noise', 'Anna Voss', 2009, [222, 226, 232], [140, 160, 186], 6], ['Copper Weather', 'Ilse Varga', 2017, [250, 146, 74], [58, 196, 186], 8],
  ['Signals', 'Various artists', 2025, [255, 214, 90], [214, 60, 84], 1], ['Low Orbit', 'Halden', 2011, [70, 130, 255], [240, 240, 255], 7], ['The Garden Under the Station', 'Kasei Dial', 2020, [110, 214, 130], [250, 240, 170], 5],
]
const W1 = ['Paper', 'Static', 'Glass', 'Neon', 'Hollow', 'Midnight', 'Velvet', 'Phantom', 'Chrome', 'Late', 'Electric'], W2 = ['Mirage', 'Transit', 'Lagoon', 'Stairs', 'Engines', 'Arcade', 'Weather', 'Horizon', 'Garden', 'Satellites', 'Theatre', 'Signal']
/** A made-up cover, in one of a few styles. */
function paint([, , , a, b], i) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), r = rnd(i * 31 + 7), S = 400; c.width = c.height = S
  const g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, rgb(dark(a, 0.6))); g.addColorStop(1, rgb(dark(b, 0.55))); x.fillStyle = g; x.fillRect(0, 0, S, S)
  if (i % 4 === 0) { for (let k = 9; k > 0; k--) { x.fillStyle = rgb(k % 2 ? a : dark(b, 0.25)); x.beginPath(); x.arc(S * 0.56, S * 0.6, k * 21, 0, TAU); x.fill() } }
  if (i % 4 === 1) { x.fillStyle = rgb(light(b, 0.3)); x.beginPath(); x.arc(280, 120, 62, 0, TAU); x.fill(); for (let k = 0; k < 7; k++) { x.fillStyle = rgb(dark(k % 2 ? a : b, k * 0.1)); x.beginPath(); x.moveTo(0, 190 + k * 32); for (let q = 0; q <= S; q += 50) x.lineTo(q, 190 + k * 32 - r() * 60); x.lineTo(S, S); x.lineTo(0, S); x.fill() } }
  if (i % 4 === 2) { for (let k = 0; k < 13; k++) { x.fillStyle = rgb(r() < 0.5 ? a : b, 0.85); const w = 20 + r() * 46, h = 90 + r() * 260; x.fillRect(k * 31, S - h, w, h); x.fillStyle = rgb(dark(a, 0.7)); for (let y = S - h + 12; y < S; y += 22) x.fillRect(k * 31 + 7, y, 8, 11) } }
  if (i % 4 === 3) { x.lineWidth = 15; for (let k = 0; k < 16; k++) { x.strokeStyle = rgb(k % 3 ? a : b, 0.9); x.beginPath(); x.moveTo(-40, k * 38 - 90); x.bezierCurveTo(130, k * 38 + 120, 240, k * 38 - 220, 450, k * 38); x.stroke() } }
  return c.toDataURL('image/jpeg', 0.88)
}
const albums = ALBUMS.map((d, i) => ({ i, title: d[0], artist: d[1], year: d[2], a: d[3], b: d[4], pic: paint(d, i) })), songs = [], roll = rnd(77)
ALBUMS.forEach((d, i) => { for (let n = 0; n < d[5]; n++) songs.push({ id: songs.length, al: albums[i], no: n + 1, title: `${W1[(songs.length * 7 + i) % 11]} ${W2[(songs.length * 5 + i) % 12]}`, artist: d[1] === 'Various artists' ? 'Ada Volt' : d[1], len: 120 + Math.floor(roll() * 220), plays: Math.floor(roll() ** 2 * 110), stars: 1 + Math.floor(roll() * 5) }) })
const by = { album: (a, b) => a.id - b.id, plays: (a, b) => b.plays - a.plays, title: (a, b) => a.title.localeCompare(b.title) }
const mins = (l) => `${Math.round(l.reduce((s, t) => s + t.len, 0) / 60)} min`, many = (n) => `${n} ${n === 1 ? 'song' : 'songs'}`

const COL = { pic: ['28px', '', (s) => `<img alt="" src="${s.al.pic}">`], no: ['24px', '', (s) => `<span class="r">${s.no}</span>`], title: ['minmax(0,1.5fr)', 'Title', (s) => `<span><b>${s.title}</b>${st.sort === 'album' && st.kind !== 'now' && s.artist !== s.al.artist ? ` ${s.artist}` : ''}</span>`], artist: ['minmax(0,1fr)', 'Artist', (s) => `<span>${s.artist}</span>`], album: ['minmax(0,1.1fr)', 'Album', (s) => `<span>${s.al.title}</span>`], stars: ['92px', 'Stars', (s) => `<span class="stars">${'★'.repeat(s.stars)}<i>${'★'.repeat(5 - s.stars)}</i></span>`], plays: ['54px', 'Plays', (s) => `<span class="r">${s.plays || ''}</span>`], len: ['50px', 'Length', (s) => `<span class="r">${time(s.len)}</span>`] }
function columns() {
  const n = st.sort === 'album' && st.kind !== 'now', small = st.size === 'side'
  return [...(n ? ['no'] : st.kind === 'spines' ? [] : ['pic']), 'title', ...(n ? [] : ['artist']), ...(n || small ? [] : ['album']), ...(small ? [] : ['stars']), 'plays', 'len']
}
const row = (s, cols) => { const e = el(`<div class="row ${s.id === st.on ? 'on' : ''}">${cols.map((c) => COL[c][2](s)).join('')}</div>`); e.onclick = () => { st.on = s.id; st.open = -1; show(true) }; return e }
function show(stay) {
  const list = $('#list'), at = list.scrollTop, cols = columns(), order = [...songs].sort(by[st.sort]), sorted = st.sort === 'album'
  document.body.className = `${st.look === 'lofi' ? 'lofi' : ''} ${st.size}`; list.className = st.kind; $('.pane').style.setProperty('--cols', cols.map((c) => COL[c][0]).join(' '))
  const lead = st.kind === 'spines' ? '40px' : '0px'; $('.head').style.marginLeft = lead; $('.head').innerHTML = cols.map((c) => `<span class="${['plays', 'len', 'no'].includes(c) ? 'r' : ''}">${COL[c][1]}</span>`).join(''); $('.head').style.display = st.kind === 'backs' && sorted ? 'none' : ''
  $('#sum').textContent = `${many(songs.length)}, ${Math.floor(songs.reduce((s, t) => s + t.len, 0) / 3600)} h ${Math.round((songs.reduce((s, t) => s + t.len, 0) % 3600) / 60)} min`
  const groups = []; for (const s of order) { const l = groups.at(-1); if (sorted && l && l[0].al === s.al) l.push(s); else groups.push([s]) }
  list.replaceChildren(...groups.map((l) => {
    const al = l[0].al, on = l.some((s) => s.id === st.on), g = el(`<div class="g ${on ? 'now' : ''} ${sorted ? '' : 'one'}" style="--a:${al.a.join(' ')};--b:${al.b.join(' ')};--d:${dark(al.a, 0.52).map(Math.round).join(' ')};--pic:url(${al.pic})"></div>`), rows = () => l.map((s) => row(s, cols)), info = `${al.artist}, ${al.year}`
    if (st.kind === 'bands') g.append(el('<div class="bg"></div>'), ...(sorted ? [el(`<div class="hd"><strong>${al.title}</strong><span>${info}</span><span>${mins(l)}</span></div>`)] : []), ...rows())
    else if (st.kind === 'spines') {
      const h = l.length * 37 + 6, sp = el(`<div class="sp">${sorted && l.length > 2 ? `<em><span>${al.title}</span>${h > 240 ? `<small>${al.artist}</small>` : ''}</em>` : ''}<img alt="" src="${al.pic}"></div>`), r = el('<div class="rows"></div>'); r.append(...rows()); g.style.setProperty('--open', `${Math.min(h, 224)}px`); g.append(sp, r)
    } else if (st.kind === 'backs' && sorted) {
      if (st.open === al.i || (st.open < 0 && on)) { const o = el(`<div class="open"><div class="slv"><i class="disc"></i><img alt="" src="${al.pic}"></div><div class="tx"><div class="hd"><strong>${al.title}</strong><span>${info}, ${mins(l)}</span></div></div></div>`); $('.tx', o).append(...rows()); g.append(o) }
      else { const o = el(`<div class="shut"><img alt="" src="${al.pic}"><div><strong>${al.title}</strong><span class="by">${info}</span><p>${l.map((s) => `<span data-id="${s.id}">${s.title}</span>`).join('<i>/</i>')}</p></div></div>`); o.onclick = (e) => { const id = e.target.dataset.id; if (id) { st.on = +id; st.open = -1 } else st.open = al.i; show(true) }; g.append(o) }
    } else g.append(...rows())
    return g
  }))
  list.scrollTop = stay ? at : 0
}
const seg = (at, key, opts) => { for (const [k, name] of opts) { const b = el(`<button aria-pressed="${st[key] === k}">${name}</button>`); b.onclick = () => { st[key] = k; all('button', $(at)).forEach((x) => (x.ariaPressed = x === b)); if (key === 'look') { now.look = k; now.k = 2; paintRoom() } show() }; $(at).append(b) } }
seg('#kinds', 'kind', [['now', 'Today'], ['bands', 'Bands'], ['spines', 'Spines'], ['backs', 'Back covers']]); seg('#sorts', 'sort', [['album', 'By album'], ['plays', 'By plays'], ['title', 'By title']]); seg('#looks', 'look', [['holo', 'Hologram'], ['lofi', 'LoFi']]); seg('#sizes', 'size', [['wide', 'Wide'], ['side', 'Narrow']])
now.look = 'holo'; now.k = 2; paintRoom(); show()
