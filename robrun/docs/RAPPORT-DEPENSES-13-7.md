# Dépenses 13.7

## Lot « site » (24/12/2026) — étape `site-13-7`

Autorisation : plafond supplémentaire 1,50 Quest (cumul prévu ≤ 2,8525 sous le plafond de phase 3,1185). Dépensé : **0,339 Quest** (73 générations facturées : 9 du comparatif de modèles dont 1 refus de modération non débité, 63 du lot de production), **0 payant** (solde payant 0,18625 inchangé), aucune recharge. Solde Quest après lot : 3,5565. Cumul 13.7 : 1,6915 / 3,1185.
Modèles : Z-Image Turbo 0,004 par image 1024² ; FLUX.2 Klein 4B 0,005 ; FLUX.1.1 Pro 0,03 (comparatif seulement). Détail : `docs/RAPPORT-GRAPHISME-SITE-13-7.md`.

### Complément « objets » (24/12/2026, même étape `site-13-7`)

- 30 illustrations de sous-classes d'objets (clôture, entrepôt, titre foncier, laboratoire, tableau, statuette, cartes, bande dessinée, pièce moteur, accessoire auto, optique, camping, entretien d'arme, produits de consommation, cadeau, ordinateur, console, casque audio, appareil photo, montre, gemme, lingot, machine de laboratoire, coffre-fort, flacon, circuit, barbelé, cigares, sachet, carte d'accès) + 2 reprises (graine 52 : `objet-accessoire-auto`, `objet-casque-audio`, première version inexploitable) = **32 générations × 0,004 = 0,128 Quest**, 0 payant.
- Cumul de l'étape `site-13-7` : 0,339 + 0,004 (aide écartée) + 0,128 = **≈ 0,471 Quest sur 1,50 autorisés** (≈ 1,029 restants). Solde Quest vérifié en direct : 3,4245 ; payant inchangé 0,18625. Journal : `assets/illustrations/imagegen/depenses-quest.jsonl`.
- Aucune recharge, aucune dépense payante, aucun appel de modèle hors Z-Image Turbo.

### Complément « variété des objets » (25/12/2026, même étape `site-13-7`)

- 43 illustrations distinctes (une silhouette par famille d'arme, véhicules, clés, outils, bouteilles, bijoux, mobilier…) : 43 × 0,004 = **0,172 Quest** ; 7 reprises (armes encore trop proches d'un AK, bouteille/congélateur franges) : 7 × 0,004 = 0,028 ; 8 reprises finales (graine 53 : cinq pistolets-mitrailleurs, fusil à pompe, clé de yacht, gemmes) : 8 × 0,004 = 0,032.
- **Chiffres exacts relevés dans le journal** (`depenses-quest.jsonl`, champ `tierSpent`, recalculés par script) : étape `site-13-7` = **0,703 Quest sur 1,50 autorisés (0,797 restants)** ; phase 13.7 complète (comparatif 0,306 + production 0,663 + reprises 0,015 + site 0,703) = **1,687** ; avec les lots antérieurs du journal (0,1365 + 0,232) le cumul du journal est de **2,0555 Quest**, sous le plafond de phase 3,1185. **Dépense payante : 0** (`paidSpent` = 0 sur les 400 lignes ; solde payant 0,18625 inchangé), aucune recharge. Solde Quest vérifié en direct : 3,1925.
- Fautes de génération : 4 lignes d'erreur (refus de modération ou erreur réseau), non débitées.
