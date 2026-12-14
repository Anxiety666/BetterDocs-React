# Suivi phase 12.8 — poursuite obligatoire

Mis à jour après chaque lot. États : ✅ réalisé · 🟡 partiel · ⬜ à faire · ⛔ bloqué.

| # | Objectif | État | Modifications concrètes | Fichiers | Preuves / tests | Blocages |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Packs de droits recommandés | ✅ | 3 packs non sensibles, conséquences, confirmation par rôle | `core/src/permissions/recommended.ts`, `web/src/components/recommended-packs.tsx` | `phase128-recommended-packs` (3) | — |
| 0b | Menu par univers | ✅ | 8 groupes (clan, finances, opérations, intelligence, academy, aide, admin) | `web/src/lib/routes.ts` | `phase104-navigation` | — |
| 0c | Indicateur de préparation automatisations | ✅ | 5 états sur les cartes | `web/src/lib/automation-readiness.ts` | `phase128-readiness` (3) | — |
| 0d | Recette Discord réelle | ✅ | 18 tests | `docs/RECETTE-DISCORD-REEL.md` | — | validation réelle = utilisateur |
| 1 | Direction artistique (Unslop) | 🟡 (captures examinées ; revue ciblée non refaite) | | | | |
| 2 | Messages Discord (refonte effective) | 🟡 (assistant, intel) | | | | |
| 3 | 26 automatisations clés en main, seuils | ✅ test de bout en bout `phase128-automation-turnkey` ; vue essentiel/avancé non remaniée | audit automatisé fait (105 tests) | `core/test/phase128-automation-audit.test.ts` | | |
| 4 | Administration simplifiée (essentiel/avancé) | 🟡 rappels + opérations | | | | |
| 5 | ZOBIUM ACADEMY pédagogique | ✅ 3 niveaux (12.7), 18 modules chargés en démo | | | | |
| 6 | ZOBIUM INTELLIGENCE | 🟡 jeu n° 8 : 91,7 % au premier passage (`BENCHMARK-VALIDATION-8.md`) | jeu indépendant `HELD_OUT_7` (52 cas) écrit AVANT correction | `core/benchmark/assistant-cases.ts` | premier passage : voir `docs/BENCHMARK-VALIDATION-7.md` | |
| 7 | Fiabilité des interactions Discord | ✅ revue de sécurité + corrections (voir `RAPPORT-12-8.md`) | | | | |
| 8 | Sept parcours (ordinateur + téléphone, captures examinées) | 🟡 à rejouer après corrections | | | | |
| 9 | Validation technique complète | 🟡 voir `RAPPORT-12-8.md` (résultat) | | | | |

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

## Lot « dernière ligne droite » — état (commit suivant 4005fc7)

