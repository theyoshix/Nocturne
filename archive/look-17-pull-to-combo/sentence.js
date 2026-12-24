// Sentence: you say what you want to hear and the sentence is the whole interface. Its bright words roll to other words, or you just type.
// The letters are the lamps: they stand in a long misty hall and throw their light down it.
import { buttons, clamp, el, everyFrame, genres, GLSL, gpu, icon, lean, levels, library, mix, player, playing, power, rngBars, rowList, SPARK, time, value, verse } from './base.js'
import { artists, fitted, follow } from '../shared.js'
import './sentence.css'

const FRAG = `${GLSL}
uniform vec2 view, size, from; uniform float floorY, now, loud, still; uniform sampler2D ink; out vec4 frag;
// The hall: a long room with a lamp across the ceiling every few steps, and mist that gets thicker with distance.
vec3 hall(vec2 d, float a) {
  float b = .62, w = 1.02, t = min(w / max(abs(d.x), 1e-4), d.y > 0. ? a / d.y : b / max(-d.y, 1e-4)); vec3 q = vec3(d * t, t); float fog = exp(-t * .17), beat = 1.25, u = abs(fract(q.z / beat) - .5) * beat; vec3 c = vec3(.012, .034, .05);
  if (d.y < 0. && b / -d.y <= t + 1e-4) { float bar = smoothstep(.1, .06, u) * smoothstep(w * .8, w * .77, abs(q.x)); c += vec3(.36, .74, .9) * bar * .5 + vec3(.03, .1, .14) * exp(-u * 5.); }
  else if (d.y > 0. && a / d.y <= t + 1e-4) { float t2 = (2. * a + b) / d.y, z = t2, v = abs(fract(z / beat) - .5) * beat, soft = .1 + z * .012; float bar = smoothstep(.1 + soft, .06 - soft * .3, v) * smoothstep(w * .8 + soft, w * .7 - soft, abs(d.x * t2)); c = c * .5 + vec3(.3, .6, .75) * bar * exp(-z * .17) * .42; float seam = smoothstep(.012 * t, .0, abs(fract(q.z / beat + .5) - .5) * beat) + smoothstep(.008 * t, .0, abs(fract(q.x * 2.5) - .5) / 2.5); c *= 1. - min(1., seam) * .5; }
  else { float seam = smoothstep(.035, .0, abs(u - beat * .5)), rail = smoothstep(.012, .004, abs(q.y - a * .62)); c += vec3(.03, .11, .15) * exp(-(q.y + b) * 2.4) + vec3(.35, .75, .9) * (seam * .16 + rail * .32); }
  return mix(vec3(.05, .19, .27), c, fog);
}
void main() {
  vec2 uv = vec2(gl_FragCoord.x / view.x, 1. - gl_FragCoord.y / view.y), px = uv * size, d = (px - from) / size.y; float a = (floorY - from.y) / size.y; vec3 c = hall(d, a);
  // Light pours out of the letters, away from the lamp behind them.
  float n = 0., roll = h2(gl_FragCoord.xy + fract(now) * 61.) ; vec2 to = from / size, stepv = (to - uv) * .82 / 30., at = uv + stepv * roll; float fall = 1.; vec2 sum = vec2(0);
  for (int i = 0; i < 30; i++) { sum += texture(ink, at).rg * fall; at += stepv; fall *= .945; } sum /= 13.;
  float mist = .55 + .75 * noise(px * vec2(.004, .006) + vec2(now * .12, -now * .05)) + .35 * noise(px * .013 - vec2(now * .2, 0)); vec3 warm = mix(vec3(.3, .86, 1.), vec3(.52, .6, 1.), smoothstep(.1, .95, uv.x + (uv.y - .4) * .3));
  c += (warm * sum.x * 1.55 + vec3(.45, .9, 1.) * sum.y * .9) * mist * (.75 + loud * .5);
  vec2 g = textureLod(ink, uv, 3.4).rg * .55 + textureLod(ink, uv, 5.2).rg * .8; c += warm * g.x * .4 + vec3(.4, .85, 1.) * g.y * .4;
  // Right behind a letter the mist is darker, so the letter keeps its edge.
  float near = textureLod(ink, uv, 1.6).r * .75 + textureLod(ink, uv, 2.8).r * .75; c *= 1. - min(near, 1.) * .74;
  if (px.y > floorY) { float deep = (px.y - floorY) / size.y; vec2 m = vec2(uv.x + (noise(px * vec2(.02, .15)) - .5) * deep * .03, (2. * floorY - px.y) / size.y); if (m.y > 0.) { vec2 r = textureLod(ink, m, 1.5 + deep * 13.).rg * .65 + textureLod(ink, m, 3.5 + deep * 9.).rg * .5; c += (warm * r.x + vec3(.45, .85, 1.) * r.y * .7) * exp(-deep * 2.2) * .95; } }
  vec2 v = uv - .5; c *= 1. - dot(v, v) * .85; frag = vec4(pow(film(c * 1.1), vec3(.88)) + (roll - .5) / 200., 1);
}`

