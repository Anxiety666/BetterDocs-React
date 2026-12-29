# Catalogue des automatisations SMART AUTOPILOT (39)

Généré par `apps/web/test/phase1377j-catalogue.test.ts` à partir du plan réel en mode **Complet** sur un faux Discord. Toutes les automatisations sont **désactivées par défaut** ; rien n’est envoyé avant votre validation du plan. Aucune mention collective (`@everyone`, rôle) n’est jamais ajoutée.

## Modes d’installation
- **Essentiel** : Notifications importantes seulement : ouvertures, alertes, incidents, tickets et candidatures.
- **Équilibré** : Configuration recommandée pour un clan : bilans hebdomadaires, opérations, suivi des membres, actualités.
- **Complet** : Toutes les automatisations utiles compatibles entre elles (rappels nominatifs et alertes quotidiennes inclus).

## Vue d’ensemble

| Automatisation | Clé | Mode minimal | Fréquence | Destination (salon proposé) | Accès |
| --- | --- | --- | --- | --- | --- |
| Bilan financier quotidien | `finance_daily` | Complet | Une fois par jour | #rapports-financiers (Gestion du clan) | réservé aux rôles autorisés |
| Rapport financier hebdomadaire | `finance_weekly` | Équilibré | Une fois par semaine | #rapports-financiers (Gestion du clan) | réservé aux rôles autorisés |
| Évolution de la trésorerie | `treasury_trend` | Équilibré | Une fois par semaine | #rapports-financiers (Gestion du clan) | réservé aux rôles autorisés |
| Classement des meilleures contributions | `top_contributors` | Complet | Une fois par semaine | #rapports-financiers (Gestion du clan) | réservé aux rôles autorisés |
| Suivi des objectifs de contribution | `goals_report` | Équilibré | Une fois par semaine | #rapports-financiers (Gestion du clan) | réservé aux rôles autorisés |
| Rappels d’objectif aux membres | `goals_reminders` | Complet | Une fois par semaine | à décider | — |
| Alertes de retrait important ou inhabituel | `finance_alerts` | Essentiel | Vérification toutes les 15 minutes ; message seulement s’il y a une alerte | #rapports-financiers (Gestion du clan) | réservé aux rôles autorisés |
| Membres qui n’ont jamais utilisé le site | `members_never_logged` | Complet | Une fois par semaine | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Suivi des recrues et évaluation | `recruits_followup` | Équilibré | Une fois par jour | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Inactivité constatée sur la plateforme | `members_inactivity` | Équilibré | Une fois par semaine | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Rapport périodique de l’état-major | `staff_report` | Équilibré | Une fois par semaine | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Candidatures en attente | `community_applications` | Essentiel | Une fois par jour | #recrutement (Communauté) | réservé aux rôles autorisés |
| Tickets en retard ou urgents | `community_tickets` | Essentiel | Toutes les heures, seulement s’il y a un ticket à signaler | #suivi-des-tickets (Communauté) | réservé aux rôles autorisés |
| Bilan hebdomadaire des arrivées | `community_welcome` | Équilibré | Une fois par semaine | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Intégrations non terminées | `community_onboarding` | Complet | Une fois par jour | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Récapitulatif des prochaines opérations | `events_digest` | Essentiel | Une fois par semaine | #opérations-à-venir (Opérations) | réservé aux rôles autorisés |
| Rappel d’inscription aux opérations | `events_signup_reminder` | Complet | Vérification toutes les heures | à décider | — |
| Opérations proches avec trop peu de participants | `events_low_participation` | Essentiel | Vérification toutes les heures | #comptes-rendus (Opérations) | réservé aux rôles autorisés |
| Bilan des participations | `events_attendance_summary` | Équilibré | Vérification toutes les 30 minutes ; une seule publication par opération | #comptes-rendus (Opérations) | réservé aux rôles autorisés |
| Nouveau serveur ouvert | `game_server_opened` | Essentiel | Vérification toutes les 10 minutes | #état-des-serveurs (Informations) | public en lecture seule |
| Ouverture de serveur imminente | `game_opening_soon` | Essentiel | Vérification chaque minute (nécessaire pour respecter le délai) | #alertes-ouverture (Informations) | public en lecture seule |
| Alerte avant le Wipe estimé | `game_wipe_estimate` | Équilibré | Vérification toutes les 30 minutes | #départs-collectifs (Opérations) | réservé aux rôles autorisés |
| Fermeture du serveur du clan | `game_clan_server_closed` | Essentiel | Vérification toutes les 5 minutes | #notifications-administratives (Gestion du clan) | réservé aux rôles autorisés |
| Nouvelles mises à jour du jeu | `game_news` | Équilibré | Vérification toutes les 15 minutes | #actualités-rob-run (Informations) | public en lecture seule |
| Récapitulatif de l’état du jeu | `game_summary` | Complet | Une fois par jour | #actualités-rob-run (Informations) | public en lecture seule |
| Astuce ROB RUN du jour | `game_daily_tip` | Complet | Une fois par jour | #actualités-rob-run (Informations) | public en lecture seule |
| Fournisseurs de données indisponibles | `game_providers` | Équilibré | Vérification toutes les 10 minutes | #état-du-bot (Technique (accès restreint)) | réservé aux rôles autorisés |
| Alertes de déconnexion du bot | `tech_bot` | Essentiel | Vérification toutes les 5 minutes | #état-du-bot (Technique (accès restreint)) | réservé aux rôles autorisés |
| Alertes d’échec de synchronisation Discord | `tech_sync` | Essentiel | Vérification toutes les 10 minutes | #état-du-bot (Technique (accès restreint)) | réservé aux rôles autorisés |
| Alertes de notifications financières en échec | `tech_finance_failures` | Essentiel | Vérification toutes les 15 minutes | #alertes-techniques (Technique (accès restreint)) | réservé aux rôles autorisés |
| Rapport mensuel du clan | `clan_monthly_report` | Complet | Une fois par mois | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Classement hebdomadaire de progression | `leaderboard_weekly` | Complet | Une fois par semaine | #classements-et-objectifs (Progression) | réservé aux rôles autorisés |
| Classement mensuel de progression | `leaderboard_monthly` | Complet | Une fois par mois | #classements-et-objectifs (Progression) | réservé aux rôles autorisés |
| Point sur les objectifs collectifs | `collective_goals_summary` | Complet | Une fois par semaine | #classements-et-objectifs (Progression) | réservé aux rôles autorisés |
| Collecte volontaire des disponibilités | `availability_collection` | Complet | Une fois par semaine | #disponibilités (Opérations) | réservé aux rôles autorisés |
| Sondage communautaire | `community_poll` | Complet | Une fois par semaine | #sondages (Communauté) | public en lecture seule |
| Rapport de fonctionnement du bot | `tech_bot_report` | Équilibré | Une fois par semaine | #état-du-bot (Technique (accès restreint)) | réservé aux rôles autorisés |
| Revue hebdomadaire du recrutement | `community_recruitment_review` | Équilibré | Une fois par semaine | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |
| Synthèse hebdomadaire des tickets | `community_tickets_summary` | Équilibré | Une fois par semaine | #bilans-hebdomadaires (Gestion du clan) | réservé aux rôles autorisés |

