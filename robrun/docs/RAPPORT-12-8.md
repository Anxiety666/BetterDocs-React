# Rapport phase 12.8 — Finition et préparation à la mise en service

État **honnête** par priorité. Légende : terminé / partiel / non réalisé. Rien n'est validé avec un vrai Discord (voir `docs/RECETTE-DISCORD-REEL.md`). Suivi détaillé : `docs/SUIVI-12-8.md`. Ce rapport remplace les versions antérieures (qui annonçaient « non réalisé » pour des points désormais faits).

| Priorité | État | Ce qui est fait | Limites |
| --- | --- | --- | --- |
| P1 Sécurité et fiabilité | **terminé (revue statique + tests)** | Revue indépendante (`security-reviewer`) puis vérification de chaque constat dans le code avant correction : @everyone/id du serveur via `roleIds` (refus 422 à l'écriture + filtre à l'envoi), `$&` dans les rappels, notifications financières terminées dans une transaction, doublon de départ (seul `P2002`), annonce de Wipe réservée au serveur du clan, double clic de partage, identifiant de session de l'assistant aléatoire, caractères bidi et liens masqués neutralisés. 4 tests de sécurité + test du double clic. | Non corrigés (faible impact, documentés) : plafond quotidien des rappels automatiques non verrouillé, titres d'opérations restreintes dans le rappel d'inscription (cas limite), `submitFeedback` non atomique, charge de requêtes du moteur. Comportements Discord réels non vérifiés. |
| P2 Connaissances en production | **terminé** | `knowledgeReport` / `explainSearch` (lecture seule) ; `npm run wiki:diagnostic -- --rapport [--question "…"] [--json]` : nombre de fiches/passages, catégories, types manquants, fiabilité, sources, derniers imports et erreurs, LIVE, Academy, journal des questions sans réponse, verdict en français. Procédure Railway dans la recette. Base de démonstration chargée (664 fiches, 2150 passages, 18 modules). | Pas d'accès à la base Railway réelle : la procédure est à lancer par l'utilisateur. |
| P3 Automatisations clés en main | **partiel** | Test de bout en bout des 26 sur base de test (configuration minimale → écriture 200, test fictif, exécution, aucun `@everyone`, limites Discord, pas de variable non résolue) ; modèles jamais activés ni écrasants ; recherche « technique » corrigée (catégorie, accents, mots multiples) ; exemple de message sans fausse mention. | Vue « essentiel / avancé » des 26 cartes non remaniée en 12.8 ; revue individuelle documentée par le test, pas par une grille page à page. |
| P4 Ergonomie | **partiel** | Bannière d'erreur dans le formulaire d'opération (les messages étaient cachés derrière la boîte de dialogue) + ouverture des réglages avancés concernés ; compositeur de l'assistant réduit sur téléphone ; boutons grisés expliqués (contributions, assistant, confidentialité) ; état vide du tableau de bord. | Revue visuelle Unslop non refaite en 12.8 ; audit des 66 pages non relancé après ces modifications. |
| P5 Finition d'El Zobbot | **partiel** | Réponses « pas de réponse » / précision / à vérifier de l'assistant et vues serveurs, wipe estimé, joueurs, actualités passées sur `callout`, `nextStep`, `problemBlock`. Test de commandes mis à jour (libellé voulu). | `/aide`, MP et alertes déjà au bon niveau (12.6/12.8) non retouchés ; aperçus Discord générés non refaits. |
| P6 Intelligence | **partiel** | Nouveau jeu inédit `HELD_OUT_8` (24 cas) écrit avant mesure : **premier passage 91,7 % (22/24)**, publié avec ses échecs dans `docs/BENCHMARK-VALIDATION-8.md` ; jeu n° 7 conservé à 71,2 %. Expérience « garde de couverture du sujet » **mesurée puis retirée** (95,3 % → 92,9 %). Inventaire des lacunes (moteur / données). | Aucune amélioration du moteur conservée en 12.8 : y20/y21, suites (x33, x35, v91) et comparaisons (v26, w11, v35) restent en échec. Le 95,3 % global n'est pas une mesure de généralisation. |
| P7 Validation des interfaces | **non réalisé en fin de phase** | Captures desktop/téléphone des 7 profils faites avant les dernières corrections (voir `SUIVI-12-8.md`). | Parcours complets et audit 66 pages à rejouer après les corrections de P4. |
| P8 Documentation | **terminé** | Ce rapport, `SUIVI-12-8.md`, `CLAUDE.md`, recette réécrite en liste ordonnée (Railway, Discord, 26 automatisations, interdits). | — |

## Résultat de la validation
Voir la section finale ci-dessous, complétée après exécution.

