# Recette Discord réelle depuis votre PC Windows (13.7.6)

Objectif : savoir **si l'envoi fonctionne sur un vrai serveur Discord de TEST**. Rien n'est fait sur le serveur principal. Aucune action réelle n'est lancée par l'assistant : tout part de votre PC, avec vos confirmations.

## 0. Prérequis

Node.js 22 LTS, `git pull`, `npm install`, PostgreSQL de recette, serveur de test, seconde application « bot de test » **sans Administrateur**, fichier d'environnement de recette rempli au Bloc-notes (procédure : `docs/RECETTE-SERVEUR-DISCORD-TEST.md` §1–3 ; jamais dans un chat).

## 1. Diagnostic (lecture seule) — `recette.cmd` → **7**

Vérifie : identifiant du serveur, jeton (jamais affiché), serveur accessible, droits du bot, intents, signal du bot, tables, salons où l'envoi est possible et pourquoi les autres ne le sont pas. Pour chaque problème : *ce qui ne marche pas / pourquoi / comment corriger*. Code de sortie 2 s'il reste un blocage. **Rien n'est envoyé.** Équivalent : `node scripts/recette.mjs discord diagnostic`.

## 2. Démarrage — `recette.cmd` → **4** (site + bot, serveur de test)

Garde-fous : serveur ≠ `.env` principal, jeton ≠ principal, 4 derniers chiffres retapés, base dont le nom contient « test ». Ouvrez ensuite `http://localhost:3000`, connectez-vous (Discord réel), `/admin/discord/diagnostic`, puis `/admin/discord` → Réglages : activer lecture et envoi.

## 3. Message de test unique — `recette.cmd` → **8**

Demande l'identifiant d'un salon **de test**, exige les 4 chiffres du serveur et la phrase `ENVOYER TEST`, envoie UN message inoffensif sans mention et note son identifiant dans `recette-logs/messages-test.json`. Propose ensuite le nettoyage (supprime uniquement les messages envoyés par ce script).

## 4. Checklist interactive (dans le site, `/admin/discord`)

À cocher vous-même : (1) salons visibles ; (2) envoi simple ; (3) réponse ; (4) modification / suppression d'un message du bot ; (5) image ; (6) émoji du serveur ; (7) réaction ; (8) épingle ; (9) embed ; (10) sondage ; (11) mention de rôle (avec confirmation) ; (12) message programmé ; (13) brouillon conservé après un échec (retirez le droit du bot dans le salon, tentez, restaurez, renvoyez) ; (14) actualisation en direct (bot avec `DISCORD_CENTER_GATEWAY=on`) ; (15) modération sur un compte de test.

## 5. Quoi renvoyer en cas de problème

Le texte de la page de diagnostic (copier-coller : aucun secret), la ligne des journaux `recette-logs/site.log` / `bot.log` au moment de l'échec **après relecture**, et la capture de l'erreur.

## 6. Nettoyage

`recette.cmd` → 8 (nettoyage) ; supprimer à la main salons et rôles créés ; `recette.cmd` → 6 (tout arrêter) ; la base de recette est jetable.

**Limite assumée** : tant que cette recette n'a pas été faite sur votre serveur de test, la réparation n'est vérifiée que contre le faux Discord (strict sur 50013, 50035, 429…, mais ce n'est pas Discord).
