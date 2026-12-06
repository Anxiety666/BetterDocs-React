<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 120-144 avant allègement). -->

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
