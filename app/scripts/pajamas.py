"""Lunaris in her pajamas, in paw socks and barefoot: makes the lunaris-pajamas pictures in src/luna.

    python scripts/pajamas.py [look.png]

Everything comes from finished dots, nothing's read from a large picture but the socks next to her: `Pajamas` and `Pajamas-Barefoot` in
art/Lunaris Pixel/Outfits are her poses, and her head, faces, tail and umbrella are what src/luna has of her already, dot for dot. Those are only read.
The parts are in the same order as in her other clothes, so src/luna/sitting.ts and src-tauri/src/sitting.rs put them together the same way:
  lunaris-pajamas, -bare   sitting, as from sitting.py
  lunaris-pajamas-change   her socks off and on, as from changing.py. lunaris-pajamas.json has the order
  lunaris-pajamas-nap      asleep, as from napping.py, with nothing for boots, and the rest of her twice: in socks, and barefoot
  lunaris-pajamas-stretch  as from stretching.py, with the closed umbrella instead of boots, and her upper bodies twice
Barefoot, her socks are next to her, where her boots would be. With `look.png` it saves all of it, large."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from dots import dots

HERE = Path(__file__).resolve().parent.parent; LUNA, ART = HERE / 'src/luna', HERE.parent / 'art/Lunaris Pixel'
N, HIGH = 200, 194
y, x = np.mgrid[:N, :N]
pic = lambda p: np.asarray(Image.open(p).convert('RGBA')).copy()
none = lambda: np.zeros((N, N, 4), np.uint8)
on = lambda a: a[..., 3] > 0
only = lambda a, m: np.where(m[..., None], a, 0).astype(np.uint8)
near = lambda a, b: np.where(on(a) & on(b), np.abs(a[..., :3].astype(int) - b[..., :3]).max(2), np.where(on(a) | on(b), 255, 0))
def box(*l): m = np.zeros((N, N), bool); [m.__setitem__(np.s_[t:b, l_:r], True) for l_, t, r, b in l]; return m
def over(*all):
    out = all[0].copy()
    for a in all[1:]: out[on(a)] = a[on(a)]
    return out
def moved(a, dx, dy):
    """`dx` can be different for every row."""
    out = np.zeros_like(a); j, i = np.nonzero(on(a)); q, p = j + dy, i + (dx[j] if isinstance(dx, np.ndarray) else dx); ok = (q >= 0) & (q < N) & (p >= 0) & (p < N); out[q[ok], p[ok]] = a[j[ok], i[ok]]; return out
def pieces(m):
    left, out = {(int(j), int(i)) for j, i in zip(*np.nonzero(m))}, []
    while left:
        todo = [left.pop()]; piece = set(todo)
        while todo:
            j, i = todo.pop(); more = {(j + b, i + a) for b in (-1, 0, 1) for a in (-1, 0, 1)} & left; left -= more; piece |= more; todo += more
        out.append(piece)
    return sorted(out, key=len, reverse=True)
def mask(p): m = np.zeros((N, N), bool); m[tuple(np.array(list(p)).T)] = True; return m
def whole(a, least=8):
    a = a.copy()
    for p in pieces(on(a))[1:]:
        if len(p) < least: a[tuple(np.array(list(p)).T)] = 0
    return a
def sheet(name, x0):
    """The parts of a finished picture, each where it belongs."""
    s = pic(LUNA / f'lunaris-{name}.webp'); out = []
    for k in range(0, len(s), HIGH): a = none(); a[4:198, x0:x0 + s.shape[1]] = s[k:k + HIGH]; out.append(a)
    return out

her = sheet('sitting', 32); tails, heads = her[:5], her[10:14]; tail, head = tails[2], on(heads[0])
SETS = {'socks': 'Pajamas', 'bare': 'Pajamas-Barefoot'}
F = {v: {p.stem[3:]: pic(p) for p in (ART / f'Outfits/{d}/Frames').glob('*.png')} for v, d in SETS.items()}

# Her socks next to her, standing where her boots do: first the one with the print, then the other.
told = dots(ART / 'Lunaris Pajama Barefoot.jpg'); a, b = (only(told, mask(p)) for p in sorted(pieces(on(told) & box((100, 152, 146, 192))), key=min)[:2])
STANDS = int(np.argwhere(on(pic(ART / 'Outfits/Barefoot, boots beside 200px.png')) & (x < 50) & (y < 160))[:, 0].max())
def stands(a, left): q = np.argwhere(on(a)); return moved(a, int(left - q[:, 1].min()), int(STANDS - q[:, 0].max()))
print_, other = stands(a, 21), stands(b, 38); pile = over(print_, other)

def no_tail(a):
    """It moves by itself. Her sleeve is in front of it, and about as dark at its edge."""
    a = a.copy(); c = a.astype(int); red = c[..., 0] - c[..., 1]; d = near(a, tail)
    # A dot next to it is a bit of it too, in a pose where it was drawn that much off.
    t = np.pad(on(tail), 1); by = (t[:-2, 1:-1] | t[2:, 1:-1] | t[1:-1, :-2] | t[1:-1, 2:]) & (red < 60)
    a[((y < 118) & on(tail) & (x >= 128) & (d < 70)) | ((y >= 86) & (y < 140) & ((x >= 138) & (on(tail) | by) | on(tail) & (d < 25) & (red < 60)))] = 0; return a
def body(a, rain=False):
    """Without her head and tail. What's behind her head shows when that drops, so it goes on the way it is next to it."""
    a = no_tail(a); a[head] = 0; left = head.copy()
    for _ in range(3):
        fill, done = a.copy(), left.copy()
        for j, i in zip(*np.nonzero(left)):
            for dj, di in ((-1, 0), (0, -1), (0, 1)):
                if not left[j + dj, i + di]: fill[j, i] = a[j + dj, i + di]; done[j, i] = False; break
        a, left = fill, done
    if rain:
        for j, i in zip(*np.nonzero(left & (y < 60))): a[j, i] = a[j - 1, i]
    else: a[y < 80] = 0
    p = np.pad(on(a), 1).astype(int); a[sum(np.roll(p, (j, i), (0, 1)) for j in (-1, 0, 1) for i in (-1, 0, 1) if j or i)[1:-1, 1:-1] < 2] = 0
    return a
