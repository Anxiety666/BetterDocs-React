# CLAUDE.md — ROB RUN

Plateforme web privée + bot Discord pour le jeu ROB RUN. Ce fichier fixe l'architecture et les conventions : **le relire
avant toute nouvelle phase** et le mettre à jour quand une convention change.

> Contexte du dépôt : le projet vit dans le sous-dossier `robrun/` (le reste du dépôt est un ancien site Gatsby sans
> rapport, à ne pas toucher). Toutes les commandes ci-dessous s'exécutent depuis `robrun/`.

## État d'avancement

- **Phase 5.1 (faite)** : **plusieurs administrateurs principaux** (`ADMIN_DISCORD_USER_IDS`), appartenance au serveur obligatoire, liste non modifiable depuis le site, traçabilité individuelle. Voir `docs/RAPPORT-PHASE-5.1.md` (802 tests).
- **Phase 5 (faite)** : **banque et trésorerie du clan** — page `/banque` (solde **calculé**, solde initial déclaré, recettes, dépenses, évolution, répartition par catégorie, historique chronologique avec filtres et recherche), initialisation de la caisse par le fondateur à une date précise (les opérations antérieures ne sont **jamais** comptées), synchronisation automatique avec les contributions individuelles (aucune copie : le solde est **dérivé**), recettes/dépenses collectives par catégories personnalisables, rapprochement avec le jeu (régularisation = opération distincte, motif obligatoire, immuable), 5 permissions `treasury.*` indépendantes attribuées **après confirmation explicite** (Recrue jamais élargie), commandes `/banque` `/recette` `/decaissement`. Le site **ne lit pas le jeu** : le solde est un calcul, jamais le solde réel. Vérifié avec un **faux Discord** uniquement. Voir `docs/RAPPORT-PHASE-5.md` (nombre de tests au §Validation).
- **Phase 1 (faite)** : infrastructure, authentification Discord OAuth2, RBAC, synchronisation des rôles, administration
  des permissions, journal d'audit.
- **Phase 4 (faite)** : commandes Discord `/profil /rapporte /depense /classement /finances /historique /site /aide`, enregistrées automatiquement sur le serveur configuré, **sans logique métier propre** (services de la phase 3, mêmes droits/hiérarchie/audit que le site, recalculés à chaque utilisation), réponses éphémères par défaut, confirmation + anti-doublon avant toute écriture, configuration depuis l'administration du site. Vérifié avec un **faux Discord** uniquement : **jamais testé sur un vrai Discord** (recette manuelle au §9 du rapport). Voir `docs/RAPPORT-PHASE-4.md` (626 tests).
- **Phase 3.1 (faite)** : rôle Discord réel **Recrue** `1571926243769581578` (lecture seule des finances : `dashboard.view`, `members.view`, `contributions.view`, `contributions.leaderboard.view`), panneau d'administration à trois rôles avec
  confirmation explicite et retrait confirmé des permissions incompatibles. Voir `docs/RAPPORT-PHASE-3.1.md` (528 tests).
