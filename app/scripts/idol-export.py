"""Pictures of Lunaris in her stage outfits to keep or use elsewhere: cutouts of 4096 by 4096 with every face, her singing, waving and
jumping, and emojis of that.

    python -X utf8 scripts/idol-export.py [folder]

It takes the parts that scripts/idol.py made and moves them the way src/theater/idol.ts does. Every dot's enlarged by whole pixels."""
import math
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from moving import save

HERE = Path(__file__).resolve().parent.parent
TO = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / 'art/Lunaris Pixel/Stage'
WIDE, HIGH, NECK, WAIST = 152, 242, 58, 104
TAIL, REST, ARM, MIC, SHUT, SMILE, CLOSED, HALF, LEGS, SKIRT, JUMP, LEFT, RIGHT, LIFT, LAND = range(15)
FACES = {'singing': (0, 0), 'half open': (0, HALF), 'smiling': (0, CLOSED), 'eyes closed singing': (SHUT, 0), 'eyes closed': (SHUT, CLOSED), 'happy': (SMILE, 0), 'happy smile': (SMILE, CLOSED)}
POSES = {'knees bent': dict(bend=3), 'wave left': dict(arm=LEFT), 'wave right': dict(arm=RIGHT), 'jump': dict(legs=JUMP), 'arm up': dict(arm=LIFT), 'landing': dict(legs=LAND, bend=3), 'jump, arm up': dict(legs=JUMP, arm=LIFT, eyes=SMILE)}


def put(parts, low, eyes=0, mouth=0, nod=0, bend=0, legs=LEGS, arm=ARM, tail=.6):
    out = np.zeros((HIGH, WIDE, 4), np.uint8)
    if arm != ARM:
        nod = 0
    for y in range(HIGH):
        def row(part, at, dx=0):
            if 0 <= at < HIGH:
                line = np.zeros((WIDE, 4), np.uint8)
                a, b = max(0, dx), min(WIDE, WIDE + dx)
                line[a:b] = parts[part, at, a - dx:b - dx]
                on = line[:, 3] > 0
                out[y][on] = line[on]
        body = y - bend
        up, head = max(0, low - body), body - nod < NECK
        # In a picture that ends at her waist it wouldn't be on her.
        if tail is not None:
            row(TAIL, body, round(math.sin(tail - up * .045) * 4 * min(1, up / 50)))
        row(legs, y)
        if body >= WAIST:
            if legs != JUMP:
                row(SKIRT if legs == LEGS else LAND + 1, body)
            row(REST if arm == ARM else arm, body)
            continue
        at = body - nod if head else body
        row(REST if arm == ARM else arm, at)
        if head:
            for face in (eyes, mouth):
                if face:
                    row(face, at)
        if arm == ARM:
            row(ARM, body)
        row(MIC, body)
    return Image.fromarray(out)


def square(pic, size, up=0):
    out = Image.new('RGBA', (256, 256))
    out.paste(pic, (48, 7 - up))
    return out.resize((size, size), Image.NEAREST)


