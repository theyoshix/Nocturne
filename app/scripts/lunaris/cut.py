# Cuts the drawing of Lunaris into the pieces a rig needs, and paints what was hidden behind each of them. build.mjs runs it:
#   cut.py drawing.png folder [still.webp]
# It's made for this one drawing. Every shape was found by looking at it enlarged, so another drawing needs its own.
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC, O = sys.argv[1], sys.argv[2]
src = np.asarray(Image.open(SRC).convert('RGBA')).astype(np.float32); H, W = src.shape[:2]; yy, xx = np.mgrid[0:H, 0:W]

# ---- tools
step = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
def poly(pts, soft=.8, s=4):
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]; x0, y0, x1, y1 = int(min(xs)) - 8, int(min(ys)) - 8, int(max(xs)) + 9, int(max(ys)) + 9
    im = Image.new('L', ((x1 - x0) * s, (y1 - y0) * s), 0); ImageDraw.Draw(im).polygon([((x - x0) * s, (y - y0) * s) for x, y in pts], fill=255)
    if soft: im = im.filter(ImageFilter.GaussianBlur(soft * s / 2))
    m = np.asarray(im.resize((x1 - x0, y1 - y0), Image.BOX), np.float32) / 255; out = np.zeros((H, W), np.float32); X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1); out[Y0:Y1, X0:X1] = m[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]; return out