- **Phase 3 — complément « comptabilité individuelle et rentabilité » (fait)** : deux catégories de transactions par joueur (« Argent rapporté » / « Argent dépensé »),
  indicateurs exacts (bénéfice net, ratio de rentabilité, cas limites), classement de rentabilité + tris alternatifs + périodes (dont « Aujourd'hui »), tableau de bord financier du clan
  (page `/finances`), rôles Discord réels **Capitaine** `1571924444367028272` et **Officier** `1571926147065847938` (mêmes droits financiers, application explicite vérifiée sur le serveur
  configuré). Voir `docs/RAPPORT-PHASE-3.md` §9.
- **Phase 3 (faite)** : hiérarchie du clan et contributions — 3 modèles de permissions (Membre / Capitaine / Fondateur, personnalisables, appliqués
  explicitement à des rôles Discord existants), suivi des dons en monnaie virtuelle (historique permanent, corrections/annulations tracées,
  doublons impossibles), fiche membre enrichie, page « Classement des dons », 5 permissions `contributions.*`. Voir `docs/RAPPORT-PHASE-3.md`
  (limites : jamais testé avec un vrai Discord ; CI GitHub verte sur le dernier commit audité). **Audit final de la phase 3 : `docs/RAPPORT-PHASE-3.md` §10** (500 tests).
- **Phase 2 (faite)** : gestion des membres et interface d'administration — page Membres, profil, annonces internes ciblées par
  rôle, tableau de bord dynamique, configuration du site (nom, logo, couleur, textes), état du bot par signal de vie, 10 nouvelles
  permissions, thème sombre, script Windows. Voir `docs/RAPPORT-PHASE-2.md` (limites : jamais testé avec un vrai Discord ni sous Windows).
- **Phase 1.2 (faite)** : stabilisation (en-tête `Referrer-Policy` vérifié sur le serveur de production, script du rôle PostgreSQL
  idempotent, CI revue). Voir `docs/RAPPORT-PHASE-1.2.md`. Prochaine étape : développement fonctionnel ROB RUN.
- **Phase 1.1 (faite)** : audit de sécurité et correctifs, hiérarchie des rôles, fraîcheur ≤ 60 s sans tolérance, limiteur
  de débit partagé (PostgreSQL), ESLint/Prettier/CI, `npm run doctor`, guide d'installation. Voir `docs/RAPPORT-PHASE-1.1.md`.
- **Les fonctionnalités métier du jeu (clans, ressources, opérations, comptabilité, diplomatie) n'existent PAS.** Ne pas en ajouter, ne
  pas inventer d'API ROB RUN, ne pas interagir avec le processus du jeu, sans demande explicite.
- Le flux OAuth2 réel n'a **jamais été exécuté avec de vrais identifiants Discord** (voir « Tests »). Ne jamais
  prétendre le contraire ni ajouter de contournement de connexion (« dev login », « fake user »…).

## Stack et versions (épinglées)

Node 22 · TypeScript 5.9 · Next.js 15.5 (App Router) + React 19.1 · Tailwind CSS 4.3 · Prisma 6.19 + PostgreSQL 16 ·
discord.js 14.28 · Zod 4.6 · Vitest 5.1 · tsx 4.23 · ESLint 10 + typescript-eslint 8 · Prettier 3.10. Les `overrides` du `package.json` racine corrigent des CVE
transitives (`postcss`, `effect`, `deepmerge-ts`) : ne pas les retirer sans relancer `npm audit --omit=dev`.

## Arborescence et responsabilités

```
robrun/
├─ packages/
│  ├─ db/        @robrun/db   — schéma Prisma, migrations, client singleton (`getPrisma`, `createPrisma`)
│  └─ core/      @robrun/core — TOUTE la logique partagée web + bot (aucune dépendance à Next ni à discord.js)
│     └─ src/ config · logger · audit · permissions/ (catalogue, évaluation, délégation)
│             discord/ (client REST + limites de débit) · sync/ (rôles, membres, réconciliation) · access/ (fraîcheur)
│             members/ · profile/ · announcements/ · settings/ (logo, contraste) · bot-status/ (signal de vie, nettoyage) · text · version
│             contributions/ (montants, périodes, hiérarchie, service) · templates/ (modèles de permissions) · permissions/templates.ts
├─ apps/
│  ├─ web/       @robrun/web  — Next.js : pages, routes API, garde d'autorisation, UI
│  └─ bot/       @robrun/bot  — discord.js : événements -> base ; boucle de réconciliation
├─ test-support/ — faux Discord (TESTS UNIQUEMENT), helpers de base de test
├─ Dockerfile · docker-compose.yml · .env.example
```

Principes :

- **Services indépendants, données et règles partagées.** Web et bot ne s'appellent jamais ; ils communiquent par la base
  PostgreSQL et par Discord. Toute règle métier partagée (permissions, synchronisation, fraîcheur) va dans `@robrun/core`.
- Le point d'entrée santé `/api/health` est public et ne renvoie que `{status:'ok'}` (503 si la base est KO) : il sert au
  healthcheck Docker et à `npm run doctor`. N'y ajouter aucune information.
- Les paquets `@robrun/*` sont consommés **en TypeScript source** (`main: src/index.ts`) : Next les transpile
  (`transpilePackages`), le bot tourne via `tsx`, Vitest les lit directement. Pas d'étape de build intermédiaire.
- Chaque service charge sa **propre config validée** (`loadWebConfig` / `loadBotConfig`, Zod) et ne reçoit que les
  variables nécessaires (le bot n'a ni secret client ni secret de session).

## Modèle de sécurité (non négociable)

1. **Discord est la source de vérité des rôles.** `User.roleIds` n'est qu'un cache ; `User.rolesVerifiedAt` dit quand il a
   été confirmé. Les permissions ne sont **jamais figées dans la session** : elles sont recalculées à chaque requête.
2. **Identifiants = snowflakes** (toujours des `String`, jamais `number`). Jamais de nom de rôle comme clé. Tout
   identifiant venant d'une requête est validé (`isSnowflake`) avant usage, y compris dans les URL d'appel Discord.
3. **Refus par défaut.** Une permission n'existe que si elle est dans le catalogue ET octroyée à un rôle détenu.
   `computeEffectivePermissions` est la seule fonction qui calcule des droits.
4. **Fraîcheur** (`access/resolve.ts`, `policyFor`) : **aucune tolérance** sur des données périmées. Permission ordinaire →
   cache accepté **60 s max** (`PERMISSIONS_MAX_AGE_SECONDS`, plafond 60) ; permission **sensible** (`sensitive: true`) →
   **10 s** par défaut (`SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS`, 0..60, jamais > ordinaire) ; **mutation sensible** →
   vérification **en direct** (`fresh`). Au-delà, revérification Discord ; si elle est impossible → « non vérifié » = aucun
   privilège (503). Toute erreur Discord (réseau, 5xx, 429 long, 401/403 du jeton bot, disjoncteur ouvert) = non vérifié.
   Appels dédupliqués (single-flight) et protégés par un disjoncteur. `PERMISSIONS_STALE_GRACE_SECONDS` n'existe plus.
   Le bot **invalide** le cache (`rolesVerifiedAt = null`) à tout événement non traitable, à chaque (re)connexion de la
   passerelle et à la suppression d'un rôle non traitée ; le départ/l'exclusion d'un membre **révoque ses sessions**.
5. **Contrôle côté serveur partout.** Page privée → `requirePage()` / `requireRoute()` **dans chaque page** (les layouts
   Next ne se ré-exécutent pas à chaque navigation : ne jamais s'y fier). Route API → `guardApi()` avec la liste
   complète des permissions requises. Le middleware ne fait que du confort (redirection sans cookie + CSP à nonce).
6. **Table de routes unique** `apps/web/src/lib/routes.ts` : sert à la barre latérale ET aux gardes. Ajouter une page =
   une entrée dans `ROUTES` + `requireRoute('/chemin')` dans la page.
7. **Requêtes modifiantes** : `guardApi({ mutate: true })` impose contrôle `Origin` (même origine) + jeton CSRF
   (`x-csrf-token`, HMAC lié à la session) + limitation de débit par utilisateur. Les cookies sont `HttpOnly`,
   `SameSite=Lax`, `Secure` + préfixe `__Host-` en production.
8. **OAuth2** : `state` aléatoire lié à un cookie, vérifié avant tout ; scopes `identify` + `guilds.members.read`
   uniquement ; le jeton d'accès utilisateur n'est **jamais stocké** (utilisé puis révoqué). La base ne contient que
   le HMAC du jeton de session.
9. **Anti-élévation et hiérarchie** (`permissions/delegation.ts`, `permissions/hierarchy.ts`,
   `admin/role-permissions.ts`) : on ne peut accorder/retirer que des permissions qu'on détient ; on ne peut modifier
   qu'un rôle **strictement inférieur** (position Discord, relue EN DIRECT à chaque édition) à son rôle le plus haut ; une
   édition qui retirerait à l'acteur sa propre permission effective est refusée (`permissionsLostByActor`). Le tout
   s'exécute dans UNE transaction sous `pg_advisory_xact_lock` (`lockPermissionWrites`, aussi pris par
   `handleRoleDeleted`) : pas de mise à jour perdue. Les tentatives bloquées sont auditées (`permission.hierarchy_blocked`,
   `permission.escalation_blocked`, `permission.self_modification_blocked`). Les administrateurs principaux
   (`ADMIN_DISCORD_USER_IDS`, plusieurs identifiants séparés par des virgules ; ancienne `ADMIN_DISCORD_USER_ID` toujours acceptée) détiennent chacun tout le catalogue et échappent à la hiérarchie, tant qu'ils sont membres du serveur ; cette
   liste n'est modifiable que par la configuration (voir « Conventions de la phase 5.1»). **Toute nouvelle écriture de permissions passe par
   `setRolePermissions`** ; ne jamais écrire `RolePermission` ailleurs.
10. **Audit** : tout changement de permissions, rôle supprimé/renommé, départ de membre, connexion/refus est écrit dans
    `AuditLog` (ajout seul, dans la même transaction que le changement). Jamais de secret dans `details`. L'immuabilité
    est **appliquée par la base** (trigger `AuditLog_append_only` : UPDATE/DELETE refusés) et le rôle PostgreSQL restreint
    `robrun_app` (utilisé par web et bot en Docker) n'a que SELECT/INSERT sur ce journal, aucun droit sur
    `_prisma_migrations`, ni DDL/TRUNCATE. Seul le service `migrate` utilise le propriétaire.
11. **Limitation de débit** (`packages/core/src/rate-limit.ts`) : fenêtre locale en mémoire PUIS compteur partagé PostgreSQL
    (`RateLimitBucket`, une requête atomique, fenêtre glissante pondérée) : correct avec plusieurs instances web, sans
    Redis. Repli sur le local seul uniquement si la base est en panne. Purge opportuniste + par la réconciliation du bot.
12. Aucune variable `NEXT_PUBLIC_*` pour un secret. `import 'server-only'` en tête de tout module serveur du web.

## Conventions

- **Interface et messages utilisateur en français**, y compris erreurs API (`{ erreur: 'code_snake', message: 'Texte FR' }`).
  Codes d'erreur d'URL (`?erreur=`, `?raison=`) via **liste blanche** (`lib/messages.ts`), jamais de texte reflété.
- Code, identifiants, commits : le code est en anglais technique avec commentaires en français (style existant).
- **Ajouter une permission** : une entrée dans `PERMISSION_DEFINITIONS` (`packages/core/src/permissions/catalog.ts`),
  convention `ressource.action` (`view|create|update|delete|manage|access`), `sensitive: true` pour tout ce qui écrit,
  administre ou expose des données d'autres membres. Aucune migration : les octrois sont des chaînes. Puis l'utiliser
  dans `ROUTES` et/ou `guardApi`.
- **Ajouter une route API privée** : handler framework-agnostique dans `apps/web/src/server/handlers/` (`(deps, req)` →
  `Response`), fichier `route.ts` minimal qui appelle `getDeps()`. Toujours `guardApi`. Valider le corps avec Zod
  `.strict()`, borner la taille, rejeter l'inconnu, répondre `Cache-Control: no-store`.
- **Ajouter un modèle** : `packages/db/prisma/schema.prisma` puis `npm run db:migrate:dev -- --name <nom>` ; commiter la
  migration. Les services reçoivent le client Prisma (type `Db`/`PrismaClient`) en paramètre.
- **En-têtes HTTP statiques** (`apps/web/next.config.ts`) : Next fusionne les règles `headers()` qui correspondent à une même URL et la
  dernière valeur l'emporte. Les règles doivent rester **disjointes** (test `headers.test.ts`) : les routes `/api/auth/*` servent
  `Referrer-Policy: no-referrer` (le retour OAuth2 porte `code` et `state`), toutes les autres `strict-origin-when-cross-origin`.
- **Scripts npm portables (Windows)** : ne jamais appeler `node_modules/.bin/<outil>` (shim shell sous Windows) ; pointer le
  fichier JS réel (`node_modules/next/dist/bin/next`, `tsx/dist/cli.mjs`, `prisma/build/index.js`). `.gitattributes` impose LF.
- **Écritures sensibles** : transaction Prisma + `writeAudit(tx, …)` dans la même transaction.
- Appels Discord : uniquement via `DiscordClient` (limites de débit, délais, erreurs typées, validation de réponse).
  `DiscordUnavailableError` = « non vérifié ».
- Pas de dépendance ajoutée sans nécessité ; vérifier `npm audit --omit=dev` après tout ajout.
- Pas de `any` ni de contournement de type ; `strict` + `noUncheckedIndexedAccess` sont actifs.

## Conventions de la phase 2 (membres, annonces, configuration, bot)

- **Permissions** : 10 clés ajoutées (`members.view`, `members.details.view`, `profile.update`, `announcements.*`, `settings.view|manage`,
  `bot.status.view`). **Jamais accordées automatiquement** aux rôles existants (ni par migration, ni par code). Les helpers de tests
  partagés ne leur en donnent pas : `setupPhase2()` (`apps/web/test/phase2-helpers.ts`) crée des rôles de test dédiés.
- **Toute restriction est côté serveur.** `guardApi({ required, anyOf?, consider?, … })` : `anyOf` = au moins une permission, `consider` =
  permissions vérifiées (même fraîcheur) servant à choisir la forme de la réponse sans être exigées. DTO filtrés à la source
  (le DTO de base n'a ni ID Discord, ni bio, ni dates, ni permissions) ; tris/recherche détaillés ignorés sans `members.details.view`.
- **Annonces** : visible = non archivée, publiée, non expirée et (aucun rôle visé OU détenteur d'un rôle visé). États calculés à la
  lecture. Concurrence optimiste (`version`, 409 `conflit_version`). Jamais envoyées sur Discord. Jamais supprimées (archivage).
- **Journal d'audit** des actions de la phase 2 : catégorie `SYSTEM`, **noms de champs seulement, jamais le contenu**.
- **Signal de vie du bot** (`BotHeartbeat`, ligne unique, `now()` PostgreSQL) : jamais vu ou > 90 s ⇒ `unknown` (jamais « connecté ») ;
  erreur de synchronisation nettoyée à l'écriture ET à la lecture (`bot-status/sanitize.ts`).
- **Textes** : titres/pseudos refusent (422) les caractères bidirectionnels/invisibles/de contrôle ; contenus et bio sont nettoyés.
- **Thème** : couleur principale hexadécimale, contraste ≥ 3:1 sur le fond sombre ; appliquée par variables CSS (`--color-crimson`…) ;
  layout racine `force-dynamic`. Logo : PNG/JPEG/WebP uniquement, en-tête vérifié, servi `sandbox` avec ETag.
- **« Jamais connecté » ≠ présence Discord** : `firstLoginAt` n'est fixé qu'à une vraie connexion au site (y compris pour un membre déjà
  connu par la synchronisation) ; ne jamais présenter une date de connexion au site comme une présence en ligne.
- Essai navigateur manuel : `test-support/browser-trial.cjs` (Playwright, faux Discord HTTP, flux OAuth2 complet, **aucun contournement**).

## Conventions de la phase 3 (contributions, modèles de permissions)

- **Permissions** : `contributions.view|history.view|leaderboard.view|create|correct`, toutes sensibles, **jamais accordées automatiquement** (ni migration, ni code, ni modèle appliqué
  sans action explicite). `setupPhase3()` (`apps/web/test/phase3-helpers.ts`) crée des rôles de test avec les droits des modèles. Total, historique et classement sont **trois droits distincts** ;
  `getMemberContributionView` ne calcule une section que si l'appelant l'a demandée (le handler l'active selon ses permissions). Corriger/annuler exige `correct` **et** `history.view`.
- **Montants** : `NUMERIC(24,0)`, **chaîne** dans l'API et les DTO, `BigInt` pour valider (`parseAmount`), sommes/rangs en SQL. **Jamais de `Number` ni de `parseFloat` sur un montant**
  (le front ne fait que grouper la chaîne, `lib/money.ts`). Bornes : 1..10¹⁵.
- **Contributions immuables, appliquées par la base** : trigger `Contribution_guard` (pas de DELETE, champs d'origine immuables, annulée = figée, toute modification = `version+1` + révision),
  `ContributionRevision` en ajout seul, rôle `robrun_app` sans DELETE/UPDATE sur l'historique (`01-app-role.sh` + CI). **Jamais de suppression** : annulation avec motif. Une modification
  insère la **révision d'abord** puis met à jour (`revise` dans `contributions/service.ts`). Toute nouvelle écriture sur ces tables passe par ce service.
- **Hiérarchie des contributions** (`contributions/access.ts`) : propriétaire exempté ; pas de don/correction sur soi-même ; rang **strictement supérieur** au plus haut rôle du donateur ;
  positions et rôles du donateur relus **en direct** sur Discord (`authoritativeDecision`), Discord injoignable = 503. L'affichage (`capabilities`) n'est qu'indicatif.
- **Idempotence** : toute création porte une `idempotencyKey` (16–64 car.) unique par enregistreur ; même clé + mêmes données = même don (200), autres données = 409.
- **Périodes** : fuseau du clan `Europe/Paris` (`contributions/period.ts`), semaine = lundi→lundi, fin personnalisée incluse ; classement sur la **date du don**, rang ex æquo (`RANK`).
- **Modèles** : défauts en code (`permissions/templates.ts`), personnalisation stockée (`PermissionTemplate`, versionnée) ; **Membre = consultation seule** (validé serveur). L'application à un rôle
  passe par `setRolePermissions` (hiérarchie, anti-élévation, audit) : ne jamais écrire `RolePermission` ailleurs. Ne jamais créer de rôle Discord ni attribuer de rôle à un membre.
- **Audit** (catégorie `SYSTEM`/`PERMISSIONS`, identifiants et noms de champs seulement, jamais montants ni commentaires) : `contribution.created|corrected|cancelled|hierarchy_blocked|self_blocked`,
  `template.updated|applied|escalation_blocked`.
- **Pas de mesure d'activité** : les dons ne sont jamais présentés comme une mesure exhaustive ; aucune sanction automatique pour faible contribution ; aucune intégration d'argent réel ni d'API ROB RUN.
- Essai navigateur : voir « Conventions du complément de la phase 3 » (**réinitialiser la base entre deux passages**) ; le faux Discord de test crée Capitaine, Officier, Fondateur et des transactions de démonstration.

## Conventions du complément de la phase 3 (comptabilité, rôles financiers réels)

- **Catégorie** : `Contribution.kind` (`CONTRIBUTION` = argent rapporté au clan, `EXPENSE` = argent dépensé/fourni par le clan au joueur ; **jamais une dette contractuelle**). Immuable (trigger
  `Contribution_guard`), défaut `CONTRIBUTION` (l'API sans `kind` reste compatible). Mêmes 5 permissions `contributions.*` pour les deux catégories ; même hiérarchie, idempotence (une clé rejouée avec
  une autre catégorie = 409), corrections/annulations (motif obligatoire, original conservé). L'ancien `/api/contributions/leaderboard` ne compte que `CONTRIBUTION`.
- **Calculs** (`packages/core/src/contributions/finance.ts`, **BigInt exact, jamais de flottant**) : `net = rapporté − dépensé` ; `ratio = rapporté ÷ dépensé` chaîne décimale 4 chiffres (demi-supérieur).
  Cas limites : rapporté > 0 sans dépense → `ratioKind='infinite'` (affiché « ∞ — aucune dépense ») ; rapporté 0 et dépenses > 0 → ratio 0 ; aucune transaction → `unclassified` (« non classé ») ;
  montants identiques → ratio 1, `balanced`. Aucune division par zéro. **Seules les transactions ACTIVES comptent** : une correction remplace le montant, une annulation retire la ligne, rien n'est compté deux fois.
- **Classement** : tri par défaut `ratio` desc (infinis en tête) puis `net` desc ; comparaison **exacte par produits croisés** ; tris `net|earned|spent|count` ; rang calculé **avant** la recherche ; joueurs sans
  transaction listés à part (`unclassified`, membres présents sur le serveur) ; périodes `today|week|month|all|custom` (Europe/Paris) appliquées aux contributions **et** aux dépenses.
- **Tableau de bord** (`GET /api/finance/dashboard`, `contributions.view`) : les classements (meilleurs contributeurs, rentabilité) ne sont calculés que si `contributions.leaderboard.view` est aussi détenue.
  Le bilan net **n'est jamais présenté comme la caisse réelle du clan** (avertissement permanent ; aucune clé « solde/caisse » dans l'API).
- **Rôles financiers réels** (`packages/core/src/finance-roles/`) : `FINANCE_ROLES` (identifiants uniquement, jamais de nom). `inspectFinanceRoles`/`applyFinanceRoles` (`GET/POST /api/admin/finance-roles`,
  `admin.access` + `permissions.manage`) exigent la présence du rôle sur le **serveur configuré** (lue en direct ; Discord injoignable = 503), refusent @everyone et les rôles gérés, ajoutent
  `FINANCE_MANAGER_PERMISSIONS` (= modèle Capitaine, **aucune** permission d'administration) via `setRolePermissions` (hiérarchie, anti-élévation, audit). **Rien n'est appliqué automatiquement.**
- **UI** : `finance-ui.tsx` (indicateurs, `PeriodBar`, ratio/net/statut), `leaderboard-view.tsx` (`/classement`, rentabilité), `finance-dashboard.tsx` (`/finances`), `finance-roles-admin.tsx` (panneau admin).
  Boutons distincts « Ajouter de l'argent rapporté » / « Ajouter de l'argent dépensé » (`contributions-panel.tsx`).
- Essai navigateur : `test-support/browser-trial-phase3.cjs` (base fraîche obligatoire) ; le faux Discord utilise les **vrais identifiants** Capitaine/Officier **sans permissions d'office** (le fondateur les applique dans l'essai).

## Conventions de la phase 3.1 (rôle Recrue)

- **Recrue = lecture seule des finances** : `FINANCE_READER_PERMISSIONS` (`permissions/templates.ts`, valeur fixe) = `dashboard.view`, `members.view`, `contributions.view`, `contributions.leaderboard.view`. **Jamais** d'historique détaillé
  (`contributions.history.view` expose motifs/commentaires/responsables), de détail des membres, d'écriture ni d'administration. Les droits restent **additifs** : un rôle n'est jamais un refus (Recrue + Capitaine = droits du Capitaine).
- **Identifiants officiels** (jamais de noms) : Capitaine `1571924444367028272`, Officier `1571926147065847938` (`FINANCE_ROLES`, inchangés), Recrue `1571926243769581578` (`RECRUIT_ROLE`, **hors** de `FINANCE_ROLES` : le contrat existant des responsables ne change pas).
- **Application explicite** : `inspectRecruitRole` / `applyRecruitRole` (`finance-roles/index.ts`) ; `POST /api/admin/recruit-role` exige `admin.access` + `permissions.manage`, `{confirm:true}` (422 sinon), `removeIncompatible` pour retirer les permissions incompatibles
  (écriture/administration ou consultation sensible hors jeu de la Recrue ; refus `incompatible` sans cette confirmation). Présence du rôle sur le **serveur configuré** vérifiée en direct. Passage obligatoire par `setRolePermissions`. Audit `finance_role.recruit_applied`.
- `GET /api/admin/finance-roles` renvoie `roles` (responsables) + `recruit` ; le panneau (`finance-roles-admin.tsx`) affiche les trois rôles avec un récapitulatif de confirmation.
- Essai navigateur : `test-support/browser-trial-phase3-1.cjs` (base fraîche + `psql` du rôle Recrue avec 2 permissions incompatibles, voir l'en-tête du script ; **tuer `next dev` avant de recréer la base**). Le faux Discord porte le rôle Recrue réel (position 2) et les comptes « Pousse » (Recrue) et « Hybride » (Recrue + Capitaine).

## Conventions de la phase 4 (commandes Discord)

- **Source unique** : `packages/core/src/discord-commands/catalog.ts` (nom, options, droits du SITE exigés, écriture, publiable). Enregistrement, contrôle d'accès, `/aide` et panneau en dépendent. **Aucune nouvelle permission** (le catalogue restait à 20 en phase 4 ; 25 depuis la phase 5) : l'administration des commandes utilise `admin.access` + `settings.view`/`settings.manage`.
- **Aucune règle métier dans le bot** : `apps/bot/src/commands/handler.ts` ne dépend pas de discord.js (interfaces) ; il appelle `views.ts` / `transactions.ts` de core, qui appellent les services de la phase 3. La décision d'autorité (hiérarchie, propriétaire, soi-même) est **partagée** (`contributions/authority.ts`), jamais recopiée.
- **Droits recalculés à chaque utilisation** (`authorizeCommand` → `resolveAccess` + `policyFor`) : lecture sensible ≤ 10 s, écriture **en direct** ; Discord injoignable ⇒ refus. Commande désactivée ⇒ refus, même pour le propriétaire.
- **Réponses éphémères par défaut ; toute erreur est privée.** Publication seulement pour `profil`, `classement`, `finances`, `site`, SI l'administrateur l'a autorisée (`DiscordCommandSetting.allowPublic`) ET l'utilisateur passe `publier:true`. Jamais pour `historique`, `rapporte`, `depense`, `aide`. Mentions neutralisées (`allowedMentions.parse = []`).
- **Écriture = aperçu → confirmation** : intention en base (`DiscordPendingAction`, id = id d'interaction, 2 min), réclamation atomique pending→confirmed, seul l'auteur confirme, revérification complète (droits en direct, commande active, hiérarchie, membre présent), clé d'idempotence `dc-<id>`, audit `via: 'discord'`. L'échec transitoire `unverifiable` ne ferme pas l'intention.
- **Enregistrement** (`syncGuildCommands`) : remplacement en bloc (PUT) sur le serveur configuré uniquement, idempotent par empreinte (`commandsHash`), `requestedAt` pour la réinstallation, statut + dernière erreur **sans jeton**. Lien d'invitation : `bot applications.commands`, `permissions=0`, **jamais Administrateur**.
- **Code importé par un composant client** : ne jamais importer l'index de `@robrun/core` (il exporte du code Node comme `node:crypto`) ; utiliser un chemin direct (`@robrun/core/src/settings/contrast`). Seul `npm run build` détecte ce défaut (tsc et vitest passent) : **toujours le lancer**.
- Tests : `apps/web/test/phase4-*.ts` (helpers : faux serveur, personnes, `FakeSlash`/`FakeButton`). Les tests du bot vivent dans `apps/web/test` (le tsconfig du bot n'a pas l'alias `@/`).
- Base de test avec le rôle restreint : après une nouvelle migration, accorder les droits DML sur les nouvelles tables à `robrun_app` dans la base de test (en production, les privilèges par défaut de `docker/postgres-init/01-app-role.sh` s'en chargent).

## Conventions de la phase 5 (banque et trésorerie)

- **Solde dérivé, jamais copié** : `solde = montant déclaré (initialisation courante) + Σ contributions ACTIVES (CONTRIBUTION +, EXPENSE −) + Σ opérations collectives ACTIVES (IN +, OUT −, régularisations incluses)`, en ne comptant que ce qui est daté **à partir** de `TreasuryInitialization.effectiveAt` (borne incluse). Aucune écriture dans `Contribution` ou copie dans `TreasuryEntry` : une correction/annulation de contribution met le solde à jour sans rien faire d'autre, et un double comptage est structurellement impossible. Code : `packages/core/src/treasury/` (`summary.ts` : `computeFlows`/`computeBalance`/`getTreasurySummary`).
- **Initialisation** (`initialization.ts`) : ajout seul (la plus récente fait foi, les anciennes restent), idempotente, audit `treasury.initialized|reinitialized`. **Les écritures collectives exigent une caisse initialisée** (`not_initialized`).
- **Opérations collectives** (`entries.ts`) : `INCOME`/`EXPENSE` avec catégorie active du **même sens** (trigger SQL + contrôle applicatif), montant entier 1..10¹⁵ (`NUMERIC(24,0)`, chaînes/`BigInt`, jamais `number`), `version` optimiste, révisions en ajout seul, annulation définitive (motif 5–300). Anti-doublon : clé d'idempotence 16–64 car., unique **par auteur**.
- **Rapprochement** (`reconcile.ts`) : l'aperçu n'écrit rien ; l'enregistrement exige `expectedComputed` (solde vu à l'aperçu, sinon `balance_changed`) ; régulariser = opération `ADJUSTMENT` **distincte et immuable** avec motif obligatoire ; l'historique n'est jamais réécrit. Sérialisation par verrou consultatif `pg_advisory_xact_lock(5201005001)` (`lock.ts`) pour toute écriture qui modifie le solde.
- **Permissions** (toutes sensibles, indépendantes) : `treasury.view`, `treasury.history.view`, `treasury.create`, `treasury.correct` (exige AUSSI `history.view`), `treasury.reconcile` (autorité du fondateur : initialisation, rapprochement, catégories). Le catalogue compte **25** permissions. **Rien n'est accordé d'office** : `inspectTreasuryRoles`/`applyTreasuryRoles` (`roles.ts`, `POST /api/admin/treasury-roles`, `admin.access` + `permissions.manage`, `{confirm:true}`) ajoutent `view/history.view/create/correct` à Capitaine et Officier et complètent le modèle Fondateur (5). **La Recrue n'est jamais élargie** (elle n'a pas accès à la banque).
- **Historique** : les lignes de contributions respectent les droits existants (nom du joueur : `contributions.view` ; commentaire et auteur : `contributions.history.view`) — y compris la **recherche**, qui ne peut pas deviner une donnée masquée.
- **Commandes Discord** : `/banque` (`treasury.view`, publiable si l'administrateur l'autorise), `/recette` et `/decaissement` (`treasury.create`, jamais publiques) via `treasury-views.ts` / `treasury-transactions.ts` (table `DiscordTreasuryPending`, clé `dct-<id>`, même schéma aperçu → confirmation que la phase 4, préfixe de bouton `rt:`). La saisie assistée de la catégorie (`Events.InteractionCreate` → `isAutocomplete`) ne renvoie que des catégories actives du bon sens à un utilisateur autorisé. Aucun système de prêt ni de demande d'argent (règles métier non validées).
- **Tests** : `apps/web/test/phase5-*.ts` (cœur, API, Discord) ; oracle SQL indépendant du solde dans `phase5-helpers.ts`. `test-support/db.ts` ré-insère les catégories par défaut après chaque vidage (comme la migration).
- Essais navigateur : `test-support/browser-trial-phase5.cjs` (Banque + section « Commandes Discord » de la phase 4 ; base **fraîche** ; faux Discord ; captures `docs/captures-phase-5/`).

## Conventions de la phase 5.1 (plusieurs administrateurs principaux)

- **Source unique** : `packages/core/src/principal-admins.ts` (`resolvePrincipalAdmins`, `isPrincipalAdmin`). Configuration web : `adminDiscordUserIds` (≥ 1 obligatoire, le site refuse de démarrer sinon) ; bot : `ownerDiscordIds` (facultatif). `ownerDiscordId` (bot) n'est qu'un champ de compatibilité (premier identifiant) : **ne pas l'utiliser**.
- **Variables** : `ADMIN_DISCORD_USER_IDS` (virgules, 17–20 chiffres, 20 au plus, doublons supprimés, virgule finale tolérée) ; l'ancienne `ADMIN_DISCORD_USER_ID` seule reste valable. **Si les deux existent, la liste fait foi et l'ancienne est IGNORÉE** (jamais d'union : retirer quelqu'un de la liste doit suffire). Un élément invalide invalide **toute** la liste (échec fermé) ; les messages ne contiennent jamais la valeur.
- **Appartenance au serveur obligatoire** : jamais de test d'identifiant sans appartenance. `resolveAccess` renvoie `not_in_guild` avant de calculer `isOwner` ; la connexion vérifie le membre ; la vue des permissions et la fiche membre exigent `inGuild`. Discord injoignable = aucun privilège (comme pour tout le monde).
- **Jamais modifiable depuis le site ni Discord** : aucune table, route, commande ni composant ne lit ou n'écrit la liste (test d'analyse statique `phase51-admins.test.ts`). Changer le `.env` puis redémarrer web ET bot.
- **Traçabilité** : `isOwner` n'est qu'un booléen d'autorité ; chaque écriture (audit, contributions, trésorerie) porte l'identifiant et le pseudo de l'**auteur réel**. Ne jamais journaliser « administrateur » de façon anonyme.
- **Appels** : `ResolveDeps`/`CommandEnv` prennent `ownerDiscordIds: readonly string[]` ; `guardApi` passe `deps.config.adminDiscordUserIds`. Docker Compose : `ADMIN_DISCORD_USER_IDS: ${ADMIN_DISCORD_USER_IDS:-${ADMIN_DISCORD_USER_ID:?…}}` (l'un des deux est obligatoire).
- **doctor** : un contrôle d'appartenance **par administrateur** (échec seulement si aucun n'est présent, avertissement sinon), avertissement si l'ancienne variable est ignorée, refus des valeurs d'exemple.

## Commandes

```bash
npm install                      # génère aussi le client Prisma (postinstall)
npm run db:migrate:dev           # migrations en développement (DATABASE_URL requis)
npm run db:migrate:status        # état des migrations (lecture seule)
.\scripts\demarrer.ps1           # Windows : contrôles + base + migrations + site + bot (jamais d'écrasement de .env ni de suppression de données)
npm run dev:web                  # http://localhost:3000
npm run dev:bot                  # bot Discord (jeton + intent « Server Members » requis)
npm run doctor                   # diagnostic de mise en service (jamais de secret affiché)
npm run format:check | lint | typecheck | build
npm run check                    # format:check + lint + typecheck + tests + build (identique à la CI)
TEST_DATABASE_URL=postgresql://…/robrun_test npm test   # base dont le nom contient « test » (elle est vidée !)
```

CI : `.github/workflows/robrun-ci.yml` (à la racine du dépôt, seul fichier hors `robrun/`) : format, lint, typecheck, tests
(PostgreSQL de service), tests web sous le rôle restreint, build, `npm audit --omit=dev --audit-level=high`.

**Qualité** : ESLint (config à plat, règles typées `recommendedTypeChecked` + règles de sécurité sur les promesses) et Prettier sont **bloquants**. Ne désactivez pas
une règle pour faire passer une vérification : corrigez le code. Les seules dérogations sont ciblées et commentées dans
`eslint.config.mjs` (`no-console` pour `scripts/**` et `doctor/**`). `exactOptionalPropertyTypes` est volontairement
désactivé (incompatibilités de typage Prisma/DOM, 17 erreurs hors de notre code) : voir le rapport 1.1.

## Tests

- Vitest, **PostgreSQL réel** (migrations appliquées par `test-support/global-setup.ts`) ; refuse une base sans « test »
  dans son nom.
- `test-support/fake-discord.ts` simule l'API Discord **en mémoire** (injectée via `fetch`). `fake-discord-server.ts` la
  sert en HTTP pour des essais navigateur en `next dev` (la surcharge `DISCORD_API_BASE_URL` est refusée en production).
  Ces outils **ne remplacent pas** un test avec de vrais identifiants Discord.
- Toute nouvelle route protégée doit avoir des tests : non connecté (401), sans permission (403), CSRF/origine,
  validation d'entrée, et — si sensible — Discord indisponible (503) et rôle retiré pendant la session.
- Technique « mutation » (phases 1 et 1.1) pour valider les tests : désactiver une garde (state, CSRF, origine,
  anti-élévation, hiérarchie, verrou, fraîcheur, limiteur partagé, invalidation par le bot, expiration) et vérifier qu'au
  moins un test échoue.
- État : **802 tests** (phase 5.1 : `principal-admins`, `doctor-admins`, `phase51-admins` = 63) ; avant la phase 5.1 : **739 tests** (phase 5 : `phase5-*` = 113) ; avant la phase 5 : **626 tests** (phase 4 : `phase4-commands-read/write`, `phase4-registration-admin` = 97 ; mutations documentées au rapport §6) ; avant la phase 4 : **528 tests** (phase 3.1 : `phase3-recrue.test.ts`, `recruit-role.test.ts`) ; avant la phase 3.1 : **500 tests** (dont `phase3-audit.test.ts` : audit final, oracle `BigInt` indépendant, matrice acteur × cible, mutations ciblées documentées au rapport §10) — détail : (phase 3 : `phase3-*.test.ts` côté web, `packages/core/test/phase3*.test.ts` ; complément : `phase3-finance.test.ts`, `finance.test.ts`, `phase3-finance-migration.test.ts`). Un test dont le résultat dépend de l'horloge (`env.deps.now()` avance en temps réel) doit fixer ses dates.
- Variables de test facultatives : `TEST_APP_DATABASE_URL` exécute le code applicatif des tests web avec le rôle
  restreint (la préparation reste faite par le propriétaire).
- **Ne jamais présenter un test simulé comme une validation Discord réelle** : le faux Discord ne prouve pas le
  comportement de l'API réelle (intents, limites, positions). La validation réelle est le §11 de
  `docs/GUIDE-INSTALLATION.md`.

## Limitations connues (à traiter dans les phases suivantes si besoin)

- **Aucune validation avec un vrai Discord** n'a été faite (le bac à sable bloque discord.com et n'a pas d'identifiants) :
  parcours OAuth2, intents, positions de rôles et événements du bot ne sont vérifiés que contre le faux Discord.
- Les images Docker n'ont pas été construites. La CI GitHub Actions **a tourné et est verte** (dernier run audité : commit `38ce36d`) mais avec le faux Discord. `cancel-in-progress` annule les runs d'une même branche poussée en rafale : ne pas y voir un échec.
- Le rôle restreint `robrun_app` est créé à l'initialisation d'un volume vierge ; pour un volume existant, rejouer le même
  script idempotent et non destructif `docker/postgres-init/01-app-role.sh` (guide §12). Son comportement est testé
  (`packages/core/test/app-role-script.test.ts`) ; l'exécution via Docker n'a jamais été faite.
- Le limiteur partagé coûte une requête SQL par appel limité ; à remplacer par Redis seulement si la charge l'exige.
- Les permissions « effectives » reposent sur les positions Discord lues à chaque édition : pas de verrou côté Discord
  entre la lecture et l'écriture (fenêtre de quelques ms, acceptée).
- **Phase 2** : l'URL d'avatar contient l'ID Discord (format du CDN) : `members.view` seul permet de déduire l'ID des membres ayant un avatar
  personnalisé (proxifier les avatars si cela compte). Script `scripts/demarrer.ps1` jamais exécuté sous Windows ni analysé par PowerShell.
- Avatar : si `cdn.discordapp.com` est injoignable, l'image est simplement cassée (pas de repli client).
- **Phase 3** : montants entiers uniquement (10¹⁵ max) ; libellé « pièces » = placeholder ; un capitaine ne peut pas corriger les dons d'un pair (le fondateur le peut) ; annulation définitive ;
  l'historique expose commentaires/enregistreurs/motifs à tout détenteur de `history.view` ; jamais testé avec un vrai Discord (hiérarchie en direct vérifiée sur le faux seulement).
- Non retenu (documenté dans le rapport 1.1) : liaison de session à l'User-Agent, CSP sans `style-src 'unsafe-inline'`.
