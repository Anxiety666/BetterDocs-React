# Mettre à jour votre installation actuelle sans perte de données

Principe : **les migrations de 13.7.6 / 13.7.7 sont additives** (nouvelles tables `Autopilot*`, nouveaux rôles PostgreSQL, fonction `robrun_autopilot_autofix`) ; aucune table existante n'est supprimée ni vidée. Une migration déjà appliquée n'est jamais modifiée.

## Avant
1. `npm run backup` (chiffré, empreinte, historique) ; vérifiez qu'il apparaît dans l'historique (`docs/SAUVEGARDES-ET-RESTAURATION.md`). Ne restaurez **jamais** sur la base de production pour « tester ».
2. Notez la version actuelle : `git rev-parse --short HEAD` et `npm run db:migrate:status`.
3. Aucune configuration à saisir : les variables d'environnement existantes suffisent. SMART AUTOPILOT n'ajoute pas de secret. Facultatif : `BOT_DATABASE_URL` si vous utilisez le rôle bot restreint.

## Mise à jour
1. Récupérez le code de la branche `claude/robrun-phase1-infra-auth-ex6u8m` (tête validée : voir le rapport de clôture).
2. `npm install`, puis **`npm run db:migrate:safe`** : sauvegarde, contrôle, migration, vérification. Docker/Railway : le service `migrate` (propriétaire seul) applique les migrations avant `web` et `bot`.
3. Redémarrez `web` puis `bot`. `npm run doctor` : aucun secret affiché, tout doit être au vert.

## Ce qui ne change pas
Vos automatisations existantes restent **telles quelles** (configuration, activation, salon). Les 9 nouvelles automatisations (catalogue 39) sont **désactivées par défaut**. Les permissions ne sont jamais accordées automatiquement. SMART AUTOPILOT n'écrit rien sur Discord tant que vous n'avez pas ouvert l'interrupteur d'écriture et validé un plan.

## Après
`/admin/sante` (tout vert), `/admin/automatisation` (vos cartes intactes), `/admin/autopilot` (état « Jamais installé », autonomie à Assistance, arrêt d'urgence disponible).

## Retour arrière
Code : redéployez le commit noté. Données : les tables ajoutées sont ignorées par l'ancien code, donc **aucune restauration n'est nécessaire** pour revenir au code précédent. N'utilisez la restauration (`docs/SAUVEGARDES-ET-RESTAURATION.md`) que vers une base vide distincte, jamais sur la production.
