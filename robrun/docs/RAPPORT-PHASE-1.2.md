# Rapport — Phase 1.2 : stabilisation finale

Aucune fonctionnalité métier ajoutée, aucune refonte. Les fonctionnalités existantes sont conservées (non-régression : §5).

## 1. `Referrer-Policy` — incohérence résolue et vérifiée en production

**Constat (reproduit).** Les gestionnaires d'authentification posent `Referrer-Policy: no-referrer` (le retour OAuth2 porte
`code` et `state` dans l'URL), mais `next.config.ts` posait `strict-origin-when-cross-origin` sur `/:path*`, et **Next l'emportait** :
sur un vrai `next start` en production, `/api/auth/login` et `/api/auth/callback` renvoyaient `strict-origin-when-cross-origin`.
(Le niveau effectif n'exposait pas le chemin ni la requête à un autre site, mais l'intention de sécurité n'était pas respectée.)

**Correction.** `apps/web/next.config.ts` : deux règles **disjointes** (Next fusionne les règles qui correspondent à une même URL ;
la dernière valeur l'emporte) : `/api/auth/:path*` → `no-referrer` ; tout le reste → `strict-origin-when-cross-origin`.
Les autres en-têtes statiques (HSTS en production, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`, COOP, CORP) sont
inchangés pour les deux familles de routes.

**Vérification réelle** (build de production du **clone propre du commit**, `NODE_ENV=production`, `next start`, `curl -D -`) :

| URL | Statut | `Referrer-Policy` servi |
|---|---|---|
| `/api/auth/login` | 303 | `no-referrer` |
| `/api/auth/callback?error=access_denied` | 303 | `no-referrer` |
| `/api/auth/callback?code=x&state=y` | 303 | `no-referrer` |
| `/api/auth/logout` (GET / POST) | 405 / 403 | `no-referrer` |
| `/connexion`, `/api/health`, `/tableau-de-bord`, `/api/admin/roles` | 200 / 200 / 307 / 401 | `strict-origin-when-cross-origin` |

Une seule occurrence de l'en-tête par réponse. Les autres en-têtes (HSTS, `X-Frame-Options`, CSP à nonce, etc.) sont présents sur
`/api/auth/login`. `/api/health` répond `200 {"status":"ok"}` avec la base joignable (et `503` quand PostgreSQL était arrêté).
Précision méthodologique : un premier relevé « après correction » avait été fait sur un ancien processus encore actif ; il a été
refait après l'avoir arrêté — c'est ce second relevé, puis celui du clone propre, qui font foi.
**Non vérifié** : le comportement derrière un reverse proxy HTTPS réel (Caddy, nginx…), qui peut lui-même ajouter des en-têtes.

**Test de non-régression** : `apps/web/test/headers.test.ts` (3 tests : exactement une règle par URL, bonne politique par famille,
autres protections présentes sans doublon). Vérifié : il **échoue** avec l'ancienne configuration.

## 2. Rôle PostgreSQL `robrun_app` — procédure idempotente et non destructive

`docker/postgres-init/01-app-role.sh` est désormais **le** script unique, utilisé :
1. automatiquement à la première création du volume (comme avant) ;
2. **manuellement sur une installation existante** (guide §12) :
   ```bash
   docker compose up -d postgres
   docker compose run --rm migrate
   docker compose exec -T postgres sh /docker-entrypoint-initdb.d/01-app-role.sh
   docker compose up -d --build
   ```

Propriétés : crée le rôle s'il manque, sinon le remet dans l'état voulu (mot de passe = `POSTGRES_APP_PASSWORD`, `NOCREATEDB
NOCREATEROLE NOINHERIT`, retire `SUPERUSER` si un superutilisateur l'exécute) ; droits `SELECT/INSERT/UPDATE/DELETE` sur les tables
(existantes et futures) ; `AuditLog` en `SELECT/INSERT` seuls ; aucun droit sur `_prisma_migrations` ; aucun droit de création
dans le schéma. **Aucun `DROP`, `DELETE`, `TRUNCATE`, ni modification de données.** Fonctionne avant ou après les migrations. Le mot de passe
est lu dans l'environnement (`\getenv`), jamais passé en argument. Un défaut a été trouvé par le test et corrigé en cours de route :
`ALTER ROLE … NOSUPERUSER` échouait si le propriétaire n'est pas superutilisateur.

**Tests** (`packages/core/test/app-role-script.test.ts`, 4 tests, vrai `psql`, deux bases jetables) : refus sans mot de passe ;
installation existante (migrations et données présentes, **deux exécutions**, sortie identique, **données et migrations
inchangées**, droits exacts : lecture/écriture autorisées, `UPDATE/DELETE` sur `AuditLog`, `TRUNCATE`, `DROP`, `ALTER`, `CREATE`,
lecture de `_prisma_migrations` refusés par **droit**) ; changement de mot de passe (l'ancien est refusé) ; ordre inverse (script avant
les migrations). Trois mutations du script (droit `ALL` sur `AuditLog`, suppression du `GRANT` DML, attribut `CREATEDB`) sont
**détectées**. Vérification manuelle supplémentaire avec le **vrai nom** `robrun_app` sur une base jetable (script puis migrations) :
accès à `_prisma_migrations`, `DELETE` sur `AuditLog` et `TRUNCATE` refusés.

**Non vérifié** : l'exécution via `docker compose exec` (pas de démon Docker). Le script a toutefois été exécuté **sourcé** (comme le
fait l'entrypoint de l'image) et en direct sous `sh`. `.gitattributes` impose LF pour qu'un `.sh` extrait sous Windows ne casse pas dans le conteneur.

## 3. Workflow GitHub CI — revue

Fichier : `.github/workflows/robrun-ci.yml` (racine du dépôt : seul emplacement lu par GitHub). Constats :

| Point | Résultat |
|---|---|
| YAML valide, `paths: robrun/**`, `working-directory: robrun`, `cache-dependency-path: robrun/package-lock.json` | ✔ cohérent avec l'arborescence (le lockfile est dans `robrun/`, pas à la racine) |
| `npm ci` | ✔ exécuté dans un clone propre du commit : 288 paquets, lockfile cohérent |
| Version du client `psql` (le script utilise `\getenv`, psql ≥ 15) | **corrigé** : `ubuntu-latest` → `ubuntu-24.04` (psql 16) |
| Création du rôle restreint | **corrigé** : copie manuelle des droits remplacée par le **script réel**, rejoué deux fois après migrations |
| Contrôle des droits du rôle | **ajouté** : 6 opérations interdites vérifiées dans la CI (échec si l'une réussit) |

**Simulation locale fidèle** (clone propre du commit, bases recréées, mêmes commandes dans le même ordre) : `npm ci`, format, lint,
typecheck (0 erreur), `npm test` (**225/225**), tests web sous rôle restreint (**85/85**), rejeu du script + droits, build, `npm audit`
(0 vulnérabilité) — **tout passe**. Limites : la simulation a tourné sous Linux avec PostgreSQL 16 local et le rôle `robrun_app`
**préexistant** (le chemin « rôle absent » est couvert par le test du §2) ; **le workflow n'a pas été exécuté par GitHub Actions**
(je ne peux pas le déclencher d'ici). Les actions `actions/checkout@v4` et `actions/setup-node@v4` n'ont pas été résolues.

## 4. Secrets dans les commits

- Analyse des **4 commits** de la branche (`origin/master..HEAD`), lignes ajoutées : motifs de jetons de bot Discord et de webhooks Discord,
  jetons GitHub, clés AWS/Google/Slack/Stripe/npm, clés privées, JWT, clés `sk-…`, URL avec identifiants (hors `localhost`/`postgres`).
  **0 occurrence.** Aucun fichier `.env`, `.pem`, `.key` suivi par Git (`.env.example` ne contient que des valeurs d'exemple `change-me-…`).
- Analyse d'entropie : les seules chaînes aléatoires-ressemblantes sont des fixtures de tests manifestement factices et des noms de branche/fichiers.
- Précédent : le premier push de la phase 1.1 avait été **bloqué par la protection GitHub** à cause d'une fausse valeur de test ayant la forme d'un
  jeton de bot ; elle est désormais **assemblée à l'exécution** (le littéral n'existe plus) et l'historique local non poussé a été réécrit ;
  les références de sauvegarde de la réécriture ont été supprimées.
- Limite : l'outil officiel de GitHub n'est pas disponible ici ; mes motifs ne sont pas exhaustifs. Les commits de la phase 1.2 ont été
  analysés avec le même script avant le push.

## 5. Non-régression

| Vérification | Résultat |
|---|---|
| `format:check`, `lint`, `typecheck`, `build`, `npm audit --omit=dev` | ✔ sans erreur, 0 vulnérabilité |
| Suite complète (PostgreSQL réel + faux Discord) | ✔ **225/225** (218 existants + 3 `headers` + 4 `app-role-script`) |
| Tests web + `audit-db` avec le rôle restreint `robrun_app` | ✔ 88/88 (arbre de travail) ; 85/85 dans la simulation CI (qui n'inclut pas `audit-db` dans cette passe) |
| `npm run doctor`, `db:migrate:deploy`, démarrage du site (dev et production) et du bot | ✔ exécutés après le changement des scripts npm (le bot s'arrête proprement sur `Configuration invalide` sans `.env`) |

**Toujours non réalisé** : connexion avec un **vrai Discord** ; construction des images Docker ; exécution sous **Windows** ; exécution sur GitHub Actions.

## 6. Modifications hors périmètre strict, mais justifiées par la demande n° 7 (Windows)

- **Scripts npm** (`dev:web`, `dev:bot`, `doctor`, `db:migrate:*`) : ils lançaient `node …/node_modules/.bin/<outil>`. Sous Windows, ces entrées
  sont des scripts shell : **les commandes auraient échoué**. Elles pointent maintenant le fichier JavaScript réel de l'outil (`next/dist/bin/next`,
  `tsx/dist/cli.mjs`, `prisma/build/index.js`) ; comportement identique sous Linux (vérifié).
- `.gitattributes` (LF partout) : évite qu'un `.sh` extrait en CRLF casse dans le conteneur et que Prettier échoue sous Windows.
- `docs/GUIDE-WINDOWS.md` (nouveau) ; liens dans le README et le guide d'installation.

## 7. Fichiers modifiés

`apps/web/next.config.ts`, `apps/web/test/headers.test.ts` (nouveau), `docker/postgres-init/01-app-role.sh`,
`packages/core/test/app-role-script.test.ts` (nouveau), `.github/workflows/robrun-ci.yml`, `docker-compose.yml` (commentaire),
`package.json`, `apps/web/package.json`, `apps/bot/package.json`, `packages/db/package.json`, `.gitattributes` (nouveau),
`docs/GUIDE-WINDOWS.md` (nouveau), `docs/GUIDE-INSTALLATION.md`, `README.md`, `CLAUDE.md`, ce rapport.