## Détail de chaque automatisation

### Bilan financier quotidien (`finance_daily`)

- **Pourquoi** : Bilan chaque soir : utile en période d’activité intense, bruyant sinon.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par jour
- **Planification** : Tous les soirs à 21 h (heure de Paris), après les sessions de jeu
- **Seuils** : Aucun seuil : le bilan est toujours publié.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par jour. (plafond général : 10 messages par salon et par heure)
- **Destination** : #rapports-financiers — Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.
- **État dans le plan** : blocked
- **Messages par jour** : 1 (programmés)

> **Exemple — Bilan financier quotidien** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - 🏦 Solde de la banque : 1 250 000 pièces
> - Rapporté : 120 000 pièces 14 opération(s)
> - Dépensé : 45 000 pièces 6 opération(s)
> - Variation : +75 000 pièces

### Rapport financier hebdomadaire (`finance_weekly`)

- **Pourquoi** : Le bilan hebdomadaire suffit à suivre la banque sans bruit.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le lundi à 9 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #rapports-financiers — Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Rapport financier hebdomadaire** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - 🏦 Solde de la banque : 1 250 000 pièces
> - Rapporté : 620 000 pièces +9 % vs semaine précédente
> - Dépensé : 210 000 pièces +12 % vs semaine précédente
> - Variation : +410 000 pièces Semaine précédente : +380 000 pièces

### Évolution de la trésorerie (`treasury_trend`)

- **Pourquoi** : Tendance sur 7 jours, calculée à partir des écritures datées de la session active.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le lundi à 9 h 30, juste après le rapport hebdomadaire
- **Seuils** : Période suivie : 7 jours (14 ou 30 jours pour une vue plus lissée).
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #rapports-financiers — Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Évolution de la trésorerie** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Début de période : 1 000 000 pièces
> - Fin de période : 1 250 000 pièces
> - Variation : +250 000 pièces

### Classement des meilleures contributions (`top_contributors`)

