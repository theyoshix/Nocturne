"""Proves that Lunaris can still be made exactly as she is: makes all of her small art again from the pictures, and compares it with src/luna.

    python scripts/prove.py

It works in a folder of its own that it throws away afterwards, and never writes anything here. Run it before and after changing any script she's
made with. It needs art/Lunaris Pixel, which isn't in the repository. docs/lunaris.md says what each step does."""
import shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent; ART = HERE.parent / 'art/Lunaris Pixel'
SHEETS = ['sitting', 'socks', 'bare', 'change', 'nap', 'stretch', 'faces', 'star', 'candy']
TOLD = ['src/luna/lunaris-change.json', 'src/luna/lunaris-stretch.json', 'scripts/lunaris/sitting-change.json']
#: What can be made at the same time. Each line needs the one before.
STEPS = [[['sitting.py', f'scripts/lunaris/{n}.json'] for n in ('sitting', 'sitting-socks', 'sitting-bare')] + [['changing.py'], ['idol.py']],
         [['sitting.py', 'scripts/lunaris/sitting-change.json'], ['stretching.py'], ['faces.py']], [['napping.py']]]

if __name__ == '__main__':
    if not ART.exists(): raise SystemExit(f'Her pictures are missing: {ART}')
    with tempfile.TemporaryDirectory() as t:
        app, to = Path(t) / 'app', Path(t) / 'art/Lunaris Pixel'
        shutil.copytree(HERE / 'scripts', app / 'scripts', ignore=shutil.ignore_patterns('__pycache__')); (app / 'src/luna').mkdir(parents=True)
        shutil.copytree(ART, to, ignore=shutil.ignore_patterns('4096', '*cutout*', 'Stage'))
        for p in (to / 'Outfits/Changing').glob('*.png'): p.unlink()
        def run(a):
            r = subprocess.run([sys.executable, '-X', 'utf8', f'scripts/{a[0]}', *a[1:]], cwd=app, capture_output=True, text=True, encoding='utf8')
            if r.returncode: print(' '.join(a), 'failed:', r.stderr.strip()[-600:])
        for step in STEPS:
            with ThreadPoolExecutor(5) as e: list(e.map(run, step))
        same = lambda f: (app / f).exists() and (app / f).read_bytes().replace(b'\r\n', b'\n') == (HERE / f).read_bytes().replace(b'\r\n', b'\n') if f.endswith('.json') else (app / f).exists() and (app / f).read_bytes() == (HERE / f).read_bytes()
        files = [f'src/luna/lunaris-{n}.webp' for n in SHEETS] + TOLD; wrong = [f for f in files if not same(f)]
    if wrong: raise SystemExit('NOT the same as in Nocturne anymore: ' + ', '.join(wrong))
    print(f'All {len(files)} come out exactly as they are in Nocturne.')
