# Départ collectif du clan — refonte de `/wipe` (phase 12.3)

## Ce qui a changé
`/wipe` planifie désormais le **prochain départ collectif** du clan sur ROB RUN. C'est une **planification** : aucune sous-commande ni page ne lance un Wipe, ne remet les finances à zéro, ne change de session de jeu ni ne touche aux rôles. Le Wipe financier reste l'action distincte, manuelle et sécurisée de `/admin/wipe` (deux administrateurs principaux).

| Sous-commande | Droit (recalculé à chaque usage) | Effet |
| --- | --- | --- |
| `/wipe planifier date heure [serveur] [region] [message] [role]` | `intel.view` + `departures.plan` (vérifié en direct) | crée le départ (heure de Paris), publie l'embed si un salon est configuré |
| `/wipe modifier [date] [heure] [serveur] [region] [message]` | idem | modifie ; le message Discord existant est édité ; une nouvelle date prévient présents/incertains et replanifie les rappels |
| `/wipe infos` | `intel.view` + `events.view` | prochain départ, compte à rebours, participants |
| `/wipe annuler confirmer:True` | `intel.view` + `departures.plan` | annule, participants prévenus |
| `/wipe estimation` | `intel.view` | estimation MetaForge de fin de serveur (ancien `/wipe`) |

- Serveur inconnu : « À déterminer » (modifiable ensuite). Région : Europe par défaut. Date `JJ/MM/AAAA`, heure `HH:MM` ou `21h30`, heure de Paris ; heures inexistantes/ambiguës (changement d'heure) refusées.
- Embed aux couleurs du site (réglage « couleur principale »), décompte dynamique Discord (`<t:…:R>`), organisateur, participants, boutons Présent / Absent / Incertain / Qui vient ?. Rôle notifié une seule fois, à la publication ; mention explicite (`allowed_mentions`), rôle contrôlé (mentionnable, ni bot ni @everyone).
- Rappels configurables : 24 h, 3 h, 1 h, 15 min, 5 min et au moment du départ (défaut : tous ; délais 5 et 0 ajoutés aux opérations).
- Site : page `/admin/depart-collectif` (planifier, modifier, annuler avec confirmation, historique, salon et rappels) et carte « Prochain départ collectif » sur le tableau de bord.
- Protection contre les doublons : index unique partiel en base (un seul départ `SCHEDULED`), course perdue → l'opération créée est annulée.
- `/aide` : groupe « Départ collectif du clan » avec les cinq sous-commandes.

## Conception
Un départ = une opération du clan (`ClanEvent`) réutilisée (inscriptions, rappels, synchronisation Discord) + une ligne `WipeDeparture` (serveur, région, message, rôle) + `WipeSettings` (salon, rappels). Nouvelle permission sensible `departures.plan` (jamais accordée automatiquement ; 45 permissions). Migration additive `20261231090000_phase123_wipe_departures` (droits explicites `robrun_app`, lecture seule pour le bot).

## Décisions et limites
- `/wipe` garde `intel.view` comme condition d'accès commune (contrat des phases 4/10) ; les droits de planification s'y ajoutent.
- Les écritures `/wipe` ne passent pas par le flux « aperçu + bouton » des commandes financières : elles sont réversibles (annulation), non financières, vérifiées en direct ; l'annulation exige `confirmer: True`.
- Le départ apparaît aussi dans la liste générale des opérations (`/operations`) : c'est voulu (réponses, rappels).
- Non validé avec un vrai Discord (faux Discord uniquement, comme le reste du projet).

## Tests
`packages/core/test/phase123-departures.test.ts` (12), `apps/web/test/phase123-wipe-command.test.ts` (commandes, droits, aide, enregistrement), `apps/web/test/phase123-departures-api.test.ts` (401/403/CSRF/origine/validation/doublon/version/droit retiré/503), rôle restreint `robrun_app` inclus.
