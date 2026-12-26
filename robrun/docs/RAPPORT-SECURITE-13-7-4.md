# Revue de sécurité indépendante — centre Discord (13.7.3 et 13.7.4)

Revue en **lecture seule** par le sous-agent `security-reviewer` (aucune exécution, aucun appel à un vrai Discord).
Résultat : 5 failles confirmées (gravité faible à moyenne, aucune critique), 7 risques potentiels, 6 recommandations.
Le cloisonnement serveur/salon, la relecture des droits à chaque requête, le jeton du bot, l'autorisation de chaque flux temps réel,
la hiérarchie des sanctions, les pièces jointes, XSS/CSRF/SSRF, les doubles publications et les limites de débit Discord ont été
vérifiés **sans anomalie** (détail dans la section « Points sans anomalie » plus bas).

## Failles confirmées et traitement

| # | Constat | Gravité | Traitement |
| - | ------- | ------- | ---------- |
| 1 | Le bot tourne avec `robrun_app` (`DATABASE_URL`) mais seul `robrun_bot` (facultatif) pouvait écrire/purger `DiscordCenterEvent` : temps réel inactif, rétention non appliquée ; les `WHERE` des purges et la lecture des réglages exigeaient des colonnes non accordées. | Moyenne | **Corrigé** : migration `20270520110000_phase1374_center_realtime_grants` (`robrun_app` : SELECT/INSERT/DELETE, jamais UPDATE ; `robrun_bot` : SELECT de la table, colonne `id` des réglages) + rejeu dans `docker/postgres-init/01-app-role.sh` + test des privilèges. Les migrations déjà commitées restent intactes. |
| 2 | Droits Discord de l'**administrateur** non exigés pour : mention collective (`@everyone`, rôle non mentionnable), sondage, pièce jointe, liens/embeds. | Moyenne-faible | **Corrigé** : `access.you.{attach,embed,poll,mentionEveryone}` dans `context.ts`, refus `droit_discord_manquant` dans l'aperçu/envoi (donc aussi dans la programmation). Tests : mention collective et sondage refusés pour un administrateur sans droit, acceptés avec. |
| 3 | Brouillons et modèles non cloisonnés (lister/écraser/supprimer ceux des autres). | Faible | **Corrigé** : brouillon = privé à son auteur ; modèle = lisible par tous les détenteurs de `discord.messages.send`, modifiable/supprimable par son seul auteur (404 sinon). Tests. |
| 4 | Journal d'administration non filtré par salon. | Faible | **Corrigé** : `centerLog` n'expose que les salons visibles et non exclus pour l'administrateur ; Discord injoignable = aucun salon. Test. |
| 5 | Plafonds anti-spam (10 messages/salon/min, 30/administrateur/5 min) et de modération (10 sanctions et 3 bannissements/10 min) comptés hors verrou. | Faible | **Corrigé** : comptage + création dans la même transaction sous `pg_advisory_xact_lock` (par administrateur et par salon). Test de concurrence : 14 envois simultanés → exactement 10 acceptés. |

## Risques potentiels : décision et état

- **Publication programmée sans revalidation de l'acteur** : *conservé volontairement et documenté.* Seuls les droits du bot, le module et les salons exclus sont relus à l'heure de publication. Un administrateur qui perd ses droits doit voir ses annonces annulées par un autre administrateur (`discord.schedule.manage`). À arbitrer par le propriétaire si une revalidation de l'auteur est souhaitée.
- **Modification/suppression de n'importe quel message du bot** (`edit_own`/`delete_own` = « auteur = le bot ») : *non modifié, limite connue.* Comportement hérité de 13.7.3 ; restreindre à l'administrateur expéditeur est possible via `DiscordCenterMessage` (à décider).
- **Corps multipart lu avant contrôle sans `Content-Length`** : *non corrigé, non testé* (nécessite `discord.attachments.send`). À tester en production locale avec `Transfer-Encoding: chunked` ; la limite en amont (proxy) reste la défense.
- **Fenêtre de révocation du temps réel (~20–30 s)** et plafond de flux par processus : *accepté*, documenté dans le guide. Le repli sans temps réel et les mutations (toujours revérifiées en direct) ne sont pas concernés.
- **Reprise d'un envoi `PENDING` après 30 s** (même nonce) : risque résiduel faible, identique à la phase 10.8.
- **RGPD / rétention des nouvelles tables** (`ModerationCase`, `ModerationReport.note`, `DiscordScheduledAnnouncement.compose`, brouillons) : *non traité dans cette phase* ; une chaîne d'anonymisation dédiée reste à écrire (aucune purge n'est activée par défaut). À faire avant tout usage réel avec des données de membres.
- **Sanction restée `PENDING`** : réponse « sanction incertaine », vérification manuelle du journal Discord ; aucune réessai automatique (volontaire).

