# Audit de l'existant avant COMMAND CENTER (phase 13.4)

Règle de la phase : **ne créer aucun second système** pour ce qui existe. Le centre de commandement réunit et connecte les briques ci-dessous ; ses nouvelles tables sont des **extensions 1:1 ou 1:n** des objets existants.

| Domaine | Existant (à réutiliser) | Manque identifié → ajouté en 13.4 |
|---|---|---|
| Opérations et événements | `ClanEvent` (titre, description, objectif, début/fin, durée, places, organisateur, version, statut OPEN/CANCELLED), `ClanEventParticipation` (réponse PRESENT/ABSENT/MAYBE **et** présence réelle ATTENDED/NO_SHOW), rôles ciblés, publication Discord (`ClanEventDiscord`), rappels (`ClanEventReminder`), avis (`ClanEventNotice`), fuseau Europe/Paris (`events/time.ts`), services `createEvent/updateEvent/cancelEvent/respondToEvent/markAttendance` | cycle de vie détaillé, type, difficulté, prérequis, budget virtuel estimé, briefing/débriefing, objectifs, checklist, remplaçants, escouades → table `OperationPlan` (1:1) + tables filles |
| Départs collectifs | `WipeDeparture` (1:1 avec un `ClanEvent`), `departures/*` (planifier, annoncer, estimation), `WipeSettings`, `/admin/depart-collectif`, `/wipe` | centre de préparation (compte à rebours, checklists, équipes, historique) construit **sur** ces tables, sans en créer d'autre |
| Wipe financier | `sessions/wipe.ts` (deux administrateurs principaux) | **Rien** : jamais déclenché ni touché par le centre de commandement |
| STRATEGY et équipements | `strategy/calculators.ts` (calculs purs), compositions d'équipement (lien sans état), `GameAsset` (catalogue central 482 objets, identifiants, images conditionnées à la licence), fiches publiées `Knowledge*` | association d'une composition à une opération (`OperationLoadoutItem` par **identifiant d'objet**), inventaire déclaré par le membre (`MemberGear`), calcul des manques |
| Finances | contributions, banque, sessions de jeu (isolées) | seulement **lecture**, et uniquement pour `contributions.view` (résultat financier du débriefing, budget virtuel estimé : jamais d'écriture) |
| Automatisations | `automation/*` (26 cartes, modèles `presets.ts`, exécuteur, salons vérifiés, désactivé par défaut), rappels privés (`reminders/*`) | 4 modèles d'automatisation COMMAND CENTER, désactivés par défaut |
| Notifications | `ClanEventNotice`, `FinancialNotification`, `ProgressionNotice` (files persistantes, nonce, reprise sans doublon) | rien de nouveau : les inscriptions/annulations réutilisent les avis existants |
| Progression | `progression/*` : `event.attended` / `event.departure` sur **présence réelle** (`ATTENDED`), plancher de participants, anti-fractionnement, annulation d'opération = XP annulé | aucune nouvelle règle d'XP : le centre de commandement ne fait que **marquer la présence** par le service existant ; les tâches (missions) ne donnent **aucune** XP |
| Membres et permissions | catalogue de 45 permissions, `events.view|respond|create|update|manage`, `members.view` | **aucune permission nouvelle** : lecture = `events.view` ; disponibilités, inventaire, missions personnelles = `events.respond` ; planification, escouades, missions, briefing = `events.update` ; modèles, catégories, réglages = `events.manage` ; finances du débriefing = `contributions.view` |
| Assistant | `assistant/*` (moteur à règles, aucune IA payante), intentions déterministes | nouvelles intentions **lecture seule** (opérations de la semaine, ce qui manque, disponibilités déclarées, prochain Wipe) |
| Discord | 34 commandes dont `/operations`-like, `/wipe`, boutons d'inscription synchronisés (`ClanEventDiscord`) | commandes de consultation : `/commandement`, `/escouade`, `/disponibilite`, `/mission` ; le bouton d'inscription existant reste la source unique |

## Principes retenus

1. **Une source de vérité par donnée** : l'inscription vit dans `ClanEventParticipation` (site, Discord et ICS la lisent) ; la présence réelle dans `attendance`.
2. **Extensions additives** : une migration additive unique, aucune colonne retirée, aucune table existante modifiée ; droits PostgreSQL explicites ; le bot n'écrit pas dans les tables du centre de commandement (sauf via les services existants d'inscription).
3. **Aucune surveillance** : les disponibilités sont **déclarées** par le membre (jamais déduites de Discord) ; seul le membre voit ses créneaux détaillés ; les responsables voient des agrégats (nombre de disponibles par créneau, noms uniquement des membres qui ont accepté d'être listés).
4. **Aucun rôle ni permission n'est modifié** par une fonction d'escouade.
5. **Aucune écriture financière**, aucun Wipe, aucune remise à zéro de saison.
