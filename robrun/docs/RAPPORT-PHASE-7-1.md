# Phase 7.1 — Expérience utilisateur et simplification générale

Objectif : qu'un nouveau joueur comprenne et utilise le site sans explication du staff. Aucune règle métier, de calcul ni de
permission n'est modifiée ; aucune migration ; le catalogue reste à 31 permissions.

## Audit ergonomique (Unslop, mode « polish »)
Direction : *calme, exact, opérationnel* ; élément signature = compte à rebours mono tabulaire. Le site avait déjà un système de
design : seules les failles d'usage ont été traitées (menu plat de 14 entrées sans catégorie, tableau de bord « chiffres » sans
action, termes financiers confondus, vocabulaire technique dans le journal, états vides muets, droits sensibles non expliqués).
Captures réelles (faux Discord + `next dev`, données fictives) : `docs/captures-phase-7-1/avant/` et `apres/`.

## Ce qui change
- **Navigation** : catégories Accueil / Argent du clan / Communauté, puis bloc « Administration » (Gérer le contenu, Accès et
  sécurité, Site et bot). Table unique `lib/routes.ts` (groupes) toujours partagée par le menu et les gardes. Nouvelle page `/aide`
  visible de tout membre connecté.
- **Tableau de bord** : prochaine opération (compte à rebours, réponse rapide), raccourcis selon les permissions, raccourcis de
  gestion pour les responsables, puis « L'état du clan ».
- **Accompagnement** : guide interactif à la première connexion (passable, rouvrable depuis le menu et `/aide`, mémorisé par
  navigateur dans `localStorage` — limite : pas synchronisé entre appareils), infobulles `Hint` accessibles, rubrique d'aide
  (pages selon droits, finances, opérations, commandes Discord, glossaire, FAQ), états vides explicatifs.
- **Finances** : composant `FinanceGuide` (contributions, classement de rentabilité, finances du clan, banque, recettes et
  dépenses, solde calculé) sur les trois pages concernées ; titres clarifiés. Calculs inchangés.
- **Administration** : centre d'administration en trois sections, actions sensibles en style « prudence », explication des
  permissions sensibles dans l'éditeur de permissions, libellés lisibles dans le journal (`audit-labels`).
- **Stabilisation phase 7** : refus d'accès aux opérations toujours en **404** (plus de 403 révélant l'existence) ; DTO réduit
  pour les non-gestionnaires (pas de rôles ciblés ni de publication Discord) ; noms des participants et organisateur échappés
  dans le Markdown Discord (`escapeMarkdown`) ; sélecteur d'organisateur `GET /api/events/organizers` (exige `events.update` ET
  `members.view`, id + nom seulement, 100 max) ; `events.respond` devient sensible.
- **PostgreSQL** : aucun changement de schéma ; droits explicites de la phase 7 revérifiés par la suite sous le rôle restreint.

## Vérifications
Tests : `apps/web/test/phase71-ux.test.ts` (10 : navigation, sélecteur d'organisateur, 404, DTO réduit, Markdown) + mises à jour phase 7 et Recrue.
Validation complète : format, lint, typecheck OK ; 962 tests (1 ignoré) en propriétaire ; 562 tests web sous le rôle restreint `robrun_app` (script d'init réel) ; build OK ; `npm audit --omit=dev` : 0 vulnérabilité.
Revue de sécurité indépendante : aucune faille confirmée ; corrigés : fraîcheur du tableau de bord (visibilité « membre » seulement), liens Markdown masqués neutralisés (`neutralizeLinks`) dans description/objectif/titre, `cleanText` sur la description, carte « opérations » masquée sans `events.view`.
Parcours testés en navigateur (connexion OAuth2 réelle du faux Discord, aucun contournement) : propriétaire, membre, Capitaine (modèle capitaine), Recrue (lecture seule des finances, sans opérations ni annonces). Un rôle sans permission reste sur « Aucun accès accordé » (refus par défaut). Débordement horizontal et erreurs de console : aucun relevé.

## Limites
Aucun test avec un vrai Discord. Le guide est mémorisé par navigateur. Contrastes vérifiés visuellement (palette existante),
pas par un outil d'audit automatisé.
