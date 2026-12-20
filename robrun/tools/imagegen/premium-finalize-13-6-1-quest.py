#!/usr/bin/env python3
"""Phase 13.6.1 (suite Quest) — retient les 28 icônes des lots B à E (z-image-turbo, crédits Quest), relues visuellement ;
même retouche locale que le lot A. Ajoute à provenance.json (le lot A est conservé) et au manifeste.
Historique du script d'origine (lot A) : retient les 8 icônes du lot A (relues visuellement), applique une retouche LOCALE et gratuite (comblement des encoches
de détourage, retrait du reflet magenta), puis écrit : masters PNG + originaux + contrôle (24/32/48/64/128, fond clair et sombre) dans
assets/illustrations/premium-13-6-1/, les WebP dans apps/web/public/icons/ et le manifeste du site.
Les originaux générés ne sont JAMAIS modifiés (C2PA conservé). Usage : premium-finalize-13-6-1.py DOSSIER_TRAITEMENT"""
import hashlib, json, os, shutil, sys
import numpy as np
from PIL import Image, ImageFilter

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
src = sys.argv[1]
SIZES = [32, 48, 64, 96, 128, 256, 512]
PICK = {  # id final -> (dossier de traitement planche-graine, case, jeton)
    'identite-atelier': ('B1-s7', 'identite-atelier', 'quest'),
    'identite-collection': ('B1-s11', 'identite-collection', 'quest'),
    'identite-carte': ('B1-s7', 'identite-carte', 'quest'),
    'identite-raccourcis': ('B1-s11', 'identite-raccourcis', 'quest'),
    'pocket-minuteur': ('B2-s7', 'pocket-minuteur', 'quest'),
    'pocket-aide-memoire': ('B2-s11', 'pocket-aide-memoire', 'quest'),
    'pocket-installer': ('B2-s11', 'pocket-installer', 'quest'),
    'notif-rappel': ('B2-s11', 'notif-rappel', 'quest'),
    'mission-combat': ('C1-s11', 'mission-combat', 'quest'),
    'mission-butin': ('C1-s7', 'mission-butin', 'quest'),
    'mission-logistique': ('C1-s7', 'mission-logistique', 'quest'),
    'mission-escorte': ('C1-s7', 'mission-escorte', 'quest'),
    'mission-reconnaissance': ('C2-s7', 'mission-reconnaissance', 'quest'),
    'mission-construction': ('C2-s11', 'mission-construction', 'quest'),
    'banniere-escouade': ('C2-s7', 'banniere-escouade', 'quest'),
    'notif-depart': ('C2-s7', 'notif-depart', 'quest'),
    'grade-eclaireur': ('D1-s11', 'grade-eclaireur', 'quest'),
    'grade-tacticien': ('D1-s7', 'grade-tacticien', 'quest'),
    'grade-champion': ('D1-s7', 'grade-champion', 'quest'),
    'grade-legende': ('D1-s7', 'grade-legende', 'quest'),
    'anneau-niveau-acier': ('D2-s7', 'anneau-niveau-acier', 'quest'),
    'anneau-niveau-bronze': ('D2-s7', 'anneau-niveau-bronze', 'quest'),
    'anneau-niveau-or': ('D2-s7', 'anneau-niveau-or', 'quest'),
    'anneau-niveau-mythe': ('D2-s7', 'anneau-niveau-mythe', 'quest'),
    'saison-sceau': ('E1-s7', 'saison-sceau', 'quest'),
    'saison-recompense': ('E1-s7', 'saison-recompense', 'quest'),
    'defi-evenement': ('E1-s7', 'defi-evenement', 'quest'),
    'objectif-collectif-atteint': ('E1-s11', 'objectif-collectif-atteint', 'quest'),
}
CLOSE = {}  # comblement des encoches de bord (rayon en px du master)
DESPILL = set(PICK)  # reflet magenta/violet du fond dans le métal et les arêtes  # reflet magenta du fond dans le métal


def dil(m, n):
    out = m.copy()
    for _ in range(n):
        o = out.copy(); o[1:] |= out[:-1]; o[:-1] |= out[1:]; o[:, 1:] |= out[:, :-1]; o[:, :-1] |= out[:, 1:]; out = o
    return out


def close_notches(img, r):
    a = np.array(img)
    solid = a[..., 3] > 128
    closed = ~dil(~dil(solid, r), r)  # fermeture : dilatation puis érosion
    new = closed & ~solid
    if not new.any():
        return img, 0
    # couleur des pixels comblés = flou de l'intérieur voisin (prémultiplié)
    rgb = a[..., :3].astype(np.float32) * solid[..., None]
    k = ImageFilter.GaussianBlur(radius=r)
    num = np.stack([np.array(Image.fromarray(rgb[..., c].clip(0, 255).astype(np.uint8)).filter(k)) for c in range(3)], -1).astype(np.float32)
    den = np.array(Image.fromarray((solid * 255).astype(np.uint8)).filter(k)).astype(np.float32)[..., None] / 255.0
    fill = num / np.maximum(den, 1e-3)
    a[new, :3] = fill[new].clip(0, 255).astype(np.uint8)
    a[new, 3] = 255
    return Image.fromarray(a), int(new.sum())


