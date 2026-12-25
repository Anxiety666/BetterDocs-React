# Rapport de dépenses — phase 13.7.1 (armurerie et objets)

Source : `assets/illustrations/imagegen/depenses-quest.jsonl` (journal ajouté à chaque image par `quest-one`).

| | |
| --- | ---: |
| Solde Quest au départ | 3,1925 |
| Solde Quest à la fin | 2,4585 |
| **Dépensé (Quest)** | **0,7340** (178 images) |
| **Dépensé (solde payant)** | **0** — le solde payant est resté à 0,18625 |
| Recharge | aucune |
| Enveloppe annoncée (restante de la phase 13.7) | ≈ 0,797 → reste ≈ 0,063 non dépensé |

## Détail

| Lot | Modèle | Images | Quest |
| --- | --- | ---: | ---: |
| Armes, premier passage et reprises | Z-Image Turbo (0,004 / image) | 76 | 0,304 |
| Armes difficiles (silhouettes), comparatif et reprises | FLUX.2 Klein 4B (0,005 / image) | 22 | 0,110 |
| Objets (76 sujets, graine 7001) | Z-Image Turbo | 76 | 0,304 |
| Objets : reprises ciblées (pseudo-texte, armure avec mannequin) | Z-Image Turbo | 4 | 0,016 |
| **Total** | | **178** (122 retenues : 46 armes + 76 objets ; 56 écartées, reprises ou de comparaison) | **0,734** |

Une dernière reprise (boucles d'oreilles, carte dorée) a été **refusée par le plafond** cumulé de l'étape (1,437 / 1,44) : aucune image produite, aucun débit. Le plafond n'a pas été relevé.

## Comparatif des modèles (résultat conservé)

Z-Image Turbo suffit pour les objets, les shotguns et les pistolets. Pour les silhouettes que Z-Image ramenait toujours à un fusil d'assaut (bullpup, pistolets-mitrailleurs compacts, PDW, armes à canon court), FLUX.2 Klein 4B respecte bien mieux la description, pour 25 % de plus par image : il a donc été utilisé pour 6 familles seulement (`star-h`, `mc-10`, `pdw90`, `ap-scalar`, `lbr-44`, `drm-14`).

## Estimation chiffrée de la suite (non engagée, aucun accord demandé tant que le plafond n'est pas relevé)

Coûts unitaires mesurés : Z-Image Turbo 0,004 Quest ; FLUX.2 Klein 4B 0,005 Quest. Taux de reprise observé : 1,4 à 2,2 image par sujet retenu.

| Chantier | Sujets | Estimation Quest (reprises incluses) |
| --- | ---: | ---: |
| Illustration propre pour les ≈ 295 objets qui partagent encore une image (200 illustrations distinctes pour 495 objets) | ≈ 295 | 1,7 à 2,6 |
| Refaire les 27 quasi-doublons de l'audit (`docs/AUDIT-GRAPHIQUE-13-7-1.md` : distinctions, cadres, écussons) | 27 | 0,15 à 0,25 |
| Détourer à nouveau `escouade-orchidee` et les 2 objets défectueux (boucles d'oreilles, carte dorée) | 3 | 0,02 |
| Scènes `admin` et `ops` (cartes d'en-tête raster, jobs prêts dans `tools/imagegen/graphics-13-7-1-scenes.json`) | 2 | 0,02 |

Le solde Quest actuel (2,4585) couvre tout cela ; il manque seulement le **relèvement du plafond cumulé d'étape** (`--stage-max`), à autoriser. Aucune recharge n'est nécessaire ni demandée.
