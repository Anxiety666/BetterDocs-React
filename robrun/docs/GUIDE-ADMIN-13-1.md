# Guide administrateur — nouveautés de la phase 13.1

## Centre de supervision (`/admin/sante`, menu « Supervision »)
Accessible aux comptes ayant l'accès à l'administration et le droit « état du bot ». **Lecture seule.**
- En haut : un message global (« Tout fonctionne normalement » / « Quelques points demandent votre attention » / « Une intervention est nécessaire »).
- « À traiter » : chaque problème avec **ce qui se passe** et **Que faire**.
- « Détail » : site, base PostgreSQL, connexions, bot, synchronisation, automatisations, tâches en attente, services externes, sauvegarde, version.
- « Erreurs récentes » (messages nettoyés), version du site et du bot, dernière sauvegarde et dernière vérification.
Un voyant « Inconnu » (gris) n'est pas une panne : l'information n'existe pas encore (bot jamais vu, aucun appel externe).

## Marque et identité (`/admin/configuration` → « Marque et identité (provisoire) »)
Modifiez les noms (plateforme, bot, assistant), le pied de page des messages, le slogan, la mascotte, la couleur secondaire et les liens https. Les messages publiés par le bot et les réponses du bot utilisent ces valeurs (au plus 60 s après l'enregistrement). Rien n'est renommé tant que vous ne le décidez pas. Détails : `docs/MARQUE-ET-IDENTITE.md`.

## Sauvegardes
Voir `docs/SAUVEGARDES-ET-RESTAURATION.md` : `npm run backup -- create`, `verify`, `restore` (base isolée vide uniquement), `prune`, et `npm run db:migrate:safe` avant toute migration.

## Changer de serveur Discord
Procédure préparée, non exécutée : `docs/CHANGEMENT-SERVEUR-DISCORD.md` et `npx tsx scripts/discord-migration-plan.ts --mapping=correspondances.json` (lecture seule).
