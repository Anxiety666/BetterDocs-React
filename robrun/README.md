# ROB RUN — plateforme privée & bot Discord (Phase 3)

Infrastructure, authentification Discord, permissions (RBAC), administration, **gestion des membres, profils, annonces internes,
tableau de bord dynamique, configuration du site et état du bot** (phase 2), **modèles de permissions Membre/Capitaine/Fondateur, suivi de l'argent rapporté et dépensé (monnaie virtuelle), ratio de rentabilité, classements et bilan du clan** (phase 3). Aucune fonctionnalité de jeu (clans, ressources,
opérations, comptabilité, diplomatie).

- **Première installation, pas à pas (débutants) : [`docs/GUIDE-INSTALLATION.md`](./docs/GUIDE-INSTALLATION.md)**
- **Windows, instructions exactes de bout en bout : [`docs/GUIDE-WINDOWS.md`](./docs/GUIDE-WINDOWS.md)**
- Architecture et conventions : [`CLAUDE.md`](./CLAUDE.md)
- Rapports : [`docs/RAPPORT.md`](./docs/RAPPORT.md) (phase 1) · [`docs/RAPPORT-PHASE-1.1.md`](./docs/RAPPORT-PHASE-1.1.md) (audit, correctifs, limites) · [`docs/RAPPORT-PHASE-1.2.md`](./docs/RAPPORT-PHASE-1.2.md) (stabilisation) · [`docs/RAPPORT-PHASE-2.md`](./docs/RAPPORT-PHASE-2.md) (membres, annonces, administration) · [`docs/RAPPORT-PHASE-3.md`](./docs/RAPPORT-PHASE-3.md) (hiérarchie du clan, contributions, classement)

```
apps/web      Next.js 15 (site privé, API)        packages/core  logique partagée (RBAC, Discord, sync)
apps/bot      discord.js (événements + secours)   packages/db    Prisma + PostgreSQL
```

## 1. Configurer le Discord Developer Portal

> Version détaillée avec captures de valeurs attendues : [`docs/GUIDE-INSTALLATION.md`](./docs/GUIDE-INSTALLATION.md).

Prérequis : un serveur Discord dont vous avez la permission « Gérer le serveur », et le **mode développeur** activé
(Paramètres Discord > Avancé) pour pouvoir « Copier l'identifiant » du serveur et de votre compte.

1. <https://discord.com/developers/applications> → **New Application** (nom libre).
2. **General Information** → copiez *Application ID* → `DISCORD_CLIENT_ID`.
3. **OAuth2** :
   - *Client Secret* → **Reset Secret** → copiez-le → `DISCORD_CLIENT_SECRET` (affiché une seule fois).
   - *Redirects* → **Add Redirect** : l'URL **exacte** de `DISCORD_REDIRECT_URI`
     (dev : `http://localhost:3000/api/auth/callback` ; prod : `https://votre-domaine/api/auth/callback`). Vous pouvez en déclarer plusieurs.
   - Ne rien cocher dans le « URL Generator » : le site construit lui-même l'URL avec les deux scopes nécessaires,
     `identify` et `guilds.members.read`.
4. **Bot** :
   - **Reset Token** → copiez-le → `DISCORD_BOT_TOKEN`.
   - *Privileged Gateway Intents* : activez **SERVER MEMBERS INTENT** (indispensable : arrivées, départs, changements de rôles).
     Laissez **Presence** et **Message Content** désactivés.
   - Désactivez **Public Bot** (seul vous pouvez inviter le bot). Laissez **Requires OAuth2 Code Grant** désactivé.
5. **Inviter le bot sur votre serveur** (aucune permission nécessaire — moindre privilège) :
   `https://discord.com/oauth2/authorize?client_id=<DISCORD_CLIENT_ID>&scope=bot%20applications.commands&permissions=0`
