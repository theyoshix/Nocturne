import sys, numpy as np
from PIL import Image
f, w, h, o = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
a = np.fromfile(f, np.uint8).reshape(h, w, 4).copy()
# What's just outside a shape takes its color, or its edges go dark when it's drawn smaller.
c = a[..., :3].astype(np.float32); m = (a[..., 3] > 0)
for _ in range(6):
    p = np.pad(c * m[..., None], ((1, 1), (1, 1), (0, 0))); n = np.pad(m.astype(np.float32), 1); s = np.zeros_like(c); k = np.zeros(m.shape, np.float32)
    for dy in (0, 1, 2):
        for dx in (0, 1, 2): s += p[dy:dy + h, dx:dx + w]; k += n[dy:dy + h, dx:dx + w]
    g = ~m & (k > 0); c[g] = (s / np.maximum(k, 1)[..., None])[g]; m = m | g
a[..., :3] = np.clip(c, 0, 255).astype(np.uint8)
Image.fromarray(a, 'RGBA').save(o, 'WEBP', quality=90, method=6, exact=True, alpha_quality=95)