### Résultat (dernier commit de code)
- Format, lint, typecheck : propres. Tests propriétaire : 112 fichiers, **1702 verts** (1 ignoré). Tests web + bot sous les rôles restreints `robrun_app` / `robrun_bot` : 73 fichiers, **1086 verts**. Build OK. `npm audit --omit=dev` : 0 vulnérabilité.
- Revue de sécurité : une revue indépendante en lecture seule (`security-reviewer`) en cours de phase, constats vérifiés puis corrigés ; pas de seconde passe après les derniers changements (ergonomie/embeds, sans écriture de droits).
- Docker / CI GitHub : voir l'état du dernier commit (job `docker` exécuté par la CI, jamais en local).
- Non fait : validation avec un vrai Discord, parcours navigateur et audit 66 pages rejoués après les dernières corrections.


## Dernier chantier (commits après e887906)
| Objectif | État | Détail |
| --- | --- | --- |
| 1. Automatisations : vue essentielle | **terminé** | Chaque carte affiche objectif, état, salon, **rôle notifié**, **fréquence et horaire**, **message** (préconfiguré ou titre), **réglages indispensables**, dernière/prochaine exécution et actions ; le reste reste dans « Configurer » (Simple / Avancé). Aucune configuration existante modifiée. |
| 1b. Plafond quotidien des rappels automatiques | **défaut confirmé et corrigé** | Le plafond AUTO était relu hors verrou : deux instances pouvaient le dépasser. Relu désormais sous le verrou advisory dans `enqueue` ; test de concurrence (`phase111-reminders`). |
| 2. Finition esthétique | **partiel** | Revue sur captures desktop + iPhone SE + Pixel 7 (tableau de bord, automatisations, assistant, encyclopédie, stratégie, finances, admin, menu mobile). Défauts corrigés : cibles tactiles < 44 px sur `/strategie` (69 liens), classement « DPS théorique » non trié. Messages `/wipe` (état vide, annulation) passés sur `callout` + `nextStep`. Pas de nouvelle refonte. |
| 3. ZOBIUM INTELLIGENCE | **partiel** | Un défaut structurel corrigé : suivi par pronom (« celui-là ») sur la fiche d'un braquage/arme/véhicule (x33). Banc complet 95,3 % (451/473), **aucune régression**. **Jeu indépendant n° 9 (100 questions)**, corrections figées avant : 84 % acceptables (69 correctes, 10 partielles, 6 incorrectes, 4 clarifications pertinentes, 11 refus justifiés), publié avec ses échecs (`docs/BENCHMARK-VALIDATION-9.md`). Non corrigé : questions ambiguës (4/8), suivis sans sujet, comparaison Mk2/Mk3. |
| 4. Interfaces | **terminé (base de démonstration)** | Script `test-support/journeys-phase128.cjs` : 53 vérifications sur 3 appareils (recherche « technique », cartes, assistant avec sources, recherche encyclopédie, état vide, erreur de formulaire d'opération, menu téléphone, pages principales) : 53/53. Audit des 66 pages : 0 débordement, 0 défaut sauf les 69 cibles `/strategie` (corrigées). Captures dans `docs/captures-phase-12-8/final/`. |
| 5. Recette personnelle | **terminé** | `docs/RECETTE-DISCORD-REEL.md` : étapes Railway, fiche des 26 automatisations (cases à cocher), tableau « symptôme → où regarder → quoi transmettre », liste des actions sans risque. |
| 6. Validation | voir ci-dessous | |

### Résultat de la validation finale
- Format, lint, typecheck propres ; build OK ; `npm audit --omit=dev` : 0 vulnérabilité.
- Suite complète sous les rôles restreints `robrun_app` / `robrun_bot` : **1704 tests verts**. Un lancement avait montré 4 échecs de `railway-config.test.ts` causés uniquement par des variables `POSTGRES_*` que j'avais exportées dans mon shell pour initialiser les rôles (le test contrôle ces variables) : relancé sans elles, 17/17.
- Revue `security-reviewer` ciblée (rappels, suivi par pronom, essentiels des cartes) : 0 faille ; 2 risques mineurs traités (audit `requested` conservé avec le nombre demandé, pronoms « la/ci » retirés).
- Services de démonstration arrêtés par PID.

### Défauts bloquants / améliorations facultatives
- **Bloquants pour une mise en service progressive : aucun connu.** Restent à vérifier sur votre Discord réel : mentions, liens, limites réelles, MP.
- **Facultatifs (après premiers retours)** : questions ambiguës et suivis sans sujet de l'assistant (jeu n° 9), comparaison d'armes Mk2/Mk3, réponse surdimensionnée sur un sujet absent (« hélicoptère à quatre rotors »), cinq familles de messages Discord seulement partiellement retravaillées (MP, alertes secondaires), revue visuelle Unslop poussée au-delà des défauts concrets.
