#!/usr/bin/env python3
"""Phase 13.4.2 — retient les icônes RELUES (liste explicite ci-dessous), copie masters PNG + originaux + provenance dans
assets/illustrations/premium-13-4-2/ et les WebP optimisés dans apps/web/public/icons/, puis met à jour le manifeste du site.
Usage : premium-finalize.py DOSSIER_TRAITEMENT   (DOSSIER_TRAITEMENT = sortie de premium-batch-process.py)"""
import hashlib, json, os, shutil, sys
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
src = sys.argv[1]
SIZES = [32, 48, 64, 96, 128, 256, 512]  # 24 px : contrôle visuel seulement (pas de WebP publié)

# id final -> dossier de traitement (planche ou héros) ; nom de case. Relecture visuelle faite icône par icône (dark + clair).
PICK = {}
def add(sheet, *ids):
    for i in ids: PICK[i] = (sheet, i)
add('P1', 'univers-qg', 'univers-encyclopedie', 'univers-strategy')
add('R1', 'univers-academy', 'defi-hebdo', 'defi-saison')
add('P2', 'univers-intelligence', 'univers-live', 'univers-command-center', 'univers-banque')
add('P3', 'univers-progression', 'cc-operations', 'cc-escouades', 'cc-missions')
add('P4', 'cc-wipe', 'niveau-1', 'niveau-2', 'niveau-3')
add('P5', 'niveau-4', 'medaille-commune', 'medaille-peu-commune', 'medaille-rare')
add('P6', 'medaille-epique', 'trophee-bronze', 'trophee-argent', 'trophee-or')
add('P7', 'titre-commun', 'titre-rare', 'defi-quotidien')
add('R2', 'recompense-coffre', 'recompense-cle', 'recompense-jeton', 'profil-cadre-vitrine')
add('R3', 'academie-diplome', 'academie-podium')
add('Q2', 'academie-cible', 'clan-sac-butin', 'clan-objectif', 'clan-serie', 'vide-coffre')
add('R4', 'bot-embleme')
for h in ('niveau-5', 'medaille-legendaire', 'trophee-couronne', 'titre-legendaire', 'profil-cadre-legendaire'):
    PICK[h] = (h, h)
REFUSEES = {
    'recompense-caisse': 'rendu = lanterne (R4) ou calendrier (R1) : objet sans rapport avec une caisse',
    'vide-recherche': 'loupe (Q2) : verre rose = fond visible ; jumelles demandées en R4 → câble électrique',
    'vide-hors-ligne': 'prise (R4) : corps noir mat creusé par le détourage ; antenne (Q2) : mât fin illisible',
    'trophee-saison': 'disque encoché sans rapport avec un trophée de saison',
}
catalogue = json.load(open(os.path.join(root, 'docs/ressources/premium-13-4-2-catalogue.json')))
ids = {i['id'] for i in catalogue['icones']}
unknown = (set(PICK) | set(REFUSEES)) - ids
assert not unknown, unknown
assert (set(PICK) | set(REFUSEES)) == ids, ids - set(PICK) - set(REFUSEES)

M = os.path.join(root, 'assets/illustrations/premium-13-4-2')
W = os.path.join(root, 'apps/web/public/icons')
for d in ('masters', 'originaux', 'controle'):
    os.makedirs(os.path.join(M, d), exist_ok=True)
os.makedirs(W, exist_ok=True)
prov = {}
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
for ident, (sheet, name) in sorted(PICK.items()):
    rap = json.load(open(os.path.join(src, sheet, 'rapport.json')))
    cell = next(c for c in rap['icones'] if c['nom'] == name)
    png = os.path.join(src, sheet, 'png', f'{name}.png')
    master = Image.open(png).convert('RGBA')
    master.save(os.path.join(M, 'masters', f'{ident}.png'), optimize=True)
    for s in SIZES:
        master.resize((s, s), Image.LANCZOS).save(os.path.join(W, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    for tone, bg in (('sombre', (22, 22, 26, 255)), ('clair', (236, 236, 230, 255))):
        for s in (24, 32, 48, 64, 128):
            c = Image.new('RGBA', (s, s), bg); c.alpha_composite(master.resize((s, s), Image.LANCZOS))
            c.convert('RGB').save(os.path.join(M, 'controle', f'{ident}-{s}-{tone}.png'))
    orig = os.path.join(src, sheet, 'originaux', rap['planche'])
    dst = os.path.join(M, 'originaux', rap['planche'])
    if not os.path.exists(dst): shutil.copy(orig, dst)
    prov[ident] = {'planche': rap['planche'], 'promptId': rap['promptId'], 'modele': rap['modele'], 'graine': rap['graine'],
                   'case': cell['case'], 'caseNom': name, 'sha256Original': rap['sha256'], 'sha256Master': sha(os.path.join(M, 'masters', f'{ident}.png')),
                   'qualiteAuto': cell['qualite'], 'revueHumaine': 'retenue', 'origine': 'illustration originale générée par IA (FLUX.2 Pro via Pollinations), non issue du jeu'}
json.dump({'phase': '13.4.2', 'retenues': prov, 'refusees': REFUSEES, 'tailles': SIZES}, open(os.path.join(M, 'provenance.json'), 'w'), ensure_ascii=False, indent=2)
mf = os.path.join(root, 'apps/web/src/lib/game-icons.manifest.json')
m = json.load(open(mf))
m['version'] = 1
m['note'] = ("Icônes premium ORIGINALES (illustrations générées par IA, jamais des images du jeu) retenues après relecture ; provenance dans "
             "assets/illustrations/premium-13-4-2/provenance.json. Un identifiant absent de « available » n'affiche rien.")
m['sizes'] = SIZES
m['available'] = sorted(set(m.get('available', [])) | set(PICK))
json.dump(m, open(mf, 'w'), ensure_ascii=False, indent=2); open(mf, 'a').write('\n')
print(len(PICK), 'icônes retenues,', len(REFUSEES), 'refusées')
