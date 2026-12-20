# Rapport Quest — phase 13.6.1, lots B à E (20/12/2026)

## Clé et garde-fous
- Clé « Quest Balance Only » fournie par l'utilisateur comme secret réseau `gen.pollinations.ai` ; jamais lue ni affichée. `GET /account/key` : `valid`, `questPollenOnly: true`.
- Chaque `quest-one` relit la clé et les soldes avant/après ; code de sortie 4 si le solde payant baisse. Journal : `assets/illustrations/imagegen/depenses-quest.jsonl` (20 lignes = 19 générations facturées + 1 échec à 0, `paidSpent: 0` partout).

## Comparaison (≤ 0,15 autorisé) — planche B1 (2×2), même graine
| Modèle | Coût | Résultat |
|---|---|---|
| z-image-turbo (1536²) | 0,004 | **Meilleur** : grille 2×2 respectée, fond magenta uni, style cohérent, détourage propre |
| flux.2-klein-4b | 0,005 | Correct ; une carte d'identité sans contenu |
| flux.1.1-pro | 0,03 | Texte parasite malgré « sans texte », fond violet sombre (détourage difficile) |
| flux.2-flex | 0,0375 | Photoréaliste mais ignore la grille 2×2 (objet répété), fond rose-rouge |
| z-image 1536² / 1280² (essais de taille) | 0,004 + 0,004 | 1536² = ~768 px par icône ; 2048² refusé en amont (422, débit 0) |
Total comparaison : **0,0845** (≤ 0,15).

## Génération des 28 icônes
14 planches 2×2 (7 lots × 2 graines 7 et 11) en z-image-turbo : 13 nouvelles × 0,004 = **0,052** (B1-s7 réutilise l'essai). Meilleure cellule retenue par icône (`premium-finalize-13-6-1-quest.py`), détourage local, défrangeage, WebP 32→512.

## Dépenses
| Poste | Pollen |
|---|---|
| Comparaison | 0,0845 |
| Planches des lots | 0,052 |
| **Total Quest** | **0,1365 / 0,80** (reste 0,6635) |
| Solde payant débité | **0** (0,18625 inchangé) |

Solde Quest après : 5,1115. Aucune recharge.

## Qualité et limites
- z-image-turbo est un peu moins photoréaliste que FLUX.2 Pro mais suffisamment cohérent avec les 54 icônes existantes ; 82 icônes au total, 0 inutilisée.
- Illustrations ORIGINALES générées par IA (C2PA conservé dans les originaux), droits d'usage non confirmés par écrit : site privé seulement.
- **Recommandation** : aucune recharge nécessaire pour les 82 icônes. FLUX.2 Pro (payant) ne se justifie que pour quelques héros légendaires ; voir le catalogue de la suite.
