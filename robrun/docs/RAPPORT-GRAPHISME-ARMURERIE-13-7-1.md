# Rapport — phase 13.7.1 « GRAPHICS & ARMORY PREMIUM »

Aucune permission, table ni migration (catalogue = 45). Toutes les illustrations sont **originales, générées par IA (Quest uniquement), génériques et temporaires ; aucune n'est une image de ROB RUN** (authenticité 0 %). Le logo et les noms ne sont pas modifiés.

## 1. Arsenal : 46 armes illustrées

- 46 illustrations distinctes, 17 familles, Mk1 / Mk2 / Mk3 différenciés par la finition : Mk1 acier et noir mat ; Mk2 vert olive, acier brossé et laiton ; Mk3 noir, plaques dorées gravées, optique et chargeur allongé. La silhouette est commune à une famille.
- Intégration unique : `Glyph` → `glyphArtId(kind, slug)` choisit `arme-<famille>-mk<n>` avant toute autre règle ; l'encyclopédie, STRATEGY (comparateurs, équipement), ACADEMY, COMMAND CENTER (préparation, compositions) et les vignettes d'atelier Discord en profitent sans autre changement. Les vignettes Discord d'objets continuent de n'utiliser que des images authentiques validées (aucune, aujourd'hui).
- Galerie complète avec comparaison avant/après : `docs/galerie-armurerie-13-7-1/index.html`.
- **Limites honnêtes** : `star-h` n'est pas un vrai bullpup (fusil de type AK avec optique) ; Z-Image Turbo ramenait toutes les armes courtes à un fusil d'assaut, d'où FLUX.2 Klein pour 6 familles ; quelques détails d'armes restent plausibles sans être anatomiquement exacts.

## 2. Catalogue d'objets : 102 → 200 illustrations distinctes

- 76 nouvelles illustrations d'objets (protections, véhicules et accessoires, médicaments et instruments, sacs, outils, objets de valeur, clés et cartes, composants) ; ≈ 70 règles `SLUG_ART_131` relient les identifiants de fiches à ces images ; les clés, chambres et cartes numérotées reçoivent une variante stable.
- Résultat mesuré (`docs/COUVERTURE-VISUELLE-13-7-1.md`, base de démonstration, 495 objets) : **200 illustrations distinctes** (102 avant), plus grand groupe partageant une image : 14 objets (17 avant), 495 / 495 couverts, 183 objets ont changé d'illustration.
- Inventaire illustré avant/après filtrable : `docs/inventaire-objets-13-7-1/index.html`.
- Reste : ≈ 295 objets partagent encore une illustration de famille (chiffrage dans `docs/RAPPORT-DEPENSES-13-7-1.md`).

## 3. Revue générale du graphisme (425 ressources)

Audit local automatisé (`tools/imagegen/graphic-audit-13-7-1.py`, `docs/AUDIT-GRAPHIQUE-13-7-1.md`) sur 402 illustrations d'icône : 1 défaut de détourage (`escouade-orchidee`), 27 paires quasi identiques (principalement distinctions, cadres en anneau, écussons de niveau). Pas de régénération : l'enveloppe Quest de la phase était consommée (plafond cumulé d'étape atteint) ; ces refontes sont chiffrées à part. Les SVG décoratifs restants ne servent plus que de repli quand une scène raster manque (9 univers sur 10 ont une scène raster ; `admin` et `ops` n'en ont pas et gardent le motif vectoriel : leurs deux jobs sont préparés dans `tools/imagegen/graphics-13-7-1-scenes.json`, non générés). Aucun changement de logo.

## 4. Qualité

Rejetées en revue : armes en doublon visuel, shotguns sans silhouette de pompe, pseudo-texte (« POLICE », « VIP »), armure représentée avec mannequin. Détourage : clé magenta locale, anti-franges, recadrage non carré ; relu sur fonds sombre et clair. **Défauts connus** acceptés : `objet-boucles-perles` (une boucle tronquée), `objet-carte-acces-doree` (léger reflet rosé en bas), `objet-insigne-capitaine` (petite échancrure).

## 5. Budget

0,734 Quest dépensés, 0 payant, aucune recharge (`docs/RAPPORT-DEPENSES-13-7-1.md`).

## 6. Vérifications

`apps/web/test/phase1371-armory.test.ts` (46 armes, manifeste et fichiers, règles d'objets, clés numérotées jamais nulles — corrige un bug de signe de `pickStable` repéré en cours de phase), `phase137-glyph-variety`, `phase1341-glyph-coverage`. Captures réelles PC et Pixel 7 (démonstration, faux Discord) : `docs/captures-13-7-1/`. Non testables ici : Windows réel, Docker, Discord réel.
