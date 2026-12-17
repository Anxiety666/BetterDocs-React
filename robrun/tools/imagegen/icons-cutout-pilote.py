#!/usr/bin/env python3
"""Détourage LOCAL et gratuit des planches 2x2 de l'essai d'icônes premium (aucun envoi externe, aucune dépense).

Le modèle d'image a livré un fond uni mauve/rose (pas le magenta pur demandé) avec des ombres portées : la clé chromatique fixe de
`icons-cutout.py` ne convient donc pas. Méthode :
  1. découpe 2x2 (marge intérieure pour retirer les gouttières) ;
  2. couleur du fond = couleur dominante de l'anneau extérieur de la tuile (blanc de gouttière exclu) ;
  3. GrabCut (OpenCV) initialisé par la distance Lab au fond ; les ombres (même teinte que le fond, plus sombres) sont du fond ;
  4. composantes connexes significatives conservées ; trous réels (anneau de clé, anses) laissés transparents ;
  5. bord adouci (1 px) et DÉCONTAMINATION : la couleur des pixels de bord est remplacée par celle du plus proche pixel intérieur sûr (aucun halo) ;
  6. recadrage carré, PNG (sans perte) + WebP, exports de contrôle sur fond sombre ET clair.
Dépendances (outil de développement) : Pillow, numpy, scipy, opencv-python-headless.
Usage : icons-cutout-pilote.py planche.jpg sortie/ --noms a,b,c,d
"""
import argparse, json, os, sys
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SIZES = [24, 32, 48, 64, 128, 256, 512]


