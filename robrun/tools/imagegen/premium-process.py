#!/usr/bin/env python3
"""Phase 13.4.2 — traitement LOCAL et gratuit d'une planche (ou image unique) d'icônes premium. Aucune génération, aucun réseau.

Chaîne : conservation de l'original (+ SHA-256 + provenance) → découpe (grille 1×1, 2×2 ou 3×3) → clé chromatique magenta douce →
suppression des résidus de fond (frange magenta « despill », îlots isolés, pixels de bord) → recadrage carré avec marge → contrôles qualité →
exports PNG (maître) et WebP (32…512 px) dans un dossier de TRAVAIL. Rien n'est publié : le manifeste du site n'est jamais modifié ici ;
chaque icône exige une relecture humaine (`revue.json`, statut `a-relire`) avant ajout.

Usage : premium-process.py planche.png sortie/ --grille=2 --noms=a,b,c,d [--modele=… --graine=… --prompt-id=…] [--tolerance=…]
Dépendances : Pillow, numpy. Code de sortie 0 même si une icône échoue au contrôle (le détail est dans `rapport.json`) ; 2 si la planche est illisible.
"""
import argparse, hashlib, json, os, shutil, sys
from collections import deque
import numpy as np
from PIL import Image

WEBP_SIZES = [32, 48, 64, 96, 128, 256, 512]
KEY = np.array([255, 0, 255], dtype=np.float32)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def estimate_bg(rgb, frame=0.03):
    """Couleur de fond MESURÉE : médiane d'un cadre étroit au bord de la case (le modèle rend rarement un magenta pur #FF00FF)."""
    h, w, _ = rgb.shape
    t = max(2, int(min(h, w) * frame))
    strip = np.concatenate([rgb[:t].reshape(-1, 3), rgb[-t:].reshape(-1, 3), rgb[:, :t].reshape(-1, 3), rgb[:, -t:].reshape(-1, 3)])
    return np.median(strip, axis=0).astype(np.float32)


def purple_score(rgb):
    """Teinte de fond : le modèle rend un violet/lilas lissé (vignette, ombres, lueurs). Une ombre ou un dégradé GARDENT ce rapport
    chroma/luminosité alors que l'acier olive, le laiton et la rouille ont r-g et b-g de signes opposés ou nuls."""
    p = rgb.astype(np.float32)
    lum = 0.3 * p[..., 0] + 0.59 * p[..., 1] + 0.11 * p[..., 2]
    return np.minimum(p[..., 0] - p[..., 1], p[..., 2] - p[..., 1]) / np.maximum(lum, 25.0)


def key_alpha(rgb, bg=None, lo=0.55, hi=0.88):
    """alpha = 0 sur le fond (score violet ≥ hi × score mesuré au bord), 1 sur la matière (≤ lo × score du bord)."""
    sc = purple_score(rgb)
    ref = float(np.median(purple_score(bg_strip(rgb))))
    ref = max(ref, 0.08)
    return np.clip((hi * ref - sc) / ((hi - lo) * ref), 0, 1)


def bg_strip(rgb, frame=0.03):
    h, w, _ = rgb.shape
    t = max(2, int(min(h, w) * frame))
    return np.concatenate([rgb[:t].reshape(-1, 3), rgb[-t:].reshape(-1, 3), rgb[:, :t].reshape(-1, 3), rgb[:, -t:].reshape(-1, 3)])


def unmix(rgb, alpha, bg):
    """Décontamination des bords : retire la part de fond mélangée à un pixel partiellement transparent (fg = (p − (1−a)·bg) / a)."""
    p = rgb.astype(np.float32)
    a = np.clip(alpha, 0.04, 1.0)[..., None]
    fg = (p - (1 - a) * bg) / a
    return np.clip(np.where(alpha[..., None] < 0.999, fg, p), 0, 255).astype(np.uint8)


