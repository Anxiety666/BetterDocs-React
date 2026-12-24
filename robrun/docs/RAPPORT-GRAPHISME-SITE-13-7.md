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
