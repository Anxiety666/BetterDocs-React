# Icônes premium — pourquoi 1,14 pollen est devenu 2,25, et planche d'essai de neuf icônes

**Aucune génération lancée, aucune dépense** (phase 13.2.1). Ce document explique l'écart d'estimation et prépare l'essai. **Rien ne sera généré sans votre autorisation expresse.** Les noms et logos du projet sont provisoires : aucune icône ne porte de texte, de nom ni de logo. Toutes les icônes seront de véritables images raster produites par un modèle d'image ; aucun SVG, dessin programmatique ou Canvas ne sera utilisé comme substitut.

## 1. D'où vient l'écart : 1,14 → 2,25 pollen

| | Estimation initiale (`FEUILLE-DE-ROUTE.md`) | Estimation vérifiée (`ICONES-COUTS-VERIFIES-13-2-1.md`) |
| --- | --- | --- |
| Disposition | planches 3×3 : **26 planches** | planches 2×2 : **40 planches** |
| Hypothèse de prix | **forfait par image** : 0,03375 pollen quel que soit le nombre de pixels | **prix au mégapixel** : 0,01125 × MP + 0,01125 par génération (catalogue public Pollinations, `pricing_units: megapixel`) |
| Taille d'une planche | non précisée (1 MP mesuré) | 2000 × 2000 = **4 MP** (plafond FLUX.2 pro : « up to 4MP », documentation de l'éditeur) |
| Prix d'une planche | 0,03375 | 4 × 0,01125 + 0,01125 = **0,05625** |
| Reprises | **+ 30 %** incluses (0,88 → 1,14) | **non incluses** dans les 2,25 |
| Total pour 158 icônes | 0,88 + 30 % = **1,14** | 40 × 0,05625 = **2,25** (sans reprises) |

**Décomposition de la hausse.** 0,88 (26 planches × 0,03375, sans reprises) → 2,25 : × 1,54 parce qu'il faut 40 planches au lieu de 26 (4 icônes par planche au lieu de 9), et × 1,67 parce qu'une planche de 4 MP coûte 0,05625 au lieu de 0,03375. 0,88 × 1,54 × 1,67 ≈ 2,26. **Pourquoi ce changement** : l'hypothèse « le prix ne dépend pas de la taille » était fausse pour ce modèle, et 3 072 × 3 072 (9,4 MP) dépasse le plafond de 4 MP ; avec 9 icônes par planche à 2000 px, chaque icône n'aurait que ≈ 666 px, trop peu pour les originaux de 1 024 px visés.

**Limite honnête** : la formule du prix au mégapixel est **cohérente avec une seule mesure réelle** (1 image de 1,05 MP = 0,03375), pas confirmée. La planche d'essai sert aussi à la confirmer. Pollinations ne publie pas de limite de taille propre : non vérifié.

## 2. Tableau demandé (158 icônes, flux.2-pro)

| Élément | Valeur | Statut |
| --- | --- | --- |
| Prix réel par planche 2×2, 2000×2000 | **0,05625 pollen** | formule documentée, 1 mesure cohérente |
| Résolution maximale | **≈ 4 MP** (≈ 2000 × 2000) | documentée par l'éditeur (FLUX.2 pro) |
| Résolution individuelle après découpe (2×2) | **≈ 960–1 000 px** par icône (gouttières retirées) | calcul |
| Résolution individuelle (3×3, 2000 px) | ≈ 640–666 px | calcul |
| Nombre de planches 2×2 | **40** (158 icônes ÷ 4, arrondi) | calcul |
| Coût du détourage | **0 pollen** : local (`tools/imagegen/icons-cutout.py`, Pillow + numpy, aucun envoi externe) | testé sur planche synthétique seulement |
| Coût des reprises | hypothèse **30 %** → 12 planches ≈ **+ 0,68 pollen** | hypothèse, non mesurée |
| **Coût total prévisionnel** | 2,25 (sans reprise) à **≈ 2,93 pollen** (avec 30 % de reprises) | prévision |
| Droits d'usage | **non confirmés** (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`) : site privé uniquement, jamais d'usage commercial avant confirmation | à lever avant tout autre usage |
| Budget autorisé restant | ≈ 0,40 pollen | **insuffisant** pour la bibliothèque : nouvelle autorisation nécessaire |

## 3. Planche d'essai : neuf icônes premium

