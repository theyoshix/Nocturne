"""Saves Lunaris changing her clothes as pictures that move, for anywhere outside Nocturne, and every step of it large.

    python scripts/changing-export.py path/to/folder

It plays what scripts/changing.py made, in the same order as Nocturne does."""
import json, math, sys
from pathlib import Path
from PIL import Image
from moving import save

LUNA, to = Path(__file__).resolve().parent.parent / 'src/luna', Path(sys.argv[1]); H, LARGE, ACTS = 194, 4, 14
art, order = Image.open(LUNA / 'lunaris-change.webp').convert('RGBA'), json.loads((LUNA / 'lunaris-change.json').read_text('utf8')); W = art.width
part = lambda i: art.crop((0, i * H, W, i * H + H))

def film(steps):
    """The tail goes on by itself, one step at a time."""
    out, t, sway, swung = [], 0, 2, 0
    for act, ms, head, nod in steps:
        for _ in range(ms // 10):
            if t - swung >= 110: swung = t; want = round(2 + 2 * math.sin(t / 540)); sway += (want > sway) - (want < sway)
            l = (sway, act, head, nod); t += 10
            if out and out[-1][0] == l: out[-1][1] += 10
            else: out.append([l, 10])
    def put(l):
        sway, act, head, nod = l; im = Image.new('RGBA', (W, H))
        for p, by in ((sway, 0), (ACTS + act, 0), (10 + head, nod)): im.alpha_composite(part(p).crop((0, 0, W, H - by)), (0, by))
        return im
    return [(put(l), ms) for l, ms in out]

to.mkdir(parents=True, exist_ok=True)
off, socks, on, boots = (order[k] for k in ('boots off', 'socks off', 'socks on', 'boots on'))
rest = lambda l, ms=900: [*l[:-1], [l[-1][0], ms, 2, 0]]
for name, l in {'boots off': rest(off), 'socks off': rest(socks), 'socks on': rest(on), 'boots on': rest(boots), 'home for the night': rest(off[:-1] + socks[1:]), 'off and on again': rest(off[:-1] + socks[1:]) + rest(on[:-1] + boots[1:])}.items():
    f = film(l); print(name, save(f, to / f'Lunaris {name}', LARGE))
