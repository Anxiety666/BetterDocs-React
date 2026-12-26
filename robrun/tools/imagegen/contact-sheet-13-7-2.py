#!/usr/bin/env python3
"""Planche de contact (lecture seule) : contact-sheet-13-7-2.py <dossier> <sortie.png> [--from=N --count=N --cell=256 --cols=6] (fond sombre ET clair par vignette)."""
import sys, os, glob
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
kv = dict(a[2:].split('=') for a in sys.argv[3:] if a.startswith('--'))
cell, cols, start, count = int(kv.get('cell', 256)), int(kv.get('cols', 6)), int(kv.get('from', 0)), int(kv.get('count', 24))
files = sorted(glob.glob(os.path.join(src, '*.png')))[start:start + count]
rows = (len(files) + cols - 1) // cols
W, H = cols * cell, rows * (cell + 18)
sheet = Image.new('RGB', (W, H), (30, 30, 34))
d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGBA').resize((cell, cell))
    bg = Image.new('RGBA', (cell, cell), (22, 22, 26, 255))
    bg.alpha_composite(im)
    x, y = (i % cols) * cell, (i // cols) * (cell + 18)
    sheet.paste(bg.convert('RGB'), (x, y + 18))
    d.text((x + 3, y + 3), os.path.basename(f)[:38], fill=(230, 230, 230))
sheet.save(out)
print(len(files), 'vignettes ->', out)
