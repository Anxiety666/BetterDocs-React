# Guide de configuration — DISCORD CONTROL CENTER

Page : `/admin/discord` (menu Administration). Le module est **désactivé par défaut** et réservé aux administrateurs principaux tant que vous n'accordez pas les permissions `discord.*` à un rôle.

> Rien de ce guide n'a été exécuté contre un vrai serveur Discord (consigne de la phase 13.7.3). Faites la première vérification sur un **serveur de test** (voir `docs/RECETTE-SERVEUR-DISCORD-TEST.md`).

## 1. Pré-requis côté Discord (portail développeur)
1. **Bot existant d'El Zobbot** : aucun nouveau bot, aucun jeton utilisateur, aucun self-bot.
2. **Gateway Intents** (portail → Bot → *Privileged Gateway Intents*) :
   - `Server Members Intent` : déjà requis par le site (synchronisation des rôles).
   - **`Message Content Intent`** : à activer **si vous voulez lire le texte des messages des membres**. Sans lui, Discord renvoie un contenu vide pour les messages qui ne mentionnent pas le bot : le centre affiche alors le bandeau « Intent Message Content absent » et le texte apparaît vide. Au-delà de 100 serveurs, cet intent exige une vérification par Discord (non concerné pour un serveur de clan).
   - Le centre lit par **API REST** (pas par Gateway) : le bot n'a pas besoin d'ajouter l'intent `GuildMessages` à sa connexion.
3. **Permissions du bot sur le serveur** (rôle du bot, **sans Administrateur**) — au minimum, salon par salon :
   | Permission Discord | Pour quoi |
   | --- | --- |
   | Voir le salon (*View Channel*) | lister et lire |
   | Lire l'historique (*Read Message History*) | historique |
   | Envoyer des messages / dans les fils (*Send Messages*, *…in Threads*) | publier |
   | Intégrer des liens (*Embed Links*) | embeds |
   | Joindre des fichiers (*Attach Files*) | pièces jointes |
   | Utiliser des emojis externes (*Use External Emojis*) | emojis personnalisés d'autres serveurs |
   | Mentionner @everyone, @here et tous les rôles (*Mention Everyone*) | **optionnelle** : sans elle, les mentions collectives sont refusées |
   Ne donnez **jamais** `Administrator` au bot : le centre n'en a pas besoin, et ne l'accorde pas automatiquement. Les salons privés et fils privés restent invisibles tant que le bot n'y a pas accès : c'est voulu.
4. Aucun lien d'invitation n'est généré par le centre.

## 2. Configuration côté site
1. Variables d'environnement existantes : `DISCORD_BOT_TOKEN` (service **web** uniquement ; jamais côté navigateur), `DISCORD_GUILD_ID`. Aucune variable nouvelle.
2. Accorder les permissions (`/admin/permissions`, jamais automatique) : `discord.channels.view`, `discord.messages.read`, `discord.messages.send`, `discord.messages.edit_own`, `discord.messages.delete_own`, `discord.attachments.send`, `discord.audit.view`, `discord.settings.manage`. Toutes sont **sensibles** (vérification de rôle en direct, aucune délégation à un rôle inférieur).
3. Onglet **Réglages** (`discord.settings.manage`) : activer « Lecture » puis, séparément, « Envoi » ; lister les **salons exclus** (jamais lus ni écrits, même pour un administrateur principal).
4. CSP : `img-src` autorise déjà `cdn.discordapp.com` et `media.discordapp.net` (avatars, pièces jointes).

## 3. Utilisation
- **Lire** : choisir un salon ; « Charger plus ancien » pour remonter ; le fil se met à jour tout seul tant que l'onglet est visible (6 s ; messages modifiés ou supprimés vérifiés toutes les 30 s). Pastille de nouveaux messages si vous avez remonté.
- **Publier** : saisir le texte (≤ 2000 caractères), choisir emojis, ajouter un embed ou des fichiers, **Prévisualiser**, puis « Envoyer comme El Zobbot ». Le message apparaît sur Discord sous le nom et l'avatar du bot ; le journal du site attribue l'envoi à **votre** compte.
- **Mention collective** (@everyone, @here, rôle) : case « Mentions » + recopier la phrase `CONFIRMER MENTION COLLECTIVE`. Sans cela le serveur refuse l'envoi.
- **Répondre** : bouton « Répondre » sur un message (réponse citée, sans mention du destinataire).
- **Modifier / Supprimer** : uniquement les messages du bot envoyés depuis le centre.
- **Brouillons / modèles** : onglet dédié ; ils contiennent uniquement ce que vous avez rédigé.

