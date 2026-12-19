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


def key_alpha(rgb, lo=70.0, hi=150.0):
    d = np.linalg.norm(rgb.astype(np.float32) - KEY, axis=2)
    return np.clip((d - lo) / (hi - lo), 0, 1)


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
    keep = {k for k, v in sizes.items() if v >= biggest * min_ratio}
    keep_small = np.isin(label, list(keep))
    up = np.kron(keep_small, np.ones((step, step), dtype=bool))[:h, :w]
    return mask & up, len(sizes) - len(keep)


def cut(tile, margin=0.07):
    rgb = np.array(tile.convert('RGB'))
    a = key_alpha(rgb)
    rgb = despill(rgb, a)
    mask = a > 0.5
    mask, removed = keep_main_components(mask)
    # Les pixels translucides hors des composantes retenues sont effacés ; le contour retenu garde son alpha doux.
    grown = np.zeros_like(mask)
    grown[1:-1, 1:-1] = mask[:-2, 1:-1] | mask[2:, 1:-1] | mask[1:-1, :-2] | mask[1:-1, 2:] | mask[1:-1, 1:-1]
    a = np.where(grown, a, 0.0)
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
    return canvas, removed, (x0, y0, x1, y1, tile.size)


def quality(icon, bbox, tile_size, master_min):
    arr = np.array(icon)
    rgb, al = arr[..., :3].astype(np.float32), arr[..., 3]
    solid = al > 200
    issues = []
    # 1. résidu magenta : pixels opaques proches de la clé
    d = np.linalg.norm(rgb - KEY, axis=2)
    magenta = float(((d < 110) & (al > 40)).sum()) / max(1, int((al > 40).sum()))
    if magenta > 0.004:
        issues.append(f'résidu magenta {magenta:.3%}')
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
    ap.add_argument('--gouttiere', type=float, default=0.015)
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
            icon, removed, bbox = cut(tile)
            q = quality(icon, bbox, tile.size, a.maitre_min)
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
