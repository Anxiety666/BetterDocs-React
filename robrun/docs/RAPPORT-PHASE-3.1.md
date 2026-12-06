# Rapport — Phase 3.1 : intégration du rôle Discord « Recrue »

Branche `claude/robrun-phase1-infra-auth-ex6u8m` (non fusionnée, aucune PR). Point de départ : Phase 3 validée (500 tests, CI GitHub verte, commit `4b3d068`).
Aucune autre fonctionnalité que celles demandées n'a été développée ; **aucune migration** (les octrois de permissions sont des chaînes).

> **Ce qui a été validé et ce qui ne l'a pas été.** Tout a été exécuté contre un **faux Discord** (en mémoire pour Vitest, en HTTP pour l'essai navigateur) et un PostgreSQL 16 réel.
> **Aucun test n'a jamais été fait avec un vrai Discord** : l'existence réelle du rôle `1571926243769581578` sur le vrai serveur, sa position et son association à de vrais comptes ne sont pas vérifiées.

## 1. Identifiants officiels

| Rôle | Identifiant | Statut |
|---|---|---|
| Capitaine | `1571924444367028272` | inchangé |
| Officier | `1571926147065847938` | inchangé |
| **Recrue** | `1571926243769581578` | **nouveau** (`RECRUIT_ROLE`, `packages/core/src/finance-roles/index.ts`) |

Reconnaissance **par identifiant uniquement** : un rôle homonyme (nom « Recrue », autre identifiant) est ignoré (testé). Les permissions des Capitaines et Officiers sont **strictement inchangées** (`FINANCE_MANAGER_PERMISSIONS`, 9 permissions ; testé avant/après l'application de la Recrue, dans les deux sens).

## 2. Permissions de la Recrue (lecture seule stricte)

`FINANCE_READER_PERMISSIONS` (`permissions/templates.ts`), valeur **fixe** :

| Permission | Ce qu'elle donne | Besoin exprimé |
|---|---|---|
| `dashboard.view` | accès à l'espace privé (tableau de bord) | « accéder au site » |
| `members.view` | liste des membres et fiches des joueurs | « consulter les profils des joueurs » |
| `contributions.view` | argent rapporté, argent dépensé, bénéfice net, ratio, nombres de transactions, page « Finances du clan » | rapporté / dépensé / bénéfices nets / ratios |
| `contributions.leaderboard.view` | classements financiers (tous tris, toutes périodes) | classements |

**Volontairement exclues** (données non nécessaires à la consultation des finances) :
- `contributions.history.view` — l'historique détaillé expose motifs, **commentaires internes** et noms des responsables : exclu. La fiche d'une Recrue affiche donc « Le détail des transactions n'est pas accessible avec vos permissions » et aucune ligne d'historique, même avec un paramètre d'historique forgé (testé).
- `members.details.view` (identifiant Discord, dates de connexion, permissions effectives), `announcements.view`, `profile.view`/`profile.update` (« mon profil » ≠ « profils des joueurs »), toute administration, `contributions.create`, `contributions.correct`.

**Interprétation à valider** : « Consulter les profils des joueurs » est traduit par `members.view` (liste + fiches), pas par `profile.view` (page « Mon profil »). Ajouter `profile.view` ou `announcements.view` est un simple ajout à `FINANCE_READER_PERMISSIONS` si souhaité.

**Écriture impossible, y compris sur sa propre fiche** : aucune permission d'écriture n'est accordée ; en plus, la règle « jamais sur soi-même » (hiérarchie) s'applique même si une permission d'écriture était ajoutée par erreur (testé).

**Les droits s'additionnent, la Recrue n'est jamais un refus** : `computeEffectivePermissions` ne connaît que l'union des octrois. Recrue + Capitaine / Recrue + Officier / Recrue + Fondateur gardent tous les droits du rôle supérieur (testé, API et navigateur). Perdre un seul des deux rôles pendant la session ne retire que les droits de ce rôle.

## 3. Administration

Le panneau *Administration → Permissions* (« Rôles financiers : Capitaine, Officier et Recrue ») :

1. **affiche les trois rôles** : nom Discord relu en direct, identifiant, statut (« À jour », « N permissions manquantes », « À configurer », « Absent du serveur configuré »), permissions prévues/manquantes ;
2. **vérifie l'existence sur le serveur configuré** avant toute application (lecture en direct ; rôle absent, géré par une intégration ou @everyone → rien n'est appliqué ; Discord injoignable → 503) ;
3. exige une **confirmation explicite** : le bouton « Appliquer les permissions financières » ouvre un récapitulatif par rôle (ajouts, et retraits éventuels) ; seul « Confirmer l'application » exécute. Côté serveur, `POST /api/admin/recruit-role` exige `{ "confirm": true }` (sinon 422 `confirmation_requise`), corps strict (champ inconnu → 400, non JSON → 415) ;
4. **signale les permissions incompatibles** déjà attribuées au rôle Recrue lui-même et **propose leur retrait avec confirmation** : une case « Retirer ces permissions » doit être cochée. Sans elle, **la Recrue n'est pas modifiée** (statut `incompatible`) ; les responsables, eux, peuvent être appliqués. Avec elle, retrait + ajout dans la même transaction. Un rôle Recrue ne conserve donc jamais d'écriture après application.

