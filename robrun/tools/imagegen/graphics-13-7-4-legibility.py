#!/usr/bin/env python3
"""Phase 13.7.4 — reprise LOCALE et GRATUITE de la lisibilité de six icônes (aucune génération, aucun appel réseau).

anneau-niveau-acier / anneau-niveau-bronze : l'anneau est reconstruit en coordonnées polaires à partir de SA PROPRE matière
  (secteurs cassés, bavures cramoisies et reflet de sol remplacés par des secteurs sains de la même image), puis épaissi vers l'intérieur
  pour rester lisible à 16 px ; le trou central reste transparent.
ecusson-80 / ecusson-100 / grade-sentinelle / grade-vanguard : objets très sombres → relèvement local des tons sombres, contour sombre fin
  (lisible sur fond clair) et liseré clair (lisible sur fond sombre).

Les images d'origine ne sont jamais modifiées : copie « avant » dans assets/illustrations/premium-13-7-4/avant/.
Usage : python3 graphics-13-7-4-legibility.py [--apercu DOSSIER]   (sans --apercu : écrit les WebP 32…512 dans apps/web/public/icons)"""
import os, shutil, sys
import cv2
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
ICONS = os.path.join(root, 'apps', 'web', 'public', 'icons')
AVANT = os.path.join(root, 'assets', 'illustrations', 'premium-13-7-4', 'avant')
SIZES = [32, 48, 64, 96, 128, 256, 512]
RINGS = ['anneau-niveau-acier', 'anneau-niveau-bronze']
OBJECTS = ['ecusson-80', 'ecusson-100', 'grade-sentinelle', 'grade-vanguard']


def load(name):
    return np.array(Image.open(os.path.join(ICONS, f'{name}-512.webp')).convert('RGBA'))


def fit_circle(mask):
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    pts = np.vstack([c[:, 0, :] for c in cnts]).astype(np.float64)
    keep = np.ones(len(pts), bool)
    for _ in range(4):
        x, y = pts[keep, 0], pts[keep, 1]
        A = np.c_[2 * x, 2 * y, np.ones_like(x)]
        b = x * x + y * y
        cx, cy, c = np.linalg.lstsq(A, b, rcond=None)[0]
        r = np.sqrt(c + cx * cx + cy * cy)
        res = np.abs(np.hypot(pts[:, 0] - cx, pts[:, 1] - cy) - r)
        keep = res < max(3.0, np.percentile(res[keep], 80))
    return cx, cy, r


