"""Saves Lunaris stretching as pictures that move, for anywhere outside Nocturne, and every step of it as a large one.

    python scripts/stretching-export.py path/to/animations path/to/large/pictures

It plays what scripts/stretching.py made, in the same order as Nocturne does."""
import json, sys
from pathlib import Path
from PIL import Image
from moving import save

LUNA, to, still = Path(__file__).resolve().parent.parent / 'src/luna', Path(sys.argv[1]), Path(sys.argv[2]); H, LARGE = 194, 4
art, order = Image.open(LUNA / 'lunaris-stretch.webp').convert('RGBA'), json.loads((LUNA / 'lunaris-stretch.json').read_text('utf8')); W = art.width
part = lambda i: art.crop((0, i * H, W, i * H + H))

def put(tail, legs, top):
    im = Image.new('RGBA', (W, H))
    for p in (tail, 5 + legs, 8 + top): im.alpha_composite(part(p))
    return im

for d in (to, still): d.mkdir(parents=True, exist_ok=True)
for legs, wears in enumerate(('boots', 'socks', 'barefoot')):
    for name, l in {'stretches': order['stretch'], 'rubs an eye': order['rubs'], 'wakes up': order['rubs'] + order['stretch']}.items():
        n = f'Lunaris {name} {wears}'; print(n, save([(put(t, legs, k), ms) for k, ms, t in l], to / n, LARGE), flush=True)
    for k, says in ((0, 'begins'), (2, 'stretches'), (4, 'leans'), (6, 'rubs an eye')):
        large = Image.new('RGBA', (4096, 4096)); large.paste(put(2, legs, k).resize((W * 20, H * 20), 0), ((4096 - W * 20) // 2, (4096 - H * 20) // 2)); large.save(still / f'{says} {wears}.png')