**Objectif** : une planche 3×3 de 2000 × 2000 px (≈ 666 px par icône) ; coût estimé **0,05625 pollen** ; avec 3 à 4 passes de reprise, **≈ 0,17 à 0,23 pollen**, soit dans le reliquat de 0,40. L'essai vérifie : cohérence entre neuf icônes (même lumière, perspective, matières), niveau de détail « inventaire de jeu vidéo », fond magenta de clé chromatique propre, détourage sans frange, lisibilité à 32 px, et le prix réel au mégapixel.

**Prompt commun** (de `tools/imagegen/icons-catalogue.json`, `style.common`) : *premium video-game inventory icon, single object centered, realistic 3D render, detailed physical materials (brushed steel, worn leather, anodized aluminium, carbon, canvas), controlled cinematic rim lighting with a soft warm key light, industrial tactical mood, consistent three-quarter perspective from above-left, readable silhouette, plain flat pure magenta (#FF00FF) chroma-key background, no grey, no magenta on the object, for clean cut-out, no text, no letters, no numbers, no logo, no watermark.*
**Négatif** : text, letters, numbers, logo, watermark, brand name, hands, people, scene, busy background, cast shadow on floor.
**Palette** : acier froid, laiton usé, accent rouge-orangé sobre ; teinte d'univers par la lumière de contour seulement.

| # | Icône | Sujet précis (objet unique) | Univers |
| --- | --- | --- | --- |
| 1 | Quartier général | boîtier de commandement tactique : coffre en acier brossé avec écran de contrôle, angles de laiton usé | Accueil |
| 2 | Encyclopédie | livre épais relié cuir, tranches laiton, signet de toile | Encyclopédie |
| 3 | Académie | toque de diplômé en toile tactique, cordon de laiton | Académie |
| 4 | Strategy | plaque d'acier gravée de repères, boussole de précision posée dessus | Strategy |
| 5 | Live | antenne parabolique compacte à voyant rouge-orangé | Live |
| 6 | Intelligence | module de calcul : noyau d'aluminium anodisé aux circuits visibles | Intelligence |
| 7 | Banque | coffre de banque à molette, liasse de billets sans inscription | Banque |
| 8 | Opérations | sac tactique de mission ouvert, carte pliée sans inscription | Opérations |
| 9 | Trophée | coupe d'acier et de laiton sur socle | Récompenses |

**Prompt de la planche** : « A 3×3 grid sheet of nine separate premium video-game inventory icons, each icon in its own equal square cell with wide empty magenta margins, no overlap between cells, all nine lit and angled identically, [prompt commun], objects in reading order: 1 tactical command case of brushed steel with a control screen and worn brass corners; 2 thick leather-bound book with brass edges and a canvas bookmark; 3 graduation cap in tactical canvas with a brass cord; 4 engraved steel plate with a precision compass on top; 5 compact satellite dish with a red-orange indicator light; 6 anodized aluminium compute module with visible circuits; 7 bank safe with a dial and a bundle of blank banknotes; 8 open tactical mission bag with a folded blank map; 9 steel and brass trophy cup on a base. » Fournisseur : flux.2-pro (modèle déjà mesuré), graine notée, 2000 × 2000.

**Chaîne après génération** (locale, gratuite) : découpe 3×3 → clé chromatique douce → *despill* du magenta → recadrage carré → PNG original conservé sans modification → WebP 32/48/64/96/128/256/512 → contrôle à 24/32/48/64/128 px sur fond sombre et clair → provenance (modèle, version, prompt, graine, date, coût, fichier) dans `PROVENANCE.json`.

**Critères d'acceptation** : cohérence artistique des neuf icônes, aucun texte parasite, contours propres sans halo magenta, silhouette lisible à 32 px, matériaux crédibles (acier, laiton, cuir), résolution individuelle ≥ 600 px. Si le détourage échoue sur les parties métalliques : second rendu sur fond différent (*difference matting*, double coût) ou secours GrabCut, à décider ensemble.

**Ce qui n'est PAS fait** : aucun appel à Pollinations ou à un autre service d'images ; aucune icône générée ; `game-icons.manifest.json` reste vide (`GameIcon` n'affiche rien tant qu'une icône n'y figure pas) ; la bibliothèque des 158 icônes (`icons-catalogue.json`, 22 catégories) reste à produire après votre autorisation.

**Pour autoriser** : répondre explicitement « J'autorise la planche d'essai de 9 icônes, jusqu'à 0,23 pollen » (ou un autre plafond). Sans cette phrase, rien n'est lancé.