def rebuild_ring(rgba, thick=1.45):
    a = rgba[..., 3]
    mask = (a > 40).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    main = (lab == big).astype(np.uint8)
    cx, cy, R = fit_circle(main)
    N_ANG, N_RAD = 2048, 400
    maxr = R * 1.12
    src = rgba.astype(np.float32)
    src[..., :3] *= src[..., 3:4] / 255.0  # alpha pré-multiplié pour un rééchantillonnage propre
    pol = cv2.warpPolar(src, (N_RAD, N_ANG), (cx, cy), maxr, cv2.WARP_POLAR_LINEAR | cv2.INTER_CUBIC)  # lignes = angle, colonnes = rayon
    alpha = pol[..., 3] / 255.0
    # bande saine : rayon extérieur/intérieur médians parmi les lignes presque pleines
    prof = alpha.mean(axis=0)
    band_cols = np.where(prof > 0.5 * prof.max())[0]
    c0, c1 = band_cols.min(), band_cols.max()
    cover = alpha[:, c0:c1 + 1].mean(axis=1)
    # lignes de qualité : couverture complète ET pas de teinte cramoisie dominante
    rgb = pol[..., :3] / np.maximum(pol[..., 3:4] / 255.0, 1e-3)
    crim = ((rgb[..., 0] > 1.7 * rgb[..., 1]) & (rgb[..., 0] > 1.3 * rgb[..., 2]) & (alpha > 0.3))
    crim_ratio = crim[:, c0:c1 + 1].mean(axis=1)
    out_edge = alpha[:, c1 - 6:c1 + 1].mean(axis=1)
    in_edge = alpha[:, c0:c0 + 7].mean(axis=1)
    # score de qualité par secteur (couverture, bords nets, pas de cramoisi) ; on garde les meilleurs 55 % (min. 0,6 de couverture)
    score = cover + 0.5 * np.minimum(out_edge, in_edge) - 2.0 * crim_ratio
    good = (score >= np.quantile(score, 0.45)) & (cover > 0.6)
    print('  secteurs sains', int(good.sum()), '/', N_ANG, 'bande', c0, c1, file=sys.stderr)
    good = cv2.erode(good.astype(np.uint8).reshape(-1, 1), np.ones((5, 1), np.uint8))[:, 0].astype(bool)
    if good.sum() < 40:
        raise SystemExit('anneau : trop peu de secteurs sains')
    fixed = pol.copy()
    idx = np.arange(N_ANG)
    good_idx = idx[good]
    bad = ~good
    # chaque ligne mauvaise est remplacée par la ligne saine la plus proche (en angle), décalée pour éviter un motif répété visible
    for i in idx[bad]:
        d = np.abs(good_idx - i)
        d = np.minimum(d, N_ANG - d)
        j = good_idx[int(np.argmin(d))]
        fixed[i] = pol[j]
    # fondu aux jonctions pour éviter les coutures
    fixed = cv2.blur(fixed, (1, 7))
    keep = good
    fixed[keep] = pol[keep]
    # épaississement : la bande [c0,c1] est étirée vers l'intérieur, le bord extérieur ne bouge pas
    width = c1 - c0 + 1
    new_w = int(round(width * thick))
    bandimg = fixed[:, c0:c1 + 1]
    stretched = cv2.resize(bandimg, (new_w, N_ANG), interpolation=cv2.INTER_CUBIC)
    canvas = np.zeros_like(fixed)
    start = c1 + 1 - new_w
    canvas[:, start:c1 + 1] = stretched
    # nettoyage hors bande (restes de bavures)
    back = cv2.warpPolar(canvas, rgba.shape[1::-1], (cx, cy), maxr, cv2.WARP_POLAR_LINEAR | cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
    al = np.clip(back[..., 3], 0, 255)
    rgbp = back[..., :3]
    outp = np.zeros(rgba.shape, np.uint8)
    with np.errstate(divide='ignore', invalid='ignore'):
        col = np.where(al[..., None] > 1, rgbp / (al[..., None] / 255.0), 0)
    outp[..., :3] = np.clip(col, 0, 255).astype(np.uint8)
    outp[..., 3] = al.astype(np.uint8)
    # le décentrage de l'ajustement est corrigé : on recentre l'anneau dans le canevas
    ys, xs = np.where(outp[..., 3] > 20)
    mx, my = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    M = np.float32([[1, 0, rgba.shape[1] / 2 - mx], [0, 1, rgba.shape[0] / 2 - my]])
    return cv2.warpAffine(outp, M, rgba.shape[1::-1], flags=cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))


def lift_shadows(rgba, gamma=0.78, boost=1.12):
    out = rgba.copy().astype(np.float32)
    rgb = out[..., :3] / 255.0
    rgb = np.power(rgb, gamma) * boost
    out[..., :3] = np.clip(rgb * 255.0, 0, 255)
    return out.astype(np.uint8)


def add_outline(rgba, dark=0.013, light=0.006):
    """Contour sombre extérieur (fond clair) puis liseré clair (fond sombre), proportionnels à la taille."""
    h, w = rgba.shape[:2]
    a = rgba[..., 3]
    solid = (a > 20).astype(np.uint8)
    rd = max(2, int(round(w * dark)))
    rl = max(1, int(round(w * light)))
    kd = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * (rd + rl) + 1,) * 2)
    kl = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rl + 1,) * 2)
    d_all = cv2.dilate(solid, kd)
    d_light = cv2.dilate(solid, kl)
    out = np.zeros_like(rgba)
    # couche 1 : sombre
    dark_a = cv2.GaussianBlur(d_all.astype(np.float32), (0, 0), 0.8)
    out[..., :3] = (18, 16, 22)
    out[..., 3] = (np.clip(dark_a, 0, 1) * 235).astype(np.uint8)
    # couche 2 : liseré clair
    ring = (d_light.astype(np.float32) - solid.astype(np.float32)).clip(0, 1)
    ring = cv2.GaussianBlur(ring, (0, 0), 0.6)
    la = (ring * 215).astype(np.float32)
    base = out.astype(np.float32)
    lc = np.array([228, 210, 178], np.float32)
    ca = base[..., 3:4] / 255.0
    la_ = la[..., None] / 255.0
    rgb = base[..., :3] * (1 - la_) + lc * la_
    alpha = np.clip(ca + la_ * (1 - ca), 0, 1)
    out2 = np.zeros_like(rgba)
    out2[..., :3] = rgb.astype(np.uint8)
    out2[..., 3] = (alpha[..., 0] * 255).astype(np.uint8)
    # l'objet par-dessus
    top = rgba.astype(np.float32)
    ta = top[..., 3:4] / 255.0
    ba = out2[..., 3:4].astype(np.float32) / 255.0
    oa = ta + ba * (1 - ta)
    with np.errstate(divide='ignore', invalid='ignore'):
        orgb = np.where(oa > 0, (top[..., :3] * ta + out2[..., :3] * ba * (1 - ta)) / oa, 0)
    res = np.zeros_like(rgba)
    res[..., :3] = np.clip(orgb, 0, 255).astype(np.uint8)
    res[..., 3] = (oa[..., 0] * 255).astype(np.uint8)
    return res


