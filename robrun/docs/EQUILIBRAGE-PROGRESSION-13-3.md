# Équilibrage de la progression — simulation (phases 13.3 et 13.3.1)

Généré par `scripts/progression-simulate.ts` : le **vrai moteur** tourne sur des profils synthétiques (aucune donnée réelle).
Catalogue d’Académie : 18 modules. Niveau 100 = 16470 points d’expérience.

## Niveau atteint
| Profil | 7 j | 30 j | 90 j | 180 j | 365 j | 548 j | 730 j |
|---|---|---|---|---|---|---|---|
| Occasionnel | niv. 1 (0 pts, 0 trophées) | niv. 9 (225 pts, 5 trophées) | niv. 15 (570 pts, 8 trophées) | niv. 28 (1730 pts, 14 trophées) | niv. 40 (3345 pts, 19 trophées) | niv. 52 (5315 pts, 27 trophées) | niv. 57 (6210 pts, 29 trophées) |
| Régulier | niv. 9 (225 pts, 5 trophées) | niv. 23 (1205 pts, 10 trophées) | niv. 42 (3535 pts, 18 trophées) | niv. 58 (6280 pts, 25 trophées) | niv. 72 (9220 pts, 29 trophées) | niv. 83 (11885 pts, 33 trophées) | niv. 93 (14565 pts, 35 trophées) |
| Très actif | niv. 18 (780 pts, 9 trophées) | niv. 39 (3180 pts, 19 trophées) | niv. 58 (6340 pts, 28 trophées) | niv. 70 (8775 pts, 31 trophées) | niv. 90 (13850 pts, 34 trophées) | niv. 100 (18575 pts, 39 trophées) | niv. 100 (22955 pts, 40 trophées) |
| Spécialiste opérations | niv. 12 (355 pts, 5 trophées) | niv. 22 (1175 pts, 9 trophées) | niv. 37 (2830 pts, 14 trophées) | niv. 54 (5535 pts, 18 trophées) | niv. 77 (10420 pts, 20 trophées) | niv. 95 (15115 pts, 25 trophées) | niv. 100 (19815 pts, 27 trophées) |
| Spécialiste contributions | niv. 6 (95 pts, 3 trophées) | niv. 14 (485 pts, 8 trophées) | niv. 22 (1175 pts, 11 trophées) | niv. 36 (2725 pts, 17 trophées) | niv. 52 (5195 pts, 21 trophées) | niv. 65 (7730 pts, 28 trophées) | niv. 71 (9020 pts, 29 trophées) |
| Spécialiste Académie | niv. 21 (1005 pts, 9 trophées) | niv. 40 (3310 pts, 16 trophées) | niv. 40 (3310 pts, 16 trophées) | niv. 40 (3310 pts, 16 trophées) | niv. 40 (3310 pts, 16 trophées) | niv. 41 (3395 pts, 19 trophées) | niv. 41 (3495 pts, 20 trophées) |
| Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.) | niv. 25 (1440 pts, 13 trophées) | niv. 49 (4680 pts, 25 trophées) | niv. 60 (6770 pts, 30 trophées) | niv. 75 (9960 pts, 33 trophées) | niv. 96 (15555 pts, 34 trophées) | niv. 100 (21190 pts, 39 trophées) | niv. 100 (26420 pts, 40 trophées) |
| Polyvalent | niv. 13 (430 pts, 7 trophées) | niv. 32 (2220 pts, 16 trophées) | niv. 55 (5870 pts, 27 trophées) | niv. 65 (7790 pts, 30 trophées) | niv. 83 (11915 pts, 34 trophées) | niv. 95 (15240 pts, 37 trophées) | niv. 100 (18830 pts, 39 trophées) |

## Rythme de croisière et durée estimée jusqu’au niveau 100
| Profil | Points par an (dernier semestre extrapolé) | Niveau 100 |
|---|---|---|
| Occasionnel | 1795 | ≈ 93 mois (extrapolé) |
| Régulier | 5375 | ≈ 28 mois (extrapolé) |
| Très actif | 8784 | ≈ 15.3 mois |
| Spécialiste opérations | 9426 | ≈ 19.7 mois |
| Spécialiste contributions | 2587 | ≈ 59 mois (extrapolé) |
| Spécialiste Académie | 201 | ≈ 800 mois (extrapolé) |
| Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.) | 10489 | ≈ 13.0 mois |
| Polyvalent | 7200 | ≈ 20.1 mois |

## Part de l’expérience venant des contributions (365 jours)
| Profil | Points issus des contributions | Part du total |
|---|---|---|
| Occasionnel | 130 | 4 % |
| Régulier | 1040 | 11 % |
| Très actif | 1825 | 13 % |
| Spécialiste opérations | 520 | 5 % |
| Spécialiste contributions | 2090 | 40 % |
| Spécialiste Académie | 0 | 0 % |
| Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.) | 2090 | 13 % |
| Polyvalent | 1300 | 11 % |

Les montants sont identiques (1000) pour tous : le moteur ne lit **jamais** un montant, seulement le nombre de contributions (plafond hebdomadaire et rendement décroissant).
