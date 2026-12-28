# Analyser VOTRE serveur Discord en lecture seule (avant toute installation)

Cette analyse est lancée **par vous**, sur votre ordinateur. Elle **ne crée, ne modifie, ne supprime et n'envoie rien** : seules les lectures « liste des rôles », « liste des salons », « membre bot » et « infos du serveur » sont possibles (un proxy refuse tout autre appel, vérifié par le test `phase1377h-readonly`). Elle n'utilise **aucune base de données**.

## Ce qu'il vous faut
- Node 22 et le dépôt installé (`npm install`).
- Le bot invité sur le serveur (il doit pouvoir lire les rôles et salons ; aucun droit d'écriture n'est utilisé).
- Deux valeurs que **vous** saisissez dans votre terminal (jamais dans un fichier du dépôt, jamais envoyées à qui que ce soit d'autre que Discord) : le jeton du bot et l'identifiant du serveur.

## Windows (PowerShell), depuis le dossier `robrun`
```powershell
$env:DISCORD_BOT_TOKEN = Read-Host "Jeton du bot"        # saisie à l'écran, non enregistrée
$env:DISCORD_GUILD_ID  = "<identifiant du serveur>"
npm run autopilot:analyse -- --mode=BALANCED --sortie=analyse-serveur.md
Remove-Item Env:DISCORD_BOT_TOKEN                          # efface le jeton de la session
```
Modes : `ESSENTIAL`, `BALANCED` (recommandé), `COMPLETE`. Option `--json` pour une sortie détaillée.

## Lire le rapport
Le fichier liste : salons existants réutilisés, salons et catégories qui **seraient** créés, automatisations par salon, fréquence et volume quotidien estimé, avertissements de spam, choix ignorés. **Rien de cela n'est appliqué.**

## Limites (honnêtes)
- Sans base de données, les rôles qui verraient chaque salon réservé et les automatisations déjà configurées sont inconnus : l'installation réelle (depuis `/admin/autopilot`) affinera le plan.
- Jamais testé contre un vrai Discord par l'agent : à vous de le lancer.
- L'installation réelle reste une décision séparée : interrupteur d'écriture du SERVER MANAGER fermé par défaut, sauvegarde préalable, confirmation, plan recalculé en direct.
