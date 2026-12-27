"""Saves Lunaris's faces for anywhere outside Nocturne: large, as emoji, and as pictures that move.

    python scripts/faces-export.py path/to/animations path/to/large/pictures path/to/emoji

It puts them on what scripts/sitting.py made, as Nocturne does."""
import re, sys
from pathlib import Path
from PIL import Image
from moving import save

HERE = Path(__file__).resolve().parent.parent; LUNA = HERE / 'src/luna'
to, still, emoji = (Path(p) for p in sys.argv[1:4]); H, X, Y, WIDE, HIGH = 194, 28, 24, 92, 62
FACES = re.findall(r"'([^']+)'", re.search(r'FACES = \[(.*?)\]', (HERE / 'scripts/faces.py').read_text('utf8'))[1])
sheet = Image.open(LUNA / 'lunaris-faces.webp').convert('RGBA')
face = lambda n: (lambda i: sheet.crop((0, i * HIGH, WIDE, i * HIGH + HIGH)))(FACES.index(n))
OUTFITS = {'boots': 'sitting', 'socks': 'socks', 'barefoot': 'bare'}

def put(art, name, tail=2, nod=0, up=False):
    """Any face, or one of the three she has always had."""
    w = art.width; im = Image.new('RGBA', (w, H)); part = lambda i: art.crop((0, i * H, w, i * H + H)); usual = {'Awake': 10, 'Asleep': 11, 'Happy': 12}
    for p in (tail, 5, 8 if up else 9): im.alpha_composite(part(p))
    if name in usual: im.alpha_composite(part(usual[name]), (0, nod))
    else: im.alpha_composite(face(name), (w - 144 + X, Y + nod))
    return im

if __name__ == '__main__':
    for d in (to, still, emoji / '128px'): d.mkdir(parents=True, exist_ok=True)
    for wears, file in OUTFITS.items():
        art = Image.open(LUNA / f'lunaris-{file}.webp').convert('RGBA')
        for n in FACES:
            im = put(art, n); large = Image.new('RGBA', (4096, 4096)); large.paste(im.resize((im.width * 20, H * 20), 0), ((4096 - im.width * 20) // 2, (4096 - H * 20) // 2)); large.save(still / f'{n} {wears}.png')
        swing = [2, 3, 4, 4, 3, 2, 1, 0, 0, 1]
        clicks = [('Awake', 600), ('Happy', 900), ('Blushing Shy', 900), ('Flustered', 900), ('Embarrassed', 900), ('Pouting', 1700), ('Awake', 500)]
        l = [n for n, ms in clicks for _ in range(ms // 100)]; print(wears, save([(put(art, n, swing[i % 10]), 100) for i, n in enumerate(l)], to / f'Lunaris clicked on {wears}', 4), flush=True)
        l = [(n, k) for n in ('Humming', 'Humming B') * 4 for k in range(5)]; print(wears, save([(put(art, n, swing[i // 2 % 10], int(k < 2)), 100) for i, (n, k) in enumerate(l)], to / f'Lunaris sings along {wears}', 4), flush=True)
    for n in FACES:
        im = put(art, n); im.paste((0, 0, 0, 0), (art.width - 144 + 107, 70, art.width, 144)); im = im.crop((art.width - 144 + X - 4, Y - 4, art.width - 144 + X + WIDE - 4, Y + 78)); im = im.crop(im.getbbox()); im = im.crop((0, 0, min(im.width, 84), min(im.height, 84)))
        e = Image.new('RGBA', (512, 512)); q = im.resize((im.width * 6, im.height * 6), 0); e.paste(q, ((512 - q.width) // 2, 512 - q.height)); name = f'Lunaris {n[0]}{n[1:].lower() if not n.endswith(" B") else n[1:-1].lower() + "2"}.png'
        e.save(emoji / name); e.resize((128, 128), Image.LANCZOS).save(emoji / '128px' / name)
