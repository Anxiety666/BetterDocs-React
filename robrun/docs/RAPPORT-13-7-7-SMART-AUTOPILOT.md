# Rapport 13.7.7 — EL ZOBIUM SMART AUTOPILOT

## Ce qui est livré
- **Cœur** `packages/core/src/autopilot` : `blueprint.ts` (6 catégories, 17 salons logiques partagés, 30 automatisations toutes planifiées, 3 modes emboîtés Essentiel ⊂ Équilibré ⊂ Complet), `plan.ts` (plan pur : réutiliser avant créer, confidentialité vérifiée par la même fonction que celle qui protège chaque envoi, simulation des prochaines exécutions, contradictions), `service.ts` (analyse en direct, application, sauvegardes, restauration, suspension, détection et réparation, journal des décisions).
- **Migration additive** `20270701090000_phase1377_autopilot` : `AutopilotSettings`, `AutopilotSnapshot`, `AutopilotDecision` (journal en ajout seul, déclencheur). Aucune permission nouvelle (catalogue = 80).
- **API** `/api/admin/autopilot/<action>` et **page** `/admin/autopilot` : tableau de bord (états, bot, constats, prochaines publications, historique), les huit actions demandées, modes, politique d'autonomie (Constats seulement / Proposer / Corrections non sensibles), aperçus Discord, sauvegardes, journal.
- Réutilisation : SERVER MANAGER (`runWrite` : interrupteur d'écriture fermé par défaut, anti-spam, journal, audit) et SMART AUTOMATION (`saveAutomationConfig`, presets). Aucun moteur parallèle.

## Garanties de sécurité (testées)
Aucun salon supprimé ni modifié ; jamais Administrateur (ni pour le bot ni en surcharge) ; salons réservés invisibles pour @everyone ; mentions vides ; création bloquée si aucun rôle ne détient les droits requis ; plan périmé refusé (409) ; seconde installation = 0 création ; restauration re-vérifie la confidentialité avant de réactiver ; correction autonome limitée à rattacher/désactiver, jamais créer ni supprimer.

## Tests
`phase1377-autopilot` (16 : serveur vide, serveur organisé, idempotence, suspension/restauration, maintenance, journal en ajout seul) et `phase1377-autopilot-api` (6 : 401/403/404/405, CSRF/origine, validation, chaîne complète). Vérifié au navigateur sur la démonstration (faux Discord) : analyse, plan, aperçus.

## Limites honnêtes
- **Jamais testé avec un vrai Discord.** Une installation sur le serveur réel exige votre autorisation explicite (procédure : ouvrir le SERVER MANAGER → activer l'interrupteur d'écriture, ouvrir `/admin/autopilot`, « Analyser », relire l'aperçu, « Appliquer »).
- Aucune automatisation mensuelle, de classement, de sondage ou de disponibilités n'existe : ces besoins ne sont pas inventés (salons « facultatifs » seulement, sans automatisation).
- Les rappels nominatifs (objectifs, inscription) restent « à décider » ; les modules (annonces, opérations, progression, accueil) ne sont pas liés automatiquement à un salon.
- Les bannières/icônes réutilisent la bibliothèque existante ; aucune génération payante ni Quest n'a été lancée (aucune dépense).
- La détection autonome tourne depuis le site (contrôle à la demande, mode « Corrections non sensibles ») : le bot n'a pas de droit d'écriture sur la configuration ; pas de boucle de surveillance dans le bot à ce stade.
- Les identifiants de salons des sauvegardes/liaisons ne figurent pas dans le plan de changement de serveur (à ajouter si le serveur change).


## Suite 13.7.7 — autonomie renforcée (commits f7c53f6, b623a9f, 115bdb5, 3e9423c, 612a5d9)

- **Surveillance et autonomie** : trois niveaux `MONITOR | ASSIST | CONTROLLED`, interrupteur d'arrêt d'urgence, plafonds par heure/jour, types de corrections cochés, journal des constats dédoublonné. Le bot n'écrit que par le rôle PostgreSQL restreint `robrun_autopilot` (migration `20270702090000`, immuable).
- **9 nouvelles automatisations** (catalogue 39, désactivées par défaut) et planification mensuelle.
- **Plan personnalisable** : exclusion/inclusion, renommage, salon existant, regroupement (jamais d'élargissement du public), fréquences validées, aperçu des messages, volume prévu par salon et risque de spam ; tout revalidé côté serveur et inclus dans l'empreinte.
- **Robustesse** (`phase1377e-robustness`, 8 tests) : verrou advisory global (deux installations simultanées = aucun doublon), panne Discord rapportée salon par salon, reprise sans doublon, perte de droit du bot, plan périmé, confidentialité des salons réservés.
- **Graphisme** : réutilisation d'abord ; catalogue chiffré non lancé : `docs/CATALOGUE-GRAPHIQUE-13-7-7-AUTOPILOT.md`.
- **Rien n'a été installé sur le vrai Discord.** Jamais testé avec un vrai Discord.
