#!/usr/bin/env python3
"""Retouche locale (gratuite) des franges roses des icônes premium.
Ne modifie JAMAIS les masters ni les originaux : écrit dans masters-defringe/ + rapport JSON.
Principe : sur la bande de bord (2 px), un pixel « rose » (min(R,B)-G élevé) dont l'intérieur
proche n'est pas rose reçoit la couleur moyenne de l'intérieur voisin (décontamination)."""
import json, sys, os, glob
import numpy as np
from PIL import Image

SRC = 'assets/illustrations/premium-13-4-2/masters'
BAND = int(os.environ.get('BAND', 5)); THR = int(os.environ.get('THR', 35))
KEY_RESIDUE = {'trophee-couronne'}
DST = 'assets/illustrations/premium-13-4-2/masters-defringe'
os.makedirs(DST, exist_ok=True)

def dil(m, n):
    out = m.copy()
    for _ in range(n):
        o = out.copy(); o[1:] |= out[:-1]; o[:-1] |= out[1:]; o[:, 1:] |= out[:, :-1]; o[:, :-1] |= out[:, 1:]; out = o
    return out

def ero(m, n): return ~dil(~m, n)

def box(a, r):
    k = 2 * r + 1
    p = np.pad(a, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (a.ndim - 2))
    c = p.cumsum(0).cumsum(1)
    return c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]

def magenta(rgb): return np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]

report = {}
for p in sorted(glob.glob(f'{SRC}/*.png')):
    name = os.path.basename(p)[:-4]
    im = Image.open(p).convert('RGBA'); a = np.array(im).astype(np.float32)
    al = a[..., 3] > 0; rgb = a[..., :3]
    band = al & dil(~al, BAND)
    inner = al & ~band & (magenta(rgb) <= THR)
    m = magenta(rgb)
    flagged = band & (m > THR)
    before = float(flagged.sum() / max(band.sum(), 1) * 100)
    out = a.copy(); changed = 0
    if flagged.any():
        r = 12
        w = inner.astype(np.float32)
        s = box(rgb * w[..., None], r); n = box(w, r)
        ok = n > 8
        mean = np.where(ok[..., None], s / np.maximum(n, 1)[..., None], rgb)
        mm = magenta(mean)
        # on ne corrige que si l'intérieur voisin est nettement moins rose (icône rose par conception = intacte)
        fix = flagged & ok & (mm < m - 25)
        out[..., :3][fix] = mean[fix]
        changed = int(fix.sum())
    # résidu de fond rose OPAQUE (clé magenta non détourée) : retiré seulement pour les icônes listées
    if name in KEY_RESIDUE:
        R, G, B = out[..., 0], out[..., 1], out[..., 2]
        key = (R > 190) & (B > 125) & (G < 180) & (B > G + 8) & (R - G > 55) & (B > 0.6 * R) & (B < 0.9 * R)
        out[..., 3][key & (out[..., 3] > 0)] = 0
        changed += int(key.sum())
    o2 = out.astype(np.uint8)
    Image.fromarray(o2, 'RGBA').save(f'{DST}/{name}.png')
    m2 = magenta(o2[..., :3].astype(np.float32))
    after = float((band & (m2 > THR)).sum() / max(band.sum(), 1) * 100)
    report[name] = {'avant_pct': round(before, 2), 'apres_pct': round(after, 2), 'pixels_corriges': changed, 'bande': int(band.sum())}
json.dump(report, open(f'{DST}/rapport.json', 'w'), indent=1, ensure_ascii=False)
for k, v in sorted(report.items(), key=lambda kv: -kv[1]['avant_pct'])[:14]: print(k, v)
