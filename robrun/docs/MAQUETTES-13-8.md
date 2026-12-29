# Phase 13.8 — Trois maquettes et recommandation

Maquettes statiques (aucune donnée réelle, rien relié à Discord) : `docs/maquettes-13-8/maquettes.html` (captures `maquettes-pc.png`, `maquettes-se.png`).

## 1. Menu latéral compact et barre mobile stable
- Sélecteur d'espace **Joueur / Clan / Admin** en tête du menu ; catégories repliables avec mémoire (`robrun.nav.groups.v1`) ; page courante = filet cuivre ; favoris en groupe.
- Mobile : cinq entrées fixes (Accueil, Explorer, Préparer, Clan, Menu) qui ne changent plus d'ordre selon les droits ; le reste est dans « Menu ».
- Déjà implémenté en partie (catégories repliables, administration en tête sur les pages d'administration, libellés du pied courts). Reste : sélecteur d'espace, barre mobile fixe, fil d'Ariane.

## 2. Discord Control Center en messagerie
- Salons à gauche, conversation au centre, compositeur collé en bas, panneau de droite repliable (mémoire `robrun.dcc.panel`).
- Déjà implémenté : hauteur de la fenêtre, défilement par colonne, compositeur toujours visible, panneau masquable, en-tête allégé, raccourcis d'émojis masqués sur téléphone.
- Reste : glisser-déposer et coller d'image avec aperçu, menu contextuel des actions secondaires, citations de réponse plus lisibles, navigation mobile liste → conversation.

## 3. Autopilot — « étape suivante » au centre
- Une carte principale dit quoi faire maintenant (un bouton) ; état et listes dessous ; réglages avancés repliés ; vocabulaire simple (« mandat », « vague », « empreinte » remplacés).
- Déjà implémenté : cartes d'état compactes sur mobile, étapes à venir estompées, étape courante mise en valeur.

## Recommandation
Retenir **les trois directions ensemble, avec une seule ligne graphique** : chrome calme (surfaces neutres sombres), **un seul accent cuivre/rouge** pour l'action principale et la sélection, richesse visuelle réservée aux illustrations raster déjà présentes (réduites, jamais décoratives). Ordre de réalisation conseillé : 1) navigation (visible partout), 2) Control Center (page la plus utilisée par le propriétaire), 3) Autopilot (une fois les libellés validés). Aucune permission, route ni migration ajoutée ; chaque lot est validé par captures avant/après sur ordinateur et iPhone SE.
