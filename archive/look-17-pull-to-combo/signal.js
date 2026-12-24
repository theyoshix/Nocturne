// Signal path: the sound settings as light on an optical bench. The song leaves its cover as one beam; everything that touches it
// on the way to your ears stands on the table as a piece of glass. Take a piece out and the beam runs straight past where it stood.
import { buttons, clamp, el, everyFrame, GLSL, gpu, lean, levels, mix, player, playing, power, time } from './base.js'
import { follow } from '../shared.js'
import './signal.css'

const BANDS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'], N = 10
const INK = [[1, 0.42, 0.78], [0.86, 0.45, 1], [0.66, 0.5, 1], [0.48, 0.58, 1], [0.34, 0.7, 1], [0.3, 0.86, 1], [0.34, 1, 0.92], [0.42, 1, 0.72], [0.62, 1, 0.62], [0.86, 1, 0.66]]
const SETS = { Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], Warm: [4, 5, 3, 1, 0, -1, -1, 0, 1, 1], 'Late night': [-8, -5, -2, 0, 2, 3, 3, 1, -1, -3], Headphones: [3, 4, 2, 0, -2, -1, 1, 3, 4, 2], 'Small speakers': [-9, -3, 4, 5, 2, 0, 1, 3, 4, 3] }
const FRAG = `${GLSL}
#define SEG 30
uniform vec2 view; uniform vec3 eye; uniform mat3 cam; uniform float F, sh, now, B, finZ, finW, shut; uniform int nb, ns;
uniform vec4 seg[SEG], ink[SEG], sol[6], dim[6], fin[10], pic[2]; uniform vec3 fink[10]; uniform sampler2D art, nxt; out vec4 frag;
vec3 rays(vec2 q, vec3 rd, float core, float halo) { vec3 c = vec3(0); for (int i = 0; i < nb; i++) { vec2 a = seg[i].xy, ab = seg[i].zw - a, s = normalize(ab), pa = q - a; float len = length(ab), v = dot(pa, s), u = clamp(v, 0., len), k = abs(rd.y) / sqrt(max(.02, 1. - dot(rd.xz, s) * dot(rd.xz, s))), n = (pa.x * s.y - pa.y * s.x) * k, o = (v - u) * .8, d = n * n + o * o; if (d > 1.6) continue; float run = .75 + .45 * noise(vec2(u * 5. - now * 7., float(i) * 7.3)); c += ink[i].rgb * ink[i].a * (exp(-d * core) * 1.9 * run + halo * (.0046 / (d + .006) + .02 / (d + .07)) * (1. - d / 1.6) * (1. - d / 1.6)); } return c; }
vec3 lit(vec2 p) { vec3 c = vec3(0); for (int i = 0; i < nb; i++) { vec2 a = seg[i].xy, ab = seg[i].zw - a, pa = p - a; float u = clamp(dot(pa, ab) / dot(ab, ab), 0., 1.), d = length(pa - ab * u); c += ink[i].rgb * ink[i].a / (d * d * 5. + .35); } return c; }
// The bench: dark metal, drilled in a grid, polished enough to show the light above it.
vec3 bench(vec3 ro, vec3 rd) {
  float t = -ro.y / min(rd.y, -.02); vec3 p = ro + rd * t; vec2 g = fract(p.xz * 2.) - .5; float r = length(g), w = t * .006, fine = smoothstep(.34, .06, w), hole = smoothstep(.17 + w, .17 - w, r) * fine, rim = smoothstep(.05 + w, .0, abs(r - .2)) * fine;
  vec3 l = lit(p.xz); float far = exp(-dot(p.xz * vec2(.085, .11), p.xz * vec2(.085, .11))), grain = noise(p.xz * vec2(3., 90.)) * .5 + .5;
  vec3 c = vec3(.016, .042, .062) * (.35 + far) + vec3(.02, .09, .14) * far * .55; c += l * (.02 * grain + rim * .1 * smoothstep(-.1, .2, g.y)); c *= 1. - hole * .82;
  float fr = .1 + .9 * pow(1. - abs(rd.y), 4.); float t2 = (-B - ro.y) / min(rd.y, -.02); c += rays((ro + rd * t2).xz, rd, 300., .7) * fr * (1. - hole) * 1.1; return c;
}
vec4 card(vec3 ro, vec3 rd, vec4 k, sampler2D im, float on) { float t = (k.y - ro.z) / rd.z; vec3 p = ro + rd * t; vec2 q = vec2(p.x - k.x, abs(p.y) - k.w - k.z); if (t < 0.) return vec4(0); float d = box2(q, vec2(k.z)), a = smoothstep(.012, -.012, d); vec3 c = texture(im, vec2(q.x, -q.y) / k.z * .5 + .5).rgb * on * a; c += vec3(.6, .92, 1.) * (smoothstep(.045, .01, abs(d + .02)) * 1.1 + exp(-max(d, 0.) * 5.) * .16 * (1. - a)); float glass = max(a * .95, 0.); if (p.y < 0.) { c *= .28 * exp(p.y * .9); glass *= .4; } return vec4(c, glass); }
vec3 panes(vec3 ro, vec3 rd, vec3 c) {
  for (int i = 0; i < 2; i++) { if (pic[i].z <= 0.) continue; vec4 k = i == 0 ? card(ro, rd, pic[0], art, 1.) : card(ro, rd, pic[1], nxt, .55); c = c * (1. - k.a) + k.rgb; }
  float t = (finZ - ro.z) / rd.z; vec3 p = ro + rd * t; if (t > 0.) for (int i = 0; i < 10; i++) { float x = p.x - fin[i].x, h = fin[i].z; if (abs(x) > finW * 2.2 || h < .02) continue; float below = p.y < 0. ? .22 * exp(p.y * .8) : 1., y = abs(p.y); vec2 q = vec2(x, y - h * .5); float d = box2(q, vec2(finW, h * .5)), a = smoothstep(.01, -.01, d); vec3 k = fink[i];
    c = mix(c, c * .62 + k * .1, a * below); c += k * below * (smoothstep(.035, .0, abs(d + .01)) * .75 + a * (.16 + .5 * exp(-abs(y - h) * 5.)) + a * exp(-(x * x + (y - B) * (y - B)) * 26.) * 1.5 * fin[i].w) + vec3(.9, 1., 1.) * below * smoothstep(.05, .012, abs(y - h + .02)) * step(abs(x), finW) * .95; }
  if (shut > .01) { vec4 w = sol[4]; float zf = w.y + dim[4].x + .16, u = (zf - ro.z) / rd.z; vec3 q = ro + rd * u; float d = box2(vec2(q.x - w.x, abs(q.y) - .72), vec2(dim[4].x + .25, .72)), a = smoothstep(.01, -.01, d) * shut * (q.y < 0. ? .25 : 1.); c = mix(c, vec3(.05, .16, .22) + vec3(.3, .6, .75) * smoothstep(.06, .0, abs(fract((q.x + q.y) * 3.) - .5) - .16) * .22, a * .93); c += vec3(.6, .92, 1.) * smoothstep(.04, .0, abs(d + .015)) * shut * (q.y < 0. ? .25 : .9); }
  return c;
}
vec3 studio(vec3 d) { return vec3(.05, .14, .2) * smoothstep(-.2, .9, d.y) + vec3(.8, .95, 1.) * smoothstep(.06, .0, abs(d.x * .7 + d.z * .35 - .32) - .05) * smoothstep(.2, .6, d.y) * .8; }
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - view) / view.y; p.y -= sh; vec3 rd = normalize(cam * vec3(p, F)), ro = eye, add = vec3(0), mul = vec3(1); float best = 1e8;
  for (int i = 0; i < ns; i++) {
    vec3 o = ro - vec3(sol[i].x, 0, sol[i].y); float R = max(dim[i].x, dim[i].y) * 1.5 + dim[i].z * .5; vec3 oc = o - vec3(0, dim[i].z * .5, 0); float bb = dot(oc, rd); if (dot(oc, oc) - bb * bb > R * R * 1.4) continue;
    int n = int(sol[i].w); float t0 = -1e8, t1 = 1e8; vec3 n0 = vec3(0), n1 = vec3(0);
    for (int k = 0; k < n + 2; k++) { vec3 m; float r; if (k < n) { float a = sol[i].z + float(k) * 6.283185 / float(n); m = vec3(cos(a), 0, sin(a)); r = n == 4 && (k & 1) == 1 ? dim[i].y : dim[i].x; } else { m = vec3(0, k == n ? 1. : -1., 0); r = k == n ? dim[i].z : 0.; } float dn = dot(m, rd), t = (r - dot(m, o)) / dn; if (dn < 0.) { if (t > t0) { t0 = t; n0 = m; } } else if (t < t1) { t1 = t; n1 = m; } }
    if (t0 >= t1 || t1 < 0. || t0 > best) continue; best = t0; vec3 a = o + rd * t0, b = o + rd * t1; float e0 = 1e3, e1 = 1e3;
    for (int k = 0; k < n + 2; k++) { vec3 m; float r; if (k < n) { float an = sol[i].z + float(k) * 6.283185 / float(n); m = vec3(cos(an), 0, sin(an)); r = n == 4 && (k & 1) == 1 ? dim[i].y : dim[i].x; } else { m = vec3(0, k == n ? 1. : -1., 0); r = k == n ? dim[i].z : 0.; } if (dot(m, n0) < .99) e0 = min(e0, r - dot(m, a)); if (dot(m, n1) < .99) e1 = min(e1, r - dot(m, b)); }
    float px = best * .0016, fr = .04 + .96 * pow(1. - abs(dot(n0, rd)), 5.), g = dim[i].w; vec3 hot = vec3(.62, .93, 1.);
    add = hot * (smoothstep(px * 1.7 + .006, 0., e0) * 1.1 + smoothstep(px * 1.5 + .004, 0., e1) * .45 + exp(-e0 * 11.) * .1) + studio(reflect(rd, n0)) * (fr + .1) + hot * .035; add += lit((o + vec3(sol[i].x, 0, sol[i].y) + rd * mix(t0, t1, .5)).xz) * .035; add *= .35 + g; mul = mix(vec3(1), vec3(.72, .9, .96), min(1., g));
    ro = eye + rd * t1; vec3 bent = normalize(rd - n0 * .1 + n1 * .1); ro -= bent * 0.; rd = normalize(mix(rd, bent, min(1., g)));
  }
  vec3 c = bench(ro, rd); c = panes(ro, rd, c); float t = (B - ro.y) / min(rd.y, -.02); if (t > -.6) c += rays((ro + rd * t).xz, rd, 1100., 1.); c = c * mul + add;
  c = film(c * 1.12); c *= 1. - .35 * dot(p * vec2(view.y / view.x, 1.), p * vec2(view.y / view.x, 1.)) * .6; frag = vec4(pow(c, vec3(.86)) + (h2(gl_FragCoord.xy) - .5) / 255., 1);
}`

