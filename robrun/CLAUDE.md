# CLAUDE.md — ROB RUN

Plateforme web privée + bot Discord pour le jeu ROB RUN. Ce fichier ne contient que l'**essentiel** : architecture, **règles critiques**
(sécurité, intégrité des données, permissions), commandes. Les conventions détaillées par phase vivent dans le skill
**`rob-run-conventions`** (`.claude/skills/rob-run-conventions/`) : le charger **avant de toucher** au domaine concerné
(contributions, banque, commandes Discord, administrateurs, permissions, tests…) et le mettre à jour quand une convention change.

> Contexte du dépôt : le projet vit dans le sous-dossier `robrun/` (le reste du dépôt est un ancien site Gatsby sans
> rapport, à ne pas toucher). Toutes les commandes ci-dessous s'exécutent depuis `robrun/`.

## État d'avancement

- **Phases 1 → 5.1 faites** : infrastructure/OAuth2/RBAC (1), membres et annonces (2), contributions et comptabilité individuelle (3, 3.1 rôle Recrue), commandes Discord (4), **banque et trésorerie** (5), **plusieurs administrateurs principaux** (5.1), **annonces publiées sur Discord par le bot** (6, `docs/ANNONCES-DISCORD.md` : confidentialité des annonces ciblées vérifiée à chaque envoi, mentions explicites, migration additive), **pages légales publiques** (6.1 : `/conditions-utilisation`, `/confidentialite`, coordonnées via `LEGAL_PUBLISHER_NAME`/`LEGAL_CONTACT_EMAIL`). Rapports : `docs/RAPPORT-PHASE-*.md`. Historique détaillé : skill `rob-run-conventions` → `references/etat-avancement.md`.
- **Les fonctionnalités métier du jeu (clans, ressources, opérations, diplomatie) n'existent PAS.** Ne pas en ajouter, ne
  pas inventer d'API ROB RUN, ne pas interagir avec le processus du jeu, sans demande explicite.
- Le flux OAuth2 réel n'a **jamais été exécuté avec de vrais identifiants Discord**. Ne jamais prétendre le contraire ni
  ajouter de contournement de connexion (« dev login », « fake user »…). Le faux Discord ne remplace pas un test réel.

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

## Règles critiques (résumé ; détail et justification dans le skill `rob-run-conventions`)

**Permissions**
- Le catalogue compte 45 permissions (dont `departures.plan`, sensible : planifier le départ collectif ;  `privacy.manage`, sensible : RGPD ; `reminders.manage`, sensible : rappels privés ; `wiki.view` ordinaire, `wiki.edit` et `wiki.manage` sensibles : encyclopédie) ; toute permission ajoutée est **sensible** si elle écrit/administre/expose des données d'autres membres, et n'est **jamais accordée automatiquement** (ni migration, ni code, ni modèle appliqué sans action explicite et confirmation). Les droits sont additifs ; la **Recrue** n'est jamais élargie (lecture seule des finances, pas de banque).
- Toute écriture de `RolePermission` passe par `setRolePermissions` (hiérarchie, anti-élévation, verrou, audit). Ne jamais créer de rôle Discord ni attribuer de rôle à un membre.
- Droits **recalculés à chaque requête/commande** ; sur le site, `guardApi`/`requirePage`/`requireRoute` partout ; au bot, `authorizeCommand`. Discord injoignable ⇒ refus (503), jamais de privilège par défaut.
- **Administrateurs principaux** : liste **uniquement** dans l'environnement (`ADMIN_DISCORD_USER_IDS`, la liste prime sur `ADMIN_DISCORD_USER_ID`, un élément invalide invalide tout), appartenance au serveur **obligatoire**, jamais lisible/modifiable depuis le site ou Discord, **traçabilité individuelle** (jamais d'acteur anonyme).

**Intégrité des données**
- Montants : `NUMERIC(24,0)`, **chaîne** dans l'API, `BigInt` pour valider/calculer, **jamais `Number`/`parseFloat`**, bornes 1..10¹⁵.
- Historique **immuable, appliqué par la base** (triggers `AuditLog_append_only`, `Contribution_guard`, révisions en ajout seul, pas de DELETE ; annulation avec motif). Toute nouvelle écriture passe par les services existants (`contributions/service.ts`, `treasury/*`) dans une transaction avec `writeAudit`.
- **Idempotence** : clé 16–64 car. sur toute création financière ; même clé + autres données = 409.
- **Solde de la banque dérivé, jamais copié** ; seul ce qui est daté à partir de l'initialisation compte ; régularisation = opération distincte, immuable, motivée ; écritures qui modifient le solde sérialisées (`pg_advisory_xact_lock`). Le solde est un calcul, **jamais** le solde réel du jeu.
- Migrations : une migration commitée est **immuable** (nouvelle migration pour toute évolution, hook `.claude/hooks/protect-files.mjs`) ; base de test = nom contenant « test » (elle est vidée) ; jamais de données réelles.

**Audit et secrets**
- `AuditLog` : identifiants et noms de champs seulement, **jamais** montants, commentaires, contenus ni secrets. Rôle PostgreSQL restreint `robrun_app` pour web et bot ; propriétaire réservé à `migrate`.
- Aucun secret dans le dépôt, les images, les journaux ni `NEXT_PUBLIC_*` ; fichier d'environnement réel hors dépôt, `.env.example` sans vraie valeur.

**Discord (bot)** : aucune règle métier dans le bot (services de `@robrun/core`) ; réponses éphémères par défaut, toute erreur privée ; écriture = aperçu → confirmation + anti-doublon + revérification complète ; mentions neutralisées ; invitation jamais Administrateur.

**Qualité** : toujours lancer `npm run build` (seul à détecter un import `@robrun/core` dans un composant client) ; ESLint/Prettier bloquants, ne pas désactiver une règle ; ne **jamais** supprimer ni affaiblir un test ; interface et messages en français ; pas de dépendance sans nécessité (`npm audit --omit=dev` après ajout).

## Efficacité (vitesse et jetons) — sans jamais rogner la qualité

