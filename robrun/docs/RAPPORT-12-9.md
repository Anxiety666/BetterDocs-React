# Phase 12.9 — EL ZOBIUM EXPERIENCE

Transformation de l'expérience (UX, direction artistique, ergonomie). Aucune règle métier, permission, règle financière, automatisation ni protection de sécurité n'a changé ; une seule fonction de lecture a été ajoutée au cœur (`dailyDiscoveries`). Captures : `docs/captures-phase-12-9/avant` et `apres` (script `test-support/capture-phase129.cjs`, `FULL=1` pour la page entière).

## 1. Audit visuel (captures « avant »)

Le site se lisait comme un outil d'administration sombre : fond plat quasi noir, un titre serif sur chaque page, cartes identiques cernées de filets, aucune image ni motif, barre latérale de 11 rubriques sans hiérarchie (finances et opérations au même niveau que l'assistant), accueil = liste de 15 raccourcis identiques, assistant et stratégie présentés comme des formulaires, 26 cartes d'automatisation denses (huit champs par carte), menu téléphone enfoui derrière un bouton en haut.

## 2. Direction artistique et système de design

- Univers « salle d'opérations » : fond noir chaud avec profondeur (lueur rouge profond), rouge profond comme identité commune (boutons, sélection, logo), police d'affichage **Oxanium** (tactique, anguleuse), Geist pour le texte.
- Chaque univers a sa teinte (`--u`, `data-u`) : communauté rouge, encyclopédie ambre, ZOBIUM INTELLIGENCE bleu acier, ACADEMY vert, STRATEGY orange, LIVE turquoise, clan/finances violet doux, administration ardoise.
- Composants partagés (`globals.css`, `components/ui/hero.tsx`) : `.hero` + `PageHero` (bandeau d'univers avec motif vectoriel ORIGINAL, jamais présenté comme capture du jeu), `.tile`, `.card` (surfaces en relief, filets discrets), `.chip`, `.sec-title`, `.display`, `.stat-num`, `.ring`, `.btn-quiet`. Animations discrètes (montée, survol), `prefers-reduced-motion` respecté. Plus d'emoji décoratif.

## 3. Navigation

- Menu regroupé : **Communauté** (tableau de bord, annonces, opérations, annuaire) · **Explorer** (encyclopédie, ACADEMY, Renseignements) · **Préparer** (INTELLIGENCE, STRATEGY) · **Clan et finances** · **Compte et aide** · **Administration repliée** (ouverte seulement sur une page d'administration). Table de routes inchangée côté droits ; `navItems` ordonne l'affichage.
- Téléphone : barre d'onglets en bas (Accueil, Explorer, ZOBIUM, Opérations, Menu) + feuille de menu complète (recherche, groupes, compte) ; barre supérieure réduite au logo et à la recherche. Onglets limités aux pages autorisées.
- Indicateur de position : teinte de l'univers sur l'entrée active, libellé d'univers au-dessus du titre. Favoris : non ajoutés (les favoris existent déjà dans l'encyclopédie et l'Académie).

## 4. Accueil = quartier général

Bandeau personnalisé (prochain départ collectif ou prochaine opération avec compte à rebours), « À savoir » (alertes administrateur, annonces visibles du membre), conseil du jour, fiches à découvrir (choix déterministe d'après la date dans les fiches PUBLIÉES, prolongement vers STRATEGY), carte ACADEMY (progression réelle, reprise du prochain module, avancement par parcours), assistant (questions d'exemple pré-saisies, jamais envoyées sans clic), finances des 7 derniers jours (même route que la page Finances, droits recalculés), jeu en ce moment, raccourcis, état du clan (staff), responsables. Aucune statistique ni activité inventée.

## 5. Personnalité par univers

Assistant : accueil en grille de questions, composeur arrondi au-dessus de la barre d'onglets. ACADEMY : reprise avec anneau de progression, parcours en chemin numéroté (✓ validés). Encyclopédie : catégories en tuiles teintées avec icône et compteur, les quatre principales en grand. STRATEGY : onglets teintés, surfaces en relief. Finances/clan : bandeau à motif de barres, aucune règle changée. Administration : bandeau sobre ; cartes d'automatisation en résumé d'une ligne (salon · fréquence · prochaine exécution) avec **Tous les détails** repliés ; toutes les actions et configurations conservées.

## 6. Vérifications

- Parcours navigateur `journeys-phase128.cjs` : 53/53 (pc, iPhone SE, Pixel 7), adapté aux changements voulus (menu téléphone en feuille, détails repliés).
- Audit des pages (`ui-audit-phase111.cjs`) : 0 débordement, 1 seul `h1` par page ; corrigés : libellés d'onglets 11 px → 12 px, fil d'Ariane de l'Académie et résumé « Détails » de la fiche à 44 px.
- Le serveur de développement Next redémarre parfois en cours d'audit (mémoire) : des pages « téléphone » ont alors été mesurées en échec de connexion, pas en défaut d'interface.

## 7. Limites honnêtes

- Pas d'illustration photographique : motifs vectoriels originaux seulement.
- STRATEGY garde ses graphiques en barres et tableaux (surfaces et onglets refaits, pas de nouveau comparateur visuel) ; les formulaires d'administration hors centre d'automatisation n'ont reçu que le système de surfaces et de typographie.
- Pas de barre de favoris globale ; pas de test avec un vrai Discord (inchangé).