*Incompatible* = toute permission hors du jeu de la Recrue qui **n'est pas de la consultation** (créer, modifier, administrer…) **ou** qui est une consultation **sensible** (historique, détail des membres, audit, configuration, état du bot). Les consultations ordinaires (annonces, « mon profil ») sont tolérées et conservées.

Passage obligatoire par `setRolePermissions` (hiérarchie sur positions Discord en direct, anti-élévation, auto-impact, verrou consultatif, audit). Audit propre : `finance_role.recruit_applied` (nombres uniquement). Accès : `admin.access` + `permissions.manage`, CSRF + origine + limite de débit (10/min).

**Compatibilité** : `GET /api/admin/finance-roles` garde `roles` (Capitaine, Officier) et ajoute `recruit` ; `POST /api/admin/finance-roles` (responsables) est inchangé. Les 500 tests existants passent sans modification.

## 4. Interface

Vérifiée par l'essai navigateur (Chromium, bureau 1440 px et iPhone 13 390 px) : la Recrue voit **Tableau de bord, Membres, Classement de rentabilité, Finances du clan** et rien d'autre (ni Annonces, ni Mon profil, ni menu d'administration, y compris dans le menu mobile). Fiches en lecture seule : quatre indicateurs, rang, aucun bouton d'écriture ni de correction (même sur sa propre fiche), aucun défilement horizontal sur téléphone. Les pages `/admin*`, `/annonces`, `/profil` la renvoient vers « accès refusé » / le tableau de bord.
Toutes ces protections sont **aussi** appliquées côté serveur (le masquage des boutons n'est qu'indicatif).

## 5. Tests

**Total : 528 tests passés, 0 échec, 36 fichiers** (500 existants **conservés, aucun modifié ni supprimé** + 28 nouveaux). Sous le rôle PostgreSQL restreint `robrun_app` : **283 / 283** (tests web). Essai navigateur Phase 3.1 : **15 / 15** ; essai navigateur Phase 3 rejoué (non-régression, panneau adapté à la confirmation et aux trois rôles) : **20 / 20**.
ESLint ✔ · Prettier ✔ · TypeScript strict ✔ · `npm run build` ✔ · `npm audit --omit=dev` : 0 vulnérabilité.

`apps/web/test/phase3-recrue.test.ts` (**23**) :

| Scénario demandé | Test |
|---|---|
| Recrue seule | lecture complète (fiche, classement, tableau de bord, membres), aucun historique/commentaire/enregistreur, pages visibles = 4 |
| Recrue + Capitaine / + Officier / + Fondateur | écriture légitime conservée (3 combinaisons, ordre des rôles inversé), hiérarchie inchangée, cible d'un responsable possible |
| Recrue tentant une modification directe | création des deux catégories (sur soi, autrui, responsable), correction, annulation, routes d'administration → 403 ; base inchangée (montant, version, 0 révision) |
| Retrait du rôle Capitaine en gardant Recrue (session active) | écriture refusée après 10 s, lecture/classement/tableau de bord conservés, `capabilities` à faux, historique disparu ; l'inverse (retrait de Recrue) ne change rien ; gain puis perte du rôle Capitaine en session |
| Rôle Recrue absent du serveur | statut `absent`, aucune permission, état du panneau « hors serveur » |
| Rôle homonyme (autre identifiant) | ignoré ; rôle géré refusé |
| Discord indisponible | application : 503 sans modification ; Recrue + Capitaine : aucun droit non vérifié |
| Conservation des permissions existantes | Capitaine/Officier identiques avant/après, et réciproquement |
| Absence de régression financière | montants affichés à la Recrue == transactions actives (corrections/annulations) ; 500 tests existants verts |
| Confirmation / incompatibilités | 6 refus de confirmation, signalement, refus sans retrait confirmé, retrait + ajout, permission ordinaire conservée |
| Sécurité d'accès | 401 ; 403 membre/Capitaine/Officier/Recrue ; CSRF ; origine ; hiérarchie du rôle (rôle au-dessus du fondateur → `hierarchy`) ; non-configuré = aucun droit (connexion refusée) |

`packages/core/test/recruit-role.test.ts` (**5**) : jeu de permissions en lecture seule, sous-ensemble du modèle Membre sans historique ni détail, droits des responsables inchangés, règle des incompatibilités, additivité.

**Mutations ciblées (une garde est retirée, des tests doivent échouer) — 9 / 9 détectées** : R1 la Recrue reçoit `contributions.create` (7 échecs) · R2 confirmation non exigée (1) · R3 incompatibilités ignorées (1) · R4 présence sur le serveur non vérifiée (1) · R5 permission d'administration non exigée (2) · R6 CSRF/origine désactivés (1) · R7 lectures sensibles tolérées sur la Recrue (2) · R8 corps non strict (1) · R9 exemption universelle de la hiérarchie des transactions (4). Toutes les mutations ont été annulées.

## 6. Anomalies et observations

- **Aucune faille** n'a été trouvée dans le périmètre de la Recrue. Aucun correctif sur le code existant.
- Pendant le développement : le récapitulatif de confirmation citait la Recrue comme « modifiée » alors qu'elle était bloquée par des incompatibilités non confirmées → corrigé (ligne « Recrue : non modifiée ») avant livraison ; détecté par l'essai navigateur.
- **Observation non élucidée** : lors d'un passage de l'essai navigateur sous `next dev`, un avertissement d'hydratation React (« A tree hydrated but some attributes of the server rendered HTML didn't match ») a été journalisé une seule fois sur `/tableau-de-bord`. Il ne s'est **pas reproduit** lors des trois passages suivants ni lors de sondages ciblés (bureau, téléphone, Recrue, Membre, Fondateur). Ce n'est pas du code de la Recrue (page et coquille inchangées depuis la phase 2) ; à surveiller, non considéré comme une régression prouvée.

