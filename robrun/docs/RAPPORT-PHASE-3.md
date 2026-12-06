# Rapport — Phase 3 : hiérarchie du clan et gestion des contributions

Branche `claude/robrun-phase1-infra-auth-ex6u8m` (non fusionnée, aucune PR). Aucune intégration d'argent réel ni d'API (officielle ou non) de ROB RUN ;
aucune sanction automatique ; aucun rôle créé sur Discord ; aucun privilège accordé automatiquement.

> **Ce qui a été validé et ce qui ne l'a pas été.** Tout a été exécuté contre un **faux Discord** (en mémoire pour les tests, en HTTP pour l'essai
> navigateur) et un PostgreSQL réel local. **Aucune connexion à un vrai Discord n'a jamais eu lieu.** La CI GitHub Actions n'a pas encore tourné
> sur cette phase : ses étapes ont été **reproduites à la main** en local (§6). Le script PowerShell de la phase 2 reste non testé sous Windows.

## 1. Fonctionnalités livrées (par numéro de la demande)

| # | Fonctionnalité | Où |
|---|---|---|
| 1 | **Trois modèles de permissions** Membre / Capitaine / Fondateur, **personnalisables** par le fondateur (page *Administration → Permissions*), et **applicables à un rôle Discord existant** en mode *ajout* ou *remplacement* avec confirmation. Rien n'est créé sur Discord, aucun membre ne reçoit de rôle, rien n'est appliqué sans action explicite. | `packages/core/src/{permissions/templates.ts,templates/}`, `/api/admin/templates/**`, `/api/admin/roles/[roleId]/template` |
| 2 | **Suivi des contributions** en monnaie virtuelle : membre (ID Discord), montant, date, commentaire facultatif, enregistreur (ID + nom), date d'enregistrement ; **historique permanent**, type numérique exact. | table `Contribution`, `packages/core/src/contributions/` |
| 3 | **Fiche membre** : total, nombre de dons, dernier don, rang général, historique (selon les permissions). Un membre ordinaire voit les fiches des autres sans rien pouvoir modifier ; un capitaine enregistre sans aucun droit sur le profil d'un autre. | `members-view.tsx` + `contributions-panel.tsx`, `GET /api/contributions/members/[id]` |
| 4 | **Correction / annulation** : jamais de suppression silencieuse ; montant initial, motif, auteur et date conservés ; un capitaine ne modifie pas « ses » contributions (celles dont il est le donateur) ni celles d'un pair ou d'un supérieur ; **protection contre les doublons** (double clic, requêtes simultanées). | `PATCH /api/contributions/[id]`, `POST /api/contributions/[id]/cancel`, table `ContributionRevision` |
| 5 | **Page « Classement des dons »** : général, semaine, mois, période libre, total donné, nombre de dons, recherche par membre ; rappel explicite que l'argent virtuel **n'est pas une mesure exhaustive** de l'activité d'un joueur. | `/classement`, `GET /api/contributions/leaderboard` |
| 6 | **5 permissions** `contributions.view`, `contributions.history.view`, `contributions.leaderboard.view`, `contributions.create`, `contributions.correct` (toutes *sensibles*), via le RBAC existant, avec contrôle de hiérarchie, fraîcheur et journal d'audit. Total, historique détaillé et classement sont **configurés séparément** et filtrés **à la source** (aucune donnée n'est calculée pour qui n'a pas le droit). | `catalog.ts` |
| 7 | **Interface** (direction artistique de la phase 2) : bouton « Enregistrer un don » sur les fiches autorisées, fenêtre de saisie rapide, symbole de pièce (SVG original, texte lu « pièces »), statistiques individuelles, classement visuel, filtres de période, confirmations pour les corrections ; bureau **et** téléphone. | `apps/web/src/components/**` |
| 8 | Tests (§5), ce rapport, `CLAUDE.md`, push sur la branche. | |

## 2. Modèle de permissions et modèles (rôles)

| Permission | Membre | Capitaine | Fondateur |
|---|:-:|:-:|:-:|
| `contributions.view` (totaux) | ✔ | ✔ | ✔ |
| `contributions.history.view` (historique détaillé) | ✔ | ✔ | ✔ |
| `contributions.leaderboard.view` (classement, rang) | ✔ | ✔ | ✔ |
| `contributions.create` (enregistrer) | — | ✔ | ✔ |
| `contributions.correct` (corriger / annuler) | — | ✔ | ✔ |
| Reste du catalogue (administration, configuration, audit…) | consultation « de base » seulement | = Membre | **tout** |

