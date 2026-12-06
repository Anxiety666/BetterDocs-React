# Guide d'installation de ROB RUN — pas à pas, pour débutants

Ce guide vous mène de **« je n'ai rien »** à **« je suis connecté en administrateur et j'ai vérifié que retirer un rôle
Discord retire bien l'accès »**. Aucune connaissance en programmation n'est nécessaire : il faut savoir copier-coller une
commande dans un terminal.

> **Règle d'or : ne communiquez jamais vos secrets à personne, y compris dans une conversation avec un assistant IA.**
> Le jeton du bot, le secret client, `SESSION_SECRET` et les mots de passe de base de données donnent le contrôle de votre
> bot et de votre site. Vous les copiez **uniquement** du portail Discord vers votre fichier `.env`, sur votre machine.
> Si vous avez besoin d'aide, copiez la sortie de `npm run doctor` : elle **ne contient jamais de secret** (voir §7).
> Si un secret a fuité (capture d'écran, message, dépôt Git), régénérez-le immédiatement (§13).

> **Vous êtes sous Windows ?** Suivez plutôt [`GUIDE-WINDOWS.md`](./GUIDE-WINDOWS.md) (commandes PowerShell exactes, génération des
> secrets sans `openssl`). Ce guide-ci reste la référence pour les tests manuels (§11) et la production (§12).

## Sommaire

1. [Ce que vous allez obtenir](#1-ce-que-vous-allez-obtenir)
2. [Ce qu'il faut installer sur votre ordinateur](#2-ce-quil-faut-installer-sur-votre-ordinateur)
3. [Récupérer le projet](#3-récupérer-le-projet)
4. [Préparer le serveur Discord](#4-préparer-le-serveur-discord)
5. [Créer l'application et le bot Discord](#5-créer-lapplication-et-le-bot-discord)
6. [Remplir le fichier `.env`](#6-remplir-le-fichier-env)
7. [Démarrer la base de données, installer, vérifier avec `npm run doctor`](#7-démarrer-la-base-de-données-installer-vérifier-avec-npm-run-doctor)
8. [Lancer le site et le bot](#8-lancer-le-site-et-le-bot)
9. [Première connexion en administrateur](#9-première-connexion-en-administrateur)
10. [Donner des permissions aux rôles](#10-donner-des-permissions-aux-rôles)
11. [Tests manuels de révocation (à faire absolument)](#11-tests-manuels-de-révocation-à-faire-absolument)
12. [Mise en production avec Docker](#12-mise-en-production-avec-docker)
13. [Que faire si un secret a fuité ?](#13-que-faire-si-un-secret-a-fuité-)
14. [Dépannage](#14-dépannage)

---

## 1. Ce que vous allez obtenir

ROB RUN comprend trois éléments qui travaillent ensemble :

| Élément | Rôle | Adresse en local |
|---|---|---|
| **Le site** (`apps/web`) | Page de connexion « Se connecter avec Discord », espace privé, administration des permissions | <http://localhost:3000> |
| **Le bot** (`apps/bot`) | Reste connecté à Discord et prévient la base **immédiatement** quand un rôle change ou qu'un membre part | (aucune page) |
| **La base PostgreSQL** | Mémorise rôles, permissions, sessions et journal d'audit | `localhost:5432` |

Principe de sécurité à retenir : **Discord décide des rôles ; le site ne fait que lire ces rôles**. Vous donnez des
permissions du site à des **rôles Discord** (pas à des personnes). Retirer un rôle à quelqu'un sur Discord lui retire
l'accès au site, au plus tard après **60 secondes** pour les pages ordinaires et **10 secondes** pour l'administration
(souvent instantanément grâce au bot).

> **État de validation.** Les protections ont été testées automatiquement avec un **faux Discord** simulé. Le parcours
> avec un **vrai** Discord n'a pas encore été exécuté par les développeurs : **c'est vous qui le validez avec ce guide**
> (§9 à §11). Voir `docs/RAPPORT-PHASE-1.1.md`.

## 2. Ce qu'il faut installer sur votre ordinateur

Vous avez besoin de trois outils. Ouvrez un **terminal** (macOS : application « Terminal » ; Windows : « PowerShell » ou
mieux « Ubuntu » via WSL ; Linux : votre terminal habituel) et vérifiez.

| Outil | Pourquoi | Vérifier | Valeur attendue |
|---|---|---|---|
| **Node.js 22 ou plus** — <https://nodejs.org> (version « LTS ») | Exécute le site et le bot | `node --version` | `v22.x.x` ou supérieur (par ex. `v22.23.5`) |
| **Git** — <https://git-scm.com> | Récupère le code | `git --version` | `git version 2.x.x` |
| **Docker Desktop** — <https://www.docker.com/products/docker-desktop> | Fait tourner PostgreSQL sans l'installer | `docker --version` puis `docker info` | une version, puis des informations **sans** message « Cannot connect to the Docker daemon » |

Si `node --version` affiche une version inférieure à 22, réinstallez Node.js depuis le site officiel.
Docker doit être **démarré** (icône de baleine active) avant de continuer.

## 3. Récupérer le projet

```bash
git clone <adresse-du-dépôt-fournie-par-votre-équipe> BetterDocs-React
cd BetterDocs-React/robrun
```

Toutes les commandes suivantes se tapent **dans le dossier `robrun`**. (Le reste du dépôt est un ancien site sans rapport.)

Vérification : `ls` doit afficher notamment `package.json`, `docker-compose.yml`, `.env.example`, `apps`, `packages`.

## 4. Préparer le serveur Discord

1. **Activez le mode développeur** : Discord → ⚙ Paramètres utilisateur → *Avancés* → activez **Mode développeur**.
   Cela ajoute « Copier l'identifiant » dans les menus clic droit.
2. **Créez (ou choisissez) le serveur** Discord de ROB RUN. Vous devez avoir la permission « Gérer le serveur » (c'est le cas
   si vous l'avez créé).
3. **Notez l'identifiant du serveur** : clic droit sur l'icône du serveur → **Copier l'identifiant du serveur**.
   Un identifiant est une suite de **17 à 20 chiffres** (ex. `123456789012345678`). Gardez-le : c'est `DISCORD_GUILD_ID`.
4. **Notez votre identifiant de compte** : clic droit sur votre nom → **Copier l'identifiant de l'utilisateur**.
   C'est `ADMIN_DISCORD_USER_IDS` (votre compte sera un **administrateur principal**). Pour **plusieurs** administrateurs principaux,
   rassemblez leurs identifiants séparés par des virgules (`id1,id2,id3`, 20 au maximum). Chacun détient **toutes** les permissions du site
   et du bot, mais **seulement tant qu'il est membre du serveur** ; la liste ne se modifie que dans le fichier `.env` (jamais depuis le site
   ni depuis Discord), puis en redémarrant le site et le bot. L'ancienne variable `ADMIN_DISCORD_USER_ID` (un seul identifiant) reste
   acceptée ; si les deux sont renseignées, **la liste fait foi** et l'ancienne est ignorée.
5. **Créez au moins 3 rôles de test** (Paramètres du serveur → Rôles → *Créer un rôle*), **dans cet ordre de haut en bas**
   (glissez-déposez pour ordonner). L'ordre compte : il sert à la règle de hiérarchie (§10).

   | Position (haut → bas) | Nom conseillé | Rôle de test |
   |---|---|---|
   | 1 | `ROB Admin` | donnera l'administration |
   | 2 | `ROB Gestionnaire` | pourra gérer les rôles du dessous |
   | 3 | `ROB Membre` | accès simple à l'espace privé |

   Le rôle spécial `@everyone` n'est jamais utilisé par ROB RUN.

## 5. Créer l'application et le bot Discord

Tout se passe sur <https://discord.com/developers/applications> (connectez-vous avec votre compte Discord).
Les libellés exacts peuvent légèrement évoluer côté Discord ; ils sont donnés en anglais comme à l'écran.

### 5.1 Créer l'application

1. Cliquez **New Application**, nommez-la (ex. `ROB RUN`), acceptez les conditions, **Create**.
2. Onglet **General Information** : copiez **Application ID** → ce sera `DISCORD_CLIENT_ID`
   (17 à 20 chiffres).

### 5.2 Le secret client (OAuth2)

1. Onglet **OAuth2**.
2. Section **Client information** : à côté de *Client Secret*, cliquez **Reset Secret**, confirmez, puis **copiez**
   la valeur **tout de suite** : elle ne s'affichera plus. → `DISCORD_CLIENT_SECRET`. Collez-la directement dans votre `.env`
   (§6), pas dans un message, pas dans un document partagé.
3. Section **Redirects** → **Add Redirect** → saisissez **exactement** :

   ```
   http://localhost:3000/api/auth/callback
   ```

   puis **Save Changes**. Le schéma (`http`), le port (`3000`) et le chemin (`/api/auth/callback`) doivent être
   **identiques au caractère près** à la valeur de `DISCORD_REDIRECT_URI` dans votre `.env`.
   *(En production, ce sera `https://votre-domaine/api/auth/callback`, voir §12.)*
4. **Ne cochez rien** dans « OAuth2 URL Generator » : le site construit lui-même la demande, avec seulement deux
   autorisations : `identify` (savoir qui vous êtes) et `guilds.members.read` (lire vos rôles sur **ce** serveur).

### 5.3 Le bot

1. Onglet **Bot**.
2. **Reset Token** → confirmez → **copiez** le jeton → `DISCORD_BOT_TOKEN`. Il ressemble à trois blocs séparés par des
   points (`xxxxx.yyyyy.zzzzz`, environ 70 caractères). Il ne s'affiche qu'une fois.
3. Plus bas, **Privileged Gateway Intents** :
   - **Server Members Intent** → **activé** (obligatoire : sans lui le bot ne voit ni arrivées, ni départs, ni changements de rôles) ;
   - **Presence Intent** → désactivé ;
   - **Message Content Intent** → désactivé.
   Cliquez **Save Changes**.
4. **Public Bot** → **désactivé** (vous seul pouvez inviter le bot). **Requires OAuth2 Code Grant** → désactivé.

### 5.4 Inviter le bot sur votre serveur

Collez cette adresse dans votre navigateur, **en remplaçant `ID_APPLICATION` par votre `DISCORD_CLIENT_ID`** :

```
https://discord.com/oauth2/authorize?client_id=ID_APPLICATION&scope=bot%20applications.commands&permissions=0
```

Choisissez votre serveur, **Autoriser**. `permissions=0` est voulu : le bot n'a besoin d'**aucune** permission de serveur
(**jamais « Administrateur »**), il lit seulement les membres et les rôles. L'autorisation `applications.commands` (listée dans le
texte de la page Discord comme « Créer des commandes ») ne donne aucun droit sur le serveur : elle permet seulement au bot
d'enregistrer ses commandes `/…` (§10 bis). Si le bot était déjà invité sans elle, **ré-ouvrez simplement ce lien** : rien
d'autre ne change. `npm run doctor` affiche le lien exact avec votre identifiant de serveur. Vous devez voir le bot apparaître dans la liste des membres (hors ligne tant qu'il n'est pas lancé).

> **Important :** Discord n'affiche les rôles d'un membre qu'aux bots présents sur le serveur ; sans cette invitation, le site
> ne pourrait pas vérifier les rôles et refuserait tout accès (comportement voulu : en cas de doute, on refuse).

## 6. Remplir le fichier `.env`

Dans le dossier `robrun` :

```bash
cp .env.example .env
```

Ouvrez `.env` avec un éditeur de texte (ex. Bloc-notes, VS Code, `nano .env`). **Ce fichier est ignoré par Git : il ne
doit jamais être envoyé nulle part.** Renseignez les valeurs **sans guillemets ni espaces** :

| Variable | Où la trouver | Valeur attendue (exemple de forme) |
|---|---|---|
| `DISCORD_CLIENT_ID` | §5.1 | 17–20 chiffres : `222222222222222222` |
| `DISCORD_CLIENT_SECRET` | §5.2 | ~32 caractères, lettres/chiffres/`-`/`_` |
| `DISCORD_BOT_TOKEN` | §5.3 | 3 blocs séparés par `.` (~70 caractères) |
| `DISCORD_GUILD_ID` | §4.3 | 17–20 chiffres |
| `ADMIN_DISCORD_USER_IDS` | §4.4 | 17–20 chiffres par compte, **séparés par des virgules** (ancienne forme à un seul compte : `ADMIN_DISCORD_USER_ID`) |
| `DISCORD_REDIRECT_URI` | §5.2 | **`http://localhost:3000/api/auth/callback`** (déjà pré-rempli) |
| `SESSION_SECRET` | à générer | au moins 32 caractères aléatoires (voir ci-dessous) |
| `DATABASE_URL` | §7 | `postgresql://robrun:<POSTGRES_PASSWORD>@localhost:5432/robrun` |
| `POSTGRES_PASSWORD` | à inventer | mot de passe long et aléatoire |
| `POSTGRES_APP_PASSWORD` | à inventer | autre mot de passe, **différent** (utile surtout en production, §12) |

**Générer `SESSION_SECRET` et les mots de passe** (la commande affiche la valeur : copiez-la dans `.env`, ne la partagez pas) :

```bash
openssl rand -base64 48
```

(Sous Windows sans `openssl` : utilisez WSL/Ubuntu, ou un gestionnaire de mots de passe qui génère 48 caractères aléatoires.)

**Piège classique :** dans `DATABASE_URL`, le mot de passe doit être **identique** à `POSTGRES_PASSWORD`. S'il contient des
caractères spéciaux (`/`, `+`, `=`, `@`, `:`), préférez un mot de passe alphanumérique pour la base (ex. `openssl rand -hex 24`).

Les réglages facultatifs (durée de session, fraîcheur des permissions…) sont documentés dans `.env.example` ; **laissez-les
commentés** pour commencer.

## 7. Démarrer la base de données, installer, vérifier avec `npm run doctor`

### 7.1 La base PostgreSQL

```bash
docker compose -f docker-compose.dev.yml --env-file .env up -d
```

Vérification : `docker compose -f docker-compose.dev.yml ps` affiche le service `postgres` à l'état **running**.
La base écoute **uniquement** sur votre machine (`127.0.0.1:5432`).

### 7.2 Installer et préparer

```bash
npm install
npm run db:migrate:deploy
```

- `npm install` télécharge les dépendances (quelques minutes) et prépare l'accès à la base.
- `npm run db:migrate:deploy` crée les tables. Fin attendue : un message du type *« All migrations have been successfully applied »*.

### 7.3 Le diagnostic `npm run doctor`

```bash
npm run doctor
```

Cette commande **ne modifie rien** et **n'affiche aucun secret** (les jetons sont écrits « valeur masquée », le mot de passe
de la base est masqué). Elle vérifie, dans l'ordre : la configuration, la base, Discord (joignable ? jeton du bot valable ?
bot présent sur le serveur ? intents ? secret client ? vous êtes-vous bien sur le serveur ?) et le site.

Lecture du résultat : **✔** = bon · **⚠** = avertissement (à lire, pas bloquant) · **✘** = erreur à corriger ·
**–** = vérification ignorée. Sous chaque ✘ ou ⚠, une ligne **→** dit quoi faire. Corrigez **de haut en bas**, puis relancez.

Résultat attendu **avant** le lancement du site (§8) :

```
── Configuration ─────────────────────────────────────
  ✔ Version de Node.js — v22.x.x
  ✔ DISCORD_CLIENT_SECRET — renseigné (valeur masquée)
  ✔ DATABASE_URL — renseigné (base localhost:5432/robrun, identifiants masqués)
  ✔ Adresse de retour OAuth2 — http://localhost:3000/api/auth/callback …
  ✔ Cohérence d’ensemble — la configuration est acceptée telle quelle par le site
── Base de données ───────────────────────────────────
  ✔ Connexion — PostgreSQL répond (…)
  ✔ Tables — toutes les tables attendues existent (migrations appliquées)
  ✔ Journal d’audit protégé — modification et suppression refusées par la base
── Discord ───────────────────────────────────────────
  ✔ Accès à Discord — l’API de Discord répond
  ✔ Jeton du bot — accepté — bot « … »
  ✔ Cohérence jeton / identifiant d’application
  ✔ Intent « Server Members »
  ✔ Secret client OAuth2 — identifiant et secret acceptés par Discord
  ✔ Bot présent sur le serveur — oui — serveur « … »
  ✔ Lecture des rôles / Lecture de la liste des membres
  ✔ Administrateur principal — membre du serveur : la connexion de récupération est possible
── Site web ──────────────────────────────────────────
  ⚠ Disponibilité — le site ne répond pas à http://localhost:3000     ← NORMAL tant que le site n'est pas lancé
Résultat : … 0 erreur(s)
```

Des ⚠ supplémentaires sont possibles et informatifs (par ex. `Adresse de retour déclarée dans le portail` si Discord
n'expose pas cette liste à l'API, ou un `SESSION_SECRET` « peu varié » si vous ne l'avez pas généré avec `openssl`).
Les lignes « Rôles synchronisés » restent à 0 tant que le bot n'a jamais tourné : normal.
Un seul ⚠ « le site ne répond pas » est **normal** à ce stade. **Il ne doit y avoir aucun ✘.**
Options : `npm run doctor -- --hors-ligne` (ne contacte pas Discord), `--sans-site`, `--site=https://votre-domaine`.
Code de sortie : `0` si aucun ✘, `1` sinon (utile pour automatiser).

Erreurs fréquentes (la ligne **→** du doctor vous guide) :

| Ligne du doctor | Cause | Correction |
|---|---|---|
| `✘ Connexion — identifiants refusés par PostgreSQL` | le mot de passe de `DATABASE_URL` n'est pas celui défini à la **création** du volume | corrigez `.env` ; si la base est neuve : `docker compose -f docker-compose.dev.yml down -v` puis §7.1 (⚠ efface les données de dev) |
| `✘ Connexion — PostgreSQL est injoignable …` | PostgreSQL n'est pas démarré | §7.1 ; Docker Desktop doit tourner |
| `✘ Tables` | migrations non appliquées | `npm run db:migrate:deploy` |
| `✘ Jeton du bot — Discord refuse ce jeton (401)` | jeton incomplet ou régénéré depuis | §5.3 : *Reset Token* et recopiez |
| `✘ Cohérence jeton / identifiant d’application` | `DISCORD_CLIENT_ID` et le jeton viennent de deux applications différentes | prenez les deux dans **la même** application |
| `✘ Intent « Server Members »` | *Server Members Intent* désactivé | §5.3 point 3 |
| `✘ Secret client OAuth2 — Discord refuse le couple …` | secret faux ou périmé | §5.2 : *Reset Secret* |
| `✘ Bot présent sur le serveur` | le bot n'a pas été invité (ou sur un autre serveur) | §5.4 ; le doctor affiche le lien d'invitation |
| `✘ Administrateur principal` | votre compte (`ADMIN_DISCORD_USER_IDS`) n'est pas sur le serveur | rejoignez le serveur avec ce compte |
| `⚠ Administrateur principal n° 2 (…)` | l'un des comptes listés n'est pas sur le serveur (les autres le sont) : il n'a aucun droit tant qu'il n'a pas rejoint | faites-le rejoindre le serveur, ou retirez son identifiant de la liste |
| `⚠ ADMIN_DISCORD_USER_ID — ignorée` | les deux variables sont renseignées : la liste `ADMIN_DISCORD_USER_IDS` fait foi | supprimez l'ancienne variable ou ajoutez son identifiant à la liste |
| `⚠ Adresse de retour déclarée dans le portail` | Discord n'expose pas la liste des Redirects | vérifiez à la main §5.2 point 3 |

## 8. Lancer le site et le bot

Ouvrez **deux terminaux** dans le dossier `robrun`.

**Terminal 1 — le site :**

```bash
npm run dev:web
```

Attendez « Ready » ; le site répond sur <http://localhost:3000>. En l'ouvrant dans un navigateur non connecté, vous
arrivez sur la page de connexion (bouton **Se connecter avec Discord**).

**Terminal 2 — le bot :**

```bash
npm run dev:bot
```

Attendu (lignes JSON, une par événement) : un message `"msg":"Bot connecté"` avec le nom du bot dans `tag`, puis
`"msg":"Cache des rôles invalidé"` et `"msg":"Réconciliation démarrée"`. Si vous voyez
`Connexion à Discord impossible (jeton invalide ou intent « Server Members » non activé ?)`, reprenez §5.3.
Le bot doit apparaître **en ligne** dans la liste des membres de votre serveur Discord.

Relancez maintenant `npm run doctor` dans un **troisième** terminal : le ⚠ « le site ne répond pas » doit avoir laissé la
place à `✔ Disponibilité`.

Pour arrêter : `Ctrl + C` dans chaque terminal.

## 9. Première connexion en administrateur

1. Ouvrez <http://localhost:3000>, cliquez **Se connecter avec Discord**.
2. Discord affiche une page d'autorisation. Elle doit demander **uniquement** :
   *« Accéder à vos informations de base »* (`identify`) et *« Connaître votre pseudo sur les serveurs… / lire vos informations de membre »*
   (`guilds.members.read`). **Si elle en demande davantage, arrêtez et ne validez pas.**
   Cliquez **Autoriser**.
3. Vous revenez sur le site, connecté. Vous êtes un compte listé dans `ADMIN_DISCORD_USER_IDS` : vous avez **toutes** les permissions
   (tableau de bord, profil, **Administration**, **Permissions**, **Journal d'audit**), tant que vous êtes membre du serveur.
   C'est le **mécanisme de secours** : même si vous supprimez tous les droits des rôles par erreur, vous pouvez toujours
   revenir réparer.
4. Dans l'URL du navigateur, l'adresse du site ne doit **pas** contenir `code=` ni `state=` après la redirection (le site
   les retire).

Si vous êtes refusé, la page indique la raison : *« Réservé aux membres »* (vous n'êtes pas sur le serveur
`DISCORD_GUILD_ID`), *« Vérification impossible »* (Discord ou le jeton du bot en cause : lancez `npm run doctor`).

## 10. Donner des permissions aux rôles

Menu **Administration → Permissions**. La page liste les rôles de votre serveur (bouton ↻ « Actualiser les rôles depuis
Discord » si un rôle vient d'être créé). Pour chaque rôle, cochez les permissions et **Enregistrer**.

Les cinq permissions existantes :

| Permission | Effet | Sensible ? |
|---|---|---|
| `dashboard.view` | Voir le tableau de bord | non |
| `profile.view` | Voir sa page de profil | non |
| `admin.access` | Entrer dans la zone d'administration | **oui** |
| `permissions.manage` | Modifier les permissions des rôles | **oui** |
| `audit.view` | Lire le journal d'audit | **oui** |

*« Sensible »* : revérifié auprès de Discord au plus tard toutes les **10 s**, et **en direct** à chaque modification.

**Configuration conseillée pour les tests :**

| Rôle Discord | Cochez |
|---|---|
| `ROB Admin` | les 5 |
| `ROB Gestionnaire` | `dashboard.view`, `admin.access`, `permissions.manage` |
| `ROB Membre` | `dashboard.view`, `profile.view` |

### Plusieurs administrateurs principaux (phase 5.1)

`ADMIN_DISCORD_USER_IDS` (fichier `.env`, valeurs séparées par des virgules) désigne les administrateurs principaux. Règles :

- chacun a **toutes** les permissions du site et des commandes Discord, **hors hiérarchie** (il peut modifier n'importe quel rôle) ;
- **être listé ne suffit pas** : le compte doit être **membre du serveur Discord** (vérifié à la connexion et à chaque requête) ; un
  administrateur qui quitte le serveur perd tout accès immédiatement, sans rien changer à la configuration ;
- la liste n'est **jamais modifiable depuis le site ni depuis Discord** (ni page, ni route, ni commande) : on change le fichier `.env`
  puis on redémarre le site et le bot (`docker compose up -d web bot`) ;
- chaque action reste **tracée au nom de son auteur** (journal d'audit : l'identifiant et le pseudo de l'administrateur concerné) ;
- l'ancienne variable `ADMIN_DISCORD_USER_ID` (un seul identifiant) fonctionne encore seule ; si les deux existent, **la liste fait foi**
  (pas d'union : retirer quelqu'un de la liste suffit à lui retirer ses droits) ;
- `npm run doctor` vérifie chaque identifiant (format, présence sur le serveur) sans jamais afficher de secret.

### Les règles de hiérarchie (protection contre l'élévation de privilèges)

Elles s'appliquent à **tout le monde sauf** l'administrateur principal :

1. **Position Discord.** Vous ne pouvez modifier que les rôles **strictement en dessous** de votre rôle le plus haut
   (position Discord). Un rôle de niveau **égal ou supérieur** apparaît avec un cadenas 🔒 en lecture seule. Le serveur
   relit les positions **en direct** à chaque modification, donc déplacer des rôles dans Discord prend effet tout de suite.
2. **Pas d'élévation.** Vous ne pouvez accorder ou retirer **que** des permissions que **vous détenez** vous-même.
3. **Pas d'auto-modification indirecte.** Une modification qui vous retirerait **votre propre** accès effectif est refusée
   (erreur `auto_modification_interdite`).
4. Chaque tentative bloquée est inscrite au **journal d'audit** (consultable, en lecture seule, non modifiable).
5. Deux modifications simultanées sont **sérialisées** : il n'y a pas de « dernière écriture qui écrase silencieusement ».

L'administrateur principal échappe à ces règles (c'est son rôle de secours) mais reste lié à sa présence sur le serveur.

### Phase 2 : nouvelles permissions et mise à jour d'une installation existante

Mise à jour : `git pull`, `npm install`, `npm run db:migrate:status` puis `npm run db:migrate:deploy` (migration **additive** :
vos données, rôles et permissions accordées sont conservés), relancer le site **et le bot** (le bot écrit désormais son signal de vie).

**Aucune des 10 nouvelles permissions n'est accordée automatiquement.** Tant que vous ne les avez pas cochées (*Administration →
Permissions*), seuls vous (administrateur principal) voyez les nouvelles pages. Suggestion : `members.view`, `announcements.view` et
`profile.update` pour les membres ; `members.details.view`, `announcements.create|update|archive`, `settings.view|manage` et
`bot.status.view` seulement pour l'encadrement (ce sont des permissions *sensibles* : revérifiées en direct auprès de Discord).
La page **Administration → Bot et synchronisation** affiche « inconnu » tant que le bot n'a jamais envoyé de signal, et « inconnu »
(jamais « connecté ») si ce signal date de plus de 90 secondes.

### Phase 3 : contributions, classement et modèles de permissions

Mise à jour : `git pull`, `npm install`, `npm run db:migrate:status` puis `npm run db:migrate:deploy` (migration **additive**, vos données sont conservées), relancer le site **et le bot**.

**Rien n'est accordé automatiquement**, et rien n'est créé sur Discord : les 5 permissions `contributions.*` n'existent que pour les rôles auxquels *vous* les donnez.
Le plus simple : *Administration → Permissions → Modèles de permissions*, choisir un modèle (**Membre** = consultation seule ; **Capitaine** = Membre + enregistrer/corriger ; **Fondateur** = tout),
puis l'appliquer à un rôle Discord **existant** (mode *ajout* : conserve les droits actuels ; mode *remplacement* : le rôle prend exactement ceux du modèle). Modifier un modèle ne change aucun rôle déjà configuré.
Règles : un capitaine ne peut enregistrer/corriger que pour un membre dont le rôle le plus haut est **strictement inférieur** au sien (jamais pour lui-même ni un pair : c'est le fondateur qui le fait) ;
les rôles sont relus **en direct** sur Discord. Les dons sont des montants **entiers** en monnaie virtuelle, saisis à la main ; ils ne se suppriment jamais (correction ou annulation avec motif).
Si vous utilisez Docker et le rôle restreint `robrun_app`, la migration lui donne seulement SELECT/INSERT/UPDATE sur les contributions (jamais DELETE) ; rien d'autre à faire.

**Complément « comptabilité » (argent rapporté / argent dépensé, ratio de rentabilité)** : même procédure de mise à jour (une migration additive de plus : les dons existants deviennent de l'« argent rapporté »).
Pour les rôles Discord **Capitaine** (`1571924444367028272`) et **Officier** (`1571926147065847938`) du clan : en tant que fondateur, *Administration → Permissions → Gestion financière : Capitaine et Officier*.
Le panneau vérifie **en direct** que ces deux rôles existent sur le serveur configuré (sinon : « Absent du serveur configuré », rien n'est appliqué), puis **Appliquer les permissions financières** leur ajoute exactement les mêmes droits
(aucune permission d'administration). Rien ne se fait tout seul. Après l'application, un membre de ces rôles qui avait été refusé doit **se reconnecter**.
Les pages *Classement de rentabilité* et *Finances du clan* sont en lecture seule pour tous les membres autorisés ; le bilan net n'est **pas** le solde réel de la caisse du clan.

## 10 bis. Les commandes Discord (phase 4)

Le bot enregistre **tout seul**, au démarrage puis dès qu'un réglage change, onze commandes (huit de la phase 4, trois de la phase 5) sur **le serveur configuré**
(`DISCORD_GUILD_ID`) — jamais ailleurs, jamais en message privé :

| Commande | Rôle | Droit du site exigé |
| --- | --- | --- |
| `/profil [joueur]` | profil financier (rapporté, dépensé, bénéfice net, ratio, rangs) | `contributions.view` (+ rangs : `contributions.leaderboard.view`) |
| `/classement [tri] [periode] [page]` | classement de rentabilité (ou net, rapporté, dépensé, transactions) | `contributions.leaderboard.view` |
| `/finances [periode]` | bilan financier du clan | `contributions.view` (+ classements : `contributions.leaderboard.view`) |
| `/historique joueur [type] [page]` | transactions détaillées (auteur, commentaire, annulations) | `contributions.history.view` |
| `/rapporte joueur montant [commentaire]` | enregistre de l'argent **rapporté** (avec confirmation) | `contributions.create` |
| `/depense joueur montant [commentaire]` | enregistre de l'argent **dépensé** (avec confirmation) | `contributions.create` |
| `/site` | lien du site | être membre du serveur |
| `/aide` | commandes accessibles avec vos droits | être membre du serveur |
| `/banque [periode]` | solde **calculé** de la caisse du clan, recettes, dépenses, répartition (phase 5) | `treasury.view` |
| `/recette montant categorie [commentaire]` | enregistre une **recette collective** (avec confirmation, phase 5) | `treasury.create` |
| `/decaissement montant categorie [commentaire]` | enregistre une **dépense collective** (avec confirmation, phase 5) | `treasury.create` |

**Mêmes droits que le site, vérifiés à chaque utilisation.** Une commande ne donne jamais plus que le site : les droits viennent
des rôles Discord **actuels** (Capitaine et Officier : tout ; Recrue : lecture seule — `/profil`, `/classement`, `/finances` ;
Capitaine + Recrue : droits du Capitaine). Les droits sensibles sont revérifiés auprès de Discord (10 s au plus, **en direct** pour
une écriture) ; si Discord est injoignable, la commande est refusée. La hiérarchie (rang strictement inférieur, jamais soi-même,
administrateur principal hors hiérarchie) et le journal d'audit sont ceux du site (les actions Discord portent `via: discord`).

**Réponses privées.** Toute réponse (données financières, erreurs, confirmations) n'est visible que de l'utilisateur. Une
réponse ne peut être **publiée** dans le salon que pour `/profil`, `/classement`, `/finances`, `/banque` et `/site`, **uniquement** si un
administrateur l'a autorisé (page *Configuration du site* → *Commandes Discord* → « Publication autorisée ») **et** que
l'utilisateur ajoute `publier: oui`. L'historique, les écritures et l'aide ne sont jamais publics.

**Écritures.** `/rapporte`, `/depense`, `/recette` et `/decaissement` affichent d'abord un récapitulatif avec **Confirmer / Annuler** : rien n'est enregistré
avant le clic. La confirmation expire après 2 minutes et revérifie tout (droits, commande active, hiérarchie en direct, membre
présent). Un double clic, un rejeu ou deux boutons n'enregistrent **qu'une seule** transaction.

**Configuration depuis le site** (*Configuration du site* → *Commandes Discord*, droits `admin.access` + `settings.view`, et
`settings.manage` pour modifier) : activer ou désactiver chaque commande (une commande désactivée est retirée du serveur et
refusée si elle est invoquée), autoriser la publication, voir l'état de l'enregistrement, **Réinstaller les commandes**
(le bot les réenregistre en moins d'une minute). Chaque modification est auditée.

**Banque du clan (phase 5).** `/banque`, `/recette` et `/decaissement` appellent les **mêmes services** que la page *Banque du clan*
du site : le solde affiché est **calculé** par le site (montant déclaré à l'initialisation + opérations saisies depuis cette
date) ; ni le site ni le bot ne lisent le jeu. Tant que le fondateur n'a pas **initialisé la caisse** (page *Banque du clan*),
`/banque` n'affiche aucun solde et `/recette` / `/decaissement` sont refusées. Le champ `categorie` propose les catégories actives
(saisie assistée) ; le nom exact est aussi accepté. Ces trois commandes ne sont **pas** accordées d'office : voir la section
« Droits de trésorerie » ci-dessous.

### Droits de trésorerie (phase 5)

Cinq permissions **indépendantes** : `treasury.view` (solde et statistiques), `treasury.history.view` (historique chronologique),
`treasury.create` (recettes et dépenses collectives), `treasury.correct` (corriger/annuler ; exige aussi `treasury.history.view`),
`treasury.reconcile` (initialiser la caisse, rapprocher avec le jeu, gérer les catégories : l'autorité du fondateur).
**Rien n'est accordé automatiquement.** Après une mise à jour, ouvrez *Administration → Permissions* → panneau **Droits de
trésorerie** : il affiche ce qui manque, puis — **après votre confirmation explicite** — ajoute `view`, `history.view`, `create`
et `correct` aux rôles **Capitaine** et **Officier**, et complète le modèle **Fondateur** avec les cinq. Le rôle **Recrue** n'est
jamais élargi (elle garde la lecture seule des finances des joueurs, sans accès à la banque). Les administrateurs principaux
(`ADMIN_DISCORD_USER_IDS`) ont toutes les permissions. **Premier usage :** le fondateur ouvre la page *Banque du clan*,
saisit le montant **réellement disponible en jeu** à une date précise (il le lit lui-même) et confirme : les contributions et
opérations datées **avant** cette date ne sont jamais comptées une seconde fois.

### Paramètres Discord nécessaires (récapitulatif)

| Où | Réglage | Valeur |
| --- | --- | --- |
| Portail > Bot > Privileged Gateway Intents | Server Members Intent | **activé** (déjà exigé par la synchronisation des rôles) |
| Portail > Bot > Privileged Gateway Intents | Presence / Message Content | désactivés (aucun intent supplémentaire pour les commandes) |
| Lien d'invitation | scopes | `bot` + `applications.commands` |
| Lien d'invitation | permissions | `0` — **ne jamais donner « Administrateur »** ni aucune autre permission |
| `.env` du bot | `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` | déjà requis |
| `.env` du bot | `ADMIN_DISCORD_USER_IDS` | administrateurs principaux (même valeur que le site ; sans elle, personne n'est exempté de la hiérarchie) |
| `.env` du bot | `DISCORD_REDIRECT_URI` ou `SITE_URL` | pour le lien de `/site` (origine déduite de l'URI de redirection ; `SITE_URL` la remplace) |

Aucun rôle n'est créé ni modifié par les commandes, et aucune permission n'est accordée automatiquement. Les canaux où les
commandes apparaissent se règlent dans Discord (*Paramètres du serveur → Intégrations → ROB RUN*), pas dans l'application.

**Mise à jour d'une installation existante :** appliquer la migration (`npm run db:migrate:deploy`, ou `docker compose run --rm
migrate`), ajouter `ADMIN_DISCORD_USER_IDS` (et au besoin `SITE_URL`) au bot, **ré-inviter le bot avec le lien du §5.4** (une
seule fois : il ajoute `applications.commands`), puis redémarrer le bot. Vérification : `npm run doctor` (ligne
« Commandes Discord ») ou la page *Configuration du site*.

> **Honnêteté sur les tests :** le comportement des commandes est vérifié par des tests automatiques avec un faux Discord et
> de fausses interactions (voir `docs/RAPPORT-PHASE-4.md`). Il n'a **pas** été vérifié avec un vrai serveur Discord : faites la
> recette du §9 du rapport sur votre serveur avant de vous y fier.

## 11. Tests manuels de révocation (à faire absolument)

Ces tests valident **avec un vrai Discord** ce que les tests automatiques ne font que simuler. Il vous faut **un second
compte Discord** (le vôtre secondaire, ou un ami), membre du serveur et sans rôle d'abord. Notez-le : « le compte B ».
Gardez deux navigateurs (ou une fenêtre privée) : A = vous (admin), B = compte de test. Gardez la page **Journal d'audit**
ouverte côté A.

Délais de référence : **bot lancé** → effet quasi immédiat (quelques secondes) ; **bot arrêté** → au plus **60 s**
(pages ordinaires) ou **10 s** (administration). Chronométrez, et rechargez la page B.

| # | Action (sur Discord, côté A) | Résultat attendu côté site | Délai max |
|---|---|---|---|
| 1 | Compte B sans aucun rôle : B se connecte | Refus **« Aucun accès accordé »** | immédiat |
| 2 | Donnez le rôle `ROB Membre` à B ; B se reconnecte | B entre : tableau de bord et profil visibles, **aucun** lien « Administration » | immédiat |
| 3 | Pendant que B est connecté, **retirez** `ROB Membre` à B (sans le déconnecter) ; B recharge la page | Accès **perdu** : page « Aucun accès accordé » / « Permission insuffisante » | bot lancé : quelques secondes ; sinon **≤ 60 s** |
| 4 | Redonnez `ROB Membre` + `ROB Gestionnaire` à B ; B ouvre **Administration → Permissions** | B voit la page ; `ROB Admin` y apparaît en 🔒 lecture seule (au-dessus de lui) | immédiat |
| 5 | B tente de cocher une permission sur `ROB Gestionnaire` (son propre rôle) | Refusé : « rôle égal ou supérieur » (`hierarchie_interdite`) ; une ligne apparaît dans le journal d'audit côté A | immédiat |
| 6 | B tente d'accorder `audit.view` à `ROB Membre` (B ne la détient pas) | Refusé : `elevation_interdite` | immédiat |
| 7 | B tente de **décocher** `permissions.manage` sur `ROB Membre` (rôle en dessous) : autorisé en soi. Puis retirer à B-même son seul accès | Refusé si cela lui retire à lui-même un droit : `auto_modification_interdite` | immédiat |
| 8 | Côté A, retirez `ROB Gestionnaire` à B alors qu'il a la page Permissions ouverte ; B clique **Enregistrer** | Refusé (accès perdu / « vérification » en direct) ; **l'enregistrement n'a pas lieu** | immédiat (vérification en direct) |
| 9 | **Exclure** B du serveur (clic droit → Expulser) ; B recharge | B est **déconnecté** et ne peut plus entrer (« Réservé aux membres ») | bot lancé : secondes ; sinon ≤ 60 s |
| 10 | B **quitte** le serveur de lui-même puis tente de se reconnecter | Même résultat que 9 | idem |
| 11 | **Arrêtez le bot** (`Ctrl+C`), retirez un rôle à B, attendez 70 s, B recharge | Accès perdu (rôles revérifiés en direct) | ≤ 60 s |
| 12 | **Simulez une panne Discord** : mettez un faux jeton dans `.env` (sauvegardez l'original !), relancez le site, B (avec cache périmé) recharge | Page **« Vérification impossible »** ; **aucun accès accordé par défaut** (échec fermé) | immédiat |
| 13 | Dans Discord, **déplacez** `ROB Gestionnaire` au-dessus de `ROB Admin` ; B recharge **Permissions** | Le cadenas 🔒 suit la nouvelle position (le serveur relit en direct) | immédiat |

Après les tests : **remettez le vrai jeton** (test 12), relancez le site, et `npm run doctor` doit être sans ✘.
Dans le **Journal d'audit**, vous devez voir : les connexions et refus, les blocages (`hierarchy_blocked`,
`escalation_blocked`, `self_modification_blocked`) et les changements de permissions réussis.

**Que faire si un test ne donne pas le résultat attendu ?** Ne laissez pas le site en l'état dans un usage réel. Notez le
numéro du test, copiez la sortie de `npm run doctor` et les lignes d'erreur du terminal du site/bot (**sans secret** ; relisez
avant de partager), et signalez-le à l'équipe de développement. Un échec aux tests 3, 9, 10 ou 11 est un problème de
sécurité à traiter avant toute mise en service.

## 12. Mise en production avec Docker

Le dépôt fournit `docker-compose.yml` (PostgreSQL + migrations + site + bot). **Ces images n'ont pas été construites par les
développeurs** (pas de démon Docker dans leur environnement) : faites un premier lancement en surveillant les journaux.

1. Dans `.env` : `DISCORD_REDIRECT_URI=https://votre-domaine/api/auth/callback` (HTTPS **obligatoire** en production) ; et
   ajoutez **la même adresse** dans le portail Discord (§5.2). `POSTGRES_PASSWORD` et `POSTGRES_APP_PASSWORD` : deux valeurs
   **différentes**, longues et aléatoires. `DATABASE_URL` n'est pas utilisée par Compose (il la reconstruit).
2. Placez un **reverse proxy HTTPS** (Caddy, nginx, Traefik…) devant `127.0.0.1:3000`, par exemple avec Caddy :
   `rob.example.org { reverse_proxy 127.0.0.1:3000 }`. Il doit ajouter l'IP du client à `X-Forwarded-For` ;
   gardez alors `TRUST_PROXY=true` (par défaut dans Compose).
3. **Installation neuve** (aucun volume PostgreSQL existant) : `docker compose up -d --build`, puis `docker compose logs -f`.
   Le rôle restreint est créé automatiquement.
4. **Installation existante** (le volume PostgreSQL existe déjà, par exemple créé avant l'ajout du rôle `robrun_app`) :
   le rôle restreint n'existe pas encore et le site/bot ne pourraient pas se connecter. Procédure **idempotente et non
   destructive** (aucune donnée, table ni autre rôle n'est modifié ; vous pouvez la rejouer sans risque), à lancer depuis
   votre terminal, dans le dossier `robrun`, avec `POSTGRES_APP_PASSWORD` renseigné dans `.env` :

   ```bash
   docker compose up -d postgres        # recrée le conteneur si sa configuration a changé ; le volume (vos données) est conservé
   docker compose run --rm migrate      # applique les migrations en attente
   docker compose exec -T postgres sh /docker-entrypoint-initdb.d/01-app-role.sh
   docker compose up -d --build         # démarre le site et le bot avec le rôle restreint
   ```

   La 3ᵉ commande doit afficher : `Rôle PostgreSQL restreint configuré : robrun_app (base robrun). Aucune donnée modifiée.`
   Elle crée le rôle s'il manque, (ré)applique son mot de passe (celui de `POSTGRES_APP_PASSWORD`) et ses droits :
   lecture/écriture des données, **ajout seul** au journal d'audit, aucun accès à l'historique des migrations, aucune
   création/suppression/modification de table. Après un **changement** de `POSTGRES_APP_PASSWORD`, rejouez simplement cette
   commande puis `docker compose up -d`. Ne tapez jamais ce mot de passe dans une conversation ; la commande le lit dans
   l'environnement du conteneur, il n'apparaît dans aucun argument.
5. Vérifiez : `npm run doctor -- --site=https://votre-domaine` (depuis une machine qui a le `.env`), puis refaites les
   tests du §11 **sur le vrai domaine**.
6. Sauvegarde : `docker compose exec postgres pg_dump -U robrun robrun > sauvegarde.sql` (le fichier contient des données
   personnelles : protégez-le).

## 13. Que faire si un secret a fuité ?

Régénérez-le **aussitôt**, puis mettez à jour `.env` et relancez :

| Secret | Où le régénérer | Conséquence |
|---|---|---|
| Jeton du bot | Portail → Bot → **Reset Token** | l'ancien jeton cesse de fonctionner |
| Secret client | Portail → OAuth2 → **Reset Secret** | idem |
| `SESSION_SECRET` | `openssl rand -base64 48` | **déconnecte tout le monde** (voulu) |
| Mots de passe base | changer dans `.env` **et** dans PostgreSQL (`ALTER ROLE … PASSWORD …`) | |

Si un `.env` a été commité par erreur, considérez **tous** ses secrets comme compromis : régénérez-les tous.

## 14. Dépannage

| Symptôme | Cause probable | Correction |
|---|---|---|
| `Configuration invalide : …` au démarrage | variable manquante ou mal formée (le message nomme la variable, **jamais** sa valeur) | corrigez `.env`, relancez `npm run doctor` |
| Discord : « redirect_uri invalide » | `DISCORD_REDIRECT_URI` ≠ celle du portail | §5.2 point 3 : identique au caractère près |
| Boucle de connexion / retour à la page de connexion | `localhost` vs `127.0.0.1` : ouvrez le site avec **la même** adresse que dans `DISCORD_REDIRECT_URI` | utilisez `http://localhost:3000` |
| Le bot s'arrête : « Used disallowed intents » | *Server Members Intent* désactivé | §5.3 |
| « Trop de tentatives » | limitation de débit (protection) | patientez 1 minute |
| « Vérification impossible » | Discord injoignable ou jeton bot invalide : par sécurité on refuse | `npm run doctor` |
| `npm run doctor` : « le site ne répond pas » | site non lancé, ou autre port | §8, ou `--site=…` |
| Après `docker compose down -v` tout a disparu | `-v` supprime le volume (les données) | restaurez la sauvegarde |

Pour le fonctionnement interne et les conventions : `CLAUDE.md`. Pour l'état de validation et les limites connues :
`docs/RAPPORT-PHASE-1.1.md`.
