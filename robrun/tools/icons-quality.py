#!/usr/bin/env python3
"""Phase 13.6.1 — mesure LOCALE de la qualité de détourage de toutes les icônes premium (masters PNG). Aucun réseau, rien n'est modifié.
Mesures : frange rose/magenta sur la bande de bord, encoches (fermeture morphologique − masque), pixels semi-transparents, remplissage.
Écrit docs/ressources/qualite-detourage-13-6-1.json. Usage : python3 tools/icons-quality.py"""
import glob, json, os
import numpy as np
from PIL import Image

def dil(m, n):
    out = m.copy()
    for _ in range(n):
        o = out.copy(); o[1:] |= out[:-1]; o[:-1] |= out[1:]; o[:, 1:] |= out[:, :-1]; o[:, :-1] |= out[:, 1:]; out = o
    return out

FAUX_POSITIFS = {'trophee-saison': 'anses de la coupe', 'trophee-couronne': 'pointes de la couronne'}  # concavités réelles, pas des défauts
res = {}
for d in ('premium-13-4-2', 'premium-13-6-1'):
    for p in sorted(glob.glob(f'assets/illustrations/{d}/masters/*.png')):
        ident = os.path.basename(p)[:-4]
        r = f'assets/illustrations/premium-13-6-1/retouche-anciennes/apres/{ident}.png'
        retouchee = os.path.exists(r)
        if retouchee: p = r  # mesure sur le master retouché (13.6.1)
        a = np.array(Image.open(p).convert('RGBA')).astype(np.int32)
        al = a[..., 3]
        solid = al > 128
        if not solid.any():
            res[ident] = {'erreur': 'vide'}; continue
        edge = dil(solid, 3) & ~(~dil(~solid, 3))  # bande de 3 px autour du bord
        edge &= solid
        pink = (np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) > 38
        fringe = float((pink & edge).sum() / max(1, edge.sum()))
        closed = ~dil(~dil(solid, 10), 10)
        notch = float(((closed & ~solid).sum()) / solid.sum())
        semi = float(((al > 8) & (al < 248)).sum() / max(1, (al > 8).sum()))
        ys, xs = np.where(solid)
        fill = float(solid.sum() / a.shape[0] / a.shape[1])
        bbox = float((ys.max() - ys.min() + 1) * (xs.max() - xs.min() + 1) / a.shape[0] / a.shape[1])
        issues = []
        if fringe > 0.06: issues.append('frange rose sur le bord')
        if notch > 0.012 and ident not in FAUX_POSITIFS: issues.append('encoches de détourage')
        if semi > 0.06: issues.append('bord très flou')
        if bbox < 0.30: issues.append('objet petit dans le cadre')
        res[ident] = {'phase': d[8:], 'frange': round(fringe, 4), 'encoches': round(notch, 4), 'semiTransparent': round(semi, 4),
                      'remplissage': round(fill, 3), 'boite': round(bbox, 3), 'retouchee13_6_1': retouchee, 'defauts': issues, 'qualite': 'a-retoucher' if issues else 'bonne'}
os.makedirs('docs/ressources', exist_ok=True)
json.dump({'phase': '13.6.1', 'seuils': {'frange': 0.06, 'encoches': 0.012, 'flou': 0.06, 'boite': 0.30}, 'icones': res},
          open('docs/ressources/qualite-detourage-13-6-1.json', 'w'), ensure_ascii=False, indent=2)
bad = {k: v for k, v in res.items() if v.get('defauts')}
print(len(res), 'icônes,', len(bad), 'à retoucher')
for k, v in bad.items(): print(k, v['frange'], v['encoches'], v['boite'], v['defauts'])
