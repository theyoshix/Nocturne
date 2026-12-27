"""Lunaris takes her boots and socks off, and puts them on again: makes the pictures for that out of the ones in art/Lunaris Pixel, and says
in what order they go.

    python scripts/changing.py && python scripts/sitting.py scripts/lunaris/sitting-change.json

Lunaris Change 0 is the kick that gets rid of the first boot, 3 is her pulling at the second, 1b, 1d and 1c are that one coming off, and with 2 she
puts it down. 7 is her leaning back. 4 and 5 are her socks, one after the other, and with 6 she puts them away. Everything's 200 dots wide, and
what's the same as in the pictures she already has is taken from those, or it would flicker. src/luna/lunaris-change.json has the order: a
picture, for how many milliseconds, which face, and how many dots her head's down. src/luna/sitting.ts and src-tauri/src/sitting.rs play it."""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent.parent
ART, OUT = HERE.parent / 'art/Lunaris Pixel', HERE.parent / 'art/Lunaris Pixel/Outfits/Changing'
N = 200
y, x = np.mgrid[:N, :N]


def have(name):
    return np.asarray(Image.open(ART / f'Outfits/{name} 200px.png').convert('RGBA')).copy()


def near(a, b):
    return np.abs(a[..., :3].astype(int) - b[..., :3]).max(2)


def pieces(mask):
    """Everything that hangs together, largest first."""
    left, out = {(int(j), int(i)) for j, i in zip(*np.nonzero(mask))}, []
    while left:
        todo = [left.pop()]; piece = set(todo)
        while todo:
            j, i = todo.pop()
            more = {(j + b, i + a) for b in (-1, 0, 1) for a in (-1, 0, 1)} & left; left -= more; piece |= more; todo += more
        out.append(piece)
    return sorted(out, key=len, reverse=True)


def snapped(rgb):
    """The nearest of her colors, where how light it is counts most: that's what a JPG gets right."""
    way = np.array([[.6, 1.2, .2], [.5, -.25, -.25], [-.25, -.25, .5]]).T
    return HUES[np.argmin(((rgb[:, None].astype(float) @ way - HUES[None].astype(float) @ way) ** 2).sum(2), 1)]


def dots(name, base):
    """One of the pictures on green, in the colors of the one it was made from."""
    p = np.asarray(Image.open(ART / f'Lunaris Change {name}.jpg').convert('RGB')).astype(float); k = p.shape[0] / N
    at = lambda v: slice(int((v + .3) * k), int((v + .7) * k) + 1)
    a = np.array([[np.median(p[at(j), at(i)].reshape(-1, 3), 0) for i in range(N)] for j in range(N)])
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    on = ~((g > 90) & (g > r * 1.3) & (g > b * 1.3))
    a[..., 1] = np.where(g > np.maximum(r, b) + 4, np.maximum(r, b), g)
    same = on & (base[..., 3] > 0) & (near(a, base) < 40)
    # Skin, socks and boots are each off in their own way.
    full = np.dstack([a, np.ones((N, N))]); a = np.clip(full @ np.linalg.lstsq(full[same], base[same][:, :3].astype(float), rcond=None)[0], 0, 255)
    out = np.zeros((N, N, 4), np.uint8); out[on] = np.dstack([a.round(), np.full((N, N), 255)]).astype(np.uint8)[on]
    # What never moves is taken from there. Not her arms and legs: black on black nobody could tell where they used to be, and it would show through.
    straight = name in ('0', '7'); both = on & (base[..., 3] > 0); far = np.where(both, np.minimum(near(a, base), 60), np.where(on | (base[..., 3] > 0), 60, 0)).astype(float)
    around = sum(np.roll(far, (j, i), (0, 1)) for j in (-2, -1, 0, 1, 2) for i in (-2, -1, 0, 1, 2)) / 25
    stays = ((y < 97) & (x < 108)) | ((y >= 130) & (x >= 109) & (x < 117)) if straight else (y < 93) | ((y >= 130) & (x >= 109))
    stays |= (base[..., 0].astype(int) - base[..., 2] > 45) & ((y >= 128) & (x >= 86) | (name == '6'))
    keep = both & stays & (far < 40) & (around < 15); out[keep] = base[keep]
    # Skin is smeared into what's next to it, so there it's the nearest color that she has.
    p = out[..., :3].astype(int); skin = on & (p[..., 0] - p[..., 2] > 45) & (y > 95); by = sum(np.roll(skin, (j, i), (0, 1)) for j in (-1, 0, 1) for i in (-1, 0, 1)) > 0
    # Only at an edge: in the middle of it that would make it speckled.
    l = np.where(on, p.sum(2) / 3, np.nan); l = np.stack([np.roll(l, (j, i), (0, 1)) for j in (-1, 0, 1) for i in (-1, 0, 1)]); edge = np.nanmax(np.where(np.isnan(l), 0, l), 0) - np.nanmin(np.where(np.isnan(l), 0, l), 0) > 34
    at = on & by & ~keep & edge & (y > 95); out[at, :3] = snapped(out[at, :3])
    for piece in pieces(out[..., 3] > 0)[1:]:
        if len(piece) < 12:
            for j, i in piece: out[j, i] = 0
    return out


