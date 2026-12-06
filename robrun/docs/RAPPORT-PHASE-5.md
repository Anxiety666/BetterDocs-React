# Rapport — Phase 5 : banque et trésorerie du clan ROB RUN

> **À lire en premier — ce qui a été vérifié et ce qui ne l'a pas été.**
>
> | Vérification | Statut |
> | --- | --- |
> | Logique de trésorerie, API, permissions, commandes Discord (113 tests dédiés, **739 au total**) avec PostgreSQL réel, un **faux Discord** et de **fausses interactions** | ✔ exécutée, 739/739 réussis |
> | Tests web (494) avec le **rôle PostgreSQL restreint** `robrun_app` | ✔ exécutée, 494/494 |
> | Tests de mutation (10 gardes désactivées une à une) | ✔ 9 détectées ; 1 mutation **équivalente** (M3, voir §6) |
> | Essai navigateur de la **page Banque** (ordinateur + téléphone), Playwright, faux Discord HTTP, vrai `next dev` | ✔ 22/22 étapes, aucune erreur de console |
> | Essai navigateur de la section « Commandes Discord » de la **phase 4** (manquant jusqu'ici) | ✔ réalisé : 6 étapes sur 6 (voir §8) |
> | `prettier`, `eslint`, `tsc` (core, web, bot), `next build`, `npm audit --omit=dev` (0 vulnérabilité) | ✔ exécutés |
> | **Les commandes `/banque`, `/recette`, `/decaissement` sur un vrai serveur Discord** | ✘ **jamais exécuté** — recette manuelle au §9 |
> | Comparaison avec le **solde réel en jeu** | ✘ **impossible par conception** : le site ne lit pas le jeu |
>
> Le faux Discord reproduit les contrats de l'API utilisés ; il ne prouve **ni** le comportement réel de Discord
> (autocomplétion, boutons, éphémère, limites), **ni** l'affichage réel des embeds. Les essais navigateur utilisent un faux
> Discord HTTP pour l'OAuth2 : aucun vrai compte Discord n'a été utilisé.

## 1. Résumé

Le module de trésorerie centralise la caisse du clan **sans jamais prétendre connaître le solde réel en jeu**. Le solde affiché est
un **calcul du site**, toujours présenté comme tel (« Solde calculé »), accompagné du solde initial **déclaré** par le fondateur.

```
solde = montant déclaré à l'initialisation
      + Σ contributions ACTIVES  (« argent rapporté » +, « argent dépensé » −)
      + Σ opérations collectives ACTIVES (recette +, dépense −, régularisation ±)
        … en ne comptant que ce qui est daté À PARTIR de la date d'initialisation (borne incluse)
```

Le solde est **dérivé à la lecture**, jamais stocké ni copié. Conséquences voulues :

- une contribution corrigée ou annulée met automatiquement le solde à jour, sans rien d'autre à faire ;
- aucun double comptage n'est possible : une transaction individuelle n'existe qu'à **un** endroit (`Contribution`) ;
- les opérations datées **avant** l'initialisation restent visibles dans l'historique mais ne sont **pas comptées**
  (le montant déclaré les contient déjà) ; un avertissement indique combien sont dans ce cas.

## 2. Fonctionnalités (correspondance avec la demande)

| Demande | Réalisation |
| --- | --- |
| 1. Page Banque | `/banque` : solde calculé, solde initial déclaré (date, auteur), recettes, dépenses, régularisations, variation, solde d'ouverture/clôture de la période, évolution du solde, entrées/sorties, répartition des dépenses par catégorie, origine des recettes, historique chronologique paginé, filtres de période (aujourd'hui, semaine, mois, tout, personnalisée, fuseau Europe/Paris) |
| Initialisation | Fondateur : montant réel saisi + date/heure précise, confirmation obligatoire. Ajout seul (la plus récente fait foi, les anciennes restent), idempotente, auditée. Opérations antérieures non comptées |
| 2. Synchronisation | Contributions individuelles **réutilisées telles quelles** (aucune copie) ; `CONTRIBUTION` = entrée, `EXPENSE` (argent donné au joueur depuis la caisse commune) = sortie ; corrections/annulations répercutées |
| 3. Recettes/dépenses collectives | Catégories par défaut (Armes, Munitions, Véhicules, Équipements, Amélioration de la base, Recettes collectives, Autres) + catégories personnalisées (création, renommage, désactivation ; doublons refusés) ; chaque opération porte son auteur, est journalisée, corrigeable/annulable avec motif obligatoire (original conservé) |
| 4. Rapprochement | Le fondateur saisit le montant lu en jeu : **l'aperçu n'écrit rien**, l'écart est affiché ; la régularisation est une opération `ADJUSTMENT` **distincte, immuable, avec motif obligatoire** ; solde et historique ne sont jamais modifiés en silence ; un solde périmé est refusé (`balance_changed`) |
| 5. Permissions | `treasury.view`, `treasury.history.view`, `treasury.create`, `treasury.correct`, `treasury.reconcile` — toutes **sensibles**, indépendantes (catalogue : 20 → 25) |
| Modèles | Panneau « Droits de trésorerie » (Administration → Permissions) : constat, **confirmation explicite**, application via `setRolePermissions` (hiérarchie, anti-élévation, audit). Capitaine/Officier : `view`, `history.view`, `create`, `correct` ; modèle Fondateur : les 5. **Rien n'est automatique** |
| Recrue | **Jamais élargie** : lecture seule des finances individuelles (phase 3.1), aucun accès à la banque ; le panneau signale tout droit de trésorerie qu'elle porterait déjà |
| 6. Discord | `/banque` (lecture, publiable si l'administrateur l'autorise), `/recette` et `/decaissement` (écriture, privées, aperçu → confirmation, anti-doublon `dct-<id>`, droits recalculés en direct, saisie assistée de la catégorie). Même code que le site (`treasury-views.ts`, `treasury-transactions.ts`). Ajoutées au panneau d'administration des commandes (11 commandes) |
| 7. Interface | Direction artistique existante, vrais graphiques SVG sur les données réelles avec alternative tabulaire accessible (« Voir les valeurs du graphique »), indicateurs, filtres, recherche, pagination, mobile (aucun défilement horizontal) ; aucune donnée fictive en production |
| Pas de prêts | Aucun système de prêt ni de demande d'argent (règles métier non validées) |

