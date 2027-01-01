// On stage: a small venue in pixel art. Lunaris sings in front of a wall of lights with the cover on it, or whoever's here sits there on an amp, and the
// crowd moves to the beat. The whole picture is drawn in her own dots and then enlarged, so nothing in it is finer than she is. The lamps
// follow the music: one for every step from the lowest sounds to the highest. Before a drop they all turn to her.
import { cover } from '../library'
import { mover, CALM, FOLD, HAND, HAPPY, HIGH, poked, SEAT, sheet, sitting, WIDE, type Look, type Sheet } from '../luna/sitting'
import { dressed, pal, who, worn } from '../luna/who'
import { player } from '../player'
import { moves, store } from '../store'
import { ALL, cardless, covers, darkroom, free, lamp, mix, program, step, surface, token, type Rgb } from './gl'
import { fit, idol, IDOL, show, sings } from './idol'
import type { Scene, Stage } from './index'

/** How many dots high the picture is at least, and with somebody standing in it, where they stand, how much there has to be for that, where the
 *  top of the amp is, and how long confetti takes to come down. */
const TALL = 280, TALLER = 340, FEET = 78, ROOM = 322, AMP = 146, FALL = 9

const DRAW = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform vec2 size; uniform float time, sway, swing, jump, beat, bass, dim, hit, pop, words, wide, mid, layer, bands[8]; uniform vec2 amp; uniform vec3 ca, cb, pale, base; uniform vec4 seats[2]; uniform sampler2DArray art; uniform sampler2D one, two; out vec4 frag;
float h1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float box(vec2 p, vec2 a, vec2 b) { return step(a.x, p.x) * step(p.x, b.x) * step(a.y, p.y) * step(p.y, b.y); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a, q = p - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
// Every other dot's already on the next step, as in hand-drawn light.
float grain(vec2 p) { ivec2 q = ivec2(p) & 3; int m = q.x ^ q.y; return (float(((m & 1) << 3) | ((q.y & 1) << 2) | (m & 2) | ((q.y & 2) >> 1)) + .5) / 16.; }
vec3 steps(vec3 c, vec2 p) { float l = sqrt(max(c.r, max(c.g, c.b))); return l < .001 ? c : c * pow(floor(l * 14. + grain(p)) / 14. / l, 2.); }
vec3 undo(vec3 y) { vec3 a = 2.761 - 2.43 * y, b = .033 - .59 * y; return (sqrt(b * b + .56 * a * y) - b) / (2. * a); }
float loud(float k) { k = clamp(k, 0., 1.) * 7.; float i = floor(k); return mix(bands[int(i)], bands[int(min(7., i + 1.))], k - i); }
vec3 tint(float k) { return mix(ca, cb, k); }

// Somebody in the crowd: x is them, y a light they hold up, z what it's tinted with. Further back they're smaller, higher and darker.
vec3 crowd(vec2 p, float row) {
  float w = 15. + row * 5., r = 5. + row * 1.6, id0 = floor(p.x / w); vec3 o = vec3(0);
  for (float k = -1.; k < 2.; k++) {
    float id = id0 + k, a = h1(id + row * 91.), b = h1(id * 1.7 + row * 37.), up = floor(jump * (2. + 5. * a) + .5);
    vec2 c = vec2((id + .5 + (a - .5) * .5) * w, 52. - row * 17. + (b - .5) * 9. + up);
    float body = step(length((p - c) * vec2(1, .92)), r) + step(length((p - c + vec2(0, r * 2.4)) * vec2(.62, 1)), r * 1.25) * step(p.y, c.y) + step(abs(p.x - c.x), r * 1.9) * step(p.y, c.y - r * 2.3);
    // Now and then there's somebody with ears.
    if (b > .78) body += step(abs(abs(p.x - c.x) - r * .62) + (p.y - c.y - r * .5) * .55, r * .42) * step(c.y, p.y);
    if (a > .5) {
      float lean = swing * (.75 + .3 * b) + (b - .5) * .4; vec2 s = c + vec2((b > .5 ? 1. : -1.) * r * 1.2, -r * 1.2), e = s + vec2(sin(lean), cos(lean)) * (r * 3.), t = e + vec2(sin(lean * 1.5), cos(lean * 1.5)) * (6. + row * 2.);
      body += step(seg(p, s, e), 1.1 + row * .5);
      if (a > .62) { float d = seg(p, e, t); o.y = max(o.y, step(d, .9 + row * .3) + .3 * exp(-d * .5)); o.z = b; }
    }
    o.x = max(o.x, min(1., body));
  }
  return o;
}
vec3 cabinet(vec2 q, vec2 half_, float seed, out float on) {
  on = box(q, -half_, half_); if (on < .5) return vec3(0);
  float edge = min(half_.x - abs(q.x), half_.y - abs(q.y)); vec3 c = base * (edge < 2. ? 2.6 : 1.2);
  float R = half_.x * .74 + floor(bass * 2.5), d = length(q); c += base * (d < R ? .6 + 1.4 * smoothstep(0., R, d) : 0.) + base * 3.2 * step(abs(d - R), .8) + base * 1.6 * step(d, R * .3) * (1. + bass);
  return c + tint(seed) * .16 * step(abs(d - R + 2.), 1.) * bass;
}
// What each lamp throws on whoever's in its beam, and where from.
vec3 lit[8]; vec2 from[8];
// Where their picture is: its left edge, its top, and how large it is.
void sitter(inout vec3 c, vec2 p, vec4 seat, sampler2D pic, vec3 back, float key) {
  if (seat.z <= 0.) return;
  vec2 q = vec2(p.x - seat.x, seat.y - p.y);
  if (q.x < 0. || q.y < 0. || q.x >= seat.z || q.y >= seat.w) return;
  ivec2 i = ivec2(q); vec4 g = texelFetch(pic, i, 0); if (g.a < .5) return;
  #define SOLID(d) (all(greaterThanEqual(i + d, ivec2(0))) && i.x + d.x < int(seat.z) && i.y + d.y < int(seat.w) ? texelFetch(pic, i + d, 0).a : 0.)
  vec3 own = undo(pow(g.rgb, vec3(2.2))); float side = q.x < seat.z * .5 ? 0. : 1., rim = max(1. - SOLID(ivec2(0, -1)), max(1. - SOLID(ivec2(-1, 0)), 1. - SOLID(ivec2(1, 0))));
  // They're flat pictures, so they're taken to be round: a dot faces the way there's less of them. That goes for any mascot in any pose.
  vec2 n = vec2(0); for (int k = 0; k < 8; k++) { float a = float(k) * .7854; vec2 d = vec2(cos(a), sin(a)); n += d * (3. - SOLID(ivec2(round(d * 2.))) - SOLID(ivec2(round(d * 5.))) - SOLID(ivec2(round(d * 9.)))); }
  vec3 N = normalize(vec3(n.x, -n.y, 2.4)); float up = .5 + .5 * N.y;
  // The lamp above her never goes out. The others light up the side that's turned to them as they sweep by, and the floor shines back a little.
  vec3 light = vec3(.5 - .2 * dim) + pale * key * (.2 + .44 * up) + (tint(side) * .3 * bass + back * .5) * (1.15 - up);
  for (int k = 0; k < 8; k++) light += lit[k] * max(0., dot(N, normalize(vec3(from[k] - p, 90.))));
  float l = max(light.r, max(light.g, light.b)); light *= floor(l * 12. + grain(p)) / 12. / max(l, .001);
  c = own * light + rim * (own * 1.1 + .035) * (tint(side) * (.3 + .9 * loud(side)) + back * .4);
}
void main() {
  vec2 p = floor(gl_FragCoord.xy); p.x -= floor(size.x * .5); float W = size.x * .5, H = size.y, still = 1. - dim * .85, up = 1. + hit * .6; vec3 c = base * (.35 + .25 * p.y / H);

  // ---- the wall: the cover in lamps, four dots each, and every column's as bright as its part of the sound
  float ww = min(W * .72, (H - 146.) * 1.25), wy = 114., wh = H - 30.; vec3 back = vec3(0);
  if (abs(p.x) < ww + 3. && p.y > wy - 3. && p.y < wh + 3.) {
    c = base * 1.4;
    if (abs(p.x) < ww && p.y >= wy && p.y < wh) {
      vec2 cell = floor(vec2(p.x + 512., p.y - wy) / 4.), f = mod(vec2(p.x + 512., p.y - wy), 4.), at = vec2((cell.x * 4. + 2. - 512.) / ww, (cell.y * 4. + 2.) / (wh - wy));
      float asp = (wh - wy) / (2. * ww); vec3 a = pow(textureLod(art, vec3(at.x * .5 + .5, .5 - (at.y - .5) * asp, layer), 2.5).rgb, vec3(2.2));
      float l = loud(abs(at.x)), fill = smoothstep(l + .06, l - .04, at.y * 1.15), lamp_ = step(f.x, 2.5) * step(f.y, 2.5);
      // Darker right behind her, so she stands out.
      float veil = 1. - .72 * exp(-dot((p - vec2(mid, 200)) / vec2(62. + wide * .3, 74), (p - vec2(mid, 200)) / vec2(62. + wide * .3, 74)));
      c = (a * (.5 + .75 * fill) + tint(.5 + at.x * .5) * fill * (.05 + .16 * at.y)) * (.35 + .65 * lamp_) * veil * still * up;
    }
  }

  // ---- the floor, and the edge of the stage
  if (p.y < 112.) {
    float far = (p.y - 72.) / 40., x = p.x / (1.5 - .5 * far); c = base * (1.5 + .5 * step(.93, fract(x / 22.))) + base * step(abs(mod(p.y, 9.) - 4.), .5) * .3;
    c += (tint(clamp(x / W * .5 + .5, 0., 1.)) * .05 * (.4 + loud(abs(x) / W)) * still + ca * .03 * hit) * far;
  }
  // Speakers, if there's room for them.
  float on, sx = min(W - 40., ww + 46.);
  if (W > 190.) for (float k = 0.; k < 3.; k++) { vec3 s = cabinet(vec2(abs(p.x) - sx, p.y - (114. + k * 58.)), vec2(33, k > 1. ? 20 : 28), step(0., p.x), on); if (on > .5) c = s; }

  // ---- the lamps, and what they light up of the air
  vec3 air = vec3(0); float bar = H - 14.;
  if (abs(p.y - bar) < 5.) { float q = abs(p.y - bar), z = abs(mod(p.x + p.y, 12.) - 6.); if (q > 3. || z < 1.) c = base * 3.4; }
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + .5) / 4. - 1., s = sign(k), l = bands[i]; vec2 o = vec2(floor(k * min(W * .94, 330.)), bar - 7.), d = p - o;
    float a = -k * .55 + sin(sway + float(i) * .8) * .5 + s * hit * .35, to = atan(mid - o.x, o.y - 190.); a = mix(a, to, smoothstep(.1, .8, dim));
    vec2 dir = vec2(sin(a), -cos(a)); float along = dot(d, dir), across = abs(d.x * dir.y - d.y * dir.x), w = 2.5 + along * .085;
    float v = smoothstep(w, w * .35, across) * step(0., along) * exp(-along / 210.) * (.1 + .9 * l) * (.55 + .45 * hit) * mix(1., .55, dim);
    air += tint(.5 + .5 * sin(float(i) * 2.1)) * v;
    // Somebody in the beam is lit a bit beyond its edge, or it'd cut them in two.
    from[i] = o; lit[i] = tint(.5 + .5 * sin(float(i) * 2.1)) * smoothstep(w * 1.5, w * .4, across) * step(0., along) * (.3 + 2.4 * l) * (.8 + .8 * hit) * mix(1., .5, dim);
    if (box(p, o - vec2(5, 3), o + vec2(5, 5)) > .5) c = base * 4.;
    if (length(d + vec2(0, 2)) < 3.5) c = mix(tint(.5 + .5 * sin(float(i) * 2.1)), pale, .45) * (.4 + 2.6 * l) * mix(1., .5, dim);
  }
  // Hers comes straight down and never goes out.
  vec2 kd = p - vec2(mid, bar); float kw = 12. - kd.y * (.2 + wide * .0012), key = smoothstep(kw, kw * .55, abs(kd.x)) * step(kd.y, 0.);
  air += pale * key * (.045 + .05 * dim + .02 * beat) * smoothstep(-(bar - 84.), -20., kd.y + 60.);
  c += air * .55 * (1. - .4 * words);
  // Pools of light on the floor.
  if (p.y < 112. && p.y > 72.) c += pale * smoothstep(1., .3, length((p - vec2(mid, 88)) / vec2(wide * .5 + 34., 16))) * .07;
  // And the shade under whoever's standing.
  for (int i = 0; i < 2; i++) if (seats[i].w > ${HIGH}.) c *= 1. - .6 * smoothstep(1., .5, length((p - vec2(seats[i].x + ${IDOL.mid + 9}., ${FEET + 2})) / vec2(34, 6)));

  // ---- the amp
  vec2 half_ = vec2(amp.y * .5, 31.), q = p - vec2(amp.x, ${AMP}. - 31.);
  if (abs(q.x) <= half_.x && abs(q.y) <= half_.y) {
    float edge = min(half_.x - abs(q.x), half_.y - abs(q.y)), panel = step(14., q.y), knob = abs(mod(q.x + 6., 12.) - 6.);
    c = base * (2.4 + .5 * h2(p));
    if (edge > 3.) c = panel > .5 ? base * 4.6 : base * (1.5 + 1.1 * mod(p.x + p.y, 2.));
    if (panel > .5 && edge > 3.) { if (length(vec2(knob, q.y - 21.)) < 2.6) c = base * 9.; if (knob < .6 && q.y > 21. && q.y < 24.) c = pale * .5; }
    if (abs(q.y - 13.) < 1.) c = ca * (.35 + .9 * bass);
    if (edge < 6. && abs(abs(q.x) - half_.x) < 6. && abs(abs(q.y) - half_.y) < 6.) c = base * 6.;
    // What's coming out of it, from low to high.
    float n = floor((q.x + half_.x - 10.) / 6.), m = floor((half_.x * 2. - 20.) / 6.), lv = loud(n / max(1., m - 1.)), y_ = floor((q.y + 25.) / 4.);
    if (n >= 0. && n < m && y_ >= 0. && y_ < 8. && mod(q.x + half_.x - 10., 6.) < 4. && mod(q.y + 25., 4.) < 2.) c = tint(n / m) * (y_ < lv * 8. ? .35 + .5 * lv : .02);
    c *= .75 + .4 * max(key, step(1., abs(amp.x)) * .4);
  }
  back = tint(.5) * .4;
  c = steps(c, p);
  vec3 room = c;
  sitter(c, p, seats[1], two, back, key); sitter(c, p, seats[0], one, back, key);
  // Some of the haze is in front of them.
  if (c != room) c += air * .3 * (1. - .4 * words);

  // ---- confetti, after a drop
  if (pop < ${FALL}.) for (float k = 0.; k < 3.; k++) {
    float wd = 13. + k * 5., x = p.x + sin(time * 1.6 + k * 2. + p.y * .02) * 5., col = floor(x / wd), v = 34. + 22. * h1(col + k * 40.) + k * 10., y = p.y + pop * v, row = floor(y / 34.), id = h2(vec2(col, row) + k * 9.);
    vec2 at = vec2((col + .2 + .6 * id) * wd, (row + .2 + .6 * h1(id * 99.)) * 34.), d = abs(vec2(x, y) - at); float turn = abs(sin(time * (2. + 2. * id) + id * 9.));
    if (id > .3 && at.y > H && at.y < H + 190. && d.x < .6 + 1.6 * turn && d.y < 1.6) c = mix(tint(step(.5, fract(id * 7.))), pale, .25 + .35 * step(.8, id)) * (.35 + .5 * turn);
  }

  // ---- the edge of the stage, and everybody in front of it
  if (p.y < 74.) {
    c = base * (p.y > 70. ? 3. : .7);
    if (p.y > 62. && p.y < 68.) { float n = floor(p.x / 7.); c = mod(p.x, 7.) < 5. ? tint(.5 + .5 * sin(n * .35 - sway * 1.5)) * (.1 + .75 * loud(abs(p.x) / W)) * still : base * .4; }
  }
  for (float r = 0.; r < 3.; r++) {
    vec3 m = crowd(p, r);
    if (m.x > .5) { float edge = 1. - crowd(p + vec2(0, 1), r).x; float soft = 1. - .5 * (crowd(p + vec2(0, 2), r).x + crowd(p + vec2(0, 4), r).x); c = base * (1.1 - r * .4) + (edge + soft * .35) * tint(clamp(p.x / W * .5 + .5, 0., 1.)) * (.03 + .16 * loud(abs(p.x) / W)) * (1. - r * .28) * still; }
    c += mix(tint(m.z), pale, step(1., m.y) * .3) * m.y * (.45 + .45 * beat * (1. - .5 * r / 2.)) * mix(1., .6, dim);
  }
  frag = vec4(max(vec3(0), c) * (1. - .45 * words), 1);
}`

export function stage(box: HTMLElement, { wake, lost, elsewhere }: Stage): Scene {
  box.classList.add('s-dots')
  const [cv, gl, hdr] = surface(box, lost, wake), room = darkroom(gl), draw = program(gl, ALL, DRAW), bare = gl.createVertexArray(), art = covers(gl, 256, wake)
  let gone = false, W = 1, H = 1, dot = 1, layer = 0, sway = 0, swing = 0, count = 0, jump = 0, bass = 0, pop = FALL, was = 0, pair: [Rgb, Rgb] = [token('stage-lit'), token('vis-low')], white = token('stage-text'), base = token('stage')
  /** Lunaris is in her boots for it, unless you've picked something else, and the umbrella stays closed. A mascot wears what it does indoors. */
  const outfit = (id: string) => (store.prefs.outfit === 'auto' && (id || store.prefs.clothes !== 'pajamas') ? (id ? 'socks' : 'boots') : worn())
  /** Picked once she's needed, so nothing's picked that nobody sees. */
  let wear: ReturnType<typeof fit> | null = null
  const guests = [() => who, () => pal()].map((now, i) => {
    const tex = gl.createTexture()
    const g = { src: null as string | null, put: null as Sheet | null, had: '', move: mover(), tucked: false, glad: 0, face: HAPPY, poke: poked(), look,
      /** Lunaris on her feet: what she does, who puts her together, in which outfit, and how high off the floor she is. */
      star: show(), stand: null as Awaited<ReturnType<typeof idol>> | null, worn: '', hop: 0, up: () => !!g.stand && sings(now()?.id) && H >= ROOM,
      paint(w: number, h: number, d: Uint8Array) { g.bind(); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d) }, bind() { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, tex) },
      pose(l: Look) { const say = Object.values(l).join(); if (!g.put || say === g.had) return; g.had = say; g.paint(g.put.wide, HIGH, g.put(l)) } }
    g.bind(); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
    function look() {
      const m = now(), src = m && dressed(m, outfit(m.id)).small, name = sings(m?.id) ? (store.prefs.stageFit === 'auto' ? (wear ??= fit(box.closest('.hall') ? 'hall' : 'pane')) : (store.prefs.stageFit as ReturnType<typeof fit>)) : ''
      if (name !== g.worn) {
        g.worn = name
        if (!name) { g.stand = null; g.had = ''; size() } else idol(name).then((s) => { if (gone || g.worn !== name) return; g.stand = s; g.had = ''; size(); wake() }, () => {})
      }
      if (src === g.src) return
      g.src = src
      if (!src) { g.put = null; return }
      // Until the new clothes are here, the old ones stay on.
      sheet(src).then((s) => { if (gone || g.src !== src) return; g.put = s; g.had = ''; g.pose({ ...CALM, down: true }); wake() }, () => {})
    }
    return g
  })
  const here = () => guests.map((g, i) => !!g.put && !elsewhere?.(i > 0))
  /** Where each of them is, from the middle: next to each other if there are two. Somebody who's standing has the amp to the right of them, with room
   *  on it for the other one. `amp` is its middle and how wide it is, `mid` what the light's on, and `wide` how much of it there is. */
  const spots = () => {
    const on = here(), up = guests.findIndex((g, i) => on[i] && g.up()), two = on[0] && on[1]
    if (up < 0) return { at: [two ? -54 : 0, two ? 54 : 0], amp: [0, two ? 218 : 112], mid: 0, wide: two ? 218 : 112 }
    const x = two ? -58 : -22
    return { at: up ? [76, x] : [x, 76], amp: [two ? 76 : 98, 112], mid: two ? 6 : x, wide: two ? 200 : 112 }
  }
  const colors = () => { const p = player.track?.album.palette, a = p?.[0] ? lamp(p) : token('stage-lit'), b = p?.[1] ? lamp([p[1]]) : token('vis-low'); pair = [a, b.map((v, i) => v * 0.8 + a[i] * 0.1) as Rgb]
    // The room itself is nearly black, with a little of the look's own dark in it.
    white = token('stage-text'); base = token('stage').map((v, i) => v * 0.35 + white[i] * 0.0048) as Rgb }
  const size = () => {
    const w = Math.max(8, box.clientWidth), h = Math.max(8, box.clientHeight), px = devicePixelRatio
    // Whole pixels of the screen for every dot, always.
    dot = Math.max(1, Math.floor((h * px) / (guests.some((g) => g.stand) ? TALLER : TALL))); W = Math.ceil((w * px) / dot); H = Math.ceil((h * px) / dot)
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
    Object.assign(cv.style, { width: `${(W * dot) / px}px`, height: `${(H * dot) / px}px` })
  }
  /** Which of them is there, if any. */
  const under = (e: MouseEvent) => {
    const x = (e.offsetX * devicePixelRatio) / dot - Math.floor(W / 2), y = H - (e.offsetY * devicePixelRatio) / dot, { at } = spots(), on = here()
    return guests.find((g, i) => on[i] && Math.abs(x - at[i]) < 36 && (g.up() ? y > FEET && y < FEET + IDOL.feet : y > AMP - 48 && y < AMP + SEAT - FOLD))
  }
  cv.onpointermove = (e) => cv.classList.toggle('onto', !!under(e))
  cv.onclick = (e) => { const g = under(e); if (!g) return; if (g.up()) g.star.cheer(performance.now()); else { g.tucked = !g.tucked; const [face, ms] = g.poke(performance.now()); g.face = face; g.glad = performance.now() + ms } wake() }
  cv.ondblclick = (e) => { if (under(e)) e.stopPropagation() }

  return {
    every: cardless(gl) ? 0.1 : 0,
    draw(m, dt) {
      const go = moves(), t = performance.now(), lively = player.on ? 1 : 0
      // Everything sways once in four beats, and without a beat to go by, slowly by itself.
      const turns = ((m.pace || 1.6) / 4) * Math.PI * 2
      if (go) { sway = (sway + dt * lively * turns * 0.5) % (Math.PI * 200); count += dt * lively * turns }
      swing = mix(swing, go ? Math.sin(count) * 0.42 * lively : 0.1, step(dt, 6))
      bass = mix(bass, m.bass, step(dt, 14))
      jump = mix(jump, go ? m.beat * (0.25 + 0.75 * m.loud + m.hit) * (1 - m.dim * 0.8) * (1 - 0.6 * m.calm) : 0, step(dt, 26))
      // A drop, and not the same one twice.
      pop = m.hit > was + 0.35 && go && pop > 3 ? 0 : Math.min(FALL, pop + dt * (lively ? 1 : 0.6)); was = m.hit
      for (const [i, g] of guests.entries()) {
        g.look()
        if (!g.put) continue
        if (g.up()) { const { hop, ...s } = g.star.at(m, dt, t, go, pop, g.worn as ReturnType<typeof fit>), say = 'up' + Object.values(s).map((v) => Math.round(v * 12)).join(); g.hop = hop; if (say !== g.had) { g.had = say; g.paint(IDOL.wide, IDOL.high, g.stand!(s)) } continue }
        const l = sitting(m.time, true, i > 0)
        // A click has her pull her knees up, music or not. She also holds on to them while it builds up, and lets go when it drops.
        if (g.put.poses && (g.tucked || (player.on && m.dim > 0.3))) l.legs = 5
        if (t < g.glad) l.head = g.face
        g.move(l, t, g.put, go); g.pose(l)
      }
      const on = here(), { at, amp, mid, wide } = spots(), peak = hdr.open()
      room.open(W, H); gl.bindVertexArray(bare); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
      art.bind(0); for (const g of guests) g.bind()
      draw.use().int('art', 0).int('one', 1).int('two', 2).num('size', W, H).num('time', m.time % 1000).num('sway', sway).num('swing', swing).num('jump', jump).num('beat', m.beat * (1 - 0.7 * m.calm)).num('bass', bass).num('dim', m.dim).num('hit', m.hit).num('pop', pop).num('words', m.words)
        .num('wide', wide).num('mid', mid).num('amp', ...(amp as [number, number])).num('layer', layer).list('bands', 1, m.bands).num('ca', ...pair[0]).num('cb', ...pair[1]).num('pale', ...white).num('base', ...base)
        .list('seats', 4, guests.flatMap((g, i) => (!on[i] ? [0, 0, 0, 0] : g.up() ? [at[i] - IDOL.mid, FEET + IDOL.feet + g.hop, IDOL.wide, IDOL.high] : [at[i] - HAND / 2 - g.put!.wide + WIDE, AMP + SEAT, g.put!.wide, HIGH])))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      room.develop(0.32, peak); hdr.show()
    },
    fresh(what) {
      if (what === 'size') size()
      const k = player.track
      layer = k ? art.layer(cover(k.album, 640), k.album.palette[0]) : art.layer('', 'transparent')
      colors()
    },
    enter() { wear = null },
    off() { gone = true; art.off(); hdr.off(); free(cv, gl) },
  }
}
