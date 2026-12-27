"""Lunaris lying down, asleep: makes src/luna/lunaris-nap.webp out of the pictures in art/Lunaris Pixel.

    python scripts/napping.py

Lunaris Sleep 1 is her in socks, 2 is barefoot and Sleep - Boots is with her boots on; only the legs are different. 3 and 3b show where the tail
goes, which is drawn anew here so that it can move. 4 and 4b are her yawning, and Lunaris Umbrella is what she's under if it rains. The parts are
as large as those from scripts/sitting.py are high, on the same row, one below the other: nine tails from left to right, the umbrella, her legs in
boots, socks and nothing, and the rest of her: asleep, smiling, with an ear flicking, and yawning twice. src/luna/sitting.ts and
src-tauri/src/sitting.rs put them together, in the order umbrella, legs, tail and the rest."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent.parent
sys.argv = sys.argv[:1]
import changing as ch  # its pictures say what the colors ought to be, and what her boots look like standing next to her
from changing import ART, N, near, only, over, pieces, x, y

TO, W, H = HERE / 'src/luna/lunaris-nap.webp', 190, 194
#: How far everything moves, so that she lies on the row she'd sit on, and what the first column and row of the parts are.
LIES, UNDER, LEFT, TOP = (-22, 5), (-5, -19), -14, 4


def raw(name):
    p = np.asarray(Image.open(ART / f'{name}.jpg').convert('RGB')).astype(float); k = p.shape[0] / N
    at = lambda v: slice(int((v + .3) * k), int((v + .7) * k) + 1)
    a = np.array([[np.median(p[at(j), at(i)].reshape(-1, 3), 0) for i in range(N)] for j in range(N)])
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; on = ~((g > 90) & (g > r * 1.3) & (g > b * 1.3))
    a[..., 1] = np.where(g > np.maximum(r, b) + 4, np.maximum(r, b), g)
    return a, on


# These come out as much too red as the ones of her changing do, and there it's known what's right.
a, on = raw('Lunaris Change 4'); same = on & (ch.socks[..., 3] > 0) & (near(a, ch.socks) < 40)
full = np.dstack([a, np.ones((N, N))]); RIGHT = np.linalg.lstsq(full[same], ch.socks[same][:, :3].astype(float), rcond=None)[0]


def dots(name, right=True):
    a, on = raw(name)
    if right: a = np.clip(np.dstack([a, np.ones((N, N))]) @ RIGHT, 0, 255)
    out = np.zeros((N, N, 4), np.uint8); out[on] = np.dstack([a.round(), np.full((N, N), 255)]).astype(np.uint8)[on]
    # The edge of her skin is smeared into the green.
    p = out[..., :3].astype(int); off = np.pad(~on, 1); edge = on & (off[:-2, 1:-1] | off[2:, 1:-1] | off[1:-1, :-2] | off[1:-1, 2:])
    olive = edge & (p[..., 1] > p[..., 2] + 14) & (p.sum(2) < 330); out[olive, :3] = (72, 40, 44)
    return ch.whole(out, 6)


pic = {n: dots(f'Lunaris {s}') for n, s in {'socks': 'Sleep 1', 'bare': 'Sleep 2', 'boots': 'Sleep - Boots', 'smile': 'Sleep 3b', 'yawn': 'Sleep 4', 'yawns': 'Sleep 4b'}.items()}
# Her legs are what's different without socks, and what's around that.
diff = (near(pic['socks'], pic['bare']) > 14) & (x < 82) & (y > 102)
big = np.zeros((N, N), bool); big[tuple(np.array(list(pieces(diff)[0])).T)] = True
skirt = (pic['socks'][..., 3] > 0) & (x >= 60) & (x < 82) & (pic['socks'][..., 0].astype(int) - pic['socks'][..., 2] < 1)
legs = ((x < 60) | big | ((x < 82) & ~skirt & (y > 106))) & (x < 82)
rest = lambda n: only(pic[n], ~legs)

# ---- the tail: from under her skirt over her thigh and down over the edge, and from there on to the left or right
START, LEFTS, RIGHTS = [(66, 107), (62, 107.5), (58.5, 110.5), (57.5, 115), (59.5, 120), (63, 126), (66.5, 132), (70, 138)], [(72, 146), (72.5, 153), (70, 159), (65, 163.5), (60, 165.5)], [(70, 146), (70.5, 153), (74, 158), (79, 160.5), (82.5, 161)]
MAIN, DARK, LINE, SHINE = (101, 55, 58, 255), (66, 36, 47, 255), (34, 23, 30, 255), (120, 72, 72, 255)


def turns(points):
    v = np.diff(np.array([START[-1], *points], float), axis=0); return np.arctan2(v[:, 0], v[:, 1]), np.hypot(*v.T)


def tail(k):
    """`k` is -1 for how it lies in Sleep 3, and 1 for 3b."""
    (la, ll), (ra, rl) = turns(LEFTS), turns(RIGHTS); t = (k + 1) / 2; way = la + (ra - la) * t; long = ll + (rl - ll) * t
    points = [np.array(p, float) for p in START]
    for a, l in zip(way, long): points.append(points[-1] + l * np.array([np.sin(a), np.cos(a)]))
    # A smooth line through all of them.
    P = [2 * points[0] - points[1], *points, 2 * points[-1] - points[-2]]; line = []
    for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
        for u in np.linspace(0, 1, 24, endpoint=False): line.append(.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    line = np.array(line); out = np.zeros((N, N, 4), np.uint8); go = np.gradient(line, axis=0); go /= np.hypot(*go.T)[:, None]
    dx, dy = x[..., None] - line[:, 0], y[..., None] - line[:, 1]; far = np.hypot(dx, dy); i = far.argmin(2); d = far.min(2); at = i / len(line)
    r = 3.7 + .7 * np.clip((at - .55) / .35, 0, 1)
    # Light comes from the top left.
    side = np.take_along_axis(dx, i[..., None], 2)[..., 0] * .8 + np.take_along_axis(dy, i[..., None], 2)[..., 0] * .6
    for m, hue in ((d <= r + .35, LINE), (d <= r - .75, MAIN), ((d <= r - .75) & ((side > 1.3) | (at < .1)), DARK)): out[m] = hue
    out[(d <= r - 1.2) & (abs(at - .24) < .02) & (side < -1.2)] = SHINE
    return out


tails = [tail(k) for k in np.linspace(-1.3, 1.3, 9)]
# An ear, one dot to the side.
ear = (x >= 176) & (y >= 96) & (y <= 116); flick = rest('socks'); part = only(flick, ear & (x >= 179)); flick[ear & (x >= 179)] = 0; flick = over(flick, ch.moved(part, -1, -1))
head = (x > 118); smile = over(only(rest('socks'), ~head), only(rest('smile'), head))
# Her boots stand behind her feet.
pairs = {'boots': np.zeros((N, N, 4), np.uint8), 'socks': ch.two, 'bare': ch.full}
def lies(a, by=LIES):
    out = np.zeros((H, W, 4), np.uint8); at = a[..., 3] > 0; j, i = y[at] + by[1] - TOP, x[at] + by[0] - LEFT; ok = (j >= 0) & (j < H) & (i >= 0) & (i < W)
    if not ok.all(): print('cut off:', (~ok).sum())
    out[j[ok], i[ok]] = a[at][ok]; return out
def stands(n):
    a = pairs[n]
    if not a[..., 3].any(): return lies(a)
    q = np.argwhere(a[..., 3] > 0); return lies(a, (int(-4 - q[:, 1].min()), int(143 - q[:, 0].max())))
def behind(a, b):
    """They're farther back, so nothing of them comes out below her."""
    a = a.copy(); a[np.cumsum(b[..., 3] > 0, 0) > 0] = 0; a[:, ~(b[..., 3] > 0).any(0)] = 0; return a
parts = [lies(t) for t in tails] + [lies(dots('Lunaris Umbrella', False), UNDER)] + [over(behind(stands(n), lies(only(pic[n], legs))), lies(only(pic[n], legs))) for n in ('boots', 'socks', 'bare')] + [lies(a) for a in (rest('socks'), smile, flick, rest('yawn'), rest('yawns'))]
Image.fromarray(np.concatenate(parts)).save(TO, 'WEBP', lossless=True, quality=100, method=6)
print(TO.name, f'{W} x {H}, {len(parts)} parts, {TO.stat().st_size // 1024} KB')