## 3. Architecture

- **Schéma** (migration `20261211090000_phase5_treasury`) : `TreasuryCategory`, `TreasuryInitialization`, `TreasuryEntry`,
  `TreasuryEntryRevision`, `TreasuryReconciliation`, `DiscordTreasuryPending` + enums. Les catégories par défaut sont insérées par la migration.
- **Garanties appliquées par la base** (triggers) : pas de `DELETE` sur les opérations ; champs d'origine immuables ; opération annulée figée ;
  toute modification = `version + 1` ; sens de la catégorie = sens de l'opération ; révisions, initialisations et rapprochements en **ajout seul**.
  Le rôle restreint `robrun_app` n'a que les droits DML nécessaires (`docker/postgres-init/01-app-role.sh` mis à jour).
- **Cœur** : `packages/core/src/treasury/` (`summary`, `ledger`, `entries`, `categories`, `initialization`, `reconcile`, `roles`, `amount`, `lock`, `constants`).
  Montants `NUMERIC(24,0)` ↔ chaînes / `BigInt`, **jamais** de `number`.
- **Concurrence** : toute écriture qui modifie le solde prend `pg_advisory_xact_lock(5201005001)` (`lock.ts`) ; idempotence par clé (16–64 car.) unique **par auteur**.
- **API** (toutes via `guardApi`, Zod strict, `no-store`, CSRF/Origine/limitation de débit sur les écritures) :
  `GET /api/treasury/{summary,ledger,categories}`, `POST /api/treasury/{initialization,entries,reconcile,categories}`,
  `PATCH /api/treasury/categories/[id]`, `POST /api/treasury/entries/[id]/{correct,cancel}`, `GET|POST /api/admin/treasury-roles`.
