// The Strip: the queue as a street of lit signs over wet ground, in the rain. What's playing hangs nearest, with its title in neon beside it.
// The mouse wheel walks down the street, and a click on a sign plays it. Before a drop the power fails, all the way to the horizon.
//
// One small program works out every pixel. The city at the end of the street is pixel art, made by scripts/skyline.py from a painted one. It's
// lit anew for every picture, at its own small size, and the street and the water both look at that.
//
// Nothing large may flash more than three times in a second, because that can bring on a seizure. So lights fade or go out once: they never flicker.
import { $, clamp, el } from '../dom'
import { player } from '../player'
import { moves, setPrefs, store } from '../store'
import { FILM } from './hdr'
import { ALL, covers, free, light, mix, program, sharp, step, surface, token, type Rgb } from './gl'
import { lineup, type Entry } from './lineup'
import { known } from './mood'
import { lineNow, words, wordTime } from '../words'
import type { Score } from '../backend'
import { CALM, HAND, HIGH, nap, SEAT, sheet as parts, sitting, WIDE, type Look, type Sheet } from '../luna/sitting'
import { pal, rained, who, worn } from '../luna/who'
import type { Scene, Stage } from '.'

const MAX = 9, WAVES = 10, LIFE = 2.8, VIEW = 0.72, EYE = 0.98, SIZE = 512
/** How large one of the skyline's pixels is at the end of the street, how many there are across and up, where the first one is, and which one the city goes on with past its sides. */
const DOT = 0.001775, ACROSS = 640, UP = 231, LEFT = -0.633, NEXT = 345
/** Where lightning may come down: between the tall towers, and beside the cover. */
const STRIKES = [24, 66, 122, 214, 588, 652]

