# Rapport de sécurité — Phase 13.7.5 (DISCORD SERVER MANAGER)

Revue indépendante (sous-agent `security-reviewer`, lecture seule) puis correctifs (commits `84abcce`, `b29daf1`) et tests. **Jamais testé avec un vrai Discord** : toutes les vérifications utilisent le faux Discord et PostgreSQL réel.

## 1. Failles confirmées et corrections

| # | Constat | Correction | Test |
| --- | --- | --- | --- |
| 1 | **Élévation de privilèges par rôle en libre-service / rôle d'accueil / rôle d'acceptation** : un rôle portant des permissions du site ou gestionnaire de ticket pouvait être attribué automatiquement. | `discord-manager/self-roles.ts` : `blockedAutoRoles` (rôle ayant ≥ 1 `RolePermission` ou gestionnaire de ticket) appliqué à la configuration, à l'attribution (`toggleSelfRole`, règlement, `decideApplication`) et au panneau ; conflit inverse refusé à la sauvegarde d'une catégorie de ticket. | `phase1375-manager-review` |
| 2 | **Fuite des tickets confidentiels** : panneau public, statistiques, compteurs d'ouverture/fermeture et rapport SMART `community_tickets` les comptaient ou les listaient. | Panneau : `confidential:false` seulement ; stats et SMART excluent ces catégories ; plus de `bump` pour elles. | `phase1375-manager-review` |
| 3 | **Restauration non autorisée** : une sauvegarde importée pouvait réécrire des surcharges de membres ; un import était restaurable par tout détenteur de `backup.restore` ; une surcharge de salon pouvait viser un rôle supérieur à l'acteur. | Import : surcharges `member` retirées, empreinte recalculée ; restauration d'un import réservée aux administrateurs principaux (`import_reserve`) ; surcharges refusées pour un rôle ≥ position de l'acteur ou protégé ; surcharges non mentionnées conservées (membres, bot) ; sauvegarde de sécurité PRE_RESTORE dans la transaction d'écriture (rotation 20), aucune si les écritures sont fermées. | `phase1375-manager-services` (restaurations non autorisées) |
| 4 | Droits `MANAGE_GUILD_EXPRESSIONS`, `MANAGE_EVENTS` et bits inconnus classés « normal ». | Sensibles ; tout bit inconnu = sensible. | `phase1375-bits-sensibles` |
| 5 | **Exclusion vocale** : un propriétaire de salon pouvait exclure un membre de rang supérieur ou modérateur. | Cible refusée si rôle plus haut ou `MOVE_MEMBERS`/Administrateur (`cible_superieure`). | (revue ; couvert par le service vocal) |
| 6 | Attribution du rôle d'acceptation avant la validation de la décision. | Rôle accordé APRÈS validation de la transaction ; échec = décision conservée, `roleGranted:false`. | `phase1375-manager-services` |
| 7 | Création de salons vocaux en double sur déclenchements simultanés. | Sérialisation par membre dans le processus (`joining`). | concurrence existante |

## 2. Protections vérifiées (inchangées)
Interrupteur d'écriture fermé par défaut ; clé d'idempotence hachée avec l'acteur ; anti-spam sous verrou ; droits de l'acteur ET du bot relus en direct ; jamais de suppression lors d'une restauration ; simulation + phrase renforcée ; journal et audit sans contenu.

## 3. Limites et risques résiduels (non corrigés, documentés)
- Les surcharges d'un rôle en libre-service ne sont pas inspectées (seules les permissions du site le sont).
- `writeEnabled` ne bloque pas les flux déclenchés par des membres (tickets, candidatures, salons vocaux).
- Pas d'index unique en base pour `onTriggerJoin` (sérialisation en processus seulement) ni pour les limites d'ouverture de tickets : **nouvelle migration** nécessaire.
- `Ticket.closeReason` n'est pas anonymisé par `robrun_privacy_anonymize` : **nouvelle migration** nécessaire.
- Empreinte d'export = SHA-256 non clé (atténué par la réserve aux administrateurs principaux) ; pas de plafond de taille d'import (256 Ko non implémenté).
- Statistiques : noms de salons privés visibles des détenteurs de `discord.stats.view`.
- Rien n'a été validé avec un vrai Discord.

## 4. Seconde revue indépendante (après la migration de durcissement `20270620090000`)

Revue en lecture seule (agent `security-reviewer`), périmètre : cœur `discord-manager`, table `ACTIONS`, bot, 3 migrations. **Aucune exécution, faux Discord seulement.**

**Confirmées**
- *Moyenne — corrigée (commit « auto-attribution … hiérarchie »)* : l'accueil (`selfRoleIds`, `rulesRoleId`) et le recrutement (`acceptRoleId`) permettaient à un détenteur de `discord.welcome.manage` / `discord.recruitment.manage` de choisir un rôle « normal » situé au-dessus de lui ou déclaré protégé, puis de se le faire attribuer par le panneau. Correctif : refus 403 `hierarchie` à l'enregistrement hors administrateur principal (`autoRolesAboveActor`), et `blockedAutoRoles` relit désormais `protectedRoleIds` à CHAQUE attribution (onboarding, libre-service, acceptation). Test : `phase1375-manager-api`.
- *Faible — non corrigée, documentée* : les statistiques par salon (`discord.stats.view`) et l'historique des modifications (`discord.backup.view`) peuvent révéler l'existence et le nom technique (`ticket-<catégorie>-<horodatage>`) de salons de tickets confidentiels. Aucun contenu n'est exposé.

**Risques potentiels (à décider avant production)** : droits Discord de l'acteur évalués au niveau serveur et non par salon ; `discord.backup.restore` suffit à créer/modifier rôles et salons ; attribution de rôle par procuration comportement natif Discord ; `runWrite` : état `PENDING` bloquant après plantage et audit non écrit si l'audit échoue après l'écriture Discord ; idempotence sans lien clé ↔ charge utile (même acteur seulement) ; purge des statistiques inopérante avec le rôle facultatif `robrun_bot` (aucun DELETE) ; fonction `Ticket_open_limit` sans `search_path` fixé ; `tickets/get` renvoie les réponses du formulaire à tout détenteur de `tickets.view` d'une catégorie non confidentielle ; erreurs Discord des enregistrements de configuration = 500 au lieu de 503 ; un gestionnaire peut rendre visible une catégorie confidentielle.

**Recommandations** : filtrer `take: 300` après la visibilité ; fermeture de ticket atomique (double clic) ; auditer les refus de hiérarchie ; réserver la suppression des sauvegardes `PRE_RESTORE` ; rang strict pour l'expulsion vocale ; délai de carence après refus de candidature ; réinitialiser `rulesMessageId` quand le salon change.

**Vérifié sans anomalie** : 52 routes toutes gardées (`guardApi`, `mutate`, CSRF/origine, limiteur) ; toute écriture Discord par `runWrite` ; hiérarchie et anti-élévation des rôles ; sauvegardes/import (empreinte, serveur, aucune donnée de membre) ; confidentialité des tickets et notes ; les trois mécanismes de la migration de durcissement ; interactions du bot revérifiées à chaque clic ; absence de `dangerouslySetInnerHTML` ; SQL paramétré ; régressions des deux dernières corrections (`backups/history`, Accueil) : aucune.
