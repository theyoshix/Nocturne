"""Cuts the picture of Lunaris peeking over an edge down to what the slim window needs.

    python scripts/lunaris/peek.py "../art/Nocturne Slim Lunaris Peek.png"

It wants a see-through PNG of her behind a straight edge, with her fingers hanging over it. Where that edge is doesn't have to be said: it's
where the middle of the picture stops, and src-tauri/src/peek.rs finds it the same way."""
import sys
from pathlib import Path
from PIL import Image

WIDE = 600  # enough for a screen at 400%
im = Image.open(sys.argv[1]).convert('RGBA')
# Specks too faint to see don't count toward where she ends.
box = im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
im = im.crop(box)
im = im.convert('RGBa').resize((WIDE, round(im.height * WIDE / im.width)), Image.LANCZOS).convert('RGBA')
to = Path(__file__).parents[2] / 'src/luna/lunaris-peek.webp'
im.save(to, quality=92, method=6)
a = im.getchannel('A')
print(box, im.size, 'edge at', max(y for y in range(im.height) if a.getpixel((WIDE // 2, y)) > 127) + 1, to.stat().st_size, 'bytes')
