# Déployer ROB RUN sur Railway

Quatre services dans un même projet Railway : **Postgres** (déjà créé), **migrate** (une fois par déploiement), **web** (site Next.js) et **bot** (Discord). Tout part du dossier `robrun/` du dépôt.

| Service | Rôle | Identifiants PostgreSQL | Domaine public |
| --- | --- | --- | --- |
| `Postgres` | base de données (existant) | — | non (réseau privé) |
| `migrate` | migrations Prisma + création du rôle restreint `robrun_app`, puis s'arrête | **propriétaire** (seul service concerné) | non |
| `web` | site | rôle restreint `robrun_app` | **oui** (HTTPS automatique) |
| `bot` | bot Discord | rôle restreint `robrun_app` | non |

> Les noms de services ci-dessous (`Postgres`, `migrate`, `web`, `bot`) sont utilisés dans les références `${{…}}` : gardez-les, ou adaptez les références si vous renommez.

## Ce qui est fourni dans le dépôt

- `robrun/railway/web.json`, `bot.json`, `migrate.json` : configuration Railway (Dockerfile, contrôle de santé, redémarrage, déclencheurs de build).
- `robrun/railway/web.Dockerfile`, `bot.Dockerfile`, `migrate.Dockerfile` : mêmes étapes que le `Dockerfile` principal (Docker Compose / futur VPS Contabo, **inchangés**) ; un test (`railway-config.test.ts`) vérifie qu'ils restent synchronisés.
- `robrun/railway/migrate.sh` : migrations + rôle restreint (réutilise `docker/postgres-init/01-app-role.sh`, le même script que Compose) + contrôle du rôle.
- `robrun/railway/transfert-donnees.mjs` : transfert **facultatif** des données locales (Windows, Linux, macOS).

## Procédure pas à pas

### Étape 0 — Préparer les secrets (sur votre PC)

Générez deux valeurs aléatoires (jamais dans le dépôt, jamais dans un message) :

```
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"    ← POSTGRES_APP_PASSWORD (48 caractères)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"    ← SESSION_SECRET (64 caractères)
```

Munissez-vous aussi de : ID et secret client de l'application Discord, jeton du bot, ID du serveur, et vos identifiants Discord d'administrateurs principaux (séparés par des virgules).

### Étape 1 — Activer le suivi de la branche

Dans chaque service créé ci-dessous : **Settings → Source** → dépôt `Anxiety666/BetterDocs-React`, branche `claude/robrun-phase1-infra-auth-ex6u8m` (ou `main` une fois fusionnée).

### Étape 2 (facultative) — Transférer vos données locales

À faire **avant** le premier déploiement de `migrate`, si vous voulez conserver vos données locales (membres, contributions, banque, journal d'audit…). Sinon passez à l'étape 3 : la base démarre vide et `migrate` crée tout.

1. Service `Postgres` → **Settings → Networking → TCP Proxy** : activez-le (ou **Connect** → *Public network*). Copiez la variable `DATABASE_PUBLIC_URL` (onglet **Variables**).
2. Installez les outils clients PostgreSQL (`pg_dump`, `pg_restore`, `psql`) dans une version **≥ celle de votre base locale**. Si besoin, `PG_BIN_DIR` pointe vers leur dossier.
3. Sur votre PC, dans `robrun/`, **simulation d'abord** (aucune écriture : contrôles + comptage des lignes) :

   PowerShell :
   ```
   $env:SOURCE_DATABASE_URL = "postgresql://robrun:<mot de passe local>@localhost:5432/robrun"
   $env:TARGET_DATABASE_URL = "<DATABASE_PUBLIC_URL copiée>"
   node railway/transfert-donnees.mjs --simulation
   ```
   Linux / macOS / Git Bash : `SOURCE_DATABASE_URL=… TARGET_DATABASE_URL=… node railway/transfert-donnees.mjs --simulation`

4. Si le résultat est correct, lancez sans `--simulation` : le script demande de taper `OUI`, crée une **sauvegarde complète** `robrun-sauvegarde-<date>.dump` (à conserver, **ne jamais la versionner** : elle contient vos données), restaure en **une seule transaction** (tout ou rien), puis compare le nombre de lignes de **chaque table** source/cible. Il affiche « ✔ Transfert terminé » ou signale tout écart.
5. **Désactivez le TCP Proxy** du service `Postgres` (la base redevient accessible uniquement par le réseau privé).

Garanties : la base locale n'est jamais modifiée ; la cible doit être vide (sinon refus, rien n'est écrit) ; les mots de passe ne sont jamais affichés. Les migrations plus récentes que votre base locale seront appliquées ensuite par `migrate`.

