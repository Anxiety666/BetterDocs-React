#!/usr/bin/env python3
"""13.7 (site) — retire les traînées de la clé magenta (ombre rose au pied des objets) des masters PNG, puis les petits îlots détachés.
Usage : python3 site-13-7-despill.py id1,id2,… (ou « all » pour arme-*/objet-*). Les originaux générés ne sont JAMAIS touchés ; masters et WebP régénérés."""
import colorsys, os, sys
import numpy as np
from PIL import Image
from collections import deque
root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
M = os.environ.get('MASTERS') or os.path.join(root, 'assets/illustrations/premium-site-13-7/masters')
ICONS = os.path.join(root, 'apps/web/public/icons')
SIZES = [32, 48, 64, 96, 128, 256, 512]
arg = sys.argv[1] if len(sys.argv) > 1 else 'all'
ids = [f[:-4] for f in sorted(os.listdir(M)) if f.startswith(('arme-', 'objet-'))] if arg == 'all' else arg.split(',')
total = 0
for ident in ids:
    p = os.path.join(M, f'{ident}.png')
    im = Image.open(p).convert('RGBA')
    a = np.array(im).astype(np.float32) / 255
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    mx, mn = a[..., :3].max(-1), a[..., :3].min(-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    # teinte (0..360) calculée sans boucle
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    SAT, VMIN = float(os.environ.get('DESPILL_SAT', 0.33)), float(os.environ.get('DESPILL_V', 0.50))
    key = (h >= 318) & (h <= 352) & (sat > SAT) & (mx > VMIN) & (al > 0.05) & (g < 0.75 * np.maximum(r, b))
    if os.environ.get('DESPILL_EDGE', '1') == '1':
        # Ne retirer que les pixels « magenta » reliés à l'extérieur transparent : jamais un trou à l'intérieur de l'objet.
        reach = al <= 0.05
        for _ in range(400):
            grown = reach.copy()
            grown[1:, :] |= reach[:-1, :]; grown[:-1, :] |= reach[1:, :]; grown[:, 1:] |= reach[:, :-1]; grown[:, :-1] |= reach[:, 1:]
            grown[1:, 1:] |= reach[:-1, :-1]; grown[:-1, :-1] |= reach[1:, 1:]; grown[1:, :-1] |= reach[:-1, 1:]; grown[:-1, 1:] |= reach[1:, :-1]
            nxt = reach | (grown & key)
            if nxt.sum() == reach.sum():
                break
            reach = nxt
        key = key & reach
    n = int(key.sum())
    al2 = al.copy()
    al2[key] = 0
    # îlots : ne garder que les composantes d'une taille raisonnable par rapport à la plus grande
    # îlots : composantes connexes calculées sur une version réduite (1/4), sans scipy
    small = (np.array(Image.fromarray((al2 * 255).astype(np.uint8)).resize((al2.shape[1] // 4, al2.shape[0] // 4), Image.BILINEAR)) > 25)
    lab = np.zeros(small.shape, dtype=np.int32)
    sizes = []
    for y0 in range(small.shape[0]):
        for x0 in range(small.shape[1]):
            if small[y0, x0] and lab[y0, x0] == 0:
                sizes.append(0)
                cid = len(sizes)
                dq = deque([(y0, x0)])
                lab[y0, x0] = cid
                while dq:
                    y1, x1 = dq.popleft()
                    sizes[-1] += 1
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            yy, xx = y1 + dy, x1 + dx
                            if 0 <= yy < small.shape[0] and 0 <= xx < small.shape[1] and small[yy, xx] and lab[yy, xx] == 0:
                                lab[yy, xx] = cid
                                dq.append((yy, xx))
    if len(sizes) > 1:
        keep = [i + 1 for i, sz in enumerate(sizes) if sz >= 0.02 * max(sizes)]
        keepmask = np.isin(lab, keep)
        up = np.array(Image.fromarray((keepmask * 255).astype(np.uint8)).resize((al2.shape[1], al2.shape[0]), Image.BILINEAR).filter(__import__('PIL.ImageFilter', fromlist=['x']).MaxFilter(9))) > 0
        al2[~up] = 0
    a[..., 3] = al2
    out = Image.fromarray((a * 255).astype(np.uint8), 'RGBA')
    out.save(p, optimize=True)
    bb = out.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    if not bb:
        print('VIDE', ident)
        continue
    pad = int(0.03 * max(out.size))
    x0, y0, x1, y1 = bb
    c = out.crop((max(0, x0 - pad), max(0, y0 - pad), min(out.width, x1 + pad), min(out.height, y1 + pad)))
    for s in SIZES:
        kf = s / max(c.size)
        c.resize((max(1, round(c.width * kf)), max(1, round(c.height * kf))), Image.LANCZOS).save(os.path.join(ICONS, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    total += n
    if n > 200:
        print(ident, 'pixels magenta retirés :', n)
print(len(ids), 'masters traités ;', total, 'pixels retirés')
