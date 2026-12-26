"""Saves somebody small who's sitting as pictures that move, for anywhere outside Nocturne.

    python scripts/sitting-export.py src/luna/lunaris-sitting.webp Lunaris path/to/folder

It takes what scripts/sitting.py made, and goes round without a seam at 120 beats a minute. Each of these comes as a .gif, which works
everywhere, as a .webp with every color, and as frames: large ones, with how long each stays, and one sheet of them at their true size."""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image

src, name, to = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]); H, BEAT, LARGE = 194, 500, 4
art = Image.open(src).convert('RGBA'); W, PARTS = art.width, art.height // H; TOES = PARTS > 14; POSES = PARTS > 15; LEFT = W - 144
part = [art.crop((0, i * H, W, i * H + H)) for i in range(PARTS)]
AWAKE, ASLEEP, HAPPY, FLICK = range(4)

MOVES, BESIDE = PARTS > 22, PARTS > 23
low = lambda p: max(0, part[p].crop((LEFT, 0, LEFT + 88, H)).getbbox()[3] - 145)
RISE = [0, low(16)] + ([0, 0, 0, 0, low(21), low(22)] if MOVES else []) if POSES else []

def put(l):
    """The same as draw() in src-tauri/src/sitting.rs."""
    sway, legs, down, head, nod = l; im = Image.new('RGBA', (W, H))
    # In another pose everything's higher, so that it's on the row they sit on.
    pose = (legs - 6 if legs > 7 else int(legs == 6)) if POSES and legs > 4 else None; up = 0 if pose is None else RISE[pose]
    if pose is None: l = [(sway, 0), (5 + legs if legs < 3 else 14 if TOES else 2 + legs if legs < 5 else 5, 0), (8 + down, 0)]
    else: l = [(sway, 0), (15 + pose, 0)] + ([(23, up)] if BESIDE else [])
    for p, by in l + [(10 + head, nod)]: im.alpha_composite(part[p].crop((0, max(0, up - by), W, H - max(0, by - up))), (0, max(0, by - up)))
    return im
def way(films):
    """Has them get there step by step, as Way does in sitting.rs. `films` says how they'd sit, every 10 ms."""
    at, due, there, out = 0, 0, 0, []
    for t, (sway, legs, down, head, nod) in enumerate(films):
        t *= 10; to = {5: 4, 7: 4, 6: -4}.get(legs, 0)
        if at != to and t >= due:
            at += 1 if to > at else -1; due = t + (130 if legs == 7 else 50 if to < 0 else 70)
            if at == to: there = t + 110
        far = abs(at)
        if at != to: nod = (0, 2, 1, 0, 0)[far]
        elif to and t < there: nod = 1
        if at != to or far == 4: legs = 0 if not at else 5 if at == 4 else 6 if at == -4 else 7 + far + (3 if at < 0 else 0)
        out.append((sway, legs, down, head, nod))
    return out
def look(ms, down, drop, soft=False, shy=False, kneels=False, does=0):
    """The same as look() in src-tauri/src/sitting.rs, only that she blinks at set times, so it can go round."""
    k, ago = divmod(ms, BEAT); deep = 2 if drop else 1
    nod = deep if ago < 150 else deep - 1 if ago < 230 else 0
    legs = {2: 1, 6: 2}.get(k % 8, 0) if ago < 250 else 0
    if soft and (legs or BESIDE and k % 4 == 0 and ago < 250): legs = 3
    if shy and 1000 <= ms < 2400: legs = 5
    if kneels: legs = 6
    # Getting there and back again, or nodding off.
    if does in (5, 6) and 1000 <= ms < 2750: legs = does
    if does == 7 and ms >= 500: return 2, 7 if ms < 3400 else 0, 1, ASLEEP if 1300 <= ms < 3300 else AWAKE, 0
    drop = drop or shy and 1000 <= ms < 3000
    head = HAPPY if drop else ASLEEP if any(0 <= ms - t < 140 for t in (1300, 3650)) else FLICK if 0 <= ms - 2300 < 150 else AWAKE
    return round(2 + 2 * math.sin((k % 4 + ago / BEAT) / 4 * math.tau)), legs, down, head, nod
def film(beats, *how):
    """Only what's different gets a frame of its own: how it looks, and for how many milliseconds."""
    out, all = [], [look(ms, *how) for ms in range(0, beats * BEAT, 10)]
    for l in way(all) if MOVES and not (len(how) > 4 and how[4]) else all:
        if out and out[-1][0] == l: out[-1][1] += 10
        else: out.append([l, 10])
    return [(put(l), t) for l, t in out]