export default async function (root) {
  root.classList.add('six'); const lib = await library()
  // ---- the words. Each has its choices, in the order they roll past.
  const YEARS = Array.from({ length: 23 }, (_, i) => 2004 + i), plain = (l) => l.map((x) => [x])
  const WORDS = {
    kind: [['songs'], ['high-res songs', (t) => t.album.hires], ['songs I play a lot', (t) => t.plays >= 55], ['songs I hardly know', (t) => t.plays <= 4]],
    genre: [['any genre'], ...genres.map((g) => [g.toLowerCase(), (t) => t.album.genre === g])], artist: [['anyone'], ...artists.map((a) => [a, (t) => t.artist === a])], since: plain(YEARS), until: plain(YEARS),
    tempo: [['any tempo'], ['slow', (t) => t.bpm < 85], ['easy-going', (t) => t.bpm >= 85 && t.bpm < 105], ['lively', (t) => t.bpm >= 105 && t.bpm < 122], ['fast', (t) => t.bpm >= 122]],
    size: [['any length'], ['under 2 minutes', (t) => t.duration < 120], ['under 3 minutes', (t) => t.duration < 180], ['over 4 minutes', (t) => t.duration >= 240], ['over 5 minutes', (t) => t.duration >= 300]],
    order: [['album by album', 'album'], ['A to Z', 'title'], ['by artist', 'artist'], ['oldest first', 'year'], ['newest first', 'year', true], ['slowest first', 'bpm'], ['fastest first', 'bpm', true], ['most played first', 'plays', true], ['least played first', 'plays'], ['shortest first', 'length'], ['longest first', 'length', true]],
  }
  const fresh = () => ({ kind: 0, genre: 0, artist: 0, since: 0, until: 22, tempo: 0, size: 0, order: 0, called: '' }), LINE = [['n'], ['kind', '', ''], ['genre', 'of ', ''], ['artist', 'by ', ','], ['since', 'from ', ''], ['until', 'to ', ','], ['tempo', '', ','], ['size', '', ','], ['order', '', '.']]
  let set = fresh(), L = {}, hot = null, ro, typing = '', singing = false, bars = [], dirty = true, cur = 0, loud = 0
  root.innerHTML = `<canvas class="mist"></canvas><canvas class="under"></canvas><h1 class="told">${LINE.map(([k, a, b]) => (k === 'n' ? '<span class="wd num" aria-live="polite"></span> ' : `<span class="bit">${a ? `<span class="wd link">${a.trim()}</span> ` : ''}<button class="wd" data-w="${k}"></button>${b ? `<span class="wd link">${b}</span>` : ''}</span> `)).join('')}<span class="bit called" hidden><span class="wd link">called</span> <button class="wd" data-w="called"></button></span></h1><p class="sung" hidden></p>
    <div class="ask"><input type="text" spellcheck="false" autocomplete="off" aria-label="Say what you want to hear" placeholder="Or type it: jazz before 2012, under 3 min, fastest first"><button class="all2">${icon.play}Play these</button><button class="over2" hidden>Start over</button></div>
    <section class="list2"><div class="roll2" tabindex="0" role="grid" aria-label="Songs"></div><p class="zero" hidden>Nothing fits that. Roll a word back.</p></section>
    <section class="told2"><div class="says">${buttons}<p><button class="wd2 np" aria-label="Find the song that's playing"><span data-n="title"></span></button> by <span data-n="artist"></span>, <time data-n="left"></time> left, then <button class="wd2" data-do="next"><span data-n="next"></span></button>.</p><button class="sing" aria-pressed="false">Lyrics</button></div><input type="range" min="0" max="1000" data-do="seek" aria-label="Position in the song"></section>`
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], told = $('.told'), ask = $('.ask input'), box = $('.roll2'), eye = lean(root), g = gpu($('.mist')), W = Object.fromEntries($$('[data-w]').map((b) => [b.dataset.w, b]))
  const play = (i) => { const t = lib.items[i]; if (!t) return; if (t === player.track) player.toggle(); else player.play(lib.items, i) }
  const list = rowList(box, { h: 48, make: (i) => { const t = lib.items[i], k = lib.sort.k, r = el(`<div class="tune" role="row"><img alt="" src="${t.album.coverUrl}"><p><b>${t.title}</b><span>${t.artist}</span></p><em>${k === 'title' || k === 'artist' ? t.album.title : k === 'length' ? '' : value(t, k)}</em><time>${time(t.duration)}</time><button tabindex="-1" aria-label="Play ${t.title}">${icon.play}</button></div>`); r.onclick = () => { cur = i; list.paint(); if (L.sm) play(i) }; r.ondblclick = r.querySelector('button').onclick = (e) => { e.stopPropagation(); play(i) }; return r }, mark: (r, i) => { r.classList.toggle('on', lib.items[i] === player.track); r.ariaSelected = i === cur } })

  /** Puts the sentence into effect. */
  function apply() {
    for (const k of ['kind', 'genre', 'artist', 'tempo', 'size']) { const f = WORDS[k][set[k]][1]; f ? lib.tests.set(k, f) : lib.tests.delete(k) } const a = YEARS[set.since], b = YEARS[set.until]; lib.tests.set('years', (t) => t.album.year >= a && t.album.year <= b); lib.q = set.called
    const [, k, down] = WORDS.order[set.order]; lib.order(k, !!down); const n = lib.items.length; $('.num').textContent = n || 'No'; W.kind.textContent = n === 1 ? WORDS.kind[set.kind][0].replace('songs', 'song') : WORDS.kind[set.kind][0]; const base = fresh()
    for (const key of ['genre', 'artist', 'since', 'until', 'tempo', 'size', 'order']) { W[key].textContent = WORDS[key][set[key]][0]; W[key].classList.toggle('set', set[key] !== base[key]) } W.kind.classList.toggle('set', !!set.kind); $('.called').hidden = !set.called; W.called.textContent = `“${set.called}”`
    $('.zero').hidden = !!n; $('.all2').hidden = !n; $('.over2').hidden = JSON.stringify(set) === JSON.stringify(base); const i = lib.at(player.track); cur = Math.max(0, i); list.set(n); list.show(i >= 0 && !typing ? i : 0, i >= 0); dirty = true; again()
  }

  // ---- rolling a word: its other choices stand above and below it
  const roll = (k, by) => { if (k === 'called') return; const n = WORDS[k].length; set[k] = clamp(set[k] + by, 0, n - 1); if (k === 'since') set.until = Math.max(set.until, set.since); if (k === 'until') set.since = Math.min(set.since, set.until); if (typing) { typing = ''; ask.value = '' } apply(); if (hot === k) wheel() }
  function wheel() {
    const b = W[hot], q = b.getBoundingClientRect(), o = root.getBoundingClientRect(), h = L.font * 1.06, room = L.floor - (q.top - o.top + q.height / 2) - L.font * 0.4; if (!ro) { ro = el('<div class="reel" role="listbox"></div>'); root.append(ro) } if (ro.dataset.k !== hot) { ro.dataset.k = hot; ro.replaceChildren(...WORDS[hot].map(([t], i) => { const e = el(`<button role="option" tabindex="-1">${t}</button>`); e.onclick = () => { roll(hot, i - set[hot]); shut() }; return e })) }
    const wide = Math.max(...[...ro.children].map((e) => e.offsetWidth)), x = clamp(q.left - o.left, 10, L.W - wide - 14); ro.style.transform = `translate(${x}px, ${q.top - o.top + q.height / 2}px)`; [...ro.children].forEach((e, i) => { const d = i - set[hot], far = Math.abs(d); const y = Math.sign(d) * (far * h - far * far * h * 0.075), no = far > 3 || y > room; e.style.transform = `translateY(calc(-50% + ${y.toFixed(1)}px)) scale(${(1 - far * 0.13).toFixed(3)})`; e.style.opacity = no ? 0 : 1 - far * 0.23; e.style.visibility = no ? 'hidden' : ''; e.ariaSelected = !d }); root.classList.add('rolling'); for (const [k, e] of Object.entries(W)) e.classList.toggle('hot', k === hot); dirty = true; again()
  }
  const open = (k) => { if (k === 'called') { ask.focus(); return } if (hot !== k) { hot = k; wheel() } }, shut = () => { if (!hot) return; W[hot].classList.remove('hot'); hot = null; ro?.remove(); ro = null; root.classList.remove('rolling'); dirty = true; again() }
  for (const [k, b] of Object.entries(W)) {
    b.onclick = () => { if (!b.pulled) hot === k ? shut() : open(k) }; b.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); open(k); roll(k, d) } else if (e.key === 'Escape') shut() }
    b.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); spin(k, e.deltaY) }, { passive: false }); b.onpointerdown = (e) => { const y = e.clientY; let was = 0; b.pulled = false; if (k !== 'called') follow((m) => { const n = Math.round((y - m.clientY) / (L.font * 0.6)); if (n !== was) { b.pulled = true; open(k); roll(k, n - was); was = n } }, () => setTimeout(() => (b.pulled = false))) }
  }
  let last = 0; const spin = (k, dy) => { const n = performance.now(); if (n - last < 55) return; last = n; open(k); roll(k, Math.sign(dy)) }
  root.addEventListener('wheel', (e) => { if (hot && !e.target.closest('.list2')) { e.preventDefault(); spin(hot, e.deltaY) } }, { passive: false }); root.addEventListener('pointerdown', (e) => { if (hot && !e.target.closest('.reel, [data-w]')) shut() })

  // ---- typing it instead. No AI: it looks for words it knows, and whatever is left over is a name to look for.
  function read(text) {
    const s = { ...fresh() }; let q = ` ${text.toLowerCase().replace(/[,.;]/g, ' ')} `; const take = (re, f) => { q = q.replace(re, (...m) => { f(...m); return ' ' }) }, idx = (k, t) => WORDS[k].findIndex(([w]) => w === t), yr = (y) => clamp(y - 2004, 0, 22)
    take(/ (hi-?res|high-?res(olution)?)(?= )/, () => (s.kind = 1)); take(/ (favou?rites?|i (play|love)( a lot)?|best)(?= )/, () => (s.kind = 2)); take(/ (never|rarely|hardly|forgotten|don't know|i hardly know|new to me)( played)?(?= )/, () => (s.kind = 3))
    for (const [re, k] of [[/ most played( first)?(?= )/, 'most played first'], [/ least played( first)?(?= )/, 'least played first'], [/ (newest|latest|recent)( first)?(?= )/, 'newest first'], [/ oldest( first)?(?= )/, 'oldest first'], [/ fastest( first)?(?= )/, 'fastest first'], [/ slowest( first)?(?= )/, 'slowest first'], [/ shortest( first)?(?= )/, 'shortest first'], [/ longest( first)?(?= )/, 'longest first'], [/ (a to z|by (title|name)|alphabetical(ly)?)(?= )/, 'A to Z'], [/ by artist(?= )/, 'by artist'], [/ (by album|album by album)(?= )/, 'album by album'], [/ by year(?= )/, 'oldest first'], [/ by tempo(?= )/, 'slowest first'], [/ by length(?= )/, 'shortest first']]) take(re, () => (s.order = idx('order', k)))
    take(/ (under|less than|below|shorter than) (\d)( ?m(in(ute)?s?)?)?(?= )/, (m, a, n) => (s.size = +n <= 2 ? 1 : 2)); take(/ (over|more than|above|longer than) (\d)( ?m(in(ute)?s?)?)?(?= )/, (m, a, n) => (s.size = +n >= 5 ? 4 : 3)); take(/ short(?= )/, () => (s.size = 1)); take(/ long(?= )/, () => (s.size = 3))
    take(/ (between|from) (20\d\d) (and|to|-) (20\d\d)(?= )/, (m, a, x, b, y) => { s.since = yr(Math.min(x, y)); s.until = yr(Math.max(x, y)) }); take(/ (before|until|up to) (20\d\d)(?= )/, (m, a, y) => (s.until = yr(a === 'before' ? y - 1 : y))); take(/ (after|since|from) (20\d\d)(?= )/, (m, a, y) => (s.since = yr(a === 'after' ? +y + 1 : y))); take(/ (the )?(20\d)0s(?= )/, (m, a, d) => { s.since = yr(d * 10); s.until = yr(d * 10 + 9) }); take(/ (in )?(20\d\d)(?= )/, (m, a, y) => (s.since = s.until = yr(y)))
    take(/ (slow|calm|quiet|chill)(?= )/, () => (s.tempo = 1)); take(/ (easy(-going)?|relaxed|medium)(?= )/, () => (s.tempo = 2)); take(/ (lively|upbeat)(?= )/, () => (s.tempo = 3)); take(/ (fast|hard|quick)(?= )/, () => (s.tempo = 4))
    WORDS.genre.slice(1).sort((a, b) => b[0].length - a[0].length).forEach(([g]) => take(new RegExp(` ${g}(?= )`), () => (s.genre = idx('genre', g)))); WORDS.artist.slice(1).forEach(([a]) => { const low = a.toLowerCase(), one = low.replace(/^the /, '').split(' ')[0]; take(new RegExp(` (by )?(${low}|${one})(?= )`), () => (s.artist = idx('artist', a))) })
    take(/ (songs?|music|tracks?|tunes?|play|me|some|any|all|and|of|the|with|by|first|please|just|only|but|in|from|to)(?= )/g, () => {}); q = q.replace(/ (songs?|music|tracks?|tunes?|play|me|some|any|all|and|of|the|with|by|first|please|just|only|but|in|from|to)(?= )/g, ' '); s.called = q.trim().replace(/\s+/g, ' '); return s
  }
  ask.oninput = () => { typing = ask.value; shut(); set = read(typing); apply() }; ask.onkeydown = (e) => { if (e.key === 'Enter') { play0(); box.focus() } else if (e.key === 'Escape') { over(); box.focus() } else if (e.key === 'ArrowDown') { e.preventDefault(); box.focus() } e.stopPropagation() }
  const over = () => { typing = ask.value = ''; set = fresh(); shut(); apply() }, play0 = () => { if (lib.items.length) player.play(lib.items, 0) }; $('.over2').onclick = over; $('.all2').onclick = play0
  $('.np').onclick = () => { if (lib.at(player.track) < 0) over(); cur = lib.at(player.track); list.show(cur, true) }; $('.sing').onclick = () => { singing = !singing; $('.sing').setAttribute('aria-pressed', singing); root.classList.toggle('singing', singing); $('.sung').hidden = !singing; told.inert = singing; shut(); sung = ''; sing() }
  let sung = ''; const sing = () => { if (!singing) return; const t = player.track, v = verse(t), s = v[Math.min(v.length - 1, Math.floor((player.t / t.duration) * v.length))]; if (s !== sung) { sung = s; const p = $('.sung'); p.innerHTML = s.split(' ').map((w) => `<span class="wd set">${w}</span>`).join(' '); if (!power.lite) p.animate([{ transform: 'translateY(26px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' }); dirty = true; again() } }

  // ---- the light: the same letters, drawn again as a lamp. Red is the light of the words, green of the small print.
  const pic = new OffscreenCanvas(8, 8), c = pic.getContext('2d'); let pr, tex; if (g) { pr = g.program(FRAG); tex = g.picture(0) }
  function lamp() {
    dirty = false; const k = 0.5, w = Math.ceil(L.W * k), h = Math.ceil(L.H * k), o = root.getBoundingClientRect(); if (pic.width !== w || pic.height !== h) { pic.width = w; pic.height = h } c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, L.W, L.H); c.globalCompositeOperation = 'lighter'; c.textBaseline = 'alphabetic'
    const put = (e, col, size) => { if (!e.offsetParent && !e.closest('.reel')) return; const q = e.getClientRects()[0], st = getComputedStyle(e); if (!q) return; c.font = `${st.fontWeight} ${size}px 'Saira Semi Condensed'`; c.fillStyle = col; c.fillText(e.textContent, q.left - o.left, q.top - o.top + q.height / 2 + size * 0.345) }
    if (singing) for (const e of $('.sung').children) put(e, '#ff0000', L.big); else for (const e of told.querySelectorAll('.wd')) { const lit = !hot, own = e.classList.contains('hot'); if (own) continue; put(e, e.classList.contains('link') ? (lit ? '#380000' : '#120000') : e.classList.contains('set') || e.classList.contains('num') ? (lit ? '#ff0000' : '#300000') : lit ? '#b80000' : '#240000', L.font) }
    if (ro) for (const e of ro.children) { const f = +e.style.opacity; if (f) { const q = e.getBoundingClientRect(); c.font = `600 ${(q.height / 1.12).toFixed(1)}px 'Saira Semi Condensed'`; c.fillStyle = `rgb(${Math.round(f * f * 255)} 0 0)`; c.fillText(e.textContent, q.left - o.left, q.top - o.top + q.height * 0.8) } }
    for (const e of $$('.told2 .wd2 span')) { const q = e.getBoundingClientRect(), s = parseFloat(getComputedStyle(e).fontSize); c.font = `600 ${s}px 'Saira Semi Condensed'`; c.fillStyle = '#00c000'; c.fillText(e.textContent, q.left - o.left, q.top - o.top + q.height * 0.76) } c.globalCompositeOperation = 'source-over'; tex?.put(pic)
  }
  function under(lv) { const [k, w, h] = fitted($('.under')), f = player.t / player.track.duration, n = Math.floor(w / 5); for (let i = 0; i < n; i++) { const u = i / n, v = Math.max(1.4, bars[Math.floor(u * 300)] * h * 0.44 * (power.lite ? 1 : 0.75 + lv[i % 48] * 0.45)); k.fillStyle = u < f ? '#eafbff' : '#8fe6ff70'; k.fillRect(i * 5, h / 2 - v, 2.6, v * 2) } k.fillStyle = SPARK; k.fillRect(f * w - 1.5, 0, 3, h) }
  $('.under').onclick = (e) => { const b = e.target.getBoundingClientRect(); player.seek(clamp((e.clientX - b.left) / b.width, 0, 0.999)) }

  function layout() {
    const W2 = root.clientWidth, H = root.clientHeight, sm = W2 < 600, md = !sm && W2 < 1100; root.classList.toggle('sm', sm); root.classList.toggle('md', md); L = { W: W2, H, sm, md, font: sm ? 32 : md ? 62 : clamp(W2 * 0.049, 46, 84), big: sm ? 46 : md ? 92 : clamp(W2 * 0.066, 74, 120) }; root.style.setProperty('--font', `${L.font}px`); root.style.setProperty('--big', `${L.big}px`)
    list.h = sm ? 46 : 48; list.set(lib.items.length); list.show(cur, true); const t = $('.ask').getBoundingClientRect(); L.floor = t.top - root.getBoundingClientRect().top + 4; dirty = true; again()
  }
  let pending; const again = () => { if (power.lite && !pending) { pending = true; queueMicrotask(() => { pending = false; frame(0) }) } }
  function frame(now) {
    if (!L.W) return; const lv = levels(48, now), lite = power.lite; loud += ((lite ? 0.35 : lv[1]) - loud) * (lite ? 1 : 0.22); under(lv); if (dirty) lamp(); if (!g) return; eye.step(); g.fit(L.sm ? 0.8 : 0.6); const { gl } = g; pr.use(); pr.int({ ink: 0 })
    const x = L.md || L.sm ? 0.5 : 0.36; pr.set({ view: [gl.drawingBufferWidth, gl.drawingBufferHeight], size: [L.W, L.H], from: [L.W * (x + eye.x * 0.16 + (lite ? 0 : Math.sin(now * 0.21) * 0.035)), L.H * (L.md || L.sm ? 0.2 : 0.36) + eye.y * L.H * 0.06], floorY: L.floor, now: lite ? 3 : now, loud }); g.full()
  }
  playing(root, (t) => { bars = rngBars(t.seed, 300); list.paint(); dirty = true; again() }); player.subs.add(() => { sing(); if (power.lite) again() })
  root.addEventListener('keydown', (e) => {
    if (e.target.matches('input')) return; const page = Math.floor(box.clientHeight / list.h) - 1, d = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e6, End: 1e6 }[e.key]; if (d) { e.preventDefault(); cur = clamp(cur + d, 0, lib.items.length - 1); list.show(cur); return }
    if (e.key === 'Escape') { hot ? shut() : over(); return } if (e.target.closest('button')) return; if (e.key === ' ') { e.preventDefault(); player.toggle() } else if (e.key === 'Enter') play(cur); else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { if (e.key === '/') e.preventDefault(); ask.focus() }
  })
  await document.fonts.ready; await document.fonts.load("600 40px 'Saira Semi Condensed'"); await document.fonts.load("300 40px 'Saira Semi Condensed'"); apply(); layout(); new ResizeObserver(layout).observe(root); everyFrame(frame); box.focus({ preventScroll: true })
}
