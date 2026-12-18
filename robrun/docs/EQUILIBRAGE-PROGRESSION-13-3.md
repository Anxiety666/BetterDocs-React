# Équilibrage de la progression — simulation (phase 13.3)

Généré par `scripts/progression-simulate.ts` : le **vrai moteur** tourne sur des profils synthétiques (aucune donnée réelle).
Catalogue d’Académie : 18 modules. Niveau 100 = 37285 points d’expérience.

## Niveau atteint
| Profil | 7 j | 30 j | 90 j | 365 j |
|---|---|---|---|---|
| Occasionnel | niv. 1 (0 pts, 0 trophées) | niv. 6 (225 pts, 5 trophées) | niv. 9 (545 pts, 7 trophées) | niv. 25 (3345 pts, 19 trophées) |
| Régulier | niv. 6 (225 pts, 5 trophées) | niv. 14 (1205 pts, 10 trophées) | niv. 26 (3535 pts, 18 trophées) | niv. 45 (9120 pts, 28 trophées) |
| Très actif | niv. 11 (780 pts, 9 trophées) | niv. 25 (3180 pts, 19 trophées) | niv. 36 (6240 pts, 27 trophées) | niv. 57 (13850 pts, 34 trophées) |
| Spécialiste opérations | niv. 7 (330 pts, 4 trophées) | niv. 14 (1175 pts, 9 trophées) | niv. 23 (2780 pts, 13 trophées) | niv. 48 (10320 pts, 19 trophées) |
| Spécialiste contributions | niv. 4 (110 pts, 3 trophées) | niv. 10 (600 pts, 9 trophées) | niv. 16 (1425 pts, 12 trophées) | niv. 32 (5105 pts, 20 trophées) |
| Spécialiste Académie | niv. 13 (1005 pts, 9 trophées) | niv. 25 (3310 pts, 16 trophées) | niv. 25 (3310 pts, 16 trophées) | niv. 25 (3310 pts, 16 trophées) |
| Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.) | niv. 16 (1415 pts, 13 trophées) | niv. 31 (4795 pts, 26 trophées) | niv. 38 (6920 pts, 30 trophées) | niv. 61 (15565 pts, 34 trophées) |
| Polyvalent | niv. 8 (405 pts, 6 trophées) | niv. 20 (2170 pts, 15 trophées) | niv. 35 (5770 pts, 26 trophées) | niv. 52 (11915 pts, 34 trophées) |

## Rythme de croisière et durée estimée jusqu’au niveau 100
| Profil | Points par an (dernier trimestre extrapolé) | Niveau 100 |
|---|---|---|
| Occasionnel | 2707 | ≈ 13.5 ans |
| Régulier | 6478 | ≈ 5.3 ans |
| Très actif | 9586 | ≈ 3.4 ans |
| Spécialiste opérations | 9847 | ≈ 3.7 ans |
| Spécialiste contributions | 5615 | ≈ 6.7 ans |
| Spécialiste Académie | 0 | jamais (Académie épuisée, activité nulle) |
| Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.) | 11411 | ≈ 2.9 ans |
| Polyvalent | 10308 | ≈ 3.5 ans |

## Part de l’expérience venant des contributions (365 jours)
| Profil | Points issus des contributions | Part du total |
|---|---|---|
| Occasionnel | 130 | 4 % |
| Régulier | 1040 | 11 % |
| Très actif | 1825 | 13 % |
| Spécialiste opérations | 520 | 5 % |
| Spécialiste contributions | 2100 | 41 % |
| Spécialiste Académie | 0 | 0 % |
| Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.) | 2100 | 13 % |
| Polyvalent | 1300 | 11 % |

Les montants sont identiques (1000) pour tous : le moteur ne lit **jamais** un montant, seulement le nombre de contributions (plafond hebdomadaire et rendement décroissant).
