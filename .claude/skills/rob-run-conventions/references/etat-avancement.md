<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 9-37 avant allègement). -->

## État d'avancement

- **Phase 5.1 (faite)** : **plusieurs administrateurs principaux** (`ADMIN_DISCORD_USER_IDS`), appartenance au serveur obligatoire, liste non modifiable depuis le site, traçabilité individuelle. Voir `docs/RAPPORT-PHASE-5.1.md` (802 tests).
- **Phase 5 (faite)** : **banque et trésorerie du clan** — page `/banque` (solde **calculé**, solde initial déclaré, recettes, dépenses, évolution, répartition par catégorie, historique chronologique avec filtres et recherche), initialisation de la caisse par le fondateur à une date précise (les opérations antérieures ne sont **jamais** comptées), synchronisation automatique avec les contributions individuelles (aucune copie : le solde est **dérivé**), recettes/dépenses collectives par catégories personnalisables, rapprochement avec le jeu (régularisation = opération distincte, motif obligatoire, immuable), 5 permissions `treasury.*` indépendantes attribuées **après confirmation explicite** (Recrue jamais élargie), commandes `/banque` `/recette` `/decaissement`. Le site **ne lit pas le jeu** : le solde est un calcul, jamais le solde réel. Vérifié avec un **faux Discord** uniquement. Voir `docs/RAPPORT-PHASE-5.md` (nombre de tests au §Validation).
- **Phase 1 (faite)** : infrastructure, authentification Discord OAuth2, RBAC, synchronisation des rôles, administration
  des permissions, journal d'audit.
- **Phase 4 (faite)** : commandes Discord `/profil /rapporte /depense /classement /finances /historique /site /aide`, enregistrées automatiquement sur le serveur configuré, **sans logique métier propre** (services de la phase 3, mêmes droits/hiérarchie/audit que le site, recalculés à chaque utilisation), réponses éphémères par défaut, confirmation + anti-doublon avant toute écriture, configuration depuis l'administration du site. Vérifié avec un **faux Discord** uniquement : **jamais testé sur un vrai Discord** (recette manuelle au §9 du rapport). Voir `docs/RAPPORT-PHASE-4.md` (626 tests).
- **Phase 3.1 (faite)** : rôle Discord réel **Recrue** `1571926243769581578` (lecture seule des finances : `dashboard.view`, `members.view`, `contributions.view`, `contributions.leaderboard.view`), panneau d'administration à trois rôles avec
  confirmation explicite et retrait confirmé des permissions incompatibles. Voir `docs/RAPPORT-PHASE-3.1.md` (528 tests).
