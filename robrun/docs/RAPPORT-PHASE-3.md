# Rapport — Phase 3 : hiérarchie du clan et gestion des contributions

> **Audit final de livraison : voir le §10** (vérification complète, scénarios d'intégrité, sécurité, chiffres de tests, CI).
>
> **Complément « comptabilité individuelle et rentabilité » : voir le §9** (rôles réels Capitaine/Officier, argent rapporté/dépensé, ratio de rentabilité, tableau de bord financier).

Branche `claude/robrun-phase1-infra-auth-ex6u8m` (non fusionnée, aucune PR). Aucune intégration d'argent réel ni d'API (officielle ou non) de ROB RUN ;
aucune sanction automatique ; aucun rôle créé sur Discord ; aucun privilège accordé automatiquement.

> **Ce qui a été validé et ce qui ne l'a pas été.** Tout a été exécuté contre un **faux Discord** (en mémoire pour les tests, en HTTP pour l'essai
> navigateur) et un PostgreSQL réel local. **Aucune connexion à un vrai Discord n'a jamais eu lieu.** La CI GitHub Actions **a tourné et est verte** sur le dernier commit audité (§10.9) ; ses étapes avaient aussi été reproduites à la main en local (§6). Le script PowerShell de la phase 2 reste non testé sous Windows.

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

## 9. Complément — comptabilité individuelle et rentabilité

### 9.1 Ce qui a été livré (par numéro de la demande)

| # | Exigence | Réalisation |
|---|---|---|
| 1 | Rôles Discord réels **Capitaine** `1571924444367028272` et **Officier** `1571926147065847938`, mêmes droits financiers, **identifiants uniquement**, vérifiés sur le serveur configuré, **aucune permission d'administration** | `packages/core/src/finance-roles/` : `inspectFinanceRoles` / `applyFinanceRoles`, `GET/POST /api/admin/finance-roles` (`admin.access` + `permissions.manage`), panneau « Gestion financière : Capitaine et Officier » dans *Administration → Permissions* |
| 2 | Deux catégories : **Argent rapporté** / **Argent dépensé** ; chaque transaction = joueur, type, montant, motif facultatif, date de la transaction, date d'enregistrement, responsable ; l'argent reçu n'est **pas** une dette | colonne `Contribution.kind` (`CONTRIBUTION` / `EXPENSE`), mêmes 5 permissions `contributions.*` |
| 3 | Calculs automatiques exacts + cas limites | `packages/core/src/contributions/finance.ts` (BigInt, aucune division par zéro) |
| 4 | Classement de rentabilité (ratio puis bénéfice net), classements alternatifs, non classés à part, filtres de période (Aujourd'hui, semaine, mois, depuis toujours, personnalisée) appliqués aux deux catégories | `GET /api/finance/leaderboard`, page `/classement` |
| 5 | Fiche : 4 indicateurs (rapporté vert, dépensé rouge, net, ratio), historique chronologique, rang, **deux boutons distincts**, corrections avec motif obligatoire, protection de ses propres transactions | `contributions-panel.tsx`, `finance-ui.tsx` |
| 6 | Tableau de bord financier du clan, **sans** le présenter comme la caisse réelle | `GET /api/finance/dashboard`, page `/finances`, avertissement permanent |
| 7 | Sécurité / intégrité | RBAC existant, hiérarchie en direct, idempotence, audit, trigger SQL (catégorie immuable), agrégats sur transactions **actives** seulement |
| 8 | Tests, rapport, `CLAUDE.md`, push | §9.5–9.6 |

### 9.2 Calculs (exacts, `BigInt`)

- **Bénéfice net** = rapporté − dépensé (peut être négatif). **Ratio** = rapporté ÷ dépensé, chaîne décimale à 4 chiffres arrondie à la demi-unité supérieure, **sans flottant**.
- Rapporté > 0 et aucune dépense → **ratio infini**, affiché « ∞ — aucune dépense » (`ratioKind: 'infinite'`) · aucune contribution et des dépenses → **ratio 0** · aucune transaction → **« non classé »** ·
  montants identiques → **ratio 1, équilibré**. Bilan : rentable (net > 0), équilibré (net = 0 avec transactions), déficitaire (net < 0).
- **Classement** : ratio décroissant (infinis en tête), puis bénéfice net décroissant ; la comparaison des ratios se fait par **produits croisés BigInt** (testée sur des montants où un flottant se tromperait) ;
  rang ex æquo (1, 1, 3) ; rang calculé **avant** la recherche ; tris alternatifs `net`, `earned`, `spent`, `count`. Les joueurs présents sur le serveur **sans transaction sur la période** sont listés à part (« non classés »).
- **Aucun double comptage** : seules les lignes `ACTIVE` sont agrégées. Une correction **remplace** le montant de la ligne (l'original est dans `ContributionRevision`), une annulation **retire** la ligne des totaux ; ni l'une ni l'autre n'ajoute de ligne.
  Correction et annulation simultanées de la même transaction : une seule l'emporte (409 pour l'autre), testé.

### 9.3 Rôles Capitaine / Officier — comportement et interprétations

- **Rien n'est appliqué automatiquement** (contrainte de la phase 3). Le fondateur ouvre *Administration → Permissions* : le panneau relit **en direct** les rôles du serveur Discord configuré et indique, pour chacun,
  s'il existe et quelles permissions manquent ; le bouton « Appliquer les permissions financières » ajoute (mode *ajout*, rien n'est retiré) les 7 permissions du modèle Capitaine via `setRolePermissions`
  (hiérarchie, anti-élévation, auto-impact, verrou, audit `finance_role.applied`). Rôle **absent du serveur** → statut « absent », rien d'appliqué ; rôle homonyme avec un autre identifiant → ignoré ; rôle géré par une intégration → refusé ;
  Discord injoignable → 503 sans modification. Les deux rôles reçoivent **exactement** les mêmes permissions (testé).
