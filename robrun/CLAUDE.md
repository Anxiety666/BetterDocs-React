# CLAUDE.md — ROB RUN

Plateforme web privée + bot Discord pour le jeu ROB RUN. Ce fichier fixe l'architecture et les conventions : **le relire
avant toute nouvelle phase** et le mettre à jour quand une convention change.

> Contexte du dépôt : le projet vit dans le sous-dossier `robrun/` (le reste du dépôt est un ancien site Gatsby sans
> rapport, à ne pas toucher). Toutes les commandes ci-dessous s'exécutent depuis `robrun/`.

## État d'avancement

- **Phase 1 (faite)** : infrastructure, authentification Discord OAuth2, RBAC, synchronisation des rôles, administration
  des permissions, journal d'audit.
- **Aucune fonctionnalité métier ROB RUN n'existe encore.** Ne pas en ajouter sans demande explicite de la phase suivante.
- Le flux OAuth2 réel n'a **jamais été exécuté avec de vrais identifiants Discord** (voir « Tests »). Ne jamais
  prétendre le contraire ni ajouter de contournement de connexion (« dev login », « fake user »…).

## Stack et versions (épinglées)

Node 22 · TypeScript 5.9 · Next.js 15.5 (App Router) + React 19.1 · Tailwind CSS 4.3 · Prisma 6.19 + PostgreSQL 16 ·
discord.js 14.28 · Zod 4.6 · Vitest 3.2 · tsx 4.23. Les `overrides` du `package.json` racine corrigent des CVE
transitives (`postcss`, `effect`, `deepmerge-ts`) : ne pas les retirer sans relancer `npm audit --omit=dev`.

## Arborescence et responsabilités

```
robrun/
├─ packages/
│  ├─ db/        @robrun/db   — schéma Prisma, migrations, client singleton (`getPrisma`, `createPrisma`)
│  └─ core/      @robrun/core — TOUTE la logique partagée web + bot (aucune dépendance à Next ni à discord.js)
│     └─ src/ config · logger · audit · permissions/ (catalogue, évaluation, délégation)
│             discord/ (client REST + limites de débit) · sync/ (rôles, membres, réconciliation) · access/ (fraîcheur)
├─ apps/
│  ├─ web/       @robrun/web  — Next.js : pages, routes API, garde d'autorisation, UI
│  └─ bot/       @robrun/bot  — discord.js : événements -> base ; boucle de réconciliation
├─ test-support/ — faux Discord (TESTS UNIQUEMENT), helpers de base de test
├─ Dockerfile · docker-compose.yml · .env.example
```

Principes :

- **Services indépendants, données et règles partagées.** Web et bot ne s'appellent jamais ; ils communiquent par la base
  PostgreSQL et par Discord. Toute règle métier partagée (permissions, synchronisation, fraîcheur) va dans `@robrun/core`.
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
4. **Fraîcheur** (`access/resolve.ts`, `policyFor`) : permission ordinaire → cache accepté 300 s, sinon revérification
   Discord en direct, et si Discord est KO tolérance dégradée jusqu'à 3600 s ; permission **sensible**
   (`sensitive: true` au catalogue) → cache 60 s max, **aucune tolérance** si Discord est KO (503). Toute erreur Discord
   (réseau, 5xx, 429 long, 401/403 du jeton bot) = « non vérifié » = aucun privilège.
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
9. **Anti-élévation** (`permissions/delegation.ts`) : on ne peut accorder/retirer que des permissions qu'on détient.
   L'admin principal (`ADMIN_DISCORD_USER_ID`) détient tout le catalogue, tant qu'il est membre du serveur ; ce droit
   n'est modifiable que par la configuration.
10. **Audit** : tout changement de permissions, rôle supprimé/renommé, départ de membre, connexion/refus est écrit dans
    `AuditLog` (ajout seul, dans la même transaction que le changement). Jamais de secret dans `details`.
11. Aucune variable `NEXT_PUBLIC_*` pour un secret. `import 'server-only'` en tête de tout module serveur du web.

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
- **Écritures sensibles** : transaction Prisma + `writeAudit(tx, …)` dans la même transaction.
- Appels Discord : uniquement via `DiscordClient` (limites de débit, délais, erreurs typées, validation de réponse).
  `DiscordUnavailableError` = « non vérifié ».
- Pas de dépendance ajoutée sans nécessité ; vérifier `npm audit --omit=dev` après tout ajout.
- Pas de `any` ni de contournement de type ; `strict` + `noUncheckedIndexedAccess` sont actifs.

## Commandes

```bash
npm install                      # génère aussi le client Prisma (postinstall)
npm run db:migrate:dev           # migrations en développement (DATABASE_URL requis)
npm run dev:web                  # http://localhost:3000
npm run dev:bot                  # bot Discord (jeton + intent « Server Members » requis)
npm run typecheck                # tous les workspaces
npm run build                    # build Next.js de production
TEST_DATABASE_URL=postgresql://…/robrun_test npm test   # base dont le nom contient « test » (elle est vidée !)
```

## Tests

- Vitest, **PostgreSQL réel** (migrations appliquées par `test-support/global-setup.ts`) ; refuse une base sans « test »
  dans son nom.
- `test-support/fake-discord.ts` simule l'API Discord **en mémoire** (injectée via `fetch`). `fake-discord-server.ts` la
  sert en HTTP pour des essais navigateur en `next dev` (la surcharge `DISCORD_API_BASE_URL` est refusée en production).
  Ces outils **ne remplacent pas** un test avec de vrais identifiants Discord.
- Toute nouvelle route protégée doit avoir des tests : non connecté (401), sans permission (403), CSRF/origine,
  validation d'entrée, et — si sensible — Discord indisponible (503) et rôle retiré pendant la session.
- Technique « mutation » utilisée en phase 1 pour valider les tests : désactiver une garde (state, CSRF, origine,
  anti-élévation, fraîcheur, expiration) et vérifier qu'au moins un test échoue.

## Limitations connues (à traiter dans les phases suivantes si besoin)

- Limiteur de débit **en mémoire** (par instance) → Redis si plusieurs instances web.
- Pas de hiérarchie de rôles Discord (position) dans l'anti-élévation : seule la détention de la permission compte.
- Les images Docker n'ont pas pu être construites dans l'environnement de développement de la phase 1.
- Avatar : si `cdn.discordapp.com` est injoignable, l'image est simplement cassée (pas de repli client).
