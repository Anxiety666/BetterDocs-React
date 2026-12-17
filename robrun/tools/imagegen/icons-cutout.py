#!/usr/bin/env python3
"""Détourage LOCAL et gratuit d'une planche d'icônes 3×3 (phase de préparation 13.2 ; aucune génération ici).

Méthode « fond de couleur de clé » : la planche est générée sur un fond uni MAGENTA (#FF00FF) — jamais gris, qui se confond avec le métal.
  1. découpe en 3×3 (marges de gouttière configurables) ;
  2. clé chromatique douce : alpha = distance à la couleur de clé, normalisée entre deux seuils (bords anti-crénelés) ;
  3. « despill » : retire le reflet magenta des bords (G relevé vers la moyenne R/B) ;
  4. recadrage sur le contenu + marge, carré, export PNG (original) et WebP optimisé ;
  5. contrôle de lisibilité : exports 24/32/48/64/128 px sur fond sombre ET clair pour revue visuelle humaine.
Usage : icons-cutout.py planche.png sortie/ [--noms a,b,c,d,e,f,g,h,i] [--gouttiere 0.02]
Dépendances : Pillow, numpy (installés ici). Aucune donnée n'est envoyée à l'extérieur.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image

SIZES = [24, 32, 48, 64, 128]
KEY = np.array([255, 0, 255], dtype=np.float32)

def key_alpha(rgb, lo=60.0, hi=140.0):
    d = np.linalg.norm(rgb.astype(np.float32) - KEY, axis=2)
    return np.clip((d - lo) / (hi - lo), 0, 1)

def despill(rgb, alpha):
    out = rgb.astype(np.float32)
    avg = (out[..., 0] + out[..., 2]) / 2
    edge = (alpha < 1.0) | True
    out[..., 1] = np.where(out[..., 1] < avg, np.minimum(avg, out[..., 1] + (avg - out[..., 1]) * (1 - alpha) ), out[..., 1])
    return np.clip(out, 0, 255).astype(np.uint8)

def cut(tile):
    rgb = np.array(tile.convert('RGB'))
    a = key_alpha(rgb)
    rgb = despill(rgb, a)
    ys, xs = np.where(a > 0.05)
    if len(xs) == 0:
        raise ValueError('tuile vide : aucun pixel hors fond')
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    side = int(max(x1 - x0, y1 - y0) * 1.08) + 2
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    rgba = np.dstack([rgb, (a * 255).astype(np.uint8)])
    img = Image.fromarray(rgba, 'RGBA')
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(img.crop((x0, y0, x1 + 1, y1 + 1)), ((side - (x1 - x0 + 1)) // 2, (side - (y1 - y0 + 1)) // 2))
    return canvas

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('out')
    ap.add_argument('--noms', default='hq,encyclopedie,academie,strategy,live,intelligence,banque,operations,trophee')
    ap.add_argument('--gouttiere', type=float, default=0.02)
    a = ap.parse_args()
    names = a.noms.split(',')
    sheet = Image.open(a.sheet).convert('RGB')
    w, h = sheet.size
    os.makedirs(a.out, exist_ok=True)
    report = {'sheet': os.path.basename(a.sheet), 'size': [w, h], 'perIconPx': [w // 3, h // 3], 'icons': []}
    g = int(a.gouttiere * w)
    for i, name in enumerate(names):
        r, c = divmod(i, 3)
        tile = sheet.crop((c * w // 3 + g, r * h // 3 + g, (c + 1) * w // 3 - g, (r + 1) * h // 3 - g))
        icon = cut(tile)
        icon.save(os.path.join(a.out, f'{name}.png'))
        icon.save(os.path.join(a.out, f'{name}.webp'), quality=90, method=6)
        for s in SIZES:
            small = icon.resize((s, s), Image.LANCZOS)
            for bg, col in (('sombre', (18, 18, 20, 255)), ('clair', (240, 240, 242, 255))):
                base = Image.new('RGBA', (s, s), col)
                base.alpha_composite(small)
                base.convert('RGB').save(os.path.join(a.out, f'{name}-{s}-{bg}.png'))
        al = np.array(icon)[..., 3]
        report['icons'].append({'name': name, 'px': icon.size[0], 'opaqueRatio': round(float((al > 250).mean()), 3), 'semiTransparentRatio': round(float(((al > 5) & (al < 250)).mean()), 3)})
    json.dump(report, open(os.path.join(a.out, 'rapport.json'), 'w'), indent=2, ensure_ascii=False)
    print(json.dumps(report, ensure_ascii=False))

if __name__ == '__main__':
    sys.exit(main())