def over(*all):
    out = all[0].copy()
    for a in all[1:]: out[a[..., 3] > 0] = a[a[..., 3] > 0]
    return out


def moved(a, dx, dy):
    out = np.zeros_like(a); at = a[..., 3] > 0; j, i = y[at] + dy, x[at] + dx; ok = (j >= 0) & (j < N) & (i >= 0) & (i < N)
    out[j[ok], i[ok]] = a[at][ok]
    return out


def only(a, mask):
    return np.where(mask[..., None], a, 0).astype(np.uint8)


HUG = 'In-betweens/{}, hugging knees {} of 3'
boots, socks, bare = (have(HUG.format(n, 2)) for n in ('Boots', 'Socks', 'Barefoot'))
beside = {n: have(HUG.format(n, 2) + ', boots beside') for n in ('Socks', 'Barefoot')}
# Her colors: skin and what's drawn around it, from a picture that's right.
legs = bare[95:][bare[95:, :, 3] > 0][:, :3]
HUES = np.array(Image.fromarray(legs[None]).quantize(28, Image.MEDIANCUT, kmeans=8).convert('RGB'))[0]; HUES = np.unique(HUES, axis=0)
c = {n: dots(n, b) for b, names in ((boots, ('0', '1', '1b', '1c', '1d', '2', '3', '7')), (socks, ('4', '5')), (bare, ('6',))) for n in names}

def whole(a, least=8):
    """Without the crumbs."""
    out = a.copy()
    for piece in pieces(out[..., 3] > 0)[1:]:
        if len(piece) < least:
            for j, i in piece: out[j, i] = 0
    return out
def shorter(a, seed, at, by):
    """Those boots are taller than hers, so a piece of the shaft goes: everything below `at` moves up along it, over what's there."""
    dx, dy = by; far = (x - at[0]) * dx + (y - at[1]) * dy; dark = (a[..., 3] > 0) & (a[..., 0].astype(int) - a[..., 2] < 45) & (far < 0)
    todo, low = [seed], np.zeros((N, N), bool)
    while todo:
        i, j = todo.pop()
        if 0 <= i < N and 0 <= j < N and dark[j, i] and not low[j, i]: low[j, i] = True; todo += [(i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)]
    assert low.sum() > 200, 'that isn’t a boot'
    out = a.copy(); out[low] = 0; return whole(over(out, moved(only(a, low), dx, dy)))
tall = c['2']
for n, *how in ('3', (50, 140), (60, 136), (3, -4)), ('1b', (42, 141), (53, 137), (3, -4)), ('1d', (40, 133), (52, 129), (3, -4)), ('1c', (36, 128), (46, 128), (5, -2)), ('2', (28, 138), (33, 126), (0, -5)): c[n] = shorter(c[n], *how)

# The first boot's off by then, so her other foot's the one from 3.
def bare_of_boot(a, near=57):
    """`near` is how far to the left it goes, which is less where her other boot's close."""
    m = (x <= 83) & (y >= 141) & (x >= np.select([y <= 143, y <= 151, y <= 154], [71, max(near, 66) + (near > 57) * 4 * (y <= 146), max(near, 58)], 57)); out = np.where(m[..., None], c['3'], a).astype(np.uint8)
    for piece in pieces(out[..., 3] > 0)[1:]:
        if len(piece) < 30:
            for j, i in piece: out[j, i] = 0
    return out
off = {'b': bare_of_boot(boots, 65), **{n: bare_of_boot(c[n]) for n in ('1b', '1c', '1d', '2', '7')}}