def fit_canvas(rgba, margin=0.03):
    """Recentre et recadre pour que l'objet occupe (1 - 2 × marge) du canevas : plus gros = plus lisible à petite taille."""
    ys, xs = np.where(rgba[..., 3] > 20)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    crop = rgba[y0:y1, x0:x1]
    h, w = crop.shape[:2]
    s = 512
    inner = int(s * (1 - 2 * margin))
    k = inner / max(w, h)
    im = Image.fromarray(crop).resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)
    canvas = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((s - im.width) // 2, (s - im.height) // 2))
    return np.array(canvas)


def to_steel(rgba):
    """Anneau d'acier = anneau de bronze reconstruit, désaturé et refroidi (l'acier d'origine est trop abîmé pour être reconstruit)."""
    hsv = cv2.cvtColor(rgba[..., :3], cv2.COLOR_RGB2HSV).astype(np.float32)
    hsv[..., 0] = 108  # bleu acier (échelle OpenCV 0-180)
    hsv[..., 1] = hsv[..., 1] * 0.22
    hsv[..., 2] = np.clip(hsv[..., 2] * 1.18 + 14, 0, 255)
    out = rgba.copy()
    out[..., :3] = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)
    return out


def clean_ring(rgba, grow=0.012):
    """Nettoyage prudent d'un anneau abîmé : débris et reflets de sol retirés, bavures cramoisies repeintes avec la matière voisine,
    anneau légèrement épaissi (lisible à 16 px). Les défauts structurels (arc manquant) ne sont PAS inventés : voir le rapport."""
    a = rgba[..., 3]
    mask = (a > 40).astype(np.uint8)
    closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    closed = cv2.morphologyEx(closed, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (23, 23)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(closed, 8)
    keep = np.zeros_like(mask)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] > 4000:
            keep |= (lab == i).astype(np.uint8)
    out = rgba.copy()
    out[..., 3] = np.where(keep > 0, a, 0)
    hsv = cv2.cvtColor(out[..., :3], cv2.COLOR_RGB2HSV)
    hue, sat = hsv[..., 0], hsv[..., 1]
    crim = (out[..., 3] > 0) & ((hue >= 160) | (hue <= 5)) & (sat > 70)
    crim = cv2.dilate(crim.astype(np.uint8), np.ones((3, 3), np.uint8))
    if crim.any():
        bgr = cv2.cvtColor(out[..., :3], cv2.COLOR_RGB2BGR)
        fixed = cv2.inpaint(bgr, crim, 5, cv2.INPAINT_TELEA)
        out[..., :3] = cv2.cvtColor(fixed, cv2.COLOR_BGR2RGB)
    # épaississement : la couleur est prolongée vers l'extérieur, puis l'alpha est dilaté
    px = max(2, int(round(out.shape[1] * grow)))
    al = out[..., 3].astype(np.float32) / 255.0
    pre = out[..., :3].astype(np.float32) * al[..., None]
    for _ in range(px):
        pre_b = cv2.blur(pre, (3, 3))
        al_b = cv2.blur(al, (3, 3))
        fill = (al < 0.99) & (al_b > 0.05)
        col = np.where(al_b[..., None] > 0, pre_b / np.maximum(al_b[..., None], 1e-3), 0)
        pre = np.where(fill[..., None], col * 0.0 + col, pre / np.maximum(al[..., None], 1e-3))
        pre = pre * np.where(fill, 1.0, al)[..., None] if False else np.where(fill[..., None], col, pre)
        al = np.where(fill, 1.0, al)
        pre = pre * al[..., None] if False else pre
    out2 = rgba.copy()
    out2[..., 3] = (np.clip(al, 0, 1) * 255).astype(np.uint8)
    out2[..., :3] = np.clip(pre, 0, 255).astype(np.uint8)
    return out2


PALETTE = {  # (ombre, médium, lumière, reflet) — teintes relevées sur les anneaux d'origine
    'anneau-niveau-acier': ((52, 58, 70), (128, 138, 152), (206, 214, 224), (250, 252, 255)),
    'anneau-niveau-bronze': ((70, 38, 18), (158, 98, 44), (222, 160, 80), (255, 226, 160)),
}


