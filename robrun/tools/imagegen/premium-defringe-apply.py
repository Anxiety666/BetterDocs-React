#!/usr/bin/env python3
"""Applique la retouche locale aux WebP des seules icônes améliorées (rapport.json),
après copie des WebP précédents dans webp-avant-13-5-1/ (avant/après). Masters et originaux intacts."""
import json, os, shutil
from PIL import Image
B = 'assets/illustrations/premium-13-4-2'
rep = json.load(open(f'{B}/masters-defringe/rapport.json'))
pick = sorted(k for k, v in rep.items() if v['avant_pct'] >= 0.3 and v['apres_pct'] < v['avant_pct'])
os.makedirs(f'{B}/webp-avant-13-5-1', exist_ok=True)
for n in pick:
    im = Image.open(f'{B}/masters-defringe/{n}.png').convert('RGBA')
    for s in [32, 48, 64, 96, 128, 256, 512]:
        f = f'apps/web/public/icons/{n}-{s}.webp'
        bak = f'{B}/webp-avant-13-5-1/{n}-{s}.webp'
        if os.path.exists(f) and not os.path.exists(bak): shutil.copy(f, bak)
        im.resize((s, s), Image.LANCZOS).save(f, 'WEBP', quality=88, method=6)
json.dump({'retouchees': pick, 'rapport': {k: rep[k] for k in pick}}, open(f'{B}/retouche-13-5-1.json', 'w'), indent=1, ensure_ascii=False)
print(pick)
