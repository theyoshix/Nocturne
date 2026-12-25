"""Makes src/theater/skyline.webp, the city at the end of The Strip, from the two big pictures in ../art/Skyline (which aren't in the repo).

They're pixel art, 640 by 274, blown up and smeared by JPEG. This gets the real pixels back and works out what each of them is, so the city
can be lit by the music. Three pictures come out, below each other:
  1. the colors
  2. red: how much of it is light, green: what it is, times 40: 0 wall, 1 window, 2 neon, 3 warning light, 4 sign, 5 billboard, 6 sky
  3. red: a number of its own for every window, letter and tube, green and blue: where in its letter or billboard it is
"""
from pathlib import Path
from random import Random
import numpy as np
from PIL import Image

here = Path(__file__).resolve().parent
W, H, TOP, END = 640, 274, 40, 271

def pixels(path):
    a = np.asarray(Image.open(path).convert('RGB')); h, w = a.shape[:2]; out = np.zeros((H, W, 3), np.uint8)
    for y in range(H):
        for x in range(W):
            out[y, x] = np.median(a[int((y + .28) * h / H):int((y + .72) * h / H) + 1, int((x + .28) * w / W):int((x + .72) * w / W) + 1].reshape(-1, 3), 0)
    return out

def groups(mask):
    seen = np.zeros_like(mask)
    for y, x in zip(*np.nonzero(mask)):
        if seen[y, x]: continue
        seen[y, x] = True; todo, got = [(y, x)], []
        while todo:
            b, a = todo.pop(); got.append((b, a))
            for q, p in ((b + 1, a), (b - 1, a), (b, a + 1), (b, a - 1)):
                if 0 <= q < mask.shape[0] and 0 <= p < mask.shape[1] and mask[q, p] and not seen[q, p]: seen[q, p] = True; todo.append((q, p))
        yield got

main, plain = (pixels(here / f'../../art/Skyline/Candidate {k}.jpg') for k in (1, 2))
out = main.copy(); rnd = Random(7)
f = main.astype(float); hi, lo = f.max(2), f.min(2); sky = np.zeros((H, W), bool); lum = f @ [.3, .59, .11]; r, g, b = f[..., 0], f[..., 1], f[..., 2]
kind, light, own, u, v = (np.zeros((H, W), int) for _ in range(5))

# The sky is whatever can be reached from the top without going through a building, and the loose dots in it.
red = (r > 190) & (g < 110) & (b < 125) & (r > b * 1.6)
rows = np.array([np.median(np.concatenate([f[max(0, y - 3):y + 4, 0:40], f[max(0, y - 3):y + 4, 225:275]], 1).reshape(-1, 3), 0) for y in range(H)])
like = (np.abs(f - rows[:, None]).max(2) < 15) & (b >= g + 3) & (np.arange(H)[:, None] < 168)
like[:44] = True
for got in groups(~like):
    if len(got) < 4 and not any(red[y, x] for y, x in got):
        for y, x in got: like[y, x] = True
for got in groups(like):
    if min(y for y, _ in got) == 0:
        for y, x in got: sky[y, x] = True
# Lower down it's in pieces between the towers.
sky |= (np.abs(f - rows[:, None]).max(2) < 26) & (b > g + 5) & (lum > 25) & (np.arange(H)[:, None] > 128) & (np.arange(H)[:, None] < 178)
kind[sky] = 6

# Lights.
sat = (hi - lo) / np.maximum(hi, 1)
neon = (hi > 165) & (sat > .52) & (b > g * .72) & ~red & ~((r > g) & (g > b))
warm = (r > 150) & (r > b * 1.12) & (g > b * .95) & ~red
cool = (lum > 112) & ~warm & ~neon & ~red
for m, k in ((cool, 1), (warm, 1), (neon, 2), (red, 3)):
    m = m & ~sky
    for got in groups(m):
        n = rnd.randrange(1, 255)
        for y, x in got: kind[y, x] = k; own[y, x] = n; light[y, x] = min(255, int(150 + hi[y, x] * .5)) if k > 1 else min(255, int(lum[y, x] * 1.25))
# Tubes and warning lights, however long, are one each in what they do: only a small red dot blinks.
for got in groups((kind == 3)):
    if len(got) > 4:
        for y, x in got: kind[y, x] = 2

# Signs: they're empty in the second picture, so letters can go on them as the music plays. Left, top, width and height.
p = plain.astype(float)
signs = [(25, 200, 5, 20), (66, 215, 17, 7), (151, 208, 4, 11), (151, 222, 4, 8), (294, 212, 4, 24), (254, 241, 4, 12), (152, 246, 4, 11), (8, 236, 17, 6), (348, 185, 5, 18), (349, 205, 4, 11),
         (327, 229, 4, 16), (388, 230, 5, 26), (337, 245, 4, 14), (554, 244, 5, 14), (586, 235, 20, 8), (450, 246, 12, 4)]
for x, y, w, h in signs:
    ink = p[y + h // 2, x + w // 2]; tall = h > w; run, wide = (h, w) if tall else (w, h)
    out[y:y + h, x:x + w] = ink; kind[y:y + h, x:x + w] = 4; light[y:y + h, x:x + w] = 255; u[y:y + h, x:x + w] = 255; n0 = rnd.randrange(1, 200)
    # Letters are three across and four or five high, a pixel apart.
    cw, ch = min(3, w - 2 if w > 4 else w - 1), (5 if not tall and h >= 7 else 4 if h >= 6 else 3)
    if tall: x0 = x + (w - cw) // 2; count = (h - 1) // (ch + 1); y0 = y + (h - count * (ch + 1) + 1) // 2; spots = [(x0, y0 + i * (ch + 1)) for i in range(count)]
    else: y0 = y + (h - ch) // 2; count = (w - 1) // (cw + 1); x0 = x + (w - count * (cw + 1) + 1) // 2; spots = [(x0 + i * (cw + 1), y0) for i in range(count)]
    own[y:y + h, x:x + w] = n0
    for i, (a, c) in enumerate(spots):
        for dy in range(ch):
            for dx in range(cw):
                if y <= c + dy < y + h and x <= a + dx < x + w: u[c + dy, a + dx] = dx; v[c + dy, a + dx] = dy; own[c + dy, a + dx] = (n0 + i * 37) % 255

# Billboards: album covers and meters.
for i, (x, y, w, h) in enumerate([(417, 149, 33, 15), (254, 174, 28, 14), (553, 217, 23, 12), (351, 164, 18, 10)]):
    kind[y:y + h, x:x + w] = 5; light[y:y + h, x:x + w] = 255; own[y:y + h, x:x + w] = i
    u[y:y + h, x:x + w] = np.arange(w); v[y:y + h, x:x + w] = (h - 1 - np.arange(h))[:, None]

one = out[TOP:END]
two = np.stack([light, kind * 40, kind * 0], 2)[TOP:END].astype(np.uint8)
three = np.stack([own, u, v], 2)[TOP:END].astype(np.uint8)
im = Image.fromarray(np.concatenate([one, two, three]).astype(np.uint8)); im.save(here / '../src/theater/skyline.webp', lossless=True, quality=100, method=6)
print(im.size, (here / '../src/theater/skyline.webp').stat().st_size)