**Si la cible n'est pas vide** (vous avez déjà lancé `migrate` sur une base Railway neuve et n'avez **aucune donnée à garder** dedans) : dans le service `Postgres` → **Data → Query**, exécutez `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` puis relancez le transfert. Ne le faites jamais sur une base qui contient des données utiles.

### Étape 3 — Service `migrate`

1. Projet → **New → GitHub Repo** → `Anxiety666/BetterDocs-React`. Nommez le service **migrate**.
2. **Settings** :
   - **Root Directory** : `/robrun`
   - **Config as Code → Config File Path** : `/robrun/railway/migrate.json` (chemin absolu depuis la racine du dépôt)
   - **Networking** : ne générez **aucun** domaine.
3. **Variables** (avant le premier déploiement ; un premier essai sans variables échoue proprement, sans rien toucher) :

   | Variable | Valeur |
   | --- | --- |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (URL **privée** du propriétaire) |
   | `POSTGRES_APP_PASSWORD` | la valeur de l'étape 0 (lettres, chiffres, `_`, `-` ; 24 caractères minimum) |

4. **Deploy**. Dans les journaux, attendez : `OK : migrations appliquées, robrun_app configuré`. Le service passe ensuite à l'état « terminé » (il n'est volontairement jamais relancé tout seul).

### Étape 4 — Service `web`