- **Pourquoi** : Valorise les contributeurs ; classement sans montant individuel exposé hors du salon réservé.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le dimanche à 20 h (heure de Paris), avant la nouvelle semaine
- **Seuils** : Top 5 de la semaine en cours (3 à 10 membres ; semaine, mois ou session).
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #rapports-financiers — Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Classement des meilleures contributions** *(aperçu, valeurs fictives)*
> 🥇 Joueur A — **210 000 pièces**
> 🥈 Joueur B — **180 000 pièces**
> 🥉 Joueur C — **95 000 pièces**
> 
> Message d’exemple : les valeurs sont fictives.

### Suivi des objectifs de contribution (`goals_report`)

- **Pourquoi** : Suivi des objectifs de contribution une fois par semaine.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le dimanche à 18 h (heure de Paris)
- **Seuils** : Nombres seulement : les membres en retard ne sont pas nommés.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #rapports-financiers — Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Suivi des objectifs de contribution** *(aperçu, valeurs fictives)*
> Objectif collectif : 640 000 / 1 000 000 pièces (64 %)
> Rôle « Membres » : 7 membres sur 10 ont atteint l’objectif
> 
> Message d’exemple : les valeurs sont fictives.

### Rappels d’objectif aux membres (`goals_reminders`)

- **Pourquoi** : Rappels nominatifs : seulement après choix explicite des rôles.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le vendredi à 18 h (heure de Paris), avant le week-end
- **Seuils** : Rappeler quand 60 % de la période est écoulée.
- **Mentions** : Rôles rappelés : obligatoires (à choisir dans l’assistant).
- **Anti-spam** : Mentions explicites, jamais de mention collective. (plafond général : 10 messages par salon et par heure)
- **Destination** : à choisir par vous (aucune destination imposée)
- **État dans le plan** : à décider par vous (jamais activée automatiquement)
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Rappels d’objectif aux membres** *(aperçu, valeurs fictives)*
> Il reste du temps pour atteindre l’objectif de la semaine. Consultez votre fiche sur le site.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes de retrait important ou inhabituel (`finance_alerts`)

- **Pourquoi** : Retraits importants ou inhabituels : seule alerte financière qui ne peut pas attendre le bilan.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les 15 minutes ; message seulement s’il y a une alerte
- **Planification** : Toute la journée
- **Seuils** : Retrait inhabituel à partir de 5 fois la moyenne. Le seuil de retrait important est à définir selon l’économie de votre clan (aucune valeur n’est proposée).
- **Mentions** : Une mention de rôle (trésorerie) est possible mais facultative.
- **Anti-spam** : Seuil de déclenchement ; regroupement par exécution. (plafond général : 10 messages par salon et par heure)
- **Destination** : #rapports-financiers — Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.
- **État dans le plan** : blocked
- **Messages par jour** : 96 (maximum, seulement en cas d’alerte)

> **Exemple — Alertes de retrait important ou inhabituel** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Retrait : 500 000 pièces
> - Pourquoi : Au-dessus du seuil fixé
> - Référence : `ab12cd34ef`

### Membres qui n’ont jamais utilisé le site (`members_never_logged`)

- **Pourquoi** : Membres jamais connectés après le délai de grâce : suivi de fond.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le lundi à 10 h (heure de Paris)
- **Seuils** : Délai d’accueil : 7 jours.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Membres qui n’ont jamais utilisé le site** *(aperçu, valeurs fictives)*
> 3 membres ne se sont jamais connectés au site.
> • Joueur D
> • Joueur E
> • Joueur F
> 
> Message d’exemple : les valeurs sont fictives.

### Suivi des recrues et évaluation (`recruits_followup`)

- **Pourquoi** : Les recrues en période d’évaluation demandent un suivi régulier.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par jour
- **Planification** : Tous les jours à 10 h (heure de Paris)
- **Seuils** : Évaluation après 14 jours.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par jour, seulement s’il y a des recrues. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 1 (programmés)

> **Exemple — Suivi des recrues et évaluation** *(aperçu, valeurs fictives)*
> Joueur G est recrue depuis 14 jours : à évaluer par l’état-major. Aucun changement de rôle n’est fait automatiquement.
> 
> Message d’exemple : les valeurs sont fictives.

### Inactivité constatée sur la plateforme (`members_inactivity`)

- **Pourquoi** : Repère les membres inactifs sans les sanctionner.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le lundi à 10 h 30 (heure de Paris)
- **Seuils** : Inactivité à partir de 30 jours.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Inactivité constatée sur la plateforme** *(aperçu, valeurs fictives)*
> 2 membres ne se sont pas connectés au site depuis 30 jours (ce n’est pas l’activité en jeu).
> 
> Message d’exemple : les valeurs sont fictives.

