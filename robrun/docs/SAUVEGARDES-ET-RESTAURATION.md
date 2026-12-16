# Sauvegardes et restauration PostgreSQL (phase 13.1)

Aucun service payant n'est requis ni activé. Les sauvegardes sont produites par `pg_dump` (format personnalisé), **chiffrées** (AES-256-GCM, clé `BACKUP_ENCRYPTION_KEY` d'au moins 32 caractères, jamais dans le dépôt), accompagnées d'un fichier `.json` (empreinte SHA-256, taille, version de PostgreSQL, nombre de migrations, nombre de lignes par table). Le nom du fichier ne contient aucun chemin ni secret.

## Commandes (depuis `robrun/`)

| Besoin | Commande |
| --- | --- |
| Créer | `npm run backup -- create [--kind=MANUAL\|SCHEDULED] [--dir=backups]` |
| Vérifier l'intégrité (sans toucher aucune base) | `npm run backup -- verify backups/<fichier>.dump.enc` |
| Restaurer (base ISOLÉE vide uniquement) | `npm run backup -- restore <fichier> --cible=<url>` |
| Lister / simuler la purge / purger | `npm run backup -- list` · `prune` · `prune --appliquer` |
| Migrer avec sauvegarde préalable obligatoire | `npm run db:migrate:safe` |

Variables : `BACKUP_DATABASE_URL` (sinon `DATABASE_URL` ; le propriétaire ou un rôle ayant `pg_read_all_data` — `robrun_app` ne lit pas `_prisma_migrations`), `BACKUP_ENCRYPTION_KEY`, `BACKUP_DIR` (défaut `backups/`, ignoré par git). Sans clé, `create` refuse (sauf `--sans-chiffrement`, réservé aux essais avec données fictives).

## Garde-fous

- **Restauration jamais vers la production** : la cible doit (1) différer de `DATABASE_URL`, `BACKUP_DATABASE_URL` et `BOT_DATABASE_URL`, (2) avoir un nom contenant `test`, `restore`, `drill` ou `isole`, (3) être **vide**. Aucune base n'est créée ni supprimée par l'outil. Tests : `packages/core/test/backup*.test.ts`.
- **Migration** : `npm run db:migrate:safe` fait une sauvegarde `PRE_MIGRATION`, la vérifie, et **ne lance pas** la migration si l'une des deux étapes échoue.
- **Intégrité** : taille, empreinte SHA-256, authentification GCM (une clé erronée ou un octet modifié est détecté) et lecture de l'archive par `pg_restore --list`.
- Les erreurs enregistrées sont nettoyées (mots de passe d'URL et clé masqués). La table `BackupRecord` (historique visible dans `/admin/sante`) ne contient que : type, statut, dates, taille, empreinte, nom de fichier sans chemin, version, nombre de migrations, volumes par table, résultat de vérification.

## Conservation (`prune`)

Grand-père/père/fils : la dernière sauvegarde de chacun des 7 derniers jours, 4 dernières semaines, 6 derniers mois ; toute sauvegarde `PRE_MIGRATION` de moins de 30 jours ; **la plus récente n'est jamais supprimée**. Sans `--appliquer`, simulation seulement.

## Où stocker (sans coût supplémentaire)

1. **PC de l'administrateur** (recommandé) : tâche planifiée Windows/cron lançant `npm run backup -- create --kind=SCHEDULED` puis `prune --appliquer`, avec une URL `BACKUP_DATABASE_URL` en lecture ; disque chiffré ou dossier synchronisé déjà détenu.
2. Copie hors machine : tout stockage que vous possédez déjà (le fichier est chiffré ; la clé est conservée séparément, par exemple dans un gestionnaire de mots de passe).
3. **Non activé** : volume Railway ou stockage objet (coût possible) et workflow GitHub planifié avec secrets de production — à décider avec vous.
Perdre la clé de chiffrement = perdre les sauvegardes : conservez-la dans au moins deux endroits sûrs.

## Procédure de récupération après incident

1. **Ne rien restaurer sur la base de production tout de suite.** Arrêter web et bot si les données sont corrompues.
2. Identifier la dernière sauvegarde saine : `list`, puis `verify`.
3. Créer une base isolée vide (`robrun_restore_<date>`), restaurer dedans, comparer les volumes (la commande affiche les écarts) et ouvrir le site contre cette base (`DATABASE_URL` temporaire) pour contrôler les données.
4. Si la production doit être remplacée : décision humaine, hors de cet outil (fournisseur d'hébergement : nouvelle base à partir du fichier restauré, ou `pg_restore` manuel sur une base vierge). Ré-appliquer `prisma migrate deploy` si la sauvegarde est antérieure à des migrations.
5. Les rôles PostgreSQL restreints (`robrun_app`, `robrun_bot`, `robrun_privacy`) et leurs droits sont recréés par `docker/postgres-init` et les migrations ; vérifier avec `npm run doctor`.
6. Redémarrer ; le bot resynchronise les rôles. Consigner l'incident et les données perdues entre la sauvegarde et la panne.

## Exercice réel de restauration (réalisé)

`packages/core/test/backup-drill.test.ts` : base jetable avec les vraies migrations + données fictives → sauvegarde chiffrée → vérification → mauvaise clé et octet altéré détectés → restauration dans une base isolée → 76 tables, 0 écart, 8 déclencheurs d'immuabilité restaurés (un UPDATE du journal d'audit y est refusé) → refus vers une base configurée ou non vide. Rejoué aussi via la CLI sur la base de test locale. **Limite** : la restauration d'une vraie base Railway n'a pas été essayée (aucune connexion en écriture à la production, conformément à la consigne).