def save(name, parts, crop):
    x0, y0, x1, y1 = crop
    for k, p in enumerate(parts):
        q = p.copy(); q[y0:y1, x0:x1] = 0
        if on(q).any(): print(name, 'cut off:', k, np.argwhere(on(q))[:3].tolist())
    write(name, np.concatenate([p[y0:y1, x0:x1] for p in parts]))
def write(name, a): to = LUNA / f'lunaris-{name}.webp'; Image.fromarray(a).save(to, 'WEBP', lossless=True, quality=100, method=6); print(to.name, a.shape[1], 'wide,', len(a) // HIGH, 'parts,', to.stat().st_size // 1024, 'KB')

# ---- sitting
bodies = {}
for v, f in F.items():
    up, down = body(f['Umbrella'], True), body(f['No umbrella']); low = y >= 150
    left, right = (only(f['No umbrella'], low & m) for m in (x < 76, (x >= 76) & (x < 110)))
    swing = lambda a, by, top: moved(a, np.array([round(min(1, max(0, (j - top) / 40)) * by) for j in range(N)]), 0)
    legs = [over(left, right), over(swing(left, -3, 152), right), over(left, swing(right, 2, 156))]
    for a in (up, down): a[low & (x < 110)] = 0
    toes = legs[0].copy()
    for m, dx, dy in ((box((36, 166, 47, 186)), 0, -1), (box((74, 188, 91, 198)), *((-1, 0) if v == 'socks' else (0, -1)))):
        t = only(legs[0], m)
        # What they leave behind only shows where there's more of the foot next to it.
        if dy < 0: t = only(t, on(t) & (~on(legs[0]) | np.roll(on(t), -1, 0) | ~np.roll(on(legs[0]), -1, 0)))
        gone = on(t) & ~(np.roll(on(legs[0]), -1, 0) if dy < 0 else np.zeros((N, N), bool)); toes[gone] = 0; toes = over(toes, moved(t, dx, dy))
    poses = [body(f[n]) for n in ('Hug 4', 'Kneel 4', 'Hug 1', 'Hug 2', 'Hug 3', 'Kneel 1', 'Kneel 2', 'Kneel 3')]
    bodies[v] = [*tails, *legs, up, down, *heads]
    if v == 'bare':
        # Kneeling she's drawn that much higher, and her socks stay on the edge.
        rise = lambda a: max(0, int(np.argwhere(on(a) & (x >= 32) & (x < 120))[:, 0].max()) - 148)
        up, down = over(pile, up), over(pile, down); poses = [over(moved(pile, 0, rise(p) if k in (1, 6, 7) else 0), p) for k, p in enumerate(poses)]
    save('pajamas' if v == 'socks' else 'pajamas-bare', [*tails, *legs, up, down, *heads, toes, *poses], (32 if v == 'socks' else 20, 4, 176, 198))

# ---- her socks off, and on
s, b = F['socks'], F['bare']; hold = s['Holds']; c = hold.astype(int)
held = only(hold, (x < 49) & (y >= 103) & (y < 141) & (c[..., 0] - c[..., 2] < 90) & on(hold)); held = only(held, mask(pieces(on(held))[0])); hand = only(hold, ~on(held))
pics = {
    'socks 1': s['Hug 1'], 'socks 2': s['Hug 2'], 'one sock': s['One sock'], 'other sock': over(other, s['Other sock']), 'holds': over(other, hold),
    'drops': over(other, hand, moved(held, -3, 6)), 'lets go': over(pile, hand), 'bare 2': over(pile, b['Hug 2']), 'bare 1': over(pile, b['Hug 1']), 'bare kick': over(pile, b['Kick']), 'kick': s['Kick'],
}
AWAKE, SHUT, HAPPY = 0, 1, 2; names = list(pics)
play = {
    'socks off': [['socks 1', 90, AWAKE, 2], ['socks 2', 260, AWAKE, 0], ['one sock', 420, AWAKE, 1], ['other sock', 420, AWAKE, 1], ['holds', 420, AWAKE, 0], ['drops', 90, AWAKE, 0], ['lets go', 260, AWAKE, 1], ['bare kick', 420, HAPPY, 0], ['bare 2', 200, HAPPY, 0], ['bare 1', 90, AWAKE, 2]],
    'socks on': [['bare 1', 90, AWAKE, 2], ['bare 2', 260, AWAKE, 0], ['lets go', 220, AWAKE, 1], ['drops', 90, AWAKE, 0], ['holds', 360, AWAKE, 0], ['other sock', 420, AWAKE, 1], ['one sock', 420, AWAKE, 1], ['kick', 420, HAPPY, 0], ['socks 2', 200, HAPPY, 0], ['socks 1', 90, AWAKE, 2]],
}
save('pajamas-change', [*bodies['socks'], *(body(a) for a in pics.values())], (8, 4, 176, 198))
(LUNA / 'lunaris-pajamas.json').write_text('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps([[names.index(n), *more] for n, *more in l])}' for k, l in play.items()) + '\n}\n', 'utf8', newline='\n')

