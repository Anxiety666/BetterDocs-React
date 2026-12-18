# Comparaison des courbes d’expérience — phase 13.3.1

Les trajectoires d’expérience viennent du **vrai moteur** (`npm run progression:simuler`, 8 profils, anti-fractionnement actif) ; chaque courbe est ensuite appliquée à ces trajectoires (le moteur ne dépend de la courbe que par les trophées de niveau, effet marginal). Objectifs : très actif niveau 100 en 12 à 18 mois, régulier en 2 à 3 ans, occasionnel qui progresse de façon satisfaisante.

## Les quatre courbes

| Courbe | Niveau 10 | Niveau 25 | Niveau 50 | Niveau 75 | Niveau 100 |
|---|---|---|---|---|---|
| Actuelle (13.3) 12·(n−1)^1,75 | 560 | 3125 | 10890 | 22405 | 37285 |
| A — 5,3·(n−1)^1,75 (RETENUE) | 250 | 1380 | 4810 | 9895 | 16470 |
| B — 16,7·(n−1)^1,5 | 450 | 1965 | 5730 | 10630 | 16450 |
| C — 1,68·(n−1)^2 | 135 | 970 | 4035 | 9200 | 16465 |

## Actuelle (13.3) 12·(n−1)^1,75

| Profil | 7 j | 30 j | 90 j | 365 j | 730 j | Niveau 100 |
|---|---|---|---|---|---|---|
| Occasionnel | 1 | 6 | 10 | 25 | 36 | ≈ 232 mois (extrapolé) |
| Régulier | 6 | 14 | 26 | 45 | 58 | ≈ 75 mois (extrapolé) |
| Très actif | 11 | 25 | 36 | 57 | 76 | ≈ 44 mois (extrapolé) |
| Spécialiste opérations | 7 | 14 | 23 | 48 | 69 | ≈ 46 mois (extrapolé) |
| Spécialiste contributions | 4 | 9 | 14 | 33 | 45 | ≈ 155 mois (extrapolé) |
| Spécialiste Académie | 13 | 25 | 25 | 25 | 26 | jamais |
| Maximum théorique | 16 | 31 | 38 | 61 | 82 | ≈ 36 mois (extrapolé) |
| Polyvalent | 8 | 20 | 35 | 52 | 68 | ≈ 55 mois (extrapolé) |

## A — 5,3·(n−1)^1,75 (RETENUE)

| Profil | 7 j | 30 j | 90 j | 365 j | 730 j | Niveau 100 |
|---|---|---|---|---|---|---|
| Occasionnel | 1 | 9 | 15 | 40 | 57 | ≈ 93 mois (extrapolé) |
| Régulier | 9 | 23 | 42 | 72 | 93 | ≈ 28 mois (extrapolé) |
| Très actif | 18 | 39 | 58 | 90 | 100 | 15.3 mois |
| Spécialiste opérations | 12 | 22 | 37 | 77 | 100 | 19.8 mois |
| Spécialiste contributions | 6 | 14 | 22 | 52 | 71 | ≈ 59 mois (extrapolé) |
| Spécialiste Académie | 21 | 40 | 40 | 40 | 41 | jamais |
| Maximum théorique | 25 | 49 | 60 | 96 | 100 | 13.0 mois |
| Polyvalent | 13 | 32 | 55 | 83 | 100 | 20.1 mois |

## B — 16,7·(n−1)^1,5

| Profil | 7 j | 30 j | 90 j | 365 j | 730 j | Niveau 100 |
|---|---|---|---|---|---|---|
| Occasionnel | 1 | 6 | 11 | 35 | 52 | ≈ 93 mois (extrapolé) |
| Régulier | 6 | 18 | 36 | 68 | 92 | ≈ 28 mois (extrapolé) |
| Très actif | 13 | 34 | 53 | 89 | 100 | 15.3 mois |
| Spécialiste opérations | 8 | 18 | 31 | 74 | 100 | 19.7 mois |
| Spécialiste contributions | 4 | 10 | 18 | 46 | 67 | ≈ 58 mois (extrapolé) |
| Spécialiste Académie | 16 | 35 | 35 | 35 | 36 | jamais |
| Maximum théorique | 20 | 43 | 55 | 96 | 100 | 13.0 mois |
| Polyvalent | 9 | 27 | 50 | 80 | 100 | 20.0 mois |

