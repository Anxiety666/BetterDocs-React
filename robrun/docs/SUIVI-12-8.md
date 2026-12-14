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

## Lot parcours navigateur (objectif 8 / objectif 1) — état

- Base de démonstration isolée `robrun_ui127_test` : droits de lecture accordés par SQL **sur cette base de test uniquement** (wiki.view, intel.view, events.*, admin.access pour l'Officier…) ; aucune migration, aucun droit accordé dans le code.
- Script `test-support/capture-phase128.cjs` : 7 profils × ordinateur 1440×900, iPhone SE, Pixel 7 ; relève aussi le débordement horizontal (aucun détecté sur les 105 vues).
- Captures « avant » : `docs/captures-phase-12-8/avant/` ; « après » (pages modifiées) : `docs/captures-phase-12-8/apres/`. Toutes examinées à l'œil (Read), pas seulement générées.
- Défauts constatés puis corrigés : (1) ZOBIUM INTELLIGENCE sur téléphone défilait automatiquement au bas de page à l'ouverture et cachait le titre → défilement seulement après un premier échange ; suggestions limitées à 4 sur petit écran ; (2) Académie : bloc « Objectif, méthode et suite » trop haut une fois replié → ligne unique avec indicateur « + ».
- Refus attendus vérifiés visuellement : Officier sans `automation.view` → 403 sur `/admin/automatisation` ; Capitaine sans `reminders.manage` → 403 sur `/admin/rappels`. Limite : le profil « admin » (rôle 710…004) reste refusé sur `/admin/rappels` malgré l'ajout SQL de `reminders.manage` (droit sensible, revérification directe auprès du faux Discord) ; non investigué, parcours « administrateur principal » couvert par le profil `proprio`.
- Reste à faire : parcours complets cliquables (formulaires), reprise après correction pour les 7 profils, audit 66 pages.