def save(frames, base, scale):
    pics = [f.resize((f.width * scale, f.height * scale), 0) for f, _ in frames]; times = [t for _, t in frames]
    pics[0].save(f'{base}.webp', save_all=True, append_images=pics[1:], duration=times, loop=0, lossless=True, method=4)
    # A .gif has 255 colors and nothing. They're the same ones all the way through, so nothing shimmers.
    # Every color counts once, however little there is of it, or eyes would lose theirs to a whole hoodie.
    seen = np.array(sorted({c[:3] for f, _ in frames for _, c in f.getcolors(1 << 20) if c[3]}), float); far = np.full(len(seen), 1e9); pick = [0]
    # Always the one that's furthest from those there are, and then each moves to the middle of the ones it stands for.
    while len(pick) < min(255, len(seen)): far = np.minimum(far, ((seen - seen[pick[-1]]) ** 2).sum(1)); pick.append(int(far.argmax()))
    mid = seen[pick]
    for _ in range(4): near = ((seen[:, None] - mid[None]) ** 2).sum(2).argmin(1); mid = np.array([seen[near == i].mean(0) if (near == i).any() else m for i, m in enumerate(mid)])
    colors = Image.new('P', (1, 1)); colors.putpalette([int(round(v)) for m in mid for v in m] + [0] * (768 - 3 * len(mid))); flat = []
    for p in pics:
        q = p.convert('RGB').quantize(palette=colors, dither=Image.Dither.NONE); q.paste(255, mask=p.getchannel('A').point(lambda a: 0 if a > 127 else 255)); flat.append(q)
    flat[0].save(f'{base}.gif', save_all=True, append_images=flat[1:], duration=times, loop=0, transparency=255, disposal=2, optimize=False)
    return f'{len(frames)} frames, {sum(times) / 1000:g} s, gif {Path(f"{base}.gif").stat().st_size // 1024} KB, webp {Path(f"{base}.webp").stat().st_size // 1024} KB'

to.mkdir(parents=True, exist_ok=True)
every = (('listening', 0, False), ('listening, umbrella down', 1, False), ('drop', 0, True))
if BESIDE: every += (('quiet part', 0, False, True),)
elif TOES: every = (('listening', 1, False), ('quiet part', 1, False, True), ('drop', 1, True), ('listening, umbrella up', 0, False), ('drop, umbrella up', 0, True))
# With the umbrella up at first, if it's put down next to them.
up = 0 if BESIDE else 1
if POSES: every += (('tickled', up, False, True, True), ('kneeling', 1, False, False, False, True), ('drop, kneeling', 1, True, False, False, True))
if MOVES: every += (('hugs knees', up, False, True, False, False, 5), ('kneels down', up, False, True, False, False, 6), ('nods off', 1, False, True, False, False, 7))
for say, *how in every:
    f = film(8, *how); print(name, say, save(f, to / f'{name} {say}', LARGE))
    box = to / 'Frames' / f'{name} {say}'; box.mkdir(parents=True, exist_ok=True)
    for i, (p, t) in enumerate(f): p.resize((W * LARGE, H * LARGE), 0).save(box / f'{i + 1:02} ({t} ms).png')
    wide = 8; sheet = Image.new('RGBA', (wide * W, -(-len(f) // wide) * H))
    for i, (p, _) in enumerate(f): sheet.paste(p, (i % wide * W, i // wide * H))
    sheet.save(to / 'Frames' / f'{name} {say} sheet.png')
put((2, 5 if POSES else 0, 1, ASLEEP, 0)).resize((W * LARGE, H * LARGE), 0).save(to / f'{name} asleep.png')
# Only the head, small enough for a chat.
face = []
for p, t in film(8, 1, False):
    c = p.crop((LEFT + 38, 34, LEFT + 102, 98)); q = c.load()
    for i, k in enumerate((9, 6, 4, 3, 2, 1, 1)):
        for x in [*range(k), *range(64 - k, 64)]: q[x, 63 - i] = (0, 0, 0, 0)
    for box in [tuple(map(int, a.split(','))) for a in sys.argv[4:]]: c.paste((0, 0, 0, 0), box)
    if face and face[-1][0].tobytes() == c.tobytes(): face[-1] = (c, face[-1][1] + t)
    else: face.append((c, t))
print(name, 'emoji', save(face, to / f'{name} emoji', 2))
