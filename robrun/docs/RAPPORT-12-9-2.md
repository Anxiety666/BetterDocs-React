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

---

# Généralisation (après validation des principes : 7,1/10 → objectif plus ambitieux)

Mêmes garanties : aucune règle métier, permission, route, migration, donnée, configuration ni automatisation modifiée (catalogue = 45, aucune migration, `git diff` limité à `apps/web/src`, `public/scenes/` et documentation).

## Ce qui a changé, point par point
1. **Identité** : surfaces rehaussées sur tout le site (`.card` plus claire et mieux bordée), famille de composants `da-*` (tableau de mission, fiche-trophée, casier d'arme, carte de joueur, replis), repères d'angle tactiques en signature, libellés d'univers en police d'affichage.
2. **Navigation latérale** : colonne élargie (19 rem), lignes de 48 px (40 px sur ordinateur), texte 15 px, pastille d'icône teintée par univers, libellés de catégorie colorés avec filet, état actif (surface teintée + barre verticale + pastille pleine), bloc **Administration** distinct (cadre acier, replié hors administration). Favoris, recherche rapide et permissions inchangés (même table `NAV_GROUPS`).
3. **Accueil** : tableau de mission conservé ; « À découvrir » en fiches-trophées (rareté lue dans la fiche) ; Académie plus large ; statistiques du clan **repliées** (« L'état du clan », bouton Afficher/Replier) pour ne plus dominer ; raccourcis avant les statistiques. Emplacement d'illustration immersive `home.webp`.
4. **Encyclopédie** : cartes avec type, rareté (lue), **prix d'achat/revente lus dans le résumé** (« n.d. » sinon), fiabilité ; le résumé ne répète plus ce qui est déjà affiché ; **trois densités** (Grille, Compacte, Liste) ; **variantes Mk1/Mk2/Mk3 regroupées visuellement** (une carte-famille, chaque variante garde sa fiche, son lien et ses données ; bouton « Variantes regroupées/séparées » ; `?grp=non`).
5. **STRATEGY** : sélecteur mobile conservé ; recommandations en **rangée compacte** sur téléphone + lien « Aller aux filtres et au budget » ; cartes d'arme façon casier (silhouette, prix, 3 barres) ; comparateur en « atelier » (barres relatives par ligne, meilleur valeur mise en évidence, « n.d. » conservé, jamais d'estimation).
6. **INTELLIGENCE** : moteur inchangé ; **réponse directe en grand** avant tout le reste ; tableaux puis réserves (« À vérifier » toujours visible) ; sources compactées (3 + « N autres sources ») ; zone de saisie plus compacte sur téléphone.
7. **ACADEMY** : carte des **cinq parcours** (étapes numérotées, progression réelle, étape en cours), « prochaine étape » mise en avant, bannière par parcours ; aucune récompense ni changement de rôle Discord ; rien d'inventé.
8. **LIVE** : magazine — « À la une », « À lire aussi » (2 publications), rubriques (Serveurs, Encyclopédie, Joueurs), chronologie ; dates et sources inchangées ; **pas de traduction automatique** (aucun service payant ni envoi externe) : les textes anglais de la source restent affichés tels quels, ce que le rapport signale honnêtement.
9. **Profils et annuaire** : carte de joueur avec bandeau teinté par la couleur du rôle le plus haut (donnée Discord existante) ; cartes d'annuaire à barre de rôle. Permissions et confidentialité inchangées (aucune donnée nouvelle).
10. **Administration** : cartes d'automatisation avec État / Salon / Fréquence / Prochaine exécution toujours visibles (réglages manquants signalés « À choisir »), détails repliés ; tableaux des rappels transformés en **cartes sur téléphone** ; configurations existantes intactes.
11. **Connexion** : portail immersif (scène, titre, présentation courte, bouton Discord de 56 px, carte à repères), informations légales et protections d'authentification inchangées.
12. **Illustrations** : `ScenePhoto` posé sur chaque scène (`public/scenes/<nom>.webp`, **`<nom>-tel.webp` pour le téléphone**, repli = version large puis motif vectoriel). Fichier absent : rien n'est peint, aucune image cassée. Noms : `home`, `wiki`, `academy`, `strategy`, `live`, `intel`, `admin`, `clan`, `login`. Aucune image générique n'a été ajoutée.

## Limites
- Les captures sont prises sur le serveur de démonstration (données fictives) ; avatars Discord en initiales (hôte bloqué).
- Prix et rareté sont **lus** dans le résumé des fiches ; une fiche sans ces mentions n'affiche pas de bloc de prix.
- Le regroupement des variantes ne s'applique qu'aux noms se terminant par « Mk + nombre ».

## Validation technique complète après généralisation
| Contrôle | Résultat |
| --- | --- |
| Prettier (`apps/web/src`, docs) | propre |
| ESLint (`apps/web/src apps/web/test test-support scripts eslint.config.mjs`) | 0 erreur |
| `tsc --noEmit` (web) | 0 erreur |
| Suite complète sous rôles restreints (`robrun_app`, `robrun_bot`) | **1712/1712**, 115 fichiers |
| `npm run build` | OK |
| `npm audit --omit=dev --audit-level=high` | 0 vulnérabilité |
| Parcours navigateur `journeys-phase1291.cjs` (ordinateur + iPhone SE) | **29/29** (aucune assertion modifiée) |
| Captures finales (ordinateur, iPhone SE, Pixel 7 ; membre/capitaine/propriétaire) | 111 images, aucun débordement horizontal, aucun délai dépassé |
| `git diff` depuis le début de la 12.9.2 sur `packages/`, `apps/bot`, routes API, `routes.ts` | **vide** (aucune règle, permission, migration, route ni donnée modifiée) |

INTELLIGENCE : recapturée sur la version finale (réponse complète sourcée). La recommandation affichée (ORDR-12 Mk3 = plus de dégâts soutenus, DP-9 Mk1 = meilleur rapport dégâts/prix) est cohérente avec le tableau (ORDR-12 Mk3 en tête à 182,9 dégâts/s rechargement inclus) et avec la section « Les trois profils » ; DP-9 Mk1 n'apparaît pas dans les six lignes du tableau trié par dégâts soutenus mais est détaillé dans les profils. Aucun Wipe réel, message Discord réel ni transaction réelle pendant les essais.
