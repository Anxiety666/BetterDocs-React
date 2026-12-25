# Lancer ROB RUN sur Windows — instructions exactes

Ce guide est la version **Windows, de bout en bout** : installation des outils, application Discord, configuration, lancement,
première connexion. Pour les explications détaillées (permissions, hiérarchie, tests de révocation), voir
[`GUIDE-INSTALLATION.md`](./GUIDE-INSTALLATION.md) (§10 et §11).

> **Pour seulement DÉCOUVRIR et TESTER le projet** (sans créer d'application Discord ni de fichier d'environnement), utilisez la recette : double-clic sur `recette.cmd`, option 1 — voir [`GUIDE-RECETTE.md`](./GUIDE-RECETTE.md). Le présent guide sert à l'installation réelle (production).

> **Règle d'or : ne communiquez jamais un jeton, un secret ou un mot de passe à qui que ce soit, y compris à un assistant IA.**
> Vous les copiez du portail Discord **directement** dans votre fichier `.env`, sur votre ordinateur. Pour demander de l'aide,
> copiez la sortie de `npm run doctor` : elle ne contient jamais de secret.

> **Ce qui a été testé et ce qui ne l'a pas été.** Le code, les tests et les scripts ont été exécutés sous Linux. Ce guide n'a
> **pas** pu être exécuté sous Windows par ses auteurs ; les scripts npm ont été adaptés pour ne pas dépendre de Linux, mais
> **vous êtes le premier test sous Windows**. Si une étape échoue, copiez le message d'erreur (sans secret) pour le signaler.
> La connexion avec un **vrai** Discord n'a jamais été exécutée non plus : c'est l'objet des étapes 7 et 8.

---

## Étape 1 — Installer les outils (une seule fois)

| Outil | Où l'obtenir | Vérification (dans PowerShell) | Attendu |
|---|---|---|---|
| **Node.js 22** | <https://nodejs.org/fr/download> : choisissez la version **v22** (LTS), « Windows Installer (.msi) », options par défaut | `node --version` | `v22.…` (le projet est testé avec Node 22) |
| **Git pour Windows** | <https://git-scm.com/download/win>, options par défaut | `git --version` | `git version 2.…` |
| **Docker Desktop** | <https://www.docker.com/products/docker-desktop/>, option « WSL 2 » cochée ; **redémarrez** si demandé, puis **lancez Docker Desktop** et attendez la baleine verte | `docker --version` puis `docker info` | une version, puis des informations **sans** « error during connect » |

