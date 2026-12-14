# Suivi phase 12.8 — poursuite obligatoire

Mis à jour après chaque lot. États : ✅ réalisé · 🟡 partiel · ⬜ à faire · ⛔ bloqué.

| # | Objectif | État | Modifications concrètes | Fichiers | Preuves / tests | Blocages |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Packs de droits recommandés | ✅ | 3 packs non sensibles, conséquences, confirmation par rôle | `core/src/permissions/recommended.ts`, `web/src/components/recommended-packs.tsx` | `phase128-recommended-packs` (3) | — |
| 0b | Menu par univers | ✅ | 8 groupes (clan, finances, opérations, intelligence, academy, aide, admin) | `web/src/lib/routes.ts` | `phase104-navigation` | — |
| 0c | Indicateur de préparation automatisations | ✅ | 5 états sur les cartes | `web/src/lib/automation-readiness.ts` | `phase128-readiness` (3) | — |
| 0d | Recette Discord réelle | ✅ | 18 tests | `docs/RECETTE-DISCORD-REEL.md` | — | validation réelle = utilisateur |
| 1 | Direction artistique (Unslop) | ⬜ | | | | |
| 2 | Messages Discord (refonte effective) | ⬜ | | | | |
| 3 | 26 automatisations clés en main, seuils | ⬜ | audit automatisé fait (105 tests) | `core/test/phase128-automation-audit.test.ts` | | |
| 4 | Administration simplifiée (essentiel/avancé) | ⬜ | | | | |
| 5 | ZOBIUM ACADEMY pédagogique | ⬜ | | | | |
| 6 | ZOBIUM INTELLIGENCE | 🟡 | jeu indépendant `HELD_OUT_7` (52 cas) écrit AVANT correction | `core/benchmark/assistant-cases.ts` | premier passage : voir `docs/BENCHMARK-VALIDATION-7.md` | |
| 7 | Fiabilité des interactions Discord | ⬜ | | | | |
| 8 | Sept parcours (ordinateur + téléphone, captures examinées) | ⬜ | | | | |
| 9 | Validation technique complète | ⬜ | | | | |

## Journal des lots
- Lot A (12.8 début) : packs, indicateur, menu, recette, audit automatisations.
- Lot B : jeu de validation n° 7 écrit avant toute correction du moteur.