- **Bot** : aucune logique métier ; interfaces sans dépendance à discord.js (`handler.ts`), embeds (`embeds.ts`), autocomplétion (`discordjs.ts`, `index.ts`).

## 4. Interprétations à connaître (décisions prises, à valider)

1. **`treasury.reconcile` = autorité du fondateur** : initialisation (et réinitialisation), rapprochement **et gestion des catégories**. Les capitaines/officiers n'ont donc pas ces actions.
2. **Capitaines/officiers : 4 droits** (pas le rapprochement), après confirmation. Le modèle Fondateur est complété s'il a été personnalisé avant la phase 5.
3. **Les écritures collectives exigent une caisse initialisée** (`not_initialized`) : sans solde de départ, une recette/dépense n'aurait pas de sens.
4. **Réinitialisation autorisée** (la plus récente fait foi, les précédentes restent consultables) ; ne réécrit rien.
5. **Historique et droits existants** : les lignes de contributions respectent les règles déjà en vigueur — nom du joueur avec `contributions.view`, commentaire et auteur avec `contributions.history.view` ; la **recherche** ne peut pas deviner une donnée masquée.
6. **`treasury.correct` exige aussi `treasury.history.view`** (même règle que `contributions.correct`).
7. **Recrue : aucun accès à la banque**, même si le panneau est appliqué aux capitaines/officiers. Elle « conserve la lecture seule financière » au sens de la phase 3.1.
8. Une opération annulée l'est **définitivement** (comme pour les contributions) ; une dépense collective n'est jamais une dette.

## 5. Sécurité et audit

- Refus par défaut ; droits recalculés à chaque requête ; permissions sensibles ⇒ fraîcheur ≤ 10 s, mutations en direct ; Discord injoignable ⇒ refus (503).
- Audit (catégories `SYSTEM`/`PERMISSIONS`, identifiants et noms de champs seulement, **jamais montants ni commentaires**) :
  `treasury.initialized|reinitialized`, `treasury.entry_created|corrected|cancelled`, `treasury.category_created|category_updated`, `treasury.reconciled|regularized`, `treasury_role.applied`.
- Les écritures Discord portent `via: 'discord'` dans l'audit ; la confirmation revérifie droits, commande active, caisse initialisée, catégorie active du bon sens, auteur du clic.

## 6. Tests

| Fichier | Tests | Contenu |
| --- | ---: | --- |
| `apps/web/test/phase5-treasury-core.test.ts` | 45 | Solde exact face à un **oracle SQL indépendant**, initialisation et opérations antérieures, synchronisation avec les contributions (ajout, correction, annulation, pas de double comptage), catégories, révisions, rapprochement, concurrence, triggers |
| `apps/web/test/phase5-api.test.ts` | 31 | 401/403, CSRF/Origine, validation (422), Discord indisponible (503), rôle retiré pendant la session, matrice de droits par rôle, rédaction de l'historique, panneau des droits |
| `apps/web/test/phase5-discord.test.ts` | 37 | `/banque`, `/recette`, `/decaissement` : droits, éphémère/public, aperçu/confirmation, anti-doublon, expiration, concurrence, autocomplétion, cohérence bot ↔ site |
| `apps/web/test/phase5-helpers.ts` | — | Personnes, caisse initialisée, oracle `BigInt` en SQL brut |
| **Nouveaux** | **113** | |
| Existants (phases 1 à 4) | 626 | **conservés** |
| **Total** | **739** | 739/739 (propriétaire) ; web 494/494 avec le rôle restreint |