# A boot by itself: the one she's putting down, without her fingers.
one = only(tall, (x < 41) & (y > 113) & (y < 146))
r, g, b = (one[..., i].astype(int) for i in range(3)); hand = (one[..., 3] > 0) & (r - b > 22)
one[(one[..., 3] > 0) & (y < 117) & (x > 32)] = 0; one[hand] = 0
dark, line = np.array([40, 40, 45, 255], np.uint8), np.array([20, 18, 24, 255], np.uint8)
shaft = (x >= 27) & (x <= 38) & (y >= 117) & (y <= 122) & (one[..., 3] == 0); one[shaft] = dark
one[(y == 116) & (x >= 28) & (x <= 38)] = line; one[(x == 39) & (y >= 117) & (y <= 122)] = line
at = np.argwhere(one[..., 3] > 0); (top, left), (end, right) = at.min(0), at.max(0)
boot = Image.fromarray(whole(np.delete(one, np.s_[top + 4:top + 9], 0))[top:end - 4, left:right + 1])
def stands(turn=0, cx=38, cy=134.5):
    """That boot anywhere, with its middle there."""
    q = boot.rotate(turn, Image.NEAREST, expand=True); a = Image.new('RGBA', (N, N)); a.paste(q, (round(cx - q.width / 2), round(cy - q.height / 2))); return np.asarray(a)
first = stands()
# Pulling harder, her arms and that boot go along, but not her head nor the foot she sits with.
arms = (y >= 100) & (x < 96) & ~((y >= 141) & (x >= np.select([y <= 146, y <= 151], [71, 66], 57)))
tug = c['3'].copy(); tug[arms] = 0; tug = over(tug, moved(only(c['3'], arms), -1, 0)); seam = (tug[..., 3] == 0) & (c['3'][..., 3] > 0) & ~np.roll(arms, -1, 1) & arms; tug[seam] = c['3'][seam]
# The two of them, from the picture without her foot in front, and with her socks in them.
def pair(name):
    a = have(f'{name}, boots beside'); b = have(name); return only(a, (a[..., 3] > 0) & ((near(a, b) > 0) | (b[..., 3] == 0)) & (x < 62))
two, full = pair('Socks'), pair('Barefoot')
sock = only(c['6'], (x < 47) & (y > 103)); r, g, b = (sock[..., i].astype(int) for i in range(3)); sock[r - b > 40] = 0
for piece in pieces(sock[..., 3] > 0)[1:]:
    for j, i in piece: sock[j, i] = 0
empty = c['6'].copy(); empty[sock[..., 3] > 0] = 0

pics = {
    'boots 1': have(HUG.format('Boots', 1)), 'boots 2': boots,
    **{f'kick {i}': over(stands(i * 72 % 360, 30 - 14 * i / 5 + 22 * (i / 5) ** 2, 92 - 150 * (i / 5) * (1 - i / 5) + 42.5 * i / 5), c['0']) for i in range(6)},
    'one off': over(first, off['b']), 'pulls': over(first, c['3']), 'pulls harder': over(first, tug),
    'pop': over(first, off['1b']), 'drops': over(first, off['1d']), 'lifts': over(first, off['1c']), 'puts down': over(first, off['2']),
    'socks 1': have(HUG.format('Socks', 1) + ', boots beside'), 'socks 2': beside['Socks'],
    'leans': over(two, off['7']), 'wiggles': over(two, off['7']),
    'one sock': over(two, c['4']), 'other sock': over(two, c['5']), 'bare': over(two, bare), 'holds': over(two, c['6']), 'stuffs': over(only(moved(sock, 6, 13), y < 128), two, empty),
    'bare 1': have(HUG.format('Barefoot', 1) + ', boots beside'), 'bare 2': beside['Barefoot'],
}
# Her toes, one dot up.
toes = only(off['7'], (x < 49) & (y < 137)); rest = off['7'].copy(); tip = toes[..., 3] > 0; tip &= x < 41; rest[tip] = 0
pics['wiggles'] = over(two, rest, moved(only(off['7'], tip), 0, -1))

