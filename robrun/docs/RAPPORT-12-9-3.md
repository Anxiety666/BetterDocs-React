# Rapport — phase 12.9.3 (consolidation technique et préparation de la finition premium)

Aucune règle métier, permission, migration ni donnée n'a été modifiée (catalogue = 45). Pas de phase 13, pas de PR. Pas de message Discord réel, de transaction réelle ni de Wipe réel.

## 1. Incident Lighthouse (cause et correctif)

Constat : la mesure « production » semblait bloquée. Diagnostic (CPU, mémoire, processus Chromium) : le processus **n'était pas bloqué par une charge**, il visait le mauvais serveur.

| Cause | Preuve | Correctif |
| --- | --- | --- |
| `lighthouse.mjs` vise par défaut `http://localhost:3000` (développement, arrêté) alors que `next start` écoutait sur 3100 ; `--base` n'était pas passé | `FAILED_DOCUMENT_REQUEST` sur la première page | documenté : toujours `--base=http://localhost:3100` en mode production |
| Une mesure invalide faisait planter tout le script (`toFixed` sur valeur absente) | trace `TypeError` | une mesure invalide est notée dans `failures` (cause, page, format) et on passe à la suivante |
| Aucun délai maximal, aucun enregistrement progressif | un arrêt du conteneur perdait tout | 5 min maximum par page et par format (`--page-timeout`), enregistrement après chaque page (`partial: true`) |
| Cookie `__Host-` refusé par Playwright avec `url` en http | `Invalid cookie fields` | cookie posé par `domain`/`path` |
| Ancien processus resté actif tenant le port de débogage | deux scripts en concurrence | arrêt ciblé du seul PID lancé par cette session |

Conséquence de méthode : plus aucun réveil planifié « d'attente » ; un traitement long est lancé en arrière-plan avec délai, résultats progressifs, et contrôlé ponctuellement.

## 2. Lighthouse en production locale (`next build` + `next start`, **pas Railway**)

Session de membre ordinaire minée en base de démonstration (`tools/lib/prod-session.mjs`, supprimée à la fin). 3 passes, médiane. 16 mesures, **0 échec**.

| Page | Ordinateur (perf / a11y / BP / LCP / CLS) | Téléphone (perf / a11y / BP / LCP / CLS) |
| --- | --- | --- |
| Connexion (sans cache) | 100 / 100 / 100 / 0,54 s / 0 | 100 / 100 / 100 / 1,9 s / 0,004 |
| Accueil | 100 / 100 / 96 / 0,26 s / 0 | 100 / 100 / 96 / 1,4 s / 0 |
| Encyclopédie (armes) | 100 / 100 / 96 / 0,26 s / 0 | 100 / 100 / 96 / 1,0 s / 0 |
| Fiche guide | 100 / 100 / 96 / 0,22 s / 0 | 100 / 100 / 96 / 0,8 s / 0 |
| ACADEMY | 100 / 100 / 96 / 0,22 s / 0 | 100 / 100 / 96 / 0,8 s / 0 |
| INTELLIGENCE | 100 / 100 / 96 / 0,22 s / 0 | 100 / 100 / 96 / 0,8 s / 0 |
| STRATEGY | 100 / 100 / 96 / 0,34 s / 0 | 100 / 100 / 96 / 1,1 s / 0 |
| Classement | 100 / 100 / 96 / 0,22 s / 0 | 100 / 100 / 100 / 0,7 s / 0 |

Lecture : le CLS du classement (0,2 à 0,3 en développement) est **nul en production** : c'était un artefact du mode développement, pas un défaut à corriger. Le poids JS de la page de connexion est de 114 Ko. Limites : le cache est conservé entre passes sur les pages connectées (poids JS sous-estimé), les pages sensibles/administration ne sont pas mesurables avec une session ordinaire, et la mesure sur Railway reste à faire.

## 3. Accessibilité manuelle

`tools/a11y-manual.mjs` : **10/10** (40 tabulations sans perte de focus, lien d'évitement, Ctrl+K dialogue natif, Échap et retour du focus, menu mobile, reflow 320 px, zoom 200 %, cibles tactiles ≥ 44 px). Corrigés : piège de focus et retour du focus du menu mobile, règle globale `pointer: coarse` pour `.btn`/`.input`, pieds de page, résumés, interrupteurs. **axe-core (WCAG 2.1 AA, final) : 93 mesures (31 pages × ordinateur, iPhone SE, Pixel 7), 0 violation, 0 échec** (`tools/reports/a11y-axe-final*.json`) ; les éléments « à vérifier » (contraste sur dégradés et images) ne sont pas calculables par l'outil et ont été relus visuellement. Aucune règle axe désactivée. Le script d'audit a aussi été rendu résistant (une page lente est notée comme échec, l'audit continue).

## 4. Sécurité et RGPD

- Revue indépendante (agent en lecture seule) : 0 faille confirmée, 3 points potentiels traités ou documentés.
- RGPD : export et simulation écrivent le journal **avant** de lire les données ; export/simulation administrateur exigent une vérification de rôle en direct (`fresh`), test ajouté (rôle retiré côté Discord = 403 immédiat, une seule ligne de journal).
- Semgrep : 13 constats, tous des faux positifs dans `test-support/` (aucun dans le code livré). `check-guards` : 149 handlers, 0 sans garde.
- Dépendances : `npm audit --omit=dev` = 0 ; outils (`tools/`) = 3 modérées (svgo → css-select → css-what, outil de développement) : correctif forcé écarté (il rétrograderait svgo).

## 5. Tests, build, qualité

Prettier, ESLint, TypeScript : propres. Suite complète : **1708 tests réussis** (4 échecs initiaux de `phase81-corrections` causés par une base de test périmée dont un déclencheur avait un autre nom que la migration validée ; base recréée, 26/26). `next build` de production : réussi.

## 6. Régression visuelle

51 références, 25 écarts, tous relus avant acceptation : illustrations (connexion, STRATEGY), cibles tactiles 44 px sur téléphone, données de démonstration datées (opération passée). Références mises à jour explicitement (`visual:update`).

## 7. Atelier d'aperçu d'El Zobbot

134 messages construits avec les vrais constructeurs, rendu hors ligne imitant le thème sombre de Discord, 18 captures : `docs/ATELIER-APERCU-ELZOBBOT.md`, `docs/captures-zobbot/`. Les différences avec le vrai Discord sont listées ; aucune validation sur un vrai Discord.

## 8. Illustrations et budget

Trois illustrations raster retenues (FLUX.2 Pro et Seedream 5.0 Pro), originaux et alternatives conservés, direction artistique de 13 univers et 6 embeds (`docs/DIRECTION-ARTISTIQUE-UNIVERS.md`), atelier permanent (`plan`, `add`, `compare`, `rate`, `pick --replace`, `provenance`). **Dépense : 0,43 pollen sur 1,0.** Aucune génération depuis la validation demandée ; l'image d'accueil sur téléphone a été rendue plus lisible (voile vertical) sans nouvelle génération.

## 9. Limites

Pas de validation avec un vrai Discord ; mesure Railway non faite ; licences des modèles « à confirmer » ; pages d'administration non mesurées en production.
