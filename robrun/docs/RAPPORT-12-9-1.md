# Rapport — Phase 12.9.1 · EL ZOBIUM EXPERIENCE PREMIUM

Branche `claude/robrun-phase1-infra-auth-ex6u8m`. Aucune règle métier, aucune permission (catalogue = 45), aucune migration, aucune donnée financière ni configuration d'automatisation modifiées : refonte d'ergonomie et de direction artistique, plus une page (`/live`) et deux services de lecture.

## 1. Méthode
- Captures « avant » refaites depuis le commit `cb5da2f` (worktree séparé, mêmes données de démonstration) : `docs/captures-phase-12-9-1/avant/` (64 images).
- Captures « après » (ordinateur 1440 px, iPhone SE, Pixel 7 sur la première série) : `docs/captures-phase-12-9-1/apres/` (53 images, converties en JPEG).
- Après chaque lot : captures, examen, corrections, nouvelle capture (finances, opérations, membres, fiche encyclopédie, Académie, banque, admin, STRATEGY ont été reprises au moins une fois).
- Validation technique : `tsc`, ESLint, Prettier propres ; suite complète sous rôles restreints : **113 fichiers, 1708 tests verts** (état du lot 11/n) ; `next build` réussi.

## 2. Ce qui a été fait, par section de la demande
| § | Sujet | État |
|---|-------|------|
| 1 | 7 défauts visibles (en-têtes, barre mobile, filtres, etc.) | **Fait** |
| 2 | 5 compositions d'en-tête (`PageHero` : immersif, compact, éditorial, fonctionnel, contextuel) ; sur téléphone, le sous-titre est replié (« À propos de cette page ») | **Fait** |
| 3 | Accueil : réponse rapide aux opérations visible sans défiler, raccourcis personnels (favoris + récents) | **Partiel** (pas de refonte supplémentaire de l'équilibre éditorial de l'accueil) |
| 4 | STRATEGY : atelier d'armes avec comparaison et silhouettes originales ; panneau véhicules | **Fait** (autres onglets inchangés) |
| 5 | ZOBIUM LIVE : page `/live` + `GET /api/live/updates` (modifications validées de fiches publiées uniquement, sans donnée de membre), 4 tests | **Fait** |
| 6 | Membres : annuaire communautaire (recherche, rôles, filtres repliés, cartes, fiche avec liens finances/classement selon droits) | **Partiel** (pas de progression Académie par membre) |
| 7 | Finances et banque : solde en premier, période en une rangée défilante, guide en bas de page, calcul du solde replié | **Fait** |
| 8 | Opérations : centre de planification, aide « Comment ça marche ? » en dernier | **Fait** |
| 9 | Encyclopédie : fiche avec « Poursuivre l'exploration » (alternatives, modules Académie, STRATEGY, INTELLIGENCE, LIVE), `entryExploration` | **Fait** pour la fiche ; **non fait** : recherche/filtres du catalogue |
| 10 | Académie : carte « reprendre » en premier, panneau « Et maintenant ? » après un module | **Fait** |
| 11 | INTELLIGENCE : capture et usage clavier de l'entrée vérifiés ; présentation des réponses/sources/historique/erreurs **non repensée** | **Non fait / partiel** |
| 12 | Visuels : silhouettes vectorielles originales (`components/ui/glyphs.tsx`) étiquetées « pas des images du jeu » | **Partiel** : aucun visuel photographique ni capture officielle (aucune source légalement réutilisable n'a été trouvée) |
| 13 | Navigation : favoris, récents, Ctrl K enrichi, stockés dans le navigateur par utilisateur (`robrun.nav.v1.<id>`), jamais envoyés au serveur | **Fait** |
| 14 | Admin : hub allégé, étape suivante mise en avant, règles de veille repliées | **Partiel** (configuration, rappels, rôles, opérations admin capturés mais non redessinés en profondeur ; les 26 automatisations sont intactes) |
| 15 | Mobile : barre du haut réduite, titres compacts, filtres défilants, contenu essentiel au-dessus de la ligne de flottaison (examiné sur finances, opérations, membres, accueil, Académie, INTELLIGENCE) | **Fait** pour les pages examinées |
| 16 | Méthode et validation | voir §1 |
| 17 | Contraintes | respectées (rien envoyé sur Discord, pas de Wipe, pas de PR, pas de phase 13) |

Pages `/classement`, `/profil`, `/annonces`, `/aide` : seulement l'en-tête et la navigation ont changé.

## 3. Limites honnêtes
- La démonstration ne tourne qu'avec le serveur de développement : le mode production refuse volontairement la surcharge de l'API Discord. Les captures montrent donc l'indicateur de développement Next (le « N » en bas à gauche) ; le build de production a seulement été vérifié par compilation.
- L'API de Discord est factice : avatars remplacés par des initiales, aucun test réel Discord.
- Le serveur de développement s'est interrompu plusieurs fois ; les captures ont été relancées par lots. Les captures Pixel 7 et iPhone SE n'existent pas pour toutes les pages du lot admin.
- Le grand vide sous le titre des Finances sur téléphone (relevé à la première passe) est corrigé à la poursuite (marge de l'en-tête de la coquille).
- Aucune note d'auto-évaluation chiffrée : les preuves sont les transformations et les captures ci-dessus.

## 4. Poursuite et finition (seconde demande « Poursuite et finition de l'expérience premium »)
État honnête par point. **Fait** = implémenté, examiné sur captures, vérifié ; **Partiel** = livré en partie, limite indiquée.

| # | Objectif | État | Détail |
|---|----------|------|--------|
| 1 | Encyclopédie = catalogue de découverte | **Fait** | `/encyclopedie/recherche` : recherche et suggestions existantes, sous-catégories, tris (pertinence, nom, fiabilité), pastilles de filtres actifs supprimables + « Tout effacer », compteur de résultats, grille ou liste selon la nature du contenu, état vide utile (INTELLIGENCE pré-remplie, Académie, catégories, LIVE), « À découvrir aujourd'hui », liens STRATEGY/Académie/INTELLIGENCE. Tout l'état est dans l'URL ; le retour depuis une fiche (« Retour aux résultats », paramètre `?de=` validé par liste blanche) conserve les filtres. |
| 2 | INTELLIGENCE premium | **Fait** (moteur inchangé) | Question/réponse séparées, titres et listes, tableaux de comparaison avec « Copier le tableau », sources consultables, liens vers fiches, suggestions de suite, état de chargement en squelette, erreur avec « Réessayer », défilement vers le début de la réponse, confort de lecture (68 caractères), saisie téléphone (`enterKeyHint`). Réponse courte / explication / comparaison distinguées d'après les données structurées existantes. |
| 3 | Classement | **Fait** | Podium du top 3, avatars Discord (repli sur initiale), « Votre position » même hors page, liens vers les profils, filtres de période, tri replié. Aucune statistique ni récompense inventée ; permissions financières inchangées (même API). |
| 4 | Profils individuels | **Partiel** | `/membres/[id]` : identité, rôles, ancienneté et bio seulement avec `members.details.view`, contributions seulement avec les droits finances, progression Académie **uniquement sur son propre profil**. La participation aux opérations d'un autre membre n'est pas affichée : aucune permission ne l'autorise. « Mon activité » ajoutée au profil personnel. |
| 5 | Annonces | **Fait** | À la une / récentes / plus anciennes repliées, mention « Réservée à certains rôles » (booléen `targeted`, rôles non exposés), liens utiles. |
| 6 | Centre d'aide | **Fait** | Recherche instantanée sans accents, catégories, « Premiers pas », FAQ, commandes Discord filtrées par permissions avec exemples, liens directs. |
| 7 | Administration | **Partiel** | Encadré « À quoi ça sert / Ce que ça change / Ce qui est protégé » + actions fréquentes sur les 14 pages admin. **Non fait** : explication réglage par réglage dans les formulaires, nouvelle séparation essentiel/avancé de la configuration, des rappels et des opérations. Aucun réglage modifié automatiquement. |
| 8 | Immersion visuelle | **Partiel** | Emblèmes vectoriels originaux (clés, coffres, armures, objets, guides, mécaniques, astuces, glossaire, lieux) et silhouettes d'armes/véhicules choisies d'après le type réel. **Non fait** : aucune image matricielle ou photographique (aucune source légalement réutilisable) ; pas d'illustrations dédiées pour l'accueil, les parcours de l'Académie, les actualités ni les opérations. Jamais présenté comme capture officielle (mention sur la page). |
| 9 | Micro-interactions | **Partiel** | Squelettes (`.skeleton`, `loading.tsx`) respectant `prefers-reduced-motion` (vérifié : animation `none`), filtres dans l'URL, retour naturel, navigation clavier (lien d'évitement testé), favoris existants. **Non traité spécifiquement** : retour de défilement, retour visuel après chaque action. |
| 10 | Cohérence entre univers | **Partiel** | Liens pertinents ajoutés (recherche, aide, profil, annonces → LIVE/Opérations, classement ↔ profils, états vides → INTELLIGENCE). Les liens existants fiche→comparateur, opération→STRATEGY, module Académie→fiches sont conservés. Pas de passage systématique sur toutes les pages. |
| 11 | Finalisation mobile | **Fait** pour les pages examinées | Vide sous le titre des Finances corrigé ; encadrés repliables à hauteur correcte (cause : `min-h-11` sur `<summary>` sans centrage, 28 occurrences corrigées) ; en-têtes admin sans doublon ; recherche encyclopédie et filtres du classement raccourcis. Captures ordinateur, iPhone SE et Pixel 7 examinées pour recherche, classement, profil, annonces, aide et pages admin ; **les dernières corrections n'ont été recapturées qu'en iPhone SE** (recherche WEAPON, rappels). |
| 12 | Audit visuel (Unslop) | **Partiel** | Défauts concrets trouvés puis corrigés : silhouette d'arme générique, podium dupliqué dans la liste, avatar vide avant hydratation, résumé répété sur téléphone, filtres trop hauts, vides sous les encadrés. Pas de nouvelle refonte de direction artistique. |
| 13 | Validation finale | voir §5 | |

## 5. Validation
- Prettier, ESLint (`apps/web/src`, scripts de test, configuration), `tsc` : propres. `next build` : réussi (le build détecte les imports interdits de `@robrun/core` dans les composants clients).
- Parcours navigateur `test-support/journeys-phase1291.cjs` : **19/19** (ordinateur et iPhone SE : catalogue filtré, retour avec filtres conservés, lien de retour forgé ignoré, état vide, recherche d'aide, ouverture d'un profil, clavier, animations réduites).
- Suite complète sous rôles restreints (PostgreSQL réel, rôles `robrun_app`/`robrun_bot`) : **1707 verts / 2 rouges sur 1709**, les 2 échecs ont été corrigés puis relancés verts (29/29 sur les 3 fichiers concernés). Cause 1 : la fiche membre lisait la liste des administrateurs principaux alors qu'une analyse statique impose de ne la lire que dans quelques fichiers ; la lecture, inutile (la page n'affiche pas les permissions), a été retirée. Cause 2 : le test d'annonces listait les champs exposés ; il comprend maintenant volontairement `targeted` (booléen, rôles toujours non exposés). La suite complète n'a pas été relancée en entier après ces deux corrections.
- Tests ajoutés/mis à jour : `phase1291b-ui-helpers` (validation de `fromParam`), `phase2-announcements` (champ `targeted`, rôles toujours non exposés).
- Revue de sécurité indépendante (relecteur en lecture seule) : **aucune faille confirmée**. Points relevés : (a) documentation de `/live` alignée (page `intel.view`, API `intel.view` + `wiki.view`) ; (b) un profil de membre parti reste consultable avec la mention « a quitté le serveur » (cohérent avec l'annuaire, qui liste aussi les membres partis) ; (c) les favoris sont filtrés par le menu autorisé côté consommateurs.
- Audit des dépendances : `npm audit --omit=dev --audit-level=high` sans vulnérabilité (dernière exécution plus tôt dans la session, aucune dépendance ajoutée depuis).
- Captures : `docs/captures-phase-12-9-1/apres-suite/` (60 images JPEG).

## 6. Limites honnêtes (à retenir)
- Démonstration uniquement sur le serveur de développement (le mode production refuse volontairement la surcharge Discord, non affaiblie) : l'indicateur « N » de Next apparaît sur les captures.
- Discord factice : avatars en initiales dans les captures ; aucun test avec un vrai Discord, aucun message, aucune transaction, aucun Wipe réels.
- Aucune visuel matriciel ni officiel ; participation aux opérations des autres membres non affichée (pas de permission).
- Le serveur de démonstration a été interrompu une fois par manque de mémoire pendant les vérifications lourdes.

## 7. Reste à faire
Explications réglage par réglage et séparation essentiel/avancé des formulaires d'administration ; illustrations originales supplémentaires (accueil, Académie, actualités, opérations) ; retour visuel après action et retour de défilement ; recapture Pixel 7 des dernières corrections ; test unitaire « membre sans droits finances : aucun montant » sur la fiche membre. **La phase 12.9.1 n'est donc pas entièrement terminée.**

## 8. Finition premium et validation définitive (troisième demande)

Reprise depuis `4e9777c`, sans refonte générale. Aucune permission, migration, route ni règle métier ajoutée.

### 8.1 Transformations
- **Administration intuitive** : composant `ui/setting.tsx` (`Field`, `SettingHelp`, `AdvancedBlock`) : pour chaque réglage important, nom clair, explication visible, « Utilité et conséquences » repliable, valeur recommandée, prérequis ; technique replié. Appliqué à : identité du site, rappels, opérations, départ collectif, veille, état du bot (« Que faire selon l'état ? »), permissions (« Comment lire cet écran ? »), automatisations (salon, informations affichées). Configurations existantes inchangées.
- **Immersion** : `ui/scenes.tsx`, scènes SVG vectorielles **originales** (accueil, encyclopédie, ACADEMY, STRATEGY, LIVE, opérations, intelligence, clan, admin), en-têtes immersifs et bandeaux compacts, masquées en dégradé ; mention « Illustration originale EL ZOBIUM, pas une image du jeu ». Aucun fichier image : 0 requête réseau supplémentaire.
- **Micro-interactions** : confirmations (toasts) pour favoris, copie du tableau, progression Académie, partage d'équipement, épinglage ; `prefers-reduced-motion` respecté ; filtres et position de défilement conservés au retour (testé : 600 px avant et après).
- **Exploration** : parcours A–G sans impasse ; lien « Préparer l'équipement » → `/strategie?onglet=equipement`.
- **Profils** : bloc d'identité compact sur téléphone, aucune section vide inutile ; progression Académie toujours privée ; `/membres/[id]` ne lit plus la liste des administrateurs.
- **Mobile** : en-tête de colonne « Depuis », puces « Recommandé » compactes, carte d'identité 430 px → compacte.

### 8.2 Défauts trouvés et corrigés (captures réellement examinées)
Scène d'accueil cachée derrière la carte (désormais ancrée en bas de l'en-tête) ; scène latérale trop rognée ; bords rectangulaires durs (masques radiaux) ; puce d'aide trop haute sur téléphone ; carte de profil trop haute ; colonne « Ancien… » tronquée ; `<summary>` avec vide sous le texte (28 emplacements).

### 8.3 Captures et parcours
Dernier lot examiné (ordinateur et iPhone SE) : accueil, encyclopédie, catalogue armes, Académie, STRATEGY, LIVE, opérations, INTELLIGENCE, classement, aide, annonces, profil, annuaire, fiche membre, finances, admin (configuration, rappels, automatisation, opérations, permissions, bot, veille). Le script de capture s'est interrompu avant le lot Pixel 7 de ce dernier passage (les pages Pixel 7 et admin téléphone avaient été examinées dans les lots précédents) : limite signalée. Sélection : `docs/captures-phase-12-9-1/selection/` (15 images). Parcours navigateur : **29/29** (ordinateur, iPhone SE, mouvement réduit).

### 8.4 Performances (serveur de développement : indicatif)
HTML 242–522 Ko, 12–16 requêtes/page, 0 image hors avatars Discord, CLS ≈ 0 (accueil 0,07 au pire), mémoire JS ≈ 51 Mo. Build de production : JS partagé 103 Ko, pages 115–131 Ko, inchangé par rapport à avant ce lot.

### 8.5 Limites
Illustrations vectorielles uniquement (pas de visuels raster/photographiques) ; si un rendu plus riche est voulu, emplacements à fournir : bandeau d'en-tête 1280×420 px (un par univers : Accueil, Encyclopédie, ACADEMY, STRATEGY, LIVE, Opérations), bandeau compact 640×230 px, format WebP < 80 Ko. Démonstration réalisable seulement en développement (la production refuse la surcharge Discord, volontairement). Aucun test avec un vrai Discord.
