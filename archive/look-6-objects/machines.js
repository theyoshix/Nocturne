// Album machines: a player drawn for each album. The cover picks the colours,
// and the album's own seed picks the shape, the finish and the details.
import { hash, rng } from '/src/lib/random.ts'
import { everyFrame, levels, player, time } from './shared.js'

export const SHAPES = ['Disc', 'Shard', 'Mantis', 'Blade', 'Tower', 'Cluster']
export const FINISHES = ['Chrome', 'Lacquer', 'Acid', 'Carbon']
const kept = new Map()
export const skinOf = (a) => {
  if (!kept.has(a.id)) { const r = rng(hash(a.id + a.title)); kept.set(a.id, { shape: r.int(0, 5), finish: r.int(0, 3), swap: r.int(0, 2), roll: r.int(1, 1e6), size: 1 }) }
  return kept.get(a.id)
}

const RAD = Math.PI / 180
const at = (x, y, a, r) => [x + Math.cos(a * RAD) * r, y + Math.sin(a * RAD) * r]
const P = (pts, open) => `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}${open ? '' : 'Z'}`
const O = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`
const arc = (x, y, r, a, b) => `M${at(x, y, a, r).join(' ')}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(x, y, b, r).join(' ')}`
const ngon = (x, y, r, n, turn = 0) => P(Array.from({ length: n }, (_, i) => at(x, y, turn + (i * 360) / n, r)))
const bar = (x0, y0, x1, y1, w) => { const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2, dx = (Math.cos(a) * w) / 2, dy = (Math.sin(a) * w) / 2; return P([[x0 + dx, y0 + dy], [x1 + dx, y1 + dy], [x1 - dx, y1 - dy], [x0 - dx, y0 - dy]]) }
const run = (n, f) => Array.from({ length: n }, (_, i) => f(i))

// Each gives: size, body parts, cover, seek line, meter bars [x, y, angle, length],
// screen box, buttons [x, y, radius] and the volume knob.
const FORMS = [
  (r) => { // Disc
    const lugs = r.int(3, 6), turn = r.range(0, 60)
    return { w: 420, h: 430, body: [O(210, 200, 182), ...run(lugs, (i) => { const a = 180 + turn + (i * 180) / lugs; return P([at(210, 200, a - 13, 165), at(210, 200, a - 8, 206), at(210, 200, a + 8, 206), at(210, 200, a + 13, 165)]) }), P([[70, 352], [350, 352], [382, 386], [350, 422], [70, 422], [38, 386]]), O(372, 82, 40)], art: [O(210, 190, 96), 114, 94, 192], seek: arc(210, 190, 112, 150, 390), meter: run(46, (i) => { const a = 152 + (i * 236) / 45; return [...at(210, 190, a, 124), a, 44] }), screen: [78, 362, 264, 50], btns: [[136, 312, 21], [210, 326, 27], [284, 312, 21]], vol: [372, 82, 26] }
  },
  (r) => { // Shard
    const j = () => r.range(-13, 13), k = (x, y) => [x + j(), y + j()]
    return { w: 520, h: 425, body: [P([k(20, 170), k(110, 48), k(185, 82), k(310, 18), k(350, 78), k(500, 116), [452, 205], k(500, 304), k(372, 336), k(300, 405), k(215, 352), k(70, 385), [94, 280]])], art: [P([[122, 105], [300, 66], [324, 186], [240, 230], [114, 212]]), 108, 56, 222], seek: P([[118, 306], [215, 322], [300, 298], [380, 314], [462, 288]], true), meter: run(18, (i) => [342 + i * 6, 206, -90 + i * 0.6, 72]), screen: [122, 242, 214, 48], btns: [[366, 250, 18], [411, 246, 24], [454, 254, 17]], vol: [292, 356, 23] }
  },
  (r) => { // Mantis
    const horn = r.range(-20, 25), wing = r.range(-18, 18)
    const half = [[298, 54], [344, 10 + horn / 3], [350, 84], [430, 66], [490, 16 + horn], [476, 150 + wing], [424, 204], [456, 296 + wing], [384, 276], [352, 356], [250, 412]]
    return { w: 500, h: 425, body: [P([[250, 72], ...half, ...half.slice(0, -1).reverse().map(([x, y]) => [500 - x, y])])], art: [ngon(250, 164, 88, 6, 30), 162, 76, 176], seek: 'M142 262Q250 306 358 262', meter: [...run(10, (i) => [146 - i * 10, 190 - i * 2, -90 - i * 2, 78]), ...run(10, (i) => [354 + i * 10, 190 - i * 2, -90 + i * 2, 78])], screen: [158, 296, 184, 44], btns: [[198, 364, 17], [250, 372, 24], [302, 364, 17]], vol: [412, 238, 19] }
  },
  (r) => { // Blade
    const j = () => r.range(-10, 10)
    return { w: 690, h: 215, body: [P([[12, 120 + j()], [84 + j(), 24], [204, 44], [234 + j(), 12], [560 + j(), 28], [678, 88 + j()], [612, 120], [650, 166 + j()], [424, 178], [392 + j(), 206], [112 + j(), 186], [132, 148]])], art: [P([[82, 60], [222, 56], [194, 166], [140, 166]]), 74, 34, 156], seek: P([[216, 158], [400, 158], [424, 144], [606, 144]], true), meter: run(24, (i) => [462 + i * 6, 118, -90, 66]), screen: [234, 38, 214, 46], btns: [[250, 118, 18], [298, 118, 24], [346, 118, 18]], vol: [408, 112, 21] }
  },
  (r) => { // Tower
    const j = r.range(-14, 14)
    const half = [[182, 8], [226, 72], [206, 182], [236, 262 + j], [212, 420], [228, 500 + j], [120, 556]]
    return { w: 240, h: 565, body: [P([[120, 26], ...half, ...half.slice(0, -1).reverse().map(([x, y]) => [240 - x, y])]), P([[196, 250], [238, 300], [238, 360], [196, 400]])], art: [ngon(120, 108, 84, 8, 22.5), 36, 24, 168], seek: P([[190, 252], [190, 396]], true), meter: run(20, (i) => [38, 392 - i * 7.2, 0, 132]), screen: [36, 198, 168, 46], btns: [[66, 434, 18], [120, 440, 27], [174, 434, 18]], vol: [120, 510, 22] }
  },
  (r) => { // Cluster
    const f = r.range(-14, 14)
    return { w: 480, h: 430, body: [O(190, 205, 170), bar(190, 205, 392, 262 + f, 60), bar(190, 205, 420, 160, 40), bar(190, 205, 350, 362, 44), bar(190, 205, 60, 372, 50), bar(190, 205, 330, 45, 50), O(392, 262 + f, 50), O(432, 158, 36), O(350, 366, 38), O(58, 376, 42), P([[228, 14], [452, 14], [474, 42], [452, 70], [228, 70], [206, 42]])], art: [O(190, 205, 104), 86, 101, 208], seek: arc(190, 205, 120, -90, 269.5), meter: run(60, (i) => [...at(190, 205, i * 6, 132), i * 6, 32]), screen: [226, 19, 230, 46], btns: [[350, 366, 24], [392, 262 + f, 34], [432, 158, 23]], vol: [58, 376, 27] }
  },
]

let uid = 0
const live = new Set()
const GLYPH = ['M6 5h2v14H6zM20 5v14L9 12z', 'M7 4v16l13-8z', 'M16 5h2v14h-2zM4 5v14l11-7z']
const PAUSE = 'M6 4h4v16H6zM14 4h4v16h-4z'

/** Builds the machine for an album. Only the painted parts catch the mouse. */
export function machine(a) {
  const box = document.createElement('div')
  box.className = 'mc'
  let F, meter, prog, seekLen, seekPath
  const draw = () => {
    const s = skinOf(a), r = rng(s.roll), id = `m${++uid}`
    F = FORMS[s.shape](r)
    const [A, B, C] = [0, 1, 2].map((i) => a.palette[(i + s.swap) % 3]), acid = s.finish === 2
    const ink = acid ? '#000' : '#fff'
    const fill = [
      `<linearGradient id="${id}f" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="color-mix(in srgb, ${A} 45%, #aab)"/><stop offset=".46" stop-color="#14141c"/><stop offset=".5" stop-color="#f4f6ff"/><stop offset=".68" stop-color="color-mix(in srgb, ${B} 55%, #778)"/><stop offset="1" stop-color="#1c1c28"/></linearGradient>`,
      `<radialGradient id="${id}f" cx=".35" cy=".15" r="1.1"><stop offset="0" stop-color="color-mix(in srgb, ${A} 80%, white)"/><stop offset=".25" stop-color="color-mix(in srgb, ${A} 75%, black)"/><stop offset="1" stop-color="color-mix(in srgb, ${B} 22%, black)"/></radialGradient>`,
      `<linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${A}"/><stop offset=".6" stop-color="${A}"/><stop offset="1" stop-color="${B}"/></linearGradient>`,
      `<pattern id="${id}f" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0h10v10H0z" fill="#15161c"/><path d="M0 0h5v5H0zM5 5h5v5H5z" fill="#2b2d38"/></pattern>`,
    ][s.finish]
    const each = (f) => F.body.map(f).join('')
    const bolts = run(7, () => [r.range(0.08, 0.92) * F.w, r.range(0.08, 0.92) * F.h])
    const [ad, ax, ay, as] = F.art, [sx, sy, sw, sh] = F.screen, [vx, vy, vr] = F.vol
    box.style.width = `${F.w * s.size}px`; box.style.height = `${F.h * s.size}px`
    box.style.setProperty('--c', A); box.style.setProperty('--d', B)
    box.innerHTML = `<svg viewBox="0 0 ${F.w} ${F.h}" role="group" aria-label="${a.title}"><defs>${fill}<clipPath id="${id}b">${each((d) => `<path d="${d}"/>`)}</clipPath><clipPath id="${id}a"><path d="${ad}"/></clipPath></defs>
      <g class="shell" stroke-linejoin="round">${each((d) => `<path d="${d}" fill="${A}" stroke="${A}" stroke-width="13"/>`)}${each((d) => `<path d="${d}" fill="#06060a" stroke="#06060a" stroke-width="8"/>`)}${each((d) => `<path d="${d}" fill="url(#${id}f)"/>`)}</g>
      <g clip-path="url(#${id}b)" class="skin">${each((d) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" transform="translate(1 3)"/>`)}<path d="${bar(r.range(0, 0.5) * F.w, -20, r.range(0.4, 1) * F.w, F.h + 20, r.range(12, 34))}" fill="${acid ? '#000' : C}" opacity="${acid ? 0.85 : 0.75}"/><path d="${bar(F.w * 1.05, r.range(0.4, 0.9) * F.h, F.w * 0.5, F.h * 1.1, 9)}" fill="${ink}" opacity=".7"/>${bolts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#0a0a10"/><path d="M${x - 3} ${y - 2}l6 4" stroke="#99a" stroke-width="1.6"/>`).join('')}</g>
      <path d="${F.seek}" class="gut"/>
      ${F.meter.map(([x, y, g, l]) => { const [x1, y1] = at(x, y, g, l); return `<path d="M${x} ${y}L${x1} ${y1}" class="slot"/>` }).join('')}<g class="mt">${F.meter.map(([x, y]) => `<line x1="${x}" y1="${y}" x2="${x}" y2="${y}"/>`).join('')}</g>
      <path d="${ad}" fill="#000" stroke="#06060a" stroke-width="13" stroke-linejoin="round"/><image href="${a.coverUrl}" x="${ax}" y="${ay}" width="${as}" height="${as}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id}a)"/><path d="${ad}" fill="none" stroke="${B}" stroke-width="3.500"/>
      <path d="${F.seek}" class="rail"/><path d="${F.seek}" class="prog" pathLength="100"/><path d="${F.seek}" class="grab" data-hit><title>Click to jump</title></path>
      <foreignObject x="${sx}" y="${sy}" width="${sw}" height="${sh}"><div class="lcd"><b></b><span></span></div></foreignObject>
      ${F.btns.map(([x, y, q], i) => `<g class="bt ${i === 1 ? 'big' : ''}" data-hit data-b="${i}" role="button" tabindex="0" aria-label="${['Previous', 'Play', 'Next'][i]}" transform="translate(${x} ${y})"><path d="${[O(0, 0, q), ngon(0, 0, q * 1.12, 6), ngon(0, 0, q * 1.15, 8, 22.5), P([[-q, -q * 0.8], [q * 0.8, -q], [q, q * 0.8], [-q * 0.8, q]])][(s.roll + s.finish) % 4]}"/><path class="gl" d="${GLYPH[i]}" transform="scale(${q / 17}) translate(-12 -12)"/></g>`).join('')}
      <g class="vol" data-hit role="slider" tabindex="0" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" transform="translate(${vx} ${vy})"><circle r="${vr}"/><path d="${ngon(0, 0, vr * 0.78, 12)}"/><path class="tick" d="M0 ${-vr * 0.3}V${-vr}"/></g></svg>`
    const $ = (q) => box.querySelector(q)
    meter = [...box.querySelectorAll('.mt line')]; prog = $('.prog'); seekPath = $('.grab'); seekLen = seekPath.getTotalLength()
    const press = (i) => { if (player.track?.album !== a) player.play(a.tracks); else if (i === 1) player.toggle(); else player.go(i - 1) }
    box.querySelectorAll('.bt').forEach((b) => { b.onclick = () => press(+b.dataset.b); b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(+b.dataset.b) } } })
    seekPath.onclick = (e) => {
      if (player.track?.album !== a) return press(1)
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('svg').getScreenCTM().inverse())
      let best = 0, near = 1e9
      for (let i = 0; i <= 200; i++) { const q = seekPath.getPointAtLength((i / 200) * seekLen), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < near) { near = d; best = i / 200 } }
      player.seek(best)
    }
    const vol = $('.vol'), turn = (v) => { player.vol = Math.max(0, Math.min(100, Math.round(v))); player.tell() }
    vol.onpointerdown = (e) => { e.preventDefault(); vol.focus(); const s0 = { y: e.clientY, x: e.clientX, v: player.vol }; const mv = (m) => turn(s0.v + (s0.y - m.clientY + m.clientX - s0.x) * 0.7), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up) }; addEventListener('pointermove', mv); addEventListener('pointerup', up) }
    vol.onkeydown = (e) => { const d = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key]; if (d) { e.preventDefault(); turn(player.vol + d) } }
    now()
  }
  const now = () => {
    const mine = player.track?.album === a, t = mine ? player.track : a.tracks[0], on = mine && player.on
    box.classList.toggle('on', mine)
    box.querySelector('.lcd b').textContent = mine ? t.title : a.title
    box.querySelector('.lcd span').textContent = mine ? `${time(player.t)} / ${time(t.duration)}` : a.artist
    prog.style.strokeDasharray = `${mine ? (player.t / t.duration) * 100 : 0} 200`
    const pp = box.querySelector('[data-b="1"]')
    pp.lastElementChild.setAttribute('d', on ? PAUSE : GLYPH[1]); pp.ariaLabel = on ? 'Pause' : 'Play'
    const v = box.querySelector('.vol'); v.ariaValueNow = player.vol; v.querySelector('.tick').setAttribute('transform', `rotate(${player.vol * 2.7 - 135})`)
    if (!mine) beat(0)
  }
  const beat = (t) => {
    const lv = player.track?.album === a ? levels(meter.length, t || 2) : null
    meter.forEach((m, i) => { const [x, y, g, l] = F.meter[i], [x1, y1] = at(x, y, g, lv ? Math.max(2, lv[i] * l) : 2); m.setAttribute('x2', x1); m.setAttribute('y2', y1) })
  }
  const me = { el: box, album: a, draw, beat, stop: () => { live.delete(me); player.subs.delete(now); box.remove() } }
  draw(); live.add(me); player.subs.add(now)
  if (live.size === 1 && !ticking) { ticking = true; everyFrame((t) => { for (const m of live) if (m.album === player.track?.album) m.beat(t) }) }
  return me
}
let ticking = false