Docker nécessite la virtualisation activée dans le BIOS/UEFI (c'est généralement le cas). Si Docker Desktop affiche une
erreur WSL 2, suivez le lien proposé par l'application.

**Ouvrez PowerShell** : touche Windows, tapez `PowerShell`, Entrée. Fermez et rouvrez-le après chaque installation.

Si une commande `npm` affiche « l'exécution de scripts est désactivée sur ce système », tapez **une fois** :

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

et répondez `O` (ou `Y`).

## Étape 2 — Récupérer le projet

```powershell
git clone https://github.com/Anxiety666/BetterDocs-React.git
cd BetterDocs-React
git checkout claude/robrun-phase1-infra-auth-ex6u8m
cd robrun
```

(Le projet ROB RUN se trouve sur la branche `claude/robrun-phase1-infra-auth-ex6u8m`, dans le dossier `robrun`.
**Toutes les commandes suivantes se tapent dans ce dossier `robrun`.**) Vérification : `dir` affiche `package.json`,
`docker-compose.yml`, `.env.example`, `apps`, `packages`.

## Étape 3 — Préparer votre serveur Discord

1. Discord → ⚙ **Paramètres utilisateur** → **Avancés** → activez **Mode développeur**.
2. Créez (ou choisissez) le serveur ROB RUN. Vous devez pouvoir le gérer.
3. **Copiez l'identifiant du serveur** : clic droit sur son icône → **Copier l'identifiant du serveur** → collez-le dans un
   Bloc-notes temporaire (c'est `DISCORD_GUILD_ID`, 17 à 20 chiffres).
4. **Copiez votre identifiant** : clic droit sur votre nom → **Copier l'identifiant de l'utilisateur** → c'est
   `ADMIN_DISCORD_USER_IDS`. Ce compte sera un **administrateur principal** (pour plusieurs, séparez les identifiants par des virgules ;
   l'ancienne variable `ADMIN_DISCORD_USER_ID`, à un seul identifiant, reste acceptée).
5. Créez 3 rôles (Paramètres du serveur → Rôles), **du plus haut au plus bas** : `ROB Admin`, `ROB Gestionnaire`, `ROB Membre`
   (glissez-déposez pour ordonner). Donnez `ROB Admin` à votre compte si vous voulez voir le cas « admin par rôle », mais ce
   n'est pas nécessaire : votre compte est administrateur principal par la configuration.

## Étape 4 — Créer l'application Discord et le bot

Sur <https://discord.com/developers/applications> (connecté avec votre compte Discord) :

1. **New Application** → nom `ROB RUN` → **Create**.
2. **General Information** : copiez **Application ID** → `DISCORD_CLIENT_ID`.
3. Onglet **OAuth2** :
   - **Client Secret** → **Reset Secret** → confirmez → **copiez immédiatement** (affiché une seule fois) → `DISCORD_CLIENT_SECRET`.
   - **Redirects** → **Add Redirect** → saisissez **exactement** `http://localhost:3000/api/auth/callback` → **Save Changes**.
   - Ne touchez à rien d'autre (pas de « URL Generator »).
4. Onglet **Bot** :
   - **Reset Token** → confirmez → **copiez** → `DISCORD_BOT_TOKEN`.
   - **Privileged Gateway Intents** : activez **Server Members Intent** ; laissez **Presence Intent** et **Message Content Intent**
     désactivés → **Save Changes**.
   - **Public Bot** : désactivé.
5. **Inviter le bot** : copiez cette adresse dans votre navigateur en remplaçant `ID_APPLICATION` par votre
   `DISCORD_CLIENT_ID`, puis choisissez votre serveur et **Autoriser** :

   ```
   https://discord.com/oauth2/authorize?client_id=ID_APPLICATION&scope=bot%20applications.commands&permissions=0
   ```

   Le bot apparaît dans la liste des membres (hors ligne pour l'instant). Il n'a besoin d'**aucune** permission de serveur (jamais « Administrateur ») ; l'autorisation `applications.commands` du lien sert uniquement à enregistrer les commandes `/…` (voir le guide d'installation, §10 bis).

## Étape 5 — Remplir le fichier `.env`

```powershell
Copy-Item .env.example .env
notepad .env
```

**Générez 3 valeurs aléatoires** (une pour `SESSION_SECRET`, deux pour les mots de passe de base). Collez ce bloc dans PowerShell,
**une fois par valeur**, et copiez le résultat affiché dans `.env` :

```powershell
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString('x2') }) -join ''
```

(Chaque exécution affiche 64 caractères hexadécimaux, par exemple `3f9a…`. Ne les envoyez à personne.)

Dans Notepad, renseignez ces lignes — **sans guillemets, sans espace autour du `=`** — puis **Fichier → Enregistrer** :

| Variable | Valeur |
|---|---|
| `DISCORD_CLIENT_ID` | l'Application ID (étape 4.2) |
| `DISCORD_CLIENT_SECRET` | le Client Secret (étape 4.3) |
| `DISCORD_BOT_TOKEN` | le jeton du bot (étape 4.4) |
| `DISCORD_GUILD_ID` | l'identifiant du serveur (étape 3.3) |
| `ADMIN_DISCORD_USER_IDS` | votre identifiant (étape 3.4) ; plusieurs : `id1,id2` |
| `DISCORD_REDIRECT_URI` | `http://localhost:3000/api/auth/callback` (déjà pré-rempli : ne pas changer) |
| `SESSION_SECRET` | une valeur générée ci-dessus |
| `POSTGRES_PASSWORD` | une autre valeur générée |
| `POSTGRES_APP_PASSWORD` | une troisième valeur générée (différente) |
| `DATABASE_URL` | `postgresql://robrun:` + **la même valeur que POSTGRES_PASSWORD** + `@localhost:5432/robrun` |

Exemple de forme de `DATABASE_URL` (valeur fictive) : `postgresql://robrun:0a1b2c…@localhost:5432/robrun`.

Pièges : le fichier doit s'appeler exactement **`.env`** (pas `.env.txt` : activez « Extensions de noms de fichiers » dans
l'Explorateur si besoin) ; `DATABASE_URL` et `POSTGRES_PASSWORD` doivent contenir le **même** mot de passe ; ne commitez jamais `.env`
(il est ignoré par Git).

## Étape 6 — Base de données, installation, diagnostic

Docker Desktop doit être lancé.

```powershell
docker compose -f docker-compose.dev.yml up -d
```

Attendez ~15 secondes (première fois : téléchargement de l'image PostgreSQL). Vérification :

```powershell
docker compose -f docker-compose.dev.yml ps
```

Attendu : le service `postgres` en état **running** (port `127.0.0.1:5432->5432`). Si le port 5432 est déjà pris par un autre
PostgreSQL installé sur votre PC, arrêtez-le d'abord.

Puis :

```powershell
npm install
npm run db:migrate:deploy
npm run doctor
```

- `npm install` : quelques minutes (télécharge aussi le moteur Prisma pour Windows).
- `npm run db:migrate:deploy` : se termine par `All migrations have been successfully applied.`
- `npm run doctor` : **aucun ✘** ne doit rester. Un seul ⚠ « Disponibilité — le site ne répond pas à http://localhost:3000 » est
  **normal** tant que le site n'est pas lancé. Chaque ✘ est suivi d'une ligne `→` qui dit quoi faire (voir le tableau du
  `GUIDE-INSTALLATION.md` §7.3). Corrigez de haut en bas puis relancez.

## Étape 7 — Lancer le site et le bot

Ouvrez **deux fenêtres PowerShell**, chacune dans le dossier `robrun` (`cd` jusqu'à lui).

Fenêtre 1 — le site :

```powershell
npm run dev:web
```

Attendu : `Ready in … ms` et `Local: http://localhost:3000`. Laissez ouvert. (Si Windows demande d'autoriser Node.js dans le
pare-feu, « Réseaux privés » suffit ; ROB RUN n'écoute que sur votre machine.)

Fenêtre 2 — le bot :

```powershell
npm run dev:bot
```

Attendu : des lignes JSON dont `"msg":"Bot connecté"`, puis `"msg":"Réconciliation démarrée"`. Le bot passe **en ligne** dans la
liste des membres de votre serveur. Si vous lisez `Connexion à Discord impossible (jeton invalide ou intent « Server Members » non
activé ?)`, reprenez l'étape 4.4. Si vous lisez `Configuration invalide`, la liste qui suit nomme les variables manquantes de `.env`
(jamais leurs valeurs).

Relancez `npm run doctor` dans une **troisième** fenêtre : `✔ Disponibilité` doit remplacer le ⚠.

## Étape 8 — Première connexion

1. Ouvrez **<http://localhost:3000>** (exactement `localhost`, pas `127.0.0.1`) dans votre navigateur.
2. Cliquez **Se connecter avec Discord**. La page Discord doit demander **uniquement** votre identité et la lecture de vos
   informations de membre sur ce serveur ; **si elle demande davantage, n'autorisez pas**. Cliquez **Autoriser**.
3. Vous revenez sur le tableau de bord, connecté. Le menu contient **Administration → Permissions** et **Journal d'audit**
   (vous êtes administrateur principal).
4. **Administration → Permissions** : cochez, par exemple, pour `ROB Membre` : *Voir le tableau de bord* et *Voir son profil* →
   **Enregistrer**. Pour `ROB Gestionnaire` : *Voir le tableau de bord*, *Accéder à l'administration*, *Gérer les permissions*.
   Si un rôle manque, cliquez le bouton ↻ « Actualiser les rôles depuis Discord ».
5. **Test de révocation minimal** (à faire avec un second compte Discord membre du serveur, dans une fenêtre de navigation
   privée) : donnez-lui `ROB Membre`, connectez-le, puis **retirez-lui le rôle sur Discord** et rechargez la page : l'accès
   doit être perdu en quelques secondes (bot lancé) et au plus en **60 secondes** (bot arrêté). Les 13 tests complets sont au
   `GUIDE-INSTALLATION.md` §11.

Si la connexion échoue : *« Réservé aux membres »* = votre compte n'est pas sur le serveur `DISCORD_GUILD_ID` ;
*« Vérification impossible »* = Discord ou le jeton du bot en cause (lancez `npm run doctor`) ; *« redirect_uri invalide »* sur la
page Discord = l'adresse de l'étape 4.3 n'est pas identique à `DISCORD_REDIRECT_URI`.

## Démarrage en une commande (script PowerShell — Phase 2)

Une fois les étapes 1 à 5 faites (outils, Discord, `.env`), le script `scripts\demarrer.ps1` remplace les étapes 6 et 7 :

```powershell
.\scripts\demarrer.ps1                      # contrôles + base + migrations + site + bot
.\scripts\demarrer.ps1 -VerifierSeulement   # contrôles uniquement, rien n'est démarré
.\scripts\demarrer.ps1 -SansBot             # site seul
.\scripts\demarrer.ps1 -SansBase            # base déjà disponible (pas de Docker)
```

(ou double-clic sur `demarrer.cmd`, qui lance le même script en autorisant son exécution **pour cette seule commande**).

Ce qu'il fait, dans l'ordre : vérifie Node.js ≥ 22, npm et Docker (qui doit répondre) → vérifie que `.env` existe et que les variables
requises sont **renseignées** → `npm install` si `node_modules` manque → `docker compose -f docker-compose.dev.yml up -d` et attend
PostgreSQL → affiche l'état des migrations puis applique **uniquement** celles qui manquent → lance `npm run doctor` (informatif) →
ouvre le site et le bot dans deux fenêtres, puis attend que `http://localhost:3000/api/health` réponde.

Garanties (relisez le script, il est court) : il **ne crée, n'écrase, ne modifie et n'affiche jamais `.env`** (il ne lit que les
*noms* des variables et si elles sont renseignées) ; il **ne supprime aucune donnée** (aucun `down -v`, aucun `migrate reset`) ; il
s'arrête à la première erreur avec `[ERREUR]` suivi de l'action à faire.

> **Non testé sous Windows.** Ce script a été écrit sans pouvoir être exécuté ni même analysé par PowerShell (aucun PowerShell
> disponible dans l'environnement de développement). Relu à la main, avec une syntaxe compatible Windows PowerShell 5.1. Si une
> erreur de syntaxe ou de comportement apparaît, copiez le message (il ne contient aucun secret) : les étapes 6 et 7 ci-dessus
> restent valables et inchangées. Détection d'un bot ou d'un site déjà lancé : « au mieux » (si elle échoue, un second processus peut démarrer — fermez-le).

## Arrêter et reprendre

- Arrêter le site et le bot : `Ctrl + C` dans chaque fenêtre.
- Arrêter la base **en gardant les données** : `docker compose -f docker-compose.dev.yml down`
  (⚠ n'ajoutez **jamais** `-v` : cela supprime le volume, donc vos données).
- Reprendre : Docker Desktop lancé → `docker compose -f docker-compose.dev.yml up -d` → `npm run dev:web` et `npm run dev:bot`.
- Mettre à jour le code : `git pull`, puis `npm install` et `npm run db:migrate:deploy`.

## Si un secret a fuité

Régénérez-le immédiatement (portail Discord : *Reset Token* / *Reset Secret* ; `SESSION_SECRET` : nouvelle valeur, ce qui déconnecte
tout le monde), mettez à jour `.env`, relancez. Voir `GUIDE-INSTALLATION.md` §13.
