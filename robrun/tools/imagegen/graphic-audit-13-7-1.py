#!/usr/bin/env python3
"""13.7.1 — audit objectif des illustrations d'icônes (256 px) : coupure au bord, résidu de clé magenta, objet trop petit/terne, quasi-doublons.
Local, lecture seule, aucune dépense. Usage : python3 tools/imagegen/graphic-audit-13-7-1.py [--md=docs/AUDIT-GRAPHIQUE-13-7-1.md] [--json=...]"""
import json, os, sys
import numpy as np
from PIL import Image
root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ICONS = os.path.join(root, 'apps/web/public/icons')
arg = lambda n, d='': next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{n}=')), d)
ids = sorted({f.rsplit('-', 1)[0] for f in os.listdir(ICONS) if f.endswith('-256.webp')})
rows, hashes = [], {}
for i in ids:
    im = Image.open(os.path.join(ICONS, f'{i}-256.webp')).convert('RGBA')
    a = np.array(im).astype(np.float32)
    al = a[..., 3] / 255
    op = al > 0.5
    n = int(op.sum())
    if n == 0:
        rows.append({'id': i, 'problemes': ['image vide']}); continue
    h, w = op.shape
    ys, xs = np.where(op)
    bbox_fill = n / ((xs.max() - xs.min() + 1) * (ys.max() - ys.min() + 1))
    cadre = n / (h * w)
    edge = float(op[0].any() or op[-1].any() or op[:, 0].any() or op[:, -1].any())
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (np.minimum(r, b) - g > 60) & (np.abs(r - b) < 60) & op
    residue = float(mag.sum()) / n
    lum = (0.3 * r + 0.59 * g + 0.11 * b)[op]
    comp = Image.new('RGB', im.size, (128, 128, 128)); comp.paste(im, mask=im.getchannel('A'))
    d = np.array(comp.convert('L').resize((9, 8), Image.LANCZOS)).astype(int)
    hs = (d[:, 1:] > d[:, :-1]).flatten()
    hashes[i] = hs
    prob = []
    if edge and not i.startswith(('cadre-', 'ecusson-', 'anneau-')): prob.append('coupée au bord')
    if residue > 0.01: prob.append(f'résidu de fond {residue*100:.1f} %')
    if cadre < 0.08 and not i.startswith(('arme-', 'objet-')): prob.append(f'petite dans le cadre ({cadre*100:.0f} %)')
    if float(lum.std()) < 18: prob.append('terne (contraste faible)')
    rows.append({'id': i, 'remplissage': round(cadre, 3), 'residuMagenta': round(residue, 4), 'contraste': round(float(lum.std()), 1), 'problemes': prob})
dups = []
keys = list(hashes)
for x in range(len(keys)):
    for y in range(x + 1, len(keys)):
        dist = int((hashes[keys[x]] != hashes[keys[y]]).sum())
        if dist <= 3 and not (keys[x].rsplit('-mk', 1)[0] == keys[y].rsplit('-mk', 1)[0] and '-mk' in keys[x]):
            dups.append((keys[x], keys[y], dist))
bad = [r for r in rows if r['problemes']]
out = {'total': len(rows), 'avecProbleme': len(bad), 'quasiDoublons': dups, 'lignes': rows}
if arg('json'): json.dump(out, open(os.path.join(root, arg('json')), 'w'), ensure_ascii=False, indent=1)
md = [f'# Audit graphique — icônes (13.7.1)', '', f'Généré par `tools/imagegen/graphic-audit-13-7-1.py` (local, lecture seule, aucune dépense) sur les WebP 256 px de `apps/web/public/icons/`.', '',
      f'- Illustrations contrôlées : **{len(rows)}** ; avec au moins un point à revoir : **{len(bad)}** ; quasi-doublons (empreinte perceptuelle ≤ 3/64) : **{len(dups)}**.', '',
      '## Points à revoir', '', '| Illustration | Constat |', '| --- | --- |'] + [f"| `{r['id']}` | {' ; '.join(r['problemes'])} |" for r in bad]
md += ['', '## Quasi-doublons', '', '| A | B | distance |', '| --- | --- | ---: |'] + [f'| `{a}` | `{b}` | {d} |' for a, b, d in dups]
if arg('md'): open(os.path.join(root, arg('md')), 'w').write('\n'.join(md) + '\n')
print(len(rows), 'contrôlées,', len(bad), 'à revoir,', len(dups), 'quasi-doublons')
