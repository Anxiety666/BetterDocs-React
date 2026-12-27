#!/usr/bin/env python3
"""Phase 13.7.5 — retouche LOCALE et GRATUITE : comble les trous intérieurs transparents d'une icône (aucune génération, aucun réseau).

Un trou « intérieur » = composante transparente qui ne touche pas le bord de l'image et reste petite. Les pixels sont reconstruits par
inpainting (cv2.INPAINT_TELEA) à partir de la matière voisine de la MÊME image, puis l'alpha est rendu opaque. Le master d'origine est
copié dans assets/illustrations/premium-13-7-5/avant/ avant toute écriture ; les WebP 32…512 sont régénérés depuis le master retouché.
Option --clone=DX,DY : au lieu de l'inpainting, recopie (avec fondu) la matière située à (DX, DY) pixels du trou, utile sur une surface plate et
répétitive (ex. le tiroir voisin d'un meuble).
Usage : python3 graphics-13-7-5-fillholes.py <identifiant> [--max-area=6000] [--clone=DX,DY]"""
import os, sys, shutil
import cv2
import numpy as np
from PIL import Image

root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SIZES = [32, 48, 64, 96, 128, 256, 512]
name = sys.argv[1]
max_area = 6000
clone = None
for a in sys.argv[2:]:
    if a.startswith('--clone='):
        clone = tuple(int(v) for v in a.split('=')[1].split(','))
    if a.startswith('--max-area='):
        max_area = int(a.split('=')[1])
master = os.path.join(root, 'assets/illustrations/premium-13-7-5/masters', name + '.png')
avant = os.path.join(root, 'assets/illustrations/premium-13-7-5/avant')
os.makedirs(avant, exist_ok=True)
if not os.path.exists(os.path.join(avant, name + '.png')):
    shutil.copy(master, os.path.join(avant, name + '.png'))
im = np.array(Image.open(os.path.join(avant, name + '.png')).convert('RGBA'))
inv = (im[..., 3] < 128).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(inv, connectivity=4)
H, W = inv.shape
mask = np.zeros_like(inv)
for k in range(1, n):
    x, y, w, h, area = st[k]
    touches = x == 0 or y == 0 or x + w >= W or y + h >= H
    if not touches and area <= max_area:
        mask[lab == k] = 255
        print('trou comblé', (x, y, w, h), area)
if mask.sum() == 0:
    print('aucun trou intérieur'); sys.exit(0)
mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
rgb = cv2.cvtColor(im[..., :3], cv2.COLOR_RGB2BGR)
# l'inpainting ne doit emprunter que de la matière opaque : le fond transparent voisin est lui aussi exclu
src_mask = mask.copy()
out = cv2.inpaint(rgb, src_mask, 12, cv2.INPAINT_TELEA)
if clone:
    dx, dy = clone
    shifted = np.roll(rgb, (-dy, -dx), axis=(0, 1))
    soft = cv2.GaussianBlur(src_mask.astype(np.float32) / 255.0, (0, 0), 6)[..., None]
    out = (shifted * soft + rgb * (1 - soft)).astype(np.uint8)
res = im.copy()
res[..., :3] = cv2.cvtColor(out, cv2.COLOR_BGR2RGB)
res[..., 3] = np.where(mask > 0, 255, im[..., 3])
img = Image.fromarray(res, 'RGBA')
img.save(master)
for s in SIZES:
    img.resize((s, s), Image.LANCZOS).save(os.path.join(root, 'apps/web/public/icons', f'{name}-{s}.webp'), 'WEBP', quality=90, method=6, alpha_quality=100)
print('master et WebP régénérés', name)