export default async function (root) {
  root.classList.add('six'); const { library } = await import('./base.js'); await library()
  // Everything the settings can say. `eq` holds decibels, one for each band.
  const set = { level: 'Per album', gain: 0, clip: true, preset: 'Warm', eq: [...SETS.Warm], pre: -3, join: 'Gapless', cross: 5, fade: true, trim: false, mode: 'Shared', quality: 'Best', duck: false, device: 'USB DAC', through: 'WASAPI', buffer: 100, rate: 'As the file', speakers: 'Stereo', volume: 80, awake: true }
  const LIKE = { Listening: { level: 'Off', preset: 'Off', join: 'Gapless', mode: 'Exclusive', speakers: 'Stereo', volume: 100, rate: 'As the file', gain: 0 }, Gaming: { level: 'Per song', preset: 'Headphones', join: 'Crossfade', mode: 'Shared', duck: true, volume: 55 }, 'Late night': { level: 'Per song', preset: 'Late night', join: 'Crossfade', mode: 'Shared', volume: 35, duck: false } }
  root.innerHTML = `<canvas class="table2"></canvas><header class="hd"><img data-n="cover" alt="">${buttons}<div class="np"><b data-n="title"></b><span data-n="by"></span></div><p class="clock"><time data-n="time"></time> of <time data-n="long"></time></p></header>
    <div class="tags"></div><div class="fins" role="group" aria-label="Equaliser"></div><section class="sheet" aria-live="polite"></section><section class="verdict"><h2></h2><p></p><div class="likes" role="group" aria-label="Quick set-ups">${Object.keys(LIKE).map((k) => `<button data-like="${k}">${k}</button>`).join('')}</div></section>`
  const $ = (q) => root.querySelector(q), g = gpu($('.table2')), eye = lean(root), tags = $('.tags'), sheet = $('.sheet'), hires = () => player.track?.album.hires
  let L = {}, cam, open = 'eq', at = { level: 1, eq: 1, gains: [...set.eq], join: 0.5, next: 1, excl: 0, out: 0.8, crisp: 0 }, pr, art, nxt
  const eqOn = () => set.preset !== 'Off', dB = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(v % 1 ? 1 : 0)} dB`

  // ---- what stands on the bench, and what each piece can do
  const choice = (key, name, options, note) => ({ key, name, options, note }), dial = (key, name, lo, hi, say, step = 1) => ({ key, name, lo, hi, say, step }), tick = (key, name) => ({ key, name, tick: true })
  const PARTS = {
    file: { name: 'The file', say: () => player.track.album.format, text: () => `${hires() ? '24-bit, 96 kHz' : '16-bit, 44.1 kHz'}, lossless. This is exactly what was recorded, before anything touches it.`, rows: () => [] },
    level: { name: 'Volume levelling', say: () => (set.level === 'Off' ? 'Out of the way' : `${set.level}, ${dB(-4.2 + set.gain)}`), text: () => 'Makes every album equally loud, so you never have to reach for the volume.', rows: () => [choice('level', 'Match', ['Off', 'Per song', 'Per album']), dial('gain', 'Extra', -12, 12, dB), tick('clip', 'Never let it distort')] },
    eq: { name: 'Equaliser', say: () => (eqOn() ? set.preset : 'Out of the way'), text: () => 'A prism splits the sound into ten bands. Drag a pane up or down to change its band; a second prism puts them back together.', rows: () => [choice('preset', 'Shape', ['Off', ...Object.keys(SETS), ...(set.preset === 'Your own' ? ['Your own'] : [])]), dial('pre', 'Headroom', -12, 0, dB)] },
    join: { name: 'Between songs', say: () => (set.join === 'Crossfade' ? `Crossfade, ${set.cross} s` : set.join), text: () => 'The next song waits beside the path, already lit, so it can join without a gap.', rows: () => [choice('join', 'Join', ['A pause', 'Gapless', 'Crossfade']), dial('cross', 'Overlap', 1, 12, (v) => `${v} s`), tick('fade', 'Fade when you pause or stop'), tick('trim', 'Skip silence at the ends')] },
    win: { name: 'Windows', say: () => (set.mode === 'Shared' ? 'Shared, 48 kHz' : 'Exclusive'), text: () => (set.mode === 'Shared' ? 'Your game, chat and Windows sounds join here, so everything is mixed at one rate.' : 'The shutter is closed. Nothing else on the PC can make a sound, and nothing is mixed in.'), rows: () => [choice('mode', 'Mode', ['Shared', 'Exclusive']), choice('quality', 'Resampling', ['Fast', 'Good', 'Best']), tick('duck', 'Turn the music down when somebody talks')] },
    out: { name: 'Output', say: () => `${set.device}, ${set.volume}%`, text: () => 'Where the light lands.', rows: () => [choice('device', 'Play on', ['USB DAC', 'Headphones', 'TV']), choice('through', 'Through', ['WASAPI', 'ASIO', 'DirectSound']), choice('rate', 'Rate', ['As the file', '48 kHz', '96 kHz', '192 kHz']), choice('speakers', 'Speakers', ['Stereo', '5.1 from stereo']), dial('volume', 'Volume', 0, 100, (v) => `${v}%`), dial('buffer', 'Buffer', 20, 500, (v) => `${v} ms`, 10), tick('awake', "Don't let the device sleep")] },
  }
  for (const [k, p] of Object.entries(PARTS)) { p.el = el(`<button class="tag2 ${k}"><b>${p.name}</b><span></span></button>`); p.el.onclick = () => { open = k; draw(); }; tags.append(p.el) }
  const small = ['next', 'game', 'chat', 'sys'].map((k) => { const e = el(`<p class="tag3 ${k}"></p>`); tags.append(e); return e })
  const fins = BANDS.map((b, i) => { const e = el(`<div class="fin2" role="slider" tabindex="0" aria-label="${b} hertz" aria-valuemin="-12" aria-valuemax="12"><span></span><i>${b}</i></div>`); $('.fins').append(e)
    const to = (v) => { set.eq[i] = clamp(Math.round(v), -12, 12); set.preset = 'Your own'; draw() }
    e.onpointerdown = (d) => { d.preventDefault(); e.focus(); open = 'eq'; const y0 = d.clientY, from = set.eq[i]; follow((m) => to(from + ((y0 - m.clientY) / L.unit) * 9)) }; e.ondblclick = () => to(0)
    e.onkeydown = (d) => { const s = { ArrowUp: 1, ArrowDown: -1, PageUp: 3, PageDown: -3 }[d.key]; if (s) { d.preventDefault(); to(set.eq[i] + s) } else if (d.key === 'ArrowRight') fins[Math.min(9, i + 1)].focus(); else if (d.key === 'ArrowLeft') fins[Math.max(0, i - 1)].focus() }; return e })

  function change(key, v) { if (key === 'preset') { set.preset = v; if (SETS[v]) set.eq = [...SETS[v]] } else set[key] = v; draw() }
  /** Everything that alters the sound on its way, in order. */
  const touched = () => [set.level !== 'Off' && ['level', 'levelling'], eqOn() && set.eq.some(Boolean) && ['eq', 'the equaliser'], set.join === 'Crossfade' && ['join', 'crossfades'], set.mode === 'Shared' && ['win', 'the Windows mixer'], set.rate !== 'As the file' && ['out', 'a fixed rate'], set.speakers !== 'Stereo' && ['out', 'extra speakers'], set.volume < 100 && ['out', 'the volume']].filter(Boolean)
  function draw() {
    for (const [k, p] of Object.entries(PARTS)) { p.el.setAttribute('aria-pressed', k === open); p.el.lastChild.textContent = p.say(); p.el.classList.toggle('off', (k === 'level' && set.level === 'Off') || (k === 'eq' && !eqOn())) }
    const p = PARTS[open]; sheet.innerHTML = `<h2>${p.name}</h2><p>${p.text()}</p>`
    for (const r of p.rows()) {
      if (r.options) { const b = el(`<div class="opt" role="radiogroup" aria-label="${r.name}"><p>${r.name}</p><div>${r.options.map((o) => `<button role="radio" aria-checked="${o === set[r.key]}">${o}</button>`).join('')}</div></div>`); b.querySelectorAll('button').forEach((e, i) => (e.onclick = () => { change(r.key, r.options[i]); sheet.querySelectorAll(`[aria-label="${r.name}"] button`)[i]?.focus() })); sheet.append(b) }
      else if (r.tick) { const b = el(`<label class="opt tick"><input type="checkbox" ${set[r.key] ? 'checked' : ''}><span></span>${r.name}</label>`); b.firstChild.onchange = (e) => { set[r.key] = e.target.checked; verdict() }; sheet.append(b) }
      else { const b = el(`<label class="opt dial"><p>${r.name}</p><input type="range" min="${r.lo}" max="${r.hi}" step="${r.step}" value="${set[r.key]}"><output>${r.say(set[r.key])}</output></label>`), n = b.querySelector('input'); const f = () => n.style.setProperty('--f', `${((n.value - r.lo) / (r.hi - r.lo)) * 100}%`); f(); n.oninput = () => { set[r.key] = +n.value; b.lastChild.textContent = r.say(+n.value); f(); for (const q of Object.values(PARTS)) q.el.lastChild.textContent = q.say(); verdict(); again() }; sheet.append(b) }
    }
    fins.forEach((f, i) => { f.ariaValueNow = set.eq[i]; f.firstChild.textContent = set.eq[i] ? dB(set.eq[i]).replace(' dB', '') : '0'; f.hidden = !eqOn() }); verdict(); again()
  }
  function verdict() {
    const t = touched(), rate = set.mode === 'Shared' ? '48 kHz' : set.rate === 'As the file' ? (hires() ? '96 kHz' : '44.1 kHz') : set.rate, bits = set.mode === 'Shared' ? '32-bit mix' : hires() ? '24-bit' : '16-bit'
    root.classList.toggle('pure', !t.length); $('.verdict h2').textContent = t.length ? `${bits}, ${rate}` : `${bits}, ${rate}, untouched`
    const line = $('.verdict > p'); line.replaceChildren(t.length ? 'Changed on the way by ' : 'Every bit arrives exactly as it was recorded.', ...t.flatMap(([k, name], i) => { const b = el(`<button>${name}</button>`); b.onclick = () => { open = k; draw() }; return [i ? (i === t.length - 1 ? ' and ' : ', ') : '', b] }), t.length ? '.' : '')
    for (const b of root.querySelectorAll('[data-like]')) b.setAttribute('aria-pressed', Object.entries(LIKE[b.dataset.like]).every(([k, v]) => set[k] === v))
  }
  for (const b of root.querySelectorAll('[data-like]')) b.onclick = () => { for (const [k, v] of Object.entries(LIKE[b.dataset.like])) { set[k] = v; if (k === 'preset' && SETS[v]) set.eq = [...SETS[v]] } draw() }

  // ---- the camera, the same one for the picture and the labels
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l) }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  function aim() { const E = [L.eye[0] + eye.x * 1.1, L.eye[1] - eye.y * 0.5, L.eye[2]], f = norm([L.look[0] - E[0], L.look[1] - E[1], L.look[2] - E[2]]), r = norm(cross(f, [0, 1, 0])), u = cross(r, f); cam = { E, f, r, u } }
  const see = (x, y, z) => { const v = [x - cam.E[0], y - cam.E[1], z - cam.E[2]], d = dot(v, cam.f); return [L.W / 2 + ((dot(v, cam.r) / d) * L.F * L.H) / 2, L.H / 2 - (((dot(v, cam.u) / d) * L.F + L.sh) * L.H) / 2, (L.F * L.H) / 2 / d] }
  function layout() {
    const W = root.clientWidth, H = root.clientHeight, sm = W < 600, tall = W < 1100; root.classList.toggle('sm', sm); root.classList.toggle('md', tall && !sm)
    const far = sm ? -5.2 : -4.3, by = sm ? 2.5 : 1.55
    L = tall ? { eye: sm ? [0, 15, 8] : [0, 9.6, 12], look: [0, 0, -0.6], F: 2.5, sh: sm ? 0.22 : 0.1, src: [-3.2, far], lev: [-0.6, far], p1: [2.7, far], fz: -1.75, x0: -3.75, dx: 0.833, p2: [-3.1, by], join: [-1.25, by], win: [0.95, by], out: [3.3, by], from: by + (sm ? 2 : 1.55) } : { eye: [0, 8.6, 11.6], look: [0, 0, 0.35], F: 2.75, sh: 0.02, src: [-7.2, -3.1], lev: [-4.5, -3.1], p1: [-0.7, -3.1], fz: -0.35, x0: -5, dx: 0.96, p2: [-3.4, 3.1], join: [-0.7, 3.1], win: [3, 3.1], out: [6.4, 3.1], from: 5 }
    Object.assign(L, { W, H, tall, sm }); if (tall) L.F = ((W / H) * Math.hypot(...L.eye.map((v, i) => v - L.look[i]))) / 4.95; aim(); L.unit = see(0, 0, L.fz)[2]; place(); draw()
  }
  const finH = (v) => 0.95 + v * 0.072
  function place() {
    const put = (e, x, y, z, dy = 0) => { const [a, b] = see(x, y, z); e.style.transform = `translate(${a.toFixed(1)}px, ${(b + dy).toFixed(1)}px)` }
    put(PARTS.file.el, L.src[0], 2.05, L.src[1]); put(PARTS.level.el, L.lev[0], 1.5, L.lev[1]); put(PARTS.eq.el, L.p1[0], 1.75, L.p1[1]); put(PARTS.join.el, L.join[0], 1.3, L.join[1]); put(PARTS.win.el, L.win[0], 1.45, L.win[1]); put(PARTS.out.el, L.out[0], 1.2, L.out[1])
    fins.forEach((f, i) => { const x = L.x0 + i * L.dx, h = finH(at.gains[i]) * at.eq, [a, b, u] = see(x, h, L.fz), [, c] = see(x, 0, L.fz); f.style.cssText = `left:${a.toFixed(1)}px;top:${b.toFixed(1)}px;height:${(c - b + 24).toFixed(1)}px;width:${(u * L.dx * 0.96).toFixed(1)}px;opacity:${at.eq.toFixed(2)}` })
    const [n, ...o] = small, low = L.tall ? sheet.offsetTop - 27 : 1e4, under = (e, x, dx = 0) => { const [a, b] = see(x, 0, L.from + 0.1); e.style.transform = `translate(${(a + dx).toFixed(1)}px, ${Math.min(b + 6, low).toFixed(1)}px)` }; under(n, L.join[0], L.tall ? L.W / 2 - see(0.6, 0, L.from)[0] : 0); o.forEach((e, i) => under(e, L.win[0] + (i - 1) * 0.72)); n.textContent = L.sm ? 'Next song' : `Next: ${player.queue[player.i + 1]?.title ?? 'nothing'}`; n.style.opacity = set.join === 'A pause' ? 0.45 : 1; ['Game', 'Chat', L.sm ? 'PC' : 'Windows'].forEach((t, i) => { o[i].textContent = t; o[i].style.opacity = set.mode === 'Shared' ? 1 : 0.45 })
  }

  // ---- the light
  if (g) { pr = g.program(FRAG); art = g.picture(0); nxt = g.picture(1) }
  const load = (t, tex) => { if (!t || !tex) return; const im = new Image(); im.onload = () => { tex.put(im); again() }; im.src = t.album.coverUrl }
  let pending; const again = () => { if (power.lite && !pending) { pending = true; queueMicrotask(() => { pending = false; frame(0) }) } }
  const flat = (rows, n) => { const f = new Float32Array(n * 4); rows.forEach((r, i) => f.set(r, i * 4)); return f }
  let was = 0
  function frame(now) {
    if (!L.W || !cam) return; const lite = power.lite, k = lite ? 1 : 1 - Math.exp(-Math.min(0.1, now - was) * 7); was = now
    const want = { level: set.level === 'Off' ? 0 : 1, eq: eqOn() ? 1 : 0, next: set.join === 'A pause' ? 0 : 1, join: set.join === 'Crossfade' ? 1 : set.join === 'Gapless' ? 0.4 : 0.08, excl: set.mode === 'Exclusive' ? 1 : 0, out: set.volume / 100, crisp: touched().length ? 0 : 1 }
    for (const [n, v] of Object.entries(want)) at[n] += (v - at[n]) * k; at.gains = at.gains.map((v, i) => v + (set.eq[i] - v) * k); const turned = eye.step(); aim(); place()
    if (!g) return; const lv = levels(48, now), loud = lite ? 0.9 : 0.55 + lv[2] * 0.75 + (player.on ? 0.12 : 0), segs = [], inks = [], ray = (a, b, c, s) => { segs.push([...a, ...b]); inks.push([...c, s]) }, ice = [0.55, 0.92, 1], B = 0.62
    const lit = loud * mix(1, clamp(0.72 + set.gain * 0.035, 0.35, 1.2), at.level), S = [L.src[0] + 0.86, L.src[1]]
    ray(S, L.lev, ice, loud); ray(L.lev, L.p1, ice, lit)
    for (let i = 0; i < N; i++) { const f = (L.fz - L.p1[1]) / (L.p2[1] - L.p1[1]), x = mix(mix(L.p1[0], L.p2[0], f), L.x0 + i * L.dx, at.eq), c = INK[i].map((v, j) => mix(ice[j], v, at.eq)), gain = 10 ** (at.gains[i] / 20), s = mix(0.12, 0.42, at.eq) * lit * (lite ? 1 : 0.7 + lv[i * 4] * 0.9); ray(L.p1, [x, L.fz], c, s); ray([x, L.fz], L.p2, c, s * mix(1, clamp(gain, 0.16, 2.3), at.eq)) }
    ray(L.p2, L.join, ice, lit); ray(L.join, L.win, ice, lit); ray(L.win, L.out, mix2([0.62, 0.8, 1], [0.72, 1, 1], at.excl), lit * mix(0.4, 1.15, at.out)); ray([L.join[0], L.from], L.join, [0.6, 0.62, 1], at.join * loud * 0.75 * at.next)
    const stopZ = L.win[1] + 0.62 + 0.18; [[1, 0.5, 0.8], [0.5, 1, 0.8], [0.8, 0.85, 1]].forEach((c, i) => ray([L.win[0] + (i - 1) * 0.72, L.from], [L.win[0] + (i - 1) * mix(0.3, 0.72, at.excl), mix(L.win[1], stopZ, at.excl)], c, 0.5 * (lite ? 1 : 0.6 + lv[20 + i * 6] * 1.2)))
    g.fit(L.sm ? 1 : 0.8); const { gl } = g; pr.use(); pr.int({ art: 0, nxt: 1, nb: segs.length, ns: 6 })
    gl.uniformMatrix3fv(pr.U('cam'), false, new Float32Array([...cam.r, ...cam.u, ...cam.f])); const sol = [[...L.lev.map((v, i) => v - (i ? (1 - at.level) * 1.25 : 0)), 0.18, 4], [...L.p1, 0.52, 3], [...L.p2, 0.52 + Math.PI, 3], [...L.join, 0, 4], [...L.win, 0, 4], [...L.out, 0.2, 6]], dim = [[0.13, 0.62, 1.25, 0.35 + at.level * 0.65], [0.46, 0.46, 1.3, 0.35 + at.eq * 0.75], [0.46, 0.46, 1.3, 0.35 + at.eq * 0.75], [0.42, 0.42, 1, 0.5 + at.join * 0.5], [0.62, 0.62, 1.1, 0.95], [0.6, 0.6, 0.9, 0.7 + at.out * 0.6]]
    for (const [n, v] of Object.entries({ seg: flat(segs, 30), ink: flat(inks, 30), sol: flat(sol, 6), dim: flat(dim, 6), fin: flat(BANDS.map((_, i) => [L.x0 + i * L.dx, L.fz, finH(at.gains[i]) * at.eq, lite ? 1 : 0.5 + lv[i * 4]]), 10), pic: flat([[...L.src, 0.86, 0.1], [L.join[0], L.from, 0.5 * at.next, 0.05]], 2) })) gl.uniform4fv(pr.U(n), v)
    gl.uniform3fv(pr.U('fink'), new Float32Array(INK.flat())); pr.set({ view: [gl.drawingBufferWidth, gl.drawingBufferHeight], eye: cam.E, F: L.F, sh: L.sh, now, B, finZ: L.fz, finW: L.dx * 0.31, shut: at.excl }); g.full()
  }
  const mix2 = (a, b, k) => a.map((v, i) => mix(v, b[i], k))
  playing(root, (t) => { load(t, art); load(player.queue[player.i + 1], nxt); if (L.W) draw() })
  root.addEventListener('keydown', (e) => { if (e.key === ' ' && !e.target.closest('button,input')) { e.preventDefault(); player.toggle() } })
  await document.fonts.ready; layout(); new ResizeObserver(layout).observe(root); everyFrame(frame)
}
