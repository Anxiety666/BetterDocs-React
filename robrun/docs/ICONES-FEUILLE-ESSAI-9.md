# Bibliothèque d'icônes — préparation de la feuille d'essai de 9 icônes (phase 13.2)

**Aucune génération n'a été lancée, aucune dépense engagée.** Ce document prépare l'essai, qui exigera votre autorisation expresse. Les noms et logos restent provisoires : aucune icône ne porte de nom, de lettre ni de logo.

## Les 9 icônes de l'essai (planche 3×3)
| # | Icône | Sujet (objet unique, matière réelle) | Univers |
| --- | --- | --- | --- |
| 1 | Quartier général | boîtier tactique de commandement : coffre-fort/écran de commande en acier, laiton usé | Accueil |
| 2 | Encyclopédie | livre épais relié cuir, tranches laiton, signet | Encyclopédie |
| 3 | Académie | toque de diplômé en toile tactique et cordon laiton | Académie |
| 4 | Strategy | tablette de planification : plaque d'acier gravée de repères, boussole de précision | Strategy |
| 5 | Live | antenne parabolique compacte à voyant rouge-orangé | Live |
| 6 | Intelligence | module de calcul : noyau en aluminium anodisé aux circuits visibles | Intelligence |
| 7 | Banque | coffre de banque à molette, billets en liasse | Banque |
| 8 | Opérations | sac tactique de mission déployé avec carte pliée | Opérations |
| 9 | Trophée | coupe d'acier et laiton sur socle | Récompenses |
Style commun : `tools/imagegen/icons-catalogue.json` (rendu 3D réaliste, vue 3/4 depuis le haut gauche, lumière de contour sobre, aucun texte). Le fond demandé est désormais un **magenta pur de clé chromatique** (#FF00FF) et non un gris, qui se confondrait avec l'acier ; la consigne interdit aussi le magenta sur l'objet.

## Résolution : combien de pixels par icône ?
Chaque icône d'une planche 3×3 reçoit un tiers de côté (moins une gouttière). Planche 2048×2048 → ≈ 680 px par icône ; 3072×3072 → ≈ 1 020 px. **La résolution maximale réelle des modèles Pollinations (flux.2-pro, gpt-image-2, seedream-5.0-pro) doit être vérifiée sur la grille tarifaire avant l'essai** : ce document ne l'affirme pas. Verdict d'usage : 680 px suffisent pour 24–128 px et le WebP 256 px ; les originaux « 1024 px » du catalogue exigent une planche ≥ 3072 px, sinon une génération individuelle (plus chère : 158 images ≈ 5,3 pollen contre 26 planches ≈ 0,9). L'essai mesure donc aussi le détail conservé après découpe.

## Détourage local gratuit (étudié et outillé)
`tools/imagegen/icons-cutout.py` (Pillow + numpy, aucun envoi externe) : découpe 3×3 → clé chromatique douce (bords anti-crénelés) → *despill* du magenta → recadrage carré → PNG original + WebP 90 → exports de contrôle 24/32/48/64/128 px sur fond sombre ET clair. Testé sur une planche **synthétique** (formes géométriques, uniquement pour valider l'outil) : 9 tuiles découpées, aucune frange.
Autres méthodes comparées (non retenues d'emblée) : *difference matting* (deux rendus sur fonds différents : précis mais double coût de génération) ; GrabCut/OpenCV (utile en secours sur objets métalliques proches du fond, ajoutable) ; modèles type rembg (réseau ONNX local : qualité des bords supérieure sur fonds complexes mais téléchargement du modèle depuis un hôte non autorisé ici — à vérifier) ; gris neutre (rejeté : confusion avec le métal).

## Validation prévue
Cohérence artistique (même lumière/perspective/matières sur 9 icônes), contours propres, transparence sans halo, lisibilité à 24/32/48/64/128 px (variante « petite taille » à générer seulement si illisible), fiabilité du détourage sur les parties métalliques. Pictogrammes fonctionnels existants inchangés.

## Provenance et droits
Chaque icône conservera un enregistrement (modèle, version, prompt, graine, date, coût, fichier source) dans `PROVENANCE.json` (modèle de `tools/scene-provenance.mjs`). **Droits d'usage commerciaux des sorties : non confirmés** (cf. `docs/LICENCES-ILLUSTRATIONS-12-9-4.md`) ; à lever avant tout usage hors site privé. Originaux raster uniquement (aucun SVG déguisé).

## Coût (estimation, rien engagé)
1 planche 3×3 flux.2-pro ≈ 0,034 pollen ; essai complet avec retouches (3 à 4 planches) ≈ 0,10–0,14 pollen, bien sous le reliquat (≈ 0,40). Exécution seulement après votre autorisation.
