#!/usr/bin/env python3
"""13.7 (site) — recadre sur le contenu les illustrations de CLASSE (arme-*, objet-*) : masters PNG inchangés, WebP non carrés (grand côté = taille).
Local, sans réseau ni dépense."""
import os
from PIL import Image
root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
M = os.environ.get('MASTERS') or os.path.join(root, 'assets/illustrations/premium-site-13-7/masters')
ICONS = os.path.join(root, 'apps/web/public/icons')
SIZES = [32, 48, 64, 96, 128, 256, 512]
n = 0
for f in sorted(os.listdir(M)):
    if not f.startswith(('arme-', 'objet-')):
        continue
    ident = f[:-4]
    im = Image.open(os.path.join(M, f)).convert('RGBA')
    bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    pad = int(0.03 * max(im.size))
    x0, y0, x1, y1 = bb
    im = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))
    for s in SIZES:
        k = s / max(im.size)
        im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    n += 1
print(n, 'illustrations recadrées')
