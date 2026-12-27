"""Saves pictures that move, for the other scripts here: as a .gif, which works everywhere, and as a .webp with every color."""
from pathlib import Path
import numpy as np
from PIL import Image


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
