#!/usr/bin/env python3
"""Audit local (lecture seule) 13.7.3 : quasi-doublons (hachage perceptuel dHash + moyenne de couleur) et planche de lisibilité 16/24/32 px.
Usage : graphics-13-7-3-audit.py <dossier icons> <sortie_dir>"""
import sys, os, re, json, glob
import numpy as np
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
ids = sorted({re.sub(r'-\d+\.webp$', '', os.path.basename(f)) for f in glob.glob(os.path.join(src, '*-128.webp'))})

def load(i, s=128):
    im = Image.open(os.path.join(src, f'{i}-{s}.webp')).convert('RGBA')
    bg = Image.new('RGBA', im.size, (24, 24, 28, 255)); bg.alpha_composite(im)
    return bg.convert('RGB')

def feats(i):
    im = load(i)
    g = np.asarray(im.convert('L').resize((17, 16), Image.LANCZOS), dtype=np.float32)
    dh = (g[:, 1:] > g[:, :-1]).flatten()
    small = np.asarray(im.resize((16, 16), Image.LANCZOS), dtype=np.float32).flatten() / 255
    return dh, small

F = {i: feats(i) for i in ids}
pairs = []
for a in range(len(ids)):
    for b in range(a + 1, len(ids)):
        ha, sa = F[ids[a]]; hb, sb = F[ids[b]]
        ham = int((ha != hb).sum())
        mse = float(((sa - sb) ** 2).mean())
        if ham <= 28 and mse < 0.0035:
            pairs.append({'a': ids[a], 'b': ids[b], 'hamming': ham, 'mse': round(mse, 5)})
pairs.sort(key=lambda p: (p['mse'], p['hamming']))
json.dump(pairs, open(os.path.join(out, 'quasi-doublons.json'), 'w'), ensure_ascii=False, indent=1)
print(len(ids), 'icones,', len(pairs), 'paires proches')

# planche de lisibilite : groupes cles a 16/24/32 px (fond sombre) + contraste local (ecart-type de luminance)
groups = {
    'medaillons': [i for i in ids if i.startswith(('specialite-', 'medaille-'))],
    'emblemes': [i for i in ids if i.startswith('emb-')],
    'niveaux': [i for i in ids if i.startswith(('niveau-', 'ecusson-', 'anneau-', 'grade-'))],
}
report = {}
for name, lst in groups.items():
    if not lst: continue
    W, rowh = 150 + 3 * 56 + 90, 40
    sheet = Image.new('RGB', (W + 60, rowh * len(lst) + 10), (24, 24, 28)); d = ImageDraw.Draw(sheet)
    for r, i in enumerate(lst):
        d.text((4, r * rowh + 14), i[:22], fill=(220, 220, 220))
        x = 160; sd = []
        for s in (16, 24, 32):
            im = Image.open(os.path.join(src, f'{i}-{32 if s <= 32 else 64}.webp')).convert('RGBA').resize((s, s), Image.LANCZOS)
            bg = Image.new('RGBA', (s, s), (24, 24, 28, 255)); bg.alpha_composite(im)
            sheet.paste(bg.convert('RGB'), (x, r * rowh + 4 + (32 - s) // 2)); x += 56
            sd.append(float(np.asarray(bg.convert('L'), dtype=np.float32).std()))
        report[i] = {'ecart_16': round(sd[0], 1), 'ecart_24': round(sd[1], 1), 'ecart_32': round(sd[2], 1)}
        flag = 'FAIBLE' if sd[0] < 22 else 'ok'
        d.text((x, r * rowh + 14), flag, fill=(255, 140, 120) if flag == 'FAIBLE' else (120, 220, 140))
    sheet.save(os.path.join(out, f'lisibilite-{name}.png'))
    print(name, len(lst), '->', f'lisibilite-{name}.png')
json.dump(report, open(os.path.join(out, 'lisibilite.json'), 'w'), indent=1)
