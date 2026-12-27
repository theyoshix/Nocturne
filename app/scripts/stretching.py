"""Lunaris stretches: makes src/luna/lunaris-stretch.webp out of the pictures in art/Lunaris Pixel, and says in what order they go.

    python scripts/stretching.py

Lunaris Stretch 2 is how it begins and ends, 1 is all the way up, 3 leans to one side, and 4 is her rubbing an eye. Only her upper body is taken from
those, so it goes with anything she wears. The parts are as large as those of her changing, one below the other: five tails, her legs and skirt in
boots, socks and nothing, and then her upper bodies by the names below. src/luna/lunaris-stretch.json has the order: an upper body, for how many
milliseconds, and which tail. src/luna/sitting.ts and src-tauri/src/sitting.rs play it."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent.parent
sys.argv = sys.argv[:1]
from changing import ART, N, have, moved, near, only, over, pieces, whole, x, y

X0, Y0, X1, Y1 = 8, 4, 176, 198
#: The first row that's her skirt and not her hoodie.
HEM = 128
bases = {'boots': have('Boots'), 'socks': have('Socks, boots beside'), 'bare': have('Barefoot, boots beside')}
base = bases['boots']
# In her boots she has the umbrella with her, closed.
with_it = np.asarray(Image.open(ART / 'Umbrella closed 200px.png').convert('RGBA')).copy()


def dots(n):
    p = np.asarray(Image.open(ART / f'Lunaris Stretch {n}.jpg').convert('RGB')).astype(float); k = p.shape[0] / N
    at = lambda v: slice(int((v + .3) * k), int((v + .7) * k) + 1)
    a = np.array([[np.median(p[at(j), at(i)].reshape(-1, 3), 0) for i in range(N)] for j in range(N)])
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; on = ~((g > 90) & (g > r * 1.3) & (g > b * 1.3))
    a[..., 1] = np.where(g > np.maximum(r, b) + 3, np.maximum(r, b), g)
    out = np.zeros((N, N, 4), np.uint8); out[on] = np.dstack([a.round(), np.full((N, N), 255)]).astype(np.uint8)[on]
    # The edge of her skin is smeared into the green.
    p = out[..., :3].astype(int); off = np.pad(~on, 1); edge = on & (off[:-2, 1:-1] | off[2:, 1:-1] | off[1:-1, :-2] | off[1:-1, 2:])
    out[edge & (p[..., 1] > p[..., 2] + 14) & (p.sum(2) < 330), :3] = (72, 40, 44)
    # What's the same as when she sits is taken from there, or it would flicker.
    far = np.where(on & (base[..., 3] > 0), np.minimum(near(out, base), 60), 60).astype(float)
    around = sum(np.roll(far, (j, i), (0, 1)) for j in (-1, 0, 1) for i in (-1, 0, 1)) / 9
    keep = (far < 20) & (around < 9); out[keep] = base[keep]
    return out


pic = {n: dots(n) for n in (1, 2, 3, 4)}
# Her tail, without the ends of her hair that swing along with it when she sits.
sheet = np.asarray(Image.open(HERE / 'src/luna/lunaris-sitting.webp').convert('RGBA')); wide = sheet.shape[1]
tails = []
for k in range(5):
    a = np.zeros((N, N, 4), np.uint8); a[4:198, 176 - wide:176] = sheet[k * 194:k * 194 + 194]; big = np.zeros((N, N), bool); big[tuple(np.array(list(pieces(a[..., 3] > 0)[0])).T)] = True; tails.append(only(a, big))
tail = tails[2][..., 3] > 0

# Her legs, with what her hands and her arm hid.
hid = ((x >= 60) & (x < 90) & (y >= 120) & (y < 142)) | ((x >= 108) & (x < 143) & (y >= HEM) & (y < 150))
hid &= (near(base, pic[1]) > 14) | (base[..., 3] != pic[1][..., 3])
hid |= (x >= 118) & (x < 143) & (y >= 139) & (y < 150) & (base[..., 0].astype(int) - base[..., 2] > 40)
lum = lambda a: a[..., :3].astype(int).sum(2)
sock = (base[..., 3] > 0) & (y > 150) & (y < 164) & (base[..., 0].astype(int) >= base[..., 2]); skin = bases['bare']
def bare(a):
    """A leg without its sock, by how light it is."""
    m = (a[..., 3] > 0) & (a[..., 0].astype(int) >= a[..., 2]) & (a[..., 0].astype(int) - a[..., 2] < 40) & (y >= 129) & (x < 100); out = a.copy()
    from_, to = np.sort(lum(base)[sock]), skin[sock & (skin[..., 3] > 0)]; to = to[np.argsort(lum(to[None])[0], kind='stable')]
    for j, i in zip(*np.nonzero(m)):
        # Only its outline is dark.
        k = np.searchsorted(from_, lum(a[j:j + 1, i:i + 1])[0, 0]) / len(from_); inside = m[j - 1:j + 2, i - 1:i + 2].all()
        out[j, i] = to[min(len(to) - 1, int((max(k, .5) if inside else k) * len(to)))]
    return out
down = (y >= HEM) | ((x < 62) & (y >= 100)) | ((x >= 151) & (y >= 118))
legs = []
for n, a in bases.items():
    a = (with_it if n == 'boots' else a).copy(); s = pic[1] if n != 'bare' else bare(pic[1]); a[hid] = s[hid]
    # The near end of her tail doesn't swing.
    if n == 'bare':
        # A speck that's left from the sock.
        warm = (a[..., 3] > 0) & (a[..., 0].astype(int) - a[..., 2] > 60); by = sum(np.roll(warm, (j, i), (0, 1)) for j in (-1, 0, 1) for i in (-1, 0, 1))
        for j, i in zip(*np.nonzero((y >= HEM) & (y < 142) & ~warm & (by > 5) & (x < 100))): q = a[j - 1:j + 2, i - 1:i + 2]; a[j, i] = np.median(q[warm[j - 1:j + 2, i - 1:i + 2]], 0)
    # Specks of the sleeve that was in front of it.
    root = (x >= 119) & (x < 134) & (y >= 133) & (y < 139); red = (a[..., 3] > 0) & (a[..., 0].astype(int) - a[..., 2] > 5) & (lum(a) > 115)
    for j, i in zip(*np.nonzero(root & ~red & (a[..., 3] > 0) & (lum(a) > 105))): q = a[j - 1:j + 2, i - 1:i + 2]; a[j, i] = np.median(q[red[j - 1:j + 2, i - 1:i + 2]], 0)
    a[tail] = 0; legs.append(whole(only(a, down & ~(tail & (x >= 134)))))

top = lambda a: whole(only(a, ~down & ~tail))
def taller(a, by):
    """Stretched at her waist by a dot or two, or shorter."""
    w = 118
    up = np.roll(only(a, y < w), -by, 0)
    if by > 0: up[w - by:w] = a[w - 1]
    return over(only(a, y >= w), up) if by > 0 else over(only(a, y >= w - by), up)
arm = (x >= 108) & (x < 146) & (y >= HEM) & (y < 150) & hid & ~tail
# All of the sleeve that's in front of her tail, also where the two are as dark.
arm |= (x >= 119) & (x < 134) & (y >= 133) & (y < 139) & ~tail
rub = over(top(pic[4]), only(base, arm & (base[..., 3] > 0)))
# The same dots that her sitting picture gets where her tail goes behind her arm.
for i, j, hue in json.loads((HERE / 'scripts/lunaris/sitting.json').read_text('utf8'))['patch']: rub[j, i] = (*bytes.fromhex(hue), 255)
shut = have('Boots, eyes closed'); fist = (x >= 73) & (x <= 88) & (y >= 73) & (y <= 87) & ((near(pic[4], shut) > 14) | (shut[..., 3] == 0)) & (pic[4][..., 3] > 0)
lower = rub.copy(); lower[fist] = shut[fist]; lower = over(lower, moved(only(rub, fist), 0, 1))
up, lean, fists = top(pic[1]), top(pic[3]), top(pic[2])
tops = {'fists': fists, 'rises': taller(up, -2), 'up': up, 'higher': taller(up, 1), 'leans': lean, 'leans more': taller(lean, 1), 'rubs': rub, 'rubs down': lower}
at = list(tops).index
quiver = lambda a, b, n, ms=90: [s for i in range(n) for s in ([at(b), ms, 4], [at(a), ms, 3])]
stretch = [[at('fists'), 260, 2], [at('rises'), 90, 2], [at('up'), 420, 3], *quiver('up', 'higher', 4), [at('up'), 160, 3], [at('leans'), 460, 3], *quiver('leans', 'leans more', 3), [at('leans'), 380, 2], [at('up'), 170, 2], [at('rises'), 90, 1], [at('fists'), 200, 2]]
rubs = [[at('rubs'), 380, 2], *[s for _ in range(4) for s in ([at('rubs down'), 130, 1], [at('rubs'), 130, 1])], [at('rubs'), 300, 2]]
(HERE / 'src/luna/lunaris-stretch.json').write_text(json.dumps({'stretch': stretch, 'rubs': rubs}) + '\n', 'utf8')
parts = [*tails, *legs, *tops.values()]
for a in parts:
    q = a.copy(); q[Y0:Y1, X0:X1] = 0
    if q.any(): print('cut off', np.argwhere(q[..., 3])[:3].tolist())
TO = HERE / 'src/luna/lunaris-stretch.webp'
Image.fromarray(np.concatenate([a[Y0:Y1, X0:X1] for a in parts])).save(TO, 'WEBP', lossless=True, quality=100, method=6)
print(TO.name, f'{X1 - X0} x {Y1 - Y0}, {len(parts)} parts, {sum(s[1] for s in stretch)} and {sum(s[1] for s in rubs)} ms, {TO.stat().st_size // 1024} KB')
