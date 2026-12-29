# Phase 13.8 — Audit UX, feuille de route et direction artistique (v1)

Statut : **audit et propositions seulement. Aucune refonte n'est appliquée** ; la généralisation attend votre choix de direction (§4).

## 1. Méthode (et limites honnêtes)

- Serveur de démonstration (faux Discord, base jetable), vrai navigateur (Chromium), **ordinateur 1440×900** et **iPhone SE**, rôles « propriétaire » et « membre » ; 69 captures de pages (ordinateur) et ~12 (iPhone SE) examinées visuellement le 29/12/2026. Les captures sont des fichiers de travail, non commités.
- **Non encore fait** : Pixel 7 et iPhone SE sur toutes les pages, rôles intermédiaires (officier, recrue) sur toutes les pages, contrôles de performance. Une première panne mémoire du serveur de démo a interrompu la série mobile ; elle sera refaite par lots. Le serveur de développement de Next affiche une pastille « N » flottante qui **n'existe pas en production** (elle masque le bas de la navigation sur les captures).
- Aucune permission, route ni donnée n'a été touchée.

## 2. Constats (par gravité)

| # | Constat observé | Où | Gravité |
|---|---|---|---|
| 1 | **Menu latéral trop long** : 3 groupes joueur visibles, la suite (Explorer, Préparer, Clan, puis 3 groupes admin) est cachée sous un défilement interne ; pour un propriétaire, l'administration est introuvable sans défiler ni chercher. Pas de séparation visuelle forte joueur / clan / administration. | toutes pages, ordinateur | élevée |
| 2 | **Pied de menu surchargé et tronqué** : « Mon… », « Ateli… » coupés, 4 contrôles (profil, atelier, aide, déconnexion, info, replier) sur 3 lignes. | toutes pages | moyenne |
| 3 | **Bandeau de 3 colonnes « À quoi ça sert / Ce que ça change / Ce qui est protégé »** répété sur chaque page d'administration (Autopilot, Control Center, Automatisation, Server Manager…) : ~150 px de texte avant le contenu, même quand on revient souvent. À replier après la première visite. | pages admin | élevée |
| 4 | **Doublons de présentation** : en-tête illustré + bandeau 3 colonnes + liens explicatifs + cartes de chiffres avant l'action principale (ex. Automatisation : 5 blocs avant « Configuration recommandée »). | admin | élevée |
| 5 | **Cartes imbriquées et bordures** : carte → liste → carte → badge « Critique/Courant » à droite de chaque rôle (Server Manager) ; l'information utile (état) est noyée. | Server Manager, Autopilot | moyenne |
| 6 | **Onglets du Server Manager** : 9 onglets à icône ronde, dont « Régla… » coupé sur ordinateur ; sur téléphone défilement horizontal sans indice clair. | `/admin/serveur` | moyenne |
| 7 | **Control Center** : en-tête + bandeau + bouton Server Manager avant le contenu ; l'espace de conversation (salons, fil, compositeur) n'est pas immédiatement visible et ne ressemble pas à un espace de messagerie. | `/admin/discord` | élevée (vous l'avez demandé) |
| 8 | **Autopilot** : bon parcours guidé en 8 étapes mais précédé de 4 blocs ; vocabulaire encore technique (« Mandat », « vagues », « empreinte ») ; l'étape suivante n'est pas assez dominante. | `/admin/autopilot` | élevée |
| 9 | **Mobile** : accueil et pages à gros blocs (une carte = un écran) ; 4 cartes de chiffres empilées en pleine hauteur sur Autopilot ; bouton « À propos de cette page » répété. Barre du bas variable selon la page (Accueil/Opérations/Menu, ou Accueil/Explorer/ZOBIUM/Opérations/Menu) : incohérente. | iPhone SE | élevée |
| 10 | **Page 403 mobile** : le bouton « Se déconnecter » (rouge, primaire) est visuellement plus fort que « Retour à mes pages » : mauvaise hiérarchie. | `/acces-refuse` | moyenne |
| 11 | **Écran de chargement Control Center** « Connexion à Discord… » sans hauteur réservée (page vide dessous). | `/admin/discord` | faible |
| 12 | **Vocabulaire** : « COMMAND CENTER », « PROGRESSION », « ZOBIUM LIVE », « Server Manager » en capitales ou anglais mélangés aux libellés français ; noms de produits non expliqués dans le menu. | menu | moyenne |
| 13 | Points positifs à conserver : illustrations d'en-tête cohérentes, palette sombre/rouge/cuivre reconnaissable, titres Oxanium, accueil « QG » avec compte à rebours, parcours guidé d'Autopilot, toutes cibles tactiles ≥ 44 px, axe 0 violation. | — | — |

## 3. Feuille de route proposée (chaque lot = tests, captures avant/après, axe, rôles)

1. **Lot A — Navigation** : menu en 3 « espaces » (Joueur · Clan · Administration) avec sélecteur en haut, groupes repliables mémorisés, favoris en tête ; recherche (Ctrl+K) conservée ; pied de menu réduit à profil + aide + déconnexion ; barre mobile fixe (Accueil · Explorer · Clan · Menu) identique partout. Aucune route supprimée.
2. **Lot B — Système de design** : jetons (espacements 4/8/12/16/24, 3 niveaux de carte, 1 style de badge), bandeau « À quoi ça sert » **replié après la première visite** (composant unique `PageIntro`), tableaux → listes sur mobile, états chargement/succès/erreur unifiés.
3. **Lot C — Pages à fort impact** : Autopilot (étape suivante dominante, français simple), Control Center (disposition messagerie : salons à gauche, fil au centre, compositeur fixe en bas, mobile = liste puis conversation), Server Manager (onglets à segments, liste détail).
4. **Lot D — Reste** : accueil, membres/profils, finances, classements, opérations, progression, encyclopédie, SMART AUTOMATION, administration/santé.
5. **Lot E — Validation** : captures avant/après, axe, Lighthouse (production locale), iPhone SE + Pixel 7 + ordinateur, 3 rôles, tests de non-régression des protections.

## 4. Proposition de direction artistique (à valider avant de généraliser)

- **Principe** : « salle des cartes d'un convoi » : fond très sombre quasi neutre, **un seul accent cuivre/rouge** pour l'action principale, surfaces par paliers (pas de bordure autour de chaque chose), richesse visuelle concentrée sur **un moment par page** (bannière illustrée en en-tête réduite, vignette d'objet, médaille) ; le reste calme.
- **Réutilisation des illustrations existantes** : bannières d'univers (réduites à 96 px sur mobile), icônes d'état et médailles pour les états vides et les succès, objets/armes pour l'encyclopédie et l'équipement ; aucune nouvelle génération (zéro dépense).
- **Typographie** : Oxanium conservée pour les titres, Geist pour le corps ; corps minimum 15 px, noms de produits en casse normale.
- **Maquettes représentatives** (étape suivante, avant toute généralisation) : (1) menu latéral et barre mobile, (2) Control Center en disposition messagerie, (3) Autopilot « étape suivante ». Elles seront fournies en pages HTML statiques sur le serveur de démonstration, avec captures PC/iPhone SE, **pour que vous choisissiez**.

## 5. Garanties

Aucune fonctionnalité n'est supprimée sans votre accord ; permissions, gardes serveur et journaux inchangés ; aucune dépense ; aucune action sur votre Discord.

## Complément d'audit (lot 2) — Pixel 7, rôle membre, performance

- **Pixel 7** (accueil, classement, Server Manager, Autopilot, rôle membre « Ombre » et propriétaire) : le contenu se replie correctement en une colonne ; deux défauts constatés et corrigés : (1) la barre du bas d'un membre n'a que 3 entrées (Accueil, Opérations, Menu) et elles restaient collées à gauche d'une grille de 5 colonnes → la grille s'adapte désormais au nombre d'entrées (les entrées affichées restent calculées d'après les droits) ; (2) les onglets du Server Manager étaient coupés sans indication (« T… ») → rail défilant avec dégradé de bord.
- **Rôles** : les rôles propriétaire et membre ont été parcourus en navigateur ; les rôles officier, administrateur et recrue n'ont pas été repris page par page dans cette passe (leurs droits sont couverts par les tests de permissions et `docs/MATRICE-PERMISSIONS-RECETTE.md`, mesurée en direct en 13.7).
- **Performance** : aucune mesure « avant refonte » dédiée n'a pu être refaite dans cette session (Lighthouse production = un traitement lourd à la fois) ; les références existantes restent celles de `docs/PERFORMANCE-RECETTE.md` ; une mesure comparative avant/après sera faite à la validation finale du lot E, et présentée comme mesure locale (jamais celle de Railway).
- **Redondances relevées** : cartes d'état de l'Autopilot et parcours guidé (l'étape suivante passe désormais en premier) ; deux libellés pour le même concept (« vague »/« groupe » : unifié) ; rangée d'émojis rapides doublonnant le sélecteur d'émojis (masquée sur téléphone).
