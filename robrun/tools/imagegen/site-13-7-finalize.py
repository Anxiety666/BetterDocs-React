#!/usr/bin/env python3
"""Phase 13.7 — retient les créations du catalogue (graine 31) après relecture artistique, puis écrit :
masters PNG détourés (objets sur clé magenta) ou scènes WebP, contrôle clair/sombre, WebP 32…512 dans apps/web/public/icons/ (objets)
ou apps/web/public/scenes/ (scènes), manifeste du site, provenance.json. Les originaux générés ne sont JAMAIS modifiés (C2PA conservé).

Écartés après relecture : outil-journal, modele-sobre, distinction-mentor (pseudo-texte, plaque vide, mains coupées ; reprises décevantes).
Non intégrés pour ne pas remplacer une création déjà réussie : cadre-forge, cadre-givre, notif-depart (identifiants existants).
Usage : catalogue-finalize-13-7.py   (depuis robrun/, aucun réseau, aucune dépense)"""
import hashlib, importlib.util, json, os, shutil, sys
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
SRC = os.environ.get('FINALIZE_SRC') or os.path.join(root, 'assets/illustrations/imagegen/site-13-7/lot')
M = os.environ.get('FINALIZE_OUT') or os.path.join(root, 'assets/illustrations/premium-site-13-7')
PHASE = os.environ.get('FINALIZE_PHASE', '13.7 (site)')
ICONS = os.path.join(root, 'apps/web/public/icons')
SCENES = os.path.join(root, 'apps/web/public/scenes')
SIZES = [32, 48, 64, 96, 128, 256, 512]
REJECT = set()
EXISTING = set()
SEED = os.environ.get('FINALIZE_SEED', 's51')

spec = importlib.util.spec_from_file_location('pp', os.path.join(here, 'premium-process.py'))
pp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pp)
if os.environ.get('FINALIZE_CUT'):
    _s = importlib.util.spec_from_file_location('cut2', os.path.join(here, os.environ['FINALIZE_CUT']))
    _m = importlib.util.module_from_spec(_s)
    _s.loader.exec_module(_m)
    pp.cut = _m.cut


def is_scene(i):
    return i.startswith('cat-') or i.startswith('fond-') or i.startswith('disc-') or (i.startswith('saison-') and i.endswith('-fond'))


def despill(img, strength=0.65):
    a = np.array(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.minimum(r, b) - g
    mask = (spill > 18) & (a[..., 3] > 0) & (np.abs(r - b) < 70)
    cut = np.where(mask, spill * strength, 0)
    a[..., 0] = np.clip(r - cut, 0, 255)
    a[..., 2] = np.clip(b - cut, 0, 255)
    return Image.fromarray(a.astype(np.uint8)), int(mask.sum())


def hole_ratio(img):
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


sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
for d in ('masters', 'originaux', 'controle', 'scenes'):
    os.makedirs(os.path.join(M, d), exist_ok=True)
ids = sorted(f[: -len(f'-{SEED}.png')] for f in os.listdir(SRC) if f.endswith(f'-{SEED}.png'))
ONLY = [x for x in os.environ.get('FINALIZE_ONLY', '').split(',') if x]  # lot complémentaire : ne traite que ces identifiants et FUSIONNE la provenance
if ONLY:
    ids = [i for i in ids if i in ONLY]
prov, holes, failed, scenes_out = {}, {}, [], {}
for ident in ids:
    if ident in REJECT or ident in EXISTING:
        continue
    path = os.path.join(SRC, f'{ident}-{SEED}.png')
    kept = os.path.join(M, 'originaux', os.path.basename(path))
    if not os.path.exists(kept):
        shutil.copy2(path, kept)
    img = Image.open(path).convert('RGB')
    entry = {'sha256Original': sha(path), 'seed': SEED, 'taille': list(img.size), 'revueHumaine': 'retenue'}
    if is_scene(ident):
        w = 1280
        im = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
        q = 82
        out = os.path.join(SCENES, f'{ident}.webp')
        while True:
            im.save(out, 'WEBP', quality=q, method=6)
            if os.path.getsize(out) <= 125_000 or q <= 52:
                break
            q -= 6
        entry.update({'type': 'scene', 'webp': f'scenes/{ident}.webp', 'octets': os.path.getsize(out), 'qualiteWebp': q})
        scenes_out[ident] = entry['octets']
    else:
        try:
            icon, removed, bbox, bg = pp.cut(img)
        except ValueError as e:  # noqa: BLE001
            failed.append((ident, str(e)))
            continue
        qual = pp.quality(icon, bbox, img.size, 512, bg)
        master, n = despill(icon)
        if ident.startswith('cadre-'):
            holes[ident] = hole_ratio(master)
            entry['trouCentral'] = holes[ident]
        mp = os.path.join(M, 'masters', f'{ident}.png')
        master.save(mp, optimize=True)
        for s in SIZES:
            master.resize((s, s), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
        for tone, bgc in (('sombre', (22, 22, 26, 255)), ('clair', (236, 236, 230, 255))):
            for s in (24, 48, 96, 128):
                c = Image.new('RGBA', (s, s), bgc)
                c.alpha_composite(master.resize((s, s), Image.LANCZOS))
                c.convert('RGB').save(os.path.join(M, 'controle', f'{ident}-{s}-{tone}.png'))
        entry.update({'type': 'icone', 'sha256Master': sha(mp), 'qualiteAuto': qual, 'ilotsSupprimes': removed, 'pixelsMagentaCorriges': n})
    entry['origine'] = 'illustration originale générée par IA (Quest, Pollinations), non issue du jeu ROB RUN'
    prov[ident] = entry

P = {
    'phase': PHASE,
    'modeles': {'objets': 'tongyi-mai/z-image-turbo (1024×1024, clé magenta)', 'scenes': 'tongyi-mai/z-image-turbo (1280×864)'},
    'comparatif': 'docs/COMPARATIF-EMBLEMES-13-7.md',
    'ecartees': {'outil-journal': 'pseudo-texte sur la couverture (graine 31 et reprise 32)', 'modele-sobre': 'plaque presque vide',
                 'distinction-mentor': 'mains coupées au bord (graine 31 et reprise 32)'},
    'nonIntegrees': {k: 'identifiant déjà occupé par une création réussie (13.4.2/13.6.1), non remplacée' for k in sorted(EXISTING)},
    'retenues': prov,
    'echecDetourage': failed,
}
if ONLY:
    old = json.load(open(os.path.join(M, 'provenance.json')))
    old['retenues'].update(prov)
    P = old
json.dump(P, open(os.path.join(M, 'provenance.json'), 'w'), ensure_ascii=False, indent=2)
mf = os.path.join(root, 'apps/web/src/lib/game-icons.manifest.json')
m = json.load(open(mf))
new_icons = [i for i, e in prov.items() if e['type'] == 'icone']
m['available'] = sorted(set(m.get('available', [])) | set(new_icons))
json.dump(m, open(mf, 'w'), ensure_ascii=False, indent=2)
open(mf, 'a').write('\n')
print(f'{len(new_icons)} icônes, {len(scenes_out)} scènes ; échecs de détourage : {failed} ; trous de cadres : {json.dumps(holes)}')
print('scènes > 125 Ko :', {k: v for k, v in scenes_out.items() if v > 125_000})