def fill_holes(mask):
    """Trous intérieurs (reflets proches du fond) rendus opaques : tout ce qui n'est pas relié au bord de la case fait partie de l'objet."""
    step = 4
    small = ~mask[::step, ::step]
    sh, sw = small.shape
    seen = np.zeros_like(small)
    q = deque()
    for y in range(sh):
        for x in (0, sw - 1):
            if small[y, x] and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    for x in range(sw):
        for y in (0, sh - 1):
            if small[y, x] and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < sh and 0 <= nx < sw and small[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    outside = np.kron(seen, np.ones((step, step), dtype=bool))[: mask.shape[0], : mask.shape[1]]
    return ~outside


def despill(rgb, alpha):
    """Retire le reflet magenta des bords : le canal vert est relevé vers la moyenne rouge/bleu là où la matière est translucide."""
    out = rgb.astype(np.float32)
    avg = (out[..., 0] + out[..., 2]) / 2
    spill = np.clip(avg - out[..., 1], 0, None)
    weight = np.clip(1.0 - alpha, 0, 1) ** 0.5
    out[..., 0] -= spill * weight * 0.55
    out[..., 2] -= spill * weight * 0.55
    return np.clip(out, 0, 255).astype(np.uint8)


def keep_main_components(mask, min_ratio=0.02):
    """Garde les composantes connexes significatives (≥ min_ratio de la plus grande) ; supprime poussières et îlots de fond."""
    h, w = mask.shape
    step = 4  # étiquetage sur une version réduite pour la vitesse
    small = mask[::step, ::step]
    sh, sw = small.shape
    label = np.zeros((sh, sw), dtype=np.int32)
    sizes = {}
    n = 0
    for y in range(sh):
        for x in range(sw):
            if small[y, x] and label[y, x] == 0:
                n += 1
                q = deque([(y, x)])
                label[y, x] = n
                cnt = 0
                while q:
                    cy, cx = q.popleft()
                    cnt += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < sh and 0 <= nx < sw and small[ny, nx] and label[ny, nx] == 0:
                            label[ny, nx] = n
                            q.append((ny, nx))
                sizes[n] = cnt
    if not sizes:
        return mask, 0
    biggest = max(sizes.values())
    big = max(sizes, key=sizes.get)
    by, bx = np.where(label == big)
    y0, y1, x0, x1 = by.min(), by.max(), bx.min(), bx.max()
    keep = set()
    for k, v in sizes.items():
        if v < biggest * min_ratio:
            continue
        ky, kx = np.where(label == k)
        # un îlot dont le centre sort de la boîte de l'objet principal (lueur au sol, reflet) n'appartient pas à l'icône
        if k != big and not (y0 <= ky.mean() <= y1 and x0 <= kx.mean() <= x1):
            continue
        keep.add(k)
    keep_small = np.isin(label, list(keep))
    up = np.kron(keep_small, np.ones((step, step), dtype=bool))[:h, :w]
    return mask & up, len(sizes) - len(keep)


def cut(tile, margin=0.07):
    rgb = np.array(tile.convert('RGB'))
    bg = estimate_bg(rgb)
    a = key_alpha(rgb, bg)
    rgb0 = rgb
    rgb = unmix(rgb, a, bg)
    a = np.where(rgb0.min(axis=-1) > 238, 0.0, a)  # liseré blanc de la gouttière
    mask = a > 0.5
    mask, removed = keep_main_components(mask)
    # fermeture (≈ 6 px) : comble les taches du verre/lueur interne prises pour du fond
    r = 3
    pm = np.pad(mask, r)
    dil = np.zeros_like(mask)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            dil |= pm[r + dy:r + dy + mask.shape[0], r + dx:r + dx + mask.shape[1]]
    pd = np.pad(dil, r, constant_values=True)
    ero = np.ones_like(mask)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            ero &= pd[r + dy:r + dy + mask.shape[0], r + dx:r + dx + mask.shape[1]]
    notbg = purple_score(rgb0) < 0.8 * max(float(np.median(purple_score(bg_strip(rgb0)))), 0.08)
    # lissage de la frontière : une tache de « fond » entourée de matière sombre (reflet du sol sur l'objet) est de la matière
    k = 11
    H, W = mask.shape
    pm2 = np.pad(mask.astype(np.float32), k)
    cs = np.zeros((H + 2 * k + 1, W + 2 * k + 1), dtype=np.float32)
    cs[1:, 1:] = pm2.cumsum(0).cumsum(1)
    n = 2 * k + 1
    box = (cs[n:n + H, n:n + W] - cs[:H, n:n + W] - cs[n:n + H, :W] + cs[:H, :W]) / float(n * n)
    lum0 = 0.3 * rgb0[..., 0] + 0.59 * rgb0[..., 1] + 0.11 * rgb0[..., 2]
    from PIL import ImageFilter
    bgim = Image.fromarray(((~mask) * 255).astype(np.uint8))
    bg_open = np.array(bgim.filter(ImageFilter.MinFilter(21)).filter(ImageFilter.MaxFilter(21))) > 127
    dark_patch = ((box > 0.5) & ~mask & (lum0 < 125)) | (~mask & ~bg_open & (lum0 < 175))
    add = (ero & ~mask & notbg) | dark_patch
    a = np.where(add, 1.0, a)
    rgb = np.where(add[..., None], rgb0, rgb)
    mask = mask | add
    filled = fill_holes(mask)
    addf = filled & ~mask & (purple_score(rgb0) < 0.8 * max(float(np.median(purple_score(bg_strip(rgb0)))), 0.08))
    a = np.where(addf, 1.0, a)
    rgb = np.where(addf[..., None], rgb0, rgb)
    mask = mask | addf
    from PIL import ImageFilter as _IF
    interior = np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(_IF.MinFilter(9))) > 127
    a = np.where(interior, 1.0, a)
    rgb = np.where(interior[..., None], rgb0, rgb)
    # Les pixels translucides hors des composantes retenues sont effacés ; le contour retenu garde son alpha doux.
    grown = np.zeros_like(mask)
    grown[1:-1, 1:-1] = mask[:-2, 1:-1] | mask[2:, 1:-1] | mask[1:-1, :-2] | mask[1:-1, 2:] | mask[1:-1, 1:-1]
    a = np.where(grown, a, 0.0)
    refp = max(float(np.median(purple_score(bg_strip(rgb0)))), 0.08)
    a = np.where((a < 0.999) & (purple_score(rgb0) > 0.5 * refp), 0.0, a)  # frange rose/violette du fond
    # Resserrement d'1 px (minimum 3×3 de l'alpha) : retire le liseré de fond résiduel sans entamer la matière.
    pad = np.pad(a, 1, mode='edge')
    a = np.minimum.reduce([pad[dy:dy + a.shape[0], dx:dx + a.shape[1]] for dy in (0, 1, 2) for dx in (0, 1, 2)])
    refq = max(float(np.median(purple_score(bg_strip(rgb0)))), 0.08)
    lum_q = 0.3 * rgb0[..., 0] + 0.59 * rgb0[..., 1] + 0.11 * rgb0[..., 2]
    band = mask & ~(np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(_IF.MinFilter(21))) > 127)
    a = np.where(((purple_score(rgb0) > np.where(lum_q > 125, np.maximum(0.38 * refq, 0.12) / refq, 0.85) * refq) & (lum_q > 100)) | (band & (purple_score(rgb0) > 0.45 * refq)), 0.0, a)
    ys, xs = np.where(a > 0.05)
    if len(xs) == 0:
        raise ValueError('tuile vide : aucun pixel hors fond')
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    side = int(max(bw, bh) * (1 + 2 * margin)) + 2
    rgba = np.dstack([rgb, (a * 255).astype(np.uint8)])
    obj = Image.fromarray(rgba, 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(obj, ((side - bw) // 2, (side - bh) // 2))
    return canvas, removed, (x0, y0, x1, y1, tile.size), bg


def quality(icon, bbox, tile_size, master_min, bg=None):
    arr = np.array(icon)
    rgb, al = arr[..., :3].astype(np.float32), arr[..., 3]
    solid = al > 200
    issues = []
    # 1. résidu magenta : pixels opaques proches de la clé
    bgc = (KEY if bg is None else bg).astype(np.float32)
    ref = max(float(purple_score(bgc.reshape(1, 1, 3))[0, 0]), 0.08)
    magenta = float(((purple_score(rgb) > 0.6 * ref) & (al > 200)).sum()) / max(1, int((al > 40).sum()))
    if magenta > 0.004:
        issues.append(f'résidu de fond {magenta:.3%}')
    # 2. objet coupé par le bord de la case
    x0, y0, x1, y1, (tw, th) = bbox
    if x0 <= 1 or y0 <= 1 or x1 >= tw - 2 or y1 >= th - 2:
        issues.append('objet touchant le bord de la case (probablement coupé)')
    # 3. remplissage : objet ni minuscule ni écrasant
    fill = float((al > 20).mean())
    if fill < 0.30:
        issues.append(f'objet trop petit dans le cadre ({fill:.0%})')
    # 4. résolution
    if icon.size[0] < master_min:
        issues.append(f'maître {icon.size[0]} px < {master_min} px')
    # 5. lisibilité à 32 px : contraste interne et silhouette
    small = icon.resize((32, 32), Image.LANCZOS)
    sa = np.array(small)
    luma = (0.2126 * sa[..., 0] + 0.7152 * sa[..., 1] + 0.0722 * sa[..., 2])[sa[..., 3] > 128]
    contrast = float(luma.std()) if luma.size else 0.0
    if contrast < 18:
        issues.append(f'contraste interne faible à 32 px ({contrast:.0f})')
    # 6. bords nets : part de pixels semi-transparents (frange) raisonnable
    semi = float(((al > 5) & (al < 250)).sum()) / max(1, int((al > 5).sum()))
    if semi > 0.12:
        issues.append(f'contour trop flou ({semi:.0%} semi-transparent)')
    return {
        'magentaResidue': round(magenta, 5), 'fill': round(fill, 3), 'contrast32': round(contrast, 1),
        'semiTransparent': round(semi, 3), 'opaque': round(float(solid.mean()), 3), 'issues': issues, 'ok': not issues,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('out')
    ap.add_argument('--grille', type=int, default=2, choices=[1, 2, 3])
    ap.add_argument('--noms', required=True)
    ap.add_argument('--gouttiere', type=float, default=0.03)
    ap.add_argument('--maitre-min', type=int, default=512)
    ap.add_argument('--modele', default='inconnu'); ap.add_argument('--graine', default=''); ap.add_argument('--prompt-id', default='')
    a = ap.parse_args()
    names = [n for n in a.noms.split(',') if n]
    g = a.grille
    if len(names) > g * g:
        print('trop de noms pour la grille', file=sys.stderr); return 2
    try:
        sheet = Image.open(a.sheet).convert('RGB')
    except Exception as e:  # noqa: BLE001
        print(f'planche illisible : {e}', file=sys.stderr); return 2
    w, h = sheet.size
    for sub in ('originaux', 'png', 'webp', 'controle'):
        os.makedirs(os.path.join(a.out, sub), exist_ok=True)
    kept = os.path.join(a.out, 'originaux', os.path.basename(a.sheet))
    if not os.path.exists(kept):
        shutil.copy2(a.sheet, kept)  # l'original n'est jamais modifié ni écrasé
    digest = sha256(kept)
    report = {'planche': os.path.basename(a.sheet), 'sha256': digest, 'taille': [w, h], 'grille': g, 'parIconePx': [w // g, h // g],
              'modele': a.modele, 'graine': a.graine, 'promptId': a.prompt_id, 'icones': []}
    gut = int(a.gouttiere * w)
    review = {}
    for i, name in enumerate(names):
        r, c = divmod(i, g)
        tile = sheet.crop((c * w // g + gut, r * h // g + gut, (c + 1) * w // g - gut, (r + 1) * h // g - gut))
        entry = {'nom': name, 'case': [r, c]}
        try:
            icon, removed, bbox, bg = cut(tile)
            q = quality(icon, bbox, tile.size, a.maitre_min, bg)
            entry.update({'maitrePx': icon.size[0], 'ilotsSupprimes': removed, 'qualite': q})
            safe = name.replace('/', '__')
            icon.save(os.path.join(a.out, 'png', f'{safe}.png'), optimize=True)
            for s in WEBP_SIZES:
                icon.resize((s, s), Image.LANCZOS).save(os.path.join(a.out, 'webp', f'{safe}-{s}.webp'), quality=88, method=6)
            for s in (32, 64):
                small = icon.resize((s, s), Image.LANCZOS)
                for bg, col in (('sombre', (18, 18, 20, 255)), ('clair', (240, 240, 242, 255))):
                    base = Image.new('RGBA', (s, s), col); base.alpha_composite(small)
                    base.convert('RGB').resize((s * 4, s * 4), Image.NEAREST).save(os.path.join(a.out, 'controle', f'{safe}-{s}-{bg}.png'))
            review[name] = {'statut': 'a-relire', 'controleAuto': 'ok' if q['ok'] else 'a-corriger', 'relecteur': None}
        except ValueError as e:
            entry['erreur'] = str(e)
            review[name] = {'statut': 'a-regenerer', 'controleAuto': 'echec', 'relecteur': None}
        report['icones'].append(entry)
    json.dump(report, open(os.path.join(a.out, 'rapport.json'), 'w'), indent=2, ensure_ascii=False)
    json.dump(review, open(os.path.join(a.out, 'revue.json'), 'w'), indent=2, ensure_ascii=False)
    ok = sum(1 for e in report['icones'] if e.get('qualite', {}).get('ok'))
    print(f'{ok}/{len(names)} icône(s) conformes aux contrôles automatiques ; relecture humaine obligatoire ; rien publié.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
