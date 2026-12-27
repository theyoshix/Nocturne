// The game, as a picture for the Theater: a road through a city that's as tall as the music's loud, with the cover for a moon. Everybody on it is
// put together in one picture as fine as their own dots, and the graphics card lights that and draws the rest around it. What goes on is in engine.ts.
import { el, $ } from '../dom'
import { cover } from '../library'
import { HAND, HAPPY, HIGH, SEAT, mover, sheet, sitting, WIDE, type Sheet } from '../luna/sitting'
import { dressed, pal, who } from '../luna/who'
import { player } from '../player'
import { moves, store } from '../store'
import type { Scene, Stage } from '../theater'
import { ALL, cardless, covers, darkroom, free, lamp, mix, program, step, surface, token, type Rgb } from '../theater/gl'
import { fit, idol, IDOL, LIFT, SHUT, show, sings } from '../theater/idol'
import { engine, health, KINDS, need, type Foe, type Hero } from './engine'
import { heard, keep, load } from './save'
import { BLOB, BRIGHT, DARK, FOES, GLOW, GOO, GOO_LIGHT, LIGHT, LINE, MAW, METAL, MID, NOTE, raft, SHINE, spell, STEEL, WHITE, type Sprite } from './sprites'

/** How many dots high the picture is at least, where the road is, and how high above it the raft's deck is. */
const TALL = 432, ROAD = 74, DECK = 34, LAMPS = 8
/** What isn't lit by anything else because it's light itself has this much see-through in it. */
const OWN = 128

