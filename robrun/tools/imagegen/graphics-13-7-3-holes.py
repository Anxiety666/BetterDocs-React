#!/usr/bin/env python3
"""13.7.3 — armes détourées : rend transparents les trous traversants encore remplis de la clé magenta (crosse, pontet, garde-main).
Composantes de teinte « fond » (rose vif) entourées d'objet, de taille raisonnable ; les pixels de bord sont lissés par érosion alpha.
Réécrit master + WebP 32…512 (recadrage du contenu comme site-13-7-trim). Local, sans réseau."""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
M, ICONS, ONLY = sys.argv[1], sys.argv[2], set(sys.argv[3].split(','))
SIZES = [32, 48, 64, 96, 128, 256, 512]
for ident in sorted(ONLY):
    p = os.path.join(M, ident + '.png')
    a = np.array(Image.open(p).convert('RGBA')).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3]
    s = np.maximum(rgb.sum(-1), 1)
    u, v = (rgb[..., 0] - rgb[..., 1]) / s, (rgb[..., 2] - rgb[..., 1]) / s
    pink = (al > 20) & (u > 0.2) & (v > 0.05) & (rgb[..., 0] > 120)
    pink = ndi.binary_closing(pink, iterations=1)
    lab, n = ndi.label(pink)
    h, w = al.shape
    total = float((al > 20).sum())
    kill = np.zeros_like(pink)
    for k in range(1, n + 1):
        comp = lab == k
        area = comp.sum()
        if area < 12 or area > 0.08 * total:
            continue
        kill |= comp
    kill = ndi.binary_dilation(kill, iterations=1)
    al = np.where(kill, 0, al)
    a[..., 3] = al
    out = Image.fromarray(a.astype(np.uint8))
    out.save(p, optimize=True)
    bb = out.getchannel('A').point(lambda x: 255 if x > 24 else 0).getbbox()
    pad = int(0.03 * max(out.size))
    x0, y0, x1, y1 = bb
    c = out.crop((max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)))
    for sz in SIZES:
        k = sz / max(c.size)
        c.resize((max(1, round(c.width * k)), max(1, round(c.height * k))), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{sz}.webp'), 'WEBP', quality=88, method=6)
    print(ident, 'trous:', int(kill.sum()))
