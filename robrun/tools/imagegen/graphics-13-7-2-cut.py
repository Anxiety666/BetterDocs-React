#!/usr/bin/env python3
"""13.7.2 — détourage par remplissage depuis le bord (scipy) : le fond (clé magenta + ombre du sol) est la composante de teinte « fond »
CONNECTÉE au bord ; l'intérieur de l'objet n'est donc jamais troué. Local, aucune dépense.
Utilisé par graphics-13-7-2-finalize.py (substitut de premium-process.cut)."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi


def chroma(rgb):
    s = np.maximum(rgb.sum(-1), 1.0)
    return (rgb[..., 0] - rgb[..., 1]) / s, (rgb[..., 2] - rgb[..., 1]) / s


def cut_new(tile, margin=0.07, thr=0.085):
    rgb0 = np.array(tile.convert('RGB')).astype(np.float32)
    H, W, _ = rgb0.shape
    t = max(4, int(0.02 * H))
    strip = np.concatenate([rgb0[:t].reshape(-1, 3), rgb0[-t:].reshape(-1, 3), rgb0[:, :t].reshape(-1, 3), rgb0[:, -t:].reshape(-1, 3)])
    bg = np.median(strip, axis=0)
    u, v = chroma(rgb0)
    u0, v0 = chroma(bg.reshape(1, 1, 3))
    d = np.hypot(u - u0[0, 0], v - v0[0, 0])
    lum = rgb0.mean(-1)
    r0 = v0[0, 0] / max(u0[0, 0], 1e-3)
    ratio = v / np.maximum(u, 1e-3)
    hue_bg = (u > 0.22) & (v > 0.08) & (np.abs(ratio - r0) < 0.15) & (lum > 50)
    bgish = ((d < thr) & (lum > 40)) | hue_bg
    lab, n = ndi.label(bgish)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    ext = np.isin(lab, edge[edge > 0])
    # poches de fond enfermées (anses, anneaux) : grandes et de teinte très proche du fond
    inner = bgish & ~ext
    il, ni = ndi.label(inner)
    if ni:
        sizes = ndi.sum(inner, il, range(1, ni + 1))
        close = ndi.mean(d, il, range(1, ni + 1))
        for k in range(ni):
            if sizes[k] > 1500 and close[k] < 0.04:
                ext |= il == k + 1
    obj = ~ext
    obj = ndi.binary_opening(obj, iterations=1)
    ol, no = ndi.label(obj)
    removed = 0
    if no > 1:
        sz = ndi.sum(obj, ol, range(1, no + 1))
        keep = [i + 1 for i, s in enumerate(sz) if s >= 0.02 * sz.max()]
        removed = no - len(keep)
        obj = np.isin(ol, keep)
    obj = ndi.binary_fill_holes(obj) if False else obj
    # frange : érosion d'1 px puis adoucissement du bord
    obj = ndi.binary_erosion(obj, iterations=1)
    a = ndi.gaussian_filter(obj.astype(np.float32), 0.9)
    a = np.clip((a - 0.25) / 0.6, 0, 1)
    a[~ndi.binary_dilation(obj, iterations=2)] = 0
    # décontamination de la bande de bord (teinte magenta résiduelle)
    band = ndi.binary_dilation(obj, iterations=2) & ~ndi.binary_erosion(obj, iterations=3)
    spill = np.clip(np.minimum(rgb0[..., 0], rgb0[..., 2]) - rgb0[..., 1], 0, None)
    rgb = rgb0.copy()
    for ch in (0, 2):
        rgb[..., ch] = np.where(band, rgb0[..., ch] - 0.9 * spill, rgb0[..., ch])
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    ys, xs = np.where(a > 0.05)
    if len(xs) == 0:
        raise ValueError('tuile vide : aucun pixel hors fond')
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    side = int(max(bw, bh) * (1 + 2 * margin)) + 2
    rgba = np.dstack([rgb, (a * 255).astype(np.uint8)])
    o = Image.fromarray(rgba, 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(o, ((side - bw) // 2, (side - bh) // 2))
    return canvas, removed, (x0, y0, x1, y1, tile.size), bg


_old = None


def cut(tile, margin=0.07):
    """Découpe par remplissage ; repli sur l'ancienne méthode si l'objet est de la teinte du fond (objets roses) et a été effacé."""
    global _old
    new = cut_new(tile, margin)
    area_new = float((np.array(new[0].getchannel('A')) > 128).sum())
    import importlib.util, os
    if _old is None:
        sp = importlib.util.spec_from_file_location('pp', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'premium-process.py'))
        _old = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(_old)
    try:
        alt = _old.cut(tile, margin)
    except ValueError:
        return new
    area_alt = float((np.array(alt[0].getchannel('A')) > 128).sum())
    return alt if area_new < 0.6 * area_alt else new
