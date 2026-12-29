# Mise à jour de votre installation Windows (sans refaire configuration ni base)

**Une seule commande** depuis le dossier `robrun` : double-clic sur `mettre-a-jour.cmd`, ou `.\scripts\mettre-a-jour.ps1`.

## Ce que fait le script (dans l'ordre)

1. Contrôle `git`, `node`, `npm` et votre fichier de configuration (son contenu n'est jamais affiché ni modifié) ; refuse si des fichiers suivis ont été modifiés à la main (rien n'est jeté).
2. **Sauvegarde préalable** : `npm run backup` (chiffrée, vérifiée) si `BACKUP_ENCRYPTION_KEY` est renseignée, sinon copie `pg_dump` via Docker. Sans aucune sauvegarde possible : **arrêt**, rien n'est modifié.
3. Mémorise la version actuelle (`mise-a-jour-logs/version-precedente.txt` + étiquette Git `avant-maj-…`).
4. Récupère la dernière version validée (`git fetch`, branche `claude/robrun-phase1-infra-auth-ex6u8m`, ou `-Commit <sha>`).
5. Installe les dépendances (`npm ci`, repli `npm install`).
6. Migrations **additives** sécurisées (`db:migrate:safe`, sinon `db:migrate:deploy`) : seules les migrations manquantes, jamais de reset ni de suppression.
7. Arrête **uniquement** les processus Node lancés depuis ce dossier, puis relance site et bot dans deux fenêtres.
8. Vérification automatique : `/api/health`, migrations en attente, `npm run doctor`.

Options : `-VerifierSeulement` (LECTURE SEULE : contrôles, aucune sauvegarde, aucun fichier, aucun changement de version), `-SansRedemarrage`, `-Commit <sha>`, `-Branche <nom>`.

## Revenir en arrière

`revenir-version.cmd` (ou `.\scripts\revenir-version.ps1 [-Version <sha|avant-maj-…>]`) : remet le code précédent, réinstalle, redémarre. **La base n'est pas touchée** : les migrations sont additives, l'ancien code ignore les nouvelles tables. Une restauration de sauvegarde est un dernier recours, **jamais sur la production** mais vers une base vide distincte (`docs/SAUVEGARDES-ET-RESTAURATION.md`).

## Railway

Si votre site tourne sur Railway, pas de script : le déploiement suit la branche Git, le service `migrate` applique les migrations (`docs/GUIDE-RAILWAY.md`). Sauvegardez avant (`npm run backup`).

## Limites honnêtes

Ces scripts n'ont **jamais été exécutés sur un vrai Windows** (l'environnement de développement n'a pas PowerShell). Lancez d'abord `.\scripts\mettre-a-jour.ps1 -VerifierSeulement` : il ne change rien. Si une étape échoue, le script s'arrête avec l'action à faire.

## Retour en arrière : compatibilité avec la base de données

`revenir-version.cmd` contrôle d'abord que la base (déjà migrée) reste compatible avec l'ancienne version (`npm run maj:verifier-retour -- <version>`) :

- « compatible » : migrations additives, l'ancienne version les ignore ;
- « compatible avec réserves » : certaines fonctions récentes seront inactives (ex. corrections automatiques de SMART AUTOPILOT : l'ancienne version reçoit un refus propre) ;
- « INCOMPATIBLE » : le retour est refusé. Gardez la version actuelle, ou restaurez une sauvegarde **vers une base vide distincte** (`docs/SAUVEGARDES-ET-RESTAURATION.md`). `-Forcer` existe mais n'est pas recommandé : il affiche un avertissement rouge, exige un terminal interactif, vous fait taper exactement `FORCER LE RETOUR <7 premiers caractères du commit>` puis crée une sauvegarde fraîche (abandon si elle échoue) avant tout changement.

## En cas de problème

Lancez `npm run diagnostic` : un rapport **anonymisé** est écrit dans le dossier `diagnostics` (versions, état Git, migrations, noms des variables renseignées, fin des journaux de mise à jour). Relisez-le avant de l'envoyer. La version du site et celle du bot (avec le commit) sont affichées dans **Administration → Santé** ; une alerte apparaît si le bot n'a pas été redémarré après la mise à jour.
