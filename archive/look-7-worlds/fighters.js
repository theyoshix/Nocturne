// Portraits for artists who don't have one: masked heads built from parts, wearing their own cover art.
const HEAD = {
  helm: 'M120 90Q200 20 280 90L294 190 252 262 200 286 148 262 106 190Z',
  skull: 'M200 44C284 44 302 110 294 172L270 210 260 276 140 276 130 210 106 172C98 110 116 44 200 44Z',
  wedge: 'M98 74L200 40 302 74 276 200 200 306 124 200Z',
  box: 'M112 60H288V246L256 282H144L112 246Z',
  orb: 'M200 40A122 122 0 1 1 199.9 40Z',
  hood: 'M200 20C306 40 322 150 310 296L250 304 200 288 150 304 90 296C78 150 94 40 200 20Z',
}
const FACE = {
  helm: 'M136 128L200 112 264 128 270 194 236 244 200 258 164 244 130 194Z', skull: 'M130 128H270L262 200 248 256H152L138 200Z', wedge: 'M126 104L200 88 274 104 252 194 200 272 148 194Z',
  box: 'M130 84H270V236L246 262H154L130 236Z', orb: 'M200 74A88 88 0 1 1 199.9 74Z', hood: 'M200 76C262 84 274 150 264 236L200 268 136 236C126 150 138 84 200 76Z',
}
const EYES = {
  slit: '<path d="M134 146L200 166 266 146 260 180 200 200 140 180Z"/><path d="M150 158L200 173 250 158" fill="none" stroke="#fff" stroke-width="6"/>',
  eyes: '<path d="M138 144L190 170 180 194 144 180ZM262 144L210 170 220 194 256 180Z"/>',
  one: '<circle cx="200" cy="164" r="44"/><circle cx="200" cy="164" r="27" fill="#08080c"/><circle cx="200" cy="164" r="14" fill="#fff"/>',
  bars: [30, 62, 44, 76, 52, 34, 58].map((h, i) => `<rect x="${143 + i * 17}" y="${206 - h}" width="12" height="${h}"/>`).join(''),
  six: [[158, 142], [200, 128], [242, 142], [164, 180], [236, 180], [200, 200]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 1 ? 17 : 12}"/>`).join(''),
  cross: '<path d="M187 104H213V146H262V172H213V246H187V172H138V146H187Z"/>',
  wave: '<path d="M138 166L156 166 168 130 184 206 200 140 214 192 226 166 262 166" fill="none" stroke="currentColor" stroke-width="10" stroke-linejoin="round"/>',
  half: '<path d="M206 138L262 128 254 196 206 210Z"/><path d="M142 158L188 178M188 158L142 178" stroke="currentColor" stroke-width="10"/>',
}
// Behind the head, then in front of it.
const EXTRA = {
  horns: ['<path d="M132 96L52 -6 92 126ZM268 96L348 -6 308 126Z"/>', ''],
  ears: ['<path d="M118 100L96 -14 178 52ZM282 100L304 -14 222 52Z"/>', '<path d="M126 74L112 16 156 52ZM274 74L288 16 244 52Z" fill="var(--b)"/>'],
  aerials: ['<path d="M124 110L76 -10M276 110L324 -10M150 70L136 -24" fill="none" stroke-width="11"/><circle cx="74" cy="-14" r="13"/><circle cx="326" cy="-14" r="13"/><circle cx="135" cy="-28" r="10"/>', ''],
  mohawk: ['<path d="M128 84L112 -4 152 40 158 -34 186 26 206 -46 222 26 250 -30 254 44 290 0 276 88Z"/>', ''],
  halo: ['<circle cx="200" cy="140" r="168" fill="none" stroke-width="20"/><path d="M200 -44V-74M330 6L352 -16M70 6L48 -16M384 140H414M16 140H-14" stroke-width="15"/>', ''],
  cans: ['<path d="M96 160C86 -20 314 -20 304 160" fill="none" stroke-width="26"/>', '<rect x="66" y="112" width="48" height="98" rx="16"/><rect x="286" y="112" width="48" height="98" rx="16"/><rect x="76" y="136" width="16" height="50" fill="var(--b)" stroke="none"/><rect x="308" y="136" width="16" height="50" fill="var(--b)" stroke="none"/>'],
  hair: ['<path d="M200 20C90 10 60 120 74 220L22 330 96 300 70 392 142 320H258L330 392 304 300 378 330 326 220C340 120 310 10 200 20Z"/>', '<path d="M200 28L112 78 96 176 142 112 176 122 206 84 246 126 288 112 304 176 288 78Z"/>'],
  hoses: ['', '<path d="M150 240C70 250 90 330 40 350M250 240C330 250 310 330 360 350" fill="none" stroke-width="24"/><path d="M176 226H224L236 270 200 290 164 270Z"/>'],
  crown: ['<path d="M112 100L90 0 142 48 168 -40 200 34 232 -40 258 48 310 0 288 100Z"/>', '<path d="M150 74L200 56 250 74 200 92Z" fill="var(--b)"/>'],
  antlers: ['<path d="M150 70L110 10 60 -8M110 10L112 -44M86 0L48 34M250 70L290 10 340 -8M290 10L288 -44M314 0L352 34" fill="none" stroke-width="15"/>', ''],
  brim: ['', '<path d="M30 112L200 62 370 112 286 126 200 108 114 126Z"/><path d="M116 88L144 8H256L284 88 200 66Z"/>'],
}
const PADS = ['M20 470L34 356 118 312H282L366 356 380 470Z', 'M-6 372L96 326 122 306H278L304 326 406 372 372 470H28Z', 'M22 470L4 330 66 360 118 306H282L334 360 396 330 378 470Z']

