#!/usr/bin/env python3
"""Phase 13.6.1 (catalogue complémentaire, crédits Quest) — publie les SCÈNES retenues : fonds de cartes de joueur, illustrations d'univers,
fonds mobiles et bannières d'embeds Discord. Traitement LOCAL et gratuit : recadrage (les bannières Discord sont rognées au contenu : le modèle
laisse des marges blanches), redimensionnement, WebP. Les originaux générés ne sont jamais modifiés. Sorties dans apps/web/public/scenes/ +
assets/illustrations/premium-13-6-1/provenance-scenes.json. Usage : catalogue-scenes-13-6-1.py"""
import hashlib, json, os
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
SRC = os.path.join(root, 'assets/illustrations/imagegen/catalogue-13-6-1')
OUT = os.path.join(root, 'apps/web/public/scenes')
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()

# nom publié -> (fichier source, usage, type)
SCENES = {
    # fonds de cartes de joueur (bannières équipables) : bureau 1536×1024 + variante téléphone 1200×700
    'card-forge': ('CA1-s7', 'Fond de carte « Forge »', 'paire'),
    'card-veille': ('CA2-s7', 'Fond de carte « Veille radio »', 'paire'),
    'card-archives': ('CA3-s11', 'Fond de carte « Archives »', 'paire'),
    'card-convoi': ('CA4-s7', 'Fond de carte « Convoi »', 'paire'),
    'card-givre': ('CA5-s11', 'Fond de carte « Avant-poste gelé »', 'paire'),
    'card-legende': ('CA6-s7', 'Fond de carte « Légende »', 'paire'),
    # illustrations d'univers
    'command': ('UN1-s7', 'COMMAND CENTER', 'paire'),
    'clan': ('UN2-s7', 'Annuaire et clan', 'paire'),
    'progress': ('UN3-s7', 'PROGRESSION', 'paire'),
    'identity': ('UN4-s7', 'Atelier d’identité', 'paire'),
    'pocket': ('UN5-s7', 'En partie', 'paire'),
    'help': ('UN6-s11', 'Aide', 'paire'),
    'bank': ('UN7-s7', 'Banque du clan', 'paire'),
    'seasons': ('UN8-s11', 'Saisons', 'paire'),
    # fonds mobiles verticaux
    'pocket-cabine': ('MO1-s7', 'En partie : en-tête', 'mobile'),
    'pocket-couloir': ('MO2-s7', 'Feuille de menu mobile', 'mobile'),
    'pocket-installer': ('MO3-s7', 'Carte d’installation de l’application', 'mobile'),
    'pocket-nuit': ('MO4-s7', 'En partie : écran maintenu allumé (veille)', 'mobile'),
    # bannières d'embeds Discord (2,4:1)
    'discord-depart': ('DB1-s7', 'Embed de départ collectif', 'discord'),
    'discord-operation': ('DB2-s7', 'Embed d’opération', 'discord'),
    'discord-niveau': ('DB3-s7', 'Embed de niveau atteint', 'discord'),
    'discord-saison': ('DB4-s7', 'Embed de fin de saison', 'discord'),
    'discord-rapport': ('DB5-s7', 'Embed de rapport hebdomadaire', 'discord'),
    'discord-accueil': ('DB6-s7', 'Embed d’accueil et d’aide', 'discord'),
}


def content_crop(im):
    """Retire les marges blanches ajoutées par le modèle : on ôte, bord par bord, les lignes/colonnes extrêmes dont plus de 35 % des pixels sont blancs,
    puis une marge de sécurité de 8 px."""
    a = np.array(im.convert('RGB')).astype(np.int16)
    white = (a.min(axis=2) > 232)
    h, w = white.shape
    rows = white.mean(axis=1)
    cols = white.mean(axis=0)
    y0, y1, x0, x1 = 0, h, 0, w
    while y0 < y1 - 10 and rows[y0] > 0.35: y0 += 1
    while y1 > y0 + 10 and rows[y1 - 1] > 0.35: y1 -= 1
    sub = white[y0:y1]
    cols = sub.mean(axis=0)
    while x0 < x1 - 10 and cols[x0] > 0.35: x0 += 1
    while x1 > x0 + 10 and cols[x1 - 1] > 0.35: x1 -= 1
    return im.crop((x0 + 8, y0 + 8, x1 - 8, y1 - 8))


def fit(im, ratio, vshift=0.5):
    w, h = im.size
    if w / h > ratio:
        nw = int(h * ratio)
        x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    nh = int(w / ratio)
    y = int((h - nh) * vshift)
    return im.crop((0, y, w, y + nh))


prov = {}
for name, (srcname, usage, kind) in SCENES.items():
    sp = os.path.join(SRC, f'{srcname}.png')
    im = Image.open(sp).convert('RGB')
    files = []
    if kind == 'paire':
        im.save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=80, method=6)
        files.append(f'{name}.webp')
        tel = fit(im, 1200 / 700, 0.6).resize((1200, 700), Image.LANCZOS)
        tel.save(os.path.join(OUT, f'{name}-tel.webp'), 'WEBP', quality=78, method=6)
        files.append(f'{name}-tel.webp')
    elif kind == 'mobile':
        im.resize((720, 1280), Image.LANCZOS).save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=76, method=6)
        files.append(f'{name}.webp')
    else:
        c = fit(content_crop(im), 2.4).resize((1024, 427), Image.LANCZOS)
        c.save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=82, method=6)
        files.append(f'{name}.webp')
    prov[name] = {'source': f'assets/illustrations/imagegen/catalogue-13-6-1/{srcname}.png', 'sha256Source': sha(sp), 'usage': usage,
                  'modele': 'tongyi-mai/z-image-turbo (Pollinations, crédits Quest)', 'fichiers': files,
                  'origine': 'illustration originale générée par IA, non issue du jeu ; site privé seulement', 'revueHumaine': 'retenue'}
pf = os.path.join(root, 'assets/illustrations/premium-13-6-1/provenance-scenes.json')
json.dump({'phase': '13.6.1 catalogue complémentaire', 'scenes': prov}, open(pf, 'w'), ensure_ascii=False, indent=2)
print(len(prov), 'scènes publiées')
