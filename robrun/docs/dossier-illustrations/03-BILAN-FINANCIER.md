# Bilan financier

Fournisseur : Pollinations (payant). 1 pollen = 1 dollar américain (documentation officielle). **Aucune recharge** n'a été faite ; aucune recharge automatique (désactivée).

- Budget autorisé par l'utilisateur : **1,0 pollen** cumulé (essais + trois illustrations).
- Marge de sécurité appliquée par l'outil : 0,15 → plafond effectif 0,85.
- Solde payant au départ : 2,00 ; après les générations : 1,57.
- **Dépensé (mesuré sur le solde) : 0,43 pollen** ; reste sous l'autorisation : 0,57 (0,42 sous le plafond effectif).
- Méthode : avant chaque appel l'outil lit le prix au catalogue, réserve le pire cas (×4 si modèle jamais facturé, ×1,25 sinon), vérifie le plafond ; après l'appel il mesure la dépense réelle sur le solde et s'arrête si elle s'écarte de la prévision.

| Job | Modèle | Écran | Résultat | Coût mesuré (pollen) |
| --- | --- | --- | --- | --- |
| j007 | FLUX.2 Pro | connexion | image (2 panneaux lisibles) | 0,03375 |
| j008 | Seedream 5.0 Pro | connexion | image (médiéval) | 0,09 |
| j009 | Nano Banana Pro | connexion | échec 400 amont | 0 |
| j010 | GPT Image 2 | connexion | image (pagode) | 0,05 |
| j011 | GPT Image 2.5 | connexion | image (pagodes) | 0,065 |
| j012 | FLUX.2 Pro | connexion | image (alternative) | 0,03375 |
| j013 | FLUX.2 Pro | QG | **retenue** | 0,03375 |
| j014–j018 | FLUX.2 Pro | STRATEGY | refus de modération (422) ×4–5 | 0 |
| j019 | Seedream 5.0 Pro | STRATEGY | **retenue** | 0,09 |
| j020 | FLUX.2 Pro | connexion | **retenue** | 0,03375 |
| **Total** | | | | **0,43** |

Par modèle : FLUX.2 Pro 4 × 0,03375 = 0,135 ; Seedream 5.0 Pro 2 × 0,09 = 0,18 ; GPT Image 2 0,05 ; GPT Image 2.5 0,065 ; total 0,43. Coût par image **retenue** : connexion 0,03375 (+ 0,3 d'essais comparatifs), QG 0,03375, STRATEGY 0,09.

**Écart catalogue / réalité** : le catalogue annonçait FLUX.2 Pro à 0,01125 (réel 0,03375, ×3) et Seedream à 0,035 (réel 0,09, ×2,6). L'outil a détecté l'écart au premier appel (arrêt automatique) et réserve désormais sur le coût mesuré. Les essais gratuits antérieurs (palier gratuit Pollinations) n'ont rien coûté mais ont été refusés (402) ; ce fournisseur gratuit est désactivé.

Source des chiffres : `assets/illustrations/imagegen/depenses.jsonl` (journal) et `budget.json` (coûts appris).