# ---- asleep
nap = pic(LUNA / 'lunaris-nap.webp'); nap = [nap[k:k + HIGH] for k in range(0, len(nap), HIGH)]; W = nap[0].shape[1]
def lies(a, dx, dy):
    out = np.zeros((HIGH, W, 4), np.uint8); j, i = np.nonzero(on(a)); q, p = j + dy, i + dx; ok = (q >= 0) & (q < HIGH) & (p >= 0) & (p < W)
    if not ok.all(): print('asleep, cut off:', (~ok).sum())
    out[q[ok], p[ok]] = a[j[ok], i[ok]]; return out
def change(a, was, now):
    """What's different about her between two pictures she has, on one in which she wears something else."""
    a = a.copy(); mine = (near(a, was) < 30) & (near(was, now) > 0); c = now.astype(int); cloth = on(now) & (c[..., :3].max(2) < 62) & (c[..., 0] - c[..., 2] < 4); a[mine & ~cloth] = now[mine & ~cloth]; return a
legs, tops = [np.zeros((HIGH, W, 4), np.uint8)], []
ly, lx = np.mgrid[:HIGH, :W]
# Her tail comes over her hip from behind, where her pants begin, two dots above her and with an edge. What would be behind her is left out.
back = on(lies(F['socks']['Sleep'], -8, 1)); back = np.where(back.any(0), back.argmax(0), 999) - 2
bed = []
for t in nap[:9]:
    t = np.roll(t, (-9, 22), (0, 1)); t[(ly < back) | ((ly < 110) & (lx > 79))] = 0; t[(ly == back) & on(t)] = (34, 18, 28, 255); bed.append(t)
