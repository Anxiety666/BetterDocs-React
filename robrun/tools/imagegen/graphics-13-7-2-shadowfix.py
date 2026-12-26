#!/usr/bin/env python3
"""13.7.2 — retire des masters détourés les traînées roses d'ombre posées au bas de l'objet (reste de la clé magenta sur le sol).
Composantes de teinte « fond » fines (< 12 % de la hauteur de l'objet) situées dans le dernier quart du cadre. Réécrit master + WebP 32…512."""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
M, ICONS = sys.argv[1], sys.argv[2]
SIZES = [32, 48, 64, 96, 128, 256, 512]
fixed = 0
for f in sorted(os.listdir(M)):
    if not f.endswith('.png'):
        continue
    ident = f[:-4]
    im = Image.open(os.path.join(M, f)).convert('RGBA')
    a = np.array(im).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3]
    s = np.maximum(rgb.sum(-1), 1)
    u, v = (rgb[..., 0] - rgb[..., 1]) / s, (rgb[..., 2] - rgb[..., 1]) / s
    ratio = v / np.maximum(u, 1e-3)
    hue = (al > 20) & (u > 0.27) & (v > 0.10) & (np.abs(ratio - 0.45) < 0.14) & (rgb.mean(-1) > 30)
    ys, xs = np.where(al > 20)
    if len(ys) == 0:
        continue
    y0, y1 = ys.min(), ys.max()
    bh = y1 - y0 + 1
    lab, n = ndi.label(ndi.binary_dilation(hue, iterations=3))
    kill = np.zeros_like(hue)
    for k in range(1, n + 1):
        yy, xx = np.where((lab == k) & hue)
        if len(yy) < 25:
            continue
        if yy.mean() > y0 + 0.68 * bh and (yy.max() - yy.min() + 1) < 0.26 * bh:
            kill |= (lab == k)
    if not kill.any():
        continue
    kill = ndi.binary_dilation(kill, iterations=2) & (al > 0)
    al2 = np.where(kill, 0, al)
    al2 = ndi.gaussian_filter(al2, 0.6) * (al2 > 0) if False else al2
    out = np.dstack([rgb, al2]).astype(np.uint8)
    res = Image.fromarray(out, 'RGBA')
    res.save(os.path.join(M, f), optimize=True)
    for sz in SIZES:
        res.resize((sz, sz), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{sz}.webp'), 'WEBP', quality=88, method=6)
    fixed += 1
print(fixed, 'masters corrigés')
