// Combination: your library as the rings of a great glass lock. Each ring is one thing about a song; the line of light across the front is one song.
// Turn a ring and the others fall in behind it. Lock the rings you care about, spin the rest, and it opens on something that fits.
import { albums, buttons, clamp, col, el, everyFrame, GLSL, gpu, icon, lean, levels, library, player, playing, power, rngBars, time, value } from './base.js'
import { follow } from '../shared.js'
import './combo.css'

const FRAG = `${GLSL}
uniform vec2 view, px, mid, hot; uniform vec3 eye; uniform mat3 inv; uniform float R, rowH, N, floorY, prog, now, gear, burst, loud, half_, qx, doorR; uniform vec3 tube; uniform vec4 ring[8], turn[8], bars[75]; uniform int count; uniform sampler2D atlas; out vec4 frag; const float TAU = 6.2831853; float css;
// The vault door behind it all, a little out of focus, with light leaking round its rim.
vec3 vault(vec2 q, float s) {
  float r = length(q), a = atan(q.y, q.x); vec2 n = q / max(r, 1e-4), sun = normalize(vec2(-.45, -.9)); float lit = .5 + .5 * dot(n, sun); vec3 c = vec3(.012, .05, .072) + vec3(.02, .08, .11) * (.5 + .5 * noise(q * 3.));
  float out_ = max(0., r - 1.02), rays = .45 + 1.1 * noise(vec2(a * 9. + now * .05, now * .16)) * noise(vec2(a * 23., now * .1 + 4.)); c += vec3(.16, .55, .7) * step(1.02, r) * exp(-out_ * 3.2) * rays * (.42 + burst * 1.6 + loud * .25);
  vec3 plate = vec3(.022, .085, .115) + vec3(.03, .12, .155) * lit + vec3(.02, .06, .08) * noise(vec2(a * 40., r * 5.)) * .35; c = mix(c, plate, smoothstep(1. + s, 1. - s, r));
  float rr[5] = float[5](.955, .74, .52, .3, .12); for (int i = 0; i < 5; i++) { float w = i == 0 ? .02 : .013, e = r - rr[i], m = smoothstep(w + s, max(0., w - s), abs(e)); c += m * mix(vec3(-.012), vec3(.16, .42, .52), e > 0. ? 1. - lit : lit) * .55; }
  for (int j = 0; j < 2; j++) { float n2 = j == 0 ? 24. : 10., rad = j == 0 ? .85 : .41, k = fract(a / TAU * n2 + (j == 0 ? gear : -gear * .7)) - .5; vec2 b = vec2(k / n2 * TAU * rad, r - rad); float size = j == 0 ? .038 : .046, L = length(b), bolt = smoothstep(size + s, size - s, L); c = mix(c, vec3(.03, .1, .13) + vec3(.1, .32, .4) * clamp(.42 + dot(n * b.y + vec2(-n.y, n.x) * b.x, sun) / size * .5, 0., 1.), bolt * .85); }
  float sp = abs(fract(a / TAU * 5. - gear * .7) - .5) / 5. * TAU * r; c += vec3(.03, .11, .14) * smoothstep(.06 + s, .05 - s, sp) * step(.52, r) * step(r, .74);
  c += vec3(.5, .92, 1.) * exp(-abs(r - 1.02) * 34.) * (.34 + burst * 2.2) * (.7 + .5 * rays); return c * vec3(1., .8, 1.16);
}
// Undoes the final colour curve, so covers and words keep their own colours.
vec3 unfilm(vec3 k, float a) { if (a < .002) return vec3(0); vec3 y = pow(clamp(k / a, 0., .955), vec3(1.087)), q = 2.51 - 2.43 * y, b = .03 - .59 * y; return a * (sqrt(b * b + .56 * q * y) - b) / (2. * q) / 1.12; }
void skin(int k, vec3 o, vec3 d, bool front, float soft, float t0, inout vec3 c) {
  float r = R + turn[k].y, a = dot(d.yz, d.yz); vec2 oo = vec2(o.y, o.z + R); float b = dot(oo, d.yz), h = b * b - a * (dot(oo, oo) - r * r); if (h < 0.) return; float t = (-b + (front ? -1. : 1.) * sqrt(h)) / a, lx = o.x + d.x * t - ring[k].x, w = ring[k].y; if (t < 0. || lx < -1.2 || lx > w + 1.2) return; vec3 c0 = c;
  vec2 n = (oo + d.yz * t) / r; float th = atan(n.x, n.y), cosv = max(.08, abs(dot(vec3(0, n), normalize(d)))), u = turn[k].x + th * N / TAU, near = abs(th) * r, T = t0 + t, f = fract(u + .5), wide = 1. + soft * 4.;
  vec2 uv = vec2(ring[k].z + lx * qx, (mod(floor(u + .5), N) + f) / N); float blur = front ? 1. + soft * 9. : 5. + soft * 9.; vec4 tx = textureGrad(atlas, uv, vec2(qx * T * css * blur, 0), vec2(0, T * css * blur / (N * rowH * cosv)));
  float rim = min(lx, w - lx) / T, cov = smoothstep(-.6, .6, rim / css), edge = smoothstep(2. * wide, .5, abs(rim)) / wide; float slot = smoothstep(1.1 * wide, .2, min(f, 1. - f) * rowH * cosv / T) * (1. - ring[k].w) / wide;
  if (!front) { c = c * .8 + vec3(.011, .04, .076) + tx.rgb * .15 + vec3(.3, .7, .85) * (edge * .2 + slot * .05); c = mix(c0, c, cov); return; }
  float sel = smoothstep(rowH * .5 + .5, rowH * .5 - .5, near), far = smoothstep(.1, 1.4, abs(th)), fres = pow(1. - cosv, 3.), shine = exp(-pow((th + .98) / .1, 2.)) * .55 + exp(-pow((th + .78) / .022, 2.)) * .4 + exp(-pow((th - 1.16) / .05, 2.)) * .22, lead = turn[k].z, held = turn[k].w;
  c *= mix(.42, .2, sel); c += vec3(.012, .05, .1) * (.5 + .9 * smoothstep(1.2, -1.3, th)) + vec3(.42, .77, 1.) * (shine * .3 + fres * .5) + vec3(.4, .85, 1.) * slot * .12 * (1. - far); c += vec3(.02, .07, .13) * lead * (1. - far * .7) + vec3(.045, .15, .25) * held * (1. - far * .6) + vec3(.07, .24, .4) * sel * (.8 + burst);
  if (abs(floor(u + .5) - hot.y) < .5) c += vec3(.06, .2, .25); float tf = mix(1., .34, far * far); vec3 ink = tx.rgb * tf * mix(1., 1.5, sel * (1. - ring[k].w)); c = c * (1. - tx.a * tf) + unfilm(min(ink, vec3(tx.a * tf)), tx.a * tf);
  float ln = abs(near - rowH * .5); c += vec3(.72, .96, 1.) * (smoothstep(1.5 * wide, .3, ln) * .85 + exp(-ln / 6.) * .16) * (1. + burst); c += vec3(.72, .95, 1.) * edge * mix(.6, 1.1, max(held, sel)) * (1. - far * .45); c = mix(c0, c, cov);
}
void sides(vec3 o, vec3 d, inout vec3 c) { for (int k = 0; k < count; k++) for (int s = 0; s < 2; s++) { float t = (ring[k].x + (s == 0 ? 0. : ring[k].y) - o.x) / d.x; if (t < 0.) continue; vec2 q = vec2(o.y + d.y * t, o.z + R + d.z * t); float r = R + turn[k].y, l = length(q), thick = 24.; if (l > r || l < r - thick) continue; float e = min(r - l, l - r + thick), up = .5 - .5 * q.x / r; c += (vec3(.05, .17, .28) + vec3(.42, .78, .98) * smoothstep(2.4, .4, e) * .7) * (.35 + .65 * up) * (q.y > 0. ? 1. : .35); } }
void lock(vec3 o, vec3 d, float soft, float t0, inout vec3 c) {
  for (int k = 0; k < count; k++) skin(k, o, d, false, soft, t0, c); if (soft < .5) sides(o, d, c); for (int k = 0; k < count; k++) skin(k, o, d, true, soft, t0, c);
  // The song itself, as a rod of light in a glass tube along the foot of it.
  vec2 e = o.yz - tube.xy; float L = length(d.yz), h = abs(e.x * d.z - e.y * d.y) / L, t = -dot(e, d.yz) / (L * L), x = o.x + d.x * t, u = (x + half_) / (2. * half_); if (u > 0. && u < 1. && t > 0.) { float nb = floor(half_ / 3.), bi = floor(u * nb); int j = int(bi / nb * 300.); float amp = bars[j / 4][j % 4] * (tube.z - 4.) * (.8 + loud * .35) + 1.2, on = smoothstep(.62, .5, abs(fract(u * nb) - .5) * 2.), lit = step(u, prog); if (h < tube.z) c = c * .55 + vec3(.02, .065, .12) + vec3(.55, .84, 1.) * (smoothstep(2.4, .4, tube.z - h) * .5 + smoothstep(1.6, .2, abs(h - tube.z * .72)) * .12); c += mix(vec3(.12, .3, .5), vec3(.86, .97, 1.), lit) * smoothstep(amp + .8 + soft * 5., amp - .8 - soft * 5., h) * mix(on, .5, soft) + vec3(.25, .7, .85) * exp(-h / 26.) * lit * .3; c += vec3(1., .56, .3) * (exp(-abs(u - prog) * 2. * half_ / 2.) * step(h, tube.z) + .4 * exp(-length(vec2((u - prog) * 2. * half_, h)) / 13.)); }
  float tz = -o.z / d.z; vec2 q = o.xy + d.xy * tz; q.x = abs(q.x); if (tz > 0.) { float g = length(vec2(q.x - half_ - 15., q.y * .55)); c += vec3(.62, .94, 1.) * (exp(-g / 4.) + .3 * exp(-g / 34.)) * (1. + burst); if (q.x < half_ + 15. && q.x > half_) c += vec3(.6, .93, 1.) * exp(-abs(abs(q.y) - rowH * .5 * smoothstep(half_ + 15., half_, q.x)) / 1.4) * .8; }
}
void main() {
  css = view.x / px.x; vec2 p = vec2(gl_FragCoord.x, px.y - gl_FragCoord.y) * css - mid; vec3 o = eye, d = vec3(p, 0) - eye; float back = -1100., tw = (back - o.z) / d.z, tf = d.y > 0. ? (floorY - o.y) / d.y : 1e9; vec2 doorC = vec2(0, -30); vec3 c;
  if (tf < tw) { vec3 f = o + d * tf, d2 = vec3(d.x, -d.y, d.z); vec2 g = abs(fract((f.xz + vec2(0, R)) / 190.) - .5) * 190.; float seam = smoothstep(2., .3, min(g.x, g.y)); d2.x += (noise(f.xz * .05) - .5) * 12.; c = vault(((f + d2 * ((back - f.z) / d2.z)).xy - doorC) / doorR, .05) * .55; lock(inv * f, inv * d2, 1., tf, c); float under = exp(-length(vec2(f.x * .35, f.z + R)) / 240.); c = vec3(.008, .034, .048) + vec3(.02, .065, .115) * under + c * mix(.85, .42, smoothstep(-1100., -200., f.z)); c *= 1. - seam * .3; c += vec3(.3, .75, .9) * exp((-1100. - f.z) / 14.) * .35; } else c = vault(((o + d * tw).xy - doorC) / doorR, .013);
  lock(inv * o, inv * d, 0., 0., c); vec2 v = p / view; c *= 1. - dot(v, v) * .5; frag = vec4(pow(film(c * 1.12), vec3(.92)) + (h2(gl_FragCoord.xy) - .5) / 255., 1);
}`
const NAME = { genre: 'Genre', year: 'Year', artist: 'Artist', album: 'Album', title: 'Song', bpm: 'Tempo', plays: 'Plays', length: 'Length' }, mod = (a, n) => ((a % n) + n) % n, svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">${d}</svg>`
const SHUT = svg('<rect x="5" y="11" width="14" height="9" rx="1.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), OPEN = svg('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>'), SPIN = svg('<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>')

export default async function (root) {
  root.classList.add('six'); const lib = await library({ sort: 'genre' }), key = (k, t) => (['bpm', 'plays', 'length'].includes(k) ? col(k).bin(t) : k === 'album' ? t.album : k === 'title' ? t : value(t, k)), locks = new Map()
  const heldText = (k, v) => (k === 'bpm' ? `${v} to ${v + 4} bpm` : k === 'length' ? `${time(v)} to ${time(v + 14)}` : k === 'plays' ? (v < 10 ? `${v} plays` : `${v} to ${v + 9} plays`) : k === 'album' ? v.title : `${v}`)
  root.innerHTML = `<canvas class="vault" tabindex="0" role="application" aria-label="Song lock. Up and down: songs. Left and right: rings. L: lock. R: spin."></canvas><p class="hear" aria-live="polite"></p>
    <header class="head3"><h2></h2><p class="held3"><span></span><button hidden>Unlock all</button></p><input type="search" placeholder="Search" aria-label="Search songs, artists, albums"><button class="spin">${SPIN}Spin</button></header><div class="caps"></div><button class="go3"></button><p class="tip3" hidden></p><div class="tube3"></div>
    <footer class="foot3">${buttons}<button class="np" aria-label="Find the song that's playing"><b data-n="title"></b><span data-n="by"></span></button><p class="clock"><time data-n="time"></time> of <time data-n="long"></time></p><input type="range" min="0" max="1000" data-do="seek" aria-label="Position in the song"></footer>`
  const $ = (q) => root.querySelector(q), cv = $('.vault'), find = $('input[type=search]'), eye = lean(root), g = gpu(cv), caps = $('.caps'), goB = $('.go3'), tip = $('.tip3'), gl = g?.gl, pr = g?.program(FRAG)
  let L = {}, M, inv, rings = [], cur = 0, period = 1, first = 'artist', hot = -1e6, grip = null, bars = [], gear = 0, burst = 0, was = 0, loud = 0, tex, slice = [], after = null, art = []
  // A short list doesn't go all the way round: it repeats out of sight, at the back.
  const room = (n) => (n >= (L.N ?? 0) / 3 ? n + 2 : Math.ceil(L.N / 2) + 2)
  const at = (i) => { const m = mod(i, period); return lib.items[m] }, lead = () => lib.sort.k, front = () => at(cur)

  // ---- what's on the rings: each keeps a strip of pictures, one for every place round it, and repaints a place as it passes the back
  function cell(r, s, i) {
    const { c, cv: pic, w, k } = r, h = L.rowH, t = at(i); c.setTransform(L.q, 0, 0, L.q, 0, 0); c.clearRect(0, 0, w + 2, h + 1)
    if (t && k === 'album') { const n = Math.round(w / h), [l, len] = slice[mod(i, period)], p = len === 1 ? n >> 1 : l % n, b = art[t.album.n]; if (b) c.drawImage(b, 0, (p * b.height) / n, b.width, b.height / n, 5, 0, w - 10, h + 0.4) }
    else if (t) {
      const num = ['year', 'bpm', 'plays', 'length'].includes(k), main = k === 'title', on = t === player.track, before = at(i - 1), same = !main && before && key(k, before) === key(k, t), text = main ? t.title : k === 'bpm' || k === 'plays' ? `${k === 'bpm' ? t.bpm : t.plays}` : value(t, k), size = L.sm ? 17 : main ? 21 : 19, x = num ? w / 2 : L.sm ? 9 : 15, room = w - x - (main ? 44 : 9)
      c.font = `${main || k === lead() ? 600 : 500} ${size}px 'Saira Semi Condensed'`; c.textAlign = num ? 'center' : 'left'; c.textBaseline = 'alphabetic'; let s2 = text; if (!num && c.measureText(text).width > room) { while (s2.length > 1 && c.measureText(`${s2}…`).width > room) s2 = s2.slice(0, -1); s2 = `${s2.trimEnd()}…` }
      c.shadowColor = '#04141ce6'; c.shadowBlur = 5 * L.q; c.globalAlpha = same && !locks.has(k) ? 0.62 : 1; c.fillStyle = on ? '#8fe6ff' : main || k === lead() ? '#f6feff' : '#bfe9f8'; for (let z = 0; z < 2; z++) { c.fillText(s2, x, h / 2 + size * 0.35); c.shadowBlur = 0; c.shadowColor = 'transparent' } if (main && on) { c.fillStyle = '#ff9a5c'; c.beginPath(); c.arc(x + c.measureText(s2).width + 11, h / 2 + 1, 4, 0, 7); c.fill() } c.globalAlpha = 1
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.ax, s * L.rowPx, gl.RGBA, gl.UNSIGNED_BYTE, pic)
  }
  const wipe = (k) => { for (const r of rings) if (!k || r.k === k) r.seen.fill(NaN); again() }
  function forge() {
    if (!g) return; const list = L.sm ? [[first, 104], ['album', 88], ['title', 196]] : L.md ? [['genre', 114], ['year', 62], ['artist', 160], ['album', 138], ['title', 224], ['bpm', 70]] : [['genre', 138], ['year', 78], ['artist', 204], ['album', 138], ['title', 312], ['bpm', 90], ['plays', 82], ['length', 88]]
    const gap = L.sm ? 7 : L.md ? 8 : 11, grow = L.sm || L.md ? 1 : clamp((L.W - 130) / 1207, 0.8, 1.35), sum = list.reduce((a, [k, w]) => a + (k === 'album' ? w : w * grow), 0) + gap * (list.length - 1); let x = -sum / 2, ax = 0; L.half = sum / 2
    L.rowPx = Math.round(L.rowH * Math.min(Math.min(devicePixelRatio, 2) * 1.25, 4096 / (L.N * L.rowH))); L.q = L.rowPx / L.rowH; const old = Object.fromEntries(rings.map((r) => [r.k, r]))
    rings = list.map(([k, w0]) => { const w = k === 'album' ? w0 : w0 * grow, pic = new OffscreenCanvas(Math.ceil(w * L.q), L.rowPx), r = { k, x, w, ax, cv: pic, c: pic.getContext('2d', { willReadFrequently: true }), seen: new Array(L.N).fill(NaN), pos: old[k]?.pos ?? cur, out: 0, quick: 12 }; x += w + gap; ax += pic.width; return r }); L.atlasW = ax
    if (tex) gl.deleteTexture(tex); tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, ax, L.N * L.rowPx); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    caps.replaceChildren(...rings.map((r) => { const e = el(`<div class="cap3">${L.sm && r === rings[0] ? `<select aria-label="First ring">${['artist', 'genre', 'year', 'bpm', 'plays', 'length'].map((k) => `<option value="${k}"${k === first ? ' selected' : ''}>${NAME[k]}</option>`).join('')}</select><button class="nm" hidden></button>` : '<button class="nm"></button>'}${r.k === 'title' ? '' : '<button class="lk"></button>'}</div>`); e.querySelector('.nm').onclick = () => order(r.k); const lk = e.querySelector('.lk'), s = e.querySelector('select'); if (lk) lk.onclick = () => hold(r.k); if (s) s.onchange = () => { locks.delete(first); lib.tests.delete(first); first = s.value; forge(); order(first) } ; r.cap = e; return e })); tell()
  }
  /** Names, padlocks and counts. */
  function tell() {
    const n = lib.items.length, held = [...locks].map(([k, v]) => heldText(k, v)); $('h2').innerHTML = `<b>${n}</b> ${n === 1 ? 'song' : 'songs'}`; $('.held3 span').textContent = held.length ? `Locked: ${held.join(', ')}` : 'Lock a ring to keep it, then spin'; $('.held3 button').hidden = !held.length; $('.spin').disabled = !n
    for (const r of rings) { const on = r.k === lead(), lk = r.cap.querySelector('.lk'), nm = r.cap.querySelector('.nm'); nm.innerHTML = `${NAME[r.k]}${on ? (lib.sort.down ? ' ↓' : ' ↑') : ''}`; nm.setAttribute('aria-label', `Sort by ${NAME[r.k].toLowerCase()}`); nm.setAttribute('aria-pressed', on); if (lk) { const h = locks.has(r.k); lk.innerHTML = h ? SHUT : OPEN; lk.setAttribute('aria-pressed', h); lk.setAttribute('aria-label', h ? `Unlock ${NAME[r.k].toLowerCase()}` : `Keep this ${NAME[r.k].toLowerCase()}`) } }
  }
  const aimed = () => { const t = front(), on = t && t === player.track && player.on; goB.hidden = !t; goB.innerHTML = on ? icon.pause : icon.play; goB.setAttribute('aria-label', t ? `${on ? 'Pause' : 'Play'} ${t.title}` : ''); const say = t ? `${t.title}, ${t.artist}, ${t.album.title}` : 'No songs match'; if ($('.hear').textContent !== say) $('.hear').textContent = say }
  const order = (k) => { if (lead() === k) lib.order(k); else lib.order(k, k === 'plays') }
  let keep = null
  function built() {
    const n = lib.items.length, w = keep ?? front(); slice = []; lib.items.forEach((t, j) => { const l = j && lib.items[j - 1].album === t.album ? slice[j - 1][0] + 1 : 0; slice[j] = [l, 0]; for (let i = j; l && i >= 0 && slice[i][0] >= 0; i--) { if (i < j && slice[i][0] >= slice[i + 1][0]) break; slice[i][1] = l + 1 } if (!l) slice[j][1] = 1 }); period = room(n); let i = w ? lib.items.indexOf(w) : -1; if (i < 0) i = lib.at(player.track); cur = Math.max(0, i); keep = null
    const li = Math.max(0, rings.findIndex((r) => r.k === lead())); rings.forEach((r, j) => { r.run = null; const far = Math.abs(j - li); r.pos = locks.has(r.k) ? cur : cur - 3 - far * 2.4; r.quick = 11 / (1 + far * 0.2) }); wipe(); tell(); aimed()
  }
  /** Brings place `j` of the list to the front, turning the way of `dir`. */
  function bring(j, dir = 0) { let d = j - mod(cur, period); if (dir > 0 && d < 0) d += period; else if (dir < 0 && d > 0) d -= period; else if (!dir) d -= Math.round(d / period) * period; cur += d; gear += Math.sign(d) / 48; aimed(); again() }
  function step(by) { const n = lib.items.length; if (!n) return; const m = mod(cur, period), j = Math.abs(by) > 1 ? clamp(m + by, 0, n - 1) : mod(m + by, n); bring(j, by) }
  /** One notch of a ring: songs go one by one, every other ring goes on to its next different value. */
  function notch(k, by) {
    if (k === 'title') { step(by); return } const r = rings.find((x) => x.k === k); if (locks.has(k)) { r.pos += by * 0.35; again(); return } if (lead() !== k) { keep = front(); order(k); const q = rings.indexOf(r); rings.forEach((x, j) => (x.quick = 11 / (1 + Math.abs(j - q) * 0.2))) }
    const n = lib.items.length; if (n < 2) return; const v = (j) => key(k, lib.items[j]); let j = mod(cur, period); const start = v(j); let left = n; if (by > 0) { while (left-- && v(j) === start) j = (j + 1) % n } else { while (left-- && v(j) === start) j = mod(j - 1, n); const w = v(j); while (j > 0 && v(j - 1) === w) j-- } if (left >= 0) bring(j, by)
  }
  function hold(k) { const t = front(); if (!t) return; keep = t; if (locks.has(k)) { locks.delete(k); lib.tests.delete(k) } else { const v = key(k, t); locks.set(k, v); lib.tests.set(k, (x) => key(k, x) === v) } lib.build() }
  function spin() {
    const n = lib.items.length; if (!n) return; if (n === 1) { rings.forEach((r) => (r.pos = cur - 0.45)); play(0); again(); return } const m = mod(cur, period); let j; do j = Math.floor(Math.random() * n); while (j === m); bring(j, 1); after = () => { burst = 1; play(j) }; if (power.lite) { after(); after = null; again(); return }
    let o = 0; rings.forEach((r) => { if (locks.has(r.k)) { r.pos = cur; r.run = null } else { r.run = { from: cur - L.N * (1.1 + o * 0.42), to: cur, t0: was, dur: 0.85 + o * 0.24 }; o++ } }); if (!o) rings.forEach((r, i) => (r.run = { from: cur - L.N * (1 + i * 0.2), to: cur, t0: was, dur: 0.7 + i * 0.1 }))
  }
  const play = (j) => { const t = lib.items[j]; if (!t) return; if (t === player.track) { if (!player.on) player.toggle() } else player.play(lib.items, j) }
  goB.onclick = () => { const t = front(); if (!t) return; t === player.track ? player.toggle() : play(mod(cur, period)); aimed() }; $('.spin').onclick = spin; $('.held3 button').onclick = () => { keep = front(); for (const k of locks.keys()) lib.tests.delete(k); locks.clear(); lib.build() }; find.oninput = () => { keep = front(); lib.find(find.value) }

  // ---- hands on it
  const turnTo = (b, a) => { const cb = Math.cos(b), sb = Math.sin(b), ca = Math.cos(a), sa = Math.sin(a), r = [[cb, 0, sb], [sa * sb, ca, -sa * cb], [-ca * sb, sa, ca * cb]]; M = r; inv = new Float32Array(r.flat()) }
  const pick = (x, y) => {
    const un = (a) => [0, 1, 2].map((j) => M[0][j] * a[0] + M[1][j] * a[1] + M[2][j] * a[2]), o = un([L.ex, L.ey, L.P]), d = un([x - L.cx - L.ex, y - L.cy - L.ey, -L.P])
    for (const r of rings) { const R = L.R + r.out, z = o[2] + L.R, a = d[1] ** 2 + d[2] ** 2, b = o[1] * d[1] + z * d[2], h = b * b - a * (o[1] ** 2 + z * z - R * R); if (h < 0) continue; const t = (-b - Math.sqrt(h)) / a, px = o[0] + d[0] * t; if (px >= r.x - 5 && px <= r.x + r.w + 5) return { r, i: Math.round(r.pos + (Math.atan2(o[1] + d[1] * t, z + d[2] * t) * L.N) / (2 * Math.PI)) } } return null
  }
  const spot = (p) => { const w = M.map((m) => m[0] * p[0] + m[1] * p[1] + m[2] * p[2]), s = L.P / (L.P - w[2]); return [L.cx + L.ex + (w[0] - L.ex) * s, L.cy + L.ey + (w[1] - L.ey) * s, s] }, where = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  cv.onpointermove = (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; const p = pick(...where(e)), t = p && at(p.i); grip = p?.r ?? null; hot = t ? p.i : -1e6; cv.style.cursor = p ? 'ns-resize' : ''; const [x, y] = where(e); tip.hidden = !(t && p.r.k === 'album'); if (!tip.hidden) { tip.textContent = t.album.title; tip.style.transform = `translate(${x + 14}px, ${y - 34}px)` } again() }; cv.onpointerleave = () => { grip = null; hot = -1e6; tip.hidden = true; again() }
  cv.onpointerdown = (e) => { const p = pick(...where(e)); if (!p) return; const y = e.clientY, unit = p.r.k === 'title' ? L.rowH : L.rowH * 0.9; let done = 0; grip = p.r; follow((m) => { const n = Math.round((y - m.clientY) / unit); while (n !== done) { const by = Math.sign(n - done); notch(p.r.k, by); done += by } }, () => { if (done || !at(p.i)) return; const front_ = p.i === cur; if (front_ && L.sm) goB.click(); else if (!front_) bring(mod(p.i, period)) }) }
  cv.ondblclick = (e) => { const p = pick(...where(e)); if (p && at(cur)) play(mod(cur, period)) }; let rest = 0, last = 0; cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = pick(...where(e)), k = p?.r.k ?? 'title', n = performance.now(); if (k === 'title') { rest += e.deltaY / 50; const s = Math.trunc(rest); rest -= s; for (let i = 0; i < Math.min(6, Math.abs(s)); i++) step(Math.sign(s)) } else if (n - last > 90) { last = n; notch(k, Math.sign(e.deltaY)) } }, { passive: false })
  const tube = $('.tube3'), seek = (e) => { const b = tube.getBoundingClientRect(); player.seek(clamp((e.clientX - b.left) / b.width, 0, 0.999)) }; tube.onpointerdown = (e) => { seek(e); follow(seek) }
  root.addEventListener('keydown', (e) => {
    if (e.target === find) { if (e.key === 'Escape') { find.value = ''; lib.find(''); cv.focus() } else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); cv.focus() } return } if (e.target.matches('input, select')) return; const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -1e6, End: 1e6 }[e.key]
    if (d) { e.preventDefault(); e.shiftKey && Math.abs(d) === 1 ? notch(lead(), d) : step(d); return } const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (side) { e.preventDefault(); const i = rings.findIndex((r) => r.k === lead()); keep = front(); order(rings[mod(i + side, rings.length)].k); return }
    if (e.key === '/') { e.preventDefault(); find.focus() } else if (e.key === 'l' && lead() !== 'title') hold(lead()); else if (e.key === 'r') spin(); else if (e.target.closest('button')) return; else if (e.key === ' ') { e.preventDefault(); player.toggle(); aimed() } else if (e.key === 'Enter') play(mod(cur, period))
  })
  $('.np').onclick = () => { if (lib.at(player.track) < 0) { locks.clear(); lib.tests.clear(); find.value = ''; lib.q = ''; keep = player.track; lib.build() } else bring(lib.at(player.track)) }

  function layout() {
    const W = root.clientWidth, H = root.clientHeight, sm = W < 600, md = !sm && W < 1150; root.classList.toggle('sm', sm); root.classList.toggle('md', md); const top = sm ? 140 : md ? 112 : 104, foot = sm ? 196 : md ? 196 : 184, half = (H - top - foot) / 2, P = sm ? 1000 : 1300, rowH = sm ? 44 : 46, s = half / Math.hypot(P, half), N = Math.round((2 * Math.PI * ((s * P) / (1 - s))) / rowH)
    L = { ...L, W, H, sm, md, P, rowH, N, R: (N * rowH) / (2 * Math.PI), cx: W / 2, cy: top + half, top, hs: half, yaw: sm ? 0.02 : md ? 0.035 : 0.06, ex: 0, ey: 0 }; L.floor = L.R + 26; L.tr = sm ? 13 : 17; L.ty = L.floor - L.tr - 3; period = room(lib.items.length); turnTo(L.yaw, 0); forge(); if (!rings.some((r) => r.k === lead())) order(rings[0].k); again()
  }
  let pending; const again = () => { if (power.lite && !pending) { pending = true; queueMicrotask(() => { pending = false; frame(0) }) } }
  const back = (u) => 1 + 2.1 * (u - 1) ** 3 + 1.1 * (u - 1) ** 2
  function frame(now) {
    if (!L.W || !g || !rings.length) return; const lite = power.lite, dt = Math.min(0.05, Math.max(0, now - was)), lv = levels(48, now), k = lite ? 1 : 1 - Math.exp(-dt * 9); was = now; eye.step(); L.ex = eye.x * L.W * 0.09; L.ey = eye.y * 60 - 20; turnTo(L.yaw + eye.x * 0.03, 0); loud += ((lite ? 0.35 : lv[1]) - loud) * 0.2; burst *= lite ? 0 : Math.exp(-dt * 1.5); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); let fresh = false, busy = false
    for (const r of rings) {
      if (r.run && !lite) { const u = clamp((now - r.run.t0) / r.run.dur, 0, 1); r.pos = r.run.to - (r.run.to - r.run.from) * (1 - back(u)); busy = true; if (u >= 1) { r.run = null; r.pos = cur } } else { r.run = null; const far = cur - r.pos, most = L.N * 0.8; if (Math.abs(far) > most) r.pos = cur - Math.sign(far) * most; r.pos += (cur - r.pos) * (lite ? 1 : 1 - Math.exp(-dt * r.quick)); if (Math.abs(cur - r.pos) < 0.004) r.pos = cur }
      r.out += ((r === grip ? 9 : 0) + (locks.has(r.k) ? -5 : 0) - r.out) * k; const lo = Math.ceil(r.pos - L.N / 2); for (let i = lo; i < lo + L.N; i++) { const s = mod(i, L.N); if (r.seen[s] !== i) { r.seen[s] = i; cell(r, s, i); fresh = true } }
      const [x] = spot([r.x + r.w / 2, -L.R, -L.R * 0.6]); r.cap.style.transform = `translate(${x.toFixed(1)}px, ${L.top - 8}px) translate(-50%, -100%)`
    }
    if (busy) gear += dt * 0.22; else if (after) { const f = after; after = null; f() } if (fresh) gl.generateMipmap(gl.TEXTURE_2D); const tr = rings.find((r) => r.k === 'title'), [bx, by] = spot([tr.x + tr.w - 23, 0, tr.out]); goB.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px) translate(-50%, -50%)`; const a = spot([-L.half, L.ty, -40]), b = spot([L.half, L.ty, -40]); tube.style.cssText = `left:${a[0]}px;width:${b[0] - a[0]}px;top:${(a[1] + b[1]) / 2 - 20}px`
    g.fit(1); pr.use(); pr.int({ atlas: 0, count: rings.length }); gl.uniformMatrix3fv(pr.U('inv'), false, inv); const pad = (f) => { const o = new Float32Array(32); rings.forEach((r, i) => o.set(f(r), i * 4)); return o }, bb = new Float32Array(300); bb.set(bars)
    pr.set({ view: [L.W, L.H], px: [gl.drawingBufferWidth, gl.drawingBufferHeight], mid: [L.cx, L.cy], hot: [0, hot], eye: [L.ex, L.ey, L.P], R: L.R, rowH: L.rowH, N: L.N, floorY: L.floor, prog: player.t / player.track.duration, now: lite ? 4 : now, gear, burst, loud, half_: L.half, qx: L.q / L.atlasW, doorR: ((L.half + (L.sm ? 30 : 58)) * (L.P + 1100)) / L.P, tube: [L.ty, -40, L.tr], ring: pad((r) => [r.x, r.w, r.ax / L.atlasW, r.k === 'album' ? 1 : 0]), turn: pad((r) => [r.pos, r.out, r.k === lead() ? 1 : 0, locks.has(r.k) ? 1 : 0]), bars: bb }); g.full()
  }
  lib.subs.add(built); playing(root, (t) => { bars = rngBars(t.seed, 300); wipe('title'); const i = lib.at(t); if (i >= 0 && L.N && !rings.some((r) => r.run)) bring(i); aimed() }); player.subs.add(() => { aimed(); if (power.lite) again() })
  await document.fonts.ready; for (const w of [500, 600]) await document.fonts.load(`${w} 20px 'Saira Semi Condensed'`); keep = player.track; layout(); built(); rings.forEach((r) => (r.pos = cur)); new ResizeObserver(() => { const t = front(); layout(); keep = t; built(); rings.forEach((r) => (r.pos = cur)) }).observe(root); everyFrame(frame); cv.focus({ preventScroll: true })
  await Promise.all(albums.map(async (a, i) => { art[i] = await createImageBitmap(await (await fetch(a.coverUrl)).blob(), { resizeWidth: 260, resizeHeight: 260, resizeQuality: 'medium' }) })); wipe('album')
}
