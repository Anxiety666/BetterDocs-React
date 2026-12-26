#!/usr/bin/env python3
"""13.7.3 — reprise LOCALE des encoches du bas (reflets de sol détourés) : fermeture morphologique bornée au bas de l'objet + remplissage des trous
enclos ; la couleur des pixels rendus opaques vient du plus proche pixel d'objet (aucune création de motif). Les masters d'origine sont recopiés
dans <masters>/avant-notch/ une seule fois. Réécrit master + WebP 32…512. Usage : notch.py <masters> <icônes> id1,id2,… [--r=0.035] [--zone=0.35] [--dry=<dir>] [--restore=1 : remet le master d'avant (objets ouverts : anneaux, casques)]"""
import os, sys, shutil
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
M, ICONS, IDS = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
kv = dict(a[2:].split('=') for a in sys.argv[4:] if a.startswith('--'))
RESTORE = kv.get('restore') == '1'
R, ZONE, DRY = float(kv.get('r', 0.035)), float(kv.get('zone', 0.35)), kv.get('dry')
SIZES = [32, 48, 64, 96, 128, 256, 512]
for ident in IDS:
    p = os.path.join(M, ident + '.png')
    if RESTORE:
        shutil.copy(os.path.join(M, 'avant-notch', ident + '.png'), p)
    im = Image.open(p).convert('RGBA'); a = np.array(im)
    al = a[..., 3] > 40
    ys, xs = np.where(al); y0, y1 = ys.min(), ys.max(); h = y1 - y0 + 1
    rad = max(3, int(R * h)); yy, xx = np.ogrid[-rad:rad + 1, -rad:rad + 1]
    disk = (xx * xx + yy * yy) <= rad * rad
    zone = np.zeros_like(al); zone[int(y1 - ZONE * h):y1 + 1] = True
    closed = ndi.binary_closing(np.pad(al, rad), structure=disk)[rad:-rad, rad:-rad]
    new = (al | (closed & zone))
    new = ndi.binary_fill_holes(new) & (new | ~al) | new
    add = new & ~al
    idx = ndi.distance_transform_edt(~al, return_distances=False, return_indices=True)
    out = a.copy()
    out[..., :3][add] = a[..., :3][idx[0][add], idx[1][add]]
    out[..., 3][add] = 255
    res = Image.fromarray(a if RESTORE else out)
    if DRY:
        os.makedirs(DRY, exist_ok=True); res.save(os.path.join(DRY, ident + '.png')); print(ident, 'dry', int(add.sum()), 'px'); continue
    bak = os.path.join(M, 'avant-notch'); os.makedirs(bak, exist_ok=True)
    if not RESTORE and not os.path.exists(os.path.join(bak, ident + '.png')): shutil.copy(p, os.path.join(bak, ident + '.png'))
    res.save(p, optimize=True)
    x0, y0b, x1b, y1b = res.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    pad = int(0.03 * max(res.size))
    c = res.crop((max(0, x0 - pad), max(0, y0b - pad), min(res.width, x1b + pad), min(res.height, y1b + pad)))
    for s in SIZES:
        k = s / max(c.size)
        c.resize((max(1, round(c.width * k)), max(1, round(c.height * k))), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    print(ident, 'ok', int(add.sum()), 'px')