### Rapport périodique de l’état-major (`staff_report`)

- **Pourquoi** : Synthèse hebdomadaire pour l’encadrement.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le lundi à 8 h 30 (heure de Paris), avant la journée
- **Seuils** : Inactivité à partir de 30 jours.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Rapport périodique de l’état-major** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Effectif : 42 membres
> - Recrues à évaluer : 2
> - Jamais connectés : 3
> - Inactifs sur le site : 4
> - Prochaines opérations : 2

### Candidatures en attente (`community_applications`)

- **Pourquoi** : Une candidature sans réponse décourage ; rappel quotidien seulement s’il y en a.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Une fois par jour
- **Planification** : Tous les jours à 10 h (heure de Paris)
- **Seuils** : En retard après 3 jours.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par jour au plus. (plafond général : 10 messages par salon et par heure)
- **Destination** : #recrutement — Candidatures en attente de réponse (responsables du recrutement).
- **État dans le plan** : blocked
- **Messages par jour** : 1 (programmés)

> **Exemple — Candidatures en attente** *(aperçu, valeurs fictives)*
> 4 candidature(s) à examiner : 1 attend depuis plus de 3 jour(s). Le détail se consulte dans le centre de recrutement du site.
> 
> Message d’exemple : les valeurs sont fictives.

### Tickets en retard ou urgents (`community_tickets`)

- **Pourquoi** : Les tickets en attente doivent être vus ; regroupés en un message horaire au plus.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Toutes les heures, seulement s’il y a un ticket à signaler
- **Planification** : Vérification toutes les 60 minutes
- **Seuils** : Délais définis par catégorie de ticket.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Au plus un message par heure. (plafond général : 10 messages par salon et par heure)
- **Destination** : #suivi-des-tickets — Rappel des tickets en attente (responsables des tickets). Les tickets eux-mêmes restent dans leurs salons privés.
- **État dans le plan** : blocked
- **Messages par jour** : 24 (maximum, seulement en cas d’alerte)

> **Exemple — Tickets en retard ou urgents** *(aperçu, valeurs fictives)*
> Tickets en retard ou urgents : n° 12, n° 15. Ce signalement n’est envoyé qu’une fois par ticket.
> 
> Message d’exemple : les valeurs sont fictives.

### Bilan hebdomadaire des arrivées (`community_welcome`)

- **Pourquoi** : Récapitulatif hebdomadaire des arrivées.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les lundis à 9 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Bilan hebdomadaire des arrivées** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Arrivées : 9
> - Départs : 3
> - Intégrations terminées : 7

### Intégrations non terminées (`community_onboarding`)

- **Pourquoi** : Relance de l’intégration après le délai d’attente.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par jour
- **Planification** : Tous les jours à 11 h (heure de Paris)
- **Seuils** : Délai de 3 jours après l’arrivée.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par jour, seulement s’il y a des cas. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 1 (programmés)

> **Exemple — Intégrations non terminées** *(aperçu, valeurs fictives)*
> 2 membres n’ont pas terminé l’intégration.
> • Joueur H
> • Joueur I
> 
> Message d’exemple : les valeurs sont fictives.

### Récapitulatif des prochaines opérations (`events_digest`)

- **Pourquoi** : Le programme de la semaine est l’information la plus utile pour les opérations.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Le dimanche à 18 h (heure de Paris)
- **Seuils** : Fenêtre de 7 jours.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #opérations-à-venir — Programme des opérations de la semaine (membres autorisés à voir les opérations).
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Récapitulatif des prochaines opérations** *(aperçu, valeurs fictives)*
> • samedi 12 décembre à 20:30 — Raid (6 présents sur 10)
> • dimanche 13 décembre à 18:00 — Escorte (3 présents)
> 
> Message d’exemple : les valeurs sont fictives.

### Rappel d’inscription aux opérations (`events_signup_reminder`)

- **Pourquoi** : Rappel nominatif avant une opération : seulement après choix des rôles.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Vérification toutes les heures
- **Planification** : Rappel 24 h avant l’opération
- **Seuils** : Rappeler 24 h avant.
- **Mentions** : Rôles rappelés : obligatoires.
- **Anti-spam** : Mentions explicites uniquement. (plafond général : 10 messages par salon et par heure)
- **Destination** : à choisir par vous (aucune destination imposée)
- **État dans le plan** : à décider par vous (jamais activée automatiquement)
- **Messages par jour** : 24 (maximum, seulement en cas d’alerte)