def dominant_bg(tile_rgb):
    h, w, _ = tile_rgb.shape
    ring = np.zeros((h, w), bool)
    t = int(min(h, w) * 0.06)
    ring[:t] = ring[-t:] = True
    ring[:, :t] = ring[:, -t:] = True
    px = tile_rgb[ring].astype(np.int32)
    px = px[(px.min(axis=1) < 235)]  # exclut le blanc des gouttières
    q = (px // 12)
    keys, counts = np.unique(q, axis=0, return_counts=True)
    k = keys[counts.argmax()]
    sel = (q == k).all(axis=1)
    return np.median(px[sel], axis=0)


def cut(tile_rgb):
    h, w, _ = tile_rgb.shape
    bg = dominant_bg(tile_rgb)
    lab = cv2.cvtColor(tile_rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    bg_lab = cv2.cvtColor(np.uint8([[bg]]), cv2.COLOR_RGB2LAB).astype(np.float32)[0, 0]
    d = np.linalg.norm(lab - bg_lab, axis=2)
    dab = np.linalg.norm(lab[..., 1:] - bg_lab[1:], axis=2)
    # ombre portée = même direction de chromaticité que le fond, plus sombre (les métaux gris/bruns ne la partagent pas)
    bab = bg_lab[1:] - 128.0
    bn = float(np.linalg.norm(bab)) + 1e-6
    bhat = bab / bn
    pab = lab[..., 1:] - 128.0
    along = pab @ bhat
    perp = np.linalg.norm(pab - along[..., None] * bhat, axis=2)
    k = along / bn
    shadow = (perp < 8) & (k > 0.65) & (k < 2.6) & (lab[..., 0] < bg_lab[0] + 3) & (lab[..., 0] > bg_lab[0] - 150)
    white = tile_rgb.min(axis=2) > 235
    cand = (d < 12) | shadow | white
    lab_c, n = ndi.label(cand)
    border = np.zeros_like(cand)
    border[0, :] = border[-1, :] = border[:, 0] = border[:, -1] = True
    touch = np.unique(lab_c[border & cand])
    bgregion = np.isin(lab_c, touch[touch > 0])
    bgregion |= (d < 10)  # trous enclos réellement de la couleur du fond (anneau, anses)
    fg = ~bgregion
    fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    # purge de frange : l'ombre résiduelle collée au bord (teinte du fond, un peu moins stricte) est retirée par couches de 1 px
    shadow2 = (perp < 13) & (k > 0.5) & (k < 2.8) & (lab[..., 0] < bg_lab[0] + 8)
    ring = np.ones((3, 3), np.uint8)
    for _ in range(6):
        edge = fg & ~(cv2.erode(fg.astype(np.uint8), ring) > 0)
        fg = fg & ~(edge & shadow2)
    # lissage du masque (bords en dents de scie)
    fg = cv2.medianBlur((fg * 255).astype(np.uint8), 5) > 127
    lab_cc, n = ndi.label(fg)
    if n == 0:
        raise ValueError('tuile vide')
    sizes = ndi.sum(fg, lab_cc, range(1, n + 1))
    keep = [i + 1 for i, s in enumerate(sizes) if s >= max(0.004 * h * w, 0.04 * sizes.max())]
    fg = np.isin(lab_cc, keep)
    # bord : érosion 1 px puis lissage gaussien => alpha
    core = cv2.erode(fg.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    alpha = cv2.GaussianBlur(core.astype(np.float32), (0, 0), 1.0)
    alpha = np.clip(alpha * 1.15, 0, 1)
    # décontamination : couleur du plus proche pixel intérieur sûr
    trusted = cv2.erode(fg.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    idx = ndi.distance_transform_edt(~trusted, return_distances=False, return_indices=True)
    clean = tile_rgb[idx[0], idx[1]]
    use_clean = (alpha < 0.999)
    rgb = np.where(use_clean[..., None], clean, tile_rgb)
    ys, xs = np.where(alpha > 0.02)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    touches = bool(x0 <= 2 or y0 <= 2 or x1 >= w - 3 or y1 >= h - 3)
    rgba = np.dstack([rgb, (alpha * 255).astype(np.uint8)])
    img = Image.fromarray(rgba, 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
    side = int(max(img.size) * 1.1) + 2
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.size[0]) // 2, (side - img.size[1]) // 2))
    # contrôle de frange : teinte moyenne de la bande de bord vs fond
    band = (alpha > 0.05) & (alpha < 0.95)
    fringe = float(np.linalg.norm(lab[band][:, 1:].mean(axis=0) - bg_lab[1:])) if band.any() else 0.0
    return canvas, {
        'bgRgb': [int(v) for v in bg], 'touchesTileEdge': touches, 'bboxPx': [int(x1 - x0 + 1), int(y1 - y0 + 1)],
        'edgeBandPx': int(band.sum()), 'edgeAbDistToBg': round(fringe, 1), 'components': len(keep),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('out')
    ap.add_argument('--noms', required=True)
    ap.add_argument('--marge', type=float, default=0.025)
    a = ap.parse_args()
    names = a.noms.split(',')
    sheet = Image.open(a.sheet).convert('RGB')
    w, h = sheet.size
    os.makedirs(a.out, exist_ok=True)
    g = int(a.marge * w)
    rep = {'sheet': os.path.basename(a.sheet), 'size': [w, h], 'icons': []}
    for i, name in enumerate(names):
        r, c = divmod(i, 2)
        tile = np.array(sheet.crop((c * w // 2 + g, r * h // 2 + g, (c + 1) * w // 2 - g, (r + 1) * h // 2 - g)))
        icon, info = cut(tile)
        icon.save(os.path.join(a.out, f'{name}.png'))
        icon.save(os.path.join(a.out, f'{name}.webp'), quality=92, method=6)
        for s in SIZES:
            icon.resize((s, s), Image.LANCZOS).save(os.path.join(a.out, f'{name}-{s}.webp'), quality=92, method=6)
        info.update({'name': name, 'px': icon.size[0]})
        rep['icons'].append(info)
    json.dump(rep, open(os.path.join(a.out, f'rapport-{os.path.basename(a.sheet).split(".")[0]}.json'), 'w'), indent=2, ensure_ascii=False)
    print(json.dumps(rep, ensure_ascii=False))


if __name__ == '__main__':
    sys.exit(main())
