"""Takes most of the blue out of a room's water, so the cover's colors come out true in it, and darkens it where it's pale. What's nearly white,
like a jellyfish, stays. For Deep Station's pictures, before relight.py:

    python scripts/water.py DARK SECOND OUT      writes OUT-dark.png and OUT-second.png

Both are changed by the same amount in the same places, so what the lamps add stays the same."""
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 2560, 1440
WINDOW = .24, .02, .76, .74   # left, top, right, bottom: the room itself keeps its colors
BLUE, DEEP = .3, .8           # how much of the color stays, and how much of the light where it's pale

def read(p): return np.asarray(Image.open(p).convert('RGB').resize((W, H), Image.LANCZOS), np.float32) / 255
dark, second = read(sys.argv[1]), read(sys.argv[2])
wet = np.clip((dark[..., 2] - dark[..., 0] - .03) / .09, 0, 1)
y, x = np.mgrid[0:H, 0:W]; l, t, r, b = WINDOW
wet *= (x > l * W) & (x < r * W) & (y > t * H) & (y < b * H)
wet = np.asarray(Image.fromarray((wet * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2)), np.float32)[..., None] / 255
pale = np.clip((dark.mean(2, keepdims=True) - .12) / .2, 0, 1)
for p, name in ((dark, 'dark'), (second, 'second')):
    gray = p.mean(2, keepdims=True)
    deep = (gray + (p - gray) * BLUE) * (1 - pale * (1 - DEEP))
    Image.fromarray(((p + (deep - p) * wet) * 255).round().clip(0, 255).astype(np.uint8)).save(f'{sys.argv[3]}-{name}.png')
