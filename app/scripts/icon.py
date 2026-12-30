"""Draws Nocturne's icon: a moon with a cat's ears, and sound where it's cut away. From `app`: python scripts/icon.py

Writes everything in src-tauri/icons, in the colors of WORN. The rest go in icons/choices, to swap in some day. Needs Pillow and Edge.
Up to 32 pixels there's a simpler drawing, with fewer, wider bars and a stronger edge."""
import io, math, os, random, struct, subprocess, tempfile
from pathlib import Path
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'src-tauri'
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
WORN = 'dusk'
# Tile from top to bottom, moon from light to dark, bars from top to bottom, edge from corner to corner
COLORS = {
    'dusk': (('#451658', '#200c38', '#080818'), ('#fff8dc', '#ffc08a', '#ff3f8e'), ('#a5fff2', '#22c3ff'), ('#ffd08a', '#b04cff')),
    'violet': (('#2b1a63', '#140f38', '#07101f'), ('#ffffff', '#c9b8ff', '#8b5cff'), ('#a5fff2', '#22c3ff'), ('#b59bff', '#27d3ff')),
    'magenta': (('#4a1158', '#210a36', '#080818'), ('#ffffff', '#ffb0ec', '#ff3fb4'), ('#a5fff2', '#22c3ff'), ('#ff6fd0', '#27d3ff')),
    'gold': (('#27306e', '#121842', '#070a1c'), ('#fffdf0', '#ffe6a3', '#ffb84d'), ('#c9d6ff', '#7f9bff'), ('#ffe6a3', '#7f9bff')),
    'red': (('#4a1626', '#230b18', '#0c060c'), ('#fff4ee', '#ffb3a6', '#ff4f62'), ('#ffe9d6', '#ffb27a'), ('#ff9c8c', '#ff4f62')),
}

def fade(name, colors, where):
    at = (0, 1) if len(colors) == 2 else (0, .5, 1)
    return f'<linearGradient id="{name}" {where}>' + ''.join(f'<stop offset="{a}" stop-color="{c}"/>' for a, c in zip(at, colors)) + '</linearGradient>'

def ear(at, lean):
    p = lambda r, d: '%.1f %.1f' % (124 + r * math.cos(math.radians(d)), 146 + r * math.sin(math.radians(d)))
    return f'<path d="M{p(74, at - 21)} L{p(124, at + lean)} L{p(74, at + 21)}Z" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>'

def draw(colors, small=False):
    tile, moon, bars, edge = colors
    size, down, bite, sound, wide, mid, line = (1, 4, (154, 160, 61), ((136, 46), (163, 86), (190, 52)), 18, 160, 12) if small else (.95, 3, (152, 158, 60), ((125, 30), (148, 68), (171, 48), (194, 22)), 14, 149, 7)
    at = 4 + line / 2
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs>'
        + fade('tile', tile, 'x1="0" y1="0" x2=".7" y2="1"') + fade('moon', moon, 'gradientUnits="userSpaceOnUse" x1="50" y1="30" x2="190" y2="220"')
        + fade('bars', bars, f'gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="{mid - 42}" y2="{mid + 42}"') + fade('edge', edge, 'x1="0" y1="0" x2="1" y2="1"')
        + f'<mask id="cat"><g fill="#fff" transform="translate(128 {128 + down}) scale({size}) translate(-126 -138)">{ear(-119, 5)}{ear(-61, -5)}<circle cx="124" cy="146" r="82"/><circle cx="{bite[0]}" cy="{bite[1]}" r="{bite[2]}" fill="#000"/></g></mask></defs>'
        + f'<rect x="{at}" y="{at}" width="{256 - 2 * at}" height="{256 - 2 * at}" rx="54" fill="url(#tile)" stroke="url(#edge)" stroke-width="{line}"/><rect width="256" height="256" fill="url(#moon)" mask="url(#cat)"/>'
        + ''.join(f'<rect x="{x - wide / 2}" y="{mid - h / 2}" width="{wide}" height="{h}" rx="{wide / 2}" fill="url(#bars)"/>' for x, h in sound) + '</svg>\n')