> **Exemple — Rappel d’inscription aux opérations** *(aperçu, valeurs fictives)*
> L’opération « Raid » commence demain à 20:30. Pensez à répondre sur le site ou dans le salon de l’opération.
> 
> Message d’exemple : les valeurs sont fictives.

### Opérations proches avec trop peu de participants (`events_low_participation`)

- **Pourquoi** : Prévient les responsables quand une opération manque de participants, avant qu’il soit trop tard.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les heures
- **Planification** : Alerte 12 h avant l’opération
- **Seuils** : Minimum de 3 participants confirmés.
- **Mentions** : Une mention du rôle organisateur est possible mais facultative.
- **Anti-spam** : Une alerte par opération. (plafond général : 10 messages par salon et par heure)
- **Destination** : #comptes-rendus — Comptes rendus de présence et alertes de faible participation (responsables d’opérations).
- **État dans le plan** : blocked
- **Messages par jour** : 24 (maximum, seulement en cas d’alerte)

> **Exemple — Opérations proches avec trop peu de participants** *(aperçu, valeurs fictives)*
> « Raid » commence dans **10 h** avec **1 présent** annoncé (minimum souhaité : 3).
> **Que faire :** relancez les inscriptions ou décalez l’opération depuis le site.
> 
> Message d’exemple : les valeurs sont fictives.

### Bilan des participations (`events_attendance_summary`)

- **Pourquoi** : Compte rendu de présence après chaque opération terminée.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Vérification toutes les 30 minutes ; une seule publication par opération
- **Planification** : Dès que les présences sont validées
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par opération. (plafond général : 10 messages par salon et par heure)
- **Destination** : #comptes-rendus — Comptes rendus de présence et alertes de faible participation (responsables d’opérations).
- **État dans le plan** : blocked
- **Messages par jour** : 48 (maximum, seulement en cas d’alerte)

> **Exemple — Bilan des participations** *(aperçu, valeurs fictives)*
> « Raid » : 6 présents, 1 absent sans prévenir.
> 
> Message d’exemple : les valeurs sont fictives.

### Nouveau serveur ouvert (`game_server_opened`)

- **Pourquoi** : Nouveaux serveurs : donnée publique, une seule annonce par serveur.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les 10 minutes
- **Planification** : De 8 h à minuit (heure de Paris) pour éviter les messages de nuit
- **Seuils** : Serveurs de moins de 6 heures, 5 au maximum par message.
- **Mentions** : Un rôle facultatif se mentionne plutôt sur « Ouverture imminente ».
- **Anti-spam** : Une annonce par serveur, plafond de serveurs par message. (plafond général : 10 messages par salon et par heure)
- **Destination** : #état-des-serveurs — Nouveaux serveurs de jeu ouverts (données publiques MetaForge).
- **État dans le plan** : ready
- **Messages par jour** : 144 (maximum, seulement en cas d’alerte)

> **Exemple — Nouveau serveur ouvert** *(aperçu, valeurs fictives)*
> • **Rocky Campos** — Europe, nouveaux joueurs, ouvert il y a 2 h
> • **Frosty Laguna** — Amérique du Nord, vétérans, ouvert il y a 1 h
> 
> Message d’exemple : les valeurs sont fictives.

### Ouverture de serveur imminente (`game_opening_soon`)

- **Pourquoi** : Alerte avant l’ouverture planifiée d’une région ; jamais d’heure inventée.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification chaque minute (nécessaire pour respecter le délai)
- **Planification** : Alerte 5 minutes avant l’ouverture planifiée
- **Seuils** : Prévenir 5 minutes avant ; les deux régions suivies (à restreindre à la vôtre si besoin).
- **Mentions** : Un rôle « joueurs » peut être mentionné (un seul, choisi par vous).
- **Anti-spam** : Une alerte par ouverture planifiée. (plafond général : 10 messages par salon et par heure)
- **Destination** : #alertes-ouverture — Alerte avant l’ouverture planifiée d’une région (d’après l’horaire annoncé par MetaForge).
- **État dans le plan** : ready
- **Messages par jour** : 240 (maximum, seulement en cas d’alerte)

> **Exemple — Ouverture de serveur imminente** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Région : Europe
> - Ouverture prévue : ce soir à 18:00 (heure de Paris)
> - Compte à rebours : dans 5 min

### Alerte avant le Wipe estimé (`game_wipe_estimate`)

- **Pourquoi** : Estimation de Wipe étiquetée comme telle ; aide à planifier le départ.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Vérification toutes les 30 minutes
- **Planification** : Alerte à moins de 24 h de l’estimation
- **Seuils** : Prévenir 24 h avant (jusqu’à 72 h pour un départ organisé).
- **Mentions** : Facultative.
- **Anti-spam** : Un message par échéance. (plafond général : 10 messages par salon et par heure)
- **Destination** : #départs-collectifs — Estimation du prochain Wipe et départs collectifs planifiés.
- **État dans le plan** : blocked
- **Messages par jour** : 48 (maximum, seulement en cas d’alerte)

