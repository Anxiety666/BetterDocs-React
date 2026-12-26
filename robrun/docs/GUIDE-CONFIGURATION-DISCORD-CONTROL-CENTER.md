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