- Paralléliser les tâches indépendantes (lectures, recherches, commandes sans dépendance entre elles) ; enchaîner seulement ce qui dépend d'un résultat précédent.
- Ne pas relire un fichier déjà lu et inchangé ; réutiliser les résultats et connaissances déjà acquis (sorties de commandes, conventions chargées, décisions prises).
- Pendant le développement : tests **ciblés** (`npx vitest run <fichier>`) ; la suite complète (et le rôle restreint, le build, `rob-run-check`) uniquement à la **validation finale**.
- Ne pas répéter une vérification déjà réussie si rien de pertinent n'a changé depuis ; la relancer dès qu'un fichier concerné change.
- Sous-agents (dont `security-reviewer`) seulement quand ils apportent un vrai bénéfice (revue indépendante, exploration large, travail réellement parallèle) ; jamais pour une lecture ou une modification simple.
- Context7 seulement pour une vérification documentaire nécessaire (API, option ou version d'une bibliothèque incertaine) ; pas pour du code déjà couvert par l'existant.
- Analyse et réflexion proportionnées : courtes pour une modification simple, approfondies pour la sécurité, les permissions, l'argent et les migrations.
- Rapports synthétiques, précis et utiles : résultat, preuves clés, écarts et limites ; pas de récapitulatif de ce qui est évident.
- **Jamais** de gain de temps au détriment de la sécurité, de l'intégrité financière ou des permissions : les règles critiques ci-dessus, les tests de sécurité et la validation finale complète ne sont pas négociables.

## Skills, hooks et sous-agent du projet (`.claude/`)

- `rob-run-conventions` : conventions détaillées (se charge seul quand le sujet s'y rapporte). `rob-run-check` : vérification complète sur bases de test isolées (à lancer à la demande). Sous-agent `security-reviewer` : revue de sécurité en lecture seule.
- Hooks (`.claude/hooks/README.md`) : protection des secrets, des migrations commitées et des skills externes ; formatage Prettier automatique. **Ce n'est pas une frontière de sécurité.**
- Skills externes (`unslop`, `claude-automation-recommender`) : copies à l'identique, ne pas modifier. Ne pas lancer Unslop sans demande.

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

**Déploiements** : Docker Compose (VPS/Windows, `docker-compose.yml`, `Dockerfile`) ; Railway : `robrun/railway/` + `docs/GUIDE-RAILWAY.md` (services `migrate` propriétaire seul, `web`/`bot` rôle restreint, `TRUST_PROXY` désactivé). Les Dockerfiles Railway doivent rester synchronisés avec le `Dockerfile` principal (test).

CI : `.github/workflows/robrun-ci.yml` (à la racine du dépôt, seul fichier hors `robrun/`) : format, lint, typecheck, tests
(PostgreSQL de service), tests web sous le rôle restreint, build, `npm audit --omit=dev --audit-level=high`.

**Qualité** : ESLint (config à plat, règles typées `recommendedTypeChecked` + règles de sécurité sur les promesses) et Prettier sont **bloquants**. Ne désactivez pas
une règle pour faire passer une vérification : corrigez le code. Les seules dérogations sont ciblées et commentées dans
`eslint.config.mjs` (`no-console` pour `scripts/**` et `doctor/**`). `exactOptionalPropertyTypes` est volontairement
désactivé (incompatibilités de typage Prisma/DOM, 17 erreurs hors de notre code) : voir le rapport 1.1.

## Tests et limites (résumé)

- Vitest, **PostgreSQL réel** (migrations appliquées par `test-support/global-setup.ts`), base dont le nom contient « test » (elle est vidée) ; faux Discord en mémoire (`test-support/fake-discord.ts`), **jamais présenté comme une validation Discord réelle** (guide §11 de `docs/GUIDE-INSTALLATION.md`).
- État : **~960 tests** (dont phase 6 : annonces Discord). Toute nouvelle route protégée : tests 401, 403, CSRF/origine, validation d'entrée et, si sensible, 503 Discord indisponible + rôle retiré en cours de session. Un test dépendant de l'horloge fixe ses dates.
- Limites majeures : aucune validation avec un vrai Discord ; images Docker validées par la CI (job `docker`), pas en local. Détail (mutations, variables de test, limites par phase) : skill `rob-run-conventions` → `references/tests-et-limites.md`.

## Phase 6.2 — RGPD (règles critiques)
- Rôle PostgreSQL `robrun_privacy` (NOLOGIN) propriétaire des fonctions SECURITY DEFINER `robrun_privacy_erase_member` / `robrun_privacy_purge` (EXECUTE accordé au rôle applicatif, PUBLIC révoqué) ; `anonymize` est interne. Les déclencheurs d'immuabilité autorisent ce rôle à ne modifier QUE identité et texte libre (jamais montant, date, statut, version, clé).
- Effacement : demande APPROUVÉE, délai de rétractation (14 j), deux validateurs distincts (ou un validateur justifié après 20 j), contrôlés en base ; dates de demande imposées par la base ; exclusion (`PrivacyExclusion`) pour que sync/connexion ne recréent rien.
- Purges désactivées par défaut ; activer/raccourcir une durée exige une proposition + confirmation d'un AUTRE administrateur (déclencheur base). Sauvegardes : aucune durée inventée.
- Limites connues : ré-identification possible dans un petit clan ; sauvegardes hors périmètre. Détails : `docs/RAPPORT-PHASE-6-2.md`.

## Phase 6.3 — stabilisation RGPD (règles critiques)
- **Validations signées** : une approbation d'effacement et une confirmation de réglage portent une attestation HMAC-SHA256 calculée par le site avec `PRIVACY_ATTEST_KEY` (32–64 car., service `web` ET `migrate`) ; la base la vérifie via `robrun_privacy_hmac` avec la clé stockée dans `PrivacyKey`, illisible par `robrun_app`/`robrun_bot`. Sans clé : échec sûr (aucune validation possible). Le SQL seul du rôle applicatif ne peut donc plus forger de validation.
- **Trois rôles** : `robrun_app` (site : effacement gardé, simulation, validations signées ; PAS de purge), `robrun_bot` facultatif (`POSTGRES_BOT_PASSWORD`, `BOT_DATABASE_URL` : exécute les purges uniquement), `robrun_privacy` (NOLOGIN, propriétaire des fonctions). Sans rôle bot, aucune purge ne s'exécute.
- **Purge d'audit par allowlist** (`robrun_privacy_audit_purgeable`) : seulement SYNC et SYSTEM (annonces, commandes, profil, réglages, membres, réconciliation, rôles) ; permissions, finances et RGPD ne sont jamais purgés.
- **Activation d'une purge** : proposition (admin A) → simulation SQL (`previewPurge`) → confirmation (admin B) avec accusé explicite des nombres (`acknowledged`, sinon HTTP 409 `simulation_a_reconnaitre`). Raccourcir le délai de rétractation exige aussi deux administrateurs.
- `RolePermission.grantedById` est pseudonymisé à l'effacement ; `resolutionNote` est vidée.
- Démonstration manuelle (hors CI) : `test-support/e2e-privacy.cjs` sur base dont le nom contient « test » ; captures dans `docs/captures-phase-6-3/`. Détails : `docs/RAPPORT-PHASE-6-3.md`, `docs/GUIDE-RAILWAY.md`.

## Phase 7 — opérations du clan (règles critiques)
- Tables `ClanEvent*` : droits PostgreSQL EXPLICITES par rôle (migration + `01-app-role.sh`) ; jamais de DELETE sur les opérations ; le bot ne modifie pas une opération. Places garanties par verrou + déclencheur ; clôture des réponses au début.
- Permissions `events.view|respond|create|update|manage` (jamais accordées automatiquement). Visibilité par rôles ciblés recalculée à chaque requête et clic ; opération invisible = 404 ; salon de publication privé exigé pour une opération ciblée.
- Heure du clan = Europe/Paris, stockage UTC ; heures inexistantes/ambiguës refusées. Rappels et avis : envoi au plus une fois (nonce + verrou), mentions explicites seulement. Détails : `docs/RAPPORT-PHASE-7.md`.


## Phase 7.1 — UX (règles critiques)
- Menu par groupes dans `routes.ts` (même table pour menu et gardes) ; `/aide` ouverte à tout membre connecté, ne donne aucun droit. Aucune règle métier ni permission modifiée à cette phase.
- Une opération non visible/non gérable répond **404, jamais 403** ; DTO réduit hors gestionnaires ; tout nom affiché dans Discord passe par `escapeMarkdown`. Sélecteur d'organisateur : `events.update` + `members.view`.
- Guide d'accueil : `localStorage` (`robrun.guide.v1`), par navigateur. Détails : `docs/RAPPORT-PHASE-7-1.md`.


## Phase 8.0 — Sessions de jeu et Wipe (règles critiques)
- Toute écriture financière porte un `sessionId` rempli par la base (session ACTIVE, verrou `FOR SHARE`). Banque, finances, classement, tableau de bord lisent la session active par défaut (`resolveSessionId`) ; une archive se consulte par identifiant.
- **Wipe** (`packages/core/src/sessions/wipe.ts`) : administrateurs principaux uniquement (`ctx.isOwner`), motif ≥ 10 car., mot `WIPE`, aperçu + empreinte, **second administrateur distinct** (règle aussi dans les déclencheurs), un seul Wipe en attente, expiration 24 h. Ordre des verrous : `lockTreasury` puis `FOR UPDATE` sur la session active. Jamais de DELETE ; session archivée en lecture seule pour tous les rôles ; confirmations Discord financières en attente refusées. **Ne jamais lancer de Wipe réel pendant le développement.**
- Permission `sessions.view` (sensible, jamais accordée automatiquement) : consultation seule. Détails : `docs/RAPPORT-PHASE-8.md`.

## Phase 8.1 — Corrections financières (règles critiques)
- Toute correction passe par les services existants (`contributions/service.ts`, `treasury/*`) via `packages/core/src/corrections` ; jamais d'UPDATE/DELETE direct. Motif 5–300 car. obligatoire, aperçu sans écriture, confirmation, clé d'idempotence.
- **Une portée à la fois** : joueur (le solde de la banque, dérivé, varie mécaniquement — dit dans l'aperçu) ou banque (ne touche jamais aux contributions). Annulation et reprise : une seule fois (index uniques + déclencheur) ; session archivée = refus (409).
- `corrections.view|apply` : sensibles, jamais accordées automatiquement ; `apply` exige EN PLUS le droit d'écriture habituel et la hiérarchie (portée joueur). Détails : `docs/RAPPORT-PHASE-8.md`.

## Phase 8.2 — Notifications financières Discord (règles critiques)
- Désactivées par défaut ; **aucun identifiant de salon codé en dur** (salons choisis dans `/admin/configuration`, droits du bot contrôlés). Permissions `settings.view|manage` existantes, aucune nouvelle.
- La file (`FinancialNotification`) ne stocke que des identifiants et est écrite **dans la transaction de l'opération** par les services (`enqueueFinancialNotification`) : jamais d'appel à Discord pendant l'opération ; une panne Discord ne doit ni annuler ni dupliquer une opération. Envoi par le bot (nonce stable, verrou), jamais de DELETE ni de rejeu d'un message envoyé.
- Message construit à l'envoi ; motif seulement si l'option est activée ; `escapeMarkdown` + `allowed_mentions` vide ; aucun identifiant Discord ni montant dans la liste d'administration.

## Phase 8.3 — stabilisation des finances (règles critiques)
- Notifications : le salon doit être **réservé aux rôles détenant l'historique** (contributions/banque), contrôlé à la configuration ET à chaque envoi (`audience.ts`, fermé par défaut) ; échec `audience_not_allowed` sinon. File : `sessionId`/`messageId`/`sentAt` protégés par la base ; reprise par repère « Notification n° … » dans le pied du message (aucun doublon après plantage). Alerte visible dans la coquille (`admin.access` + `settings.view`).
- RGPD : `FinancialNotificationSettings.updatedBy` couvert par la chaîne `robrun_privacy_anonymize` (`_p81`). Une migration commitée reste immuable : toute évolution = nouvelle migration. Détails : `docs/RAPPORT-PHASE-8.md`.

## Phase 9 — Centre d'automatisation (règles critiques)
- Tout est **désactivé par défaut** ; salons/rôles choisis dans `/admin/automatisation` (aucun identifiant codé en dur). Permissions `automation.view|manage|goals` (sensibles, jamais accordées automatiquement).
- Moteur dans `packages/core/src/automation` (catalogue `constants.ts`, constructeurs `reports.ts`, exécuteur `runner.ts`) ; boucle du bot `apps/bot/src/automation-loop.ts`. Exécution idempotente (`runKey` unique, nonce, repère de pied), jamais rattrapée avant l'activation, « manquée » au-delà de la tolérance.
- Confidentialité du salon revérifiée **à chaque envoi** (`audience.ts`) ; mentions explicites seulement ; anti-spam 10 messages/salon/heure ; aperçu et test = valeurs fictives.
- Lecture seule : aucun Wipe, retrait, sanction, promotion ni changement de rôle automatique. Statistiques = session active. Détails : `docs/RAPPORT-PHASE-9.md`.

## Phase 10 — Renseignements (règles critiques)
- Seuls MetaForge (`metaforge.app`) et Steam (`api.steampowered.com`) sont joignables, via `packages/core/src/intel/http.ts` (liste d'hôtes exacte, https, pas de redirection ni d'identifiants). Cache partagé site/bot (`IntelCache`), quotas par fournisseur, données périmées/indisponibles toujours signalées avec source et date. Aucune donnée de membre envoyée.
- Permissions `intel.view` (ordinaire) et `intel.manage` (sensible, jamais accordée automatiquement). Serveur du clan = table `ClanServer` liée à la session ACTIVE ; la détection de Wipe/fermeture **avertit seulement** : jamais de Wipe ni de remise à zéro automatique. Wipe estimé = estimation étiquetée.
- 7 automatisations « game_* » désactivées par défaut (dont `game_opening_soon`, phase 10.1 : alerte avant l'ouverture PLANIFIÉE d'une région d'après `nextScheduledTs` MetaForge, jamais d'heure inventée, relevé > 5 min = rien d'annoncé, rôle mentionné choisi par l'administrateur, doublons évités par `AutomationItemMark` `opensoon:{région}:{horaire}`) ; commandes `/serveurs /wipe /joueurs /actualites` en lecture seule. **Visibilité (10.2)** : `audience.public` (ouverture imminente, nouveau serveur, actualités, récapitulatif — données publiques uniquement, sans le serveur du clan) accepte tout salon où le bot peut publier, y compris public ou d'annonces ; tout le reste (finances, membres, opérations, clan, technique) reste restreint aux rôles autorisés et refuse les salons d'annonces. Le bot ne republie jamais vers d'autres serveurs. Détails : `docs/RAPPORT-PHASE-10.md`.
- **Liberté de configuration (10.3, simplifiée en 10.4)** : tout salon où le bot peut publier est sélectionnable ; les anciens blocages de visibilité sont des avertissements (restent absolus : salon existant, droits du bot). Contenu sensible dans un salon non réservé = mode anonymisé (aucune donnée) OU autorisation d'envoi complet (`AutomationWaiver`) confirmée par UN administrateur principal **à l'enregistrement de la carte** (10.5 : avertissement + aperçu, une seule confirmation, champ `authorizeFull` du PUT ; configuration, autorisation et activation = UNE transaction, plus de route d'octroi ni de panneau de dérogation) : sans échéance, retirable à tout moment (route de révocation conservée), liée à l'empreinte des réglages (salon, rôles, texte, couleur, mode), une seule ouverte par automatisation, retirée automatiquement si les réglages changent, revérifiée à chaque envoi, auditée (`automation.waiver_granted|revoked`). Le TEST (valeurs fictives, sans mention) n'est plus bloqué par un salon non réservé. Réglages avancés (titre, texte à variables sûres, couleur, rôles mentionnés, jours, plage horaire, diffusion) : permission sensible `automation.advanced` (les administrateurs principaux l'ont par construction), jamais accordée automatiquement ; aperçu facultatif, test fictif sans mention, restauration des défauts. **Les doubles validations du Wipe, de l'effacement RGPD et des purges sont inchangées.** Menu : `NAV_GROUPS` (`routes.ts`) doit contenir chaque `group` de `ROUTES` (test). Détails : `docs/RAPPORT-PHASE-10.md`.
- **Diagnostic des erreurs (10.6)** : tout refus Discord d'une automatisation est classé (`automation/diagnostic.ts` : 404+10003 salon, 404+10004 serveur, autre 404, 403, indisponible) et affiché avec étape, appel, statut et code Discord ; un 404 non JSON est attribué au site web. Diagnostic lecture seule `GET /api/admin/automation/diagnostic`. Journaux sans secret (clé `apiError`, jamais `code`). Détails : `docs/RAPPORT-PHASE-10.md`.
- **`.dockerignore` (10.7)** : ne jamais utiliser de motif générique `**/test` (il retirait les routes API Next.js nommées `test` de l'image : 404 en production). Les contrôles `scripts/check-image-routes.sh` et `check-image-sources.sh` comparent le source à l'IMAGE construite (CI, job `docker`).
- **Compatibilité Discord (10.8)** : tout message passe par `DiscordClient.createMessage` (nonce ≤ 25 caractères via `discordNonce`, déterministe ; `fitMessageBody` borne les limites de l'API) ; ne jamais créer de nonce de plus de 25 caractères. Le faux Discord refuse comme l'API réelle (50035). « Exécuter maintenant » (`runAutomationNow`, exécution `MANUAL`) envoie les vraies données sans toucher à la programmation ; aucune permission nouvelle.

## Phase 11 — Rappels privés et refonte du centre d'automatisation (règles critiques)
- Rappels privés (`packages/core/src/reminders`, page `/admin/rappels`, boucle `apps/bot/src/reminder-loop.ts`) : le site met en file (`ReminderDelivery`), le bot envoie les MP un par un et **revérifie à chaque envoi** (membre présent, non-robot `User.isBot`, jamais connecté, pas de refus, droit de l'acteur `reminders.manage` recalculé). Permission sensible `reminders.manage`, jamais accordée automatiquement ; envoi automatique **désactivé par défaut**.
- Anti-spam : index unique partiel (un seul envoi ouvert par membre), verrou advisory, intervalle min/max, plafonds (25 par envoi, 60 manuels/jour, 5 auto/cycle, 20 auto/jour). MP fermé (403/50007) = `dm_closed`, jamais relancé ; bouton « Ne plus recevoir » (`rem:stop`) → `ReminderOptOut`. Les tables ne contiennent que `User.id` (jamais d'identifiant Discord ni de texte). Ne jamais envoyer de vrais MP pendant les tests (faux Discord uniquement).
- Centre d'automatisation : tableau de bord, catégories, recherche/filtres, cartes avec test fictif distinct de l'exécution réelle ; `/aide` du bot groupée avec liens vers le site. Détails : `docs/RAPPORT-PHASE-11.md`.

## Phase 11.1 — stabilisation (règles critiques)
- Rappels : `reminders.manage` ET `members.view` exigés ; export/effacement RGPD couverts (`robrun_privacy_anonymize_p11`) ; reprise après plantage sans doublon (repère « Rappel n° » relu dans la conversation) ; liens des textes durcis (`validateReminderText`). Détails et limites Discord : `docs/RAPPORT-PHASE-11-1.md`.
- Recherche rapide `components/quick-nav.tsx` (Ctrl/⌘ + K) : n'affiche que les pages du menu ; le contrôle réel reste côté serveur. Audit UI : `test-support/ui-audit-phase111.cjs`.

## Phase 12 — Encyclopédie ROB RUN (règles critiques)
- Connaissances du jeu uniquement (`packages/core/src/knowledge`) : jamais de donnée de clan ou de membre dans les fiches, aucun appel à une IA payante ni envoi de donnée privée à l'extérieur. Tables `Knowledge*` (migration additive `20261228090000_phase12_encyclopedia`, droits explicites par rôle) ; permissions `wiki.view` (lecture), `wiki.edit` (brouillons), `wiki.manage` (publier, archiver, importer), jamais accordées automatiquement.
- Toute écriture de fiche passe par `writeEntry` (import ET correction manuelle : historique en ajout seul, champs corrigés à la main verrouillés contre les imports, audit). Slugs `^[a-z0-9][a-z0-9._-]{0,120}$` sans accents ; résumé ≤ 600, corps ≤ 60 000.
- Fiabilité : OFFICIAL = Kefir (aide, Steam) ; MULTI_SOURCE = sources indépendantes recoupées (jamais deux sites de la même famille de données) ; TO_CONFIRM sinon ; OUTDATED quand un correctif officiel contredit. Ne jamais présenter une estimation comme une certitude, ne rien inventer (lieu, prix, taux de drop, coordonnée), aucune technique de triche ni d'exploitation de bug.
- Contenu rédigé : `knowledge/editorial/*` (guides, mécaniques, astuces, glossaire, registre de sources `sources.ts`, recoupement `crosscheck.ts` MetaForge ↔ wiki). `importMetaForge` PUIS `importEditorial` (relations en seconde passe). Seuls `metaforge.app` et `api.steampowered.com` sont joignables par l'application ; les autres sites de recherche ont été lus à la main.
- Rendu markdown restreint `components/wiki/markdown*.ts(x)` : aucun HTML, lien ni image. Outils (`/encyclopedie/outils`) : estimations étiquetées avec leurs hypothèses ; pas de carte ni de coordonnées inventées. Services partagés pour les futures commandes Discord : `answerFromKnowledge`, `lookupKind`, `flagEntriesAffectedByUpdates` (signale « à revérifier », n'écrase jamais une note existante). Détails : `docs/RAPPORT-PHASE-12.md`.

## Phase 12.1/12.2 — ZOBIUM INTELLIGENCE (règles critiques)
- Assistant **à règles** (`packages/core/src/assistant`, `ENGINE_ID rules-v1`) : **jamais** présenté comme un modèle de langage, aucune IA payante ni donnée privée envoyée à l'extérieur ; `AnswerProvider` prévu pour un futur LLM+RAG (sans coût sans accord). Réponses toujours sourcées ; « pas de réponse fiable » plutôt qu'inventer. Aucune action dans ROB RUN.
- Tables `Assistant*` (migration additive, droits explicites `robrun_app`, aucun pour le bot) ; conversations strictement par utilisateur ; historique désactivable, purge 90 j ; RGPD `robrun_privacy_anonymize_p12`. Permissions réutilisées : `wiki.view` (utiliser), `wiki.edit` (relire les signalements) — aucune nouvelle.
- 17 commandes Discord (catalogue : 34 au total depuis ZOBIUM STRATEGY), contexte en mémoire par utilisateur, boutons `zi:<sid>:<action>` réservés à l'auteur, droits revérifiés à chaque clic. Initialisation de l'encyclopédie : `npm run wiki:import` (idempotent). Détails : `docs/RAPPORT-PHASE-12-1.md`.

## Phase 12.3 — Départ collectif du clan, `/wipe` (règles critiques)
- **Planification uniquement** : `/wipe planifier|modifier|infos|annuler|estimation` et la page `/admin/depart-collectif` ne lancent **jamais** un Wipe, ne touchent ni aux finances, ni aux sessions, ni aux rôles. Le Wipe financier (`/admin/wipe`, `sessions/wipe.ts`) reste distinct, manuel, à deux administrateurs principaux.
- Un départ = une opération du clan (`ClanEvent`, inscriptions, rappels, synchro Discord réutilisés) + une ligne `WipeDeparture` (serveur, région, message, rôle à notifier) ; **un seul départ `SCHEDULED`** (index unique partiel, DONE/CANCELLED libèrent la place). Service : `packages/core/src/departures` (`planDeparture`, `updateDeparture`, `cancelDeparture`, `getNextDeparture`, réglages `WipeSettings` : salon + rappels 24 h/3 h/1 h/15 min/5 min/au départ par défaut ; décalages 5 et 0 min ajoutés à `REMINDER_OFFSETS`).
- Permission sensible `departures.plan` (jamais accordée automatiquement, recalculée à chaque appel, en direct pour les écritures) ; voir/répondre = `events.view`/`events.respond`. `/wipe` exige toujours `intel.view` (estimation) ; `infos` demande en plus `events.view`. Les sous-commandes planifier/modifier/annuler revérifient `departures.plan` en direct ; annuler exige `confirmer: True`.
- Serveur inconnu = « À déterminer », renseignable ensuite : le message Discord existant est modifié (`requestDiscordRefresh`) ; changer la date prévient présents/incertains et replanifie les rappels ; le rôle est notifié une seule fois, à la publication (mentionnable, contrôlé à la planification et à chaque envoi). Audit : noms de champs seulement, jamais le serveur ni le message.

## Phase 12.4 — Annonce du départ sur Discord (règles critiques)
- `/wipe annoncer [salon]` et le bouton « Publier sur Discord » de `/admin/depart-collectif` publient un départ DÉJÀ créé (sans annulation ni perte d'inscriptions) : aperçu → confirmation → lien du message ; statut non publié / en attente / publié / en erreur ; « Relancer l'envoi » après échec. Service `departures/announce.ts` (`announceDeparture`, une ligne `ClanEventDiscord` par opération, verrou advisory, jamais de second message ni d'autre salon une fois publié ; rôle notifié à la première publication seulement). API `POST /api/departures/{id}/announce` (`confirm:false` = aperçu sans écriture). `departures.plan` recalculé en direct ; `/wipe infos` reste privé ; aucune écriture financière.
- Les tests de commandes s'exécutent sous le vrai rôle `robrun_bot` (`TEST_BOT_DATABASE_URL`, CI incluse).

## Phase 12.5 — ZOBIUM ACADEMY et ZOBIUM LIVE (règles critiques)
- **Académie** (`packages/core/src/academy`, pages `/academie`, `/admin/academie`) : 5 parcours (Recrue, Combattant, Vétéran, Expert, Commandement) qui **n'attribuent JAMAIS de rôle Discord** ; modules, objectifs, quiz corrigés avec explications (réponses jamais envoyées avant la soumission), progression facultative, favoris, propositions de membres relues par le staff. `wiki.view` (lire, quiz, favoris, proposer), `wiki.edit` (brouillons, relecture), `wiki.manage` (publier) : **aucune permission nouvelle** (catalogue = 45). `ensureAcademy` n'écrase jamais un module édité ; le bot n'a AUCUN droit sur `Academy*`/`KnowledgeChange`.
- **LIVE** (`packages/core/src/live`, page `/admin/veille`) : actualisation contrôlée MetaForge (quotas, délai minimal), toute différence devient un **brouillon `KnowledgeChange` à valider** ; **jamais de publication automatique** d'une information non vérifiée ; corrections manuelles préservées ; fiches « à revérifier » listées.
- RGPD : export/inspection/anonymisation couvrent progression, favoris et propositions (migration `20270106100000_phase125_privacy_select`). Une migration commitée reste immuable.
- ZOBIUM INTELLIGENCE : un benchmark **indépendant** (`HELD_OUT_4`) est écrit AVANT toute adaptation du moteur ; son premier passage (62,5 %) est publié tel quel dans `docs/BENCHMARK-ASSISTANT.md` ; les scores obtenus après correction ne sont plus une preuve indépendante. Détails : `docs/RAPPORT-12-4-12-5.md`.

## Phase 12.3 — ZOBIUM STRATEGY (règles critiques)
- Centre `/strategie` (`wiki.view`, aucune permission nouvelle) : comparateurs d'armes/véhicules, rentabilité, planificateur de braquage, équipement, progression, simulateur de début de Wipe, annuaire des lieux documentés. Calculs **purs** dans `packages/core/src/strategy/calculators.ts` (importables par le navigateur via le sous-chemin, sans Prisma) ; `data.ts` (lecture seule des fiches PUBLIÉES) et `commands.ts` restent côté serveur. Jamais de statistique, de prix ni de coordonnée inventés : champ absent = « n.d. » et signalé ; hypothèses toujours affichées.
- Aucune donnée du clan ni de membre ; le simulateur de Wipe ne déclenche rien. « Préparer une opération » ouvre `/admin/operations?titre=…` : formulaire prérempli (publication Discord décochée, rien enregistré avant validation, droit `events.create`). Équipement : lien stateless (`?onglet=equipement&budget=&style=`) + `localStorage` du navigateur.
- Discord : `/equipement` et `/progression` (calcul par les services du cœur, privées, non publiables) ; les réponses de `/arme /comparer /vehicule /rentabilite /braquage /loot /carte` ajoutent un lien vers l'onglet correspondant. Détails : `docs/RAPPORT-STRATEGY-12-3.md`.

## Phase 12.6 — Automatisations clés en main et identité d'El Zobbot (règles critiques)
- Modèles prédéfinis (`automation/presets.ts`, données pures) : 5 styles × chaque automatisation ; **jamais** de salon, de mention ni d'activation par un modèle ; seules les variables du moteur ; aucun montant ni donnée de membre. Application = route d'écriture existante (`PUT /api/admin/automation/{clé}`), configuration personnalisée jamais écrasée sans accord, activation seulement avec salon + case explicite. Catalogue : `GET /api/admin/automation/presets`.
- Assistant « Configuration recommandée » (`components/automation-wizard.tsx`) : 6 étapes, aperçu fictif, rien d'envoyé. Bouton de lien du site ajouté aux messages (`withSiteButton`, pas en mode anonymisé) ; le pied « Automatisation n° … » reste inchangé (reprise après plantage).
- Bot : `commands/design.ts` (couleurs, pied `EL ZOBIUM · argent virtuel du jeu`, icônes) ; `/aide` avec menu déroulant (`aide:<auteur>:sel`), « Premiers pas », liens Académie/encyclopédie. Détails : `docs/RAPPORT-12-6.md`.

## Phase 12.7 — Consolidation et ergonomie (règles critiques)
- Tableau de bord : annonces = `listVisibleAnnouncements` (rôles du membre) ; alertes admin seulement avec les droits de la page cible (`admin.access` + `automation.view` / `settings.view` / `wiki.edit`). Sélecteur de modèle des cartes d'automatisation : charge le formulaire seulement, n'enregistre ni n'active rien. Aperçu Discord : `components/discord-text.tsx` (aucun HTML).
- Tests dépendant de la base/du faux Discord : la date de référence doit rester proche de l'horloge réelle (jamais dans le passé). Détails et limites : `docs/RAPPORT-12-7.md`.
- Poursuite (lots 1-6) : `/aide` avec fiche par commande (`commands/help-sheets.ts`, staff repéré 🛡️) ; académie en trois niveaux (`ACADEMY_LEVELS`, 5 parcours) ; assistant : garde « données en direct », lexique argot/anglais, synonymes pris en compte par `unknownWords` ; benchmark indépendant `HELD_OUT_6` (premier passage 73,1 % conservé dans `docs/BENCHMARK-VALIDATION-6.md`). Cibles tactiles ≥ 44 px (audit 66 pages : 0 défaut).

## Phase 12.8 — finition (règles critiques)
- Packs de droits recommandés (`permissions/recommended.ts`) : permissions non sensibles seulement (`packIsSafe`), appliqués uniquement par action explicite via la route de rôle existante ; jamais automatiques. Indicateur de préparation des automatisations : `apps/web/src/lib/automation-readiness.ts`. Menu regroupé par univers (`NAV_GROUPS`). Recette réelle : `docs/RECETTE-DISCORD-REEL.md`. État honnête par objectif : `docs/RAPPORT-12-8.md`.
- Poursuite (dernière ligne droite) : composants d'embed réutilisables `commands/design.ts` (`callout`, `meter`, `nextStep`, `problemBlock`, `inlineStats`) ; erreurs Discord expliquées dans tous les boutons (`explainDiscordError`) ; formulaires d'opération et de rappels en vue simple + réglages avancés repliés ; garde de l'assistant (codes de coffre, hors-sujet). Suivi par objectif : `docs/SUIVI-12-8.md`.
- Finalisation ciblée : diagnostic des connaissances en lecture seule (`npm run wiki:diagnostic -- --rapport [--question "…"] [--json]`, `knowledge/report.ts`) ; `roleIds`/`mentionRoleIds` d'une automatisation doivent être des rôles existants et mentionnables (id du serveur refusé, 422) ; test de bout en bout des 26 automatisations (`phase128-automation-turnkey`) ; notifications financières terminées dans la transaction ; jeu inédit `HELD_OUT_8` (premier passage 91,7 %, `docs/BENCHMARK-VALIDATION-8.md`) — ne jamais ajouter une exception propre à un cas du banc, et ne conserver une correction du moteur que si le banc complet ne régresse pas.
- Dernier chantier : cartes d'automatisation en vue essentielle (`essentials()` dans `automation-center.tsx`) ; plafond quotidien des rappels automatiques relu SOUS le verrou advisory dans `reminders/service.ts` (`enqueue`) ; parcours navigateur `test-support/journeys-phase128.cjs` ; jeu indépendant n° 9 (`packages/core/benchmark/held-out-9.ts`, `scripts/assistant-held-out-9.ts`, 84 % au premier passage, `docs/BENCHMARK-VALIDATION-9.md`) : ne pas adapter le moteur à ces questions, écrire un jeu n° 10 pour mesurer toute correction. Les tests `railway-config` échouent si `POSTGRES_*` sont exportées dans le shell.


## Phase 12.9 — EL ZOBIUM EXPERIENCE (règles critiques)
- Aucune règle métier, permission, route ni donnée modifiée : refonte UX/art direction uniquement. Système de design dans `apps/web/src/app/globals.css` : univers via `data-u` + variable `--u` (`lib/universe.ts`, `universeOf(href)`), classes `.hero`, `.display`, `.sec-title`, `.chip`, `.stat-num`, `.tile`, `.ring`, `.card`, `.btn-quiet`. Police d'affichage Oxanium, corps Geist. Illustrations = motifs vectoriels originaux (`components/ui/hero.tsx`), jamais présentées comme des captures du jeu.
- Menu : `NAV_GROUPS` = Communauté / Explorer / Préparer / Clan et finances / Compte et aide + 3 groupes admin (repliables) ; `navItems()` ordonne ; mobile = barre d'onglets du bas + feuille « Menu » (`components/mobile-nav.tsx`).
- Accueil = QG du joueur (`dashboard-hq.tsx`, `finance-glance.tsx`) : données réelles uniquement ; carte finances seulement avec `contributions.view` (la route `guardApi` décide). `dailyDiscoveries` (core/knowledge) : lecture seule, fiches PUBLIÉES, déterministe par date. Assistant : `?q=` pré-remplit seulement (≤ 500 car., jamais d'envoi automatique).
- Parcours `test-support/journeys-phase128.cjs` adapté volontairement (bouton « Menu », « Tous les détails » des cartes d'automatisation). Captures avant/après : `docs/captures-phase-12-9/`. Détails et limites : `docs/RAPPORT-12-9.md`.

## Phase 12.9.1 — EL ZOBIUM EXPERIENCE PREMIUM (règles critiques)
- Aucune permission, migration ni règle métier ajoutée (catalogue = 45). Variantes d'en-tête `PageHero` (`headerVariantOf` dans `lib/universe.ts`) ; sur téléphone le sous-titre est replié dans un `<details>`.
- Page `/live` (`intel.view`) et `GET /api/live/updates` (`intel.view` ET `wiki.view`) : seulement les modifications VALIDÉES de fiches PUBLIÉES, sans donnée de membre (`recentPublishedUpdates`). `entryExploration` (core/knowledge) : alternatives et modules Académie liés, fiches publiées seulement.
- Favoris et pages récentes : `localStorage` (`robrun.nav.v1.<userId>`), jamais envoyés au serveur, limités aux pages déjà autorisées par le menu (`lib/nav-prefs.ts`). Silhouettes `components/ui/glyphs.tsx` : originales, jamais présentées comme des images du jeu.
- Un composant client ne doit importer que les sous-chemins purs `@robrun/core/src/strategy/calculators|types`. Démonstration impossible en mode production (surcharge Discord refusée). Détails et limites : `docs/RAPPORT-12-9-1.md`.
- **Poursuite (finition premium)** : catalogue `/encyclopedie/recherche` = rendu serveur, l'URL porte tout l'état (`q`, `type`, `cat`, `niveau`, `fiab`, `tri`, `vue`) ; le retour depuis une fiche passe par `?de=<chemin>` validé par `fromParam` (`lib/wiki-links.ts`, uniquement `/encyclopedie/recherche?…`, jamais d'URL externe). Profils `/membres/[id]` (route `/membres`) : détails seulement avec `members.details.view`, contributions seulement avec les droits finances, progression Académie **uniquement sur son propre profil** (aucune permission n'existe pour voir celle des autres) ; `AnnouncementDto.targeted` indique « réservée à certains rôles » sans exposer lesquels. `AdminGuide` (`components/ui/admin-guide.tsx`) sur chaque page admin ; `HelpCenter` (`/aide`, commandes filtrées par permissions) ; `Emblem` (`components/ui/emblems.tsx`, originaux) ; squelettes `.skeleton` + `(prive)/loading.tsx` ; podium et « Votre position » du classement (API existante, aucune permission financière contournée). Parcours navigateur : `test-support/journeys-phase1291.cjs` (19 contrôles, serveur de démonstration) ; captures : `docs/captures-phase-12-9-1/apres-suite`. Un `<summary>` à hauteur minimale utilise `py-3` (pas `min-h-11`, qui laissait un vide sous le texte). Détails et limites : `docs/RAPPORT-12-9-1.md`.
- **Finition (validation définitive)** : aide par réglage dans l'administration via `components/ui/setting.tsx` (`Field`, `SettingHelp` : à quoi ça sert / conséquences / valeur recommandée / prérequis ; `AdvancedBlock` pour le technique) — à réutiliser pour tout nouveau réglage. Illustrations d'univers : `components/ui/scenes.tsx` (scènes SVG vectorielles originales, `SCENE_NOTE`, jamais des captures du jeu) choisies par `sceneOf(href)` (`lib/universe.ts`). Retours visuels : favoris, copie, progression, partage d'équipement et épinglage passent par `useFeedback()` (toasts). `/membres/[id]` ne lit **jamais** la liste des administrateurs principaux (test `phase51-admins`). Parcours : `journeys-phase1291.cjs` (29 contrôles) ; mesures : `test-support/perf-phase1291.cjs` (serveur de développement : indicatif).

## Phase 12.9.2 — direction artistique (propositions)
- Trois écrans seulement (Accueil, Encyclopédie, STRATEGY) en attente de validation avant généralisation ; classes `da-*` de `globals.css` (`da-board`, `da-brackets`, `da-loot`, `da-slot`, `da-raised`, `da-photo`). Rareté affichée = lue dans le résumé de la fiche, jamais inventée. Calque d'illustration facultatif `public/scenes/<univers>.webp`. Détails : `docs/RAPPORT-12-9-2.md`.
- **Généralisation** : navigation `nav-cat`/`nav-link(-on)`/`nav-ico`/`nav-admin` ; accueil `da-board` + état du clan replié (`da-fold`) ; encyclopédie : `rarityOf`/`parseFacts`/`familyOf` (wiki-ui.tsx), vues Grille/Compacte/Liste, `?grp=non` (variantes séparées) ; STRATEGY : sélecteur mobile + `da-reco`/`da-weapon` ; ACADEMY `da-step` ; LIVE magazine ; `da-player`/`da-banner` (profils) ; connexion immersive. Illustrations : `ScenePhoto` → `public/scenes/<nom>.webp` et `<nom>-tel.webp` (téléphone), voir `public/scenes/LISEZ-MOI.txt`. Aucun changement de règle, permission, route ou migration. Pas de traduction automatique de LIVE.

## Phase 12.9.3 — consolidation (règles critiques)
- Aucune permission, migration ni règle métier ajoutée. `guardApi` accepte `fresh: true` (vérification de rôle EN DIRECT) : utilisé par l'export et la simulation RGPD administrateur ; l'export et la simulation écrivent le journal `privacyLog` AVANT de lire les données.
- Cibles tactiles : règle globale `@media (pointer: coarse)` placée **à la fin** de `globals.css` (les classes non superposées `.btn`/`.input` battent les `min-h-*` de Tailwind) ; ne jamais la déplacer. Menu mobile : piège de focus et retour au déclencheur.
- Outillage : `tools/a11y-manual.mjs` (10 contrôles), `tools/zobbot-preview/` (aperçu hors ligne des embeds, `.cts` obligatoire), `tools/lib/prod-session.mjs` (session de membre ordinaire minée en base de DÉMONSTRATION pour Lighthouse production). Lighthouse production : **toujours `--base=http://localhost:3100`**, 5 min max par page, résultats progressifs, échecs notés dans `failures` ; jamais en parallèle d'un autre traitement lourd.
- Illustrations : `tools/imagegen/` (atelier permanent, `universes.json`, budget 1 pollen dont 0,43 dépensés, aucune génération sans validation de l'utilisateur) ; ZIP de livraison fournis en téléchargement, **jamais commités** (exclus du dépôt). Détails : `docs/RAPPORT-12-9-3.md`, `docs/RAPPORT-ILLUSTRATIONS-12-9-3.md`.

## Phase 12.9.4 — finition artistique (règles critiques)
- Aucune permission, migration ni règle métier ajoutée. 4 illustrations FLUX.2 Pro ajoutées (wiki, academy, live, intel) ; budget cumulé 0,59875 / 1 pollen ; licences NON confirmées (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`) : site privé uniquement. **`run --batch=<id>` obligatoire** (lots avec budget propre, tâches anciennes `inactive`, refus de modération = `refused`, potentiellement facturé, jamais relancé seul ; création : `batch-create`).
- `HeroArt` ne superpose jamais de motif vectoriel à une photo de scène ; section d'accueil `UniverseWalk` (`dashboard-hq.tsx`). La règle `@media (pointer: coarse)` reste la dernière de `globals.css`. Captures : `tools/capture-pages.mjs` (`--auth=minted` pour la production). Détails : `docs/RAPPORT-12-9-4.md`.

## Phase 13.1 — fiabilité et infrastructure (règles critiques)
- **Marque** : noms (plateforme, bot, assistant), pied de page, slogan, mascotte, couleur secondaire, liens https dans `SiteSettings` (admin `/admin/configuration` → « Marque », `settings.manage`). `packages/core/src/brand` réécrit les textes d'embeds à UN point (`DiscordClient.createMessage/editMessage` + réponses d'interaction du bot) ; **marque d'origine = messages strictement inchangés** ; les repères « Notification/Automatisation/Rappel n° » ne changent jamais. Secrets, jeton, identifiants de serveur, administrateurs restent dans l'environnement. Les noms actuels sont PROVISOIRES : ne rien renommer sans demande. Changement de serveur Discord : `docs/CHANGEMENT-SERVEUR-DISCORD.md` + `scripts/discord-migration-plan.ts` (lecture seule ; un test vérifie qu'il couvre toutes les colonnes de rôles/salons du schéma — l'étendre à toute nouvelle colonne).
- **Sauvegardes** (`packages/core/src/backup`, `scripts/backup.ts`, `scripts/safe-migrate.ts`, `docs/SAUVEGARDES-ET-RESTAURATION.md`) : chiffrées AES-256-GCM (`BACKUP_ENCRYPTION_KEY` ≥ 32 car., jamais dans le dépôt), empreinte SHA-256, historique `BackupRecord`, rétention 7 j/4 sem./6 mois. **Restauration jamais vers une base configurée ni vers un nom sans test/restore/drill/isole, et seulement vers une base vide.** `npm run db:migrate:safe` sauvegarde et vérifie avant de migrer. Ne jamais restaurer sur la production pendant les tests ; aucun stockage payant sans accord.
- **Supervision** `/admin/sante` (`admin.access` + `bot.status.view`, aucune permission nouvelle) et `GET /api/admin/health` : lecture seule, chaque problème = explication + solution, aucun secret ni donnée de membre. `/api/health` public reste `{status:'ok'}`.
- **Résilience** : `createBackoff` (délai doublé jusqu'à 10 min après échec) sur les 6 boucles à file du bot ; audit : `docs/RESILIENCE-13-1.md`. Garde-fous financiers et messages collectifs inchangés.
- Étude Intelligence 2.0 : `docs/ETUDE-ZOBIUM-INTELLIGENCE-2-0.md` (aucune refonte ; 13.2 non commencée). Qualité : favicon `app/icon.svg`, `Cache-Control` des scènes, `public/scenes/PROVENANCE.json` (`tools/scene-provenance.mjs`), `statusMessage` (messages d'erreur clairs), `tools/truncation-audit.mjs`.

## Phase 13.2 — Intelligence 2.0, jalon 1 (règles critiques)
- `KnowledgeEmbedding` (vecteurs des passages PUBLIÉS, aucun droit pour le bot) ; `knowledge/embeddings.ts` : `syncEmbeddings` (incrémental), `hybridSearch` (lexical + sémantique, RRF ; sans encodeur = lexical inchangé). Vecteurs calculés hors production (`npm run wiki:embed`) ; **jamais de donnée de membre ni de clan encodée**. Le moteur `rules-v1` n'utilise pas encore la recherche hybride : le chargement d'un modèle en production exige l'accord du propriétaire (coût). Feuille de route : `docs/FEUILLE-DE-ROUTE.md` (dont la future phase d'icônes premium : aucune génération sans autorisation).
- **Jalon 2 (second avis sémantique ; revue sécurité faite : sauvetage jamais sur une « lacune connue », bot sans second avis, erreur admin = code de raison, nom de modèle validé ; en production figer le modèle hors ligne : `HF_HUB_OFFLINE=1` + cache pré-téléchargé, exception réseau Hugging Face à documenter)** : `assistant/semantic-assist.ts` n'agit jamais sur un refus de garde ; il retrouve QUELLE fiche est visée (embeddings e5-small q8, cosinus compressés → seuils par score z, calibrés sur les jeux de DÉVELOPPEMENT seulement) puis REJOUE la question dans le moteur à règles (le moteur reste l'unique producteur de réponses ; confiance plafonnée MEDIUM, note « rapprochée par recherche sémantique »). Modèle dans un **processus enfant** (`knowledge/semantic-process.ts`, env en liste blanche) arrêté après 120 s d'inactivité (seul moyen de rendre la mémoire) ; `createManagedEncoder` = chargement à la demande, file bornée, plafond mémoire, cache, délai, disjoncteur. `ASSISTANT_SEMANTIC=on|off` : **désactivé par défaut en production et en test**, repli automatique sur les règles. `@huggingface/transformers` n'est PAS une dépendance du dépôt. Garde « entrée vague » (`isContentless`) ; section « Pour aller plus loin » (`assistant/related.ts` : Académie, LIVE validé, outil STRATEGY, lecture seule). Aperçu admin : état sémantique dans `GET /api/admin/assistant/overview`. Jeux n° 10 (premier passage 58,9 %) et n° 11 (73,2 %) : `docs/BENCHMARK-VALIDATION-10.md`, `-11.md` ; ne pas adapter le moteur à leurs questions (jeu n° 12 pour toute correction). Étude et configurations d'hébergement : `docs/ETUDE-EMBEDDINGS-13-2.md` ; icônes (essai 9, détourage local `tools/imagegen/icons-cutout.py`, aucune génération) : `docs/ICONES-FEUILLE-ESSAI-9.md`.

## Phase 13.2.1 — intelligence conversationnelle avancée (règles critiques)
- Aucune permission ni droit nouveau (catalogue = 45). Couche LLM indépendante des fournisseurs (`packages/core/src/llm`), **désactivée par défaut** (`LLM_ENABLED=on` + clés en secrets d'environnement + réglage du site) ; **aucun appel réel n'a été fait**, les résultats d'un fournisseur simulé ne sont jamais présentés comme une performance d'IA. Aucun repli payant automatique, réservation atomique du budget avant l'appel, règlement après, arrêt général (`stopAll`). Réglages : `/admin/encyclopedie` (`wiki.manage` ET `settings.manage`, vérification en direct).
- Routage déterministe d'abord (règles, recherche documentaire, calculateurs) ; le LLM n'intervient que sur un passage documentaire déjà sélectionné, jamais sur une donnée de clan. Masquage ≠ anonymat ; le cache partagé ne contient que des réponses publiques impersonnelles ; conversations strictement par utilisateur.
- Mémoire de membre (`AssistantPreference`, `AssistantDiscordMemory`) : activée par défaut mais désactivable ; envoi des préférences au fournisseur et copie Discord = opt-in ; « Oublier » purge aussi le contexte des conversations ; effaçable, couverte par l'export/effacement RGPD ; le bot ne lit la mémoire que si le membre a activé la synchronisation. Pas d'appel LLM depuis le bot.
- Références visuelles : `tools/visual-references.mjs` (`visual:verify|review|accept`), acceptation jamais automatique. Icônes de jeu : bibliothèque future de 158 icônes, **aucune génération sans autorisation** (`docs/ICONES-COUTS-VERIFIES-13-2-1.md`) ; `GameIcon` n'affiche rien tant qu'une icône n'est pas au manifeste.
- **Sécurité (22-25)** : limiteur partagé PostgreSQL ; mémoire partagée du bot seulement si le rôle PostgreSQL du bot n'a aucun droit d'écriture (fermé sinon) ; plafonds, tarifs et activation payante = administrateur principal + phrase `AUTORISER LA DEPENSE` + audit transactionnel ; « Réponse utile » (`USEFUL`) anonyme, synthèse `GET /api/admin/assistant/insights` (`wiki.edit`), sans apprentissage automatique. Références visuelles : suivre `tools/visual/PROCEDURE.md` (état de l'assistant remis à zéro avant chaque passage). Rapports : `docs/RAPPORT-SECURITE-13-2-1.md`, `docs/COMPARATIF-IA-CONFIGURATIONS-13-2-1.md`.
- Benchmarks indépendants n° 12 et n° 13 : premier passage conservé tel quel (`docs/BENCHMARK-VALIDATION-12.md`, `-13.md`) ; benchmark n° 14 : premier passage 54,9 % (orchestrateur) conservé, score postérieur (62,7 %) NON indépendant → jeu n° 15 pour toute nouvelle correction. Phase 13.3 non commencée.

## Phase 13.2.2 — icônes premium (essai) et IA gratuite (règles critiques)
- Essai de 9 icônes raster (3 planches FLUX.2 Pro 2×2, 4 MP) : 0,16875 sur le plafond autorisé de 0,23 pollen ; **la bibliothèque complète n'est PAS autorisée** (nouvelle autorisation + recharge nécessaires, estimation 2,25 à 2,93 pollen) ; détourage local `tools/imagegen/icons-cutout-pilote.py`, démonstration isolée `tools/icons-pilot-demo.mjs`, rapport `docs/ICONES-PILOTE-13-2-2.md`. Droits d'utilisation NON établis par écrit : site privé seulement, rien en production.
- IA gratuite : guide téléphone `docs/GUIDE-IA-GRATUITE-TELEPHONE.md` (Groq + Cloudflare ; variables Railway sur le service **web** seulement, le bot n'appelle aucun modèle). Benchmark indépendant n° 15 (`packages/core/benchmark/held-out-15.ts`, `scripts/assistant-benchmark-15.ts`, `docs/BENCHMARK-VALIDATION-15.md`) : premier passage local règles 62,5 % / orchestrateur 60,7 % conservé ; **aucun appel réel** tant que l'utilisateur n'a pas fourni les clés (formulaire sécurisé) ET autorisé le benchmark ; le moteur n'est pas adapté à ce jeu (jeu n° 16 pour toute correction).

## Phase 13.3 — EL ZOBIUM PROGRESSION (règles critiques)
- **Aucune permission nouvelle** (catalogue = 45) : sa propre progression, les classements et les commandes = `profile.view` ; la fiche d'un autre membre = `profile.view` + `members.view` + choix du membre (visibilité « Clan ») ; lecture admin = `settings.view` ; écriture admin = `settings.manage` (`mutate`, `fresh`) ; drapeau financier = `contributions.view`. Un niveau, un titre ou un trophée **ne donne jamais** de permission, de grade ni de rôle Discord.
- Migration additive `20270201090000_phase133_progression` (11 tables `Progression*`, `XpEvent` en ajout seul : index unique d'attribution unique, déclencheurs, droits explicites ; le bot n'a que SELECT + UPDATE de `ProgressionNotice`). Toute évolution = nouvelle migration. RGPD : `_p133` dans la chaîne `robrun_privacy_anonymize`.
- Moteur unique `packages/core/src/progression` (`engine.ts` : synchronisation « état désiré » idempotente sous verrou par membre ; `catalog.ts` : règles, succès, titres, défis, objectifs ; `curve.ts` : niveaux 1-100 ; `service.ts` : vues ; `admin.ts` ; `goals.ts` ; `notify.ts`). **Désactivé par défaut** ; rien n'est compté avant l'activation (`countingFrom`). Les contributions sont **comptées, jamais en montant** (plafond hebdomadaire, rendement décroissant) : un membre riche ne gagne aucun avantage. Aucune écriture financière, aucune lecture d'un montant.
- Confidentialité : classements et fiches d'autres membres = **expérience publique** (hors événements financiers) et seulement pour les membres « Clan » ; trophées/titres/défis/objectifs financiers invisibles sans `contributions.view` ; secrets masqués ; l'historique relabelle les événements financiers. Notifications Discord désactivées par défaut, sans mention, jamais de donnée financière ni de trophée secret, confidentialité revérifiée à l'envoi.
- Un Wipe ne remet jamais à zéro les trophées ni le niveau ; saisons = classement à part, clôture manuelle. Attribution manuelle : motif 5-300 car., jamais négative ; annulation = écriture inverse. Reprise historique : simulation, lot réversible par compensation.
- **Fuites indirectes (revue sécurité)** : pour qui n'a pas `contributions.view`, le niveau, les titres de niveau et les trophées dérivés de l'expérience complète (`level`, `weeks_active`, `challenges_completed`, `goals_helped`) sont calculés/masqués sur l'expérience PUBLIQUE ; l'annonce Discord d'un niveau n'a lieu que s'il est atteint sans l'expérience financière (sinon `SKIPPED`) ; la vue admin (`settings.view`) filtre règles, attributions et alertes financières. `lastSeenLevel` n'avance que par `markLevelSeen` (célébration) ; verrou de synchro globale = `pg_try_advisory_xact_lock`.
- Synchronisation paresseuse (pas de service permanent) : `touchUser` ≥ 60 s, `syncGlobal` ≥ 5 min sous verrou. Le bot lit sans synchroniser (`readOnly`) : ses commandes `/niveau /succes /defis /titres /objectifs` (`/progression` désignait déjà le calculateur STRATEGY) montrent l'état écrit par le site.
- Outils : `npm run progression:simuler` (équilibrage, base de test seulement), `npm run progression:catalogue` (docs générées). Visuels : vectoriels provisoires + emplacements raster (`docs/CATALOGUE-GRAPHIQUE-13-3.md`) ; aucune génération. Détails : `docs/RAPPORT-13-3-PROGRESSION.md`.

## Phase 13.3.1 — PROGRESSION premium (règles critiques)
- **Aucune permission ni table nouvelle** (catalogue = 45). Une migration : `20270210090000_phase1331_progression_privacy` (acteurs d'administration pseudonymisés avec le même pseudonyme à l'effacement RGPD : `XpEvent.actorDiscordId`, `ProgressionSettings.updatedBy` + `historyLog[].by`, `XpRuleOverride.updatedBy`, `Season/Challenge/CollectiveGoal.createdBy`).
- **Courbe** (`curve.ts`) : `CURVE_COEFFICIENT = 5.3`, niveau 100 = 16 470 points (`legacyXpForLevel` conserve l'ancienne) ; le registre n'est JAMAIS réécrit. **Anti-fractionnement** : une seule contribution par membre et par jour du clan (Europe/Paris) compte (`onePerClanDay`, `data.ts`/`goals.ts`) ; aucun montant lu. Comparatif : `docs/COURBES-EXPERIENCE-13-3-1.md`. Prestige : étudié, non implémenté.
- **Audit** : `npm run progression:audit` → `docs/AUDIT-ACCOMPLISSEMENTS-13-3-1.md` ; `metricCeiling` (`ceilings.ts`, `progression.metricCeiling`) borne chaque mesure au contenu réel ; paliers hors contenu = `available:false` (« à venir », jamais suggérés) ; « Bientôt à portée » (`nearUnlocks`) sans 0 % ni titre lointain ; « À découvrir/Pour démarrer » (`discoverIdeas`) ; liens d'action `METRIC_ACTION` (`?vue=` et `?onglet=`).
- **Récompenses manquées** : `engine.ts` évalue les défis périodiques sur toutes les périodes récentes (`CATCH_UP_PERIODS` 14 j / 26 sem. / 12 mois, bornées par `countingFrom`) ; idempotent ; `occurredAt` conservé (saisons).
- **Reprise historique** : simulation OBLIGATOIRE (`previewHistory` → empreinte SHA-256 ; `applyHistory(…, fingerprint)` : 422 si absente, 409 `stale` si les données ou réglages ont changé, 409 `pending` si un lot inachevé existe) ; lot reprenable (`resumeHistory`, `completedAt`). Un administrateur ne peut jamais ajuster sa PROPRE expérience (403 `self`).
- **Notifications** : salon vérifié EN DIRECT à l'enregistrement (422 salon inconnu/interdit, 503 Discord injoignable) ; pied `Progression n° <id>` (`NOTICE_MARKER_PREFIX`), message déjà publié retrouvé à la reprise (aucun doublon). Synchronisation globale bornée (`budgetMs`, 150 membres/passe) ; classements : synchro plafonnée à 1,5 s.
- **Cohérence des niveaux** : un viewer avec `contributions.view` (et la ligne du membre lui-même) voit le niveau calculé sur l'expérience COMPLÈTE ; les autres, sur l'expérience PUBLIQUE, avec une note explicative. Membre parti (`inGuild` faux) : fiche invisible aux autres.
- **Profil et Discord** : section « fiche de joueur » de `/membres/[id]` (specialités déduites d'activités vérifiables : `specialtiesOf`, ≥ 3 actes) ; `/profil` (reste sous `contributions.view`) ajoute un embed de progression + bouton du site seulement s'il n'est PAS publié ; pied `PROGRESSION · mise à jour par le site` sans mention financière. Aperçus : `apps/web/test/phase1331-discord-preview.test.ts` (`ZOBBOT_PREVIEW_DUMP=1`), `tools/zobbot-preview/` (groupe `progression`), `docs/APERCU-DISCORD-13-3-1.md`.
- **Outils** : `npm run progression:demo` (6 profils fictifs, objectifs, défi, saison ; base « test » seulement ; XP de rattrapage dépendant de l'horloge réelle), `npm run progression:perf` (45/100/250 membres, `docs/PERFORMANCE-PROGRESSION-13-3-1.md`), catalogue graphique recalculé `docs/CATALOGUE-GRAPHIQUE-13-3-1.md` (46 icônes raster, aucune génération). Rapport : `docs/RAPPORT-13-3-1-PROGRESSION-PREMIUM.md`.

## Outillage de développement (phase « Renforcement de l'environnement »)
- Paquet autonome `tools/` (hors workspaces, hors images Docker, `tools/node_modules` ignoré) : axe-core + `@axe-core/playwright`, Lighthouse, Knip, Sharp, SVGO, Playwright Test ; Semgrep en venv Python (`~/.venvs/semgrep`, jamais le paquet npm homonyme). Installation, commandes, versions, limites : **`docs/GUIDE-OUTILS-EL-ZOBIUM.md`** (à lire avant d'utiliser un outil).
- Ces outils **ne modifient ni le code, ni les règles, ni les données** : ils produisent des rapports (`tools/reports/`). Rien n'est supprimé automatiquement (Knip = candidats à relire) ; aucune règle d'accessibilité n'est désactivée pour passer au vert ; les références visuelles ne sont **jamais** acceptées automatiquement (`npm run visual:update` = action explicite, images relues).
- Semgrep : règles locales `security/semgrep/robrun.yml`, `--metrics=off`, aucune donnée envoyée ; distinguer vulnérabilité confirmée / faux positif (tableau dans le guide). `tools/check-guards.mjs` vérifie que chaque handler d'API appelle `guardApi`/`guardRoute`.
- Lighthouse : toute mesure sur le serveur de développement est **indicative** et ne doit jamais être présentée comme celle de Railway ; mesure « production » = `next build` + `next start` sur la machine de travail, pas Railway.
- Illustrations : `node tools/illustrations.mjs` (originaux dans `assets/illustrations/originaux/`, jamais modifiés ni écrasés ; sorties dans `apps/web/public/scenes/`).
- Skills : `frontend-design` (copie officielle Apache-2.0, `UPSTREAM.md`), `unslop` (sur demande seulement), `design:*`, `security-review`, `code-review`, `security-reviewer` (lecture seule) : quand les utiliser → matrice du guide. UI UX Pro Max : **skill principal installé** (`UPSTREAM.md` du skill, MIT) ; jamais `--persist`/`--preview`/`--output-dir`, ni le sous-skill de logos (API d'images externes), ni le CLI npm ; la direction EL ZOBIUM validée prime sur ses recommandations.
- Génération d'illustrations : outil `tools/imagegen/` (file persistante, quotas, aucune dépense automatique, vrais modèles d'image uniquement, jamais de SVG/Canvas/Python comme substitut) : **`docs/GUIDE-GENERATION-IMAGES.md`**. Jamais de clé dans le dépôt ni dans le chat (secret réseau de l'environnement).
- Méthode : un seul traitement lourd à la fois (Lighthouse jamais en parallèle d'un autre), arrêter les serveurs de démonstration inutilisés, captures par lots, tests ciblés pendant le développement, suite complète à la validation seulement, décisions notées dans le guide/ce fichier avant tout résumé de contexte.

## Phase 13.2.3 — ROB RUN ASSETS (règles critiques)
- Catalogue central `GameAsset` (migration additive `20270120090000`, `packages/core/src/assets`) : 482 objets MetaForge, **aucune image du jeu déployée** : droits non établis (rapport `docs/RAPPORT-13-2-3-ASSETS.md`). Une image n'est affichée que si `VALIDATED` + licence `VERIFIED` + chemin local sûr + empreinte (contrainte SQL ET `isImageDisplayable`) ; sinon silhouette originale. Association par identifiant, **jamais par le nom** (30 noms partagés) ; une variante n'hérite jamais de l'image d'une autre.
- `npm run assets:sync` (`--inventaire` hors ligne, `--appliquer` base) : non destructif. Administration `/admin/ressources` (`wiki.edit` lecture, `wiki.manage` écriture, aucune permission nouvelle). Le bot n'a que SELECT ; le LLM n'invente jamais d'URL ni d'identifiant (vignette = `assetThumbnailUrl`). `/game-assets/` n'est PAS public. `tools/assets-optimize.mjs` : Sharp, WebP, dédoublonnage.
- Aucune génération des 158 icônes sans nouvelle autorisation. `resetDb` vide `GameAsset`.

## Phase 13.2.4 — import par lots, inventaire, avatars (règles critiques)
- Import graphique : `npm run assets:import` (`--apercu` sans écriture, `--appliquer`, `--remplacer`) ; association **par identifiant seulement** (`assets/import.ts`, identifiant partagé = ignoré) ; validation groupée `POST /api/admin/ressources/lot` (`wiki.manage`, ≤ 200, licence obligatoire). Règle d'affichage inchangée (VALIDÉ + licence vérifiée + chemin sûr + empreinte). Aucune permission nouvelle.
- Encyclopédie : vue `inventaire` par défaut (catégories à grille), pagination `pg` (96/page), `searchEntries` accepte `offset` et un plafond de 200. STRATEGY : comparaison partageable `?onglet=armes&cmp=a,b`, équipement en sac. `Avatar` repli sur l'initiale.
- Phase 13.3 : seulement préparée (`docs/PREPARATION-PHASE-13-3.md`, courbe pure `progression/curve.ts` non branchée). Détails : `docs/RAPPORT-13-2-4.md`.

## Phase 13.4 — COMMAND CENTER (règles critiques)
- **Aucune permission nouvelle** (catalogue = 45) : voir = `events.view` ; répondre, disponibilités, équipement déclaré, cases personnelles = `events.respond` ; planifier, escouades, missions, briefing = `events.update` (+ `events.create` pour séries et création guidée) ; réglages, modèles = `events.manage` ; note financière et budget = `contributions.view`. Une escouade, un chef d'escouade ou un niveau ne donne **jamais** un droit du site ni un rôle Discord. Migration additive `20270310090000_phase134_command_center` (immuable).
- Cœur `packages/core/src/command` (`plan.ts`, `prep.ts`, `people.ts`, `overview.ts`, `guided.ts`, `calendar.ts`, `companion.ts`, `settings.ts`) ; handlers `apps/web/src/server/handlers/command.ts` ; pages `/commandement`, `/commandement/nouvelle`, `/commandement/operations/[id]`, `/admin/commandement`. Opération invisible, privée ou **brouillon** = 404 (jamais 403) ; les brouillons ne sont jamais publiés ni inclus dans les automatisations, l'ICS ou le calendrier d'un non-gestionnaire.
- **États** : `DRAFT → PLANNED → REGISTRATION → READY → IN_PROGRESS → DONE` (+ `CANCELLED`) ; les réponses ne sont acceptées qu'en `REGISTRATION`/`READY` pour une opération qui a un plan (`not_open` sinon) ; un plan ajouté à une opération déjà ouverte reste `REGISTRATION`. `maxOpenSignups` = nombre maximal d'opérations en `REGISTRATION` simultanées (verrou `command:open-signups`).
- Équipement = **déclaré** par les membres, jamais l'inventaire réel ; hors gestionnaires on ne montre que « couvert / non couvert ». Disponibilités déclarées, jamais déduites du statut Discord ; noms visibles seulement si le membre est « listé ». Aucune XP pour inscription, mission ou préparation ; seule la présence marquée compte (moteur PROGRESSION inchangé).
- Discord : annonce enrichie (`events/embed.ts`, `EventPlanSummary`), bouton Briefing (`b`), message existant édité (`requestDiscordRefresh` appelé par `savePlanInTx` et `setLifecycle`) ; rappels = `reminderOffsets` par opération, vides par défaut.
- Compagnon INTELLIGENCE (`command/companion.ts`, `assistant/clan.ts`) : déterministe, jamais de LLM, ni cache public, ni historique ; refuse banque/solde/contributions ; disponibilités seulement avec `events.update`. Benchmark indépendant n° 16 : `docs/BENCHMARK-VALIDATION-16.md` (premier passage 78,3 % conservé).
- Outils : `npm run command:demo` (jeu fictif, base « test » neuve : le journal des missions est en ajout seul), `npm run command:perf` (45/100/250), `tools/capture-command.mjs` (captures), pages dans `tools/lib/pages.mjs`. Rapport : `docs/RAPPORT-13-4-COMMAND-CENTER.md`.

## Phase 13.4.1 — ROB RUN ASSETS COMPLETE (règles critiques)
- **Aucune permission, table ni migration nouvelle pour les images** (la migration `20270320090000_phase1341_bot_rights` concerne la clôture du COMMAND CENTER : bot réduit à SELECT sur `OperationPlan`/`OperationObjective`, aucun droit sur les autres tables du COMMAND CENTER, sauf SELECT + DELETE sur `OperationRosterEntry` (migration `20270320100000` : le clic « Absent » retire le membre de la composition) ; `OperationPlan.creationKey` et `CommandSettings.defaultReminderOffsets`). Création guidée et séries : clé d'idempotence ; composition d'équipe : `expectedVersion` (409 si périmée).
- **Aucune image du jeu n'est déployée tant qu'aucune autorisation écrite n'existe** (`docs/RECHERCHE-SOURCES-13-4-1.md`) : ne jamais télécharger, extraire des fichiers du jeu ni contourner un défi/403 ; ne jamais envoyer les demandes de `docs/DEMANDES-AUTORISATION-13-4-1.md` sans l'accord de l'utilisateur. Catalogue rafraîchi : 495 objets (relevé `docs/ressources/slugs-metaforge-2026-12-18.json`).
- `loadGameImages` indexe les images affichables par `slug` ET par identifiant de catalogue (COMMAND CENTER : `GameImageThumb`, rend rien sans image validée). `/admin/ressources` distingue « trouvée », « intégrée et autorisée », « en attente », variantes manquantes et provenance (`assetStats`). Rapport : `docs/RAPPORT-13-4-1-ASSETS.md`.
- **13.4.1 (suite)** : illustrations ORIGINALES de repli pour les 495 objets (`lib/glyph-kind.ts` : `glyphKindOf(type, category)`, type d'abord puis catégorie ; ne jamais les présenter comme des images du jeu, `GlyphNote`). `npm run assets:correspondance` (hors ligne, rien téléchargé). Aucune source lue n'autorise la réutilisation des images (`docs/RAPPORT-13-4-1-INTEGRATION.md`) ; ne pas demander l'ouverture d'hôtes d'images tiers ni contourner un refus de l'environnement. Planche : `tools/assets-planche.tsx`.
- **13.4.1 (finition)** : ACADEMY reliée au catalogue (`academy/gear.ts`, `ACADEMY_GEAR`, `moduleGear`, `buildVisualQuiz` : inactif sous 4 images authentiques) ; Discord illustré par `assets/discord.ts` (`discordItems`, `itemLink`, `firstThumb`, `operationGear` : lien seulement pour une fiche PUBLIÉE, vignette seulement pour une image VALIDÉE sur un site https) ; le bouton Briefing et `/wipe infos` ajoutent le matériel PLANIFIÉ (jamais l'équipement déclaré ni un budget) ; migration `20270320110000` : le bot lit `OperationLoadoutItem` (SELECT seul). Vérification des armes : `npm run assets:armes` (`assets/weapons-check.ts`, `docs/VERIFICATION-ARMES-13-4-1.md`). **Procédure d'import unique : `npm run assets:final`** (aperçu par défaut ; `--appliquer` ; `--valider --licence="…≥30 car." --autorisation-ecrite`). Les tests qui amorcent `GameAsset`/`KnowledgeEntry` sous le rôle restreint passent par le client propriétaire. Catalogue des 50 icônes premium (aucune génération) : `docs/ICONES-13-4-2-CATALOGUE.md`. Rapport : `docs/RAPPORT-13-4-1-FINAL.md`.

## Phase 13.4.2 — EL ZOBIUM PREMIUM GRAPHICS (règles critiques)
- **Génération réelle faite, autorisée** : 0,90 pollen sur 0,945 (13 planches FLUX.2 Pro à 4 MP + 5 rendus héros à 2 MP ; cumul 1,6675 / 1,90 ; solde payant restant 0,3325 ; aucune recharge). L'outil `tools/imagegen` a une **limite de phase indépendante** (`phaseBudget` de `imagegen.config.json` : 0,945, départ 0,7675) en plus du plafond cumulé (1,90) ; les coûts sont mesurés par taille (`modèle@NMP` : 2 MP = 0,03375, 4 MP = 0,05625). FLUX.2 Pro exige des dimensions multiples de 16 (héros 1408×1408). **Ne jamais relancer `run` sans nouvelle autorisation** : la marge restante (0,045) est inférieure à une planche.
- **46 icônes retenues sur 50** (`assets/illustrations/premium-13-4-2/provenance.json` : `retenues` + `refusees`). Refusées, donc absentes du manifeste : `recompense-caisse`, `vide-recherche`, `vide-hors-ligne`, `trophee-saison` ; repli dans `lib/premium-art.ts` (états vides → `vide-coffre`, caisse → `recompense-coffre`, trophée légendaire → `trophee-couronne`). Leçon : les planches 2×2 donnent de bien meilleurs objets que les 3×3. Détourage local `tools/imagegen/premium-process.py` (clé « violet » relative au bord, fondu sur le fond, intérieur forcé opaque) ; finalisation `premium-finalize.py` ; WebP 32→512 dans `apps/web/public/icons/` (public : vignettes Discord), originaux conservés (`originaux/alternatives/premium-*`, jamais modifiés, C2PA non retiré).
- **Catalogue centralisé** `apps/web/src/lib/premium-art.ts` (aucune icône référencée ailleurs ; test `phase1342-premium-art`) ; l'écusson par palier de niveau (`LEVEL_EMBLEM_BY_BAND`, `levelEmblemId`) vit dans le cœur (`progression/curve.ts`) pour que site et bot partagent la même table. Ces icônes sont des illustrations ORIGINALES générées par IA : jamais présentées comme des images du jeu (pied de page du site) ; ne remplacent aucune image ROB RUN.
- **Droits** : seul flux.2-pro utilisé ; les conditions BFL (Outputs utilisables à titre personnel ou commercial par l'utilisateur et ses « End Users », pas de retrait C2PA, pas d'entraînement d'autres modèles) donnent une base contractuelle raisonnable par interprétation, SANS confirmation écrite de Pollinations (demande seulement rédigée, jamais envoyée) ; protection par le droit d'auteur incertaine ; le caractère privé du site n'est pas jugé suffisant à lui seul.
- Interface : `ScrollRail`/`useScrollHints` (`components/ui/scroll-rail.tsx`) = rails d'onglets défilants avec dégradé de bord (encyclopédie mobile, COMMAND CENTER, PROGRESSION) ; plaques de titres par rareté (`TitleDto.rarity`, cosmétique : aucune règle d'attribution modifiée) ; états vides illustrés. Discord : `iconThumb` (`commands/design.ts`) n'ajoute une vignette `/icons/…` que sur un site https (`/niveau`, `/aide`) ; l'aperçu local `tools/zobbot-preview/render.mjs` lit les icônes sur disque. Aucune permission, migration ni règle métier ajoutée (catalogue = 45). Rapport : `docs/RAPPORT-13-4-2.md`.
