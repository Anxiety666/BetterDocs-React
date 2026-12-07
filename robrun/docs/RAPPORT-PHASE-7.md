# Rapport — Phase 7 : organisation des opérations du clan

## Fonctionnalités
- Calendrier `/operations` : opérations à venir avec **compte à rebours** (instant absolu UTC, corrigé du décalage d'horloge), réponses « Présent / Incertain / Absent » modifiables jusqu'au début, liste « Qui vient ? », historique et suivi personnel (90 jours).
- Gestion `/admin/operations` : création, modification (date, heure, durée, **places**, rôles, rappels), annulation, présences réelles, réglages (salon Discord, rappels par défaut).
- Discord : message avec boutons (`ev:<id>:p|m|a|l`), mise à jour automatique, **avis** de modification importante (date, heure, durée, places) ou d'annulation, **rappels** (24 h, 3 h, 1 h, 15 min), tous dans le salon de l'opération (pas de MP).
- Choix validés : pas de liste d'attente (complet = refus), heure d'affichage Europe/Paris et stockage UTC, pas de récurrence.

## Sécurité et confidentialité
- Permissions : `events.view`, `events.respond`, `events.create`, `events.update`, `events.manage` (catalogue : 31). Aucune n'est accordée automatiquement ; seule `events.view` n'est pas sensible. Droits recalculés à chaque requête et à chaque clic de bouton ; Discord injoignable = refus.
- Visibilité : sans rôle ciblé = tous les détenteurs de `events.view` ; sinon seulement les détenteurs d'un rôle ciblé (`events.update` voit tout). Une opération invisible répond 404.
- Un organisateur (`events.create`) ne gère que SES opérations ; `events.update` gère toutes.
- Publication d'une opération ciblée refusée si le salon est visible d'autres membres ; balayage périodique qui retire le message si le salon cesse d'être réservé.
- Mentions explicites uniquement (`allowed_mentions.users`, max 80), jamais `@everyone`/rôles. Le message public ne porte que des compteurs ; la liste est envoyée en réponse privée.
- Places : verrou consultatif par opération + **déclencheur PostgreSQL** (`event_full`, `event_closed`). Concurrence testée (6 clics pour 2 places).
- Rappels sans doublon : nonce Discord + verrou + état « envoi commencé » ; un envoi d'issue incertaine n'est jamais renvoyé aveuglément (état UNCERTAIN). Testé : redémarrage, réponse Discord perdue.
- Changement d'heure : saisie « date + heure de Paris » convertie en UTC ; heures inexistantes (printemps) et ambiguës (automne) refusées avec un message clair.

## Privilèges PostgreSQL réels
- La migration fixe des droits explicites par table et rôle ; `docker/postgres-init/01-app-role.sh` les ré-impose (son octroi général les élargissait). Vérifié par psql et par test : `robrun_app` n'a ni `DELETE` ni `TRUNCATE` sur les opérations ; `robrun_bot` ne peut ni créer ni modifier une opération. Suppression d'opération bloquée par déclencheur.

## RGPD
- Effacement : réponses, organisateur, auteur pseudonymisés via `robrun_privacy_anonymize` (texte libre purgé si demandé) ; messages Discord concernés rafraîchis.
- Export personnel : section `clanOperations` ; page `/confidentialite` mise à jour. Audit : catégorie `event` ajoutée à la liste purgeable (SYSTEM).

## Validation
- Tests : core 35 (phase7-events), web 6, bot boutons 1, script de rôle (privilèges). Suite complète propriétaire : toutes vertes ; web sous rôle restreint (script réel) : 552/552 ; format, lint, typecheck, build OK ; `npm audit` : 0 ; `prisma migrate diff` : aucune dérive ; aucun secret.
- Interface : composants `operations-view` et `operations-admin` (Unslop en mode « polish » : chrome calme, sentence case, compte à rebours en chiffres tabulaires comme élément signature, aucune icône emoji).

## Limites
- Aucune validation avec un vrai Discord (faux Discord en mémoire). Pas de captures d'écran navigateur de ces deux pages dans cette session. Pas de sélecteur d'organisateur dans l'interface (l'API accepte `organizerId`). Refonte UX générale : phase 7.1.

## Revue de sécurité (sous-agent `security-reviewer`)
- **Corrigé** : les lectures (`GET /api/events*`, réponse) s'appuient sur `events.update`/`events.create` pour élargir la vue ; ces permissions sensibles sont désormais vérifiées avec la fraîcheur de 10 s (`consider`), côté site comme côté bouton Discord.
- **Non corrigé, noté** (risque faible) : 403 au lieu de 404 sur une mutation d'une opération invisible, pour un titulaire de `events.create` qui devrait deviner un identifiant aléatoire ; markdown non échappé dans les noms de la liste « Qui vient ? » et les titres (affichage seul, aucune notification) ; `lastError`/`messageUrl` visibles de tout lecteur de l'opération ; `attendance` modifiable par SQL direct avec le rôle applicatif (service : après le début uniquement) ; `GRANT CREATE` temporaire sur le schéma pour `robrun_privacy` dans la migration (à contrôler après migration réelle).