# Where her shirt ends. All that her tail lies on is drawn before it.
HEM = 77
under = (lx < HEM) | ((lx < 98) & (ly >= 127)) | np.any([on(t) for t in bed], 0)
for v, f in F.items():
    sleep, drowsy = lies(f['Sleep'], -8, 1), lies(f['Drowsy'], -9, 1); low = only(sleep, under)
    if v == 'bare':
        # Her socks are behind her feet, a bit farther back.
        q = np.argwhere(on(pile)); p = lies(pile, int(2 - q[:, 1].min()), int(139 - q[:, 0].max())); p[np.cumsum(on(low), 0) > 0] = 0; p[:, ~on(low).any(0)] = 0; p[:, :17] = 0; low = over(p, low)
    legs.append(low); rest, up = only(sleep, ~under), only(drowsy, ~under)
    # Yawning her head goes down by one, over what's below it.
    nods = (lx >= 100) & (ly < 112); down = over(only(up, ~nods), np.roll(only(up, nods), 1, 0))
    tops += [rest, change(rest, nap[13], nap[14]), change(rest, nap[13], nap[15]), up, down]
# The handle's behind her, and her legs are thinner here.
rain = nap[9].copy(); rain[140:, :120] = 0
write('pajamas-nap', np.concatenate([*bed, rain, *legs, *tops]))

# ---- stretching
air = sheet('stretch', 8); big = on(air[2]); closed = pic(ART / 'Umbrella closed 200px.png'); plain = pic(ART / 'Outfits/Boots 200px.png')
closed = only(closed, near(closed, plain) > 0); closed = only(closed, mask(pieces(on(closed))[0]))
HEM, legs, tops = 128, [closed], []
for v, f in F.items():
    def dry(a):
        # With her hand in front of it, only what really is the umbrella goes.
        a = a.copy(); a[on(closed) & ((near(a, closed) < 40) | (x > 142))] = 0; c = a.astype(int); a[(x > 118) & (y > 150)] = 0
        a[on(air[2]) & ((x >= 138) | ((near(a, air[2]) < 25) & (c[..., 0] - c[..., 1] < 60)))] = 0; return whole(a)
    p = {n: dry(f[f'Stretch {n}']) for n in (1, 2, 3, 4)}; low = only(p[2], (y >= HEM) & (x < 160)); legs.append(over(pile, low) if v == 'bare' else low)
    top = {n: only(a, (y < HEM) | ((near(a, low) > 24) & on(a) & (n == 4) & (x > 104))) for n, a in p.items()}
    def taller(a, by):
        w = 118; up = np.roll(only(a, y < w), -by, 0)
        if by > 0: up[w - by:w] = a[w - 1]
        return over(only(a, y >= w), up) if by > 0 else over(only(a, y >= w - by), up)
    rub = whole(top[4]); shut = over(only(f['No umbrella'], ~head), heads[1]); fist = (x >= 73) & (x <= 88) & (y >= 73) & (y <= 87) & on(rub) & (near(rub, shut) > 14); lower = rub.copy(); lower[fist] = shut[fist]; lower = over(lower, moved(only(rub, fist), 0, 1))
    tops += [top[2], taller(top[1], -2), top[1], taller(top[1], 1), top[3], taller(top[3], 1), rub, lower]
save('pajamas-stretch', [*air[:5], *legs, *tops], (8, 4, 176, 198))

if len(sys.argv) > 1:
    for name in ('pajamas', 'pajamas-bare', 'pajamas-change', 'pajamas-nap', 'pajamas-stretch'):
        s = pic(LUNA / f'lunaris-{name}.webp'); w = s.shape[1]; l = [s[k:k + HIGH] for k in range(0, len(s), HIGH)]; im = Image.new('RGB', (8 * w * 2, -(-len(l) // 8) * HIGH * 2), (92, 104, 130))
        for k, a in enumerate(l): q = Image.fromarray(a).resize((w * 2, HIGH * 2), 0); im.paste(q, (k % 8 * w * 2, k // 8 * HIGH * 2), q)
        im.save(Path(sys.argv[1]).with_name(f'{name} look.png'))