const DRAW = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform vec2 size; uniform float time, way, beat, bass, dim, hit, words, layer, ring, bands[8]; uniform vec2 home; uniform vec3 ca, cb, pale, base; uniform vec4 lamps[${LAMPS}]; uniform sampler2DArray art; uniform sampler2D crew; out vec4 frag;
float h1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float grain(vec2 p) { ivec2 q = ivec2(p) & 3; int m = q.x ^ q.y; return (float(((m & 1) << 3) | ((q.y & 1) << 2) | (m & 2) | ((q.y & 2) >> 1)) + .5) / 16.; }
vec3 steps(vec3 c, vec2 p) { float l = sqrt(max(c.r, max(c.g, c.b))); return l < .001 ? c : c * pow(floor(l * 18. + grain(p)) / 18. / l, 2.); }
vec3 undo(vec3 y) { vec3 a = 2.761 - 2.43 * y, b = .033 - .59 * y; return (sqrt(b * b + .56 * a * y) - b) / (2. * a); }
float loud(float k) { k = clamp(k, 0., 1.) * 7.; float i = floor(k); return mix(bands[int(i)], bands[int(min(7., i + 1.))], k - i); }
vec3 tint(float k) { return mix(ca, cb, k); }
vec3 glow(vec2 p, float reach) { vec3 c = vec3(0); for (int i = 0; i < ${LAMPS}; i++) if (lamps[i].z > 0.) { vec2 d = p - lamps[i].xy; c += (lamps[i].w > 1.5 ? pale : tint(lamps[i].w)) * lamps[i].z / (1. + dot(d, d) / (reach * reach)); } return c; }
void main() {
  vec2 p = floor(gl_FragCoord.xy); p.x -= floor(size.x * .5); float W = size.x * .5, H = size.y, road = ${ROAD}., still = 1. - dim * .7;
  // ---- the sky, with a few stars, and the cover for a moon
  float t = clamp((p.y - road) / (H - road), 0., 1.); vec3 c = base * (1.1 - .7 * t) + mix(cb, ca, .5 + .5 * p.x / W) * (.075 * (1. - t) * (1. - t) + .006) * (.6 + .8 * bass) * still;
  float star = h2(floor(p / 3.)); if (star > .9975 && t > .2) c += pale * .22 * (.4 + .6 * sin(time * (1. + star * 3.) + star * 900.)) * t;
  vec2 moon = vec2(floor(W * .3), H - 122.), m = p - moon; float R = min(98., H * .23), r = length(m);
  if (r < R) { vec2 uv = floor((m / R * .5 + .5) * 64. + .5) / 64.; vec3 a = pow(textureLod(art, vec3(uv.x, 1. - uv.y, layer), 1.5).rgb, vec3(2.2)); c = a * (.6 + .25 * bass) * (1. - .5 * dim) * (.72 + .28 * smoothstep(R, 0., length(m - vec2(-22, 24)))); if (r > R - 1.6) c = mix(ca, pale, .3) * .7; }
  else c += tint(.35) * .16 * exp(-(r - R) / 34.) * (.5 + .6 * bass + .5 * hit) * still;
  // ---- the city, three rows of it, going by. Each house is as high as its part of the sound
  for (float k = 0.; k < 3.; k++) {
    float x = p.x + way * (.12 + k * .16), w = 34. + k * 15., n = floor(x / w), f = x - n * w, s = h1(n + k * 57.), v = loud(fract(n * .13 + k * .3)), hi = floor((58. - k * 9. + s * (72. - k * 12.) + v * (74. - k * 16.)) / 6.) * 6., y = p.y - road;
    float gap = 2. + floor(s * 5.); if (f < gap || y > hi || y < 0.) { if (f > w * .5 && f < w * .5 + 1.5 && y > 0. && y < hi + 20. * s && s > .55) c = base * (1.6 - k * .35); continue; }
    vec3 wall = base * (1.7 - k * .5) + tint(fract(s * 7.)) * .018 * (2. - k) * still; c = wall;
    vec2 q = vec2(f - gap - 3., y - 5.), cell = floor(q / vec2(6, 8)), in_ = mod(q, vec2(6, 8)); float lit = h2(cell + n * 13. + k * 91.);
    if (q.x > 0. && f < w - 4. && y < hi - 5. && in_.x < 3. && in_.y < 4. && lit > .62) c += mix(tint(step(.8, lit)), pale, .2) * (.045 + .24 * v * step(y / hi, v + .25)) * (1. - k * .2) * still;
    if (y > hi - 2.) c = tint(fract(s * 7.)) * (.1 + .7 * v) * still;
  }
  // ---- the road
  if (p.y < road) {
    float d = (road - p.y) / road, z = 1. / (d + .16), x = (p.x) * z * .22 + way * .16; c = base * (.7 + .5 * d);
    c += tint(clamp(.5 + .5 * p.x / W, 0., 1.)) * (.05 + .1 * bass) * exp(-d * 5.) * still;
    if (p.y > road - 3.) c = tint(.5 + .5 * sin(floor((p.x + way) / 24.) * .8)) * (.25 + .7 * loud(abs(p.x) / W)) * still;
    if (abs(d - .52) < .035 && fract(x * .12) < .5) c += pale * .16;
    if (fract((p.x + way + d * 46.) / 58.) < .035 && d > .08) c *= .55;
  }
  c += glow(p, 26.) * .11;
  // What comes off the raft's engines.
  vec2 e = p - home; if (e.y < 0. && e.y > -${DECK + 6}.) c += ca * (.1 + .16 * bass) * smoothstep(150., 60., abs(e.x)) * (1. + e.y / ${DECK + 6}.);
  // The ring a drop sends out.
  if (ring < 1.2) { float d = length((p - home - vec2(0, 60)) * vec2(1, 1.6)), at = ring * W * 2.1; c += mix(ca, pale, .3) * smoothstep(16., 0., abs(d - at)) * .55 * (1. - ring / 1.2); }
  c = steps(c, p);
  // ---- everybody
  ivec2 i = ivec2(gl_FragCoord.x, size.y - gl_FragCoord.y); vec4 g = texelFetch(crew, i, 0);
  if (g.a > .75) {
    vec3 own = undo(pow(g.rgb, vec3(2.2)));
    #define SOLID(d) (texelFetch(crew, clamp(i + d, ivec2(0), ivec2(size) - 1), 0).a)
    vec2 n = vec2(0); for (int k = 0; k < 8; k++) { float a = float(k) * .7854; vec2 d = vec2(cos(a), sin(a)); n += d * (2. - SOLID(ivec2(round(d * 2.))) - SOLID(ivec2(round(d * 6.)))); }
    vec3 N = normalize(vec3(n.x, -n.y, 1.7)), light = vec3(.62 - .16 * dim) + pale * .22 * (.5 + .5 * N.y) + tint(.35) * (.3 + .3 * bass) * max(0., dot(N, normalize(vec3(moon - p, 70.))));
    for (int k = 0; k < ${LAMPS}; k++) if (lamps[k].z > 0.) { vec2 d = lamps[k].xy - p; light += (lamps[k].w > 1.5 ? pale : tint(lamps[k].w)) * lamps[k].z * 1.5 * max(0., dot(N, normalize(vec3(d, 46.)))) / (1. + dot(d, d) / 5200.); }
    float rim = max(1. - SOLID(ivec2(0, -1)), 1. - SOLID(ivec2(1, 0))), l = max(light.r, max(light.g, light.b)); light *= floor(l * 12. + grain(p)) / 12. / max(l, .001);
    c = own * light + rim * tint(.35) * (.08 + .2 * bass) * still;
  } else if (g.a > .25) c = pow(g.rgb, vec3(2.2)) * (1.15 + .5 * beat);
  frag = vec4(max(vec3(0), c) * (1. - .45 * words), 1);
}`

export function game(box: HTMLElement, { wake, lost, elsewhere }: Stage): Scene {
  box.classList.add('s-dots', 's-game')
  const [cv, gl, hdr] = surface(box, lost, wake), room = darkroom(gl), draw = program(gl, ALL, DRAW), bare = gl.createVertexArray(), art = covers(gl, 256, wake), tex = gl.createTexture(), save = load(), g = engine(save)
  const hud = el`<div class="gm"><div class="team"></div><div class="foe" hidden><b>Feedback</b><i><u></u></i></div><output class="say"></output><span class="deep"></span></div>`, team = $('.team', hud), bossBox = $('.foe', hud), says = $('.say', hud), deep = $('.deep', hud)
  box.append(hud)
  let gone = false, W = 1, H = 1, dot = 1, layer = 0, way = 0, bass = 0, pop = 9, was = 0, saved = 0, shown = 0, said = '', line: string[] = [], paint = new Uint32Array(1), bytes = new Uint8Array(paint.buffer), pair: [Rgb, Rgb] = [token('stage-lit'), token('vis-low')], white = token('stage-text'), base = token('stage')
  let deck: Sprite | null = null, seat = false
  /** What every number is right now, for what glows, and for somebody who's just been hit. */
  const ink = new Uint32Array(16), hot = new Uint32Array(16), lit = new Uint32Array(16)
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)

  // ---- who's here. Lunaris stands and sings, and anybody else sits on the amp
  const sit = { src: '', put: null as Sheet | null, move: mover(), id: '', name: '', here: false }, star = { put: null as Awaited<ReturnType<typeof idol>> | null, does: show(), here: false }
  let wear = ''
  const cast = () => {
    const all = [who, pal()].filter((m) => !!m), stands = all.some((m) => sings(m.id)) && !elsewhere?.(who.id !== ''), other = all.find((m) => !sings(m.id) && m.small)
    if (stands && !wear) { wear = store.prefs.stageFit === 'auto' ? fit(box.closest('.hall') ? 'hall' : 'pane') : store.prefs.stageFit; idol(wear as Parameters<typeof idol>[0]).then((s) => { if (!gone) { star.put = s; wake() } }, () => {}) }
    star.here = stands && !!star.put; sit.here = !!other && !elsewhere?.(other !== who)
    if (other) {
      const src = dressed(other, other.id ? 'socks' : 'boots').small!
      sit.id = other.id; sit.name = other.name
      if (src !== sit.src) { sit.src = src; sit.put = null; sheet(src).then((s) => { if (!gone && sit.src === src) { sit.put = s; wake() } }, () => {}) }
    }
    const x = -Math.round(W * 0.27), l: Pick<Hero, 'id' | 'name' | 'sings' | 'x' | 'y'>[] = []
    if (star.here) l.push({ id: '', name: 'Lunaris', sings: true, x: x + (sit.here ? 48 : 0), y: DECK })
    if (sit.here) l.push({ id: sit.id, name: sit.name, sings: false, x: x - 62, y: DECK + 62 })
    if (!deck || seat !== sit.here) deck = raft((seat = sit.here))
    g.wide = W / 2; g.team(l)
    return x
  }

  // ---- the picture they're all in
  const dab = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < W && y < H) paint[y * W + x] = c }
  /** x and y are its left and top, in dots of the picture. `fade` thins it out. */
  const blit = (s: Sprite, x: number, y: number, inks = ink, fade = 0) => {
    x = Math.round(x); y = Math.round(y)
    for (let j = Math.max(0, -y); j < Math.min(s.h, H - y); j++) for (let i = Math.max(0, -x); i < Math.min(s.w, W - x); i++) {
      const d = s.dots[j * s.w + i]
      if (!d || (fade && ((i * 7 + j * 13 + ((i * j) % 5)) % 16) / 16 < fade)) continue
      paint[(y + j) * W + x + i] = inks[d]
    }
  }
  const lay = (b: Uint8Array, w: number, h: number, x: number, y: number, flash: boolean) => {
    const from = new Uint32Array(b.buffer, b.byteOffset, w * h)
    for (let j = Math.max(0, -y); j < Math.min(h, H - y); j++) for (let i = Math.max(0, -x); i < Math.min(w, W - x); i++) { const d = from[j * w + i]; if (d >>> 24 > 127) paint[(y + j) * W + x + i] = flash && (i + j) % 3 === 0 ? ink[WHITE] : d }
  }
  const top = (y: number) => H - ROAD - y, mid = (x: number) => Math.floor(W / 2) + x
  const tall = (f: Foe) => KINDS[f.kind].up + (f.kind === 'boss' ? 0 : Math.sin(f.hop * Math.PI) * (f.kind === 'hum' ? 6 : f.kind === 'clip' ? 5 : 16))

  const colors = () => {
    const p = player.track?.album.palette, a = p?.[0] ? lamp(p) : token('stage-lit'), b = p?.[1] ? lamp([p[1]]) : token('vis-low'); pair = [a, b.map((v, i) => v * 0.8 + a[i] * 0.1) as Rgb]
    white = token('stage-text'); base = token('stage').map((v, i) => v * 0.35 + white[i] * 0.004) as Rgb
    // Those on the road are the opposite of the cover, so they stand out whatever's on.
    const over = pair[1].map((v) => Math.max(...pair[1]) + Math.min(...pair[1]) - v), most = Math.max(...over), bad = over.map((v) => (v / most) ** 1.6 * 0.8) as Rgb, night = token('stage'), pack = (c: ArrayLike<number>, a = 255) => ((a << 24) | (Math.round(255 * Math.min(1, c[2]) ** (1 / 2.2)) << 16) | (Math.round(255 * Math.min(1, c[1]) ** (1 / 2.2)) << 8) | Math.round(255 * Math.min(1, c[0]) ** (1 / 2.2))) >>> 0
    const between = (x: Rgb, y: Rgb, k: number) => x.map((v, i) => mix(v, y[i], k)) as Rgb, foe = bad
    for (const [i, c] of [[LINE, between(night, bad, 0.015)], [DARK, between(night, foe, 0.16)], [MID, between(night, foe, 0.5)], [LIGHT, foe], [SHINE, between(foe, white, 0.5)], [WHITE, white], [MAW, between(night, bad, 0.06)], [METAL, between(night, white, 0.05)], [STEEL, between(night, white, 0.16)], [BRIGHT, between(night, white, 0.42)], [GOO, token('accent')], [GOO_LIGHT, between(token('accent'), white, 0.7)]] as [number, Rgb][]) ink[i] = pack(c)
    ink[GLOW] = pack(between(pair[0], white, 0.25), OWN); hot.set(ink); lit.set(ink); lit[DARK] = ink[LIGHT]; lit[MID] = lit[LIGHT] = ink[SHINE]; lit[METAL] = ink[STEEL]; lit[STEEL] = ink[BRIGHT]; hot[GOO] = pack(token('accent'), OWN); hot[GOO_LIGHT] = pack(between(token('accent'), white, 0.7), OWN); hot[WHITE] = pack(white, OWN)
  }
  const size = () => {
    const w = Math.max(8, box.clientWidth), h = Math.max(8, box.clientHeight), px = devicePixelRatio
    dot = Math.max(1, Math.floor((h * px) / TALL)); W = Math.ceil((w * px) / dot); H = Math.ceil((h * px) / dot)
    if (cv.width !== W || cv.height !== H || paint.length !== W * H) { cv.width = W; cv.height = H; paint = new Uint32Array(W * H); bytes = new Uint8Array(paint.buffer) }
    Object.assign(cv.style, { width: `${(W * dot) / px}px`, height: `${(H * dot) / px}px` })
  }
  /** What's said about them, in letters anybody can read. */
  const tell = (t: number) => {
    if (g.news.length) line.push(...g.news.splice(0))
    if (line.length && t > shown) { said = line.shift()!; shown = t + 2200; says.textContent = said; says.classList.remove('on'); void says.offsetWidth; says.classList.add('on') }
    if (t < saved) return
    saved = t + 250
    const now = g.heroes.map((h) => `${h.id}|${h.name}|${h.me.lv}`).join()
    if (team.dataset.now !== now) { team.dataset.now = now; team.replaceChildren(...g.heroes.map((h) => { const b = el`<div><b></b><span></span><i class="hp"><u></u></i><i class="xp"><u></u></i></div>`; $('b', b).textContent = h.name; $('span', b).textContent = `Level ${h.me.lv}`; return b })) }
    for (const [i, h] of g.heroes.entries()) { const [hp, xp] = team.children[i].querySelectorAll('u'); hp.style.width = `${(100 * Math.max(0, h.hp)) / health(h.me.lv)}%`; xp.style.width = `${(100 * h.me.xp) / need(h.me.lv)}%` }
    const boss = g.boss; bossBox.hidden = !boss; if (boss) $('u', bossBox).style.width = `${(100 * Math.max(0, boss.hp)) / boss.max}%`
    deep.textContent = `Depth ${save.depth} · ${save.kills} beaten`
  }
  /** What they learned from everything that was played while nobody was watching: half of what being here would have been worth. */
  const back = () => { const secs = heard() - save.heard; if (secs < 60 || !g.heroes.length) return; const was = g.heroes[0].me.lv, foes = secs / 3; g.learn(foes * 1.6 * 1.17 ** (save.depth - 1)); g.news = [`${Math.round(secs / 60)} min of music: ${g.heroes[0].me.lv > was ? `level ${was} to ${g.heroes[0].me.lv}` : 'more experience'}`]; keep() }
  let met = false, kept = 0

  cv.onclick = (e) => { g.zap((e.offsetX * devicePixelRatio) / dot - Math.floor(W / 2)); wake() }
  return {
    every: cardless(gl) ? 0.1 : 0,
    draw(m, dt) {
      const go = moves(), t = performance.now(), on = player.on, x = cast()
      if (!met && g.heroes.length && (star.here || !sings(who.id))) { met = true; back() }
      bass = mix(bass, m.bass, step(dt, 14)); pop = m.hit > was + 0.35 && go && pop > 3 ? 0 : Math.min(9, pop + dt); was = m.hit
      if (on) way = (way + dt * (26 + 60 * m.loud) * (g.boss ? 0.25 : 1)) % 1e6
      g.step(dt, { beat: m.struck, pace: m.pace, loud: m.loud, bands: m.bands, dim: m.dim, hit: m.hit, on })
      if (t > kept + 15000) { if (kept) keep(); kept = t }
      tell(t)

      paint.fill(0)
      const lights: number[] = [], shine = (lx: number, ly: number, k: number, hue: number) => { if (lights.length < LAMPS * 4) lights.push(lx, ROAD + ly, k, hue) }, bob = go ? Math.round(Math.sin(m.time * 1.3) * 2) : 0, frame = go ? Math.floor(m.time * 7) : 0, out = g.down > 0
      for (const b of g.bolts) shine(b.x, b.y, 2.6 * (1 - b.age / 0.3) * (1 - 0.5 * m.calm), 2)
      for (const b of g.shots) shine(b.x, b.y, 0.55, b.kind === 'note' ? 0 : 1)
      // Whoever's furthest off is drawn first.
      for (const f of [...g.foes].sort((a, b) => b.x - a.x)) {
        const l = FOES[f.kind], s = l[(f.kind === 'clip' ? (f.bit < 0.4 ? Math.floor(f.bit * 10) : f.hop < 1 ? 1 : 0) : f.kind === 'boss' ? Math.floor(m.beat * 2.9) : (frame >> 1) + f.id) % 4], lunge = f.bit < 0.24 ? -Math.sin((f.bit / 0.24) * Math.PI) * 26 : 0, back = f.hurt < 0.12 ? 5 : 0
        blit(s, mid(f.x) - s.w / 2 + lunge + back, top(tall(f)) - s.h + (f.gone > 0 ? f.gone * 30 : 0), f.hurt < 0.09 && m.calm < 0.5 ? lit : ink, f.gone > 0 ? f.gone * 2 : 0)
        if (f.gone < 0 && f.hp < f.max && f.kind !== 'boss') { const w = 34, y = top(tall(f)) - s.h - 5; for (let i = -1; i <= w; i++) for (let j = -1; j < 4; j++) dab(Math.round(mid(f.x) - w / 2 + i), Math.round(y + j), j < 0 || j > 2 || i < 0 || i === w ? ink[LINE] : i < (w * f.hp) / f.max ? ink[LIGHT] : ink[METAL]) }
      }
      if (deck) blit(deck, mid(x) - deck.w / 2, top(DECK + 62 + bob))
      if (sit.here && sit.put) {
        const h = g.heroes.find((o) => !o.sings), l = sitting(m.time, true, star.here)
        if (h && h.acted < 0.35) l.nod = 2; if (out) l.legs = 5; if (h && pop < 3) l.head = HAPPY
        sit.move(l, t, sit.put, go)
        lay(sit.put(l), sit.put.wide, HIGH, mid(x - 62) - HAND / 2 - sit.put.wide + WIDE, top(DECK + 62 + bob) - SEAT, !!h && h.hurt < 0.07)
      }
      if (star.here && star.put) {
        const h = g.heroes.find((o) => o.sings), { hop, ...s } = star.does.at(m, dt, t, go, pop)
        if (h && h.cast < 0.45) s.arm = LIFT
        if (out) { s.eyes = SHUT; s.bend = 6; s.arm = 2 }
        lay(star.put(s), IDOL.wide, IDOL.high, mid(h ? h.x : x) - IDOL.mid, top(DECK + bob + hop) - IDOL.feet, !!h && h.hurt < 0.07)
      }
      for (const b of g.shots) {
        const f = g.foes.find((o) => o.id === b.foe), tx = f ? f.x : b.x + 40, ty = f ? KINDS[f.kind].up + KINDS[f.kind].tall / 2 : 30, k = b.at
        b.x = mix(b.fx, tx, k); b.y = mix(b.fy, ty, k) + Math.sin(k * Math.PI) * (b.kind === 'note' ? 14 : 90)
        const s = b.kind === 'note' ? NOTE : BLOB; blit(s, mid(b.x) - s.w / 2, top(b.y) - s.h / 2, hot)
      }
      for (const b of g.bolts) {
        // It comes down in jerks, and thinner towards the end.
        const wide = b.age < 0.12 ? 2 : 1; let bx = b.x + (((b.seed * 7) % 1) - 0.5) * 90
        for (let y = H - ROAD, n = 0; y > b.y; y -= 12, n++) { const k = (y - b.y) / (H - ROAD), to = mix(b.x, bx, Math.min(1, k + 0.4)) + Math.sin(b.seed * 9 + n * 2.7) * 26 * Math.min(1, k * 3); for (let i = 0; i < 12; i++) { const c = Math.round(mid(mix(bx, to, i / 12))); for (let w = -wide - 1; w <= wide + 1; w++) dab(c + w, Math.round(top(y - i)), Math.abs(w) > wide ? hot[GLOW] : hot[WHITE]) } bx = to }
      }
      for (const b of g.bits) { const c = b.shade === 0 ? hot[GLOW] : b.shade === 1 ? ink[LIGHT] : hot[WHITE], bx = Math.round(mid(b.x)), by = Math.round(top(b.y)); for (let i = 0; i < 4; i++) dab(bx + (i & 1), by - (i >> 1), c) }
      for (const a of g.tags) { const z = a.big ? 3 : 2, wide = a.say.length * 6 * z; if (a.age > 0.7 && Math.floor(a.age * 20) % 2) continue; const ax = Math.round(mid(a.x) - wide / 2), ay = Math.round(top(a.y + 26 * Math.sqrt(a.age)) - 7 * z); spell(a.say, z, (i, j, edge) => dab(ax + i, ay + j, edge ? ink[LINE] : a.big ? hot[GLOW] : a.ours ? ink[SHINE] : hot[WHITE])) }

      const peak = hdr.open()
      room.open(W, H); gl.bindVertexArray(bare); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
      art.bind(0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
      while (lights.length < LAMPS * 4) lights.push(0)
      draw.use().int('art', 0).int('crew', 1).num('size', W, H).num('time', m.time % 1000).num('way', way).num('beat', m.beat * (1 - 0.7 * m.calm)).num('bass', bass).num('dim', m.dim).num('hit', m.hit).num('words', m.words).num('layer', layer).num('ring', g.ring).num('home', x, ROAD + DECK + bob - 28)
        .list('bands', 1, m.bands).num('ca', ...pair[0]).num('cb', ...pair[1]).num('pale', ...white).num('base', ...base).list('lamps', 4, lights)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      room.develop(0.3, peak); hdr.show()
    },
    fresh(what) {
      if (what === 'size') size()
      const k = player.track
      layer = k ? art.layer(cover(k.album, 640), k.album.palette[0]) : art.layer('', 'transparent')
      colors()
    },
    off() { gone = true; keep(); art.off(); hdr.off(); hud.remove(); free(cv, gl) },
  }
}
