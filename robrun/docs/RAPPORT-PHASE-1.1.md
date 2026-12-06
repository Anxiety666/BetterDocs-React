# Rapport — Phase 1.1 : consolidation, sécurité et préparation à la mise en service

Branche : `claude/robrun-phase1-infra-auth-ex6u8m` · Aucune fonctionnalité métier ROB RUN n'a été ajoutée.
Le projet Gatsby à la racine du dépôt n'a pas été modifié. Un seul fichier est hors de `robrun/` :
`.github/workflows/robrun-ci.yml` (GitHub n'exécute que les workflows situés à la racine du dépôt).

## 0. Lecture rapide — ce qui est prouvé et ce qui ne l'est pas

| | Statut |
|---|---|
| 218 tests automatiques (Vitest) contre un **PostgreSQL réel** et un **faux Discord en mémoire** | ✔ exécutés, 218/218 réussis |
| Les mêmes tests web (82) + `audit-db` (3), exécutés **avec le rôle PostgreSQL restreint** `robrun_app` | ✔ exécutés, 85/85 réussis |
| Validation des tests par **mutation** (25 gardes désactivées une à une) | ✔ exécutée, 25/25 mutations « tuées » (voir §9) |
| `format:check`, `lint`, `typecheck`, `build` | ✔ exécutés, sans erreur ni avertissement |
| `npm audit --omit=dev` | ✔ 0 vulnérabilité |
| `npm run doctor` exécuté pour de vrai | ✔ partiellement : mode `--hors-ligne` et sorties de secours vérifiés ; **les contrôles Discord n'ont jamais atteint Discord** |
| Flux OAuth2, bot, intents, positions de rôles **avec un VRAI Discord** | ✘ **non réalisé** (le bac à sable bloque discord.com ; aucun identifiant réel). À valider avec le guide §11 |
| Construction des images Docker, `docker compose up` | ✘ **non réalisé** (pas de démon Docker) |
| Exécution du workflow GitHub Actions | ✘ **non réalisé** (jamais poussé/exécuté) |

## 1. Audit de sécurité de la phase 1 — constats et corrections

Méthode : relecture complète du code de la phase 1 selon les axes demandés, puis, pour chaque constat corrigé, un test
qui échoue sans le correctif (validé par mutation, §9).

| # | Axe | Constat | Gravité | Correction |
|---|---|---|---|---|
| A1 | Concurrence | Modification de permissions : lecture-puis-écriture non atomique (TOCTOU) ; deux administrateurs pouvaient s'écraser, ou contourner l'anti-élévation en parallèle | **Haute** | Une transaction unique sous `pg_advisory_xact_lock` (`permissions/lock.ts`) : vérifications et écriture sérialisées, aussi prises par `handleRoleDeleted` |
| A2 | Escalade verticale | Aucune hiérarchie : un gestionnaire pouvait modifier un rôle supérieur ou égal au sien | **Haute** | §2 |
| A3 | Escalade verticale | Un acteur pouvait se retirer indirectement ses propres droits / manipuler son niveau | Moyenne | `permissionsLostByActor` (auto-modification refusée) |
| A4 | Fraîcheur | Tolérance de 1 h sur des rôles périmés si Discord est KO ; cache ordinaire 300 s | **Haute** | §3 : plus aucune tolérance, ≤ 60 s |
| A5 | Fraîcheur | Un rafraîchissement lent pouvait **écraser** un événement du bot plus récent (retour d'un rôle retiré) | **Haute** | `applyMemberState` avec `ifOlderThan` (`updateMany` conditionnel atomique) |
| A6 | Synchronisation | Événements du bot traités sans ordre par membre ; un échec était ignoré en silence (cache conservé comme « à jour ») | **Haute** | `KeyedQueue` par membre/rôle ; sur échec : **invalidation** du cache ; invalidation globale à la (re)connexion de la passerelle |
| A7 | Synchronisation | La réconciliation marquait un membre « parti » sur une simple absence de liste | Moyenne | Confirmation individuelle `getGuildMember` (404) avant toute révocation, sinon invalidation |
| A8 | Disponibilité | File d'attente Discord par bucket non bornée (mémoire) ; appels redondants simultanés | Moyenne | `maxQueuePerBucket` ; single-flight par `userId:maxAge` ; disjoncteur (3 échecs → 5 s) |
| A9 | Entrées | `parseCookies` : objet à prototype (`__proto__`, `constructor`…) | Basse | Objet sans prototype + `Object.hasOwn` |
| A10 | Abus | Journal d'audit inondable par des `state` invalides répétés | Moyenne | Écriture d'audit limitée par IP |
| A11 | Fuite | `Referer` pouvait porter `code`/`state` du retour OAuth2 | Moyenne | `Referrer-Policy: no-referrer` sur les redirections d'authentification |
| A12 | Intégrité | Immuabilité du journal d'audit seulement « par convention » | Moyenne | Trigger `AuditLog_append_only` (UPDATE/DELETE refusés) + rôle `robrun_app` (SELECT/INSERT seuls) |
| A13 | Défense en profondeur | Un seul rôle PostgreSQL superutilisateur pour tout | Moyenne | Rôle restreint `robrun_app` (DML seul, pas de DDL/TRUNCATE, pas d'accès à `_prisma_migrations`) ; conteneurs `cap_drop: [ALL]`, `no-new-privileges` |
| A14 | Passage à l'échelle | Limiteur de débit en mémoire par instance | Moyenne | §4 |
| A15 | Exploitation | Healthcheck Docker sans route dédiée | Basse | `/api/health` public, minimal (`{status:'ok'}`, 503 si base KO) |

**Examinés et jugés corrects** (aucun changement) : contournement d'authentification (chaque page appelle `requireRoute`,
chaque route API `guardApi`) ; accès direct aux API (401/403 testés) ; fixation de session (nouveau jeton à chaque connexion,
seul le HMAC est stocké) ; détournement de session (cookies `HttpOnly`/`SameSite=Lax`/`__Host-`/`Secure`, expiration
absolue et d'inactivité, CSRF HMAC lié à la session, contrôle d'origine) ; fuite de secrets (journaux expurgés, `details`
d'audit sans secret, jeton utilisateur jamais stocké) ; communication bot↔site↔base (web et bot ne s'appellent pas ; la
base est sur un réseau Docker interne).

**Examinés et NON retenus** (décision documentée) :

- *Liaison de la session à l'User-Agent* : fausse sécurité (falsifiable) et source de déconnexions injustifiées.
- *CSP sans `style-src 'unsafe-inline'`* : Next/Tailwind injectent des styles ; la CSP à nonce couvre les scripts. Risque résiduel accepté.
- *`Host` du middleware pour la redirection* : l'origine est déduite de la configuration, jamais de la requête.
- *Redis* pour le limiteur : voir §4.
- *`exactOptionalPropertyTypes`* : activé pour essai, 17 erreurs dues aux typages Prisma/DOM hors de notre code ; retiré et documenté plutôt que contourné par des casts.

## 2. Hiérarchie des rôles (règles centralisées)

Code : `packages/core/src/permissions/hierarchy.ts`, `delegation.ts` et `admin/role-permissions.ts`
(`setRolePermissions` est le **seul** point d'écriture des octrois).

1. **Position.** Un acteur ne modifie qu'un rôle dont la position Discord est **strictement inférieure** à celle de son rôle le
   plus haut (`topRolePosition`, `canManageRole`). Les positions sont relues **en direct** auprès de Discord à chaque édition
   (jamais le cache) ; si la position en cache diffère, elle est resynchronisée.
2. **Anti-élévation.** Seules les permissions que l'acteur détient peuvent être accordées/retirées (`forbiddenChanges`).
3. **Auto-impact.** Une édition qui retirerait à l'acteur une permission effective qu'il possède est refusée
   (`permissionsLostByActor`, calculé avec ses rôles actuels et le futur état des octrois).
4. **Atomicité.** Les trois contrôles et l'écriture + l'audit se font dans la même transaction, sous verrou consultatif.
5. **Audit des refus** : `permission.hierarchy_blocked`, `permission.escalation_blocked`, `permission.self_modification_blocked`.
6. **Administrateur principal** (`ADMIN_DISCORD_USER_ID`) : exempt de 1 et 3, conserve donc le mécanisme de secours, **à condition
   d'être membre du serveur** (sinon aucun droit). 
7. API : `403` avec `hierarchie_interdite` / `elevation_interdite` / `auto_modification_interdite` ; `503 verification_impossible`
   si les rôles ou positions ne peuvent pas être vérifiés (refus par défaut). UI : rôles non éditables en lecture seule (🔒).

## 3. Synchronisation Discord et fraîcheur

| Cas | Politique |
|---|---|
| Permission ordinaire | cache ≤ **60 s** (`PERMISSIONS_MAX_AGE_SECONDS`, plafond 60 imposé par la config) |
| Permission sensible (`admin.access`, `permissions.manage`, `audit.view`) | ≤ **10 s** par défaut (`SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS`, 0..60, jamais supérieur à l'ordinaire) |
| Action modifiante sensible (écriture) | vérification **en direct** de l'acteur (`fresh`) |
| Discord injoignable, erreur, 429 long, jeton bot refusé, disjoncteur ouvert | « non vérifié » → **refus** (503), jamais de repli sur du périmé |
| `PERMISSIONS_STALE_GRACE_SECONDS` | supprimée ; si elle est encore définie, `npm run doctor` avertit qu'elle est ignorée |
| Événement du bot (rôle ajouté/retiré, renommage, suppression de rôle, départ/exclusion/bannissement) | appliqué dans l'ordre par membre ; **départ = révocation immédiate des sessions** |
| Événement non traitable | cache du membre **invalidé** (`rolesVerifiedAt = null`) ; suppression de rôle non traitée → **tous** invalidés |
| Passerelle (re)connectée / démarrage du bot | invalidation globale puis réconciliation |
| Réconciliation périodique (10 min) | départ confirmé membre par membre (404) avant révocation ; sinon invalidation |
| Limites de débit Discord | file par bucket bornée, respect de `Retry-After`/`X-RateLimit-*`, single-flight, disjoncteur |

Délais maximaux de prise en compte d'un retrait de rôle : **bot actif** → le temps du transport de l'événement ; **bot arrêté**
→ ≤ 60 s (≤ 10 s pour l'administration). Ces délais sont ceux **de la logique**, vérifiés avec une horloge simulée ; le délai
réel de remise des événements par Discord n'a pas été mesuré.

## 4. Limitation de débit multi-instances

Choix : **PostgreSQL** (déjà indispensable) plutôt que Redis (nouveau service à déployer, sécuriser, sauvegarder, surveiller).

- `packages/core/src/rate-limit.ts` : (1) fenêtre glissante **locale** en mémoire, qui absorbe la plupart des abus sans
  coût ; (2) compteur **partagé** `RateLimitBucket`, fenêtre fixe avec pondération de la fenêtre précédente, mis à jour par
  **une seule requête SQL atomique** (upsert), correct entre instances.
- Si la base est en panne : repli sur le seul compteur local (jamais « tout autoriser » sans limite, jamais « tout refuser »).
- Purge opportuniste + par la réconciliation du bot. Clés normalisées/bornées ; IP fiable uniquement avec `TRUST_PROXY=true`.
- Coût : une requête SQL par appel limité (routes d'authentification et mutations seulement). À remplacer par Redis uniquement si la
  charge l'exige.
- Tests : `rate-limit.test.ts` (7), dont le partage entre deux « instances » (deux clients Prisma distincts), l'expiration des
  fenêtres, le repli, la purge, et `hardening.test.ts` (limite appliquée de bout en bout).

## 5. Outillage qualité

- **TypeScript strict** : `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noUnusedLocals/Parameters`, `noImplicitReturns`,
  `noFallthroughCasesInSwitch`, `allowUnreachableCode: false`, `noUncheckedSideEffectImports`, `useDefineForClassFields`.
- **ESLint 10** (config à plat : `recommendedTypeChecked` + `stylisticTypeChecked` de `typescript-eslint`, complétées par `no-floating-promises`,
  `no-misused-promises`, `await-thenable`, `switch-exhaustiveness-check`, `no-unnecessary-condition`, `eqeqeq`, `no-console`, `no-eval` ; plugins `next` et `react-hooks`) + **Prettier 3.10**.
  107 constats initiaux **corrigés dans le code** (`no-floating-promises`, `no-misused-promises`, `no-unnecessary-condition`, etc.).
  **Aucune règle désactivée globalement.** Seule dérogation ciblée : `no-console` pour `scripts/**` et `doctor/**`
  (leur rôle est d'écrire sur la console) ; le logger applicatif, lui, écrit via `process.stdout/stderr`.
  `eslint-config-prettier` sert uniquement à ne pas dupliquer le formatage.
- **Commandes** : `format:check`, `lint`, `typecheck`, `test`, `build`, et `check` (les enchaîne), `doctor`.
- **CI** (`.github/workflows/robrun-ci.yml`) : PostgreSQL de service ; format, lint, typecheck, tests, tests web avec le rôle
  restreint, build, `npm audit --omit=dev --audit-level=high`. **Jamais exécutée sur GitHub** (je ne peux pas la lancer d'ici) ;
  chaque étape a été exécutée localement avec la même commande.
- Vitest 3.2.7 → **5.1.2** (avis de sécurité sur l'ancienne version) ; `vitest.config.mts`.

## 6. `npm run doctor`

Détail : `packages/core/src/doctor/` (logique pure, testée avec 32 tests) et `scripts/doctor.ts`. Vérifie : Node ≥ 22 ; variables
(présence, format, valeurs factices, **sans afficher de secret** ; URL de base affichée sans identifiants) ; adresse de retour
OAuth2 (chemin `/api/auth/callback`) et cohérence avec `loadWebConfig` ; PostgreSQL (connexion, tables, trigger d'audit,
rôles synchronisés) ; accès à Discord ; jeton du bot ; identifiant d'application = `DISCORD_CLIENT_ID` ; intents (Server Members
obligatoire, Presence/Message Content en avertissement) ; bot public ; adresse de retour déclarée ; couple identifiant/secret client
(sonde avec un faux `code` : 400 = couple valide, 401 = invalide) ; bot présent sur le serveur (lien d'invitation en cas d'échec) ;
lecture des rôles et des membres ; administrateur principal membre du serveur ; disponibilité du site (`/api/health`).
Options `--hors-ligne`, `--sans-site`, `--site=<url>` ; code de sortie `1` s'il y a au moins un ✘.
Les erreurs de bibliothèque ne sont jamais affichées brutes (codes Prisma P1000/P1001/P1003 traduits en français).

Exécuté réellement dans ce bac à sable : sans configuration (code 1, liste des variables manquantes) ; avec une configuration
factice (secrets masqués : aucune occurrence des valeurs dans la sortie) ; `--hors-ligne` (Discord ignoré, code 0).
**Non exécuté contre Discord** : les contrôles Discord ne sont validés que par les 32 tests avec le faux Discord.

## 7. Base de données et conteneurs

- Migration `20261206090000_hardening` : table `RateLimitBucket`, fonction/trigger `robrun_audit_log_immutable`, droits de `robrun_app` s'il existe.
- `docker/postgres-init/01-app-role.sh` crée `robrun_app` **à la première initialisation du volume** ; pour un volume existant, procédure SQL du guide §12.
- Vérifié à la main avec `psql` sur une base de test : `UPDATE`/`DELETE`/`TRUNCATE` sur `AuditLog` refusés pour `robrun_app` (et le
  trigger refuse même le propriétaire), accès à `_prisma_migrations` refusé, DDL refusé, DML sur `User` accepté. Le test automatique
  `audit-db.test.ts` couvre le trigger ; les droits du rôle sont couverts **indirectement** par l'exécution des tests web sous `robrun_app`.
- `docker-compose.yml` : web/bot sous `robrun_app`, propriétaire réservé à `migrate`, `cap_drop: [ALL]`, `no-new-privileges`,
  healthcheck `/api/health`, nouveaux défauts de fraîcheur 60/10.

## 8. Tests

| Fichier | Tests | Portée |
|---|---:|---|
| `packages/core/test/hierarchy.test.ts` | 8 | règles pures de hiérarchie, anti-élévation, auto-impact |
| `packages/core/test/rate-limit.test.ts` | 7 | local + partagé PostgreSQL, deux instances, repli, purge |
| `packages/core/test/access.test.ts` | 17 | politique de fraîcheur, single-flight, disjoncteur, échec fermé |
| `packages/core/test/config.test.ts` | 11 | plafonds 60/10, tolérance supprimée |
| `packages/core/test/sync.test.ts` | 15 | `ifOlderThan`, invalidation, réconciliation avec confirmation |
| `packages/core/test/discord-client.test.ts` | 17 | limites de débit, file bornée, nouveaux appels |
| `packages/core/test/doctor.test.ts` | 32 | tous les contrôles, aucun secret affiché |
| `packages/core/test/audit-db.test.ts` | 3 | trigger d'audit en ajout seul |
| `packages/core/test/permissions.test.ts` | 14 | RBAC (phase 1, inchangé) |
| `apps/bot/test/handlers.test.ts` | 9 | événements → base, ordre, invalidation sur échec, révocation de sessions |
| `apps/bot/test/queue.test.ts` | 3 | file ordonnée par clé |
| `apps/web/test/hierarchy-api.test.ts` | 17 | hiérarchie de bout en bout (dont concurrence réelle sous verrou) |
| `apps/web/test/hardening.test.ts` | 11 | Referrer-Policy, cookies, limiteur, audit inondé, disjoncteur |
| `apps/web/test/admin-api.test.ts` | 23 | API d'administration (phase 1, adaptée) |
| `apps/web/test/auth-flow.test.ts` | 31 | flux d'authentification (phase 1, adapté) |
| **Total** | **218** | |

La non-régression de la phase 1 est assurée par les tests de la phase 1 conservés (`permissions`, `admin-api`, `auth-flow`),
adaptés seulement là où la politique a volontairement changé (fraîcheur 60 s sans tolérance ; hiérarchie).

### Ce qui est **simulé** et ce qui est **réel**

| Élément | Dans les tests automatiques | Réellement validé ? |
|---|---|---|
| PostgreSQL (verrous, transactions, trigger, rôle restreint) | **réel** (PostgreSQL 16 local) | oui |
| API Discord (OAuth2, membres, rôles, positions, limites de débit, pannes) | **faux serveur en mémoire** (`test-support/fake-discord.ts`) | **non** |
| Événements de la passerelle du bot | appels directs des gestionnaires (types structurels) | **non** (pas de vraie passerelle) |
| Horloge | simulée (`advance`, `now`) | n/a |
| Navigateur, cookies `__Host-`/`Secure` en HTTPS | en-têtes vérifiés dans les `Response` | **non** (pas de vrai navigateur HTTPS) |
| Images Docker, Compose, healthcheck | — | **non** |
| Workflow GitHub Actions | — | **non** |

## 9. Validation par mutation

Chaque garde a été désactivée **une à une** dans le code source (le script de mutation restaure le fichier après chaque essai) et
la suite complète relancée ; la mutation est « tuée » si au moins un test échoue.

| # | Garde désactivée | Résultat |
|---|---|---|
| M01 | contrôle de hiérarchie | tuée |
| M02 | anti-élévation | tuée |
| M03 | refus d'auto-modification | tuée |
| M04 | verrou consultatif des modifications | tuée (voir note) |
| M05 | vérification en direct pour les mutations sensibles | tuée |
| M06 | tolérance de cache ressuscitée si Discord KO | tuée |
| M07 | positions lues dans le cache au lieu de Discord | tuée |
| M08 | délai « sensible » = 300 s | tuée |
| M09 | rafraîchissement écrasant un événement plus récent | tuée |
| M10 | `parseCookies` avec prototype | tuée |
| M11 | disjoncteur supprimé | tuée |
| M12 | limiteur partagé neutralisé (local seul) | tuée |
| M13 | administrateur principal soumis à la hiérarchie | tuée |
| M14 | bot : pas d'invalidation sur échec | tuée |
| M15 | file par membre non ordonnée | tuée |
| M16 | réconciliation : départ non confirmé | tuée |
| M17a/b | `Referrer-Policy` retirée (redirections / départ vers Discord) | tuées |
| M18 | audit `state_invalid` sans limite | tuée |
| M19 | doctor affichant un secret | tuée |
| M20 | plafond de config relâché (3600 s) | tuée |
| M21 | file Discord non bornée | tuée |
| M22 | pas d'invalidation à la reconnexion de la passerelle | tuée |
| M23 | sessions non révoquées au départ | tuée |
| M24 | pas de resynchronisation de position dans le cache | tuée |

Notes honnêtes : **M04 a d'abord survécu** (le test de concurrence acceptait un résultat où la perte de mise à jour était
invisible) ; le test a été réécrit pour que la suppression du verrou fasse échouer le test (5 essais sur 5 tués après correction,
3 exécutions consécutives réussies avec le verrou). **M17** n'avait pas pu s'appliquer au premier passage (motif de recherche
obsolète) ; il a été rejoué avec le bon motif (deux variantes). La mutation prouve que les tests détectent la disparition de
la garde ; elle ne remplace pas une revue ni un test avec Discord réel.

## 10. Limitations restantes

1. **Aucun test avec un vrai Discord** : parcours OAuth2, intents, positions réelles, remise des événements, limites de débit réelles.
   → À faire avec le guide §9 à §11 **avant toute mise en service**.
2. **Docker** : images jamais construites ; création de `robrun_app` à la première initialisation du volume seulement (procédure
   manuelle sinon, jamais exécutée via Docker).
3. **CI GitHub Actions** jamais exécutée.
4. **En-têtes** : `next.config.ts` pose `Referrer-Policy: strict-origin-when-cross-origin` sur toutes les routes ; les gestionnaires
   d'authentification posent `no-referrer`. Les tests vérifient les gestionnaires ; **l'en-tête final servi par un vrai serveur Next
   n'a pas été vérifié** (la réponse du gestionnaire devrait l'emporter, non confirmé).
5. **Fenêtre de course Discord** : entre la lecture en direct des positions et l'écriture en base, un rôle peut être déplacé dans Discord
   (quelques ms) ; acceptée, l'état suivant est relu à la modification suivante.
6. **Limiteur partagé** : une requête SQL par appel limité ; repli local seul si la base tombe (limite par instance).
7. **Avatar** : image cassée si `cdn.discordapp.com` est injoignable.
8. Non retenus (§1) : liaison à l'User-Agent, CSP sans `unsafe-inline` pour les styles, `exactOptionalPropertyTypes`.
9. Le dépôt contient aussi `docs/RAPPORT.md` (phase 1) qui décrit la politique antérieure (300 s / 3600 s) : il reste valable comme
   historique, ce rapport fait foi pour la politique actuelle.

## 11. Reproduire les vérifications

```bash
cd robrun
export TEST_DATABASE_URL=postgresql://robrun:<mdp>@localhost:5432/robrun_test   # base dont le nom contient « test »
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build     # ou : npm run check
# Tests web sous le rôle restreint (base de test préparée par le propriétaire, rôle robrun_app créé) :
TEST_APP_DATABASE_URL=postgresql://robrun_app:<mdp>@localhost:5432/robrun_test npx vitest run apps/web packages/core/test/audit-db.test.ts
npm audit --omit=dev
```

Validation réelle : `docs/GUIDE-INSTALLATION.md`, §11 (13 tests manuels de révocation et de hiérarchie à exécuter par vous).
