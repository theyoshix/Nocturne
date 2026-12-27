"""Makes a room whose lights Nocturne can color, from three pictures of it: with its lights off, with the main ones on, and with only the others
on. Those are to be white, and nothing else may change. See src/dome.ts for what's done with it.

    python scripts/relight.py DARK MAIN SECOND OUT [SPILL]
                                                          writes OUT.webp and OUT-light.webp, and OUT-look.png to have a look at

Light is what a picture has that the dark one hasn't. The light file has three gray pictures under each other: the main light, the others, and
how white-hot the lamps themselves are."""
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 2560, 1440
SPILL = float(sys.argv[5]) if len(sys.argv) > 5 else 1.5   # how much further light reaches than it was painted. Less suits a small, pale room
QUIET = 5     # differences up to this, out of 255, are only noise

def read(p): return np.asarray(Image.open(p).convert('RGB').resize((W, H), Image.LANCZOS), np.float32) / 255
def soft(a, r):
    small = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((W // 4, H // 4), Image.BOX)
    return np.asarray(small.filter(ImageFilter.GaussianBlur(r / 4)).resize((W, H), Image.BICUBIC), np.float32) / 255
def step(a, lo, hi): t = np.clip((a - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)

def light(on, dark):
    d = (on - dark) @ np.array([.3, .5, .2], np.float32)
    # Noise is everywhere, and light comes in patches.
    near = soft(np.clip(d, 0, 1), 10)
    d = np.clip(d, 0, 1) * step(near, QUIET / 255 * .5, QUIET / 255 * 1.6)
    # It also reaches what's around, as far as that's bright enough to show it.
    shows = .25 + 1.6 * soft(dark.mean(2), 3)
    far = soft(d, 40) * .6 + soft(d, 130) * .9 + soft(d, 300) * 1.1
    return np.clip(d + far * shows * SPILL * .6, 0, 1), step(d, .5, .85)

dark, main, second = (read(p) for p in sys.argv[1:4])
out = sys.argv[4]
(a, hot), (b, warm) = light(main, dark), light(second, dark)
gray = lambda l: Image.fromarray((np.clip(l, 0, 1) * 255).round().astype(np.uint8))
sheet = Image.new('L', (W, H * 3))
for i, l in enumerate((a, b, np.maximum(hot, warm))): sheet.paste(gray(l), (0, H * i))
Image.fromarray((dark * 255).round().astype(np.uint8)).save(out + '.webp', quality=86, method=6)
sheet.convert('RGB').save(out + '-light.webp', quality=82, method=6)

look = Image.new('RGB', (W, H))
for i, (c, e) in enumerate((((1, .25, .7), (.2, .8, 1)), ((.35, 1, .45), (1, .7, .2)), ((.5, .4, 1), (1, .3, .35)), ((.45, .9, 1), (.2, .6, 1)))):
    r = dark + a[..., None] * np.array(c) + b[..., None] * np.array(e) + np.maximum(hot, warm)[..., None] * .55
    look.paste(Image.fromarray((np.clip(r, 0, 1) * 255).astype(np.uint8)).resize((W // 2, H // 2)), (i % 2 * W // 2, i // 2 * H // 2))
look.save(out + '-look.png')
