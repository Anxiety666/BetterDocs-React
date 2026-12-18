# Performance de la synchronisation de progression — phase 13.3.1

Mesures **indicatives de la machine de travail** (PostgreSQL local, vrai moteur, membres FICTIFS : 3 contributions, 5 à 6 présences, 1 à 3 modules d’Académie chacun) ; elles ne représentent pas Railway. Régénération : `npm run progression:perf` (base « test »).

| Membres | Synchronisation à froid (passes de 150 membres au plus) | Coût moyen | Passe suivante (rien à faire) | Classement | Vue d’ensemble d’un membre | Vue du clan | Événements d’XP |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 45 | 1 (3923 ms) | 87 ms / membre | 1206 ms | 5 ms | 61 ms | 13 ms | 1560 |
| 100 | 1 (6831 ms) | 68 ms / membre | 2561 ms | 2 ms | 32 ms | 13 ms | 3461 |
| 250 | 2 (9493 ms + 8330 ms) | 71 ms / membre | 3604 ms | 2 ms | 30 ms | 14 ms | 8661 |

Lecture : la synchronisation globale traite 150 membres au plus par passage (les plus anciennement synchronisés d’abord) et s’arrête après son budget de temps (20 s par défaut, 8 s depuis le site) ; le reste est repris au passage suivant, toutes les 5 minutes au plus. Un passage où rien n’a changé coûte encore ≈ 24 à 27 ms par membre (relecture et comparaison de l’état désiré), soit ≈ 3,6 s pour une passe de 150 membres ; à froid, 250 membres demandent deux passages de 8 à 10 s, donc ≈ 10 minutes de rattrapage au rythme d’un passage toutes les 5 minutes au plus. Au-delà de quelques centaines de membres, un service de synchronisation dédié serait à étudier (non fait : aucun coût supplémentaire). Les lectures (classement, vue d’ensemble, vue du clan) ne synchronisent jamais tout le clan.