def draw_ring(name, S=2048):
    """Anneau COMPLET dessiné en local (numpy) : bande large biseautée, lumière en haut à gauche, rivets réguliers, bord net.
    Remplace les anneaux générés dont l'arc était rompu et dont les bords étaient irréguliers (aucune génération, aucun appel réseau)."""
    dk, md, lt, hl = [np.array(c, np.float32) for c in PALETTE[name]]
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = (S - 1) / 2
    dx, dy = xx - cx, yy - cy
    r = np.hypot(dx, dy) / (S / 2)
    ang = np.arctan2(dy, dx)
    R_out, R_in = 0.94, 0.66
    t = (r - R_in) / (R_out - R_in)  # 0 intérieur → 1 extérieur
    band = (t >= 0) & (t <= 1)
    # profil de biseau : arête extérieure claire, gorge intérieure sombre, plateau central
    bevel = np.where(t < 0.12, t / 0.12, np.where(t > 0.88, (1 - t) / 0.12, 1.0)).clip(0, 1)
    profile = 0.55 + 0.45 * np.abs(np.sin(np.pi * np.clip(t, 0, 1))) ** 0.8
    light_dir = np.cos(ang - np.deg2rad(-135))  # lumière venant du haut à gauche
    slope = np.where(t < 0.5, 1.0, -1.0) * (1 - bevel)
    shade = 0.5 + 0.34 * light_dir * (0.4 + 0.6 * (1 - bevel)) * np.sign(slope + 1e-6) * -1 * 0 + 0.30 * light_dir * (1 - bevel) * np.where(t < 0.5, -1, 1)
    base = np.clip(profile * 0.78 + shade * 0.5, 0, 1)
    col = dk[None, None] * (1 - base[..., None]) + md[None, None] * base[..., None]
    hi = np.clip((base - 0.62) / 0.38, 0, 1)[..., None]
    col = col * (1 - hi) + lt[None, None] * hi
    spec = np.exp(-((ang - np.deg2rad(-135) + 0.0) ** 2) / 0.12) * np.exp(-((t - 0.5) ** 2) / 0.05)
    col = col + (hl - col) * (spec[..., None] * 0.55)
    # fine rainure centrale
    groove = np.exp(-((t - 0.5) ** 2) / 0.0006)[..., None]
    col = col * (1 - 0.35 * groove)
    # rivets : 20, sur la ligne médiane
    n_riv = 20
    rr = (R_in + R_out) / 2
    rad = 0.036
    for k in range(n_riv):
        a = 2 * np.pi * k / n_riv
        px, py = cx + rr * (S / 2) * np.cos(a), cy + rr * (S / 2) * np.sin(a)
        d = np.hypot(xx - px, yy - py) / (S / 2)
        m = d < rad
        if not m.any():
            continue
        u = np.clip(1 - d / rad, 0, 1)
        lx = ((xx - px) / (S / 2) / rad) * -0.6 + ((yy - py) / (S / 2) / rad) * -0.8
        dome = np.clip(0.55 + 0.45 * (-lx) * 0.9 + 0.35 * u, 0, 1)
        rc = dk[None, None] * (1 - dome[..., None]) + lt[None, None] * dome[..., None]
        rim = (d > rad * 0.82)[..., None]
        rc = np.where(rim, rc * 0.45, rc)
        col = np.where(m[..., None], rc, col)
    # ombre portée douce intérieure sur la gorge
    alpha = band.astype(np.float32)
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.2)
    rgba = np.dstack([np.nan_to_num(np.clip(col, 0, 255)), alpha * 255]).astype(np.uint8)
    img = Image.fromarray(rgba).resize((512, 512), Image.LANCZOS)
    return np.array(img)


def process(name):
    rgba = load(name)
    if name in RINGS:
        rgba = draw_ring(name)
        rgba = add_outline(rgba, dark=0.010, light=0.005)
    else:
        rgba = lift_shadows(rgba)
        rgba = add_outline(rgba)
    return fit_canvas(rgba, margin=0.04)


def main():
    prev = sys.argv[sys.argv.index('--apercu') + 1] if '--apercu' in sys.argv else None
    for name in RINGS + OBJECTS:
        out = process(name)
        if prev:
            os.makedirs(prev, exist_ok=True)
            Image.fromarray(out).save(os.path.join(prev, f'{name}.png'))
            continue
        os.makedirs(AVANT, exist_ok=True)
        for s in SIZES:
            src = os.path.join(ICONS, f'{name}-{s}.webp')
            dst = os.path.join(AVANT, f'{name}-{s}.webp')
            if os.path.exists(src) and not os.path.exists(dst):
                shutil.copy2(src, dst)
        img = Image.fromarray(out)
        for s in SIZES:
            r = img if s == 512 else img.resize((s, s), Image.LANCZOS)
            r.save(os.path.join(ICONS, f'{name}-{s}.webp'), 'WEBP', quality=90, method=6, exact=True)
        print('ok', name)


if __name__ == '__main__':
    main()