def shoot(body, wide, high):
    """What Edge makes of it, see-through where nothing's drawn."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        page, shot = Path(d) / 'page.html', Path(d) / 'shot.png'
        page.write_text('<meta charset="utf8"><style>body{margin:0;overflow:hidden}svg{display:block}</style>' + body, encoding='utf8')
        subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', f'--window-size={wide},{high}', f'--user-data-dir={d}/edge', f'--screenshot={shot}', page.as_uri()], capture_output=True, timeout=60, check=True)
        return Image.open(io.BytesIO(shot.read_bytes())).convert('RGBA').crop((0, 0, wide, high))

def ico(pictures):
    """Biggest last, each as a PNG, which Windows has read since Vista."""
    data = [(p.width, png(p)) for p in pictures]
    at, head, rest = 6 + 16 * len(data), struct.pack('<HHH', 0, 1, len(data)), b''
    for w, b in data:
        head += struct.pack('<BBBBHHII', w % 256, w % 256, 0, 0, 1, 32, len(b), at + len(rest)); rest += b
    return head + rest

def png(p): b = io.BytesIO(); p.save(b, 'PNG', optimize=True); return b.getvalue()

def side(tile, moon, icon):
    """The tall picture on the installer's first and last page, four times over so it can be made smaller cleanly."""
    r = random.Random(7); w, h = 164, 314
    n, bars = 33, ''
    for i in range(n):
        x = (i + .5) * w / n; tall = 8 + 70 * abs(math.sin(i * .55) * math.cos(i * .21)) * r.uniform(.55, 1)
        bars += f'<rect x="{x - 1.2:.1f}" y="{246 - tall / 2:.1f}" width="2.4" height="{tall:.1f}" rx="1.2" fill="url(#sound)"/>'
    stars = ''.join(f'<circle cx="{r.uniform(4, 160):.0f}" cy="{r.uniform(4, 190):.0f}" r="{r.choice((.5, .7, 1))}" fill="#fff" opacity="{r.uniform(.25, .8):.2f}"/>' for _ in range(34))
    body = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * 4}" height="{h * 4}" viewBox="0 0 {w} {h}"><defs>' + fade('night', tile, 'x1="0" y1="0" x2=".3" y2="1"') + fade('sound', moon, f'gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="{w}" y2="0"') + f'</defs><rect width="{w}" height="{h}" fill="url(#night)"/>{stars}{bars}</svg>'
    p = shoot(body, w * 4, h * 4).resize((w, h), Image.LANCZOS)
    p.alpha_composite(icon.resize((104, 104), Image.LANCZOS), (30, 52))
    return p.convert('RGB')

if __name__ == '__main__':
    icons = OUT / 'icons'; (icons / 'choices').mkdir(exist_ok=True)
    for name, c in COLORS.items():
        for small in (False, True): (icons / 'choices' / f'{name}{"-small" if small else ""}.svg').write_text(draw(c, small), encoding='utf8', newline='\n')
    big, little = (shoot(draw(COLORS[WORN], s).replace('<svg ', '<svg width="1024" height="1024" ', 1), 1024, 1024) for s in (False, True))
    at = lambda n: (little if n <= 32 else big).resize((n, n), Image.LANCZOS)
    for name, n in (('32x32', 32), ('64x64', 64), ('128x128', 128), ('128x128@2x', 256), ('icon', 512), ('tray-16', 16), ('tray-20', 20), ('tray-24', 24)): (icons / f'{name}.png').write_bytes(png(at(n)))
    (OUT / 'icon-source.png').write_bytes(png(big))
    (icons / 'icon.ico').write_bytes(ico([at(n) for n in (16, 20, 24, 32, 36, 40, 48, 64, 96, 128, 256)]))
    top = Image.new('RGBA', (150, 57), '#fff'); top.alpha_composite(at(48), (97, 5)); top.convert('RGB').save(icons / 'installer-top.bmp')
    side(*COLORS[WORN][:2], big).save(icons / 'installer-side.bmp')