> **Exemple — Alerte avant le Wipe estimé** *(aperçu, valeurs fictives)*
> Le serveur du clan (Lone Springs) devrait fermer vers samedi 18:00 : ESTIMATION d’après la durée de vie des serveurs déjà fermés, pas une date annoncée.
> 
> Message d’exemple : les valeurs sont fictives.

### Fermeture du serveur du clan (`game_clan_server_closed`)

- **Pourquoi** : Le serveur du clan fermé exige une décision rapide de l’encadrement.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les 5 minutes
- **Planification** : Dès la détection
- **Seuils** : Aucun seuil.
- **Mentions** : Mention du rôle de direction conseillée (facultative).
- **Anti-spam** : Une alerte par fermeture. (plafond général : 10 messages par salon et par heure)
- **Destination** : #notifications-administratives — Notifications administratives du clan (serveur du clan fermé, etc.).
- **État dans le plan** : blocked
- **Messages par jour** : 240 (maximum, seulement en cas d’alerte)

> **Exemple — Fermeture du serveur du clan** *(aperçu, valeurs fictives)*
> Le serveur du clan (Lone Springs) est constaté fermé. Aucune remise à zéro financière n’a été lancée : un administrateur principal doit décider.
> 
> Message d’exemple : les valeurs sont fictives.

### Nouvelles mises à jour du jeu (`game_news`)

- **Pourquoi** : Actualités du jeu ; en mode équilibré, seules les mises à jour sont suivies.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Vérification toutes les 15 minutes
- **Planification** : Dès la publication
- **Seuils** : Actualités et mises à jour (activez « seulement les mises à jour » pour réduire le bruit).
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Une publication par actualité. (plafond général : 10 messages par salon et par heure)
- **Destination** : #actualités-rob-run — Actualités, mises à jour du jeu, récapitulatif et astuce du jour (sources publiques).
- **État dans le plan** : ready
- **Messages par jour** : 96 (maximum, seulement en cas d’alerte)

> **Exemple — Nouvelles mises à jour du jeu** *(aperçu, valeurs fictives)*
> **Mise à jour 1.2** — Correctifs et équilibrage des armes.
> Publication originale : lien dans le message.
> 
> Message d’exemple : les valeurs sont fictives.

### Récapitulatif de l’état du jeu (`game_summary`)

- **Pourquoi** : Récapitulatif quotidien des serveurs.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par jour
- **Planification** : Tous les jours à 19 h (heure de Paris), avant la soirée de jeu
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par jour. (plafond général : 10 messages par salon et par heure)
- **Destination** : #actualités-rob-run — Actualités, mises à jour du jeu, récapitulatif et astuce du jour (sources publiques).
- **État dans le plan** : ready
- **Messages par jour** : 1 (programmés)

> **Exemple — Récapitulatif de l’état du jeu** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Joueurs sur Steam : 234 000
> - Sur 24 h : +3,2 %
> - Serveurs ouverts : 467
> - Serveur du clan : Lone Springs

### Astuce ROB RUN du jour (`game_daily_tip`)

- **Pourquoi** : Astuce du jour tirée de fiches publiées.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par jour
- **Planification** : Tous les jours à 18 h (heure de Paris)
- **Seuils** : Toutes catégories et difficultés ; une astuce par jour.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par jour. (plafond général : 10 messages par salon et par heure)
- **Destination** : #actualités-rob-run — Actualités, mises à jour du jeu, récapitulatif et astuce du jour (sources publiques).
- **État dans le plan** : ready
- **Messages par jour** : 1 (programmés)

> **Exemple — Astuce ROB RUN du jour** *(aperçu, valeurs fictives)*
> **Repérer avant de braquer**
> Observer les patrouilles et les issues avant d’entrer évite la plupart des échecs.
> 
> Fiche : « Exemple d’astuce » — niveau Débutant
> Source : encyclopédie ROB RUN du clan
> 
> Message d’exemple : les valeurs sont fictives.

### Fournisseurs de données indisponibles (`game_providers`)

- **Pourquoi** : Signale une source de données (MetaForge, Steam) indisponible.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Vérification toutes les 10 minutes
- **Planification** : Alerte après 30 minutes d’indisponibilité
- **Seuils** : Indisponible depuis 30 minutes ou plus.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Une alerte par incident. (plafond général : 10 messages par salon et par heure)
- **Destination** : #état-du-bot — État du bot, de la synchronisation et des sources de données.
- **État dans le plan** : blocked
- **Messages par jour** : 144 (maximum, seulement en cas d’alerte)

