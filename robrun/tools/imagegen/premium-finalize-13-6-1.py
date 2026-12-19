#!/usr/bin/env python3
"""Phase 13.6.1 — retient les 8 icônes du lot A (relues visuellement), applique une retouche LOCALE et gratuite (comblement des encoches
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
PICK = {  # id final -> (planche, case, jeton)
    'recompense-caisse': ('A1', 'recompense-caisse', 'j046'),
    'vide-recherche': ('A1', 'vide-recherche', 'j046'),
    'erreur-verrou': ('A2b', 'erreur-verrou', 'j048'),
    'erreur-introuvable': ('A2b', 'erreur-introuvable', 'j048'),
    'erreur-serveur': ('A2b', 'erreur-serveur', 'j048'),
    'notif-cloche': ('A2b', 'notif-cloche', 'j048'),
    'vide-hors-ligne': ('A3', 'vide-hors-ligne', 'j049'),
    'trophee-saison': ('A3', 'trophee-saison', 'j049'),
}
CLOSE = {'erreur-verrou': 26, 'erreur-serveur': 12}  # comblement des encoches de bord (rayon en px du master)
DESPILL = {'trophee-saison', 'vide-hors-ligne'}  # reflet magenta du fond dans le métal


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
                   'origine': 'illustration originale générée par IA (FLUX.2 Pro via Pollinations), non issue du jeu'}
json.dump({'phase': '13.6.1', 'lot': 'A', 'retenues': prov, 'tailles': SIZES,
           'cout': {'planches': {'A1': 0.05625, 'A2 (refusée, débit 0)': 0, 'A2b': 0.05625, 'A3 (2 MP)': 0.03375}, 'total': 0.14625, 'plafond': 0.16875},
           'abandonnees': ['A1 bas-gauche et bas-droite (caisses à objectifs, pas une radio ni une coupe)', 'vide-hors-ligne-alt', 'trophee-saison-alt (variantes conservées dans l\'original)']},
          open(os.path.join(M, 'provenance.json'), 'w'), ensure_ascii=False, indent=2)
mf = os.path.join(root, 'apps/web/src/lib/game-icons.manifest.json')
m = json.load(open(mf))
m['note'] = ("Icônes premium ORIGINALES (illustrations générées par IA, jamais des images du jeu) retenues après relecture ; provenance dans "
             "assets/illustrations/premium-13-4-2/provenance.json et premium-13-6-1/provenance.json. Un identifiant absent de « available » n'affiche rien.")
m['available'] = sorted(set(m.get('available', [])) | set(PICK))
json.dump(m, open(mf, 'w'), ensure_ascii=False, indent=2); open(mf, 'a').write('\n')
print(len(PICK), 'icônes retenues ; retouches :', json.dumps(retouches, ensure_ascii=False))