## 4. Limites de débit et erreurs
Discord applique des limites par route et globales (HTTP 429, en-tête `Retry-After`). Le client du site les respecte (file et attente bornées) ; si Discord reste saturé, le centre répond 503 « réessayez » et l'envoi est marqué **en erreur** (aucun envoi en double : relancer réutilise la même clé). Erreurs gérées : déconnexion/reconnexion (bandeau « hors ligne »), permission perdue (403 → message explicite, salon retiré de la liste), salon supprimé (404), Message Content Intent absent.

## 5. Conservation des données (à communiquer aux membres)
| Donnée | Conservée ? | Détail |
| --- | --- | --- |
| Messages lus | **Non** | lus à la demande, jamais écrits en base ni en cache serveur |
| Journal d'administration | Oui | administrateur, salon, identifiant de message, action, date, résultat ; **jamais le contenu** ; durée du journal d'audit |
| Brouillons / modèles | Oui, jusqu'à suppression | texte de l'administrateur |
| Messages envoyés par le bot | Sur Discord | supprimables depuis le centre |

La politique de confidentialité (`/confidentialite`) mentionne la fonction. Prévenez aussi vos membres dans un salon d'annonces.

## 6. Dépannage
| Symptôme | Cause probable | Action |
| --- | --- | --- |
| Messages au texte vide | Message Content Intent désactivé | l'activer dans le portail développeur |
| Salon absent de la liste | le bot ne le voit pas, vous n'y avez pas accès ou il est exclu | droits du bot sur le salon, rôle de l'administrateur, réglages |
| « Mention collective refusée » | le bot n'a pas *Mention Everyone* ou la confirmation manque | accorder la permission au bot, recopier la phrase |
| 503 répété | limite de débit ou panne Discord | patienter ; voir `/admin/sante` |
| Image d'avatar absente | CDN bloqué par un pare-feu | autoriser `cdn.discordapp.com` |

## 7. Temps réel (phase 13.7.4)

**Principe** : le bot (seul à tenir la connexion Gateway) écoute les messages, modifications, suppressions et réactions du serveur et écrit,
dans la table `DiscordCenterEvent`, de simples **notifications** (type, salon, identifiant de message : jamais le texte, l'auteur ni les
pièces jointes). Le site les diffuse en SSE (`GET /api/admin/discord/stream`) ; chaque notification est autorisée **salon par salon** pour
chaque administrateur (droits Discord effectifs recalculés, salons exclus, lecture désactivée) ; le navigateur recharge ensuite le contenu par
les routes habituelles, qui revérifient tous les droits. Aucune conversation n'est conservée : événements ordinaires effacés après 15 minutes,
signaux de vie 5 minutes, mentions d'El Zobbot 7 jours (identifiants seulement).

**Activation** (désactivée par défaut) :
1. Portail développeur → Bot → intents : activer « Server Members » (déjà requis). Les intents « Guild Messages » et « Guild Message
   Reactions » ne sont **pas privilégiés** (rien à cocher). « Message Content » reste facultatif (texte des messages des membres).
2. Définir `DISCORD_CENTER_GATEWAY=on` sur le service **bot**, puis le redémarrer. Le rôle PostgreSQL du bot reçoit les droits nécessaires par la
   migrations `20270520090000_phase1374_center_realtime` puis `20270520110000_phase1374_center_realtime_grants` (insertion/suppression dans `DiscordCenterEvent` pour le rôle applicatif ET pour `robrun_bot`, lecture des colonnes utiles des réglages). Le bot tourne avec `DATABASE_URL` (rôle applicatif) : `robrun_bot` reste facultatif.
3. Le site indique « Temps réel » dès qu'un signal de vie du bot date de moins de 90 secondes ; sinon il affiche « Interrogation 6 s ».

