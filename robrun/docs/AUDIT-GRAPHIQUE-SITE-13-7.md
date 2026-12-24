# Audit graphique du SITE (phase 13.7) — constat réel, catalogue chiffré et demande de budget

Relevé du 24/12/2026 dans le navigateur (serveur de démonstration, compte propriétaire, PC). Captures « avant » : `docs/captures-13-7-graphisme/avant/`, « après » : `docs/captures-13-7-graphisme/apres/`. Aucune génération n'a été lancée pour ce document.

## 1. Ce que l'on voit réellement (pages examinées)

| Page | Constat | Gravité |
|---|---|---|
| Encyclopédie → Armes (grille « Inventaire ») | 46 emplacements = **la même silhouette au trait** par famille, identique pour Mk1/Mk2/Mk3. C'est le défaut le plus visible du site. | Critique |
| STRATEGY (catalogue d'armes) | Mêmes silhouettes au trait répétées sur 46 cartes ; aucun visuel propre à la famille. | Critique |
| Encyclopédie (accueil) | Cartes de catégories : pictogrammes fins au trait, tous du même gabarit. **Corrigé pour 5 cartes** (voir §3) ; 5 autres restent au trait (Braquages, Guides, Mécaniques, Astuces, Glossaire). | Élevée |
| PROGRESSION (non activée) / Finances / Accueil | En-têtes à scène photographique originale : bon niveau. Les icônes de menu restent des pictogrammes d'interface (volontaire). | Faible |
| 403 / 404 / états vides | Illustrations raster (verrou, boussole, jumelles, caisse) : bon niveau, déjà remplacées. | OK |

Non réexaminé dans cette passe (relevé à compléter à l'écran, captures déjà prises dans `avant/`) : ACADEMY, COMMAND CENTER, EN PARTIE, LIVE, INTELLIGENCE, atelier d'identité, centre d'automatisation.

Causes dans le code (`docs/AUDIT-SVG-DECORATIFS-13-7.md`) : `components/ui/glyphs.tsx` (silhouettes d'armes/véhicules/objets, repli honnête des 495 objets), `components/ui/emblems.tsx` (9 emblèmes de famille), `components/ui/scenes.tsx` (scènes vectorielles de repli).

## 2. Armes et objets authentiques — état de la recherche

- **Aucune image authentique n'est utilisable** : aucune source ne donne de droit de réutilisation (`docs/RECHERCHE-SOURCES-13-4-1.md`). Les 493 associations en attente et les 2 ambiguïtés restent identifiées.
- **Nouvelle piste de cette passe (non exploitée)** : un lien « Media Kit » apparaît sur la fiche de [KeenGamer](https://www.keengamer.com/games/rob-run/) (agrégateur, contenu non lu) et une galerie de 10 images sur [games.gg](https://games.gg/fr/rob-run/). Ce sont très probablement les visuels promotionnels de la fiche Steam, pas un kit d'icônes d'objets ; **rien n'a été téléchargé** (aucune autorisation écrite). Seule une réponse écrite de Kefir ouvre la voie, texte de demande prêt dans `docs/DEMANDES-AUTORISATION-13-7-A-TRANSMETTRE.md` (jamais envoyée sans votre accord).
- Conséquence : jusqu'à autorisation, les objets du jeu ne peuvent avoir que des **illustrations originales de CLASSE** (ex. « fusil d'assaut », « sac à dos »), étiquetées comme telles. Une image générée n'est **jamais** présentée comme l'image d'un objet précis (RC 5.56 Mk2, etc.).

## 3. Déjà fait dans cette passe (aucune dépense)

Les 13 scènes de catégories produites en 13.7 (`public/scenes/cat-*.webp`) n'étaient visibles que dans les listes ; elles habillent maintenant les cartes **Armes, Véhicules, Protections, Clés et cartes, Objets** de l'accueil de l'encyclopédie (`app/(prive)/encyclopedie/page.tsx`, `TILE_SCENE`, texte sur voile sombre, chargement différé, `alt=""` décoratif). Avant/après : `captures-13-7-graphisme/avant|apres/encyclopedie-pc.png`.

## 4. Catalogue des éléments à remplacer (priorités, modèle, coût, emplacement)

Tarifs Quest relus en direct : Z-Image Turbo 0,004 $/MP · FLUX.2 Klein 0,005 · FLUX.1.1 Pro 0,03 · FLUX.2 Flex 0,0375. Coûts = **estimations** (1 MP par image, meilleur de N essais, reprises comprises ; à confirmer par `quest-plan` avant chaque lot).

| P | Groupe | Emplacement réel | Nb | Modèle recommandé | Essais | Coût Quest estimé |
|---|---|---|---|---|---|---|
| 1 | **Illustrations de CLASSE d'arme** (fusil d'assaut, pompe, pistolet-mitrailleur, pistolet, etc. ; matières réalistes, relief, fond détouré) | grille Armes de l'encyclopédie, STRATEGY, fiches, comparateur, ACADEMY | 17 | Z-Image Turbo (+ reprise FLUX.2 Klein si insuffisant) | 3 | 0,20 – 0,26 |
| 2 | **Classes d'objets et de véhicules** (sacs, vêtements, ressources, médical, munitions, outils, collection, voiture, camionnette, camion, hélicoptère…) | grilles Objets/Véhicules/Protections, inventaire, états vides | 24 | Z-Image Turbo | 3 | 0,29 |
| 3 | **Emblèmes des univers** (ACADEMY, STRATEGY, INTELLIGENCE, LIVE, COMMAND CENTER, PROGRESSION, POCKET, SMART AUTOMATION, Encyclopédie, QG) : écusson détaillé, métal/cuir/émail, reconnaissable à 24 px | menu, en-têtes, cartes d'accueil, onglets | 10 | **FLUX.1.1 Pro** (meilleure tenue de forme) ou Z-Image pour économiser | 4 | 0,16 (Z-Image) – 1,20 (FLUX.1.1 Pro) |
| 4 | Scènes des 5 catégories restantes (Braquages, Guides, Mécaniques, Astuces, Glossaire) | accueil de l'encyclopédie | 5 | Z-Image Turbo | 3 | 0,07 |
| 5 | Fonds de page et en-têtes manquants (PROGRESSION active, COMMAND CENTER, LIVE : variantes) | en-têtes | 6 | Z-Image Turbo | 3 | 0,09 |
| 6 | États de chargement et transitions (cadres animés CSS sur images existantes, sans génération) | `loading.tsx`, squelettes | — | aucun | — | 0 |
| | **Total recommandé** (3 en Z-Image Turbo) | | **62** | | | **≈ 0,81 – 0,91** |
| | Variante « emblèmes en FLUX.1.1 Pro » | | | | | ≈ 1,85 – 1,95 |

## 5. Budget

- Quest : solde 3,8955 ; dépensé 1,3525 sur le plafond de 3,1185 (**reste 1,766 sous le plafond de la phase**). Le total recommandé (≈ 0,9) y tient **sans recharge**.
- La variante FLUX.1.1 Pro pour les emblèmes dépasserait le plafond restant : elle exigerait un plafond relevé (ou une partie du solde Quest hors plafond), **pas** les 5 € — les modèles utilisés sont tous compatibles Quest. Les 5 € ne serviraient que pour un modèle payant exclusif, ce que cette passe ne demande pas.
- Règle maintenue : rien n'est généré avant votre « go » sur ce catalogue.
