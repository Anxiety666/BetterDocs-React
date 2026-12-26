# Dépenses graphiques — phase 13.7.4 (chiffrage soumis à autorisation)

## Soldes lus en direct (lecture seule, `node tools/imagegen/cli.mjs quest-plan`)

| Poste | Valeur |
| --- | --- |
| Solde Quest (palier) | **1,0065** |
| Solde payant | **0,18625** (inchangé, jamais touché) |
| Dépensé Quest, cumul de l'outil | 4,2415 sur 5,1895 (reste 0,948 sous le plafond cumulé) |
| Clé Quest seule (vérifiée en direct) | oui |
| Dépensé pendant 13.7.4 | **0** (aucune génération lancée) |

## Chiffrage des créations encore nécessaires (Z-Image Turbo, 0,004 Quest / mégapixel, 1 MP ≈ 0,0042)

| Lot | Contenu | Rendus (avec reprises) | Coût estimé |
| --- | --- | --- | --- |
| A | Emblème du centre Discord + bannière large (1536×640) | 6 | 0,025 |
| B | Illustrations de modération (avertir, exclure, expulser, bannir, supprimer, signaler) | 12 | 0,050 |
| C | Sondages, annonces, annonces programmées | 6 | 0,025 |
| D | États vides et connexion (reconnexion, aucune annonce, historique vide, droits retirés, synchronisation en direct/repli) | 10 | 0,042 |
| E | Remplacement des icônes décoratives vectorielles (état de synchronisation, modération) par du raster | 8 | 0,034 |
| F | Derniers défauts de découpe des 495 objets (régénération ciblée, ~30 objets × 2) | 60 | 0,252 |
| | **Total estimé** | **102** | **≈ 0,43 Quest** |

Marge de sécurité à prévoir : +25 % (reprises supplémentaires) → **plafond d'étape demandé : 0,55 Quest**.
Reste du solde Quest après plafond : ≈ 0,46. Paiement : **0**. Aucun modèle `paid_only`.

## Ce qui est déjà fait gratuitement
- Réutilisation des illustrations raster existantes (`emb-discord`, `vide-salon`, `vide-recherche`, `vide-hors-ligne`) dans le centre ; l'état « connexion interrompue » affiche désormais l'illustration hors ligne.
- Retouche locale de six icônes de niveau (commit `12b155c`).

## Autorisation nécessaire
Aucune génération n'est lancée et la configuration du budget (`imagegen.config.json`) n'a pas été modifiée : l'entrée d'étape `graphics-13-7-4` doit être autorisée par l'utilisateur (plafond proposé : 0,55 Quest, 0 payant).