## 7. Limitations

- Jamais testé avec un vrai Discord : le rôle `1571926243769581578` doit être vérifié sur le vrai serveur (panneau « présent »), puis appliqué par le fondateur ; sans cette action, une Recrue n'a **aucun droit** (connexion refusée : comportement « rien d'automatique »). Les membres qui portent seulement le rôle Recrue doivent se reconnecter après l'application.
- La position réelle du rôle Recrue est inconnue : pour qu'un Capitaine/Officier puisse enregistrer une transaction pour une Recrue, le rôle Recrue doit être placé **sous** le leur sur Discord (règle de hiérarchie existante). Aucun rôle n'est créé ni déplacé par l'application.
- Le propriétaire (`ADMIN_DISCORD_USER_ID`) reste exempté de la hiérarchie (phase 1).
- Une permission de consultation « ordinaire » ajoutée à la Recrue (annonces, « mon profil ») est tolérée, non signalée.
- Essais navigateur sous `next dev` ; script PowerShell Windows non exécuté ; CI Phase 3.1 à lire sur GitHub (voir la réponse de livraison pour l'identifiant du commit).

## 8. Fichiers

`packages/core/src/finance-roles/index.ts` (RECRUIT_ROLE, `inspectRecruitRole`, `applyRecruitRole`, `incompatibleRecruitPermissions`) · `packages/core/src/permissions/templates.ts` (`FINANCE_READER_PERMISSIONS`) · `apps/web/src/server/handlers/finance.ts` + `app/api/admin/recruit-role/route.ts` · `apps/web/src/components/finance-roles-admin.tsx` ·
tests : `apps/web/test/phase3-recrue.test.ts`, `packages/core/test/recruit-role.test.ts` · essai navigateur : `test-support/browser-trial-phase3-1.cjs` (+ faux Discord : rôle Recrue réel, comptes « Pousse » et « Hybride ») · captures : `docs/captures-phase-3-1/` (34–45 : panneau avant/après, confirmations, tableau de bord, classement, finances, fiche en lecture seule de la Recrue, Recrue + Capitaine, téléphone).
