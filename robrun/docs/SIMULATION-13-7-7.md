# Simulation SMART AUTOPILOT (faux Discord, aucune action réelle)

Généré par `apps/web/test/phase1377i-simulation.test.ts` (`AUTOPILOT_SIM_DUMP=docs/SIMULATION-13-7-7.md npx vitest run apps/web/test/phase1377i-simulation.test.ts`). Le test échoue si une étape ne se déroule pas comme décrit.


## 1. Le serveur avant installation

- #discussions
- #général

## 2. Analyse par AUTOPILOT (lecture seule)

Salons lus : 2. Salons à créer : 13, à réutiliser : 0. Contradictions : 0.

## 3. Plan recommandé : catégories et salons proposés

- Catégorie « INFORMATIONS » (à créer)
- Catégorie « OPÉRATIONS » (à créer)
- Catégorie « COMMUNAUTÉ » (à créer)
- Catégorie « GESTION DU CLAN » (à créer)
- Catégorie « TECHNIQUE — ACCÈS RESTREINT » (à créer)
- #état-des-serveurs — create (public) — 1 automatisation(s)
- #alertes-ouverture — create (public) — 1 automatisation(s)
- #actualités-rob-run — create (public) — 1 automatisation(s)
- #opérations-à-venir — create (réservé) — 1 automatisation(s)
- #départs-collectifs — create (réservé) — 1 automatisation(s)
- #comptes-rendus — create (réservé) — 2 automatisation(s)
- #progression-du-clan — optional (public) — 0 automatisation(s)
- #bienvenue — optional (public) — 0 automatisation(s)
- #règlement — optional (public) — 0 automatisation(s)
- #suivi-des-tickets — create (réservé) — 1 automatisation(s)
- #recrutement — create (réservé) — 1 automatisation(s)
- #rapports-financiers — create (réservé) — 4 automatisation(s)
- #bilans-hebdomadaires — create (réservé) — 6 automatisation(s)
- #notifications-administratives — create (réservé) — 1 automatisation(s)
- #état-du-bot — create (réservé) — 4 automatisation(s)
- #alertes-techniques — create (réservé) — 1 automatisation(s)

## 4. Automatisations configurées et aperçu de chaque publication

### Rapport financier hebdomadaire (ready) — Une fois par semaine
Planification : Le lundi à 9 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Rapport financier hebdomadaire**
> Message d’exemple : les valeurs sont fictives.

### Évolution de la trésorerie (ready) — Une fois par semaine
Planification : Le lundi à 9 h 30, juste après le rapport hebdomadaire. Mention : Aucune mention nécessaire..

> **Exemple — Évolution de la trésorerie**
> Message d’exemple : les valeurs sont fictives.

### Suivi des objectifs de contribution (ready) — Une fois par semaine
Planification : Le dimanche à 18 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Suivi des objectifs de contribution**
> Objectif collectif : 640 000 / 1 000 000 pièces (64 %)
> Rôle « Membres » : 7 membres sur 10 ont atteint l’objectif
> 
> Message d’exemple : les valeurs sont fictives.

### Rappels d’objectif aux membres (decision) — Une fois par semaine
Planification : Le vendredi à 18 h (heure de Paris), avant le week-end. Mention : Rôles rappelés : obligatoires (à choisir dans l’assistant)..

> **Exemple — Rappels d’objectif aux membres**
> Il reste du temps pour atteindre l’objectif de la semaine. Consultez votre fiche sur le site.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes de retrait important ou inhabituel (ready) — Vérification toutes les 15 minutes ; message seulement s’il y a une alerte
Planification : Toute la journée. Mention : Une mention de rôle (trésorerie) est possible mais facultative..

> **Exemple — Alertes de retrait important ou inhabituel**
> Message d’exemple : les valeurs sont fictives.

### Suivi des recrues et évaluation (ready) — Une fois par jour
Planification : Tous les jours à 10 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Suivi des recrues et évaluation**
> Joueur G est recrue depuis 14 jours : à évaluer par l’état-major. Aucun changement de rôle n’est fait automatiquement.
> 
> Message d’exemple : les valeurs sont fictives.

