# Checklist avant le déploiement final

À cocher **dans l'ordre**. Légende : 👤 = vous seul pouvez le faire ou l'autoriser · 🤖 = fait et prouvé par un contrôle automatique (à relancer avant le déploiement) · ⛔ = bloquant.
Rien n'est déployé tant que toutes les lignes ⛔ ne sont pas cochées. **Aucun déploiement, aucune recharge, aucun renommage, aucune modification de Railway sans votre accord explicite.**

## A. Décisions qui vous appartiennent

- [ ] 👤 ⛔ **Nom et logo** : EL ZOBIUM / El Zobbot / ZOBIUM INTELLIGENCE sont **provisoires**. Les valider ou les changer (Administration → Configuration → Marque, sans toucher au code), et décider du logo principal.
- [ ] 👤 ⛔ **Images du jeu** : aucune image authentique de ROB RUN n'est utilisée (0 sur 495). Les illustrations actuelles sont **génériques et originales**. Décider : les garder, ou obtenir l'**autorisation écrite** de l'éditeur (`docs/DEMANDES-AUTORISATION-13-4-1.md`, jamais envoyées sans votre accord).
- [ ] 👤 ⛔ **Droits des illustrations générées par IA** : base contractuelle jugée raisonnable mais **sans confirmation écrite** du fournisseur (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`, `docs/RAPPORT-13-4-2.md`). Accepter le risque ou demander confirmation. Les originaux conservent leur marque C2PA ; ne jamais la retirer.
- [ ] 👤 **Mentions légales** : renseigner `LEGAL_PUBLISHER_NAME` et `LEGAL_CONTACT_EMAIL`, relire `/conditions-utilisation` et `/confidentialite` (modèles à valider juridiquement).
- [ ] 👤 **Dépenses** : solde payant de génération 0,18625 pollen, inchangé. Aucune nouvelle génération sans votre accord.
- [ ] 👤 **Modèles de langage** : désactivés (`LLM_ENABLED` absent ou `off`). À activer seulement après clés fournies par le formulaire sécurisé et autorisation de dépense.

## B. Tests que vous faites (guide `docs/GUIDE-RECETTE.md`)

- [ ] 👤 ⛔ Démonstration parcourue avec le guide interactif (au minimum : accès, accueil, finances, opérations, PROGRESSION, administration) — export des résultats conservé.
- [ ] 👤 ⛔ **Premier vrai contact avec Discord** sur un serveur de TEST (`docs/RECETTE-SERVEUR-DISCORD-TEST.md`) : connexion OAuth2 réelle, bot connecté, `/aide`, `/profil`, changement de rôle répercuté.
- [ ] 👤 ⛔ **Rôles réels** : relire `docs/MATRICE-PERMISSIONS-RECETTE.md`, puis vérifier avec 3 comptes de test (Recrue, Équipier, Officier) que chacun voit exactement ce qui est prévu.
- [ ] 👤 Au moins 3 automatisations testées pour de vrai dans un salon de test (une financière, une opérationnelle, une publique), « Exécuter maintenant » inclus.
- [ ] 👤 Téléphone réel : connexion, accueil, En partie, encyclopédie.

## C. Contrôles automatiques à relancer juste avant (🤖)

- [ ] 🤖 ⛔ `npm run check` (format, lint, typecheck, tests, build) — CI GitHub verte sur le commit à déployer (jobs `verifier` et `docker`).
- [ ] 🤖 ⛔ Tests sous le rôle PostgreSQL restreint (CI : étape « rôle restreint »).
- [ ] 🤖 `npm audit --omit=dev --audit-level=high` : 0 vulnérabilité.
- [ ] 🤖 `node tools/check-guards.mjs` : chaque route d'API est protégée.
- [ ] 🤖 Accessibilité : `tools/a11y-axe.mjs` — 0 violation (PC, Samsung S, Pixel 7).
- [ ] 🤖 Performance : Lighthouse sur construction de production (`docs/PERFORMANCE-RECETTE.md`), à refaire **sur Railway** une fois en ligne (les mesures locales ne sont pas celles de Railway).
- [ ] 🤖 `scripts/discord-migration-plan.ts` couvre toutes les colonnes de rôles et de salons.

## D. Configuration de l'environnement de production

- [ ] 👤 ⛔ Secrets uniquement dans les variables Railway / fichier d'environnement hors dépôt : `SESSION_SECRET`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `PRIVACY_ATTEST_KEY` (32–64 car., services `web` ET `migrate`), `BACKUP_ENCRYPTION_KEY` (≥ 32 car.), `POSTGRES_BOT_PASSWORD`. **Aucun secret dans le dépôt, les journaux ou le chat.**
- [ ] 👤 ⛔ `ADMIN_DISCORD_USER_IDS` : seulement les administrateurs principaux voulus, tous membres du serveur.
- [ ] 👤 ⛔ **Rôles PostgreSQL** : service `migrate` = propriétaire seul ; `web` et `bot` = rôle restreint (`docker/postgres-init/01-app-role.sh`, appliqué par le service `migrate`). Vérifier qu'aucun service applicatif n'utilise l'URL du propriétaire.
- [ ] 👤 `TRUST_PROXY` désactivé sauf derrière un proxy de confiance ; cookies `Secure` + `__Host-` actifs (HTTPS).
- [ ] 👤 Adresse de redirection OAuth2 de **production** déclarée dans le portail Discord ; invitation du bot **sans Administrateur** (`permissions=0` puis droits de salon).
- [ ] 👤 ⛔ **Sauvegardes** : une sauvegarde chiffrée faite et une **restauration testée sur une base isolée** (`docs/SAUVEGARDES-ET-RESTAURATION.md`) ; jamais de restauration vers la production sans décision explicite.
- [ ] 👤 Aucune automatisation, notification financière, purge RGPD ni rappel automatique activés d'office : tout est désactivé par défaut, à activer un par un après aperçu.
- [ ] 👤 `ASSISTANT_SEMANTIC` et `WEB_PUSH` non activés en production.

## E. Après la mise en ligne (premier jour)

- [ ] 👤 `/api/health` répond `{"status":"ok"}` ; `/admin/sante` sans alerte ; bot « connecté ».
- [ ] 👤 Aucun lancement de Wipe réel pendant les essais ; planification du départ collectif seulement.
- [ ] 👤 Journaux Railway : aucun secret, aucune boucle d'erreurs.
- [ ] 👤 Prévoir le retour arrière : version précédente redéployable, sauvegarde du jour disponible.

## F. Points connus et assumés (à lire avant de signer)

- Le flux OAuth2 réel et le bot réel n'ont **jamais** tourné avant la recette sur serveur de test : ce document ne peut pas l'affirmer.
- Les scripts de recette Windows (`recette.cmd`) n'ont **pas été exécutés sur un vrai Windows** ni avec Docker Desktop par moi : testés sur Linux seulement.
- Recommandations de sécurité encore ouvertes (décisions et justification : `docs/RAPPORT-13-7-SMART-ATELIER.md`, section « Recette »).
- Images authentiques du jeu : 0 %, quoi qu'il arrive aux illustrations génériques.