# With her arm straight, the tail's behind it. It moves by itself, so here it goes, and her sleeve ends in a line of its own.
FRONT = [124, 118, 142, 141]
straight = [n for n in pics if n.startswith('kick') or n in ('leans', 'wiggles')]
for n in straight:
    a = pics[n]; red = a[..., 0].astype(int) - a[..., 2]
    for j in range(FRONT[1], FRONT[3]):
        i = 124
        while i < 139 and a[j, i, 3] and red[j, i] < 5: i += 1
        # Down to the cuff it goes straight, where the picture has the tail in front of it.
        if 131 <= j <= 137 and i < 139: a[j, i - 1:139] = a[j, i - 3]; i = 139
        if a[j, i, 3] or i == 139: a[j, i:] = 0; a[j, i - 1] = (28, 27, 30, 255)

AWAKE, SHUT, HAPPY = 0, 1, 2
kick = [[f'kick {i}', 45, HAPPY, 0] for i in range(5)] + [['kick 5', 420, HAPPY, 0]]
tug = [['pulls', 150, AWAKE, 0], ['pulls harder', 90, SHUT, 1]] * 3 + [['pulls', 420, AWAKE, 0], ['pulls harder', 70, SHUT, 1], ['pulls', 60, SHUT, 0], ['pulls harder', 240, SHUT, 1]]
play = {
    'boots off': [['boots 1', 90, AWAKE, 2], ['boots 2', 420, AWAKE, 0], ['boots 2', 130, AWAKE, 1], *kick, ['one off', 260, AWAKE, 0], *tug,
                  ['pop', 170, HAPPY, 0], ['drops', 170, HAPPY, 1], ['lifts', 300, HAPPY, 0], ['puts down', 340, AWAKE, 0], ['socks 2', 200, AWAKE, 1], ['leans', 300, HAPPY, 0], *[['wiggles', 130, HAPPY, 0], ['leans', 130, HAPPY, 0]] * 3,
                  ['leans', 200, HAPPY, 0], ['socks 2', 110, AWAKE, 1], ['socks 1', 90, AWAKE, 2]],
    'socks off': [['socks 1', 90, AWAKE, 2], ['socks 2', 260, AWAKE, 0], ['one sock', 420, AWAKE, 1], ['other sock', 420, AWAKE, 1], ['bare', 180, AWAKE, 0], ['holds', 420, AWAKE, 0], ['stuffs', 260, AWAKE, 1], ['bare 2', 420, HAPPY, 0], ['bare 1', 90, AWAKE, 2]],
    'socks on': [['bare 1', 90, AWAKE, 2], ['bare 2', 260, AWAKE, 0], ['stuffs', 220, AWAKE, 1], ['holds', 360, AWAKE, 0], ['bare', 160, AWAKE, 0], ['other sock', 420, AWAKE, 1], ['one sock', 420, AWAKE, 1], ['socks 2', 380, HAPPY, 0], ['socks 1', 90, AWAKE, 2]],
    'boots on': [['socks 1', 90, AWAKE, 2], ['socks 2', 260, AWAKE, 0], ['puts down', 280, AWAKE, 0], ['lifts', 240, AWAKE, 0], ['drops', 220, AWAKE, 1], ['pulls', 260, AWAKE, 0], ['pulls harder', 110, SHUT, 1], ['pulls', 200, AWAKE, 0], ['one off', 320, AWAKE, 1], ['boots 2', 420, HAPPY, 0], ['boots 1', 90, AWAKE, 2]],
}
OUT.mkdir(parents=True, exist_ok=True)
names = list(pics)
for n, a in pics.items(): Image.fromarray(a).save(OUT / f'{n} 200px.png')
told = json.loads((HERE / 'scripts/lunaris/sitting-change.json').read_text('utf8')) if (HERE / 'scripts/lunaris/sitting-change.json').exists() else {}
told |= {'like': 'sitting.json', 'to': '../../src/luna/lunaris-change.webp', 'crop': [8, 4, 176, 198], 'wiggle': None, 'poses': None, 'between': None, 'beside': None, 'front': {'in': FRONT, 'of': straight}, 'scene': [f'../../../art/Lunaris Pixel/Outfits/Changing/{n} 200px.png' for n in names]}
(HERE / 'scripts/lunaris/sitting-change.json').write_text(json.dumps(told, indent=1) + '\n', 'utf8', newline='\n')
lines = ',\n'.join(f'  {json.dumps(k)}: {json.dumps([[names.index(n), *more] for n, *more in v])}' for k, v in play.items())
(HERE / 'src/luna/lunaris-change.json').write_text('{\n' + lines + '\n}\n', 'utf8', newline='\n')
print(len(names), 'pictures,', {k: sum(f[1] for f in v) / 1000 for k, v in play.items()}, 'seconds')