6. Copiez l'identifiant du serveur → `DISCORD_GUILD_ID`, et le vôtre → `ADMIN_DISCORD_USER_IDS`
   (clic droit > Copier l'identifiant ; pour **plusieurs administrateurs principaux**, séparez les identifiants par des virgules : `id1,id2`).
   L'ancienne variable `ADMIN_DISCORD_USER_ID` (un seul identifiant) reste acceptée.

> Le bot n'a besoin d'aucune permission sur le serveur (jamais « Administrateur ») : il lit les rôles et les membres via la passerelle et l'API, et enregistre ses commandes `/…` grâce à l'autorisation `applications.commands`.
> Il peut même être placé **sous** tous les rôles.

## 2. Lancement local

Prérequis : Node ≥ 22, Docker (pour PostgreSQL) — ou un PostgreSQL 16 existant.

```bash
cd robrun
cp .env.example .env                       # puis renseigner TOUTES les valeurs obligatoires
# SESSION_SECRET :  openssl rand -base64 48
docker compose -f docker-compose.dev.yml up -d     # PostgreSQL sur 127.0.0.1:5432
#   DATABASE_URL=postgresql://robrun:<POSTGRES_PASSWORD>@localhost:5432/robrun

npm install                                # installe + génère le client Prisma
npm run db:migrate:deploy                  # applique les migrations
npm run dev:web                            # http://localhost:3000
npm run dev:bot                            # dans un second terminal
```

Un seul fichier `.env` à la racine alimente le site, le bot et Prisma. Au premier lancement :

1. Le bot synchronise les rôles et les membres (réconciliation au démarrage).
2. Connectez-vous avec un compte listé dans `ADMIN_DISCORD_USER_IDS` : il détient toutes les permissions (à condition d'être membre du serveur).
3. Administration → **Permissions** : associez des permissions aux rôles de votre serveur.
   Les membres de ces rôles peuvent alors se connecter.

Sans le bot, le site reste utilisable : le bouton « actualiser » de la page Permissions charge les rôles, et les rôles
des membres sont revérifiés en direct à la connexion et pour les actions sensibles.

### Diagnostic de mise en service

```bash
npm run doctor            # configuration, PostgreSQL, Discord (jeton, serveur, intents, secret client), site
npm run doctor -- --hors-ligne   # sans contacter Discord ;  --sans-site ;  --site=https://votre-domaine
```

Il n'affiche **jamais** de secret (jetons masqués, mot de passe de base masqué), n'écrit rien, et sort avec le code `1`
s'il reste au moins une erreur (✘).

### Commandes utiles

| Commande | Rôle |
|---|---|
| `npm run check` | **Tout** : format, lint, typecheck, tests, build (identique à la CI) |
| `npm run format:check` / `npm run format` | Prettier (vérifier / corriger) |
| `npm run lint` / `npm run lint:fix` | ESLint (typé, strict) |
| `npm run typecheck` | TypeScript strict, tous les workspaces |
| `TEST_DATABASE_URL=postgresql://robrun:…@localhost:5432/robrun_test npm test` | Tests (base **dont le nom contient « test »**, elle est vidée) |
| `npm run build` | Build de production du site |
| `npm run db:migrate:dev -- --name <nom>` | Nouvelle migration après modification du schéma |
| `npm run db:migrate:status` | État des migrations (lecture seule) |
| `.\scripts\demarrer.ps1` (Windows) | Contrôles, base, migrations, site et bot en une commande — voir `docs/GUIDE-WINDOWS.md` |

Créer la base de test : `docker compose -f docker-compose.dev.yml exec postgres createdb -U robrun robrun_test`.
Pour exécuter les tests web avec le rôle PostgreSQL **restreint** de production, ajoutez `TEST_APP_DATABASE_URL`
(voir `.github/workflows/robrun-ci.yml`, à la racine du dépôt).

## 3. Déploiement (Docker Compose)

```bash
cp .env.example .env     # renseigner les valeurs ; DISCORD_REDIRECT_URI en https://… ;
                         # POSTGRES_PASSWORD et POSTGRES_APP_PASSWORD : deux mots de passe DIFFÉRENTS
docker compose up -d --build
```

Services : `postgres` (réseau interne uniquement, volume persistant) → `migrate` (une fois) → `web` (127.0.0.1:3000) et `bot`.

- **Placez un reverse proxy HTTPS** devant `127.0.0.1:3000` (Caddy, nginx, Traefik) et transmettez l'en-tête `Host`.
  En production, les cookies sont `Secure` + préfixe `__Host-` : le site ne fonctionne **qu'en HTTPS**.
- Si le proxy ajoute `X-Forwarded-For`, mettez `TRUST_PROXY=true` (sinon la limitation de débit ne voit pas l'IP réelle).
- Exemple Caddy : `rob.example.org { reverse_proxy 127.0.0.1:3000 }`.
- Mise à jour : `git pull && docker compose up -d --build` (les migrations s'appliquent automatiquement).
- Sauvegarde : `docker compose exec postgres pg_dump -U robrun robrun > sauvegarde.sql`.
- Le site et le bot se connectent avec le rôle PostgreSQL **restreint** `robrun_app` (pas de DROP/ALTER/TRUNCATE ; journal
  d'audit en ajout seul) ; seul `migrate` utilise le propriétaire. Le rôle est créé à la **première** initialisation du
  volume ; pour un volume existant, un script **idempotent et non destructif** le (re)configure : `docs/GUIDE-INSTALLATION.md` §12.
- Les secrets ne vivent que dans `.env` (ignoré par Git) ; chaque service ne reçoit que les variables qui le concernent.

> Les images Docker n'ont pas pu être construites dans l'environnement où cette phase a été développée
> (démon Docker indisponible) : le `docker-compose.yml` n'a **pas été exécuté**. Faites un premier
> `docker compose up --build` en le surveillant (`docker compose logs -f`), puis `npm run doctor -- --site=https://…`.

## 4. Dépannage

| Symptôme | Cause probable |
|---|---|
| `Configuration invalide : …` au démarrage | Variable manquante/mal formée (le message nomme la variable, jamais sa valeur) |
| Discord : « redirect_uri invalide » | `DISCORD_REDIRECT_URI` ≠ celle déclarée dans le portail (schéma, port, chemin) |
| Le bot s'arrête : « Used disallowed intents » | **Server Members Intent** non activé dans le portail |
| Connexion refusée « Réservé aux membres » | Le compte n'est pas sur le serveur `DISCORD_GUILD_ID` |
| Connexion refusée « Aucun accès accordé » | Aucun rôle du membre n'a de permission : voir Administration > Permissions |
| Page « Vérification impossible » (503 sur l'API) | Discord injoignable ou jeton du bot invalide : par sécurité, rien n'est accordé (plus aucune tolérance) |
| Modification de permissions refusée « hiérarchie » / « élévation » / « auto-modification » | Règles anti-escalade : voir `docs/GUIDE-INSTALLATION.md` §10 |
| Autre problème de configuration | `npm run doctor` |