- **Phase 3 — complément « comptabilité individuelle et rentabilité » (fait)** : deux catégories de transactions par joueur (« Argent rapporté » / « Argent dépensé »),
  indicateurs exacts (bénéfice net, ratio de rentabilité, cas limites), classement de rentabilité + tris alternatifs + périodes (dont « Aujourd'hui »), tableau de bord financier du clan
  (page `/finances`), rôles Discord réels **Capitaine** `1571924444367028272` et **Officier** `1571926147065847938` (mêmes droits financiers, application explicite vérifiée sur le serveur
  configuré). Voir `docs/RAPPORT-PHASE-3.md` §9.
- **Phase 3 (faite)** : hiérarchie du clan et contributions — 3 modèles de permissions (Membre / Capitaine / Fondateur, personnalisables, appliqués
  explicitement à des rôles Discord existants), suivi des dons en monnaie virtuelle (historique permanent, corrections/annulations tracées,
  doublons impossibles), fiche membre enrichie, page « Classement des dons », 5 permissions `contributions.*`. Voir `docs/RAPPORT-PHASE-3.md`
  (limites : jamais testé avec un vrai Discord ; CI GitHub verte sur le dernier commit audité). **Audit final de la phase 3 : `docs/RAPPORT-PHASE-3.md` §10** (500 tests).
- **Phase 2 (faite)** : gestion des membres et interface d'administration — page Membres, profil, annonces internes ciblées par
  rôle, tableau de bord dynamique, configuration du site (nom, logo, couleur, textes), état du bot par signal de vie, 10 nouvelles
  permissions, thème sombre, script Windows. Voir `docs/RAPPORT-PHASE-2.md` (limites : jamais testé avec un vrai Discord ni sous Windows).
- **Phase 1.2 (faite)** : stabilisation (en-tête `Referrer-Policy` vérifié sur le serveur de production, script du rôle PostgreSQL
  idempotent, CI revue). Voir `docs/RAPPORT-PHASE-1.2.md`. Prochaine étape : développement fonctionnel ROB RUN.
- **Phase 1.1 (faite)** : audit de sécurité et correctifs, hiérarchie des rôles, fraîcheur ≤ 60 s sans tolérance, limiteur
  de débit partagé (PostgreSQL), ESLint/Prettier/CI, `npm run doctor`, guide d'installation. Voir `docs/RAPPORT-PHASE-1.1.md`.
- **Les fonctionnalités métier du jeu (clans, ressources, opérations, comptabilité, diplomatie) n'existent PAS.** Ne pas en ajouter, ne
  pas inventer d'API ROB RUN, ne pas interagir avec le processus du jeu, sans demande explicite.
- Le flux OAuth2 réel n'a **jamais été exécuté avec de vrais identifiants Discord** (voir « Tests »). Ne jamais
  prétendre le contraire ni ajouter de contournement de connexion (« dev login », « fake user »…).

## Phase 7.1 — UX et simplification
Menu par groupes (`lib/routes.ts`), page `/aide`, guide d'accueil (localStorage), `FinanceGuide`, tableau de bord orienté actions, sélecteur d'organisateur (`GET /api/events/organizers`), 404 uniforme pour les opérations non visibles, `escapeMarkdown`. Aucune migration, 31 permissions. Rapport : `robrun/docs/RAPPORT-PHASE-7-1.md`.

## Phase 8.0 — Sessions de jeu et Wipe
Tables `GameSession`/`WipeRequest`, `sessionId` sur les écritures financières (rempli par la base), Wipe à deux administrateurs (règle aussi en déclencheurs), archives en lecture seule, permission `sessions.view` (32 permissions), pages `/sessions` et `/admin/wipe`. Aucun Wipe réel en développement. Rapport : `robrun/docs/RAPPORT-PHASE-8.md`.

## Phase 8.1 — Corrections financières
Page `/corrections`, services `packages/core/src/corrections` (réutilisent contributions/trésorerie via un crochet `inTransaction`), table `FinancialCorrection` (ajout seul, reprises uniques), permissions sensibles `corrections.view|apply` (34 permissions, jamais accordées d'office, `apply` n'élargit pas le droit d'écriture habituel). Rapport : `robrun/docs/RAPPORT-PHASE-8.md`.

## Phase 8.2 — Notifications financières Discord
Tables `FinancialNotification` (file d'identifiants, idempotente, écrite dans la transaction de l'opération) et `FinancialNotificationSettings` (désactivé par défaut, salons choisis par nom, rien en dur) ; `packages/core/src/finance-notifications` ; boucle du bot `finance-notification-loop.ts` ; section dans `/admin/configuration` (permissions `settings.*` existantes). Rapport : `robrun/docs/RAPPORT-PHASE-8.md`.

## Phase 8.3 — Stabilisation des finances
Migration `phase83_stabilisation` (garde `messageId`/`sentAt`/`sessionId`, RGPD `updatedBy`), audience du salon vérifiée à la configuration et à l'envoi (`finance-notifications/audience.ts`), alerte d'échec dans `AppShell`, reprise sans doublon par repère de pied de message (`listRecentMessages`), soldes vérifiés inchangés. Essai navigateur `test-support/browser-trial-phase8.cjs` (captures `docs/captures-phase-8/`). Tests : `phase83-finance-stabilisation.test.ts`. Détails : `docs/RAPPORT-PHASE-8.md`.

- **Phase 9** — centre d'automatisation (`/admin/automatisation`) : 18 automatisations désactivées par défaut (finances, membres, opérations, technique), exécutions idempotentes, confidentialité revérifiée à chaque envoi, incidents techniques, objectifs de contribution ; catalogue 37 permissions. Tests : `apps/web/test/phase9-automation.test.ts` (32). Rapport : `robrun/docs/RAPPORT-PHASE-9.md`.
- **Phase 10** — centre de renseignement (`/renseignements`) : clients MetaForge/Steam restreints, cache partagé `IntelCache`, Wipe estimé étiqueté, serveur du clan (`ClanServer`, avertissement seul), 6 automatisations `game_*`, commandes `/serveurs /wipe /joueurs /actualites`, permissions `intel.view|manage` (39 au total). Rapport : `docs/RAPPORT-PHASE-10.md`.
- **Phase 10.3** — liberté de configuration des automatisations : avertissements au lieu de blocages, mode anonymisé, dérogation à deux administrateurs principaux (`AutomationWaiver`), réglages avancés (permission `automation.advanced`, 40 permissions), jours/plage horaire, aperçu, test, restauration. Tests : `apps/web/test/phase103-automation-custom.test.ts` (18). Rapport : `robrun/docs/RAPPORT-PHASE-10.md`.
- **Phase 10.4** — navigation complète (`NAV_GROUPS`, menu mobile défilant, centre d'administration), autorisation d'envoi complet par UN administrateur principal sans échéance ni empreinte (migration `phase104_waiver_single_admin`). Tests : `phase104-navigation.test.ts`. Rapport : `robrun/docs/RAPPORT-PHASE-10.md`.

- **Correctif 10.5** — contrôle administratif intégral : tout se règle depuis la carte d'automatisation ; confirmation UNIQUE de l'envoi complet à l'enregistrement (`PUT … authorizeFull`, administrateur principal), configuration + autorisation + activation en une transaction ; plus de route d'octroi ni de panneau de dérogation (révocation conservée) ; test fictif permis dans un salon non réservé. Aucune migration. Essai navigateur : `test-support/browser-trial-phase105.cjs`.
- **Correctif 10.6** — diagnostic du 404 des automatisations : codes `guild_not_found`/`discord_not_found`, détail (étape, appel, statut, code Discord) dans `AutomationRun.summary.diagnostic`, `GET /api/admin/automation/diagnostic` (lecture seule, `automation.manage`), journaux `refus de Discord` (clé `apiError`). Aucune migration. Tests : `phase106-automation-diagnostic.test.ts`.
- **Correctif 10.7** — cause réelle du 404 : `.dockerignore` (`**/test`) excluait les routes API `…/[key]/test` et `financial-notifications/test` de l'image ; règle ciblée (`apps/*/test`, `packages/*/test`), contrôles `scripts/check-image-routes.sh` / `check-image-sources.sh` dans la CI, test `dockerignore.test.ts`. Aucune permission ni migration.
- **Correctif 10.8** — nonce Discord ≤ 25 caractères (source + `discordNonce` déterministe, anciens nonces compatibles), `fitMessageBody` (limites de l'API), 50035 structuré, faux Discord strict ; « Exécuter maintenant » (`MANUAL`, migration additive de la contrainte `kind`, audit `automation.run_manual`, fenêtre anti-doublon 30 s). Tests : `phase108-automation-manual.test.ts`.
