# Phase 12.9.2 — Direction artistique : trois propositions (avant généralisation)

Aucune règle métier, permission, route, migration ni donnée modifiée. Changements limités à l'affichage de **trois** écrans ; le reste du site est inchangé en attendant la validation.

## Direction (méthode Unslop)
- **Produit** : espace privé des joueurs du clan ROB RUN (connaissances, préparation, opérations).
- **Caractère** : tactique, sombre et chaud, éditorial-jeu.
- **Monde** : braquages nocturnes, plans d'opération, casiers d'équipement.
- **Moments** (un par écran) : Accueil = scène + tableau de mission ; Encyclopédie = fiches-trophées ; STRATEGY = emplacements d'équipement numérotés.
- **Signature** : repères d'angle tactiques (`.da-brackets`), utilisés sur le tableau de mission.

## Les trois propositions
1. **Accueil** (`dashboard-home.tsx`) : la prochaine opération devient un « tableau de mission » dominant (surface rehaussée `.da-board`, repères d'angle, titre et compte à rebours plus grands, texte secondaire agrandi) ; Académie plus large que les deux autres cartes.
2. **Encyclopédie** (`wiki-ui.tsx`, `EntryCard`) : fiche-trophée — scène de silhouette plus grande, bandeau de couleur et pastille de **rareté lue dans la fiche** (« rareté épique » → violet, légendaire → or…, jamais inventée : absente = couleur de fiabilité), type, nom, résumé, fiabilité. Sources, niveaux de fiabilité, filtres et liste inchangés.
3. **STRATEGY** (`strategy-hub.tsx`) : les 8 onglets deviennent des emplacements numérotés (grille, état actif plein) ; **sur téléphone, un sélecteur** remplace la rangée défilante. Même logique, mêmes panneaux.

## Illustrations
`HeroArt` pose au-dessus du motif vectoriel un calque facultatif `/scenes/<univers>.webp` (dossier `apps/web/public/scenes/`, voir `docs/ILLUSTRATIONS-A-FOURNIR.md`) : fichier absent = rien n'est peint, aucune image cassée.

## INTELLIGENCE
Nouvelle capture avec réponse **complète** (attente de la fin du statut de chargement puis de l'apparition des sources) : `captures-phase-12-9-2/4-intelligence-*`. Moteur inchangé.

## Captures
`docs/captures-phase-12-9-2/` : Accueil, Encyclopédie, STRATEGY sur ordinateur (1440), iPhone SE et Pixel 7 (haut de page).

## Vérifications
Prettier, ESLint, tsc, `npm run build` OK ; tests ciblés (4 fichiers, 13 tests) OK. Limites : captures prises sur le serveur de démonstration (données fictives) ; barre du bas mobile visible au milieu des captures pleine page (artefact de capture) ; avatars Discord en initiales (hôte bloqué).

## Plan de généralisation (après validation)
Navigation latérale (lisibilité, séparation communauté/administration, espace « Découverte »), ACADEMY (parcours visuel, sans progression inventée), LIVE (éditorial), profils, administration/automatisations (vues adaptées au téléphone), écran de connexion, textes secondaires et surfaces sur tout le site.
