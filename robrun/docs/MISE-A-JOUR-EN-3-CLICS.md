# Mettre à jour EL ZOBIUM sous Windows — en 3 clics

Vous n'avez **rien à copier, rien à éditer, aucune migration ni configuration à toucher**. Tout est fait par le script, avec une sauvegarde avant.

## Les 3 clics

1. **Double-cliquez sur `verifier-avant-mise-a-jour.cmd`** (dossier `robrun`).
   Il ne modifie rien : il dit seulement « tout est prêt » ou ce qui manque. Si une ligne est rouge, lisez-la : elle explique quoi faire.
2. **Double-cliquez sur `mettre-a-jour.cmd`.**
   Il sauvegarde d'abord (et s'arrête si la sauvegarde est impossible), récupère la dernière version validée, applique les mises à jour de la base (seulement ajouter, jamais effacer), puis relance le site et le bot dans deux fenêtres.
3. **Ouvrez le site** : `/admin/sante` doit afficher la même version pour le site et le bot. Si tout est vert, c'est fini.

## Si quelque chose ne va pas

- **Double-cliquez sur `revenir-version.cmd`** : il remet la version précédente. Vos données ne sont pas touchées. Si le script répond « INCOMPATIBLE », ne forcez pas : gardez la version actuelle et envoyez le rapport créé par `npm run diagnostic` (il masque les secrets).
- Ne cliquez jamais sur « Forcer » sans avoir lu l'avertissement : il demande de recopier une phrase exacte et fait une nouvelle sauvegarde.

## À savoir

- Le script ne jette aucun de vos fichiers et n'affiche jamais votre configuration.
- Il n'arrête que les programmes qu'il a lancés depuis ce dossier.
- Après une mise à jour, **redémarrez aussi le bot** (le script le fait) : la page Santé le confirme.
- Sur Railway, il n'y a rien à faire sur votre ordinateur : le déploiement suit la branche (`docs/GUIDE-RAILWAY.md`).

## Honnêteté

Ces scripts n'ont jamais été exécutés sur un vrai Windows par l'agent de développement (pas de PowerShell dans son environnement) ; ils sont couverts par des tests de texte et la procédure est faite pour échouer **sans rien casser**. Votre premier passage de `verifier-avant-mise-a-jour.cmd` est donc la vraie validation.