> **Exemple — Fournisseurs de données indisponibles** *(aperçu, valeurs fictives)*
> MetaForge ne répond plus depuis 45 minutes : les informations affichées sont périmées.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes de déconnexion du bot (`tech_bot`)

- **Pourquoi** : Le bot arrêté ne peut pas s’alerter lui-même : l’interruption est constatée au redémarrage.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les 5 minutes
- **Planification** : Alerte après 10 minutes sans signal
- **Seuils** : Interruption de 10 minutes ou plus (réduit les fausses alertes lors d’un redémarrage).
- **Mentions** : Mention du rôle technique conseillée (facultative).
- **Anti-spam** : Une alerte par incident. (plafond général : 10 messages par salon et par heure)
- **Destination** : #état-du-bot — État du bot, de la synchronisation et des sources de données.
- **État dans le plan** : blocked
- **Messages par jour** : 240 (maximum, seulement en cas d’alerte)

> **Exemple — Alertes de déconnexion du bot** *(aperçu, valeurs fictives)*
> Le bot a été interrompu pendant **12 minutes** puis redémarré.
> **Que faire :** vérifiez l’hébergement du bot ; aucune donnée n’est perdue.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes d’échec de synchronisation Discord (`tech_sync`)

- **Pourquoi** : Synchronisation des rôles en échec prolongé : les droits du site deviennent « non vérifiés ».
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les 10 minutes
- **Planification** : Alerte après 15 minutes d’échec
- **Seuils** : Échec depuis 15 minutes ou plus.
- **Mentions** : Mention du rôle technique conseillée (facultative).
- **Anti-spam** : Une alerte par incident. (plafond général : 10 messages par salon et par heure)
- **Destination** : #état-du-bot — État du bot, de la synchronisation et des sources de données.
- **État dans le plan** : blocked
- **Messages par jour** : 144 (maximum, seulement en cas d’alerte)

> **Exemple — Alertes d’échec de synchronisation Discord** *(aperçu, valeurs fictives)*
> La synchronisation Discord échoue depuis **20 minutes**.
> **Que faire :** contrôlez les droits du bot sur le serveur puis relancez la synchronisation.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes de notifications financières en échec (`tech_finance_failures`)

- **Pourquoi** : Échecs répétés des notifications financières.
- **Mode minimal** : Essentiel
- **Fréquence recommandée** : Vérification toutes les 15 minutes
- **Planification** : Alerte dès le premier échec
- **Seuils** : Seuil : 1 échec.
- **Mentions** : Mention du rôle technique conseillée (facultative).
- **Anti-spam** : Une alerte par seuil franchi. (plafond général : 10 messages par salon et par heure)
- **Destination** : #alertes-techniques — Alertes techniques et erreurs d’automatisation.
- **État dans le plan** : blocked
- **Messages par jour** : 96 (maximum, seulement en cas d’alerte)

> **Exemple — Alertes de notifications financières en échec** *(aperçu, valeurs fictives)*
> **2 notifications financières** n’ont pas pu être publiées. Les opérations restent enregistrées.
> **Que faire :** vérifiez le salon choisi dans Configuration et les droits du bot dessus.
> 
> Message d’exemple : les valeurs sont fictives.

### Rapport mensuel du clan (`clan_monthly_report`)

- **Pourquoi** : Bilan mensuel agrégé pour l’état-major : utile en complément du bilan hebdomadaire.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par mois
- **Planification** : Le 1er de chaque mois à 9 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par mois. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.03333333333333333 (programmés)

> **Exemple — Rapport mensuel du clan** *(aperçu, valeurs fictives)*
> Nombres agrégés du mois écoulé. Aucun nom, aucun message, aucun montant.
> 
> Message d’exemple : les valeurs sont fictives.
> - Arrivées / départs : 24 / 9
> - Opérations tenues : 12
> - Présences validées : 88
> - Tickets ouverts : 14
> - Candidatures reçues : 7

### Classement hebdomadaire de progression (`leaderboard_weekly`)

- **Pourquoi** : Classement festif d’expérience publique ; ne remplace aucun bilan.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les lundis à 18 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #classements-et-objectifs — Classements d’expérience publique et objectifs collectifs. Réservé aux rôles qui consultent les profils.
- **État dans le plan** : ready
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Classement hebdomadaire de progression** *(aperçu, valeurs fictives)*
> **1.** Joueur A — 420 points
> **2.** Joueur B — 380 points
> **3.** Joueur C — 310 points
> 
> Message d’exemple : les valeurs sont fictives.

