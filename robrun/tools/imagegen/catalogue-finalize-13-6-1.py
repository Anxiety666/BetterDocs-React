#!/usr/bin/env python3
"""Phase 13.6.1 (catalogue complémentaire, crédits Quest) — retient les OBJETS du catalogue (bannières d'escouade, trophées, sceaux et
caisses de saison, distinctions, cadres de profil) après relecture visuelle, puis écrit : masters PNG, originaux (jamais modifiés, C2PA
conservé), contrôle clair/sombre, WebP 32…512 dans apps/web/public/icons/, manifeste du site, provenance.json et le trou intérieur des cadres.
Les scènes (cartes, univers, fonds mobiles, bannières Discord) sont traitées par catalogue-scenes-13-6-1.py.
Usage : catalogue-finalize-13-6-1.py DOSSIER_TRAITEMENT (sorties de premium-process.py, une par planche-graine)"""
import hashlib, json, os, shutil, sys
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
src = sys.argv[1]
SIZES = [32, 48, 64, 96, 128, 256, 512]
picks = json.load(open(os.path.join(here, 'catalogue-picks-13-6-1.json')))
PICK = {}
for sheet, noms in picks['planches'].items():
    for n in noms:
        if not n.startswith('x-'):
            PICK[n] = (sheet, n)
tr3 = picks['tr3']
if tr3.get('retenue'):
    PICK[tr3['retenue'][0]] = (tr3['planche'], tr3['retenue'][1])
NO_DESPILL = set(picks.get('sansDespill', []))


def despill(img, strength=0.65):
    a = np.array(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.minimum(r, b) - g
    mask = (spill > 18) & (a[..., 3] > 0) & (np.abs(r - b) < 70)
    cut = np.where(mask, spill * strength, 0)
    a[..., 0] = np.clip(r - cut, 0, 255)
    a[..., 2] = np.clip(b - cut, 0, 255)
    return Image.fromarray(a.astype(np.uint8)), int(mask.sum())


def strip_pink_base(img):
    """Retire les résidus de la clé de détourage (rose vif) restés au pied des trophées : ni le métal (rouge sans bleu) ni la flamme n'y sont touchés,
    car seule la bande basse de l'image est traitée."""
    a = np.array(img).astype(np.int16)
    h = a.shape[0]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    hot = (r > 170) & (b > 95) & (g < 110) & (b > g + 45) & (a[..., 3] > 0)
    hot[: int(h * 0.7)] = False
    # dilatation de 2 px pour les bords adoucis
    d = hot.copy()
    for _ in range(2):
        d = d | np.roll(d, 1, 0) | np.roll(d, -1, 0) | np.roll(d, 1, 1) | np.roll(d, -1, 1)
    d[: int(h * 0.7)] = False
    d &= (b > g + 20) & (r > g + 40)
    low = (r > g + 55) & (b > g + 25) & (g < 90) & (b > r * 0.4) & (a[..., 3] > 0)
    low[: int(h * 0.88)] = False
    d |= low
    out = a.copy()
    out[d, 3] = 0
    return Image.fromarray(out.astype(np.uint8)), int(d.sum())


def hole_ratio(img):
    """Cadres : diamètre (en fraction de la largeur) du plus grand disque transparent centré — sert à placer l'avatar dans l'anneau."""
    a = np.array(img)[..., 3] > 40
    h, w = a.shape
    cy, cx = h / 2, w / 2
    best = None
    for ang in np.linspace(0, 2 * np.pi, 72, endpoint=False):
        for d in range(2, int(min(h, w) / 2)):
            y, x = int(cy + d * np.sin(ang)), int(cx + d * np.cos(ang))
            if a[y, x]:
                best = d if best is None else min(best, d)
                break
    return round(2 * best / w, 3) if best else None


M = os.path.join(root, 'assets/illustrations/premium-13-6-1')
W = os.path.join(root, 'apps/web/public/icons')
for d in ('masters', 'originaux', 'controle', 'masters-brut'):
    os.makedirs(os.path.join(M, d), exist_ok=True)
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
prov, retouches, holes = {}, {}, {}
for ident, (sheet, name) in sorted(PICK.items()):
    rap = json.load(open(os.path.join(src, sheet, 'rapport.json')))
    cell = next(c for c in rap['icones'] if c['nom'] == name)
    brut = Image.open(os.path.join(src, sheet, 'png', f'{name}.png')).convert('RGBA')
    brut.save(os.path.join(M, 'masters-brut', f'{ident}.png'), optimize=True)
    master, info = brut, {}
    if ident not in NO_DESPILL:
        master, n = despill(master)
        info['pixelsMagentaCorriges'] = n
    if ident.startswith('trophee-'):
        master, n = strip_pink_base(master)
        info['taches-roses-retirees'] = n
    if ident.startswith('cadre-'):
        holes[ident] = hole_ratio(master)
        info['trouCentral'] = holes[ident]
    retouches[ident] = info
    mp = os.path.join(M, 'masters', f'{ident}.png')
    master.save(mp, optimize=True)
    for s in SIZES:
        master.resize((s, s), Image.LANCZOS).save(os.path.join(W, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    for tone, bg in (('sombre', (22, 22, 26, 255)), ('clair', (236, 236, 230, 255))):
        for s in (24, 48, 96, 128):
            c = Image.new('RGBA', (s, s), bg)
            c.alpha_composite(master.resize((s, s), Image.LANCZOS))
            c.convert('RGB').save(os.path.join(M, 'controle', f'{ident}-{s}-{tone}.png'))
    orig = os.path.join(src, sheet, 'originaux', rap['planche'])
    dst = os.path.join(M, 'originaux', rap['planche'])
    if not os.path.exists(dst):
        shutil.copy(orig, dst)
    prov[ident] = {'planche': rap['planche'], 'promptId': rap['promptId'], 'job': 'quest-catalogue', 'modele': rap['modele'], 'graine': rap['graine'],
                   'case': cell['case'], 'caseNom': name, 'sha256Original': rap['sha256'], 'sha256Master': sha(mp),
                   'qualiteAuto': cell['qualite'], 'retouche': info, 'revueHumaine': 'retenue',
                   'origine': 'illustration originale générée par IA (z-image-turbo via Pollinations, crédits Quest), non issue du jeu'}
pf = os.path.join(M, 'provenance.json')
P = json.load(open(pf))
P['retenues'].update(prov)
P['catalogue'] = {'modele': 'tongyi-mai/z-image-turbo', 'resolutionPlanche': 1536, 'graines': [7, 11],
                  'objets': sorted(PICK), 'trouCentralCadres': holes, 'soldePayantConsomme': 0,
                  'choix': 'meilleure case par objet parmi les planches générées, relue visuellement ; refus : planches Discord à marges blanches, arc à la place de la cible, panneau « HELP desk » (voir rejets/)'}
json.dump(P, open(pf, 'w'), ensure_ascii=False, indent=2)
mf = os.path.join(root, 'apps/web/src/lib/game-icons.manifest.json')
m = json.load(open(mf))
m['available'] = sorted(set(m.get('available', [])) | set(PICK))
json.dump(m, open(mf, 'w'), ensure_ascii=False, indent=2)
open(mf, 'a').write('\n')
print(len(PICK), 'objets retenus ; trous des cadres :', json.dumps(holes))