| Objectif | État | Modifications concrètes | Preuves / tests | Limites |
| --- | --- | --- | --- | --- |
| 1. Refonte esthétique du bot | 🟡 partiel, avancé | Composants réutilisables `design.ts` (`callout`, `meter`, `nextStep`, `problemBlock`, `inlineStats`) ; erreurs « problème / que faire » ; confirmations avec pas suivant ; bilan du clan avec jauge de joueurs et verdict en encart ; classement avec médailles ; notifications financières avec phrase de synthèse (📥 ajoutés / 📤 retirés / ✏️ corrigé / ↩️ annulé) ; opérations et départs : jauge de places + réponses ✅ ❔ ❌ ; alertes techniques avec « Que faire » par type d'incident ; MP de rappel reformulé (ce que le membre y trouve, comment faire, comment ne plus en recevoir) | Aperçus rendus dans un gabarit Discord et examinés : `docs/captures-phase-12-8/apercu-discord-*.png` (erreurs + 26 automatisations) ; tests mis à jour (formats pinés : « Présents **n** », MP de rappel, extraction du classement) sans toucher aux assertions fonctionnelles ; suite complète 109 fichiers verte | Les aperçus sont un gabarit HTML fidèle aux capacités Discord, pas une capture d'un vrai Discord ; familles non retravaillées en profondeur : /aide, embeds encyclopédie, stratégie, assistant |
| 2. Automatisations / administration | 🟡 partiel | Page Rappels : vue simple (envoi automatique) + section avancée repliable avec valeur recommandée et conséquence de chaque réglage ; formulaire d'opération : réglages avancés repliés (organisateur, places, visibilité, rappels) avec valeurs recommandées ; cartes d'automatisation : bascule Simple/Avancé déjà en place (12.7), profils de seuils (12.8) | Captures examinées ; typecheck, lint | Le détail carte par carte des 26 automatisations (vue simple limitée aux 9 éléments demandés) n'a pas été refait ; formulaires non rejoués en navigateur après modification |
| 3. Permissions `/admin/rappels` | ✅ diagnostiqué, pas de défaut | Cause : erreur de ma préparation de la base de démo — le profil « admin » (Vipère) porte le rôle `710…001` (Chef de bande) et non `710…004` (Lieutenant) auquel j'avais ajouté les droits par SQL. Gardes correctes : `admin.access` + `reminders.manage` + `members.view` | Après octroi SQL (base de test uniquement) au bon rôle, la page s'affiche (capture `pc-admin-rappels-corrige.png`) ; refus avant octroi = comportement attendu | Aucune modification de code ni de garde ; test de non-régression existant (`phase111-reminders`) couvre déjà « sans `members.view` → refus » |
| 4. ZOBIUM INTELLIGENCE | 🟡 partiel | Guardes : code/combinaison d'un coffre → non publié ; sujets hors jeu (nourriture, football…) → hors périmètre ; argot « ce qui protège des balles » → gilet | Benchmark global 95,3 % (428/449) contre 94,7 % ; jeu n° 7 : premier passage 71,2 % conservé séparément ; 21 échecs restants listés par familles dans `docs/BENCHMARK-VALIDATION-7.md` ; tests `phase128-assistant-families` | x35, v91 NON corrigés ; essai de synonymes FR/EN sans gain, retiré |
| 6. Fiabilité des interactions Discord | 🟡 partiel | Bouton d'annonce du départ : toute erreur après l'accusé de réception est désormais expliquée (avant : exception non rattrapée, bouton « en cours » sans réponse) ; boutons d'opération, d'aide et de l'assistant : erreur expliquée par `explainDiscordError` | Test de non-régression `phase124-wipe-announce` (erreur après `deferUpdate` → message « Discord est indisponible », rien publié) | Autres gestionnaires (stratégie, renseignements) non audités ligne à ligne |
| 7. Validation visuelle | 🟡 partiel | 105 vues capturées, ~25 examinées | voir lot précédent | parcours complets à refaire après corrections, audit 66 pages non relancé |

## Vérifications navigateur complémentaires

- Assistant sur téléphone (iPhone SE, profil membre) : la réponse s'affiche ; sur la base de démonstration (encyclopédie non chargée) elle explique clairement « Encyclopédie en cours d'initialisation » et la marche à suivre — état vide voulu, pas un défaut. Limite : une réponse sourcée n'a pas été capturée sur cette base.
- Formulaires rejoués en navigateur : opération (réglages avancés repliés, puis ouverts), rappels (modification d'un délai active « Enregistrer les réglages », « Tout sélectionner » plafonné à 25) ; Académie (bloc repliable). Filtre « Actives » = 0 carte car rien n'est activé sur la base de démonstration ; la recherche « technique » renvoyant 0 carte n'a pas été élucidée (à vérifier).
- Correction : la ligne « profil admin refusé sur /admin/rappels non investigué » du lot précédent est obsolète — cause trouvée (mauvais identifiant de rôle dans mes droits de démonstration, voir objectif 3).
- Captures `apres-final/` : 99 vues sans débordement horizontal.

## Lot finalisation ciblée (commits 197ad39 → HELD_OUT_8)
- Revue de sécurité et correctifs, rapport de santé des connaissances, recherche d'automatisations, test des 26 automatisations, ergonomie (formulaires, mobile, boutons grisés, états vides), embeds assistant/intel, recette réécrite, jeu inédit n° 8, garde de couverture mesurée et retirée. Détail et limites : `docs/RAPPORT-12-8.md`.

## Dernier chantier (après e887906)
Voir `docs/RAPPORT-12-8.md` § « Dernier chantier » : cartes d'automatisation en vue essentielle, plafond des rappels automatiques sous verrou, parcours navigateur 53/53 sur 3 appareils, audit 66 pages, jeu indépendant n° 9 (84 %), recette personnelle.