// head, eyes, extra and shoulders for each artist, so no two look alike
const CAST = {
  'The Quiet Arcade': ['box', 'bars', 'aerials', 0], 'Marrow & Pine': ['skull', 'eyes', 'antlers', 0], 'Odd Harbour': ['orb', 'one', 'hoses', 1], 'Vesper Lane': ['orb', 'wave', 'halo', 0],
  'Ilse Varga': ['hood', 'slit', 'crown', 0], 'Kasei District': ['wedge', 'slit', 'horns', 2], 'Static Orchard': ['helm', 'half', 'mohawk', 1], 'Brass Meridian': ['skull', 'slit', 'brim', 0],
  'Nine Lanterns': ['helm', 'six', 'halo', 2], 'Tomas Reed': ['hood', 'eyes', 'cans', 0], Halden: ['box', 'cross', 'hoses', 2], 'Mono Ghost': ['hood', 'one', 'aerials', 2],
  'Ada Volt': ['helm', 'wave', 'hair', 1], 'Rook & Wire': ['wedge', 'six', 'crown', 1], 'Seven Moons': ['orb', 'eyes', 'ears', 2], 'Hex Parade': ['box', 'six', 'mohawk', 0], 'Yuna Sol': ['wedge', 'eyes', 'hair', 0],
}
let uid = 0
/** One fighter as SVG text. `a` is the album they wear. */
export const fighter = (name, a) => {
  const [h, e, x, p] = CAST[name] ?? ['helm', 'slit', 'horns', 0], id = `fg${++uid}`, [back, front] = EXTRA[x]
  const body = `<path d="${PADS[p]}"/>`, all = `${back}${body}<path d="${HEAD[h]}"/>${front}`
  return `<svg class="fighter" viewBox="-20 -80 440 550" preserveAspectRatio="xMidYMax meet" style="--a:${a.palette[0]};--b:${a.palette[1]};color:${a.palette[1]}" role="img" aria-label="${name}">
    <defs><pattern id="${id}" width="1" height="1" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><image href="${a.coverUrl}" width="100" height="100" preserveAspectRatio="xMidYMid slice"/></pattern>
    <clipPath id="${id}c"><path d="M200 -80H440V480H200Z"/></clipPath></defs>
    <g stroke="#fff" stroke-width="30" stroke-linejoin="round" fill="#fff">${all.replace(/stroke-width="(\d+)"/g, (_, n) => `stroke-width="${+n + 22}"`).replace(/stroke="none"/g, '')}</g>
    <g stroke="#000" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
      <g fill="var(--a)">${line(back)}</g>
      <g fill="url(#${id})">${body}</g><path d="M118 312L200 384 282 312 262 268H138Z" fill="#14141c"/><path d="M150 304L200 348 250 304" fill="none" stroke="var(--b)" stroke-width="8"/>
      <path d="${HEAD[h]}" fill="var(--a)"/><path d="${HEAD[h]}" fill="url(#${id})" fill-opacity=".55"/>
      <g clip-path="url(#${id}c)" stroke="none" fill="#000" opacity=".38"><path d="${PADS[p]}"/><path d="${HEAD[h]}"/></g>
      <path d="${FACE[h]}" fill="#08080c"/><g fill="currentColor" stroke="none">${EYES[e]}</g>
      <g fill="var(--a)">${line(front)}</g></g></svg>`
}
// Open strokes need their own colour on top of the black outline.
const line = (s) => s.replace(/<(path|circle)([^>]*?)fill="none"([^>]*?)stroke-width="(\d+)"([^>]*)\/>/g, (_, t, a, b, n, c) => `<${t}${a}fill="none"${b}stroke-width="${+n + 9}"${c}/><${t}${a}fill="none"${b}stroke="var(--a)" stroke-width="${n - 5}"${c}/>`)
