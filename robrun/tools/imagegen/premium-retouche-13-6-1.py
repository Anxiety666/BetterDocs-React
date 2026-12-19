#!/usr/bin/env python3
"""Phase 13.6.1 — retouche LOCALE et gratuite des défauts de détourage des anciennes icônes premium (13.4.2).
Ne modifie JAMAIS les originaux ni les masters : lit assets/illustrations/premium-13-4-2/masters/<id>.png (ou masters-defringe/), écrit
assets/illustrations/premium-13-6-1/retouche-anciennes/{avant,apres}/<id>.png, régénère les WebP du site et note la retouche dans
premium-13-6-1/retouches-anciennes.json. Opérations : brume (retrait de la brume rose semi-transparente), fermeture (comblement des
encoches), frange (décontamination rose du bord).  Usage : premium-retouche-13-6-1.py"""
import json, os, shutil
import numpy as np
from PIL import Image, ImageFilter

root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC = os.path.join(root, 'assets/illustrations/premium-13-4-2')
NEW = os.path.join(root, 'assets/illustrations/premium-13-6-1')
OUT = os.path.join(NEW, 'retouche-anciennes')
W = os.path.join(root, 'apps/web/public/icons')
SIZES = [32, 48, 64, 96, 128, 256, 512]
PLAN = {  # id -> opérations
    'cc-wipe': {'fermeture': 22},
    'clan-objectif': {'fermeture': 14},
    'clan-serie': {'rose': True, 'fermeture': 10},
    'niveau-5': {'frange': True},
    'trophee-couronne': {'rose': True, 'rose2': {'ymin': 0.0, 'dr': 95}},
    'univers-intelligence': {'rose': True, 'rose2': {'ymin': 0.66, 'dr': 100}, 'coupe_bas': 0.705, 'fermeture': 8},
    'trophee-saison': {'frange': True},
}

def dil(m, n):
    out = m.copy()
    for _ in range(n):
        o = out.copy(); o[1:] |= out[:-1]; o[:-1] |= out[1:]; o[:, 1:] |= out[:, :-1]; o[:, :-1] |= out[:, 1:]; out = o
    return out

def blur_fill(a, mask_src, r):
    k = ImageFilter.GaussianBlur(radius=r)
    rgb = a[..., :3].astype(np.float32) * mask_src[..., None]
    num = np.stack([np.array(Image.fromarray(rgb[..., c].clip(0, 255).astype(np.uint8)).filter(k)) for c in range(3)], -1).astype(np.float32)
    den = np.array(Image.fromarray((mask_src * 255).astype(np.uint8)).filter(k)).astype(np.float32)[..., None] / 255.0
    return num / np.maximum(den, 1e-3)

def brume(a):
    """Retire la brume rose semi-transparente (ombre portée du fond clé) : pixel peu opaque ET rose, ou rose isolé hors du noyau opaque."""
    al = a[..., 3].astype(np.int32)
    r, g, b = [a[..., i].astype(np.int32) for i in range(3)]
    pink = (np.minimum(r, b) - g) > 20
    core = al > 235
    near_core = dil(core, 2)
    haze = pink & (al < 235) & (al > 0)
    far = pink & ~near_core & (al > 0)
    n = int((haze | far).sum())
    a[haze | far, 3] = 0
    return n

def rose(a):
    """Retire la brume rose OPAQUE du fond clé restée sous l'objet : rose clair (R et B élevés, G nettement plus bas, R≈B), jamais l'or (G haut) ni le rouge (B bas)."""
    r, g, b = [a[..., i].astype(np.int32) for i in range(3)]
    m = (a[..., 3] > 0) & (r > 150) & (b > 110) & (g < np.minimum(r, b) - 15) & (np.abs(r - b) < 70)
    n = int(m.sum()); a[m, 3] = 0
    # îlots isolés résiduels (< 60 px) : retirés
    solid = a[..., 3] > 0
    from collections import deque
    h, w = solid.shape; seen = np.zeros_like(solid)
    for y in range(h):
        for x in range(w):
            if solid[y, x] and not seen[y, x]:
                q = deque([(y, x)]); seen[y, x] = True; comp = [(y, x)]
                while q:
                    cy, cx = q.popleft()
                    for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                        ny, nx = cy+dy, cx+dx
                        if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx)); comp.append((ny, nx))
                if len(comp) < 60:
                    for cy, cx in comp: a[cy, cx, 3] = 0
    return n

