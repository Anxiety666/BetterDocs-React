#!/usr/bin/env python3
"""13.7.5 — détourage LOCAL des objets rendus sur fond VERT (clé chroma green). Le fond est la composante « verte » connectée au bord ;
l'objet n'est jamais troué. Substitut de `premium-process.cut` pour `site-13-7-finalize.py` (FINALIZE_CUT). Aucun réseau, aucune dépense.
(Même méthode que le détourage vert de 13.7.4, désormais versionnée.)"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi


def cut(tile, margin=0.07, thr=34, close=7, open_=3, size=1024):
    a = np.array(tile.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h, w = r.shape
    gs = g - np.maximum(r, b)
    # fond de référence PAR LIGNE (dégradé du sol) : médiane des 12 colonnes de chaque bord
    edges = np.concatenate([a[:, :12], a[:, -12:]], axis=1)
    rowbg = np.median(edges, axis=1)  # (h, 3)
    rowdist = np.linalg.norm(a - rowbg[:, None, :], axis=2)
    bgc = (gs > thr) | ((rowdist < 30) & (gs > 12))
    lab, _ = ndi.label(bgc)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    border = border[border > 0]
    bgmask = np.isin(lab, border)
    # arrière-plan visible à travers l'objet (anse d'un cadenas, manche d'une loupe) : grande composante « fond » non reliée au bord, verte douce
    for k in range(1, lab.max() + 1):
        if k in border:
            continue
        m = lab == k
        if m.sum() > 0.004 * h * w and float(np.median(gs[m])) <= 135 and float((rowdist[m] < 30).mean()) > 0.7:
            bgmask |= m
    # ombre / reflet du sol : tout ce qui est sous la « ligne de pied » de l'objet est écarté. Le pied = dernière ligne où l'objet est SOLIDE
    # (couleur éloignée du sol en chrominance, ou texture marquée) ; l'ombre et le reflet sont lisses et de la chrominance du sol.
    lum = a.mean(axis=2)
    mu = ndi.uniform_filter(lum, 7)
    sd = np.sqrt(np.maximum(ndi.uniform_filter(lum * lum, 7) - mu * mu, 0))
    chroma = a / (a.sum(axis=2, keepdims=True) + 1e-6)
    cbg = rowbg / (rowbg.sum(axis=1, keepdims=True) + 1e-6)
    cdist = np.abs(chroma - cbg[:, None, :]).sum(axis=2)
    solid = ~bgmask & ((cdist > 0.11) | (sd > 6.0))
    solid = ndi.binary_opening(solid, iterations=2)
    lab_f, nf = ndi.label(solid)
    if nf:
        sizes_f = ndi.sum(solid, lab_f, range(1, nf + 1))
        main_f = lab_f == (int(np.argmax(sizes_f)) + 1)
        rows_cnt = main_f.sum(axis=1)
        ys_f = np.where(rows_cnt >= 4)[0]
        if len(ys_f):
            foot = int(ys_f.max())
            bgmask[foot + 6 :, :] = True
            # traînée latérale au pied (ombre collée) : dans le quart bas, seule la zone proche de la partie solide est conservée
            top = int(ys_f.min())
            low = np.arange(h)[:, None] > (top + 0.72 * (foot - top))
            near = ndi.binary_dilation(main_f, iterations=10)
            bgmask |= low & ~near
    obj = ~bgmask
    obj = ndi.binary_opening(obj, iterations=open_ + 6)  # retire les traînées fines de reflet de sol collées à l'objet
    obj = ndi.binary_closing(obj, structure=np.ones((3, 3)), iterations=close)
    bgc_med = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)]), axis=0)
    # trous fermés : de l'arrière-plan visible (anse d'un cadenas, manche d'une loupe) reste transparent ; le reste (lueur verte, verre) est de la matière
    holes = ndi.binary_fill_holes(obj) & ~obj
    lab_h, nh = ndi.label(holes)
    for k in range(1, nh + 1):
        m = lab_h == k
        med_gs = float(np.median(gs[m]))
        if med_gs > 135 or med_gs < 0 or m.sum() < 400:  # lueur verte vive = matière ; vert de fond (≈ 60–110) = arrière-plan visible
            obj |= m
    lab2, n2 = ndi.label(obj)
    sizes = ndi.sum(obj, lab2, range(1, n2 + 1))
    keep = np.zeros_like(obj)
    removed = 0
    biggest = max(sizes) if len(sizes) else 0
    ys0, xs0 = np.where(lab2 == (int(np.argmax(sizes)) + 1)) if len(sizes) else (np.array([0]), np.array([0]))
    bx0, bx1, by0, by1 = xs0.min(), xs0.max(), ys0.min(), ys0.max()
    padx, pady = 0.04 * w, 0.04 * h
    for k, s in enumerate(sizes, 1):
        cy, cx = ndi.center_of_mass(lab2 == k)
        if not (bx0 - padx <= cx <= bx1 + padx and by0 - pady <= cy <= by1 + pady):
            removed += 1
            continue
        # seul l'objet principal (et ses éléments détachés notables) est gardé : ombres et reflets du sol en îlots sont écartés
        if s >= 0.006 * h * w and s >= 0.12 * biggest:
            keep |= lab2 == k
        else:
            removed += 1
    # frange verte : sur 3 px de bord, tout pixel nettement vert (fond résiduel) est retiré ; les verts d'intérieur (voyants, coches) ne sont pas touchés
    band = keep & ~ndi.binary_erosion(keep, iterations=3)
    keep = keep & ~(band & (gs > 22))
    keep = ndi.binary_opening(keep, iterations=1)
    lab3, n3 = ndi.label(keep)
    if n3 > 1:
        sz3 = ndi.sum(keep, lab3, range(1, n3 + 1))
        keep = np.isin(lab3, [k for k, v in enumerate(sz3, 1) if v >= 0.12 * max(sz3)])
    al = ndi.gaussian_filter(ndi.binary_erosion(keep, iterations=1).astype(np.float32), 1.0)
    # dévert limité à la frange (6 px) : l'intérieur garde ses verts légitimes (voyants, coches)
    edge = ~ndi.binary_erosion(keep, iterations=6)
    g2 = np.where(edge, np.minimum(g, np.maximum(r, b) + 3), g)
    ys, xs = np.where(al > 0.5)
    if len(xs) == 0:
        raise ValueError('tuile vide : aucun pixel hors fond')
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    rgba = Image.fromarray(np.dstack([r, g2, b, al * 255]).astype(np.uint8), 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    s = max(bw, bh)
    side = s + 2 * int(s * margin)
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(rgba, ((side - bw) // 2, (side - bh) // 2))
    return canvas.resize((size, size), Image.LANCZOS), removed, (int(x0), int(y0), int(x1), int(y1), tile.size), bgc_med
