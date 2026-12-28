# Guide du diagnostic du centre Discord (13.7.6)

Page : **/admin/discord/diagnostic** (lien « Ouvrir le diagnostic » dans l'onglet Réglages du CONTROL CENTER, dans le message « Écriture indisponible » du compositeur et sous toute erreur de chargement). Accès : `admin.access` + `discord.channels.view` + `discord.settings.manage`. API : `GET /api/admin/discord/diagnostic` (rôle vérifié en direct, 12 requêtes/min).

**Lecture seule** : aucun message n'est envoyé, rien n'est modifié sur Discord ni en base. Aucun jeton ni secret n'est renvoyé au navigateur.

## Pourquoi « je ne peux pas envoyer de messages depuis mon site » : causes possibles

| Cause | Ce que montre l'interface | Correction |
| --- | --- | --- |
| Envoi désactivé dans les réglages du centre (**état par défaut**) | « Écriture indisponible : l'envoi est désactivé dans les réglages » | Réglages → activer lecture puis envoi (administrateur avec `discord.settings.manage`) |
| Vous n'avez pas `discord.messages.send` | « votre rôle n'a pas la permission du site… » | Accorder la permission au rôle (`/admin/permissions`) |
| Le bot n'a pas « Voir le salon » / « Envoyer des messages » dans CE salon (surcharge de salon ou de catégorie) | « le bot n'a pas… ici », Discord répond 50013 | Donner le droit au rôle du bot dans le salon |
| Vous n'avez pas le droit d'écrire dans ce salon **sur Discord** | « vous n'avez pas le droit d'écrire… » | Le site ne contourne jamais vos droits Discord |
| **Propriétaire du serveur sans rôle** (corrigé en 13.7.6) | Avant : aucun salon sélectionnable. Maintenant : tous les droits, comme sur Discord | — |
| Jeton du bot refusé / mauvais serveur | Diagnostic « Jeton du bot » ou « Serveur accessible » bloquant | Régénérer le jeton ; vérifier `DISCORD_GUILD_ID` |
| Fil archivé ou verrouillé | message dédié | Rouvrir le fil sur Discord |
| Migration manquante | « Base de données : tables attendues » | `npm run db:migrate:safe` |

## Cause trouvée par l'audit de 13.7.6

`computeChannelPermissions` ne connaissait pas le **propriétaire du serveur** (Discord lui accorde tout, sans rôle, et ignore les surcharges). Un propriétaire sans rôle (typiquement l'administrateur principal d'un serveur de test qu'il vient de créer) n'avait donc aucun droit calculé : pas de compositeur. Corrigé (`ownerId` dans `PermissionContext`, relu via `getGuildInfo`) ; test `phase1376-owner-permissions` (il échoue sans le correctif). **Rien ne prouve que ce soit votre cause** : lancez le diagnostic.

Autre défaut trouvé au navigateur : le centre envoyait une requête `PUT /prefs` à chaque interrogation (15 par parcours) ; désormais seulement pour un message plus récent.

## Erreurs Discord expliquées (quoi / pourquoi / comment)

`explainDiscordRefusal` (core, `discord-center/explain.ts`) couvre 401, 403, 404, 429, 5xx et les codes 50001, 50013, 160002, 10003, 10008, 50035, 50006, 40005/50045, 50046, 200000/200001/240000 (AutoMod), 50083/50024/50008, 30003, 20016/20028, 130000/40062. Le brouillon est **conservé** après un échec ; une nouvelle tentative réutilise la même clé d'idempotence pour les échecs réseau, 429 et 5xx (pas de doublon).

## Ce que le diagnostic ne peut pas prouver

Les intents réellement demandés par le processus du bot, la latence de la Gateway, et l'envoi réel (la preuve est un envoi de test sur **votre** serveur de test : voir `docs/RECETTE-WINDOWS-13-7-6.md`). Le faux Discord de la démonstration ne garantit rien sur le vrai.
