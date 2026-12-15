# Plan de généralisation des illustrations (à valider — rien n'est lancé)

Direction artistique : `04-DIRECTION-ARTISTIQUE-UNIVERS.md`. Chiffres calculés par l'outil (`node imagegen/cli.mjs plan --embeds`), coût mesuré FLUX.2 Pro = 0,03375 pollen, Seedream = 0,09.

| Lot | Contenu | Images | Essais prévus | Modèle | Coût estimé (pollen) |
| --- | --- | --- | --- | --- | --- |
| 1 — Univers principaux | Encyclopédie, Académie, Live, Intelligence | 4 | 2 chacune | FLUX.2 Pro | 0,27 |
| 2 — Univers secondaires | Opérations, Clan et membres, Aide et compte | 3 | 2 chacune | FLUX.2 Pro (Seedream si refus : +0,056 par image) | 0,20 |
| 3 — El Zobbot | Lanterne de signal (mascotte-objet) | 1 | 2 | FLUX.2 Pro | 0,07 |
| 4 — Embeds Discord | Annonces, départ collectif, classements, bilans financiers, conseil du jour, ouverture des serveurs | 6 | 2 chacune | FLUX.2 Pro | 0,41 |
| Optionnels | Finances, Administration | 2 | 2 chacune | FLUX.2 Pro | 0,14 |

- Lots 1 à 3 : 8 images × 2 essais = **0,54 pollen**. Avec les 6 embeds : **0,945 pollen**. Avec les deux optionnels : ≈ 1,08.
- Déjà dépensé : 0,43. **Reste sous l'autorisation initiale : 0,57** (0,42 sous le plafond effectif de sécurité). Le lot 1 seul (0,27) rentre largement ; les lots 1–3 (0,54) rentrent sous le plafond de 1,0 mais dépassent la marge de sécurité ; l'ensemble nécessite **un nouvel accord** (recharge Stripe minimale : 5 $, non effectuée).
- Hypothèse d'un seul essai par image si les premiers sont satisfaisants : lots 1–3 = 0,27 ; avec embeds = 0,47.
- Variante comparative (non incluse) : 2 modèles sur une image test = +0,09 à +0,12.

## Ordre proposé

1. Valider l'avis artistique sur les 3 démonstrations.
2. Lot 1 (4 univers) → revue visuelle → éventuelles corrections de direction.
3. Lots 2 et 3 → intégration (`illustrations.mjs`, `verify.mjs`).
4. Embeds Discord après décision sur l'hébergement des images (pièce jointe ou chemin public).

## Garde-fous (inchangés)

Plafond cumulé mesuré, vérification du coût avant chaque appel, arrêt si le coût s'écarte, aucune recharge automatique, aucune génération sans votre validation artistique et financière, images toujours présentées comme générées par IA, jamais comme des captures de ROB RUN.