/** Where a sign stands, by how many songs away it is. */
const stand = (rel: number) => {
  if (rel < 0) return { x: rel * 2.2, y: 1.02, z: 3.2 + rel * 0.6, yaw: -0.1 + rel * 0.5, s: 0.8, on: Math.max(0, 1 + rel * 1.4) }
  const k = Math.min(1, rel), e = k * k * (3 - 2 * k), far = Math.max(0, rel - 1)
  return { x: mix(0, 1.62, e) + far * 0.98, y: mix(1.02, 1.12, e) + (far > 0 ? Math.sin(rel * 2.4) * 0.1 * Math.min(1, far) : 0), z: mix(3.2, 4.5, e) + far * 1.25, yaw: mix(-0.06, 0.42, e), s: mix(0.8, 0.68, e), on: Math.min(1, MAX - 1 - rel) }
}
const BOTH = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform float time; uniform int n; uniform vec3 span, col[${MAX}], ca, cb, air, low, warm, cool, red, white; uniform sampler2DArray art; out vec4 frag;
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
vec3 haze(float x, float y) { vec3 g = mix(ca, cb, smoothstep(-.6, .9, x)); return mix(air * .42, low * .9, exp(-y * 6.5)) + g * (.1 * exp(-y * 9.) + .02 * exp(-y * 2.)); }`

/** The city, one dot for each of its pixels. It goes on past its sides, over and over. */
const CITY = `${BOTH}
uniform sampler2D shot; uniform int first; uniform vec2 size; uniform float layer[${MAX}], bands[8], punch, ready, dark, storm, clear_, mist, bolt, streak, strike;
float loud(float x) { float k = clamp(x, 0., 1.) * 7., i = floor(k); return mix(bands[int(i)], bands[int(min(7., i + 1.))], smoothstep(0., 1., k - i)); }
vec3 lin(vec3 c) { return c * c * (c * .3 + .7); }
// Made-up lettering, three across: another character for every number.
float glyph(ivec2 q, float id) { float n = floor(h1(id * 3.7 + 1.) * 4096.), on = mod(floor(n / exp2(float(q.x + (q.y / 2) * 3))), 2.); return q.y % 2 == 0 ? max(on, step(.55, h1(id + float(q.y)))) : q.x == 1 ? step(.7, h1(id * 1.9 + float(q.y))) : max(on, step(.6, h1(id + float(q.x) * 5.))); }
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), dot_ = ivec2(at.x + first, at.y); float x = span.x + (float(at.x) + .5) * ${DOT}, y = (float(at.y) + .5) * ${DOT}, side = float(at.x) / size.x, here = loud(side);
  int turn = int(floor(float(dot_.x) / ${ACROSS}.)); bool other = (turn & 1) == 1;
  // Next door it starts from the middle, which hangs behind the cover here, so the same buildings are never seen on both sides.
  ivec2 t = ivec2((dot_.x - turn * ${ACROSS} + (other ? ${NEXT} : 0)) % ${ACROSS}, ${UP - 1} - dot_.y);
  // The air, in steps, with every other dot already on the next one.
  float grid = float((at.x & 1) * 2 + (at.y & 1) * 3 - 4 * (at.x & at.y & 1)) / 4.; vec3 glow = mix(ca, cb, smoothstep(-.6, .9, x)), sky = haze(floor(x / .16 + grid) * .16, max(0., floor(y / .02 + grid) * .02));
  // Clouds, thicker the harder it rains. When it clears up, the moon's behind them.
  vec2 at_ = vec2(dot_), up_ = vec2(at_.x + grid * 5. - floor(time * 1.4), at_.y * 3. + grid * 9.) / 40.; float high = smoothstep(.13, .26, y);
  float cloud = floor(smoothstep(.62 - .3 * storm, .86 - .3 * storm, noise(up_) * .62 + noise(up_ * 2.3 + 7.) * .38) * 4. + grid) / 4. * high * (1. - .8 * clear_);
  vec3 above = (air * .3 + low * .12 + glow * .05) * cloud;
  vec2 m = at_ - vec2(88, 197); float far = length(m), pale = 1. - .22 * floor(noise(m / 4.5 + 3.) * 3. + grid * .6) / 2. - .3 * step(14., length(m - vec2(-4, 3)));
  above += (white * .1 + glow * .22) * floor(exp(-max(0., far - 14.) / 15.) * 6. + grid) / 6. * clear_ + white * .55 * step(.9972, h2(at_)) * h1(at_.x) * high * clear_ * step(15., far);
  above = mix(above, (white * .72 + glow * .2) * pale * (1. - .6 * cloud), step(far, 14.6) * clear_);
  // Lightning lights the clouds around it, and for a moment it can be seen itself.
  if (bolt > .002) {
    float bx = strike + (noise(vec2(at_.y / 13., strike)) - .5) * 38. + (noise(vec2(at_.y / 3., strike + 9.)) - .5) * 9., next = strike + (noise(vec2((at_.y + 1.) / 13., strike)) - .5) * 38. + (noise(vec2((at_.y + 1.) / 3., strike + 9.)) - .5) * 9.;
    float fork = 185. - at_.y, wire = step(min(bx, next) - .9, at_.x) * step(at_.x, max(bx, next) + .9), limb = step(0., fork) * step(fork, 46.) * step(abs(at_.x - bx - fork * .62 - (noise(vec2(at_.y / 3., 40.)) - .5) * 10.), .8);
    above += (white * .2 + glow * .5) * bolt * (.05 + .95 * cloud + .06 * grid) * exp(-abs(at_.x - strike) / 150.) + white * (5. * wire + 2.2 * limb) * streak;
  }
  vec3 c = sky + above; float open = 1.;
  if (ready > .5 && t.y >= 0) {
    vec3 art = lin(texelFetch(shot, t, 0).rgb), own = floor(texelFetch(shot, t + ivec2(0, ${UP * 2}), 0).rgb * 255. + .5); vec2 what = texelFetch(shot, t + ivec2(0, ${UP}), 0).rg; int kind = int(what.g * 6.375 + .5);
    float lum = dot(art, vec3(.3, .59, .11)), id = own.r + float(turn) * 57., far_ = smoothstep(.004, .05, lum);
    // Before a drop the lights go out block by block, each of them only once.
    float block = h1(floor(float(dot_.x) / 34.) + 11.) * .62 + h1(id) * .12, live = 1. - smoothstep(block, block + .2, dark);
    // What's hazy in it takes the color of the air tonight.
    vec3 hue = air * .7 + low * .5 + glow * .12; hue /= max(.001, dot(hue, vec3(.3, .59, .11)));
    vec3 wall = mix(art, lum * hue, .62 * far_) * 1.5 + sky * .25 * far_;
    open = kind == 6 ? 1. : 0.;
    if (other && kind == 2) art = h1(id) > .4 ? art.grb : art; // and its tubes are of another color
    if (kind == 6) c = mix(sky + above, wall, smoothstep(.24, .1, y) * .6);
    else if (kind == 0) c = wall;
    else if (kind == 1) { // somebody goes to bed, and somebody else gets up
      float home = step(.16, h1(id * 1.7 + floor(time / 9. + h1(id) * 9.) * 3.1)); c = mix(wall * .3, art * (1.7 + .9 * here * here), home);
    } else if (kind == 2) c = mix(art, art * glow / max(.05, max(glow.r, max(glow.g, glow.b))), .3) * (1.1 + 3.2 * here * here + 1.6 * punch) + glow * .06;
    else if (kind == 3) c = art * .3 + red * (.4 + 1.8 * step(.55, fract(time * .5 + own.r * .37)));
    else if (kind == 4) { // signs: now and then a letter changes, and one that's worn out goes off for a while
      float page = floor(time * .4 + h1(id + 5.) * 7.), bad = step(.9, h1(own.r + 2.)), up = mix(1., step(.35, h1(floor(time * .8) + own.r)), bad), ink = own.g < 3.5 ? glyph(ivec2(own.gb), id + page * step(.8, h1(id + page)) * 13.) : 0.;
      c = art * (.35 + .5 * here) + (art * 1.6 + .12) * ink * up * (1.2 + 2.2 * here + 1.2 * punch);
    } else if (kind == 5) { // meters
      vec2 q = own.gb; float bar = floor(q.x / 2.), v = loud(fract(bar * .137 + own.r * .3)) * 13.; c = vec3(.002) + mix(ca, cb, q.y / 13.) * step(q.y, v) * step(.5, mod(q.x, 2.) + step(20., q.x) * 0.) * 1.5;
    }
    if (kind > 0 && kind < 6) c = mix(wall * .25, c, live);
    // Lightning draws the roofs.
    if (kind < 6 && bolt > .002 && t.y > 1) { int k1 = int(texelFetch(shot, t + ivec2(0, ${UP} - 1), 0).g * 6.375 + .5), k2 = int(texelFetch(shot, ivec2(max(0, t.x - 1), t.y + ${UP}), 0).g * 6.375 + .5); if (k1 == 6 || k2 == 6) c += (white * .5 + glow * .7) * bolt * exp(-abs(at_.x - strike) / 190.); }
  }
  // A billboard on a roof, with an album that's coming up: another one next door.
  ivec2 b = other ? ivec2(t.x - 304, at.y - 170) : ivec2(t.x - 604, at.y - 62);
  if (b.x >= -1 && b.x <= 30 && b.y >= -1 && b.y <= 30) {
    int who = min(other ? 2 : 1, n - 1); vec2 a = (vec2(b) + .5) / 30.; bool rim = b.x < 0 || b.y < 0 || b.x > 29 || b.y > 29;
    c = rim ? col[max(0, who)] * (.8 + 1.5 * punch) + .02 : lin(textureLod(art, vec3(a.x, 1. - a.y, layer[max(0, who)]), 4.).rgb) * (1. - .22 * float(b.y & 1)) * 1.3; c *= 1. - smoothstep(.3, .6, dark); open = 0.;
  } else if ((b.x == 3 || b.x == 26) && b.y < 0 && b.y > -9) { c = air * .12; open = 0.; }
  // Traffic, behind everything.
  if (open > .5) for (int l = 0; l < 4; l++) {
    float fl = float(l), dir = mod(fl, 2.) * 2. - 1.; if (at.y != 88 + l * 13 + l * l * 2) continue;
    float v = (float(dot_.x) * dir + floor(time * (13. + fl * 7.))) / 46. + fl * 3.3, f = fract(v) * 46.; if (h1(floor(v) + fl * 50.) > .5) c += (l % 2 == 0 ? red : white) * (f > 43. ? 1.3 : f > 36. ? .3 * (f - 36.) / 7. : 0.);
  }
  c = mix(c, haze(x, 0.) * 1.15, mist * floor(exp(-y * 8.) * 7. + grid) / 7.);
  frag = vec4(c, 1);
}`

const STREET = `${BOTH}
uniform vec2 res; uniform float mx, hz, unit, bass, neon, punch, power, shine, fall, rush, lean, rain, mist, bolt, bands[8], fat; uniform vec3 waves[${WAVES}]; uniform vec4 pos[${MAX}], par[${MAX}], tpos; uniform float hot[${MAX}]; uniform sampler2D words, city, small, bumps, small2, bumps2; uniform vec3 seats[2], halos[2];${FILM}
// What film() makes darker or lighter, the other way around. For a picture that's to come out the way it was painted.
vec3 undo(vec3 y) { vec3 a = 2.761 - 2.43 * y, b = .033 - .59 * y; return (sqrt(b * b + .56 * a * y) - b) / (2. * a); }
// How loud it is in this part of the street: the lowest sounds on the left, the highest on the right.
float loud(float x) { float k = clamp(x, 0., 1.) * 7., i = floor(k); return mix(bands[int(i)], bands[int(min(7., i + 1.))], smoothstep(0., 1., k - i)); }
// Drops landing: which way the water leans where they do, and how bright the splash is. \`when\` is how long ago, for every square of ground its own.
vec3 land(vec2 g, float size, float seed, float age, float much) {
  vec2 c = floor(g / size), f = g / size - c - .5, o = (vec2(h2(c + seed), h2(c - seed + 9.)) - .5) * .5, d = f - o; float r = length(d), on = step(1. - much, h2(c * 1.7 + seed + 3.));
  float out_ = (r - age * .55) * 13., ring = sin(out_ * 2.2) * exp(-out_ * out_) * exp(-age * 5.) * smoothstep(.5, .3, r);
  return vec3(d / max(r, .02) * ring, exp(-r * r * 900.) * exp(-age * 16.) + .45 * exp(-out_ * out_ * 2.) * exp(-age * 6.)) * on;
}
vec3 town(vec3 rd, float soft) {
  float x = rd.x / rd.z, y = max(0., rd.y / rd.z); vec2 many = vec2(textureSize(city, 0)), at = vec2((x - span.x) / (span.y - span.x), y / span.z); vec3 c;
  if (soft > 0.) c = textureLod(city, at, log2(1. + soft * 24.)).rgb;
  else {
    // Every dot stays square and even, whatever size it comes out at: only the seams between them are smoothed.
    vec2 t = at * many, seam = floor(t + .5), to = (seam + clamp((t - seam) * max(1., fat), -.5, .5)) / many; c = textureLod(city, to, max(0., -log2(fat))).rgb;
    // What's bright shines into the wet air around it.
    vec3 near = vec3(0), wide = vec3(0); for (int k = 0; k < 4; k++) { vec2 o = (vec2(k & 1, k >> 1) - .5) / many; near += textureLod(city, at + o * 4., 2.).rgb; wide += textureLod(city, at + o * 14., 4.).rgb; }
    c = c * .86 + near * .055 + wide * .05;
  }
  return mix(c, haze(x, y), smoothstep(.94, 1., at.y)) * power;
}
// The signs in front of whatever's behind them. \`blur\` is how rough the mirror is.
vec3 signs(vec3 c, vec3 ro, vec3 rd, float blur, float end) {
  for (int i = n - 1; i >= 0; i--) {
    vec3 P = pos[i].xyz; float s = pos[i].w, yaw = par[i].x, on = par[i].z, now = par[i].w, lit = mix(shine, max(shine, .5 + .5 * shine), now);
    vec3 N = vec3(-sin(yaw), 0, -cos(yaw)), R = vec3(cos(yaw), 0, -sin(yaw)), L = P - ro;
    // Light hanging in the wet air around it.
    float along = clamp(dot(L, rd), 0., end); vec3 near = L - rd * along;
    c += col[i] * on * lit * (.022 + .022 * bass * now) * s / (.2 + dot(near, near) * 2.6) * exp(-along * .1);
    float t = dot(L, N) / dot(rd, N);
    if (t < .02 || t > end) continue;
    vec3 H = ro + rd * t - P; vec2 q = vec2(dot(H, R), H.y) / s, a = abs(q);
    float edge = max(a.x, a.y), aa = max(.002, t * .8 / unit / s) + blur * .16, fade = exp(-max(0., t - 3.) * .06), up = on * (1. + hot[i] * .8);
    float d = length(max(a - 1.03, 0.));
    if (d > 1.6) continue;
    vec3 face = pow(textureLod(art, vec3(q.x * .5 + .5, .5 - q.y * .5, par[i].y), max(0., log2(${SIZE}. * t * .36 / (unit * s))) + blur * 7.).rgb, vec3(2.2)) * (1.02 + .14 * bass * now) * lit;
    vec3 tube = mix(col[i] * 1.5 + .02, vec3(1), .22) * (1.15 + .8 * bass * now + hot[i]) * lit;
    c = mix(c, (mix(vec3(.001), face, smoothstep(1. + aa, 1. - aa, edge)) + tube * smoothstep(.007 + aa, .002, abs(edge - 1.022))) * fade, smoothstep(1.035 + aa, 1.035 - aa, edge) * on);
    c += col[i] * up * lit * fade * (.62 * exp(-d * 15.) + .11 * exp(-d * 3.2)) * step(1e-4, d) * smoothstep(0., .5, t) * smoothstep(0., .9, end - t);
  }
  if (neon > 0.) { // the title, in glass tube
    float t = (tpos.z - ro.z) / rd.z; vec3 H = ro + rd * t; vec2 q = (H.xy - tpos.xy) / vec2(tpos.w, tpos.w * .5);
    if (t > .02 && t < end && max(abs(q.x), abs(q.y)) < 1.) {
      vec2 u = vec2(q.x * .5 + .5, clamp(.5 - q.y * .5, .01, .99)); float lod = max(0., log2(1024. * t * .36 / (unit * tpos.w))) + blur * 8.;
      vec3 m = vec3(textureLod(words, vec2(u.x, u.y / 3.), lod).a, textureLod(words, vec2(u.x, (u.y + 1.) / 3.), lod).a, textureLod(words, vec2(u.x, (u.y + 2.) / 3.), lod).a);
      vec3 ink = mix(col[0] * 1.3, vec3(1), .06) + .03;
      vec2 shade = smoothstep(1., .45, abs(q)); c *= 1. - .72 * shade.x * shade.y * neon; // so nothing behind fights the words
      c += (mix(ink * 1.6, vec3(1.25), .72) * m.r * (1. + .25 * bass) + mix(cool, vec3(1), .5) * .72 * m.g + ink * m.b * (.75 + .35 * bass)) * neon;
    }
  }
  return c;
}
// Somebody small on the sign that's playing. The sign lights them from below, and only what glows is left when the power's gone.
vec3 sitter(vec3 c, vec2 p, vec3 seat, vec3 halo, sampler2D small, sampler2D bumps) {
  if (seat.z <= 0.) return c;
  vec2 q = (p - seat.xy) / seat.z;
  vec2 whole = vec2(textureSize(small, 0));
  if (all(greaterThanEqual(q, vec2(0))) && q.x < whole.x && q.y < whole.y) {
    vec4 g = seat.z < 1. ? textureLod(small, q / whole, log2(1. / seat.z)) : texelFetch(small, ivec2(q), 0); vec3 s = g.rgb / max(g.a, .01), own = undo(pow(s, vec3(2.2)));
    float glows = max(smoothstep(.4, .52, min(s.g, s.b) - s.r), smoothstep(.42, .55, s.r - max(s.g, s.b))), low = smoothstep(${SEAT - 90}., ${HIGH}., q.y);
    vec3 air_ = mix(ca, cb, .5), lit = own * (mix(vec3(1), air_ / max(.05, dot(air_, vec3(.21, .72, .07))), .1) + col[0] * low * (.5 + 1.2 * punch));
    // Light from where it really is: the sign under them, the neon on either side, their umbrella, and lightning. What faces none of it stays the
    // way it was painted. It comes in steps, as light does in pixel art.
    vec4 b_ = seat.z < 1. ? textureLod(bumps, q / whole, log2(1. / seat.z)) : texelFetch(bumps, ivec2(q), 0); vec2 nn = (b_.xy * 255. - 128.) / 127.; float above = max(0., ${SEAT}. - q.y), cover_ = b_.z;
    #define STEPS(v) (floor((v) * 5. + .5) / 5.)
    vec3 from_ = col[0] * STEPS(max(0., nn.y) * exp(-above / 60.) * mix(1., .55, cover_)) * (1.1 + 2.2 * punch) * shine
      + (ca * STEPS(max(0., -nn.x - .15) * (.6 + 1.1 * loud(.1))) + cb * STEPS(max(0., nn.x - .15) * (.6 + 1.1 * loud(.9)))) * .85 * power
      + halo * (1. - cover_) * STEPS(max(0., -nn.y) * exp(-max(0., q.y - 40.) / 34.)) * (.8 + .9 * punch);
    lit += (own * 1.6 + .035) * from_;
    // Rain bursts on whatever's on top.
    float bare = step(texelFetch(small, ivec2(q) - ivec2(0, 1), 0).a, .5) * step(1., q.y) * cover_, burst = bare * step(1. - .16 * rain, h2(floor(q) + floor(time * 14.) * 3.7));
    lit += burst * (air_ * .5 + .12) * (.6 + punch);
    // Light colors take less of a strike, or they'd go white.
  vec3 flash_ = bolt / (1. + 5. * dot(own, vec3(.21, .72, .07))) * (own * .9 + (own * 3. + .05) * STEPS(max(0., -nn.y) * mix(.35, 1., cover_)));
    c = mix(c, mix(lit * mix(.12, 1., power) + flash_, own * (1.7 + 1.5 * punch), glows), g.a);
  }
  return c;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec3 ro = vec3(0, ${EYE}, 0), rd = vec3((p.x - mx) / unit * ${VIEW}, (hz - p.y) / unit * ${VIEW}, 1), c, lit_ = vec3(0);
  float end = 99.;
  if (rd.y > -.0006) c = town(rd, 0.);
  else {
    float t = -ro.y / rd.y; vec2 g = ro.xz + rd.xz * t; float calm = exp(-t * .05); end = t;
    // Puddles are mirrors. Between them the road scatters the light.
    float wet = smoothstep(.34, .6, noise(g * vec2(.9, .5) + 3.) * .7 + noise(g * 2.7) * .3), grit = noise(g * 60.);
    vec2 w = (vec2(noise(g * vec2(11, 5) + time * .35), noise(g * vec2(11, 5) - time * .3 + 40.)) - .5) * vec2(.35, 1.) * mix(.09, .022, wet);
    w += (vec2(noise(g * 46.), grit) - .5) * vec2(.3, 1.) * mix(.12, .0, wet);
    // Every beat goes out over the water from the sign that's playing. It's largest at once, already out from under the sign, because one that
    // had to grow first would look late. The ones before it are still on their way, wider and weaker.
    vec2 f = g - vec2(pos[0].x, pos[0].z - .1); float r = length(f), ring = 0.;
    for (int k = 0; k < ${WAVES}; k++) { float old = waves[k].x, out_ = r - .38 - old * 3., wide = 1. / (1. + old); ring += sin(out_ * 9.5) * exp(-out_ * out_ * 2.6 * wide) * waves[k].y * (.3 + 2.7 * exp(-old * 4.6)) * exp(-r * .2); }
    w += f / max(r, .1) * ring * .05;
    // The rain lands: some of it whenever, as much as there's high sound, and a whole lot of it on the beat.
    float here = clamp(p.x / res.x, 0., 1.), keen = max(bands[5], max(bands[6], bands[7])), near = exp(-t * .16); vec3 drops = vec3(0);
    for (int k = 0; k < 2; k++) { float fk = float(k), s = .3 + fk * .16, own = h2(floor(g / s) + fk * 40.), ph = fall * .5 + own * 7.; drops += land(g, s, floor(ph) * 3.7 + fk * 19., fract(ph) * 1.2, (.06 + .5 * keen) * (.4 + loud(here)) * rain); }
    for (int k = 0; k < ${WAVES}; k++) if (waves[k].x < .9) drops += land(g + .13, .42, waves[k].z * 5.3, waves[k].x, min(.8, .75 * waves[k].y * rain)) * 1.7 * smoothstep(.9, .5, waves[k].x);
    w += drops.xy * near * mix(.1, .3, wet);
    vec3 m = vec3(rd.x + w.x * calm, max(.0006, -rd.y + w.y * calm), 1);
    float steep = min(1., -rd.y * 1.1), rough = mix(.3, .03, wet) * min(1., .35 + t * .12);
    vec3 from = vec3(g.x, .001, g.y);
    c = signs(town(m, rough), from, m, rough, 99.) * mix(.92, .3, steep) * mix(.5, 1., wet);
    vec3 spill = vec3(0);
    for (int i = 0; i < n; i++) { vec3 L = pos[i].xyz - from; spill += col[i] * par[i].z * pos[i].w * .06 / (.35 + dot(L, L)); }
    c += (air * .5 + low * .12) * mix(.8, .3, wet) * power + spill * shine * mix(.9, .2, wet) * (.35 + 1.1 * grit);
    c = mix(haze(rd.x, 0.) * power, c, exp(-t * (.028 + .07 * mist)));
    lit_ = drops.z * near * (spill * 5. * shine + mix(ca, cb, here) * .9 + .04) * (.5 + loud(here));
  }
  if (rd.y < -.0006) c += lit_;
  c = signs(c, ro, rd, 0., end);
  c = sitter(c, p, seats[0], halos[0], small, bumps); c = sitter(c, p, seats[1], halos[1], small2, bumps2);
  // Rain, near and far. It comes down harder where its part of the sound is loud, and before a drop it hangs in the air as beads.
  float side = clamp(p.x / res.x, 0., 1.), much = loud(side); vec3 lamp = mix(ca, cb, smoothstep(.1, .9, side));
  for (int k = 0; k < 4; k++) {
    float fk = float(k), sc = 62. + fk * fk * 34. + fk * 26., thin = .3 / (1. + fk * .15); vec2 u = vec2(p.x - p.y * (.03 + .05 * lean), -p.y) / unit; float id = floor(u.x * sc), own = h1(id + fk * 57.);
    float y = u.y * (1.1 + fk * .8) + fall * (1.5 + own * .8) + own * 37., cell = floor(y), f = fract(y), on = smoothstep(0., .07, h1(id * 1.3 + cell * 31. + fk * 7.) - 1. + (.08 + .42 * much * much + .06 * punch) * rain);
    float tail = mix(.012, .2 + .12 * much, rush), drop = smoothstep(1. - tail - .02, 1. - .02, f) * smoothstep(1., .99, f), wide = max(thin * (.15 + .85 * smoothstep(1. - tail, 1., f)), .6 * sc / unit), across = smoothstep(wide, 0., abs(fract(u.x * sc) - .5));
    c += drop * across * on / (1. + fk * .45) * (c * 1.1 + lamp * (.1 + .75 * much * much + .5 * punch * bass) + haze(0., .1) * .25 + bolt * .3) * mix(1., power, .5);
  }
  frag = vec4(film(c, 1.1) + (h2(p) - .5) / 255., 1);
}`

/** How hard it rains in every second of a song, 0 to 1, going by how loud that part is for this song, and whether it clears up. */
let sky = { of: null as Score | null, rain: [] as number[], clear: [] as boolean[] }
function forecast(s: Score) {
  if (sky.of === s) return sky
  const n = Math.ceil(s.rows.length / 8 / s.fps), loud = Array.from({ length: n }, (_, i) => { const l = s.rows.slice(Math.floor(i * s.fps) * 8, Math.floor((i + 1) * s.fps) * 8); return l.reduce((a, v) => a + v, 0) / Math.max(1, l.length) / 255 })
  const soft = loud.map((_, i) => { const l = loud.slice(Math.max(0, i - 2), i + 3); return l.reduce((a, v) => a + v, 0) / l.length }), order = [...soft].sort((a, b) => a - b), lo = order[Math.floor(n * 0.08)] ?? 0, hi = order[Math.floor(n * 0.85)] ?? 1
  // A song that's as loud all the way through has the same weather all the way through.
  const even = clamp(1 - (hi - lo) / 0.12, 0, 1), rain = soft.map((v) => mix(clamp((v - lo) / Math.max(0.05, hi - lo), 0, 1), 0.65, even)), clear = rain.map(() => false)
  // Only a quiet part that lasts gets the moon.
  for (let i = 0, from = 0; i <= n; i++) if (i === n || rain[i] > 0.34) { if (i - from >= 9) clear.fill(true, from + 1, i - 1); from = i + 1 }
  return (sky = { of: s, rain, clear })
}
/** Is nobody singing for a good while? */
const wordless = () => {
  const l = words.lines, k = lineNow(), a = l[k], b = l[k + 1]
  if (!a || a.at === null || b?.at == null) return false
  const from = a.end ?? a.at + 5, t = wordTime()
  return b.at - from > 12 && t > from + 2 && t < b.at - 1.5
}

export function strip(box: HTMLElement, { wake, lost, elsewhere }: Stage): Scene {
  const [cv, gl, hdr] = surface(box, lost, wake), tag = el`<div class="tag" hidden><b></b><span></span></div>`
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('the graphics card can’t draw into this kind of picture')
  box.append(tag)
  const far = program(gl, ALL, CITY), near = program(gl, ALL, STREET), art = covers(gl, SIZE, wake), fine = sharp(gl, 3840 * 2160), bare = gl.createVertexArray()
  far.use().int('art', 0).int('shot', 3); near.use().int('art', 0).int('words', 1).int('city', 2).int('small', 4).int('bumps', 5).int('small2', 6).int('bumps2', 7)
  gl.bindVertexArray(bare)

  // The title, once as letters, once as small print, and once blurred, below each other.
  const sheet = new OffscreenCanvas(1024, 1536), pen = sheet.getContext('2d')!, tubes = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
  function letter(t: Entry) {
    const face = (px: number, w = 600) => (pen.font = `${w} ${px}px 'Saira Semi Condensed', sans-serif`), X = 60, W = 904, words = t.title.split(' '), size = (s: string) => pen.measureText(s).width
    let lines = [t.title], px = 216
    face(px)
    const wide = () => Math.max(1, ...lines.map(size))
    if (wide() > W * 1.25 && words.length > 1) lines = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map(size)) - Math.max(...b.map(size)))[0]
    px = Math.min(lines.length > 1 ? 158 : 216, (px * W) / wide())
    const all = lines.length * px * 0.9 + 104, y0 = (512 - all) / 2 + px * 0.76, y = y0 + (lines.length - 1) * px * 0.9
    const part = (k: number, f: () => void) => { pen.save(); pen.beginPath(); pen.rect(0, k * 512, 1024, 512); pen.clip(); pen.translate(0, k * 512); f(); pen.restore() }
    const title = () => { face(px); lines.forEach((l, i) => pen.fillText(l, X, y0 + i * px * 0.9)) }
    pen.clearRect(0, 0, 1024, 1536)
    part(0, title)
    part(1, () => { face(50); pen.fillText(t.artist, X + 4, y + 70, W); face(34, 500); pen.fillText(t.from, X + 4, y + 114, W) })
    part(2, () => { pen.filter = 'blur(26px)'; title(); pen.filter = 'blur(8px)'; pen.globalAlpha = 0.6; title() })
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.generateMipmap(gl.TEXTURE_2D)
  }

  const city = { tex: gl.createTexture(), fb: gl.createFramebuffer(), w: 0, h: 0, first: 0 }, shot = gl.createTexture(), img = new Image()
  let ready = 0, gone = false
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shot)
  for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST)
  img.onload = () => { if (gone) return; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shot); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img); ready = 1; wake() }
  img.src = new URL('./skyline.webp', import.meta.url).href
  // Whoever sits on the sign, and somebody else next to them if there are two: what they look like, and which way every dot of them faces. The
  // pictures are only put together again when something about them changes.
  let dry = false
  const guests = [() => rained(who), () => rained(pal())].map((now, i) => {
    const unit = gl.TEXTURE4 + i * 2, tex = [gl.createTexture(), gl.createTexture()], g = { src: null as string | null, put: null as Sheet | null, sat: CALM, /** She's lying down, or about to. */ naps: null as Awaited<ReturnType<typeof nap>> | null, wide: WIDE, second: i > 0, bind() { tex.forEach((t, k) => { gl.activeTexture(unit + k); gl.bindTexture(gl.TEXTURE_2D, t) }) }, pose(_: Look) {}, /** Somebody else may have been chosen since. */ look }
    g.bind()
    for (const k of [0, 1]) { gl.activeTexture(unit + k); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST) }
    function look() {
      const src = now()
      if (src === g.src) return
      g.src = src; g.put = g.naps = null
      if (src) parts(src).then((s) => {
        if (gone || g.src !== src) return
        const up = [s, s.bumps()]; let lying: typeof up = []
        g.put = s
        g.pose = (l) => { g.sat = l; g.bind(); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); const n = l.nap ?? l.up ? g.naps!.put : null; if (n && lying[0] !== n) lying = [n, n.bumps()]; g.wide = (n ?? s).wide; (n ? lying : up).forEach((of, k) => { gl.activeTexture(unit + k); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, g.wide, HIGH, 0, gl.RGBA, gl.UNSIGNED_BYTE, of(l)); gl.generateMipmap(gl.TEXTURE_2D) }) }
        g.pose(CALM); wake()
      }, () => {})
    }
    look()
    return g
  })
  const lens = () => { const w = box.clientWidth, h = box.clientHeight, narrow = w < 760, unit = Math.min(h, w * (narrow ? 0.9 : 0.5)); return { w, h, mx: w * (narrow ? 0.4 : w < 1150 ? 0.62 : 0.55), hz: h / 2 + unit * 0.02, unit, narrow } }
  /** When the music stopped, and when she moves next. A while after it has, Lunaris goes to sleep under her umbrella. */
  let quiet = 0, wakes = 0
  const NAPS = 4000
  let bed: ReturnType<typeof nap> | null = null, bedIn = '', made: Awaited<ReturnType<typeof nap>> | null = null
  const dozing = (g: (typeof guests)[number]): Look | null => {
    const t = performance.now(), mine = !g.second && !who.id
    // Other clothes, while she's at it.
    if (mine && bed && bedIn !== worn()) bed = made = g.naps = null
    if (mine) { quiet = player.on ? 0 : quiet || t; wakes = 0; if (player.on) bed = made = null; else if (!bed) { const b = (bed = nap((bedIn = worn()), false, true)); b.then((n) => { if (bed === b) made = n }, () => {}) } }
    const asleep = mine && quiet > 0 && t - quiet >= NAPS
    if (asleep && !g.naps) { if (!made) { wakes = t + 200; return null } g.naps = made }
    if (g.naps) {
      const a = g.naps.now(t, asleep, true, !moves())
      if (a) { wakes = a.ms && t + a.ms; return a.look }
      g.naps = null
    }
    return null
  }
  let L = lens(), span: Rgb = [-1, 1, 0.5], p = lineup()[1], peek = 0, away = 0, over = -1, shown: (ReturnType<typeof stand> & { t: Entry; i: number })[] = [], hue: number[] | null = null, wrote = '', since = 0, still = 0, age = 9, dark = 0, fall = 0, rush = 1, lean = 1, beats = 0, usual = 0, was = 0, storm = 0.5, clear = 0, crash = 0, bolt = 9, force = 0, strike = 0, punch = 0, waves: { age: number; much: number; id: number }[] = []
  /** How loud it's been: up at once, and down slowly, so what the rain does outlasts the sound. */
  const lately = new Float32Array(8)
  const spot = (x: number, y: number, z: number): [number, number] => [L.mx + ((x / z) * L.unit) / VIEW, L.hz - ((y - EYE) / z / VIEW) * L.unit]
  const corners = (g: (typeof shown)[0]) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => spot(g.x + Math.cos(g.yaw) * a * g.s, g.y + b * g.s, g.z - Math.sin(g.yaw) * a * g.s))
  const under = (x: number, y: number) => shown.find((g) => g.on > 0.4 && corners(g).every(([ax, ay], i, c) => { const [bx, by] = c[(i + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0 }))

  const paint = () => { const all = { air: token('strip-air'), low: token('strip-low'), warm: token('strip-lamp'), cool: token('strip-lamp-cool'), red: token('strip-red'), white: token('strip-white') }; for (const prog of [far, near]) { prog.use(); for (const [k, v] of Object.entries(all)) prog.num(k, ...v) } }
  const size = () => {
    L = lens(); me.titled = !L.narrow
    const x = (px: number) => ((px - L.mx) / L.unit) * VIEW
    // A little more than can be seen, because the water looks past the edges.
    const from = Math.floor((x(0) - 0.12 - LEFT) / DOT), w = Math.ceil((x(L.w) - x(0) + 0.24) / DOT) + 1, h = Math.ceil(((L.hz / L.unit) * VIEW + 0.08) / DOT)
    city.first = from; span = [LEFT + from * DOT, LEFT + (from + w) * DOT, h * DOT]
    if (h === city.h && w === city.w) return
    city.w = w; city.h = h
    gl.deleteTexture(city.tex); city.tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, city.tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA16F, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, e, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, city.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, city.tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  const me: Scene = {
    draw(m, dt) {
      const [n, i, sign] = lineup()
      if (!n || !L.w || !city.h) return
      const goal = clamp(i + peek, 0, n - 1)
      // Having a look down the street doesn't last.
      if (peek && (away += dt) > 8) { peek = 0; over = -1; point() }
      p = !moves() || Math.abs(goal - p) > 12 ? goal : p + (goal - p) * step(dt, 5.5)
      const first = Math.max(0, Math.floor(p - 0.7)), room = clamp((L.w - L.mx) / L.unit / 0.95, 1, 1.55)
      shown = Array.from({ length: Math.min(MAX, n - first) }, (_, k) => { const g = stand(first + k - p); g.x *= 1 + (room - 1) * clamp(first + k - p, 0, 1); return { ...g, t: sign(first + k), i: first + k } }).filter((g) => g.on > 0.01)
      const pos: number[] = [], par: number[] = [], col: number[] = [], layer: number[] = []
      for (const g of shown) {
        const [a, b, c] = g.t.palette.map(light), at = art.layer(g.t.src, g.t.palette[0] ?? '')
        pos.push(g.x, g.y, g.z, g.s); par.push(g.yaw, at, g.on, g.i === i ? 1 : 0); layer.push(at)
        col.push(...(a ?? token('stage-lit')).map((v, k) => v * 0.75 + (b?.[k] ?? v) * 0.2 + (c?.[k] ?? 0) * 0.05))
      }
      const now = player.track!, two = now.album.palette ?? [], aim = [...(two[0] ? light(two[0]) : token('stage-lit')), ...(two[1] ? light(two[1]) : token('stage-lit'))], front = sign(goal), id = front.title + front.artist
      hue = hue ? hue.map((v, k) => mix(v, aim[k], step(dt, 3))) : aim
      if (wrote !== id) { wrote = id; age = 0; letter(front) }
      age += dt
      // Without beats known ahead, a sudden thump will do.
      usual = mix(usual, m.bass, step(dt, 3))
      const hit = player.on && since > 0.28 && (m.pace ? m.beat > was + 0.02 : m.bass > usual + 0.14)
      was = m.beat; since = hit ? 0 : since + dt
      // Every beat's wave lives its own life, so a new one never cuts the last one short. They hurry a little once the music stops.
      for (const w of waves) w.age += dt * (player.on ? 1 : 1.7)
      waves = waves.filter((w) => w.age < LIFE)
      if (hit) { waves.unshift({ age: m.pace ? Math.min(0.05, -Math.log(m.beat) / 6) : 0, much: 0, id: (beats = (beats + 1) % 997) }); waves.length = Math.min(waves.length, WAVES) }
      const kick = 0.35 + m.bass * 0.65
      if (waves[0]?.age < 0.1) waves[0].much = Math.max(waves[0].much, kick)
      // The light swells into a beat from wherever the last one left it.
      punch = player.on && since < 0.08 ? Math.max(punch, mix(punch, kick, step(dt, 38))) : punch * Math.exp(-dt * 2.2)
      for (let k = 0; k < 8; k++) lately[k] = mix(lately[k], m.bands[k], step(dt, m.bands[k] > lately[k] ? 12 : 1.4))
      // The rain hangs still before a drop, and then it all comes down.
      rush = mix(rush, player.on ? clamp((1 - m.dim * 1.15) * (0.5 + m.loud * 0.8) + m.hit * 0.8, 0.015, 1.5) : 0.1, step(dt, m.hit > 0.3 ? 20 : 4))
      // The weather turns slowly. A drop brings it all at once, with lightning, and never twice in a short while.
      // With a station there's no telling how long a quiet part will last, so the moon waits until it has.
      const s = known.score, says = s && known.power === null ? forecast(s) : null, sec = Math.floor(player.t), wet = says ? says.rain[sec] ?? 0.4 : known.power ?? 0.65
      still = known.power !== null && wet < 0.3 ? still + dt : 0
      const open = (says ? says.clear[sec] || (wet < 0.6 && wordless()) : still > 7) && m.hit < 0.1
      if (player.on) { storm = mix(storm, wet, step(dt, m.hit > 0.3 ? 5 : 0.5)); clear = mix(clear, open ? 1 : 0, step(dt, open ? 0.45 : m.hit > 0.1 ? 8 : 0.8)) }
      bolt += dt
      if (m.hit > crash + 0.35 && bolt > 4 && moves()) { bolt = 0; force = Math.min(1, m.hit); strike = STRIKES[Math.floor(Math.random() * STRIKES.length)] }
      crash = m.hit
      const glare = force * Math.min(1, bolt / 0.05) * Math.exp(-bolt * 2.4), mist = 0.6 * (1 - storm) ** 1.5 * (1 - 0.75 * clear)
      lean = mix(lean, Math.min(1, rush) * (0.6 + 0.8 * storm), step(dt, 0.7))
      fall = moves() ? (fall + dt * rush * 2.6) % 4096 : fall
      dark = m.dim
      const tube = age > 0.9 || !moves() ? 1 : 0.06 + 0.94 * (age / 0.9) ** 2
      const both = (q: typeof far) => q.num('time', m.time % 1000).int('n', shown.length).num('span', ...span).list('col', 3, col).num('ca', ...(hue!.slice(0, 3) as Rgb)).num('cb', ...(hue!.slice(3) as Rgb))

      fine.fit(cv, L.w, L.h)
      const peak = hdr.open()
      art.bind(0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tubes); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shot); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null)
      fine.begin()
      gl.bindFramebuffer(gl.FRAMEBUFFER, city.fb); gl.viewport(0, 0, city.w, city.h)
      both(far.use()).int('first', city.first).num('size', city.w, city.h).list('layer', 1, layer).list('bands', 1, m.bands).num('punch', punch).num('ready', ready).num('dark', dark).num('storm', storm).num('clear_', clear).num('mist', mist).num('bolt', glare).num('streak', bolt < 0.7 ? force * Math.exp(-bolt * 6) : 0).num('strike', strike); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, city.tex); gl.generateMipmap(gl.TEXTURE_2D)

      // They sit toward the left of the front sign, on whole pixels. When the next one comes along, they hop onto it.
      const sign0 = stand(0), px = cv.width / L.w, turn = p - Math.floor(p), where = (side: number) => spot(sign0.x + side * sign0.s * Math.cos(sign0.yaw), sign0.y + sign0.s * 1.036, sign0.z - side * sign0.s * Math.sin(sign0.yaw)), [, sy] = where(-0.3)
      // Whole pixels of the screen, that is. When the picture's drawn less sharply than that, they stay as large as they were.
      const fit = Math.min((sy * 0.97) / SEAT, L.unit / 900) * devicePixelRatio, dot = ((fit >= 1 ? Math.floor(fit) : fit) / devicePixelRatio) * px, here = store.prefs.stripSits && fit > 0.25
      if (here) { if (clear > 0.6) dry = true; else if (clear < 0.25) dry = false; for (const g of guests) g.look(); for (const g of guests) if (g.put) { const l = dozing(g) ?? sitting(m.time, dry, g.second); if (l.nap !== g.sat.nap || l.up !== g.sat.up || (Object.keys(l) as (keyof Look)[]).some((q) => l[q] !== g.sat[q])) g.pose(l) } }
      const lift = Math.sin(Math.PI * turn) * 34 * dot
      const seats = guests.flatMap((g) => { if (!here || !g.put || elsewhere?.(g.second)) return [0, 0, 0]; const [x, y] = where(g.second ? 0.3 : -0.3); return [Math.round(x * px - (HAND / 2 + g.wide - WIDE) * dot), Math.round(y * px - SEAT * dot - lift), dot] }), halos = guests.flatMap((g) => (g.put && !g.sat.down ? (g.sat.nap === undefined || !g.naps ? g.put : g.naps.put).halo.map((v) => v ** 2.2) : [0, 0, 0]))
      for (const g of guests) g.bind()

      const k = cv.width / L.w, z = 3, left = ((Math.max(4, L.w * 0.03) - L.mx) / L.unit) * VIEW * z, half = Math.min(1.5, (-0.8 - left) / 2)
      gl.viewport(0, 0, cv.width, cv.height)
      both(near.use()).list('pos', 4, pos).list('par', 4, par).list('hot', 1, shown.map((g) => (g.i === over ? 1 : 0)))
        .num('peak', peak).list('seats', 3, seats).list('halos', 3, halos).num('tpos', left + half, 0.93, z, half).num('neon', L.narrow ? 0 : tube * (1 - m.words) * (1 - m.dim * 0.55))
        .num('res', cv.width, cv.height).num('mx', L.mx * k).num('hz', L.hz * k).num('unit', L.unit * k)
        .num('bass', m.bass * 0.9).num('fall', fall).num('rush', Math.min(1, rush)).num('lean', lean).num('rain', mix(0.3, 1.3, storm) * (1 - 0.93 * clear)).num('mist', mist).num('bolt', glare).list('bands', 1, lately).num('punch', punch)
        .list('waves', 3, Array.from({ length: WAVES }, (_, k) => { const w = waves[k]; return w ? [w.age, w.much * step(w.age + 0.02, 45) * (1 - w.age / LIFE) ** 1.6, w.id] : [9, 0, 0] }).flat()).num('fat', (L.unit * k * DOT) / VIEW)
        .num('power', (1 - dark ** 2.4 * 0.98 + m.hit * 0.5) * (1 - m.words * 0.45)).num('shine', ((1 - dark * 0.9) ** 1.4 + m.hit * 0.45) * (1 - m.words * 0.45))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      fine.end(); hdr.show()
    },
    fresh(what) { if (what === 'size') size(); else if (what === 'skin') paint(); else { peek = 0; point() } },
    wheel(by) { const [n, i] = lineup(); peek = clamp(peek + by, -i, n - 1 - i); away = 0; over = -1; point() },
    menu: () => (who.small ? [{ say: who.name, on: store.prefs.stripSits, off: guests.every((g) => !g.put || !!elsewhere?.(g.second)), run: () => { setPrefs({ stripSits: !store.prefs.stripSits }); wake() } }] : []),
    /** The rest of the street stands still then, but she still dreams. */
    rest() { if (player.on || !store.prefs.stripSits) return 0; const at = performance.now(); return quiet && at - quiet < NAPS ? NAPS - at + quiet + 1 : wakes && Math.max(1, wakes - at) },
    off() { gone = true; art.off(); tag.remove(); hdr.off(); free(cv, gl) },
  }
  const point = (g?: (typeof shown)[0]) => {
    const playing = g?.i === lineup()[1]
    cv.classList.toggle('onto', !!g); tag.hidden = !g || (playing && player.on)
    if (g && !tag.hidden) { $('b', tag).textContent = playing ? 'Resume' : g.t.title; $('span', tag).textContent = g.t.artist; const [x, y] = spot(g.x, g.y + g.s * 1.16, g.z); tag.style.left = `${clamp(x, 100, L.w - 100)}px`; tag.style.top = `${Math.max(56, y)}px` }
  }
  cv.onpointermove = (e) => { const g = under(e.offsetX, e.offsetY); if ((g?.i ?? -1) !== over) { over = g?.i ?? -1; wake() } point(g) }
  cv.onpointerleave = () => { over = -1; point(); wake() }
  cv.onclick = (e) => { const g = e.detail < 2 && under(e.offsetX, e.offsetY); if (g) { peek = 0; g.t.go(); point(); wake() } }
  cv.ondblclick = (e) => { if (under(e.offsetX, e.offsetY)) e.stopPropagation() }
  paint()
  return me
}
