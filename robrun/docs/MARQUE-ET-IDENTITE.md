# Marque et identité (phase 13.1)

Les noms **EL ZOBIUM**, **El Zobbot** et **ZOBIUM INTELLIGENCE** sont **provisoires**. Cette phase prépare le changement d'identité **sans rien renommer** : les valeurs d'origine restent les valeurs par défaut.

## Ce qui est modifiable depuis l'administration (`/admin/configuration` → « Marque et identité »)

Permission `settings.manage` (lecture : `settings.view`), version optimiste, audit `settings.updated`.

| Paramètre | Effet |
| --- | --- |
| Nom de la plateforme | remplace « EL ZOBIUM » dans les messages du bot et l'étiquette de la page de connexion |
| Nom du bot | remplace « El Zobbot » dans les textes (le nom réel du bot se change dans le portail développeur Discord) |
| Nom de l'assistant | remplace « ZOBIUM INTELLIGENCE » |
| Pied de page des messages | remplace « EL ZOBIUM · argent virtuel du jeu » (le repère « Automatisation n° … » n'est jamais touché) |
| Slogan, nom de mascotte, couleur secondaire, liens communauté et aide (https seulement) | mémorisés pour les futurs visuels et messages |
| (déjà existant) nom d'affichage, couleur principale, logo, message d'accueil, présentation | thème du site |

Mécanisme : `packages/core/src/brand` (`rebrandText`, `rebrandMessageBody`, `rebrandPayload`). Il est appliqué à un point unique pour les messages publiés (`DiscordClient.createMessage` / `editMessage`) et aux réponses d'interaction du bot (`commands/discordjs.ts`). Le bot lit la marque en base avec un cache de 60 s (`createBrandCache`) et garde la dernière valeur connue si la base est injoignable. **Avec la marque d'origine, les messages sont strictement inchangés** (même objet, test dédié).

## Ce qui reste dans l'environnement (jamais dans l'administration)

`DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_GUILD_ID`, `ADMIN_DISCORD_USER_IDS`, `SESSION_SECRET`, `PRIVACY_ATTEST_KEY`, `DATABASE_URL`, `BOT_DATABASE_URL`, `BACKUP_ENCRYPTION_KEY`, `LEGAL_*`. Raison : ils donnent des droits ou des accès ; les rendre modifiables depuis le site permettrait une élévation de privilèges.

## Limites connues (volontaires)

- Les **pages légales** (`/confidentialite`, `/conditions-utilisation`) conservent les noms d'origine : un texte juridique se relit avant modification. À reprendre au moment du changement d'identité.
- Les **illustrations** et le logo par défaut ne changent pas (aucune refonte graphique en 13.1). Le logo se remplace déjà depuis l'administration.
- Le nom du jeu **ROB RUN** n'est pas une marque du projet : il n'est jamais remplacé.
- Les chaînes de commandes Discord (noms de commandes slash) ne changent pas.

## Procédure de changement d'identité (résumé)

1. Choisir les nouveaux noms ; les saisir dans `/admin/configuration`.
2. Remplacer le logo ; ajuster couleurs.
3. Renommer le bot et son avatar dans le portail développeur Discord.
4. Relire et adapter les pages légales ; relancer les captures et références visuelles.
5. Pour un nouveau serveur Discord : `docs/CHANGEMENT-SERVEUR-DISCORD.md`.