### Assertions existantes modifiées (à connaître — aucun test supprimé ni affaibli)

1. `packages/core/test/phase2.test.ts` : taille du catalogue **20 → 25** permissions.
2. `apps/web/test/phase4-registration-admin.test.ts` : 8 → **11** commandes, liste des commandes publiables incluant `banque` (compteurs 8 → 11 et 7 → 10), catalogue à 25 permissions.
3. `apps/web/test/phase4-commands-read.test.ts` : `/aide` — la Recrue ne voit plus que les commandes autorisées parmi les 11 (6 masquées) ; un capitaine **sans** droit de trésorerie en voit 8 et en masque 3.
4. `test-support/db.ts` : le vidage (`TRUNCATE`) ré-insère ensuite les **catégories par défaut** (comme la migration) et inclut les nouvelles tables.

### Tests de mutation (garde désactivée ⇒ au moins un test doit échouer ; 113 tests de la phase 5)

| # | Garde désactivée | Résultat |
| --- | --- | --- |
| M1 | Borne d'initialisation exclusive (`gte` → `gt`) | 1 échec ✔ |
| M2 | Auteur seul peut confirmer (Discord) | 1 échec ✔ |
| M3 | Catégorie active/de bon sens revérifiée à la confirmation Discord | **non détectée — mutation équivalente** : `recordTreasuryEntry` refuse déjà la même chose (garde en profondeur redondante) ; comportement externe inchangé |
| M4 | Sens de la catégorie contrôlé à l'écriture | 1 échec ✔ |
| M5 | Solde périmé accepté au rapprochement (`balance_changed`) | 3 échecs ✔ (le premier essai était sans effet : remplacement de texte erroné, **corrigé**) |
| M6 | Nom du joueur exposé sans `contributions.view` | 1 échec ✔ |
| M7 | Permission `treasury.create` non exigée par l'API | 5 échecs ✔ |
| M8 | Verrou consultatif de la trésorerie supprimé | 1 échec ✔ |
| M9 | Droits de la commande non revérifiés à la confirmation | 2 échecs ✔ |
| M10 | Écriture autorisée sans caisse initialisée | 2 échecs ✔ |

Les sources ont été restaurées après chaque mutation (vérifié : `git diff` ne contient aucune mutation résiduelle).