- **Pas de permission d'administration du site** : `admin.access`, `permissions.manage`, `audit.view`, `settings.*`, `bot.status.view` ne sont jamais accordées (testé).
- Les membres ordinaires (modèle Membre) **consultent tout en lecture seule** ; toute écriture (rapporté, dépensé, correction, annulation) par requête directe est refusée côté serveur (403, testé pour les deux catégories).
- **Interprétations à valider** : (a) l'application est une **action explicite** du fondateur (vérifiée en direct), pas un démarrage automatique ; (b) les **mêmes 5 permissions** couvrent les deux catégories (pas de permission distincte pour les dépenses) ;
  (c) la **hiérarchie est inchangée** : un Capitaine ne peut pas agir sur un autre Capitaine ni sur lui-même — un responsable **de rang supérieur** (ici l'Officier si son rôle est placé au-dessus, ou le fondateur) intervient (« un autre responsable autorisé peut intervenir ») ;
  deux responsables **de même rang** ne peuvent donc pas se corriger entre eux ; (d) le libellé « pièces » reste un placeholder, montants entiers uniquement ; (e) un membre sans aucune permission voit sa session fermée par « accès refusé » (comportement existant) : après l'application,
  Capitaine et Officier doivent **se reconnecter**.

### 9.4 Migration `20261209090000_phase3_finance`

Additive : type `TransactionKind`, colonne `Contribution.kind NOT NULL DEFAULT 'CONTRIBUTION'`, deux index, fonction du trigger `Contribution_guard` mise à jour (catégorie **immuable**). Les contributions existantes deviennent des « argent rapporté »,
**aucun montant ni date modifié, aucune permission accordée** (testé sur une base de phase 3 avec données : empreinte identique avant/après, rejeu refusé, trigger et rôle restreint vérifiés). Aucune dérive entre `schema.prisma` et les migrations
(`prisma migrate diff` : « No difference detected »). Mise à jour : `git pull`, `npm install`, `npm run db:migrate:deploy`, relancer ; puis, en tant que fondateur, **Permissions → Appliquer les permissions financières**.

### 9.5 Tests

**478 tests au vert (33 fichiers) : les 422 d'avant sont conservés** (une seule adaptation : le test de migration de la phase 3 n'applique désormais que les migrations *antérieures* à la sienne, la migration du complément ayant son propre test)
+ **56 nouveaux** :
- `apps/web/test/phase3-finance.test.ts` (**33**) — **rôles réels** (401/403 ; absents du serveur → rien d'appliqué ; un seul présent ; **homonyme avec un autre identifiant ignoré** ; rôle géré refusé ; mêmes permissions pour Capitaine et Officier, aucune d'administration, idempotent, audité ;
  mode ajout ; anti-élévation ; Discord injoignable → 503) · **enregistrement par Capitaine et Officier** des deux catégories, champs conservés, idempotence et **409 si la catégorie change**, hiérarchie (soi-même, pair, supérieur ; l'Officier intervient sur un Capitaine) ·
  **membre ordinaire en lecture seule**, y compris POST/PATCH directs sur les deux catégories (403) · **classement** (ratio puis net, infini en tête, non classés à part, tris alternatifs, recherche à rang réel, pagination, 400/422, **périodes** aujourd'hui/semaine/mois/personnalisée appliquées aux deux catégories) ·
  **tableau de bord** (totaux, ratio global, rentables/équilibrés/déficitaires, classements masqués sans `leaderboard.view`, aucune notion de « caisse ») · **corrections/annulations jamais comptées deux fois** (dont correction ‖ annulation simultanées, motif obligatoire, pas de correction de ses propres transactions) · **révocation** (Officier retiré, Capitaine rétrogradé, Discord injoignable).
- `packages/core/test/finance.test.ts` (**18**) — cas limites exacts (infini, 0, non classé, égal → 1 / équilibré), arrondi demi-supérieur, montants > 2⁵³, ratio global, ordre et rangs (produits croisés sur 10¹⁵), « Aujourd'hui » dont **jours à 23 h / 25 h**, identifiants des rôles réels, permissions sans administration.
- `packages/core/test/phase3-finance-migration.test.ts` (**5**) — dons existants → « argent rapporté », empreinte inchangée, aucune permission, rejeu refusé, catégorie immuable, rôle restreint.
Les tests web passent aussi **sous le rôle PostgreSQL restreint** (238/238), script d'init rejoué deux fois, `DROP COLUMN`/`DELETE`/`TRUNCATE` refusés.

**Mutations de contrôle** (une garde désactivée → au moins un test échoue), toutes **détectées** : agrégat comptant aussi les transactions annulées (2 échecs) · départage du ratio sans bénéfice net (4) · rôle financier absent du serveur appliqué quand même (2) ·
catégorie ignorée lors du rejeu idempotent (1) · ratio infini traité comme un ratio fini (10).

**Vérifications** : `prettier --check` ✔ · `eslint .` ✔ · `tsc` strict ✔ · `npm run build` ✔ · `npm audit --omit=dev` : 0 vulnérabilité · `prisma migrate diff` : aucune dérive · rôle restreint (CI reproduite à la main : init, rejeu ×2, refus `UPDATE`/`DELETE`/`TRUNCATE`/`DROP`) ✔ · balayage de secrets sur les lignes ajoutées ✔.
(CI GitHub Actions : voir §10.9.)

### 9.6 Essai navigateur du complément

Chromium (Playwright) contre `next dev` + faux Discord HTTP, **flux OAuth2 complet**, script `test-support/browser-trial-phase3.cjs` (réécrit pour le complément ; manuel, hors CI ; base fraîche obligatoire) : **20 / 20 étapes**.
Le faux Discord porte les **identifiants réels** Capitaine/Officier **sans aucune permission d'office** : (1) le Capitaine se connecte → **accès refusé**, aucun privilège automatique ; (2) le Fondateur voit les deux rôles présents sur le serveur et leurs permissions manquantes, **applique** → « À jour », rien d'administratif accordé,
permissions strictement identiques ; (3) le Capitaine **se reconnecte** (sa session sans permission avait été fermée) ; classement de rentabilité (tri par défaut = ratio, « ∞ — aucune dépense » en tête, non classés à part, les 5 périodes, tris alternatifs, période personnalisée) ; page *Finances du clan* (totaux, bilan, ratio global, rentables/équilibrés/déficitaires, avertissement « PAS le solde réel de la caisse ») ;
(4) fiche : 4 indicateurs, rang, **deux boutons distincts** ; saisie d'argent dépensé (décimal refusé, **double clic = une seule transaction**, ratio infini → fini) et d'argent rapporté ; filtre de l'historique ; correction (motif obligatoire, récapitulatif, montant initial conservé) puis annulation ; aucun bouton sur soi-même / pair / officier / fondateur ;
**POST direct avec le vrai jeton CSRF** : 403 sur ces cibles pour les deux catégories, 201 sur un membre inférieur (contrôle positif) ; (5) l'**Officier** a les mêmes droits et intervient sur la fiche d'un Capitaine ; le Capitaine ne peut pas corriger la transaction saisie pour lui ; (6) le **Membre** consulte tout (y compris sa fiche) sans aucun bouton, POST directs refusés (403), administration refusée ;
(7) **téléphone 390 px** sans défilement horizontal ; aucune erreur de console.
Captures `docs/captures-phase-3/` **16–33** : `16–17` rôles financiers avant/après, `18–20` classement (rentabilité, aujourd'hui, période personnalisée), `21` finances du clan, `22–26` fiche/saisie/correction, `27–29` hiérarchie, Officier, Membre en lecture seule, `30–33` téléphone.
Premiers passages : une étape échouait à tort à cause de mon script (le Capitaine devait se **reconnecter** après l'application ; le titre « Non classés » est mis en majuscules par le CSS) — le comportement du site était correct ; les passages ont été refaits sur base fraîche.

### 9.7 Limitations du complément

1. Le « bilan net » n'est qu'un **reflet des transactions saisies** (jamais le solde réel de la caisse, d'autres dépenses pouvant exister hors système) ; l'argent dépensé pour un joueur n'est **pas** une dette et n'implique aucune sanction ni alerte.
2. Les rôles **ne sont reconnus que sur le serveur configuré** ; aucun test avec un vrai Discord n'a été fait (identifiants vérifiés contre le faux Discord uniquement).
3. « Non classés » = membres **présents sur le serveur** sans transaction sur la période (le personnel inclus) ; limité à 100 noms affichés (total indiqué).
4. Pas de permission séparée pour l'argent dépensé : retirer `contributions.create` retire les deux écritures. La séparation fine est possible plus tard.
5. Ratio affiché sur 2 à 4 décimales (valeur exacte à 4 décimales dans l'API) ; classement calculé en mémoire sur l'ensemble des joueurs ayant des transactions (adapté à un clan, à revoir pour des milliers de joueurs).
6. Essais navigateur sous `next dev`, Chromium, faux Discord ; le script PowerShell Windows reste **non exécuté**.

## 10. Audit final de livraison (vérification complète, sans nouvelle fonctionnalité)

> **Périmètre et honnêteté.** Tout ce qui suit a été exécuté contre un **faux Discord** (en mémoire pour les tests Vitest, en HTTP pour l'essai navigateur) et un **PostgreSQL 16 réel**.
> **Aucun test n'a jamais été fait avec un véritable serveur Discord** : ni le flux OAuth2 réel, ni les positions de rôles réelles, ni les identifiants `1571924444367028272` / `1571926147065847938` sur le vrai serveur.
> Seule la **CI GitHub Actions** (§10.9) est une exécution « réelle », mais elle utilise aussi le faux Discord et un PostgreSQL de service.

### 10.1 Fonctionnalités opérationnelles (vérifiées par test ET par essai navigateur)

| # | Fonctionnalité | État | Preuve |
|---|---|---|---|
| 1 | Gestion de l'argent **rapporté** (saisie, validation, historique) | ✅ | `phase3-finance` (enregistrement Capitaine/Officier), `phase3-audit` (formats de montants), navigateur étape 10 |
| 2 | Gestion de l'argent **dépensé** | ✅ | idem, navigateur étape 9 (double clic = une seule transaction) |
| 3 | Bénéfice net = rapporté − dépensé | ✅ | `finance.test.ts`, scénarios §10.3, oracle indépendant |
| 4 | Ratio de rentabilité = rapporté ÷ dépensé (4 décimales, demi-supérieur, ∞ sans dépense) | ✅ | `finance.test.ts`, mutation M9 |
| 5 | Classement des joueurs (ratio, net, rapporté, dépensé, nombre) | ✅ | `phase3-finance`, propriété §10.3, navigateur étapes 5-6 |
| 6 | Historique individuel des transactions (filtre par catégorie, révisions conservées) | ✅ | `phase3-finance`, navigateur étapes 10-11 |
| 7 | Filtres temporels (Aujourd'hui, semaine, mois, depuis toujours, période personnalisée, Europe/Paris) | ✅ | `finance.test.ts` (23 h / 25 h), `phase3-finance`, `phase3-audit` (période personnalisée, bornes incluses) |
| 8 | Tableau de bord financier du clan (jamais présenté comme la caisse réelle) | ✅ | `phase3-finance`, `phase3-audit` (aucune clé « caisse/solde »), navigateur étape 7 |
| 9 | Correction et annulation (motif obligatoire, original conservé, jamais de suppression) | ✅ | `phase3-finance`, `phase3-audit`, déclencheur SQL |
| 10 | Consultation des finances de **tous** les joueurs par les membres ordinaires (lecture seule) | ✅ | `phase3-finance`, navigateur étapes 16-17 |

### 10.2 Rôles Capitaine / Officier : configuration et association aux permissions

- **Identification par identifiant uniquement** : `packages/core/src/finance-roles/index.ts` exporte `FINANCE_ROLES = [{ id: "1571924444367028272", label: "Capitaine" }, { id: "1571926147065847938", label: "Officier" }]`. Un rôle homonyme (même nom, autre identifiant) n'est **jamais** reconnu (testé).
- **Permissions associées** : `FINANCE_MANAGER_PERMISSIONS` (`permissions/templates.ts`) = `dashboard.view`, `profile.view`, `members.view`, `announcements.view`, `contributions.view`, `contributions.history.view`, `contributions.leaderboard.view`, `contributions.create`, `contributions.correct`.
  Valeur **fixe** (non modifiable par la personnalisation des modèles), **aucune** permission d'administration (`admin.access`, `permissions.manage`, `audit.view`, `settings.*`, `bot.status.view`, `members.details.view`, `announcements.create/update/archive`).
- **Mécanisme** : la table `RolePermission` (rôle Discord → permission) est la seule source. Le fondateur (`admin.access` + `permissions.manage`) ouvre *Administration → Permissions* ; le panneau (`GET /api/admin/finance-roles`) relit **en direct** les rôles du serveur configuré ;
  le bouton (`POST /api/admin/finance-roles`) appelle `applyFinanceRoles`, qui passe par **`setRolePermissions`** (hiérarchie sur positions Discord en direct, anti-élévation, auto-impact, verrou consultatif, audit `finance_role.applied`). Mode *ajout* uniquement. **Rien n'est appliqué automatiquement** (ni migration, ni démarrage).
- **Mêmes droits pour les deux rôles** : vérifié — après application, `RolePermission` du Capitaine == celui de l'Officier == `FINANCE_MANAGER_PERMISSIONS` (test d'égalité exacte + matrice acteur × cible §10.4).
- **À l'exécution** : à chaque requête, les rôles du membre sont revérifiés (≤ 10 s pour une donnée sensible, vérification en direct pour une écriture) ; les permissions ne sont jamais figées dans la session. Retrait du rôle sur Discord ou de la permission en base : effet à la requête suivante (testé).
- **Membres ordinaires** : modèle « Membre » = 7 permissions de **consultation** ; le serveur refuse tout modèle « Membre » contenant une permission d'écriture (422).
- **Hiérarchie** (inchangée) : un responsable n'agit jamais sur lui-même, ni sur un rang égal ou supérieur (positions lues en direct) ; deux Capitaine/Officier de **même position** ne peuvent pas se corriger. Sur le vrai serveur, la position relative de « Officier » et « Capitaine » est **inconnue** : si l'Officier est placé au-dessus, il peut intervenir sur les Capitaines (et pas l'inverse) — c'est un réglage Discord, pas du code.
- **Aucun contournement par l'API** : voir §10.4 (matrice de 13 tentatives directes, tous rejetés).

### 10.3 Intégrité financière — scénarios

Un **oracle indépendant** (recalcul `BigInt` à partir des lignes ACTIVES de la base, sans le code de production) est comparé à l'API (`phase3-audit.test.ts`).

| Scénario | Résultat vérifié |
|---|---|
| Joueur **rentable** (3000 / 1000) | net +2000, ratio 3,0000, statut `profitable` |
| Joueur **déficitaire** (100 / 400) | net −300, ratio 0,2500, `deficit` |
| Joueur **équilibré** (250 / 250) | net 0, ratio 1,0000, `balanced` |
| **Sans transaction** | `unclassified`, absent du classement, listé à part |
| **Rapporté sans dépense** | ratio **infini** explicite (jamais de division par zéro), en tête du classement |
| **Dépensé sans rapport** (reçu sans contribution) | ratio 0,0000, net négatif, `deficit` |
| **Montants très élevés** (7 × 10¹⁵ rapportés, 12 × 10¹⁵ + 1 dépensés ; somme > 2⁵³) | net −5 000 000 000 000 001 exact, ratio 0,5833 ; un `Number` aurait été faux |
| **Corrigées / annulées** | une correction remplace le montant, une annulation retire la ligne des totaux ; rejouer la même correction → 409 ; l'original reste dans l'historique ; 3 révisions |
| **Simultanées** | 12 requêtes identiques = **1** ligne ; 12 requêtes distinctes (2 responsables, 2 catégories) = 12 lignes, total == oracle ; correction ‖ annulation = une seule gagne |
| **Double enregistrement** | même clé + mêmes données = même transaction ; autre montant / joueur / catégorie = 409 |
| **Cohérence du classement** | propriété sur 60 transactions pseudo-aléatoires + 12 corrections/annulations : chaque ligne, le total, le tableau de bord et chaque fiche == oracle ; ordre vérifié par produits croisés |
| **Périodes** | une période personnalisée ne compte que ses transactions (rapportées ET dépensées), bornes incluses |

### 10.4 Sécurité — recherche active de failles

| Piste | Résultat |
|---|---|
| Élévation de privilèges | Capitaine/Officier réels → `GET/POST /api/admin/finance-roles` = **403** (testé) ; permissions d'admin jamais accordées |
| Modification non autorisée | 13 tentatives directes (sans session 401 ; CSRF faux, origine étrangère/absente, membre ordinaire : 403) sur saisie rapportée, saisie dépensée, correction, annulation : **aucune ligne créée ni modifiée** |
| Falsification de montant | 22 formes hostiles × 2 catégories (`1e3`, `0x10`, `-5`, `1.5`, chiffres pleine chasse/arabes, `NaN`, nombres JSON, objets, tableaux, > 10¹⁵…) refusées ; la base interdit en SQL direct de changer catégorie, montant d'origine, joueur, ou de supprimer |
| Contournement de la hiérarchie | matrice **acteur × cible** (5 acteurs × 5 cibles = 25 cas) : l'indication d'interface (`canCreate`, `canCorrect`) **coïncide exactement** avec la décision réelle du serveur ; soi-même → `self_blocked`, pair/supérieur → `hierarchy_blocked` (journal) ; promotion/rétrogradation Discord prise en compte dès l'écriture suivante |
| Manipulation du classement | `sort`, `period`, `from/to`, `page`, `pageSize` hostiles → 400/422 ; injection SQL dans `q` traitée comme texte ; la recherche ne change pas le rang |
| Incohérence front / back | `capabilities` n'est qu'indicatif ; toute décision est reprise côté serveur (25 cas ci-dessus) |
| Perte de permission en session | lecture coupée ≤ 10 s après retrait du rôle (3 routes) ; retrait d'une permission en base : immédiat ; correction/annulation refusées sans `correct` ; Discord injoignable : 503 |
| Fuites d'information | classement/tableau de bord : ni ID Discord, ni enregistreur, ni commentaire, ni notion de caisse ; journal d'audit : ni montant ni commentaire |
| Limitation de débit | 31ᵉ écriture d'une minute pour un utilisateur : **429** (30 créées, 4 refusées sur 34) |

### 10.5 Anomalies identifiées et corrigées

1. **Libellé trompeur** (corrigé) : la validation de date répondait « La date **du don** … » même pour une dépense. Désormais « La date **de la transaction** … » (`contributions/service.ts`, aucun test existant ne dépendait de l'ancien texte).
2. **Garde de « soi-même » non couverte** (test ajouté) : la mutation « retirer l'interdiction de soi-même » n'était détectée par aucun test, car la règle de hiérarchie bloque déjà l'action (rang égal) ; seule la **raison journalisée** (`self_blocked` vs `hierarchy_blocked`) changeait. Test ajouté ; mutation désormais détectée.
3. **Documentation périmée** (corrigée) : `CLAUDE.md` et le rapport affirmaient que la CI GitHub n'avait « jamais tourné » ; elle a tourné et est verte (§10.9).

Aucune faille de sécurité réelle n'a été trouvée ; **aucune refonte** n'a été faite. Deux comportements assumés, à connaître : (a) le **propriétaire** (`ADMIN_DISCORD_USER_ID`) est exempté de la hiérarchie **et** de l'interdiction de soi-même (règle de la phase 1, testée, chaque écriture reste attribuée et auditée) ;
(b) une requête **invalide** consomme quand même le quota d'écriture (la limite précède la validation : voulu, contre le martèlement).

### 10.6 Tests — chiffres exacts

| Exécution | Résultat |
|---|---|
| `npm test` (PostgreSQL réel + faux Discord) | **500 passés, 0 échec**, 34 fichiers (478 d'avant, **tous conservés**, + 22 nouveaux dans `apps/web/test/phase3-audit.test.ts`) |
| Tests web sous le rôle PostgreSQL restreint `robrun_app` | **260 / 260** (15 fichiers) |
| Essai navigateur (Chromium, bureau + téléphone 390 px, faux Discord HTTP, flux OAuth2 sans contournement) | **20 / 20** étapes, aucune erreur de console |
| `eslint .` · `prettier --check .` · `tsc` strict · `npm run build` | tous **verts** |
| `npm audit --omit=dev` | **0 vulnérabilité** |
| Balayage de secrets sur les lignes ajoutées | aucun secret |

**Mutations ciblées** (une garde est désactivée, les tests de la phase 3 doivent échouer) — **9 / 9 détectées** : M1 rang égal autorisé (5 échecs) · M2 soi-même autorisé (0 → test ajouté, puis détectée) · M3 transactions annulées comptées (3) · M4 permission d'écriture non exigée (2) · M5 CSRF/origine désactivés (3) · M6 catégorie ignorée au rejeu d'idempotence (2) ·
M7 schéma d'annulation non strict (1) · M8 net = rapporté + dépensé (16) · M9 ratio tronqué au lieu d'arrondi (1). Les mutations ont toutes été annulées (`git status` propre hors changements voulus).

### 10.7 Migrations

`20261208090000_phase3_contributions` (tables `Contribution`, `ContributionRevision`, `PermissionTemplate`, déclencheurs append-only) et `20261209090000_phase3_finance` (enum `TransactionKind`, colonne `Contribution.kind` NOT NULL DEFAULT `CONTRIBUTION`, 2 index, déclencheur mis à jour : catégorie immuable). **Aucune nouvelle migration pendant l'audit** ; `prisma migrate deploy` appliqué sur base vierge ×2 (tests, essai navigateur), aucune dérive.

### 10.8 Permissions disponibles

`contributions.view` · `contributions.history.view` · `contributions.leaderboard.view` · `contributions.create` · `contributions.correct` (toutes sensibles, jamais accordées automatiquement). Elles couvrent les **deux** catégories (rapporté et dépensé). Modèles : Membre (7, lecture), Capitaine (9), Fondateur (tout le catalogue).

### 10.9 GitHub et commits

- Dernier commit **audité** avant les corrections de cet audit : `38ce36d` — **CI GitHub Actions « ROB RUN — vérifications » : succès** (run n° 11, job `verifier` : format, lint, typage, tests PostgreSQL, tests rôle restreint, installation existante, build, audit : 100 % des étapes en succès).
- Les runs n° 5 à 10 sont **annulés** (et non en échec) : le workflow a `cancel-in-progress` et plusieurs commits ont été poussés à quelques secondes d'intervalle ; les runs n° 1 à 4 (phases précédentes) sont verts.
- La CI du commit d'audit lui-même est à lire dans l'onglet Actions (le commit d'audit est celui qui contient ce paragraphe ; son identifiant est communiqué dans la réponse de livraison).

### 10.10 Tests simulés vs. Discord réel

| Élément | Faux Discord / local | Vrai Discord |
|---|---|---|
| Flux OAuth2, rôles, positions, hiérarchie en direct | ✅ simulé | ❌ **jamais testé** |
| Rôles `1571924444367028272` / `1571926147065847938` | ✅ présents dans le faux serveur avec ces identifiants | ❌ **jamais vérifiés** sur le vrai serveur |
| Calculs, permissions, intégrité SQL, CSRF, limiteur | ✅ PostgreSQL réel | — (indépendant de Discord) |
| CI GitHub | ✅ réelle (faux Discord) | ❌ |

Procédure de validation réelle : `docs/GUIDE-INSTALLATION.md` §11 ; pour cette phase, vérifier sur le vrai serveur que les deux rôles existent, que le panneau les affiche « présents », puis appliquer et tester avec un compte de chaque rôle.

### 10.11 Limitations restantes

Celles des §7 et §9.7, plus : positions relatives réelles Officier/Capitaine inconnues ; propriétaire exempté de la hiérarchie ; avatars exposant l'ID Discord (phase 2) ; classement calculé en mémoire (adapté à un clan) ; essais navigateur sous `next dev` uniquement ; script PowerShell jamais exécuté sous Windows.

### 10.12 Captures

`docs/captures-phase-3/` — nouvelles interfaces (régénérées lors de cet audit) : 16-17 panneau des rôles financiers (avant/après) · 18-20 classement de rentabilité (général, Aujourd'hui, période personnalisée) · 21 finances du clan · 22-26 fiche, saisie de dépense, correction, historique · 27-29 hiérarchie, Officier sur Capitaine, membre en lecture seule · 30-33 téléphone (classement, finances, fiche, saisie).