- **Membre** = `dashboard.view`, `profile.view`, `members.view`, `announcements.view` + les 3 permissions de consultation. Le serveur **refuse** (422) toute permission
  d'écriture ou d'administration dans ce modèle, même par appel direct à l'API.
- **Capitaine** = Membre + `contributions.create` + `contributions.correct`.
- **Fondateur** = tout le catalogue (valeur par défaut ; personnalisable).
- Les valeurs par défaut sont en code ; seule la **personnalisation** est stockée (`PermissionTemplate`, versionnée : 409 en cas de modification concurrente).
- **Modifier un modèle ne modifie aucun rôle.** Seule l'**application** explicite copie ses droits, via `setRolePermissions` (l'unique écrivain des octrois) : hiérarchie lue en
  direct sur Discord, anti-élévation, refus de l'auto-impact, verrou, audit — **aucune règle contournée** (testé). Le rattachement rôle ↔ modèle (`DiscordRole.templateKey`)
  est indicatif : l'interface affiche « conforme / différent du modèle » mais ne resynchronise jamais seule.
- Un modèle ne peut contenir que des permissions que l'acteur détient lui-même (anti-élévation sur les modèles, refus audité `template.escalation_blocked`).

### Règles de hiérarchie des contributions (serveur, en direct)
Pour enregistrer, corriger ou annuler un don **au nom d'un membre** : l'administrateur principal est exempté ; sinon l'acteur **ne peut pas agir sur lui-même** et son rôle
le plus haut doit être **strictement supérieur** à celui du donateur (positions et rôles du donateur relus **en direct sur Discord** ; Discord injoignable = refus 503).
Un capitaine ne peut donc agir ni sur un autre capitaine, ni sur le fondateur : **seul le fondateur (ou l'administrateur principal) le peut**. Les refus sont audités
(`contribution.hierarchy_blocked`, `contribution.self_blocked`). Les boutons ne sont qu'un confort d'affichage (`capabilities`) : chaque écriture est revérifiée.

## 3. Choix techniques et intégrité des données

- **Montants** : `NUMERIC(24,0)` en base, **chaînes** en JSON, validation en `BigInt` (chiffres uniquement, 1 ≤ montant ≤ 10¹⁵), `SUM`/`RANK` en SQL. Aucun flottant : un nombre
  JSON, `12,5`, `1e3`, `-5`, `0` sont refusés (jamais arrondis en silence). Un test additionne des montants que les flottants ne représentent pas (10 × 999 999 999 999 999 + 1).
- **Immuabilité appliquée par la base** (comme le journal d'audit) : trigger `Contribution_guard` — **aucun DELETE**, champs d'origine (donateur, montant initial, enregistreur, date
  d'enregistrement, clé) immuables, contribution annulée figée, toute modification exige `version + 1` **et** une révision correspondante ; trigger `ContributionRevision_append_only` ;
  contraintes `CHECK` (montants, commentaire ≤ 300, motif 5–300, clés de modèle). Clé étrangère donateur en `RESTRICT` : un membre ayant des dons ne peut pas être supprimé.
  Le rôle restreint `robrun_app` n'a **ni DELETE ni UPDATE sur l'historique** (le script idempotent `01-app-role.sh` rejoué ne le rétablit pas — testé).
- **Doublons / concurrence** : clé d'idempotence par ouverture de la fenêtre de saisie (`@@unique(enregistreur, clé)`) : rejouer la même demande renvoie le même don (200) ; la même
  clé avec d'autres données donne 409 ; 8 requêtes simultanées = **un seul** don. Corrections : verrouillage optimiste (`expectedVersion`, 409 avec l'état courant) **et**
  `UNIQUE(contribution, version)` sur les révisions (défense en profondeur) ; correction et annulation simultanées : un seul gagnant.
- **Périodes** : semaine (lundi 00:00 → lundi suivant) et mois calendaires en **heure de Paris** (`Europe/Paris`, changements d'heure gérés — testés), période libre = jours entiers, fin
  incluse, bornes ouvertes acceptées, 10 ans maximum. Le classement se fonde sur la **date du don**, pas sur la date d'enregistrement. **Rang ex æquo** (1, 2, 2, 4) ; la recherche filtre
  la liste **sans changer le rang réel** ; les jokers SQL (`%`, `_`) sont littéraux.
- **Confidentialité** : le DTO du classement ne contient ni ID Discord ni bio. Le journal d'audit ne contient que des identifiants et des noms de champs (jamais montants ni commentaires,
  qui vivent dans l'historique, visible selon `contributions.history.view`).
- Dates de don : pas avant 2000, pas plus de 5 minutes dans le futur. Commentaire et motif : nettoyés, caractères bidirectionnels/invisibles refusés (422).

## 4. Migration (`20261208090000_phase3_contributions`)

**Additive** : 3 tables nouvelles (`Contribution`, `ContributionRevision`, `PermissionTemplate`), 2 colonnes nullables sur `DiscordRole`, aucune table ni colonne existante modifiée.
**Aucune permission accordée, aucun rôle rattaché à un modèle.** Testée sur une base « phase 2 » avec données (`packages/core/test/phase3-migration.test.ts`) : empreinte des utilisateurs,
sessions, rôles, octrois, journal et annonces **identique** avant/après ; rejeu refusé sans dégât ; triggers, contraintes et droits du rôle restreint vérifiés sur une base jetable.
Mise à jour : `git pull`, `npm install`, `npm run db:migrate:deploy`, relancer site et bot ; **appliquer ensuite un modèle** (ou cocher les 5 permissions) aux rôles voulus.

## 5. Tests

**422 tests au vert (30 fichiers) : les 308 d'avant sont conservés** (une seule assertion mise à jour : le catalogue passe de 15 à 20 permissions, les 15 anciennes étant toujours vérifiées)
+ **114 nouveaux** : `phase3-contributions` (33 : matrice des permissions, lecture seule du Membre y compris sur son propre historique, CSRF/origine/schéma strict, validation, sommes exactes,
membres partis, hiérarchie incl. en direct et Discord indisponible, doublons et concurrence, corrections/annulations, rôle retiré en cours de session), `phase3-leaderboard` (10),
`phase3-templates` (18 : anti-élévation, hiérarchie, auto-impact, conflit de version, rien d'automatique, Discord indisponible, effet réel des modèles), `core/phase3` (43 cas :
montants, périodes dont heure d'été/hiver, hiérarchie, modèles), `core/phase3-migration` (10 : conservation des données, triggers, rôle restreint).
Les tests web passent aussi **sous le rôle PostgreSQL restreint** (205/205), script d'init rejoué deux fois.

**Mutations de contrôle** (une garde désactivée → au moins un test échoue) : auto-enregistrement autorisé ✔ · rang égal autorisé ✔ · création sans permission ✔ · classement sans permission ✔ ·
montant zéro accepté ✔ · modèle Membre acceptant l'écriture ✔ · pas d'anti-élévation sur les modèles ✔ · version attendue ignorée ✔ · **corriger sans `contributions.correct` : d'abord NON détecté**
→ test ajouté (aucun droit isolé ne suffit), puis détecté ✔ · corriger sans `history.view` ✔. (Retirer *seulement* la clause `version` du `updateMany` n'est pas détecté : elle est redondante avec
le contrôle `expectedVersion` et la contrainte `UNIQUE(contribution, version)` — défense en profondeur volontaire.)

**Vérifications** : `prettier --check` ✔ · `eslint .` ✔ · `tsc` strict ✔ · `npm run build` ✔ · `npm audit --omit=dev` : 0 vulnérabilité · étapes CI reproduites (base de rôle restreint, rejeu du script,
refus `DELETE`/`UPDATE`/`TRUNCATE` sur les contributions et révisions) ✔. Un test de concurrence qui dépendait du hasard (date par défaut différente à chaque appel) a été **rendu déterministe**.

## 6. Essais navigateur (réels, bureau + téléphone)

Chromium (Playwright) contre `next dev` + faux Discord HTTP, **flux OAuth2 complet** pour Capitaine, Membre et Fondateur (aucun contournement). Script `test-support/browser-trial-phase3.cjs`
(manuel, hors CI), **16 / 16 étapes** : lien « Classement » et pas d'administration pour le Capitaine ; classement général/semaine/mois cohérents (semaine ≤ mois ≤ général), période libre,
recherche ; fiche avec statistiques ; saisie rapide (décimal refusé, **double clic = un seul don**) ; correction avec récapitulatif puis confirmation et **montant initial conservé** ; annulation
(motif obligatoire, don barré mais visible) ; **aucun bouton** sur soi-même, un pair ou le fondateur ; **POST direct avec le vrai jeton CSRF** refusé (403) pour ces trois cas et accepté sur un membre
inférieur (contrôle positif) ; Membre : lecture complète (y compris sa propre fiche) sans aucun bouton, POST direct refusé (403), pages d'administration refusées ; Fondateur : modèles (le modèle Membre
ne propose que la consultation), application du Capitaine à un rôle avec confirmation ; **téléphone 390 px** : classement, fiche, saisie sans défilement horizontal ; aucune erreur de console.
Captures : `docs/captures-phase-3/` (15 images, `01–03` classement, `04–09` fiche/saisie/correction, `10` lecture seule, `11–12` modèles, `13–15` mobile).
Un premier passage a échoué à tort parce que la base n'avait pas été réinitialisée entre deux exécutions (le rôle du Membre avait reçu le modèle Capitaine lors du passage précédent) :
le comportement du serveur était correct ; deux étapes « API directe » étaient en outre vacueuses (sans jeton CSRF le 403 était trivial) et ont été refaites avec le vrai jeton.

## 7. Limitations et points d'attention

1. **Aucun test avec un vrai Discord** (positions de rôles, intents, événements). La hiérarchie en direct n'a été vérifiée que contre le faux Discord.
2. **Montants entiers uniquement** (hypothèse : la monnaie du jeu n'a pas de décimales) ; maximum 10¹⁵ par don. Le libellé « pièces » et le symbole sont des **placeholders** : aucun nom ni logo officiel
   de ROB RUN n'a été utilisé.
3. **Les dons sont saisis à la main** : aucun lien avec le jeu, aucun contrôle de véracité. Ils ne sont **jamais** présentés comme une mesure complète de l'activité ; aucune sanction ni alerte automatique.
4. **Un capitaine ne peut pas agir sur un autre capitaine** (rang égal) : c'est le fondateur qui corrige ces dons. Une correction ne change pas le donateur (annuler puis ré-enregistrer). **Pas de « dés-annulation »**
   (volontaire : l'annulation est définitive, on ré-enregistre).
5. Qui a le droit `history.view` voit **commentaires, enregistreur et motifs** de tous ; le retirer du modèle Membre est possible (personnalisation) mais le total et le classement restent alors visibles à qui a leurs droits.
6. Semaine/mois et saisie en **heure de Paris** côté serveur ; le champ date de la fenêtre de saisie suit le fuseau et la langue du **navigateur** (format américain dans Chromium de test).
7. L'URL d'avatar contient l'ID Discord (limitation de la phase 2, inchangée) : le classement, accessible à tous les membres autorisés, expose donc indirectement ces avatars.
8. Un membre parti garde son historique et reste classé (« parti du serveur ») ; aucun nouveau don ne peut lui être enregistré (409).
9. Si le rôle d'un capitaine est modifié sur Discord, sa capacité d'écriture est revérifiée **en direct** (mutation sensible) : un retrait est effectif immédiatement ; l'affichage des boutons suit au prochain chargement.
10. Essais navigateur sous `next dev` uniquement, Chromium uniquement, appareils émulés ; pas d'audit d'accessibilité automatisé. Script PowerShell Windows toujours **non exécuté**.

## 8. Fichiers principaux

`packages/db/prisma/{schema.prisma,migrations/20261208090000_phase3_contributions/}` · `packages/core/src/{contributions,templates,permissions/templates.ts,permissions/catalog.ts}` ·
`apps/web/src/server/handlers/{contributions,templates}.ts` · `apps/web/src/app/api/{contributions,admin/templates,admin/roles/[roleId]/template}/**` ·
`apps/web/src/app/(prive)/classement` · `apps/web/src/components/{contributions-panel,leaderboard-view,templates-admin,permissions-workspace,coin}.tsx` · `docker/postgres-init/01-app-role.sh` ·
`../.github/workflows/robrun-ci.yml` (2 refus supplémentaires vérifiés) · `test-support/{browser-trial-phase3.cjs,fake-discord-server.ts}` · tests `*/test/phase3*.test.ts` · `docs/captures-phase-3/`.