### Classement mensuel de progression (`leaderboard_monthly`)

- **Pourquoi** : Palmarès mensuel ; à choisir à la place du classement hebdomadaire si le salon est calme.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par mois
- **Planification** : Le 1er de chaque mois à 18 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par mois. (plafond général : 10 messages par salon et par heure)
- **Destination** : #classements-et-objectifs — Classements d’expérience publique et objectifs collectifs. Réservé aux rôles qui consultent les profils.
- **État dans le plan** : ready
- **Messages par jour** : 0.03333333333333333 (programmés)

> **Exemple — Classement mensuel de progression** *(aperçu, valeurs fictives)*
> **1.** Joueur A — 1 650 points
> **2.** Joueur B — 1 420 points
> **3.** Joueur C — 1 210 points
> 
> Message d’exemple : les valeurs sont fictives.

### Point sur les objectifs collectifs (`collective_goals_summary`)

- **Pourquoi** : Point sur les objectifs collectifs non financiers.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les mercredis à 18 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine, seulement s’il y a des objectifs. (plafond général : 10 messages par salon et par heure)
- **Destination** : #classements-et-objectifs — Classements d’expérience publique et objectifs collectifs. Réservé aux rôles qui consultent les profils.
- **État dans le plan** : ready
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Point sur les objectifs collectifs** *(aperçu, valeurs fictives)*
> • **Mille opérations ensemble** — 640 / 1 000 (64 %)
> • **Dix recrues intégrées** — 7 / 10 (70 %)
> 
> Message d’exemple : les valeurs sont fictives.

### Collecte volontaire des disponibilités (`availability_collection`)

- **Pourquoi** : Invitation facultative à déclarer ses disponibilités ; compte seulement, aucun détail.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les vendredis à 18 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #disponibilités — Invitation à déclarer ses disponibilités (compte agrégé, aucun détail individuel). Réservé aux rôles qui répondent aux opérations.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Collecte volontaire des disponibilités** *(aperçu, valeurs fictives)*
> 18 membre(s) sur 42 ont déjà indiqué leurs disponibilités. C’est facultatif.
> 
> Message d’exemple : les valeurs sont fictives.

### Sondage communautaire (`community_poll`)

- **Pourquoi** : Sondage natif à thème fixe, utile seulement si le clan aime voter.
- **Mode minimal** : Complet
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les jeudis à 18 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un sondage par semaine au plus. (plafond général : 10 messages par salon et par heure)
- **Destination** : #sondages — Sondages du clan (gabarits neutres, aucune donnée du clan).
- **État dans le plan** : ready
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Sondage communautaire** *(aperçu, valeurs fictives)*
> Quelle activité privilégier cette semaine ?
> 
> Votez avec le sondage ci-dessous (72 h).
> 
> Message d’exemple : les valeurs sont fictives.

### Rapport de fonctionnement du bot (`tech_bot_report`)

- **Pourquoi** : Bilan hebdomadaire du fonctionnement du bot, en nombres.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les lundis à 8 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #état-du-bot — État du bot, de la synchronisation et des sources de données.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Rapport de fonctionnement du bot** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - État actuel : Connecté
> - Messages envoyés : 96
> - Échecs : 1
> - Incidents techniques : 0

### Revue hebdomadaire du recrutement (`community_recruitment_review`)

- **Pourquoi** : Bilan hebdomadaire du recrutement (nombres, aucun candidat).
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les lundis à 10 h 30 (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Revue hebdomadaire du recrutement** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Reçues : 6
> - Acceptées : 3
> - Refusées : 1
> - En attente : 2
> - Délai moyen de réponse : 18 h

### Synthèse hebdomadaire des tickets (`community_tickets_summary`)

- **Pourquoi** : Synthèse hebdomadaire agrégée, catégories confidentielles exclues.
- **Mode minimal** : Équilibré
- **Fréquence recommandée** : Une fois par semaine
- **Planification** : Tous les lundis à 11 h (heure de Paris)
- **Seuils** : Aucun seuil.
- **Mentions** : Aucune mention nécessaire.
- **Anti-spam** : Un message par semaine. (plafond général : 10 messages par salon et par heure)
- **Destination** : #bilans-hebdomadaires — Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.
- **État dans le plan** : blocked
- **Messages par jour** : 0.14285714285714285 (programmés)

> **Exemple — Synthèse hebdomadaire des tickets** *(aperçu, valeurs fictives)*
> Message d’exemple : les valeurs sont fictives.
> - Ouverts : 9
> - Clôturés : 8
> - En cours : 3
> - Première réponse (moyenne) : 42 min
