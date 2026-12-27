# Rapport de dépenses graphiques — Phase 13.7.5

| Élément | Valeur |
| --- | --- |
| Autorisation | 27/12/2026 : lot prioritaire 1, plafond strict 0,35 pollen Quest, aucun débit payant |
| Rendus | 33 (z-image-turbo, 2 MP, 0,004 chacun) |
| Dépensé (Quest) | **0,132** (solde Quest 0,5105 → 0,3785) |
| Dépensé (payant) | **0** (solde payant 0,18625 inchangé) |
| Cumul outil | 4,8695 / 5,1895 |
| Journal | `assets/illustrations/imagegen/depenses-quest.jsonl` (étape `graphics-13-7-5`) |
| Rendus retenus | 23 (16 icônes, 3 scènes, 4 bannières) ; 10 écartés (défauts de détourage, objets coupés, sujet ambigu) |

Aucune recharge, aucun appel de modèle payant. Lots suivants : `docs/CATALOGUE-GRAPHIQUE-13-7-5.md` §8 (non lancés).

## Lot 2 (étape `graphics-13-7-5b`, plafond strict 0,35 Quest)

| Élément | Valeur |
| --- | --- |
| Autorisation | 27/12/2026 : « ensemble des lots graphiques restants du catalogue 13.7.5, plafond strict 0,35 pollen Quest, après vérification du solde réel » |
| Solde réel vérifié avant lancement | Quest 0,3785 · payant 0,18625 |
| Rendus | 38 (28 du lot, 6 relances de 3 sujets à reflets verts, 4 relances de 2 sujets à ombre de sol), 0,004 chacun |
| Dépensé (Quest) | **0,152** (solde Quest 0,3785 → 0,2265) ; plafond de l'étape non atteint |
| Dépensé (payant) | **0** (solde payant 0,18625 inchangé, vérifié en direct) |
| Cumul outil | 5,0215 / 5,1895 |
| Rendus retenus | 26 icônes et 2 scènes (`fond-recrutement`, `fond-sauvegardes`) |

Quantité contre qualité : aucun rendu supplémentaire n'a été lancé pour « remplir » le plafond. Les trois tampons et sabliers
(recrutement) ont été régénérés avec « matière mate, aucun reflet vert » (les reflets du fond mordaient la silhouette) ; le classeur
et l'écu de salon ont été régénérés « sans ombre au sol » (traînée verte collée au pied).

**Détourage** (`tools/imagegen/graphics-13-7-5-cutg.py`, relancé sur les 42 icônes des deux lots) : ligne de pied (ombre et reflet du sol retirés),
traînée latérale au pied, frange verte de 3 px retirée, petits trous fermés. Mesure automatique sur la frange : aucune icône au-dessus de 3 % de
pixels verts de bord. Défaut restant, signalé : petite encoche claire au bas du classeur `salons-categorie` (visible seulement ≥ 128 px).
Masters PNG (`assets/illustrations/premium-13-7-5/masters`), WebP, rendus originaux (`originaux`) et sélections (`imagegen/graphics-13-7-5/retenues`) conservés.