def rose2(a, ymin=0.0, dr=75):
    """Rose terne opaque (fond clé mal retiré) sous/dans l'objet : R > G+30, B > G+5, R≈B ; zone verticale limitée par ymin (fraction de la hauteur)."""
    r, g, b = [a[..., i].astype(np.int32) for i in range(3)]
    m = (a[..., 3] > 0) & (r > 130) & (b > 95) & (b > g + 3) & (r > g + 20) & (np.abs(r - b) < dr)
    m[: int(ymin * a.shape[0])] = False
    a[m, 3] = 0
    return int(m.sum())

def fermeture(a, rad):
    solid = a[..., 3] > 128
    closed = ~dil(~dil(solid, rad), rad)
    new = closed & ~solid
    if not new.any(): return 0
    fill = blur_fill(a, solid, rad)
    a[new, :3] = fill[new].clip(0, 255).astype(np.uint8)
    a[new, 3] = 255
    return int(new.sum())

def frange(a):
    solid = a[..., 3] > 128
    band = solid & ~(~dil(~solid, 3))
    r, g, b = [a[..., i].astype(np.float32) for i in range(3)]
    pink = band & ((np.minimum(r, b) - g) > 30)
    inner = solid & ~dil(~solid, 5)
    if not pink.any(): return 0
    fill = blur_fill(a, inner & ~((np.minimum(r, b) - g) > 30), 6)
    a[pink, :3] = fill[pink].clip(0, 255).astype(np.uint8)
    return int(pink.sum())

for d in ('avant', 'apres'):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)
log = {}
for ident, ops in PLAN.items():
    p = os.path.join(SRC, 'masters', f'{ident}.png')
    if not os.path.exists(p):
        p = os.path.join(NEW, 'masters', f'{ident}.png')  # icône du lot A (13.6.1) : retouche en deuxième passe, après premium-finalize-13-6-1.py
    img = Image.open(p).convert('RGBA'); img.save(os.path.join(OUT, 'avant', f'{ident}.png'), optimize=True)
    a = np.array(img); info = {}
    if ops.get('brume'): info['pixelsBrumeRetires'] = brume(a)
    if ops.get('rose'): info['pixelsRoseRetires'] = rose(a)
    if ops.get('coupe_bas'): a[int(ops['coupe_bas'] * a.shape[0]):, :, 3] = 0; info['coupeBasDepuis'] = ops['coupe_bas']
    if ops.get('rose2') is not None: info['pixelsRose2Retires'] = rose2(a, **ops['rose2'])
    if ops.get('fermeture'): info['pixelsEncochesComblees'] = fermeture(a, ops['fermeture'])
    if ops.get('frange'): info['pixelsFrangeCorriges'] = frange(a)
    res = Image.fromarray(a)
    res.save(os.path.join(OUT, 'apres', f'{ident}.png'), optimize=True)
    if p.startswith(NEW): res.save(os.path.join(NEW, 'masters', f'{ident}.png'), optimize=True)
    for s in SIZES:
        res.resize((s, s), Image.LANCZOS).save(os.path.join(W, f'{ident}-{s}.webp'), 'WEBP', quality=88, method=6)
    log[ident] = {'operations': {k: v for k, v in ops.items()}, 'resultat': info}
json.dump({'phase': '13.6.1', 'note': "Masters d'origine intacts (premium-13-4-2/masters) ; avant/après dans retouche-anciennes/.", 'icones': log},
          open(os.path.join(root, 'assets/illustrations/premium-13-6-1/retouches-anciennes.json'), 'w'), ensure_ascii=False, indent=2)
print(json.dumps(log, ensure_ascii=False))
