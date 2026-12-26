#!/usr/bin/env python3
"""13.7.3 — redétourage local des objets posés sur un sol réfléchissant (boucles de perles, insigne, carte d'accès dorée).
Fond = clé magenta ET ses reflets/ombres (teinte rose franche : u=(R-G)/S > 0,24 et v=(B-G)/S > 0,07) ; l'objet (or, perle gris-bleu, cuir) n'a jamais cette teinte.
Les composantes d'objet sont gardées (≥ 0,4 % de l'image), les trous internes comblés, le bord adouci. Originaux jamais modifiés.
Usage : graphics-13-7-3-recut.py <dossier src> <graine> <dossier masters> <dossier icônes> id1,id2…"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
SRC, SEED, M, ICONS, IDS = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5].split(',')
SIZES = [32, 48, 64, 96, 128, 256, 512]
# Ligne de base de l'objet (px, source 1024) relevée à l'œil sur l'original : au-dessous = sol, reflet ou ombre.
BASE = {'emb-discord': 822, 'vide-salon': 690, 'objet-boucles-perles': 706, 'objet-insigne-capitaine': 842, 'objet-carte-acces-doree': 846}
for ident in IDS:
    img = Image.open(os.path.join(SRC, f'{ident}-{SEED}.png')).convert('RGB')
    a = np.array(img).astype(np.float32)
    s = np.maximum(a.sum(-1), 1)
    u, v = (a[..., 0] - a[..., 1]) / s, (a[..., 2] - a[..., 1]) / s
    bg = (u > 0.24) & (v > 0.07)
    bg[BASE[ident]:, :] = True
    obj = ~bg
    obj = ndi.binary_opening(obj, iterations=2)
    lab, n = ndi.label(obj)
    keep = np.zeros_like(obj)
    min_area = 0.004 * obj.size
    for k in range(1, n + 1):
        if (lab == k).sum() >= min_area:
            keep |= lab == k
    holes = ndi.binary_fill_holes(keep) & ~keep
    hl, hn = ndi.label(holes)
    for k in range(1, hn + 1):
        if (hl == k).sum() < 400:  # petits trous seulement : la fente de la carte reste transparente
            keep |= hl == k
    alpha = ndi.gaussian_filter(keep.astype(np.float32), 0.9)
    alpha = np.clip((alpha - 0.5) * 3 + 0.5, 0, 1)
    # défrangeage : le bord prend la couleur de l'intérieur voisin (retire la frange rose)
    inner = ndi.binary_erosion(keep, iterations=3)
    dist, idx = ndi.distance_transform_edt(~inner, return_indices=True)
    fringe = keep & ~inner
    rgb = a.copy()
    for c in range(3):
        rgb[..., c] = np.where(fringe, a[idx[0], idx[1], c], a[..., c])
    out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    im = Image.fromarray(out, 'RGBA')
    bb = im.getchannel('A').point(lambda x: 255 if x > 24 else 0).getbbox()
    pad = int(0.03 * max(im.size))
    x0, y0, x1, y1 = bb
    im.save(os.path.join(M, ident + '.png'), optimize=True)
    c = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))
    for sz in SIZES:
        k = sz / max(c.size)
        c.resize((max(1, round(c.width * k)), max(1, round(c.height * k))), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{sz}.webp'), 'WEBP', quality=88, method=6)
    print(ident, 'objet', int(keep.sum()), 'px')