### Inactivité constatée sur la plateforme (ready) — Une fois par semaine
Planification : Le lundi à 10 h 30 (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Inactivité constatée sur la plateforme**
> 2 membres ne se sont pas connectés au site depuis 30 jours (ce n’est pas l’activité en jeu).
> 
> Message d’exemple : les valeurs sont fictives.

### Rapport périodique de l’état-major (ready) — Une fois par semaine
Planification : Le lundi à 8 h 30 (heure de Paris), avant la journée. Mention : Aucune mention nécessaire..

> **Exemple — Rapport périodique de l’état-major**
> Message d’exemple : les valeurs sont fictives.

### Candidatures en attente (ready) — Une fois par jour
Planification : Tous les jours à 10 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Candidatures en attente**
> 4 candidature(s) à examiner : 1 attend depuis plus de 3 jour(s). Le détail se consulte dans le centre de recrutement du site.
> 
> Message d’exemple : les valeurs sont fictives.

### Tickets en retard ou urgents (ready) — Toutes les heures, seulement s’il y a un ticket à signaler
Planification : Vérification toutes les 60 minutes. Mention : Aucune mention nécessaire..

> **Exemple — Tickets en retard ou urgents**
> Tickets en retard ou urgents : n° 12, n° 15. Ce signalement n’est envoyé qu’une fois par ticket.
> 
> Message d’exemple : les valeurs sont fictives.

### Bilan hebdomadaire des arrivées (ready) — Une fois par semaine
Planification : Tous les lundis à 9 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Bilan hebdomadaire des arrivées**
> Message d’exemple : les valeurs sont fictives.

### Récapitulatif des prochaines opérations (ready) — Une fois par semaine
Planification : Le dimanche à 18 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Récapitulatif des prochaines opérations**
> • samedi 12 décembre à 20:30 — Raid (6 présents sur 10)
> • dimanche 13 décembre à 18:00 — Escorte (3 présents)
> 
> Message d’exemple : les valeurs sont fictives.

### Rappel d’inscription aux opérations (decision) — Vérification toutes les heures
Planification : Rappel 24 h avant l’opération. Mention : Rôles rappelés : obligatoires..

> **Exemple — Rappel d’inscription aux opérations**
> L’opération « Raid » commence demain à 20:30. Pensez à répondre sur le site ou dans le salon de l’opération.
> 
> Message d’exemple : les valeurs sont fictives.

### Opérations proches avec trop peu de participants (ready) — Vérification toutes les heures
Planification : Alerte 12 h avant l’opération. Mention : Une mention du rôle organisateur est possible mais facultative..

> **Exemple — Opérations proches avec trop peu de participants**
> « Raid » commence dans **10 h** avec **1 présent** annoncé (minimum souhaité : 3).
> **Que faire :** relancez les inscriptions ou décalez l’opération depuis le site.
> 
> Message d’exemple : les valeurs sont fictives.

### Bilan des participations (ready) — Vérification toutes les 30 minutes ; une seule publication par opération
Planification : Dès que les présences sont validées. Mention : Aucune mention nécessaire..

> **Exemple — Bilan des participations**
> « Raid » : 6 présents, 1 absent sans prévenir.
> 
> Message d’exemple : les valeurs sont fictives.

### Nouveau serveur ouvert (ready) — Vérification toutes les 10 minutes
Planification : De 8 h à minuit (heure de Paris) pour éviter les messages de nuit. Mention : Un rôle facultatif se mentionne plutôt sur « Ouverture imminente »..

> **Exemple — Nouveau serveur ouvert**
> • **Rocky Campos** — Europe, nouveaux joueurs, ouvert il y a 2 h
> • **Frosty Laguna** — Amérique du Nord, vétérans, ouvert il y a 1 h
> 
> Message d’exemple : les valeurs sont fictives.

### Ouverture de serveur imminente (ready) — Vérification chaque minute (nécessaire pour respecter le délai)
Planification : Alerte 5 minutes avant l’ouverture planifiée. Mention : Un rôle « joueurs » peut être mentionné (un seul, choisi par vous)..

> **Exemple — Ouverture de serveur imminente**
> Message d’exemple : les valeurs sont fictives.

### Alerte avant le Wipe estimé (ready) — Vérification toutes les 30 minutes
Planification : Alerte à moins de 24 h de l’estimation. Mention : Facultative..

> **Exemple — Alerte avant le Wipe estimé**
> Le serveur du clan (Lone Springs) devrait fermer vers samedi 18:00 : ESTIMATION d’après la durée de vie des serveurs déjà fermés, pas une date annoncée.
> 
> Message d’exemple : les valeurs sont fictives.

### Fermeture du serveur du clan (ready) — Vérification toutes les 5 minutes
Planification : Dès la détection. Mention : Mention du rôle de direction conseillée (facultative)..

> **Exemple — Fermeture du serveur du clan**
> Le serveur du clan (Lone Springs) est constaté fermé. Aucune remise à zéro financière n’a été lancée : un administrateur principal doit décider.
> 
> Message d’exemple : les valeurs sont fictives.

### Nouvelles mises à jour du jeu (ready) — Vérification toutes les 15 minutes
Planification : Dès la publication. Mention : Aucune mention nécessaire..

> **Exemple — Nouvelles mises à jour du jeu**
> **Mise à jour 1.2** — Correctifs et équilibrage des armes.
> Publication originale : lien dans le message.
> 
> Message d’exemple : les valeurs sont fictives.

### Fournisseurs de données indisponibles (ready) — Vérification toutes les 10 minutes
Planification : Alerte après 30 minutes d’indisponibilité. Mention : Aucune mention nécessaire..

> **Exemple — Fournisseurs de données indisponibles**
> MetaForge ne répond plus depuis 45 minutes : les informations affichées sont périmées.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes de déconnexion du bot (ready) — Vérification toutes les 5 minutes
Planification : Alerte après 10 minutes sans signal. Mention : Mention du rôle technique conseillée (facultative)..

> **Exemple — Alertes de déconnexion du bot**
> Le bot a été interrompu pendant **12 minutes** puis redémarré.
> **Que faire :** vérifiez l’hébergement du bot ; aucune donnée n’est perdue.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes d’échec de synchronisation Discord (ready) — Vérification toutes les 10 minutes
Planification : Alerte après 15 minutes d’échec. Mention : Mention du rôle technique conseillée (facultative)..

> **Exemple — Alertes d’échec de synchronisation Discord**
> La synchronisation Discord échoue depuis **20 minutes**.
> **Que faire :** contrôlez les droits du bot sur le serveur puis relancez la synchronisation.
> 
> Message d’exemple : les valeurs sont fictives.

### Alertes de notifications financières en échec (ready) — Vérification toutes les 15 minutes
Planification : Alerte dès le premier échec. Mention : Mention du rôle technique conseillée (facultative)..

> **Exemple — Alertes de notifications financières en échec**
> **2 notifications financières** n’ont pas pu être publiées. Les opérations restent enregistrées.
> **Que faire :** vérifiez le salon choisi dans Configuration et les droits du bot dessus.
> 
> Message d’exemple : les valeurs sont fictives.

### Rapport de fonctionnement du bot (ready) — Une fois par semaine
Planification : Tous les lundis à 8 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Rapport de fonctionnement du bot**
> Message d’exemple : les valeurs sont fictives.

### Revue hebdomadaire du recrutement (ready) — Une fois par semaine
Planification : Tous les lundis à 10 h 30 (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Revue hebdomadaire du recrutement**
> Message d’exemple : les valeurs sont fictives.

### Synthèse hebdomadaire des tickets (ready) — Une fois par semaine
Planification : Tous les lundis à 11 h (heure de Paris). Mention : Aucune mention nécessaire..

> **Exemple — Synthèse hebdomadaire des tickets**
> Message d’exemple : les valeurs sont fictives.


## 5. Volume quotidien estimé

Messages programmés par jour : 3.42 ; alertes au plus par jour : 1584.
- #état-des-serveurs : 0 programmé(s), 144 alerte(s) max — risque
- #alertes-ouverture : 0 programmé(s), 240 alerte(s) max — risque
- #actualités-rob-run : 0 programmé(s), 96 alerte(s) max — risque
- #opérations-à-venir : 0.14 programmé(s), 0 alerte(s) max — ok
- #départs-collectifs : 0 programmé(s), 48 alerte(s) max — attention
- #comptes-rendus : 0 programmé(s), 72 alerte(s) max — risque
- #suivi-des-tickets : 0 programmé(s), 24 alerte(s) max — attention
- #recrutement : 1 programmé(s), 0 alerte(s) max — ok
- #rapports-financiers : 0.43 programmé(s), 96 alerte(s) max — risque
- #bilans-hebdomadaires : 1.71 programmé(s), 0 alerte(s) max — ok
- #notifications-administratives : 0 programmé(s), 240 alerte(s) max — risque
- #état-du-bot : 0.14 programmé(s), 528 alerte(s) max — risque
- #alertes-techniques : 0 programmé(s), 96 alerte(s) max — risque
- Avertissement : Le salon « état-des-serveurs » peut recevoir jusqu’à 144 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « alertes-ouverture » peut recevoir jusqu’à 240 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « actualités-rob-run » peut recevoir jusqu’à 96 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « départs-collectifs » peut recevoir jusqu’à 48 message(s) par jour : à surveiller.
- Avertissement : Le salon « comptes-rendus » peut recevoir jusqu’à 72 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « suivi-des-tickets » peut recevoir jusqu’à 24 message(s) par jour : à surveiller.
- Avertissement : Le salon « rapports-financiers » peut recevoir jusqu’à 96 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « notifications-administratives » peut recevoir jusqu’à 240 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « état-du-bot » peut recevoir jusqu’à 528 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.
- Avertissement : Le salon « alertes-techniques » peut recevoir jusqu’à 96 message(s) par jour : risque de spam, répartissez les automatisations dans plusieurs salons ou écartez-en.

## 6. Installation (après autorisation) et résultat

Salons créés : 13. Sauvegarde préalable : oui.
Automatisations actives : 25, inactives : 14.

Serveur après installation :
- #COMMUNAUTÉ
- #GESTION DU CLAN
- #INFORMATIONS
- #OPÉRATIONS
- #TECHNIQUE — ACCÈS RESTREINT
- #actualités-rob-run
- #alertes-ouverture
- #alertes-techniques
- #bilans-hebdomadaires
- #comptes-rendus
- #discussions
- #départs-collectifs
- #général
- #notifications-administratives
- #opérations-à-venir
- #rapports-financiers
- #recrutement
- #suivi-des-tickets
- #état-des-serveurs
- #état-du-bot

## 7. Anomalie fictive : un salon utilisé par le bot est supprimé

Le salon #état-du-bot disparaît du serveur.
Détection : 12 constat(s) ; correction préparée (rien d’appliqué en niveau Assistance) : 11.
- Pas de salon associé alors que « rapports-financiers » est déjà créé.
- Pas de salon associé alors que « rapports-financiers » est déjà créé.
- Pas de salon associé alors que « bilans-hebdomadaires » est déjà créé.
- Pas de salon associé alors que « bilans-hebdomadaires » est déjà créé.
- Pas de salon associé alors que « actualités-rob-run » est déjà créé.
- Pas de salon associé alors que « actualités-rob-run » est déjà créé.
- Le salon associé est supprimé ou inaccessible.
- Le salon associé est supprimé ou inaccessible.
- Le salon associé est supprimé ou inaccessible.
- Pas de salon associé alors que « bilans-hebdomadaires » est déjà créé.
- Le salon associé est supprimé ou inaccessible.

## 8. Réparation automatique (niveau Contrôlé, autorisée)

Corrections appliquées par le bot : 3 (désactivation de l’automatisation orpheline, jamais de salon créé ou supprimé).
- [autofix, auto] Le salon associé est supprimé ou inaccessible. → correction automatique (disable)
- [autofix, auto] Le salon associé est supprimé ou inaccessible. → correction automatique (disable)
- [autofix, auto] Le salon associé est supprimé ou inaccessible. → correction automatique (disable)
- [maintenance, auto] Surveillance : 12 constat(s), 11 correction(s) préparée(s), 3 appliquée(s) automatiquement.
- [autonomy] Corrections automatiques autorisées : disable.
- [autonomy] Autonomie Assistance → Autonomie contrôlée.
- [maintenance, auto] Surveillance : 12 constat(s), 11 correction(s) préparée(s), 0 appliquée(s) automatiquement.
- [issue, auto] Le salon mémorisé pour « état-du-bot » n’existe plus : une nouvelle installation le recréera.
- [prepared, auto] Correction préparée (disable) : Le salon associé est supprimé ou inaccessible.
- [issue, auto] Le salon associé est supprimé ou inaccessible.

## 9. Rappel

Tout ceci s’est passé contre un faux Discord en mémoire. Aucune installation, aucun message, aucune modification sur votre vrai serveur.
