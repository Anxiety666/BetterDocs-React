# Rapport — trois illustrations de démonstration (phase 12.9.3)

Images raster générées par de vrais modèles d'image (Pollinations payant), aucune image vectorielle ni code de substitution. Ce ne sont **pas** des captures officielles de ROB RUN.

## Comparaison des modèles (même sujet « connexion », graine 3001, mêmes contraintes)

| Modèle | Coût réel (pollen) | Verdict |
| --- | --- | --- |
| FLUX.2 Pro | 0,03375 | Meilleur photoréalisme, portail industriel moderne, pluie et volumes ; deux panneaux lisibles sur le premier essai (corrigé par le prompt). **Retenu** (connexion, QG). Modération stricte sur les sujets d'armes/équipement. |
| Seedream 5.0 Pro | 0,09 | Ambiance la plus cinématographique, 2448×1632 ; portail médiéval avec gargouille (hors sujet) sur la connexion. **Retenu** pour l'atelier STRATEGY (accepté par la modération). |
| GPT Image 2 | 0,05 | Belle lumière ambrée mais architecture de pagode. Écarté. |
| GPT Image 2.5 | 0,065 | Dramatique mais pagodes et rendu HDR saturé. Écarté. |
| Nano Banana Pro | 0 (échec) | Erreur 400 du fournisseur amont, non facturée. Non évalué. |

Critères pondérés : photoréalisme, cinéma, détails, cohérence, respect du prompt, éclairage, composition, intégration (zone calme à gauche pour le texte), rapport qualité/prix.

## Illustrations retenues

| Écran | Original | Modèle | Optimisé (grand / tél.) |
| --- | --- | --- | --- |
| Connexion | `originaux/login.jpg` (j020) | FLUX.2 Pro | 114,6 Ko / 59,4 Ko |
| Quartier général | `originaux/home.jpg` (j013) | FLUX.2 Pro | 77,5 Ko / 42,4 Ko |
| Atelier STRATEGY | `originaux/strategy.jpg` (j019) | Seedream 5.0 Pro | 100,3 Ko / 37,4 Ko |

Total 431,6 Ko (budget 500 Ko). Provenance, prompts et graines : `assets/illustrations/imagegen/provenance-*.json` ; alternatives conservées dans `originaux/alternatives/`. Captures d'intégration (3 écrans × bureau / iPhone SE / Pixel 7) : `tools/reports/imagegen/`. Vérification Playwright : 9/9 (images 200/304, contraste axe 0, pas de défilement horizontal).

## Dépenses

Budget autorisé : 1 pollen. **Dépensé : 0,43** (mesuré sur le solde payé, 2,00 → 1,57). Reste 0,57 sous le plafond autorisé (0,42 sous le plafond effectif de 0,85 avec marge). Aucune recharge automatique.

| Jobs | Modèle | Coût |
| --- | --- | --- |
| j007, j012, j013, j020 | FLUX.2 Pro | 4 × 0,03375 = 0,135 |
| j008, j019 | Seedream 5.0 Pro | 2 × 0,09 = 0,18 |
| j010 | GPT Image 2 | 0,05 |
| j011 | GPT Image 2.5 | 0,065 |
| j009, j014–j018 | échecs / refus de modération | 0 |

Constat : le catalogue sous-estimait FLUX.2 Pro (×3) et Seedream (×2,6) ; l'outil apprend désormais les coûts mesurés.

## Plan de généralisation proposé (à valider après relecture artistique)

Univers restants : encyclopédie, académie, live, intelligence, opérations, aide/compte. Hypothèse : 1 image acceptée ≈ 2 essais.

| Lot | Images | Modèle | Coût estimé |
| --- | --- | --- | --- |
| Encyclopédie, académie, live, intelligence (4) | 4 × 2 essais FLUX.2 Pro | FLUX.2 Pro | ≈ 0,27 |
| Opérations, aide/compte (2) | 2 × 2 essais | FLUX.2 Pro (Seedream si refus) | ≈ 0,14 à 0,36 |
| Bot (bannières d'embed, ≈ 4) | 4 × 2 essais | FLUX.2 Pro | ≈ 0,27 |
| Total | ≈ 14 à 16 essais | | **≈ 0,7 à 0,9 pollen** |

Au-delà des 0,57 restants de l'autorisation initiale : nouvelle autorisation requise (une recharge Stripe minimale est de 5 $, non effectuée). Alternative : se limiter aux 4 univers principaux (≈ 0,27–0,35), sans recharge. Aucune génération n'est lancée tant que vous n'avez pas validé la qualité artistique.
