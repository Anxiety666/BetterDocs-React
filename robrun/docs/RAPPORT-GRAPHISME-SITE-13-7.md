# Rapport graphique du SITE — phase 13.7 (production, intégration, avant/après)

Autorisation reçue le 24/12/2026 : production des 62 ressources du catalogue `docs/AUDIT-GRAPHIQUE-SITE-13-7.md`, plafond supplémentaire **1,50 pollen Quest**, dans le plafond global de phase (3,1185). Quest seul ; aucune recharge, aucun prélèvement payant, aucun renommage, aucune image du jeu.

## 1. Comparatif de modèles (échantillon d'emblèmes)

3 emblèmes (ACADEMY, COMMAND CENTER, SMART AUTOMATION) × 3 modèles, même consigne, même graine (`assets/illustrations/imagegen/site-13-7/comparatif/`).

| Modèle | Prix mesuré / image | Lecture à petite taille | Matière et relief | Remarque |
| --- | --- | --- | --- | --- |
| **Z-Image Turbo** | 0,004 | **très bonne** (formes franches, symbole centré) | riveté, métal, émail, bon relief | **retenu** pour toutes les familles |
| FLUX.2 Klein 4B | 0,005 | moyenne (symboles plus fins) | rouille, patine réaliste | symbole COMMAND peu lisible (drapeaux croisés confus) |
| FLUX.1.1 Pro | 0,03 | moyenne (plus sombre, détails fins) | très détaillé | **refus de modération** sur COMMAND ; 7× plus cher, pas de gain de lisibilité |

Décision : Z-Image Turbo pour les emblèmes, les classes d'armes/objets et les scènes. Le coût moindre n'est pas le critère : c'est le modèle qui rend le mieux à 24–112 px dans ce test. FLUX.1.1 Pro reste disponible en repli (même plafond Quest) pour une reprise ciblée.

## 2. Production

63 créations (graine 51, un seul passage) : 17 classes d'armes/munitions, 25 classes d'objets et de véhicules, 10 emblèmes d'univers, 11 scènes (5 catégories d'encyclopédie, 6 fonds). Outil : `tools/imagegen/site-13-7-run.mjs` (une génération à la fois via `quest-one`, solde payant relu avant/après, plafond d'étape 0,50). Détourage local (`site-13-7-finalize.py`, `site-13-7-trim.py`), originaux conservés (C2PA conservé), provenance `assets/illustrations/premium-site-13-7/provenance.json`.

**Dépense Quest de ce lot : voir `docs/RAPPORT-DEPENSES-13-7.md` (relevé du journal `depenses-quest.jsonl`) ; solde payant inchangé 0,18625.**

## 3. Intégration réelle

- **Classes d'armes et d'objets** : `Glyph` (`components/ui/glyphs.tsx`) affiche l'illustration raster de la classe (`GLYPH_ART`, `glyphArtId` dans `lib/glyph-kind.ts`) ; plusieurs styles par classe (4 fusils, 4 pistolets-mitrailleurs, 3 pistolets, 2 fusils à pompe, 3 véhicules terrestres…) choisis de façon **stable par famille** (le suffixe Mk est ignoré : Mk1/Mk2/Mk3 d'une famille gardent la même illustration). Remplace les silhouettes au trait **partout** où `Glyph` est utilisé : inventaire de l'encyclopédie, fiches, STRATEGY (comparateur, catalogue), ACADEMY, COMMAND CENTER, LIVE. Classes sans illustration raster (`house`, `generic`) : l'ancienne silhouette reste (repli honnête).
- **Étiquetage** : la note `GlyphNote` dit désormais « Illustrations originales et génériques d'une classe d'arme, de véhicule ou d'objet (temporaires) : ce ne sont pas des images du jeu ». Le pied de page du site reste inchangé.
- **Emblèmes des 10 univers** : `UNIVERSE_ICON` pointe vers les nouveaux emblèmes (ACADEMY, STRATEGY, INTELLIGENCE, LIVE, COMMAND, PROGRESSION, ENCYCLOPÉDIE, QG) ; grand emblème de 112 px dans les en-têtes photo (PC). POCKET (`emb-pocket`) et SMART AUTOMATION (`emb-automation`) sont produits et au manifeste ; leur placement dans les pages « En partie » et « Centre d'automatisation » reste à faire (voir §6).
- **Encyclopédie (accueil)** : les 10 cartes de catégorie ont maintenant une scène photo (5 ajoutées : Braquages, Guides, Mécaniques, Astuces, Glossaire).
- **Fonds** `fond-chargement`, `fond-progression-active`, `fond-commandement-nuit`, `fond-live-alerte`, `fond-atelier-automation`, `fond-quartier-general` : produits (`public/scenes/`, < 125 Ko), **pas encore câblés** (voir §6).

