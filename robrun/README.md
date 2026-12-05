# ROB RUN — plateforme privée & bot Discord (Phase 1)

Infrastructure, authentification Discord, permissions (RBAC) et administration. Aucune fonctionnalité métier à ce stade.
Architecture et conventions : voir [`CLAUDE.md`](./CLAUDE.md). Rapport de livraison : [`docs/RAPPORT.md`](./docs/RAPPORT.md).

```
apps/web      Next.js 15 (site privé, API)        packages/core  logique partagée (RBAC, Discord, sync)
apps/bot      discord.js (événements + secours)   packages/db    Prisma + PostgreSQL
```

## 1. Configurer le Discord Developer Portal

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
   `https://discord.com/oauth2/authorize?client_id=<DISCORD_CLIENT_ID>&scope=bot&permissions=0`
6. Copiez l'identifiant du serveur → `DISCORD_GUILD_ID`, et le vôtre → `ADMIN_DISCORD_USER_ID`
   (clic droit > Copier l'identifiant).

> Le bot n'a besoin d'aucune permission sur le serveur : il lit les rôles et les membres via la passerelle et l'API.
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
2. Connectez-vous avec le compte de `ADMIN_DISCORD_USER_ID` : il détient toutes les permissions.
3. Administration → **Permissions** : associez des permissions aux rôles de votre serveur.
   Les membres de ces rôles peuvent alors se connecter.

Sans le bot, le site reste utilisable : le bouton « actualiser » de la page Permissions charge les rôles, et les rôles
des membres sont revérifiés en direct à la connexion et pour les actions sensibles.

### Commandes utiles

| Commande | Rôle |
|---|---|
| `npm run typecheck` | Vérification TypeScript de tous les workspaces |
| `npm run build` | Build de production du site |
| `TEST_DATABASE_URL=postgresql://robrun:…@localhost:5432/robrun_test npm test` | Tests (base **dont le nom contient « test »**, elle est vidée) |
| `npm run db:migrate:dev -- --name <nom>` | Nouvelle migration après modification du schéma |

Créer la base de test : `docker compose -f docker-compose.dev.yml exec postgres createdb -U robrun robrun_test`.

## 3. Déploiement (Docker Compose)

```bash
cp .env.example .env     # renseigner les valeurs ; DISCORD_REDIRECT_URI en https://…
docker compose up -d --build
```

Services : `postgres` (réseau interne uniquement, volume persistant) → `migrate` (une fois) → `web` (127.0.0.1:3000) et `bot`.

- **Placez un reverse proxy HTTPS** devant `127.0.0.1:3000` (Caddy, nginx, Traefik) et transmettez l'en-tête `Host`.
  En production, les cookies sont `Secure` + préfixe `__Host-` : le site ne fonctionne **qu'en HTTPS**.
- Si le proxy ajoute `X-Forwarded-For`, mettez `TRUST_PROXY=true` (sinon la limitation de débit ne voit pas l'IP réelle).
- Exemple Caddy : `rob.example.org { reverse_proxy 127.0.0.1:3000 }`.
- Mise à jour : `git pull && docker compose up -d --build` (les migrations s'appliquent automatiquement).
- Sauvegarde : `docker compose exec postgres pg_dump -U robrun robrun > sauvegarde.sql`.
- Les secrets ne vivent que dans `.env` (ignoré par Git) ; chaque service ne reçoit que les variables qui le concernent.

> Les images Docker n'ont pas pu être construites dans l'environnement où cette phase a été développée
> (démon Docker indisponible) : le `docker-compose.yml` a été validé syntaxiquement, pas exécuté.
> Faites un premier `docker compose up --build` en le surveillant (`docker compose logs -f`).

## 4. Dépannage

| Symptôme | Cause probable |
|---|---|
| `Configuration invalide : …` au démarrage | Variable manquante/mal formée (le message nomme la variable, jamais sa valeur) |
| Discord : « redirect_uri invalide » | `DISCORD_REDIRECT_URI` ≠ celle déclarée dans le portail (schéma, port, chemin) |
| Le bot s'arrête : « Used disallowed intents » | **Server Members Intent** non activé dans le portail |
| Connexion refusée « Réservé aux membres » | Le compte n'est pas sur le serveur `DISCORD_GUILD_ID` |
| Connexion refusée « Aucun accès accordé » | Aucun rôle du membre n'a de permission : voir Administration > Permissions |
| Page « Vérification impossible » (503 sur l'API) | Discord injoignable ou jeton du bot invalide : par sécurité, rien n'est accordé |