## Recommandations

- Tracer dans `AuditLog` les refus de modération (hiérarchie, droit manquant) — *non fait*.
- Neutraliser les caractères de direction à l'affichage des messages de membres — *non fait* (React échappe le HTML ; risque d'usurpation visuelle seulement).
- Ne pas enregistrer les fils d'un salon exclu côté bot — *non fait* (seuls des identifiants sont stockés, le flux filtre côté site).
- Plafond de flux SSE partagé entre instances — *non fait*.
- Les administrateurs principaux reçoivent automatiquement les 11 nouvelles permissions (règle historique) ; ni les rôles ni le bot n'en reçoivent. Les droits Discord et la hiérarchie s'appliquent sans dérogation (sauf propriétaire du serveur).

## Points vérifiés sans anomalie

Cloisonnement serveur et salon (instantané du serveur configuré, salon invisible = 404, exclu/catégorie/forum refusés) · droits relus à
chaque requête, vérification en direct pour toute mutation, Discord indisponible = 503 sans privilège · flux temps réel : autorisation
par événement et par salon, identifiants seulement, session revérifiée toutes les 20 s, flux ≤ 4 min · jeton du bot jamais renvoyé au
navigateur, erreurs Discord génériques · pièces jointes (liste fermée, signatures, double extension refusée, tailles) · aucun
`dangerouslySetInnerHTML`, médias limités à 4 hôtes Discord en https · CSRF/origine/limiteur sur toute mutation, 24 routes gardées ·
SSRF : chemins Discord par `assertSnowflake`, `redirect:'error'`, aucune URL fournie par l'utilisateur appelée par le serveur ·
double publication (nonce + `enforce_nonce`, passages conditionnels, verrou advisory) · limites de débit Discord (files par seau,
`retry-after`, limite globale) · une permission distincte par action sensible · sanctions : soi-même, bot, propriétaire et
administrateurs refusés, hiérarchie acteur ET bot, phrases de confirmation, motif 5–300 car., attribution à l'administrateur,
`ModerationCase` en ajout seul (déclencheur) · intents sans `MessageContent` ni messages privés · aucune copie de conversation ·
API officielles uniquement · aucun octroi automatique de droit.

## Limites de cette revue

Lecture seule : aucune exécution ; comportement avec le **vrai Discord jamais validé** (droits effectifs, `enforce_nonce`, limites
réelles) ; migrations et rôles PostgreSQL vérifiés par lecture du SQL et par les tests locaux, la validation sous rôle restreint
relève de la CI ; comportement de Next en production pour les flux SSE et les corps sans `Content-Length` non mesuré.

## Second passage (après correctifs)

Trois points ouverts du premier rapport corrigés puis soumis à une seconde revue indépendante (agent `security-reviewer`, lecture seule) :

| Point | Correctif | Preuve |
| --- | --- | --- |
| Publication sans revalidation de l'auteur | `center-announcement.ts` : existence, présence sur le serveur, permissions du site recalculées (`admin.access`, `discord.messages.send`, `discord.schedule.manage`, + `discord.polls.create` pour un sondage), droits Discord du salon, mention collective ; sinon `author_revoked`, rien n'est envoyé. Revérifié à CHAQUE tentative. | `phase1374-center-actions` (révocation de permission, de rôle, départ du serveur, droit Discord, entre deux tentatives) |
| RGPD des nouvelles tables | Migration `20270530090000_phase1374_privacy` (chaîne `_p1374`), export et simulation, avertissement sur les modèles partagés et les messages déjà publiés | `phase1374-center-privacy` (3 tests) |
| Multipart sans Content-Length | Lecture en flux avec plafond ferme (`readCapped`), frontière d'origine conservée, erreur de flux = 400 | `phase1373-discord-center` (fragmenté, menteur, trop gros, déclaré trop grand) |

Constat confirmé de la seconde revue (corrigé) : une panne Discord passagère pendant la revérification faisait perdre l'annonce (restait « programmée »). Désormais : reprise avec temporisation, **6 tentatives au plus**, statut visible « tentative n sur 6, prochaine à … » dans le centre, puis `FAILED/discord_unavailable` ; l'état de l'annonce suit celui de l'exécution (`runner.finish`). Aucun double envoi : même nonce (test de plantage après envoi).

Risques acceptés et documentés : fenêtre de l'ordre de la seconde entre la dernière revérification et l'appel Discord (inévitable sans transaction Discord) ; pas de délai d'inactivité sur la lecture du flux (limité par le débit par utilisateur et le délai de l'hébergeur) ; pic mémoire du corps multipart de 3 à 4 fois le plafond ; modèles partagés conservés sans auteur après effacement (avertissement dans la simulation). **Aucun comportement n'a été validé avec un vrai Discord.**
