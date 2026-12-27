"""Lunaris's faces: makes src/luna/lunaris-faces.webp out of the pictures in art/Lunaris Pixel, for when she sits.

    python scripts/faces.py [a picture to look at them in]

They're all the same head in the same place, so one sheet goes with anything she wears. It has a piece of WIDE by HIGH dots for each, one below the
other in the order of FACES, and its top left corner is at LEFT, TOP of the usual 144 dots. Only what's different from her usual face is taken from
a picture. src/luna/sitting.ts and src-tauri/src/sitting.rs lay it over her where her head would be, and know them by number, from 4 on."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent.parent
where, sys.argv = sys.argv[1:2], sys.argv[:1]
from changing import ART, N, near, pieces, x, y

FACES = ['Surprised', 'Surprised B', 'Pouting', 'Humming', 'Humming B', 'Wink', 'Blep', 'Blushing Shy', 'Embarrassed', 'Flirty', 'Flirty B', 'Flustered', 'Gremlin', 'Smug', 'Smug B', 'Starry Eye']
X, Y, WIDE, HIGH, CROP = 60, 28, 92, 62, (32, 4)
c = json.loads((HERE / 'scripts/lunaris/sitting.json').read_text('utf8'))
base = np.asarray(Image.open(ART / 'Umbrella closed 200px.png').convert('RGBA')).copy()
head = np.zeros((N, N), bool)
for x0, y0, x1, y1 in c['head']['in']: head[y0:y1, x0:x1] = True
#: Above this row there's nothing but her ears, which can be anywhere.
EARS = 60


def dots(name):
    p = np.asarray(Image.open(ART / f'Lunaris Face {name}.jpg').convert('RGB')).astype(float); k = p.shape[0] / N
    at = lambda v: slice(int((v + .3) * k), int((v + .7) * k) + 1)
    a = np.array([[np.median(p[at(j), at(i)].reshape(-1, 3), 0) for i in range(X, X + WIDE)] for j in range(Y, Y + HIGH)])
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; on = ~((g > 90) & (g > r * 1.3) & (g > b * 1.3))
    # Green that got into the edge. What's yellow in her eyes is as red as it is green.
    a[..., 1] = np.where(g > np.maximum(r, b) + 3, np.maximum(r, b), g)
    out = np.zeros((N, N, 4), np.uint8); out[Y:Y + HIGH, X:X + WIDE][on] = np.dstack([a.round(), np.full(on.shape, 255)]).astype(np.uint8)[on]
    return out


sheet, says = [], []
for name in FACES:
    a = dots(name); area = head | ((y < EARS) & (y >= Y) & (x >= X) & (x < X + WIDE)); was = base[..., 3] > 0; on = a[..., 3] > 0
    off = np.where(was & on, near(a, base), np.where(was != on, 255, 0)); skin = was & on & (y > 62) & (base[..., 0] > 170) & (base[..., 2] < 130); d = a[..., :3].astype(int) - base[..., :3]
    # A blush is only a bit redder than her skin.
    mark = area & ((off > 34) | (skin & (d[..., 0] - d[..., 1] > 9) & (off > 9)))
    # A few dots that are a bit off by themselves are only the JPG.
    new = np.zeros((N, N), bool)
    for piece in pieces(mark):
        t = tuple(np.array(list(piece)).T)
        if len(piece) > 3 or off[t].max() > 90: new[t] = True
    # Next to what has changed it doesn't take as much.
    for _ in range(2):
        p = np.pad(new, 1); by = p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]; new |= by & area & (off > 14)
    out = np.where((area & (head | new) & was)[..., None], base, 0).astype(np.uint8); out[new] = a[new]
    g = out.astype(int); out[(y < EARS) & new & on & (g[..., 1] > g[..., 0] - 4) & (g[..., 1] > g[..., 2] + 8), :3] = (38, 22, 28)
    # Her ears are only there where the picture has them.
    out[(y < EARS) & new & ~on] = 0
    out[~head & ~new] = 0
    q = out.copy(); q[Y:Y + HIGH, X:X + WIDE] = 0; assert not q.any(), name
    sheet.append(out[Y:Y + HIGH, X:X + WIDE]); says.append(f'{name} {int(new.sum())}')
TO = HERE / 'src/luna/lunaris-faces.webp'
Image.fromarray(np.concatenate(sheet)).save(TO, 'WEBP', lossless=True, quality=100, method=6)
print(TO.name, f'{WIDE} x {HIGH} from {X - CROP[0]}, {Y - CROP[1]}, {len(sheet)} faces, {TO.stat().st_size // 1024} KB;', 'dots that change:', ', '.join(says))
if where:
    look = Image.new('RGBA', (4 * WIDE * 5, 4 * (HIGH + 30) * 5), (92, 104, 130, 255)); body = base.copy(); body[head] = 0
    for i, f in enumerate(sheet):
        q = Image.fromarray(body[Y:Y + HIGH + 30, X:X + WIDE]); q.alpha_composite(Image.fromarray(f)); q = q.resize((q.width * 5, q.height * 5), 0); look.paste(q, (i % 4 * WIDE * 5, i // 4 * (HIGH + 30) * 5), q)
    look.save(where[0])