## 4. Avant / après (captures réelles)

`docs/captures-13-7-graphisme/avant/` (PC) et `apres/` (PC, iPhone SE, Pixel 7). Exemples : `armes-pc.png` (46 silhouettes identiques → 46 emplacements avec illustrations de classe), `strategy-armes-pc.png`, `encyclopedie-pc.png`, `academy-pc.png` (emblème d'univers).

## 5. Armes authentiques — chantier séparé

Inchangé : aucune image du jeu sans autorisation écrite de l'éditeur ; les 493 associations en attente et les 2 ambiguïtés restent identifiées ; la demande reste prête (`docs/DEMANDES-AUTORISATION-13-7-A-TRANSMETTRE.md`), non envoyée. Les illustrations génériques n'en sont pas un substitut : elles portent la mention « temporaires ».

## 6. Limites et reste à faire

- Les illustrations de classe d'armes évoquent des silhouettes classiques (fusil à crosse bois, etc.) : ce sont des types génériques, pas des modèles du jeu. Le troisième style de fusil à pompe (semi-automatique) a été retiré de la rotation : il ressemblait à un fusil d'assaut.
- Non câblés : emblèmes POCKET/SMART AUTOMATION, six fonds de page, états de chargement animés.
- Les silhouettes au trait restent dans `glyphs.tsx` (repli), conformément à `docs/AUDIT-SVG-DECORATIFS-13-7.md`.

## Suite : fonds, bandeaux d'administration, emblèmes raster, couverture des objets

- **Bandeaux d'administration** : la variante `functional` de `PageHero` accepte une photo de scène (`sceneOf` : `fond-atelier-automation`, `fond-quartier-general`, `fond-commandement-nuit`, `fond-live-alerte`, `fond-progression-active`). L'écran de chargement des pages privées utilise `fond-chargement`.
- **`Emblem` (accueil, encyclopédie)** : rendu raster (icônes `objet-*`, scènes `cat-*`), l'ancien trait SVG reste le repli.
- **Couverture visuelle des 495 objets** (`scripts/visual-coverage-13-7.ts`, `docs/COUVERTURE-VISUELLE-13-7.md`) : avant ce lot 471/495 (95,2 %, les 24 « structures » restaient en silhouette) ; après : **495/495 (100 %) par illustration ORIGINALE de classe**, **0/495 (0 %) par image authentique du jeu** (aucune autorisation écrite). Les deux taux restent distincts partout.
- **Affinage par identifiant** (`SLUG_ART` dans `glyph-kind.ts`) : 30 sous-classes (montres, ordinateurs, flacons, coffres-forts…) pour réduire la répétition ; toujours génériques, jamais l'image d'un objet précis.
- **Détourage** : `tools/imagegen/site-13-7-despill.py` retire les traînées de clé magenta ; appliqué aux 30 nouveaux masters et à `emb-quartier-general` ; refusé sur les autres emblèmes (il retirait des zones violettes légitimes : masters restaurés depuis git).
- **Défauts corrigés lors de l'audit navigateur (PC, iPhone SE, Pixel 7)** : en-têtes d'administration sans image, boutons « Tout marquer comme lu » / « Préférences » empilés et tronqués, frange magenta de la tour du quartier général, carte « Longhorn Van » en trait. Le calcul du solde de la Banque s'affiche bien après chargement (la capture précédente était trop rapide).

## Clôture graphique de la phase 13.7 (25/12/2026)

- **Unicité réelle** : avant cette passe, les 495 objets n'utilisaient que **64 illustrations distinctes (13 %)** ; tous les fusils et pistolets-mitrailleurs avaient la silhouette d'un AK. Après : **102 illustrations distinctes** (maximum 17 objets pour une même illustration, contre 28), 495/495 couverts par une illustration originale de classe, **0 image authentique (0 %)**. Détail par illustration : `docs/COUVERTURE-VISUELLE-13-7.md` et `docs/ressources/usage-illustrations-13-7.json`.
- **Une silhouette par famille d'arme** (17 familles, suffixe Mk ignoré) et par modèle de véhicule, via `SLUG_ART` ; hash de choix par défaut remplacé (FNV-1a + mélange) car l'ancien renvoyait presque toujours la même variante. Test : `phase137-glyph-variety`. Ces illustrations restent **génériques** (jamais présentées comme des images du jeu, `GlyphNote`) ; les familles de pistolets-mitrailleurs gardent des ressemblances (corps noir, chargeur droit) : limite d'un modèle d'image générique.
- **Reprises** : 7 + 8 (graines 52 et 53) pour les armes trop proches d'un AK, la clé de yacht (boule orange parasite), les gemmes, la vodka et le congélateur.
- **Détourage** : l'ancien retrait de teinte percait des trous à l'intérieur de plusieurs objets (cargaison, coffre-fort, bijou, ordinateur) ; `site-13-7-despill.py` ne retire désormais que les pixels de clé **reliés à l'extérieur transparent** (`DESPILL_EDGE=1` par défaut), puis les 115 masters ont été regénérés depuis les originaux. Restent de petits ombrages rouges au pied de la bague, du bijou et de la gemme et des bords irréguliers sur `objet-piece-moteur`/`objet-preuve` (défauts d'origine du modèle, jugés acceptables, non corrigés pour ne pas abîmer les œuvres).
- **Audit des 241 autres ressources** (écussons des 20 paliers, 23 trophées, 17 distinctions, 6 médailles, 10 grades, 16 cadres, 4 anneaux, 9 bannières, 8 escouades, emblèmes d'univers, sceaux, caisses, notifications…) : planches relues par famille (fond sombre) ; cohérence de matière (acier patiné, cuivre, éclairage chaud) et de proportions confirmée ; aucune reprise nécessaire (franges roses ténues sur `niveau-*`, `medaille-peu-commune`, `cadre-forge`, jugées invisibles aux tailles d'usage).
- **Mouvement** (voir `docs/AUDIT-ANIMATIONS-13-7.md`) : notifications qui apparaissent (`toast-in`), icône de tuile qui réagit au survol ; tout le reste (entrée de page, célébration de niveau, déblocage de récompense, squelettes) existait déjà et respecte `prefers-reduced-motion` ET la préférence du site `data-motion='reduce'`.
- **Bibliothèque graphique complète** : `node tools/graphic-library-13-7.mjs [--standalone]` → `docs/bibliotheque-graphique-13-7/index.html` (425 ressources : 411 intégrées, 14 disponibles non utilisées ; aperçu clair/sombre, échelle de tailles, emplacements dans le code, utilité, provenance, filtres et recherche, taux de couverture séparés originales/authentiques).
- **Captures** PC / iPhone SE / Pixel 7 de 8 pages (accueil, inventaires armes/véhicules/clés, PROGRESSION, identité, notifications, atelier SMART) : dans le ZIP final.