for name, low in (('star', 149), ('candy', 129)):
    parts = np.asarray(Image.open(HERE / f'src/luna/lunaris-{name}.webp').convert('RGBA')).reshape(16, HIGH, WIDE, 4)
    cut = TO / 'Cutouts'
    cut.mkdir(parents=True, exist_ok=True)
    for say, (eyes, mouth) in FACES.items():
        square(put(parts, low, eyes, mouth), 4096).save(cut / f'{name.title()} {say}.png')
    # Only what there's a picture of.
    letter = {'star': 'A', 'candy': 'B'}[name]
    for say, how in POSES.items() if (TO.parent / f'Lunaris Idol {letter}-5.jpg').exists() else ():
        square(put(parts, low, **how), 4096).save(cut / f'{name.title()} {say}.png')
    # At 120 beats a minute, twenty pictures a second. Everything comes back to where it started.
    full = f'Lunaris {name.title()}'
    move, small = HERE.parent / 'art/Animations' / full, HERE.parent / 'art/Emoji'
    move.mkdir(parents=True, exist_ok=True)
    (small / '128px').mkdir(parents=True, exist_ok=True)

    def film(count, how, every=50, tail=True):
        """How she is in every one of them, and how high off the floor. The same one twice is one that stays longer."""
        out = []
        for i in range(count):
            hop, look = how(i * every / 1000)
            if not tail:
                look['tail'] = None
            pic = Image.new('RGBA', (WIDE, HIGH + 8))
            pic.paste(put(parts, low, **look), (0, 8 - hop))
            if out and out[-1][0].tobytes() == pic.tobytes():
                out[-1][1] += every
            else:
                out.append([pic, every])
        return out

    def sings(t, waves=False, eyes=0):
        beat, turn = t % .5, math.tau * t / 4
        mouth = (0, HALF, CLOSED)[int(beat / .5 * 3)] if t % 4 < 3.5 else CLOSED
        return 0, dict(eyes=eyes or (SHUT if 1.5 <= t < 1.6 else 0), mouth=mouth, nod=int(.1 < beat < .31 and int(t * 2) % 2), bend=round(3 * math.sin(math.pi * min(1, beat / .4))), arm=(LEFT, RIGHT)[int(t * 4) % 2] if waves else ARM, tail=turn * 2)

    def jumps(t):
        k, turn = (t % .5 - .05) / .35, math.tau * t
        if 0 <= k < 1:
            return round(28 * k * (1 - k)), dict(eyes=SMILE, legs=JUMP, arm=LIFT, tail=turn)
        return 0, dict(eyes=SMILE, mouth=HALF, legs=LAND, bend=3, arm=LIFT, tail=turn)

    def clicked(t):
        """She hops, lands low, hops back up and is herself again."""
        turn = math.tau * t / 3
        for start, after in ((.5, LAND), (1.1, LEGS)):
            k = (t - start) / .35
            if 0 <= k < 1:
                return round(28 * k * (1 - k)), dict(eyes=SMILE, legs=JUMP, tail=turn)
        low_ = .85 <= t < 1.1
        return 0, dict(eyes=SMILE if .4 <= t < 2.2 else 0, mouth=HALF if .4 <= t < 2.2 else CLOSED, legs=LAND if low_ else LEGS, bend=3 if low_ or .4 <= t < .5 else 0, tail=turn)

    films = {'singing': film(80, sings), 'waving': film(80, lambda t: sings(t, True)), 'jumping': film(20, jumps), 'clicked': film(60, clicked)}
    for say, f in films.items():
        print(full, say, save(f, move / f'{full} {say}', 4))
        box = move / 'Frames' / f'{full} {say}'
        box.mkdir(parents=True, exist_ok=True)
        for old in box.glob('*.png'):
            old.unlink()
        for i, (p, t) in enumerate(f):
            p.resize((p.width * 4, p.height * 4), 0).save(box / f'{i + 1:02} ({t} ms).png')
        sheet = Image.new('RGBA', (8 * WIDE, -(-len(f) // 8) * (HIGH + 8)))
        for i, (p, _) in enumerate(f):
            sheet.paste(p, (i % 8 * WIDE, i // 8 * (HIGH + 8)))
        sheet.save(move / 'Frames' / f'{full} {say} sheet.png')

    # Small enough for a chat: her head, 64 dots across, or down to her waist with her hand in it, 128 across.
    def crop(p, left, top, size):
        c = p.crop((left, top, left + size, top + size))
        q = c.load()
        for i, k in enumerate((9, 6, 4, 3, 2, 1, 1)):
            for x in [*range(k), *range(size - k, size)]:
                q[x, size - 1 - i] = (0, 0, 0, 0)
        return c

    def tight(f, *box):
        out = []
        for p, t in f:
            c = crop(p, *box)
            if out and out[-1][0].tobytes() == c.tobytes():
                out[-1][1] += t
            else:
                out.append([c, t])
        return out

    # Chats take no more than 256 KB, so these are short.
    # Candy's hand is down by her skirt when she waves, where these pictures don't go.
    def seen(say):
        return name == 'star' or 'wave' not in say
    head, bust, high = (35, 6, 64), (10, 2, 128), (22 if name == 'candy' else 18, 0, 128)
    for say, look, box in [x for x in ((full, {}, head), (f'{full} happy', dict(eyes=SMILE), head), (f'{full} smile', dict(mouth=CLOSED), head), (f'{full} wave', dict(arm=LEFT, eyes=SMILE), bust), (f'{full} cheer', dict(arm=LIFT, eyes=SMILE), high)) if seen(x[0])]:
        pic = Image.new('RGBA', (WIDE, HIGH + 8))
        pic.paste(put(parts, low, **look, tail=None), (0, 8))
        c = crop(pic, *box)
        c.resize((512, 512), 0).save(small / f'{say}.png')
        c.resize((128, 128), 0).save(small / '128px' / f'{say}.png')
    for say, f, box in (('emoji', film(20, sings, 100), head), ('happy emoji', film(10, lambda t: sings(t, eyes=SMILE), 100), head), ('wave emoji', film(20, lambda t: sings(t, True, SMILE), tail=False), bust), ('cheer emoji', film(20, jumps, tail=False), high)):
        if seen(say):
            print(full, say, save(tight(f, *box), move / f'{full} {say}', 128 // box[2]))
