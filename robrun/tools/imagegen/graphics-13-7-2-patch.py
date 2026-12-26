#!/usr/bin/env python3
"""13.7.2 — retouche locale des masters : (1) retire les plaques roses d'ombre restantes au sol,
(2) comble les encoches du bas (reflets du sol pris pour du fond) par fermeture morphologique + couleur de l'objet voisin.
Réécrit master + WebP 32…512."""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import cv2
M, ICONS = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
SIZES = [32, 48, 64, 96, 128, 256, 512]
n_done = 0
for f in sorted(os.listdir(M)):
    if not f.endswith('.png') or (ONLY and f[:-4] not in ONLY):
        continue
    ident = f[:-4]
    a = np.array(Image.open(os.path.join(M, f)).convert('RGBA')).astype(np.float32)
    rgb, al = a[..., :3].copy(), a[..., 3].copy()
    ys, xs = np.where(al > 20)
    if len(ys) == 0:
        continue
    y0, y1 = ys.min(), ys.max(); bh = y1 - y0 + 1
    s = np.maximum(rgb.sum(-1), 1)
    u, v = (rgb[..., 0] - rgb[..., 1]) / s, (rgb[..., 2] - rgb[..., 1]) / s
    pink = (al > 20) & (u > 0.22) & (v > 0.06) & (rgb.mean(-1) > 60) & (rgb[..., 0] > 150)
    pink = ndi.binary_opening(pink, iterations=1)
    lab, n = ndi.label(ndi.binary_dilation(pink, iterations=2))
    kill = np.zeros_like(pink)
    for k in range(1, n + 1):
        comp = (lab == k) & pink
        yy, xx = np.where(comp)
        if len(yy) < 120:
            continue
        h = yy.max() - yy.min() + 1
        if yy.min() > y0 + 0.62 * bh and h < 0.3 * bh:
            kill |= (lab == k)
    if kill.any():
        kd = ndi.binary_dilation(kill, iterations=2) & (al > 20)
        if kd.sum() < 0.07 * (al > 20).sum():
            al = np.where(kd, 0, al)
    # encoches du bas
    mask = al > 40
    k = max(5, int(bh * 0.045)) | 1
    closed = ndi.binary_closing(np.pad(mask, k), structure=cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)).astype(bool))[k:-k, k:-k]
    new = closed & ~mask
    rows = np.arange(al.shape[0])[:, None]
    new &= rows > (y0 + 0.55 * bh)
    new = ndi.binary_opening(new, iterations=1)
    if new.sum() > 0:
        idx = ndi.distance_transform_edt(~mask, return_distances=False, return_indices=True)
        near = rgb[idx[0], idx[1]]
        rgb = np.where(new[..., None], near * 0.92, rgb)
        al = np.where(new, 255, al)
    out = Image.fromarray(np.dstack([rgb, al]).astype(np.uint8), 'RGBA')
    out.save(os.path.join(M, f), optimize=True)
    for sz in SIZES:
        out.resize((sz, sz), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{sz}.webp'), 'WEBP', quality=88, method=6)
    n_done += 1
print(n_done, 'masters retouchés')
