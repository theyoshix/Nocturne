"""Saves Lunaris asleep as pictures that move, for anywhere outside Nocturne, and every way she lies there as a large one.

    python scripts/napping-export.py path/to/animations path/to/large/pictures

It plays what scripts/napping.py made, much like Nocturne does, but with less waiting in between."""
import sys
from pathlib import Path
from PIL import Image
from moving import save

LUNA, to, still = Path(__file__).resolve().parent.parent / 'src/luna', Path(sys.argv[1]), Path(sys.argv[2]); H, LARGE = 194, 4
art = Image.open(LUNA / 'lunaris-nap.webp').convert('RGBA'); W = art.width
part = lambda i: art.crop((0, i * H, W, i * H + H))

def put(tail, legs, top, umbrella):
    im = Image.new('RGBA', (W, H))
    for p in ([9] if umbrella else []) + [10 + legs, tail, 13 + top]: im.alpha_composite(part(p))
    return im

# Which tail, which face, and for how long.
yawn = [(1, 3, 500), (1, 4, 1100), (1, 3, 500)]
twitch = lambda face: [(k, face, 110) for k in (2, 3, 2, 1, 0, 0)]
dreams = [(1, 0, 1400), *twitch(0), (1, 0, 1200), (1, 2, 120), (1, 0, 120), (1, 2, 120), (1, 0, 900), (1, 1, 700), *[(k, 1, 170) for k in range(2, 9)], (8, 1, 170), (7, 1, 1300), *[(8 - k, 1, 110) for k in (2, 3, 2, 1, 0, 0)], (7, 1, 900), *[(k, 1, 170) for k in range(6, -1, -1)], (1, 1, 600)]
for d in (to, still): d.mkdir(parents=True, exist_ok=True)
for legs, wears in enumerate(('boots', 'socks', 'barefoot')):
    for name, l in {'asleep': dreams, 'falls asleep': yawn + dreams}.items():
        for umbrella in (True, False) if legs == 0 else (False,):
            n = f'Lunaris {name} {wears}' + (' umbrella' if umbrella else ''); print(n, save([(put(t, legs, f, umbrella), ms) for t, f, ms in l], to / n, LARGE), flush=True)
            for face, says in ((0, 'asleep'), (1, 'smiles'), (3, 'yawns')) if name == 'asleep' else ():
                large = Image.new('RGBA', (4096, 4096)); large.paste(put(1, legs, face, umbrella).resize((W * 20, H * 20), 0), ((4096 - W * 20) // 2, (4096 - H * 20) // 2)); large.save(still / f'{says} {wears}{" umbrella" if umbrella else ""}.png')