1. **New → GitHub Repo** (même dépôt), nom **web**.
2. **Settings** : Root Directory `/robrun` ; Config File Path `/robrun/railway/web.json`.
3. **Settings → Networking → Generate Domain** : Railway fournit `xxxx.up.railway.app` en **HTTPS** et route vers le port dynamique (`PORT`) automatiquement.
4. **Discord Developer Portal → votre application → OAuth2 → Redirects** : ajoutez **exactement** `https://<votre-domaine>/api/auth/callback` (le domaine généré à l'étape précédente), puis enregistrez.
5. **Variables** :

   | Variable | Valeur |
   | --- | --- |
   | `DATABASE_URL` | `postgresql://robrun_app:${{migrate.POSTGRES_APP_PASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}` |
   | `DISCORD_CLIENT_ID` | ID de l'application Discord |
   | `DISCORD_CLIENT_SECRET` | secret client OAuth2 |
   | `DISCORD_BOT_TOKEN` | jeton du bot |
   | `DISCORD_GUILD_ID` | ID de votre serveur Discord |
   | `DISCORD_REDIRECT_URI` | `https://${{RAILWAY_PUBLIC_DOMAIN}}/api/auth/callback` |
   | `ADMIN_DISCORD_USER_IDS` | identifiants des administrateurs principaux, séparés par des virgules |
   | `SESSION_SECRET` | la valeur de l'étape 0 (64 caractères) |

   Facultatives (valeurs par défaut sûres) : `SESSION_MAX_AGE_HOURS` (24), `SESSION_IDLE_MINUTES` (120), `PERMISSIONS_MAX_AGE_SECONDS` (60), `SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS` (10). **Ne définissez pas** `TRUST_PROXY` (voir « Limites »), ni `PORT`, ni `NODE_ENV` (fournis par Railway / l'image), ni les identifiants du propriétaire de la base.
6. **Deploy**. Railway interroge `/api/health` (délai 120 s) avant de basculer le trafic ; ce point renvoie `200` seulement si PostgreSQL répond.

### Étape 5 — Service `bot`

1. **New → GitHub Repo**, nom **bot**. Root Directory `/robrun` ; Config File Path `/robrun/railway/bot.json`. Aucun domaine, aucun port.
2. **Variables** :

   | Variable | Valeur |
   | --- | --- |
   | `DATABASE_URL` | identique à celle de `web` (rôle restreint) |
   | `DISCORD_BOT_TOKEN` | jeton du bot |
   | `DISCORD_GUILD_ID` | ID de votre serveur Discord |
   | `ADMIN_DISCORD_USER_IDS` | même valeur que pour `web` |
   | `DISCORD_REDIRECT_URI` | `https://${{web.RAILWAY_PUBLIC_DOMAIN}}/api/auth/callback` |

   Facultatives : `SITE_URL` (`https://${{web.RAILWAY_PUBLIC_DOMAIN}}` ; sinon déduite de `DISCORD_REDIRECT_URI`), `RECONCILE_INTERVAL_MINUTES` (10), `PERMISSIONS_MAX_AGE_SECONDS`, `SENSITIVE_PERMISSIONS_MAX_AGE_SECONDS`. Le bot n'a **ni** secret client **ni** secret de session.

   Pages légales publiques (service `web`) : `LEGAL_PUBLISHER_NAME` (nom de l'éditeur) et `LEGAL_CONTACT_EMAIL` (adresse de contact des demandes RGPD). URL à renseigner dans le Discord Developer Portal : `https://<domaine>/conditions-utilisation` et `https://<domaine>/confidentialite`.
3. Dans le portail Discord, vérifiez l'intent privilégié **Server Members** (voir `GUIDE-INSTALLATION.md`).

### Étape 6 — Vérifier

1. `https://<domaine>/api/health` → `{"status":"ok"}`.
2. Ouvrez le site, **Connexion avec Discord** (compte administrateur principal membre du serveur).
3. Administration : l'état du bot passe à « connecté » (signal de vie sous 90 s).
4. Journaux `bot` : connexion à la passerelle, commandes enregistrées sur le serveur.
5. Si vous avez transféré vos données : retrouvez-les (membres, banque, historique).

### Mises à jour

Chaque push sur la branche suivie reconstruit les services concernés (`watchPatterns`). Si la mise à jour contient une **nouvelle migration** (`packages/db/prisma/migrations`), faites-la **d'abord** : service `migrate` → **Redeploy**, attendez « OK », puis laissez `web` et `bot` se redéployer.

## Sécurité du déploiement

- Les identifiants du **propriétaire** de la base n'existent que dans `migrate`. `web` et `bot` n'ont que `robrun_app` (lecture/écriture des données, aucun DDL, journal d'audit et historiques en ajout seul, aucun accès à `_prisma_migrations`) ; `migrate.sh` le **vérifie** à chaque déploiement.
- PostgreSQL n'est joint que par le **réseau privé** (`*.railway.internal`), sans TCP Proxy public (hors transfert ponctuel).
- Le mot de passe `robrun_app` est partagé entre `migrate`, `web` et `bot` par référence (`${{migrate.POSTGRES_APP_PASSWORD}}`) : un seul endroit à changer. Pour le renouveler : modifiez-le dans `migrate`, redéployez `migrate`, puis `web` et `bot`.
- Cookies `__Host-` + `Secure`, contrôle `Origin`, CSRF : inchangés (HTTPS fourni par Railway). La surcharge de l'API Discord est refusée en production.

## Limites connues

- **Adresse IP du client** : Railway transmet l'IP du visiteur dans `X-Real-IP` (pas `X-Forwarded-For`). Le site ne lit que `X-Forwarded-For` (et seulement avec `TRUST_PROXY=true`) : **laissez `TRUST_PROXY` désactivé**. Les limiteurs de débit par IP utilisent alors une clé commune avec un plafond relevé ×10 (garde-fou global, comportement documenté) ; la limitation **par utilisateur** reste exacte. Lire `X-Real-IP` serait une évolution du code, volontairement non faite ici.
- Aucune validation avec un vrai Discord ni sur un vrai Railway n'a été faite depuis l'environnement de développement : la CI vérifie les images, la migration sur base vierge et le rôle restreint, pas le déploiement Railway lui-même. Les chemins de configuration (Root Directory, Config File Path) suivent la documentation Railway ; en cas d'écart, la variable `RAILWAY_DOCKERFILE_PATH=railway/web.Dockerfile` (resp. `bot`, `migrate`) est une alternative équivalente.
- Premier déploiement : `web` et `bot` doivent démarrer **après** `migrate` (le rôle n'existe pas avant) ; en cas d'inversion ils redémarrent automatiquement (jusqu'à 10 essais) puis se rétablissent.

## Dépannage

| Symptôme | Cause probable | Action |
| --- | --- | --- |
| `migrate` : « POSTGRES_APP_PASSWORD … » | valeur trop courte ou avec caractères spéciaux | régénérer avec la commande de l'étape 0 |
| `migrate` : échec de connexion | `DATABASE_URL` incorrecte ou service `Postgres` renommé | utiliser `${{<nom du service>.DATABASE_URL}}` |
| `web` : « healthcheck failed » | `migrate` pas encore passé, ou variable manquante (journaux : message Zod en français) | corriger, puis Redeploy |
| Connexion Discord : « redirect_uri invalide » | l'URL du portail Discord ≠ `DISCORD_REDIRECT_URI` | les rendre identiques, avec `https://` et sans barre finale |
| `bot` : « Used disallowed intents » | intent *Server Members* désactivé | l'activer dans le portail Discord |
| Transfert : « La cible contient déjà … » | base Railway non vide | voir « Si la cible n'est pas vide » (étape 2) |
| Transfert : `pg_dump` introuvable / version | outils clients absents ou plus anciens | installer PostgreSQL client récent, `PG_BIN_DIR` |

## Compatibilité Windows et VPS Contabo

- Rien n'a changé pour **Docker Compose** : `Dockerfile`, `docker-compose.yml`, `docker/postgres-init/` et `scripts/demarrer.ps1` restent la référence pour un VPS (ou Windows en local). Les fichiers Railway sont isolés dans `robrun/railway/`.
- Le script de transfert est en Node.js : même commande sous Windows (PowerShell), Linux et macOS. Pour migrer plus tard de Railway vers le VPS, utilisez-le dans l'autre sens (source = `DATABASE_PUBLIC_URL` de Railway, cible = base vide du VPS).
- Sur un VPS, le rôle restreint est créé automatiquement à la première initialisation du volume PostgreSQL (voir `GUIDE-INSTALLATION.md` §12) ; sur Railway, c'est `migrate.sh` qui l'applique (même script).

## Phase 6.3 — rôles PostgreSQL RGPD (Railway et VPS Contabo)

Trois rôles distincts, appliqués par le **même** script `docker/postgres-init/01-app-role.sh` (Compose/VPS) ou `railway/migrate.sh` (Railway) :

| Rôle | Utilisé par | Peut | Ne peut pas |
| --- | --- | --- | --- |
| `robrun_app` | site | effacement gardé, simulation des purges, écrire les validations (signées) | exécuter une purge, lire la clé d'attestation |
| `robrun_bot` *(facultatif)* | bot | exécuter les purges | écrire demandes, validations, réglages RGPD ; effacer |
| `robrun_privacy` *(NOLOGIN)* | — | propriétaire des fonctions gardées | se connecter |

Variables à ajouter (service `migrate` pour Railway, fichier d'environnement pour Compose) :
- `POSTGRES_BOT_PASSWORD` : lettres/chiffres/`_`/`-`, 24 caractères minimum, différent de `POSTGRES_APP_PASSWORD` ; le service `bot` reçoit `BOT_DATABASE_URL` = `postgresql://robrun_bot:${{migrate.POSTGRES_BOT_PASSWORD}}@…` (Compose le déduit tout seul).
- `PRIVACY_ATTEST_KEY` : 32 à 64 caractères (`openssl rand -hex 24`), à renseigner dans `migrate` **et** `web` (même valeur). Sans elle, aucune validation d'effacement ni confirmation de réglage n'est possible (échec sûr). Rotation : changer la valeur dans `migrate` puis `web` et redéployer `migrate` (les validations déjà enregistrées restent valables).

Compatibilité : la migration crée un rôle (`CREATE ROLE robrun_privacy`) : le propriétaire de la base doit être **superutilisateur** (cas de l'utilisateur `postgres` de Railway et de l'image PostgreSQL officielle sur Contabo) ou avoir `CREATEROLE`. Aucune extension PostgreSQL n'est requise (HMAC construit sur `sha256` natif, PostgreSQL ≥ 11). Les purges restent **désactivées** tant que deux administrateurs ne les activent pas.

## Phase 10 — renseignements sur le jeu
Aucune nouvelle variable. Les services `web` et `bot` doivent pouvoir joindre en HTTPS `metaforge.app` et `api.steampowered.com` ; le bot (rôle `robrun_bot`) relève fréquentation, actualités et serveurs et alimente le cache partagé. Sans bot, la page reste lisible mais les données vieillissent (signalées comme périmées).

## Lire les erreurs des automatisations (404, refus Discord)
Dans Railway, ouvrez les journaux du service **bot** (envois planifiés) et du service **web** (tests, diagnostic) et filtrez sur `refus de Discord` ou `Diagnostic des automatisations`. Chaque ligne JSON donne `automation`, `channelId`, `step`, `route`, `status`, `apiError` (code Discord) et `apiMessage` ; aucun secret n'y figure. Dans le centre d'automatisation, « Lancer le diagnostic » vérifie serveur, salons et droits du bot (lecture seule). Vérifiez que `DISCORD_GUILD_ID` est identique sur web et bot et que `DISCORD_API_BASE_URL` est absent ou égal à `https://discord.com/api/v10`.
