#!/usr/bin/env python3
"""13.7.3 — retire le sol : efface l'alpha sous une ligne de base (px sur 1024) puis ne garde que la plus grande composante
(+ composantes > 1 % de sa taille) ; réécrit master + WebP 32…512 (recadrage). Usage : floor.py <masters> <icônes> id=base,id=base"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
M, ICONS = sys.argv[1], sys.argv[2]
SIZES = [32, 48, 64, 96, 128, 256, 512]
for spec in sys.argv[3].split(','):
    ident, base = spec.split('=')
    p = os.path.join(M, ident + '.png')
    im = Image.open(p).convert('RGBA')
    a = np.array(im)
    a[int(base):, :, 3] = 0
    lab, n = ndi.label(a[..., 3] > 20)
    sizes = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 0.01 * sizes.max()])
    a[..., 3] = np.where(keep, a[..., 3], 0)
    im = Image.fromarray(a)
    im.save(p, optimize=True)
    x0, y0, x1, y1 = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    pad = int(0.03 * max(im.size))
    c = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))
    for s in SIZES:
        k = s / max(c.size)
        c.resize((max(1, round(c.width * k)), max(1, round(c.height * k))), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    print(ident, 'ok')