def curve(pts, n=10):
    p = [pts[0], *pts, pts[-1]]; out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = map(np.array, (p[i - 1], p[i], p[i + 1], p[i + 2]))
        for t in np.linspace(0, 1, n, endpoint=False): out.append(tuple(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out + [tuple(pts[-1])]
def stroke(pts, widths, color, soft=.6):
    c = curve(pts, 14); w = np.interp(np.linspace(0, 1, len(c)), np.linspace(0, 1, len(widths)), widths); s = 8
    x0, y0 = int(min(p[0] for p in c)) - 8, int(min(p[1] for p in c)) - 8; x1, y1 = int(max(p[0] for p in c)) + 9, int(max(p[1] for p in c)) + 9; im = Image.new('L', ((x1 - x0) * s, (y1 - y0) * s), 0); d = ImageDraw.Draw(im)
    for i in range(len(c) - 1):
        for t in np.linspace(0, 1, 8): x, y = ((c[i][j] * (1 - t) + c[i + 1][j] * t - o) * s for j, o in ((0, x0), (1, y0))); k = (w[i] * (1 - t) + w[i + 1] * t) * s / 2; d.ellipse((x - k, y - k, x + k, y + k), fill=255)
    a = np.zeros((H, W, 4), np.float32); a[..., :3] = color; a[y0:y1, x0:x1, 3] = np.asarray(im.filter(ImageFilter.GaussianBlur(soft * s / 2)).resize((x1 - x0, y1 - y0), Image.BOX), np.float32); return a
def over(*l):
    r = np.zeros((H, W, 4), np.float32)
    for a in l: al = a[..., 3:] / 255; ra = r[..., 3:] / 255; o = al + ra * (1 - al); r[..., :3] = np.where(o > 0, (a[..., :3] * al + r[..., :3] * ra * (1 - al)) / np.maximum(o, 1e-4), a[..., :3]); r[..., 3:] = o * 255
    return r
def grow(m, n):
    b = np.pad(m.astype(np.float32), n); c = np.pad(np.cumsum(np.cumsum(b, 0), 1), ((1, 0), (1, 0))); s = 2 * n + 1; q = c[s:, s:] - c[:-s, s:] - c[s:, :-s] + c[:-s, :-s]; return q > .5
shrink = lambda m, n: ~grow(~m, n)
def fill(img, hole, known, steps=500):
    # The smoothest color that meets what's around it. Coarse first, then evened out.
    ys, xs = np.nonzero(hole); y0, y1, x0, x1 = max(0, ys.min() - 40), min(H, ys.max() + 41), max(0, xs.min() - 40), min(W, xs.max() + 41); a = img[y0:y1, x0:x1, :3].copy(); h = hole[y0:y1, x0:x1]; k = known[y0:y1, x0:x1] & ~h
    w = k.astype(np.float32); acc = a * w[..., None]; f = np.zeros_like(a); done = k.copy(); f[k] = a[k]
    def blur(v, n):
        v = np.pad(v, ((n, n), (n, n)) + ((0, 0),) * (v.ndim - 2)); c = np.pad(np.cumsum(np.cumsum(v, 0), 1), ((1, 0), (1, 0)) + ((0, 0),) * (v.ndim - 2)); s = 2 * n + 1; return c[s:, s:] - c[:-s, s:] - c[s:, :-s] + c[:-s, :-s]
    for n in (2, 4, 8, 16, 32, 64, 128): ww = blur(w, n); cc = blur(acc, n); g = (ww > .5) & ~done; f[g] = (cc / np.maximum(ww, 1e-3)[..., None])[g]; done |= g
    m = h[..., None]
    for _ in range(steps): p = np.pad(f, ((1, 1), (1, 1), (0, 0)), mode='edge'); f = np.where(m, (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4, f)
    r = img.copy(); r[y0:y1, x0:x1, :3][h] = f[h]; return r
out = []
def put(name, a, role):
    ys, xs = np.nonzero(a[..., 3] > .5); assert len(ys), name; x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1; f = f"{len(out):02d}"; np.clip(np.round(a[y0:y1, x0:x1]), 0, 255).astype(np.uint8).tofile(f"{O}/{f}.raw"); out.append(dict(f=f, name=name, role=role, x=int(x0), y=int(y0), w=int(x1 - x0), h=int(y1 - y0)))
def of(m, a=None): b = (src if a is None else a).copy(); b[..., 3] *= m; return b
def behind(seen, more, dark=0, tone=1.0, drop=None, ok=True):
    # A piece as it's seen, and how it goes on under what covers it. Nothing hidden may stick out past the drawing. What's dropped is painted anew,
    # as it's the edge of something else, and what isn't ok has no say in the colors.
    seen = seen * (src[..., 3] > 0) * (1 if drop is None else ~drop); more = more * shrink(src[..., 3] > 128, 1); more = np.maximum(more, grow(seen > .5, 2) * shrink(src[..., 3] > 128, 1)); known = (seen > .5) & (src[..., 3] > 200) & (src[..., :3].mean(-1) > dark) & ok; hole = (more > .5) & ~((seen > .02) & (src[..., 3] > 0)); r = fill(src, hole, known) if hole.any() else src.copy()
    r[..., :3] = np.where(hole[..., None], r[..., :3] * tone, r[..., :3]); r[..., 3] = np.maximum(seen * src[..., 3], 255 * np.where(hole | (seen > .02), more, 0)); return r

# A bit of the old background is still there between the hip and the tail.
w = poly([(639, 924), (643, 922), (662, 944), (660, 948), (640, 940)], 0) > 0; g = w & (src[..., :3].min(-1) > 140); src[grow(g, 2) & w & (src[..., :3].min(-1) > 60), 3] = 0

# The still picture that's shown until she moves. src/luna/live.ts has the same four numbers.
if len(sys.argv) > 3: Image.fromarray(np.clip(src[160:1650, 215:850], 0, 255).astype(np.uint8)).save(sys.argv[3], 'WEBP', quality=88, method=6, alpha_quality=95)

# ---- where everything is, in pixels of the drawing
capL = [(419, 242), (413, 251), (405, 261), (398, 272), (392, 283), (386, 295), (381, 306), (377.4, 316)]; capR = [(511, 234), (518, 239.5), (525, 247), (533, 256), (541, 267), (548, 277), (555, 290), (560, 303), (566, 314)]
HEAD = [*capL, (375, 325), (373, 336), (374, 355), (375, 373), (377, 400), (383, 421), (392, 437), (401, 447.5), (414, 453), (424, 456), (436, 457.5), (439, 450), (441, 445), (449, 449.7), (464, 457), (480, 463), (489, 460.2), (499, 453), (511, 444.6), (518, 449), (523.5, 453), (533, 452), (542, 448.5), (550, 443), (553.5, 450), (561, 445.5), (566, 438.5), (570, 425), (574.7, 404), (576.5, 373), (575.5, 347), (573, 330), *capR[::-1], (509, 220), (425, 220)]
LOCK_L = [(398, 446), (400.5, 458), (400, 487), (393.5, 505), (382.5, 525), (372.5, 548), (369.5, 566), (371, 583), (376, 584), (379, 577), (386, 585), (396, 594), (408, 595.5), (419, 592.5), (405, 583), (397, 571), (396, 557), (401.5, 549.5), (412.5, 541), (426.5, 531), (433, 520.5), (436.5, 505), (435.5, 489), (433, 474), (429, 460), (424, 450), (410, 436)]
LOCK_R = [(533, 442), (530, 451.5), (525.5, 463), (522.5, 480), (518.5, 496), (518.5, 511), (522, 524.5), (532, 538), (544, 547), (553.5, 554.5), (557.5, 562), (557.5, 571), (553.5, 581), (544, 589), (537, 591.5), (548, 595), (559, 591), (569.5, 579.5), (572.5, 571), (575.5, 583), (579, 585.5), (582, 572), (579, 557), (573, 544), (564.5, 529), (556.5, 516), (554, 503), (554, 492), (557.5, 482), (565, 464), (570, 445), (566, 432), (548, 432)]
EAR_L = [*capL, (371, 316), (352, 313), (324, 250), (324, 180), (345, 183), (396, 221), (414, 236)]; EAR_R = [*capR[:-1], (563.5, 310.5), (571, 304.5), (575, 296.5), (594, 292), (596, 165), (575, 158), (530, 204), (509, 231)]
UPPER_R = [(578.5, 486.5), (588, 484.5), (604, 489.5), (621.5, 503), (633.5, 525), (641, 549), (644, 572), (652.5, 599), (662.5, 629), (666, 648), (621, 701), (609, 667), (601.5, 652), (594, 640), (589, 631), (586, 624), (583.5, 617), (583, 611), (580.5, 602), (578.5, 598), (580, 580), (578.5, 556), (578.5, 537), (566, 511)]
FORE_R = [(666, 647), (682, 645), (700, 642), (713, 636.5), (726, 628), (728.5, 619), (735, 612), (751, 606.5), (753.5, 612), (762, 628), (786, 645), (785.5, 653), (778, 663), (758, 672), (730, 694), (700, 715), (676, 727.5), (658, 734.5), (643, 731.5), (628, 719), (620.5, 701)]
HAND_R = [(749, 611), (752, 602), (762, 588), (750, 575), (748, 552), (760, 534), (784, 511), (822, 502), (847, 548), (843, 580), (827, 606), (807, 628), (787, 648), (766, 632)]
UPPER_L = [(384.5, 495), (365, 498), (350, 508), (340, 524), (333.5, 549), (329.5, 584), (322.5, 610), (317, 640), (311, 668), (303, 693), (303, 695), (359, 701), (368, 677), (376, 654), (379.5, 640), (366, 622), (361, 602), (361, 590), (367, 572), (370, 556), (372, 534), (380, 515), (385.5, 505)]
FORE_L = [(304, 691), (296, 695), (287, 705), (275, 729), (263, 765), (256, 792), (248.5, 829), (240, 832), (235, 847), (231.5, 864), (238, 869), (262, 867), (287, 876.5), (295, 862), (298.5, 846), (302, 837), (303, 824), (320, 799), (334, 782), (349, 756), (354.5, 717), (359.5, 700)]
HAND_L = [(234, 862), (292, 868), (288, 886), (298, 905), (302, 940), (305, 964), (299, 969), (287, 960), (282, 936), (280, 926), (271, 931), (267, 950), (267, 966), (281, 973), (289, 1004), (279, 1020), (268, 1020), (254, 997), (238, 982), (226, 950), (220, 930), (228, 914), (232, 890)]
TAIL = [(633, 857), (655, 873), (682, 897), (695, 911), (743, 962), (755, 980), (792, 1061), (798, 1083), (801, 1120), (793, 1178), (786, 1200), (762, 1249), (724, 1283), (687, 1296), (660, 1276), (671, 1249), (714, 1215), (733, 1188), (750, 1150), (750, 1102), (722, 1018), (673, 961), (666, 947), (642, 922), (639.5, 924)]
HAIR_L = [(371, 308), (374, 336), (375, 373), (377, 400), (383, 421), (401, 447.5), (401, 487), (396, 492), (384.5, 495), (365, 498), (350, 508), (340, 524), (333.5, 549), (329.5, 584), (322.5, 610), (317, 640), (311, 668), (303, 693), (296, 697), (235, 705), (235, 480), (325, 300)]
HAIR_LOW_L = [(374.6, 656.5), (376.4, 660), (377.2, 664), (378.5, 669), (380.3, 673), (381.3, 677), (383, 680.5), (384.5, 686), (386, 692), (387.2, 697), (388.3, 701), (389.2, 706), (390.2, 712), (391.2, 716.5), (391.6, 721), (384, 724), (374, 738), (355, 738), (355.5, 732), (357.5, 722), (357, 714), (356.2, 709), (359.5, 700), (368, 677)]
HAIR_R = [(566, 308), (573, 330), (576.5, 373), (574.7, 404), (570, 425), (566, 438.5), (570, 445), (565, 464), (557.5, 481), (572, 481.5), (578.5, 486.5), (588, 484.5), (604, 489.5), (621.5, 503), (633.5, 525), (641, 549), (644, 572), (652.5, 599), (662.5, 629), (666, 647), (682, 645), (700, 642), (712, 637), (740, 600), (740, 470), (640, 300), (584, 286)]
HAIR_LOW_R = [(580, 601), (577.5, 610), (576.8, 617), (575, 624), (571.8, 632), (568, 640), (564.8, 648), (561, 656), (557.5, 664), (553.8, 672), (551.5, 676), (548, 680), (546, 684), (543, 692), (541, 700), (540, 706), (542, 709), (544.5, 712.5), (547, 716), (549.7, 719.8), (553.5, 719), (559.5, 728), (564.5, 736.5), (622, 736.5), (621, 701), (609, 667), (601.5, 652), (594, 640), (589, 631), (586, 624), (583.5, 617), (583, 611), (580.5, 602)]
NECK = [(452, 425), (514, 425), (511.5, 449), (505, 456), (494, 461), (481, 465.5), (464, 463.5), (456.5, 459), (454, 452)]; INSIDE = [(436, 440), (440, 430), (452, 430), (455, 452), (449, 457), (447.5, 480), (434, 486), (431, 470), (426, 452)]; INSIDE_R = [(511, 430), (530, 430), (533, 445), (528, 462), (523, 482), (521, 476), (519.5, 455), (513, 447)]
CHARM = [(536, 826.5), (543, 826.5), (546.5, 838), (555.5, 841), (562.5, 901), (560, 911), (539, 915), (533, 904), (526.5, 850), (530.5, 842.5), (537, 840)]
m = {k: poly(v) for k, v in dict(HEAD=HEAD, LOCK_L=LOCK_L, LOCK_R=LOCK_R, EAR_L=EAR_L, EAR_R=EAR_R, UPPER_R=UPPER_R, FORE_R=FORE_R, HAND_R=HAND_R, UPPER_L=UPPER_L, FORE_L=FORE_L, HAND_L=HAND_L, TAIL=TAIL, NECK=NECK, CHARM=CHARM).items()}
some = lambda *k: 1 - np.prod([1 - m[x] for x in k], 0)
top = some('HEAD', 'LOCK_L', 'LOCK_R'); arms = some('UPPER_R', 'FORE_R', 'HAND_R', 'UPPER_L', 'FORE_L', 'HAND_L')
hair = np.maximum.reduce([poly(p) for p in (HAIR_L, HAIR_LOW_L, HAIR_R, HAIR_LOW_R, INSIDE, INSIDE_R)]) * (1 - top) * (1 - arms) * (1 - some('EAR_L', 'EAR_R'))
rest = (src[..., 3] > 0) * np.clip((1 - top) * (1 - arms) * (1 - np.maximum.reduce([poly(p) for p in (HAIR_L, HAIR_LOW_L, HAIR_R, HAIR_LOW_R, INSIDE, INSIDE_R)])) * (1 - some('EAR_L', 'EAR_R', 'TAIL', 'NECK')), 0, 1)

# Slivers of outline left over between two cuts go to the piece they touch.
def biggest(m):
    todo = m.copy(); best = None
    while todo.any():
        y, x = np.unravel_index(np.argmax(todo), m.shape); c = np.zeros_like(m); c[y, x] = True; n = 0
        while (k := int(c.sum())) != n: n = k; g = c.copy(); g[1:] |= c[:-1]; g[:-1] |= c[1:]; h = g.copy(); h[:, 1:] |= g[:, :-1]; h[:, :-1] |= g[:, 1:]; c = h & todo
        todo &= ~c; best = c if best is None or k > best.sum() else best
        if best.sum() > todo.sum(): break
    return best
stray = (rest > .02) & ~biggest(rest > .02); extra = {}; left = stray.copy()
for k in ('HAND_L', 'FORE_L', 'UPPER_L', 'HAND_R', 'FORE_R', 'UPPER_R', 'TAIL', 'EAR_L', 'EAR_R', 'HEAD'): t = left & (grow(m[k] > .5, 3) | grow(m[k] > .5, 7) & (yy > 575)); extra[k] = t * rest; m[k] = np.maximum(m[k], extra[k]); left &= ~t
# A strap by her shoulder is cut off from the rest of her by a lock of hair. It's still hers.
strap = left & (yy > 478) & (yy < 575) & (src[..., 0] - src[..., 2] < 26); left &= ~strap; hair = np.maximum(hair, left * rest); rest = rest * ~(stray & ~strap)
light = src[..., :3].mean(-1); warm = src[..., 0] - src[..., 2]

# ---- back to front
def band(p0, d0, w0, p1, d1, w1, tint, n=160):
    q = np.linspace(0, 1, n); p0, d0, p1, d1 = map(np.array, (p0, d0, p1, d1)); c = (2 * q ** 3 - 3 * q ** 2 + 1)[:, None] * p0 + (q ** 3 - 2 * q ** 2 + q)[:, None] * d0 + (-2 * q ** 3 + 3 * q ** 2)[:, None] * p1 + (q ** 3 - q ** 2)[:, None] * d1; dc = np.gradient(c, axis=0); nn = np.stack([-dc[:, 1], dc[:, 0]], 1); nn /= np.linalg.norm(nn, axis=1, keepdims=True); w = (w0 + (w1 - w0) * q) / 2
    best = np.full((H, W), 1e9, np.float32); bi = np.zeros((H, W), np.int32)
    for i in range(n): d2 = (xx - c[i, 0]) ** 2 + (yy - c[i, 1]) ** 2; g = d2 < best; best[g] = d2[g]; bi[g] = i
    s = ((xx - c[bi, 0]) * nn[bi, 0] + (yy - c[bi, 1]) * nn[bi, 1]) / w[bi]; r = np.zeros((H, W, 4), np.float32); r[..., :3] = tint(np.clip(s, -1, 1)); r[..., 3] = 255 * step(1, .97, np.abs(s)) * ((bi > 0) & (bi < n - 1)) * shrink(src[..., 3] > 128, 1); return r
# The tail goes on behind the hip. Across it: dark edge, plate, dark edge, as where it comes out.
ends = np.array([(18, 18, 24), (92, 92, 116), (110, 104, 128), (86, 78, 100), (70, 62, 78), (18, 18, 24)], np.float32)
put('Tail', over(band((648, 902), (-50, -34), 62, (590, 868), (-50, -26), 50, lambda s: np.stack([np.interp(s, (-1, -.86, -.2, .3, .84, 1), ends[:, k]) for k in range(3)], -1)), of(m['TAIL'])), 'tail')
# Behind her arms and her waist the hair goes on, and ends in tips the way it does beside them.
TIPS = [[(388, 489), (364, 493), (347, 503), (336, 522), (331, 549), (327, 584), (320, 612), (317, 642), (311, 668), (303, 693), (308, 697), (317, 682), (321, 704), (318, 728), (331, 708), (335, 690), (342, 712), (339, 740), (352, 716), (357, 702), (362, 690), (368, 677), (376, 654), (380, 640), (378, 600), (378, 540)],
    [(564, 484), (588, 481), (607, 486), (625, 500), (637, 523), (645, 549), (648, 572), (665, 629), (665, 646), (668, 662), (664, 692), (656, 670), (648, 692), (640, 718), (631, 692), (622, 702), (612, 682), (600, 650), (585, 614), (578, 600)], [(660, 636), (700, 636), (706, 650), (716, 668), (698, 666), (684, 660), (668, 652)]]
STRANDS = [[(390.5, 719.5), (398, 724), (406, 731.5)], [(384, 660), (395, 690), (401, 722)], [(550, 719), (546, 726), (539, 731.5)], [(566, 620), (546, 668), (537, 700), (540, 726)], [(356, 520), (340, 590), (330, 650), (320, 724)], [(366, 540), (354, 610), (346, 670), (340, 736)], [(344, 530), (332, 600), (322, 660), (309, 694)], [(610, 500), (625, 570), (638, 640), (640, 714)], [(596, 500), (602, 580), (616, 650), (622, 698)], [(628, 530), (646, 600), (659, 650), (664, 688)], [(672, 640), (690, 652), (714, 667)]]
near = grow(hair > .5, 24) & (top > .5) | (some('EAR_L', 'EAR_R') > .5) & grow(m['HEAD'] > .5, 7) & (yy > 288) | (poly([(384, 330), (566, 330), (566, 470), (520, 500), (436, 500), (384, 470)], 0) > .5)
WAIST = [[(372, 640), (394, 640), (404, 672), (411, 702), (412, 724), (406, 732), (398, 724.5), (391.4, 720), (388, 705), (380, 675), (374, 657)], [(582, 592), (560, 600), (543, 640), (529, 672), (523, 698), (526, 716), (534, 733), (541, 731), (549.9, 719.6), (547, 712), (541, 700), (556, 664), (578, 610)]]
near |= (rest > .5) & grow(hair > .5, 12) & (yy < 600) | (np.maximum.reduce([poly(p, .5) for p in TIPS + WAIST]) > .5)
back = behind(hair, np.maximum(hair, near), 26, .94, grow(np.maximum(arms, rest) > .5, 2) & (light < 64)); hid = back[..., 3] / 255 * (1 - np.clip(hair * 1.02, 0, 1)) * np.maximum(arms, rest > .5)
for p in STRANDS: l = stroke(p, (1, 1.7, 1.7, .8), (54, 22, 20)); a = l[..., 3] / 255 * hid * .85; back[..., :3] = back[..., :3] * (1 - a[..., None]) + l[..., :3] * a[..., None]
put('Hair back', back, 'hairBack')
seen = m['NECK'] * (1 - grow(m['HEAD'] > .02, 2)) * (1 - np.clip(rest, 0, 1)); put('Neck', behind(seen, np.maximum(seen, m['NECK']), 60), 'neck')
charmless = fill(src, poly(CHARM, 2) > .15, (rest > .5) & (src[..., :3].max(-1) < 120)); body = rest * (src[..., 3] / 255); low = np.arange(H)[:, None] * np.ones((1, W))
keep = src.copy(); src[..., :3] = charmless[..., :3]
put('Legs', behind(rest * step(868, 872, low), rest * step(868, 872, low), 18), 'legs')
# Under her arms there's dark suit, and the line her side has there is drawn whole.
ARMPITS = [(366, 502), (396, 491), (436, 480), (447, 462), (516, 460), (523, 480), (556, 481), (574, 486), (588, 496), (598, 505), (603, 520), (601, 535), (593, 546), (585, 556), (581, 566), (581.5, 582), (579.5, 600), (576, 616), (566, 640), (380, 641), (365.5, 623), (360, 603), (359.6, 590), (364.5, 572), (362, 560), (355, 548), (349, 536), (349, 520), (356, 508)]
SIDES = [[(349, 536), (355, 548), (362, 560), (363.8, 572), (360, 583), (359, 592), (359.6, 603), (362, 613), (365.8, 622), (372, 631), (380, 641)], [(601, 535), (593, 546), (585, 556), (581.5, 566), (582, 582), (580, 600), (577.6, 612), (575, 624)]]
under = np.maximum(some('LOCK_L', 'LOCK_R'), some('UPPER_R', 'UPPER_L')) * poly(ARMPITS, 1.2); seen = rest * step(905, 901, low)
suit = behind(seen, np.maximum(seen, under), 18, 1, grow(some('LOCK_L', 'LOCK_R') > .5, 2) & (warm > 40), (warm < 14) & (light < 110)); lines = [stroke(p, (2.6, 2.6), (14, 13, 18)) for p in SIDES]
for l in lines: l[..., 3] *= some('UPPER_R', 'UPPER_L') > .3
put('Body', over(*lines, suit), 'body'); src[:] = keep
put('Charm', of(m['CHARM']), 'bodySway')
put('Arm L', of(np.maximum(poly([*UPPER_L[:10], (301, 712), (330, 724), (357, 716), *UPPER_L[11:]]), extra['UPPER_L'])), 'arm'); put('Hand L', of(m['HAND_L']), 'arm'); put('Forearm L', of(m['FORE_L']), 'arm')
put('Arm R', of(np.maximum(poly([*UPPER_R[:10], (682, 651), (664, 706), (634, 718), *UPPER_R[10:]]), extra['UPPER_R'])), 'arm'); put('Hand R', of(m['HAND_R']), 'arm'); put('Forearm R', of(m['FORE_R']), 'arm')
put('Lock L', of(m['LOCK_L']), 'hairFront'); put('Lock R', of(m['LOCK_R']), 'hairFront')
def beneath(s, by): n = len(s) - 1; return [(x + by * np.sin(np.pi * min(1, i / n * 1.25) / 2), y + 16 * np.sin(np.pi * i / n) ** .6 + 3) for i, (x, y) in enumerate(s)]
for side, ear, cap, by in (('L', EAR_L, capL, 16), ('R', EAR_R, capR[:-1], -16)):
    a = np.maximum(poly(ear), extra['EAR_' + side]); more = poly([*beneath(cap, by), *ear[len(cap):]]); put(f'Cat ear {side}', behind(a, np.maximum(a, more), 26, .9), 'headUpright')

# ---- the face
eyes = dict(
    L=dict(opening=[(415.7, 381.4), (420.7, 376.4), (426.4, 374.4), (432.1, 373.2), (440, 374), (445.7, 377.1), (450, 382.9), (449.6, 388.2), (447, 391), (442, 392.7), (436.4, 394), (430.7, 394.5), (425, 394.2), (421.2, 393.2), (418, 389)], iris=((436.7, 383.4), (11.1, 10.6)), region=[(396, 385), (402, 377), (411, 371.5), (421, 367.5), (432, 365.5), (443, 367.5), (452, 373), (460, 381.5), (459, 388), (455, 394), (448, 397.5), (436, 400), (423, 400), (415, 396.5), (407, 389.5)],
        shut=([(405, 384), (415, 391.5), (429, 395.5), (442, 393.5), (453, 386)], [[(407, 387), (402, 388.5), (397, 387)], [(413, 391), (408, 394), (403, 394.5)], [(421, 394), (417, 398), (412, 400)]]), blush=(431, 404)),
    R=dict(opening=[(494.7, 375.4), (499.3, 370.7), (504.3, 366.9), (509.3, 364.3), (515.7, 363.4), (522.1, 364.5), (527.9, 366.9), (530.4, 370.7), (528.8, 376.4), (525.8, 381.3), (520.7, 383.9), (512.1, 384.7), (504.3, 384.4), (499.3, 381.8), (496.1, 378.8)], iris=((511.4, 374.2), (11.3, 10.7)), region=[(488, 380), (492, 371), (499, 363), (508, 357.5), (518, 355.8), (528, 357), (537, 359), (548, 359), (545, 366), (538, 371), (533, 379), (527, 386.5), (519, 390), (509, 390.5), (500, 389.5), (492, 385)],
        shut=([(492, 380.5), (502, 386.5), (515, 387.5), (528, 382.5), (538, 372.5)], [[(536, 376), (542, 375.5), (547, 372.5)], [(530, 381), (536, 382.5), (542, 381)], [(523, 385), (528, 388), (534, 388.5)]]), blush=(519, 394)))
MOUTH = [(453, 421), (460, 422), (478, 420.5), (491, 417), (500, 415), (505, 420), (500, 428), (491, 435), (479, 439.5), (466, 436), (455, 431.5)]
BROWS = dict(L=([(405.5, 356.8), (411, 353.6), (416, 351.4), (423, 350), (430, 349.4), (440, 349.4), (446, 352.4)], 4.2, 3.2, [(400, 350, 0), (408.5, 350, 0), (415.6, 348, -.1), (423.8, 348, -.21), (441.2, 348, .42), (448.5, 348, .42), (458, 348, .5)]),
    R=([(486.5, 346.4), (492, 343.6), (500, 340.6), (506, 339), (514, 338), (524, 336.8)], 4.4, 4, [(478, 340, -.1), (487.8, 340, -.143), (505.7, 340, .6), (513.3, 340, .57), (519.3, 340, .6), (536, 340, .5)]))
head = of(m['HEAD']); lum = src[..., :3].mean(-1); sat = src[..., 0] - src[..., 2]
known = (m['HEAD'] > .9) & (lum > 118) & (sat > 40)
soft = np.maximum.reduce([poly(e['region'], 2.2) for e in eyes.values()] + [poly(MOUTH, 2.2)]); fresh = fill(head, soft > .02, known & (soft < .02)); skin = head.copy(); skin[..., :3] += (fresh[..., :3] - head[..., :3]) * step(.04, .8, soft)[..., None]; brows = {}
def across(img, pts, up, down, strands):
    # What's under a brow: each strand goes on from just above it to just below it. A strand: x and y of a point, and how far it leans.
    c = np.array(curve(pts, 12)); r = img.copy(); g = poly([*[(x, y - up) for x, y in c], *[(x, y + down) for x, y in reversed(c)]], .8); us = np.arange(len(strands))
    def at(x, y): x0, y0 = int(np.floor(x)), int(np.floor(y)); fx, fy = x - x0, y - y0; return (img[y0, x0, :3] * (1 - fx) + img[y0, x0 + 1, :3] * fx) * (1 - fy) + (img[y0 + 1, x0, :3] * (1 - fx) + img[y0 + 1, x0 + 1, :3] * fx) * fy
    for y, x in zip(*np.nonzero(g > .01)):
        where = lambda v: np.array([sx + k * (v - sy) for sx, sy, k in strands]); u = np.interp(x, where(y), us); m = np.interp(x, c[:, 0], c[:, 1]); a, b = m - up - .6, m + down + .6
        for _ in range(3): a = np.interp(np.interp(u, us, where(a)), c[:, 0], c[:, 1]) - up - .6; b = np.interp(np.interp(u, us, where(b)), c[:, 0], c[:, 1]) + down + .6
        t = np.clip((y - a) / max(1, b - a), 0, 1); r[y, x, :3] = at(np.interp(u, us, where(a)), a) * (1 - t) + at(np.interp(u, us, where(b)), b) * t
    r[..., :3] = img[..., :3] + (r[..., :3] - img[..., :3]) * g[..., None]; return r, g
for side, (pts, up, down, strands) in BROWS.items():
    f, g = across(skin, pts, up, down, strands); a = step(16, 60, (f[..., :3] - skin[..., :3]).max(-1)) * g; l = skin.copy(); l[..., :3] = np.clip(f[..., :3] + (skin[..., :3] - f[..., :3]) / np.maximum(a, .05)[..., None], 0, 255); l[..., 3] = 255 * a; brows[side] = l; skin = f
def lifted(region, lo, hi, minus=None):
    a = step(lo, hi, np.abs(head[..., :3] - skin[..., :3]).max(-1)) * (region > 0) * (1 if minus is None else 1 - minus); r = head.copy(); r[..., :3] = np.clip(skin[..., :3] + (head[..., :3] - skin[..., :3]) / np.maximum(a, .03)[..., None], 0, 255); r[..., 3] = 255 * a; return r
put('Face', skin, 'face'); LASH = (44, 12, 20)
for side, e in eyes.items():
    o = curve(e['opening'] + e['opening'][:1]); n = poly(o, .8); (cx, cy), (rx, ry) = e['iris']; r = np.hypot((xx + .5 - cx) / rx, (yy + .5 - cy) / ry); wh = (n > .6) & (r > 1.12) & (src[..., :3].min(-1) > 140); w = fill(src, (n > 0) & ~shrink(wh, 1), shrink(wh, 1)); w[..., :3] = np.asarray(Image.fromarray(w[..., :3].astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), np.float32); w[..., 3] = 255 * n; t = min(p[1] for p in o); w[..., :3] *= (1 - .42 * step(7, 0, yy - t))[..., None]
    b = np.zeros((H, W, 4), np.float32); b[..., :3] = (224, 72, 62); q = np.hypot((xx - e['blush'][0]) / 17, (yy - e['blush'][1]) / 6.5); b[..., 3] = 120 * np.exp(-1.4 * q * q) * (q < 1.6); put(f'Blush {side}', b, 'blush')
    put(f'Eye white {side}', w, 'eyeWhite'); i = src.copy(); i[..., 3] = 255 * step(1.03, .97, r) * (n > .02); put(f'Iris {side}', i, 'iris'); put(f'Eyelid {side}', lifted(poly(e['region'], 2.2), 5, 30, n), 'eyelid')
    line, lashes = e['shut']; put(f'Eye closed {side}', over(*[stroke(p, (2, .6), LASH) for p in lashes], stroke(line, (1.3, 2.7, 3.1, 2.4, 1), LASH)), 'eyeClosed')
# An open mouth, drawn here: she only came with a smile.
up = curve([(460, 425.5), (468, 426.5), (479, 425.5), (490, 423.8), (497, 421.2)]); lip = poly([*up, *curve([(497, 421.2), (494, 431), (487, 439), (479, 441.5), (470, 439.5), (463, 433.5), (460, 425.5)])], .5)
mo = np.zeros((H, W, 4), np.float32); mo[..., :3] = (98, 24, 32); mo[..., 3] = 255 * lip; tongue = np.hypot((xx - 479.5) / 12.5, (yy - 442) / 8.5); mo[..., :3] += (np.array((206, 88, 84)) - mo[..., :3]) * step(1.05, .85, tongue)[..., None]
teeth = np.maximum(poly([(462, 425), (497, 421), (496, 424.6), (463, 428.4)], .6), np.maximum(poly([(465.5, 427), (470, 427), (468, 432)], .4), poly([(488.5, 425), (493, 424.4), (491, 429.6)], .4))) * lip; mo[..., :3] += (np.array((250, 240, 232)) - mo[..., :3]) * teeth[..., None]
edge = [stroke(up, (1.8, 1.6, 1.5, 1.6, 1.8), (62, 16, 20)), stroke([(497, 421.2), (494, 431), (487, 439), (479, 441.5), (470, 439.5), (463, 433.5), (460, 425.5)], (1.5, 1.2, 1, .9, 1, 1.2, 1.5), (96, 34, 32))]
put('Mouth open', over(mo, *edge), 'mouthOpen'); put('Mouth', lifted(poly(MOUTH, 2.2), 5, 26), 'mouth')
for side, l in brows.items(): put(f'Brow {side}', l, 'brow')
json.dump(dict(w=W, h=H, layers=out), open(O + '/layers.json', 'w'), indent=1)

# ---- what it comes to: as drawn, and each piece by itself
def comp(names=None, skip=(), bg=(90, 110, 140)):
    r = np.zeros((H, W, 3), np.float32) + bg
    for o in out:
        if (names and o['name'] not in names) or o['name'] in skip: continue
        q = np.fromfile(f"{O}/{o['f']}.raw", np.uint8).reshape(o['h'], o['w'], 4).astype(np.float32); al = q[..., 3:] / 255; s = r[o['y']:o['y'] + o['h'], o['x']:o['x'] + o['w']]; s[:] = s * (1 - al) + q[..., :3] * al
    return r
img = lambda a: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
hid = [o['name'] for o in out if o['role'] in ('eyeClosed', 'blush', 'mouthOpen')]; full = comp(skip=hid); a = src[..., 3:] / 255; was = src[..., :3] * a + np.array((90, 110, 140)) * (1 - a); d = np.abs(full - was).max(-1); print('differs from the drawing by more than 24 in', int((d > 24).sum()), 'pixels, most', d.max())
s = Image.new('RGB', (1900, 1400), (30, 30, 40)); s.paste(img(full).resize((625, 1120), Image.LANCZOS), (0, 0)); s.paste(img(np.repeat(np.clip(d * 5, 0, 255)[..., None], 3, -1)).resize((390, 700)), (630, 0))
x, y = 1030, 0
for o in out:
    q = Image.fromarray(np.fromfile(f"{O}/{o['f']}.raw", np.uint8).reshape(o['h'], o['w'], 4), 'RGBA'); k = min(200 / o['w'], 220 / o['h'], 4); q = q.resize((max(1, int(o['w'] * k)), max(1, int(o['h'] * k))), Image.LANCZOS)
    if x + 200 > 1900: x = 630 if y >= 700 - 236 else 1030; y += 236
    b = Image.new('RGBA', (200, 232), (90, 110, 140, 255)); b.alpha_composite(q, (0, 12)); s.paste(b.convert('RGB'), (x, y)); ImageDraw.Draw(s).text((x + 2, y), o['name'], fill='white'); x += 206
s.save(O + '/parts.png'); fb = (385, 330, 565, 475); t = Image.new('RGB', (1500, 1210)); t.paste(img(full).crop(fb).resize((750, 604), Image.LANCZOS), (0, 0)); t.paste(img(comp(skip=[*[o['name'] for o in out if o['role'] in ('eyeWhite', 'iris', 'eyelid', 'mouth')], *[]])).crop(fb).resize((750, 604), Image.LANCZOS), (750, 0)); t.paste(img(comp(['Face'])).crop(fb).resize((750, 604), Image.LANCZOS), (0, 606)); t.paste(img(comp([o['name'] for o in out if o['role'] in ('eyeWhite', 'brow', 'mouth')])).crop(fb).resize((750, 604), Image.LANCZOS), (750, 606)); t.save(O + '/face.png')