def despill(img, strength=0.65):
    a = np.array(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.minimum(r, b) - g  # magenta : R et B dépassent G
    mask = (spill > 18) & (a[..., 3] > 0)
    # la dorure (R>>B) et le cuivre ne sont pas touchés : on exige B proche de R
    mask &= np.abs(r - b) < 70
    cut = np.where(mask, spill * strength, 0)
    a[..., 0] = np.clip(r - cut, 0, 255)
    a[..., 2] = np.clip(b - cut, 0, 255)
    return Image.fromarray(a.astype(np.uint8)), int(mask.sum())


M = os.path.join(root, 'assets/illustrations/premium-13-6-1')
W = os.path.join(root, 'apps/web/public/icons')
for d in ('masters', 'originaux', 'controle', 'masters-brut'):
    os.makedirs(os.path.join(M, d), exist_ok=True)
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
prov, retouches = {}, {}
for ident, (sheet, name, job) in sorted(PICK.items()):
    rap = json.load(open(os.path.join(src, sheet, 'rapport.json')))
    cell = next(c for c in rap['icones'] if c['nom'] == name)
    brut = Image.open(os.path.join(src, sheet, 'png', f'{name}.png')).convert('RGBA')
    brut.save(os.path.join(M, 'masters-brut', f'{ident}.png'), optimize=True)  # avant retouche, conservé
    master, info = brut, {}
    if ident in CLOSE:
        master, n = close_notches(master, CLOSE[ident]); info['encochesCombleesPx'] = n
    if ident in DESPILL:
        master, n = despill(master); info['pixelsMagentaCorriges'] = n
    retouches[ident] = info
    mp = os.path.join(M, 'masters', f'{ident}.png')
    master.save(mp, optimize=True)
    for s in SIZES:
        master.resize((s, s), Image.LANCZOS).save(os.path.join(W, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    for tone, bg in (('sombre', (22, 22, 26, 255)), ('clair', (236, 236, 230, 255))):
        for s in (16, 24, 32, 48, 64, 128):
            c = Image.new('RGBA', (s, s), bg); c.alpha_composite(master.resize((s, s), Image.LANCZOS))
            c.convert('RGB').save(os.path.join(M, 'controle', f'{ident}-{s}-{tone}.png'))
    orig = os.path.join(src, sheet, 'originaux', rap['planche'])
    dst = os.path.join(M, 'originaux', rap['planche'])
    if not os.path.exists(dst):
        shutil.copy(orig, dst)
    prov[ident] = {'planche': rap['planche'], 'promptId': rap['promptId'], 'job': job, 'modele': rap['modele'], 'graine': rap['graine'],
                   'case': cell['case'], 'caseNom': name, 'sha256Original': rap['sha256'], 'sha256Master': sha(mp),
                   'qualiteAuto': cell['qualite'], 'retouche': info, 'revueHumaine': 'retenue',
                   'origine': 'illustration originale générée par IA (z-image-turbo via Pollinations, crédits Quest), non issue du jeu'}
pf = os.path.join(M, 'provenance.json')
P = json.load(open(pf))
P['retenues'].update(prov)
P['lotsBE'] = {'modele': 'tongyi-mai/z-image-turbo', 'resolutionPlanche': 1536, 'graines': [7, 11],
               'coutQuestPollen': {'essaiComparatif': 0.0845, 'planchesLots': 0.052, 'total': 0.1365}, 'soldePayantConsomme': 0,
               'choix': 'meilleure case par icône parmi 2 graines, relue visuellement'}
json.dump(P, open(pf, 'w'), ensure_ascii=False, indent=2)
mf = os.path.join(root, 'apps/web/src/lib/game-icons.manifest.json')
m = json.load(open(mf))
m['note'] = ("Icônes premium ORIGINALES (illustrations générées par IA, jamais des images du jeu) retenues après relecture ; provenance dans "
             "assets/illustrations/premium-13-4-2/provenance.json et premium-13-6-1/provenance.json. Un identifiant absent de « available » n'affiche rien.")
m['available'] = sorted(set(m.get('available', [])) | set(PICK))
json.dump(m, open(mf, 'w'), ensure_ascii=False, indent=2); open(mf, 'a').write('\n')
print(len(PICK), 'icônes retenues ; retouches :', json.dumps(retouches, ensure_ascii=False))