**Reprise** : flux de 4 minutes puis reconnexion automatique avec `Last-Event-ID` ; événements manquants ou purgés → événement `resync` (rechargement
complet). Au démarrage et à la reprise de la passerelle, le bot émet lui-même un `RESYNC`. **Repli** : si le flux est refusé, coupé ou si le bot ne
répond plus, l'interface reprend l'interrogation (6 s / 30 s) sans perte de fonction. Plafond : 3 flux par administrateur.

**Confort** : salons favoris (★), pastille de non-lu par administrateur (comparaison du dernier message du salon à son repère de lecture), boîte de
mentions d'El Zobbot, sélecteur rapide (Alt+K), Alt+↑/↓ pour changer de salon, Alt+I pour les mentions.

## 8. Phase 13.7.4 — permissions, atelier de communication, modération

### 8.1 Les 11 permissions ajoutées (toutes sensibles, jamais accordées automatiquement)
| Permission | Action |
| --- | --- |
| `discord.messages.react` | réagir (réaction **du bot**) |
| `discord.messages.pin` | épingler / désépingler |
| `discord.polls.create` | créer un sondage Discord natif |
| `discord.schedule.manage` | programmer, consulter et annuler des annonces |
| `discord.moderation.view` | ouvrir le centre de modération, signalements, historique |
| `discord.moderation.warn` | avertissement interne (aucune action Discord) |
| `discord.moderation.delete_message` | supprimer un message d'un membre |
| `discord.moderation.timeout` | exclusion temporaire (timeout) |
| `discord.moderation.kick` / `discord.moderation.ban` | expulsion / bannissement (phrase de confirmation renforcée) |
| `discord.moderation.manage` | motifs, traitement des signalements |
Aucun droit n'est accordé aux administrateurs existants ni au bot par migration ou par code. Seuls les administrateurs principaux (liste d'environnement) détiennent tout le catalogue, comme pour toutes les permissions.

### 8.2 Droits Discord exigés EN PLUS (acteur ET bot)
Réaction : *Ajouter des réactions* · Épingle : *Épingler des messages* · Sondage : *Créer des sondages* · Mention collective : *Mentionner @everyone, @here et tous les rôles* ·
Pièces jointes : *Joindre des fichiers* · Liens/embeds : *Intégrer des liens* · Timeout : *Exclure temporairement des membres* · Expulsion : *Expulser des membres* ·
Bannissement : *Bannir des membres* · Journal d'audit : *Voir le journal d'audit* · Suppression d'un message : *Gérer les messages*.
Le bot ne fait **jamais** pour un administrateur ce que celui-ci n'aurait pas le droit de faire lui-même sur Discord.

### 8.3 Annonces programmées (SMART AUTOMATION)
Pas de second moteur : une annonce programmée est une exécution de la file d'automatisation (`center_announcement`, `runKey = center_announcement:<id>`). États :
SCHEDULED → PUBLISHING → PUBLISHED / CANCELLED / FAILED ; l'annulation avant publication est une mise à jour conditionnelle (aucune double publication, même en cas de course).
À l'heure dite le bot relit les droits **du bot**, le module et les salons exclus ; les droits de l'auteur ne sont pas relus (limite documentée dans `RAPPORT-SECURITE-13-7-4.md`).

### 8.4 Modération
- Page `/admin/moderation`. Chaque sanction : aperçu → confirmation → application, hiérarchie des rôles vérifiée pour l'acteur ET pour le bot, propriétaire/Administrateurs/soi-même/bot refusés,
  motif obligatoire (5–300 caractères), plafonds (10 sanctions et 3 bannissements / 10 min / administrateur), clé d'idempotence, attribution à l'administrateur dans le journal d'audit Discord (`Site — <nom> : <motif>`).
- **Signalements** : Discord n'offre **aucune API de signalement aux bots** ; les signalements sont donc créés *dans le site* par les administrateurs. Ceci n'est pas un accès aux signalements Discord des membres.
- Historique des sanctions en ajout seul (déclencheur PostgreSQL) ; le bot n'a aucun droit sur les tables de modération.

### 8.5 À savoir
Rien de ceci n'a été testé avec un vrai Discord (faux Discord uniquement). Faites une recette sur un serveur de TEST (`docs/RECETTE-SERVEUR-DISCORD-TEST.md`) avant tout usage réel.