**Fenêtre de concurrence connue** : la lecture du solde pour l'affichage n'est pas sérialisée avec les écritures (elle est cohérente à l'instant de la requête, pas garantie identique à la suivante) ; les **écritures** et le rapprochement sont, eux, sérialisés par le verrou.

## 7. Essai navigateur de la page Banque

`test-support/browser-trial-phase5.cjs` (Playwright, `next dev` réel, faux Discord HTTP, base fraîche, flux OAuth2 complet — aucun contournement de connexion).
**22/22 étapes, aucune erreur de console ni de page.** Captures dans `docs/captures-phase-5/` (22 images, ordinateur et téléphone) : droits de trésorerie (avant/confirmation/après), banque non initialisée, initialisation, saisie, graphiques, correction/annulation, rapprochement avant/après régularisation, Recrue sans accès, mobile.

Vérifié : accès refusé avant toute attribution ; confirmation explicite du panneau ; Recrue non élargie ; initialisation avec confirmation ; solde affiché = montant déclaré + opérations postérieures (contre l'API **et** un calcul indépendant) ; recette + deux dépenses ; graphiques réels et tableau alternatif ; filtres/recherche/pagination ; correction avec motif puis annulation, solde suivant ; le capitaine ne voit ni initialisation ni rapprochement (API : 403) ; rapprochement sans écriture à l'aperçu, régularisation avec motif ; catégorie « Drones » visible du capitaine, doublon refusé ; menu de navigation ; téléphone sans défilement horizontal.

## 8. Essai navigateur manquant de la phase 4 (section « Commandes Discord »)

Réalisé dans le même script (6 étapes, toutes ✔) : la section liste les **11** commandes avec leurs droits exigés ; les commandes d'écriture sont « Toujours privée » avec badge de confirmation, `/banque` est publiable ; désactiver `/recette` et autoriser la publication de `/banque` (avec confirmation « Autoriser ») est enregistré en base et conservé après rechargement ; « Réinstaller les commandes » enregistre la demande (le bot ne tourne pas dans l'essai) ; téléphone lisible sans défilement horizontal ; un membre sans droit n'accède pas à la configuration. Captures `01`–`03`.

Un premier passage avait signalé 2 étapes KO : défauts **du script d'essai** (case contrôlée dont l'état ne change qu'après la réponse du serveur ; lecture du menu avant son affichage), corrigés ; aucune anomalie de l'application n'a été constatée.

## 9. Recette manuelle sur un vrai serveur Discord (non exécutée)

Prérequis : bot réinstallé (« Réinstaller les commandes » dans l'administration), panneau « Droits de trésorerie » appliqué, caisse initialisée par le fondateur.

1. `/banque` : embed privé avec le solde **calculé** et la mention « pas le solde lu dans ROB RUN ».
2. `/recette` et `/decaissement` : l'autocomplétion de `categorie` ne propose que des catégories actives du bon sens ; l'aperçu est privé, avec boutons Confirmer/Annuler ; confirmer enregistre une seule fois (double clic ⇒ une seule opération) ; le solde du site est mis à jour.
3. Un membre sans droit de trésorerie : refus privé ; une Recrue : refus privé.
4. Retirer le rôle de l'utilisateur pendant l'aperçu : la confirmation est refusée.
5. Avant l'initialisation : `/recette` répond « caisse non initialisée ».
6. Publication de `/banque` : désactivée par défaut ; après autorisation dans l'administration et `publier:true`, la réponse est publique.

## 10. Limitations

- **Jamais testé sur un vrai Discord** (voir §9). Contrats simulés d'après la documentation de discord.js 14.28.1.
- **Le solde est un calcul** : il ne reflète le jeu que si toutes les opérations réelles sont saisies ; le rapprochement manuel du fondateur est le seul contrôle.
- Montants entiers uniquement (10¹⁵ max par opération, 10¹⁸ pour un montant déclaré) ; libellé « pièces » = placeholder.
- Annulation définitive ; un capitaine ne corrige pas l'initialisation ni les régularisations.
- Pas de prêts, de demandes d'argent, de budgets ni d'export : non demandés / règles non validées.
- Images Docker non construites ; exécution du script du rôle restreint via Docker jamais faite (testée par `app-role-script.test.ts`).
- Le poids des captures (`docs/captures-phase-5/`, ~41 Mo en PNG haute résolution) est élevé.

## 11. Fichiers

Nouveaux : `packages/core/src/treasury/*`, `packages/core/src/discord-commands/{treasury-views,treasury-transactions}.ts`,
`packages/db/prisma/migrations/20261211090000_phase5_treasury/`, `apps/web/src/server/handlers/treasury.ts`,
`apps/web/src/app/api/treasury/**`, `apps/web/src/app/api/admin/treasury-roles/`, `apps/web/src/app/(prive)/banque/`,
`apps/web/src/components/{bank-view,bank-forms,bank-admin,treasury-charts,treasury-roles-admin}.tsx`,
`apps/web/test/phase5-*.ts`, `test-support/browser-trial-phase5.cjs`, `docs/captures-phase-5/`.
Modifiés : schéma Prisma, catalogue des permissions, `finance-roles`, catalogue/transactions des commandes, bot (`embeds`, `handler`, `discordjs`, `index`),
`routes.ts`, `icons.tsx`, `permissions-workspace.tsx`, `01-app-role.sh`, `test-support/db.ts`, `eslint.config.mjs`, `CLAUDE.md`, `docs/GUIDE-INSTALLATION.md`.
