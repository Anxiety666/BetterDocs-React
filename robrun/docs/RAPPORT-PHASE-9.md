# Phase 9 — Centre d'automatisation

Page `/admin/automatisation` (permissions `automation.view|manage|goals`, sensibles, jamais accordées automatiquement). 18 automatisations en 4 groupes, **toutes désactivées par défaut**, chacune avec son salon (choisi par nom), ses rôles, ses horaires (heure de Paris) et ses seuils, un aperçu (valeurs fictives), un envoi de test, sa dernière/prochaine exécution et l'historique.

## Contenu
- **Finances** : bilan quotidien, rapport hebdomadaire, évolution de la trésorerie, meilleures contributions, suivi et rappels d'objectifs (par rôle ou collectif, semaine/mois/session), alertes de retrait important ou inhabituel. Tout est calculé sur la **session active** ; après un Wipe, les chiffres repartent sur la nouvelle session.
- **Membres** : jamais connectés au site, recrues à évaluer (une fois par recrue), inactivité **sur le site** seulement, rapport de l'état-major.
- **Opérations** : récapitulatif (les opérations réservées à des rôles ne sont jamais listées), rappel d'inscription, opérations proches sans assez de présents, bilan après validation des présences (lecture des tables de la phase 7, aucun mécanisme dupliqué).
- **Technique** : passerelle coupée, interruption du bot constatée au redémarrage, synchronisation en échec, notifications financières en échec, automatisations en échec ; historique des incidents (un seul ouvert par nature).

## Fiabilité et sécurité
- `AutomationRun.runKey` unique (automatisation + instant planifié) : plusieurs instances ou un redémarrage ne créent jamais deux exécutions ; verrou, nonce Discord et repère de pied de message (« Automatisation n° … ») : un message déjà publié mais non enregistré est adopté, pas republié.
- Occurrence antérieure à l'activation jamais rattrapée ; occurrence plus ancienne que la tolérance = « manquée », rien n'est envoyé. Discord injoignable : réessais à délai croissant puis échec visible, relançable.
- Confidentialité vérifiée à la configuration, à l'aperçu/test ET à **chaque envoi** (`audience.ts`) : salon visible des seuls rôles qui détiennent TOUTES les permissions de lecture (finances, membres, opérations…) ; rappels nominatifs : salon visible des seuls rôles rappelés. Fermé par défaut.
- Mentions explicites seulement (jamais @everyone ni rôle), 25 max ; au plus 10 messages par salon et par heure ; texte libre neutralisé.
- Aucune écriture financière, aucun Wipe, retrait, sanction, promotion ni changement de rôle : les rapports **lisent** et **publient**.
- Migration additive `20261220090000_phase9_automation` : CHECK, index uniques partiels, déclencheurs (identité immuable, message/date une seule fois, suppression seulement après 90/180 jours), droits explicites par rôle (migration + `01-app-role.sh`), chaîne RGPD `robrun_privacy_anonymize` étendue (marques nominatives supprimées, `updatedBy`/`createdBy` pseudonymisés).
- Conservation : exécutions 90 j, marques 180 j, incidents résolus 180 j (purge par le bot).

## Limites
- Un bot arrêté ne peut pas s'alerter lui-même : l'interruption est constatée à son redémarrage et signalée dans la page.
- L'inactivité ne concerne que les connexions au site. Aucune validation avec un vrai Discord (faux Discord de test).
- Les tests exécutent le moteur avec le propriétaire de test (comme le bot avec son rôle) ; les droits du rôle bot sont décrits par la migration et `01-app-role.sh`.