## C — 1,68·(n−1)^2

| Profil | 7 j | 30 j | 90 j | 365 j | 730 j | Niveau 100 |
|---|---|---|---|---|---|---|
| Occasionnel | 2 | 12 | 19 | 45 | 61 | ≈ 93 mois (extrapolé) |
| Régulier | 12 | 27 | 46 | 75 | 94 | ≈ 28 mois (extrapolé) |
| Très actif | 22 | 44 | 62 | 91 | 100 | 15.3 mois |
| Spécialiste opérations | 15 | 27 | 42 | 79 | 100 | 19.7 mois |
| Spécialiste contributions | 8 | 18 | 27 | 56 | 74 | ≈ 59 mois (extrapolé) |
| Spécialiste Académie | 25 | 45 | 45 | 45 | 46 | jamais |
| Maximum théorique | 30 | 53 | 64 | 97 | 100 | 13.0 mois |
| Polyvalent | 17 | 37 | 60 | 85 | 100 | 20.1 mois |

## Décision

**Courbe A retenue** : même forme que l’originale (le rythme « ressenti » ne change pas), niveau 100 à 16 470 points.
- Très actif : niveau 100 en ≈ 15 mois ✔ (12–18) · régulier ≈ 28 mois ✔ (24–36) · occasionnel : niveau ≈ 40 après un an, ≈ 57 après deux ans (progression régulière, sans viser le maximum).
- B (exposant 1,5) rend les premiers niveaux plus chers et donne un début moins gratifiant ; C (exposant 2) fait monter très vite au début (niveau 18 à 30 en une semaine) puis ralentit fortement : le niveau perd son sens d’engagement au début. A est le meilleur compromis.
- **Aucun niveau acquis ne baisse** : A est strictement moins chère que la courbe d’origine pour chaque niveau (test `phase1324`). L’expérience du registre n’est jamais réécrite ; seul le calcul du niveau change. Les notifications de montée de niveau sont comparées au niveau « avant » recalculé avec la même courbe : le recalibrage n’envoie aucune notification parasite. Les membres dont le niveau vu est plus bas verront une célébration « du niveau X au niveau Y » à leur prochaine visite (comportement voulu).
- Les trophées/titres de niveau se débloquent plus tôt pour la même expérience (conséquence assumée) ; aucun trophée déjà obtenu n’est retiré.

## Anti-fractionnement des contributions

Avant : N petites contributions le même jour rapportaient jusqu’à 4 fois plus qu’une seule (plafond hebdomadaire 40 points, rendement décroissant dès la 3ᵉ). Après : **au plus une contribution par membre et par jour du clan** (Europe/Paris) compte pour l’expérience, les trophées, les défis et l’objectif collectif « contributions » ; le moteur ne lit toujours aucun montant. Fractionner sur plusieurs jours reste de l’activité réelle et reste plafonné (40 points par semaine, soit au plus 7 % de l’expérience hebdomadaire maximale d’un membre très actif). Test : 1 versement = 25 versements le même jour.

## Prestige facultatif après le niveau 100 (étude, non implémenté)

Piste recommandée : « Étoiles de prestige » purement cosmétiques, une étoile par tranche de 3 000 points au-delà du niveau 100, affichée à côté du niveau et dans la vitrine ; **aucun reset**, aucun trophée ni niveau effacé, aucun avantage fonctionnel. Alternative écartée : prestige avec remise à zéro du niveau (efface des acquis, complexifie les classements et les notifications). Décision : reporter ; la courbe actuelle laisse déjà de la marge (le maximum théorique atteint le niveau 100 en 13 mois) et un prestige n’a de sens qu’avec du contenu supplémentaire. Aucun changement de schéma n’est nécessaire pour l’ajouter plus tard (calcul à partir de l’expérience totale).
