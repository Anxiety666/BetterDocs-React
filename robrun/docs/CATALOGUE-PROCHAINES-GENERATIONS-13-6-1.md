# Catalogue des prochaines générations — lots B à E (phase 13.6.1)

> **Lots B à E : générés et intégrés le 20/12/2026 en z-image-turbo (Quest, 0,1365 pollen, 0 payant) — voir `docs/RAPPORT-QUEST-13-6-1.md`. Le tableau ci-dessous est l'estimation FLUX.2 Pro d'origine, conservée pour mémoire.**

**Aucune de ces générations n'est lancée ni autorisée.** Les prompts et la file sont prêts (`tools/imagegen/premium-prompts-13-6-1.json`, `premium-queue-13-6-1.mjs`) ; rien ne part sans une nouvelle autorisation écrite de l'utilisateur ET une recharge (le solde payant de 0,18625 ne couvre pas tout, et le plafond cumulé de 1,90 laisse 0,08625).

Coût mesuré : planche 2×2 à 4 MP = 0,05625 pollen (2 MP = 0,03375). Une planche refusée par la modération est facturée 0 (constaté en 13.6.1, A2) mais doit être reformulée.

| Lot | Icônes | Planches | Coût de base | Avec reprises (≈ +1/3) | Cumul avec reprises |
|---|---|---|---|---|---|
| B | 8 | 2 | 0.11250 | 0.16875 | 0.16875 |
| C | 8 | 2 | 0.11250 | 0.16875 | 0.33750 |
| D | 8 | 2 | 0.11250 | 0.16875 | 0.50625 |
| E | 4 | 1 | 0.05625 | 0.11250 | 0.61875 |

Total de base : 7 planches = 0,39375 pollen ; avec reprises ≈ 0.61875. Solde payant actuel 0,18625 → **recharge nécessaire** au-delà du lot B.

## Lot B

| Icône | Catégorie | Priorité | Usage prévu |
|---|---|---|---|
| `identite-atelier` | identité | P1 | Atelier d'identité (en-tête, raccourcis) |
| `identite-collection` | identité | P1 | Collection de cosmétiques |
| `identite-carte` | identité | P1 | Carte de joueur, export PNG, aperçu Discord |
| `identite-raccourcis` | identité | P1 | Raccourcis personnels, favoris, En partie |
| `pocket-minuteur` | mode En partie | P1 | Minuteurs du mode En partie |
| `pocket-aide-memoire` | mode En partie | P1 | Aide-mémoire du mode En partie |
| `pocket-installer` | mode En partie | P1 | Installation de l'application (PWA), invite « Installer » |
| `notif-rappel` | notifications | P1 | Rappels d'opération, comptes à rebours |

## Lot C

| Icône | Catégorie | Priorité | Usage prévu |
|---|---|---|---|
| `mission-combat` | missions et escouades | P2 | Mission : combat |
| `mission-butin` | missions et escouades | P2 | Mission : butin / collecte |
| `mission-logistique` | missions et escouades | P2 | Mission : logistique / ravitaillement |
| `mission-escorte` | missions et escouades | P2 | Mission : escorte / transport |
| `mission-reconnaissance` | missions et escouades | P2 | Mission : reconnaissance |
| `mission-construction` | missions et escouades | P2 | Mission : construction |
| `banniere-escouade` | missions et escouades | P2 | Bannière d'escouade (COMMAND CENTER, cartes) |
| `notif-depart` | missions et escouades | P2 | Départ collectif, annonces de départ |

## Lot D

| Icône | Catégorie | Priorité | Usage prévu |
|---|---|---|---|
| `grade-eclaireur` | grades et niveaux | P3 | Grade Éclaireur (niveaux 10-19) |
| `grade-tacticien` | grades et niveaux | P3 | Grade Tacticien (niveaux 40-49) |
| `grade-champion` | grades et niveaux | P3 | Grade Champion (niveaux 60-74) |
| `grade-legende` | grades et niveaux | P3 | Grade Légende (niveaux 75-89) |
| `anneau-niveau-acier` | grades et niveaux | P3 | Cadre de niveau (centre vide : le numéro est écrit en code) — niveaux 1-29 |
| `anneau-niveau-bronze` | grades et niveaux | P3 | Cadre de niveau — niveaux 30-59 |
| `anneau-niveau-or` | grades et niveaux | P3 | Cadre de niveau — niveaux 60-89 |
| `anneau-niveau-mythe` | grades et niveaux | P3 | Cadre de niveau — niveaux 90-100 |

## Lot E

| Icône | Catégorie | Priorité | Usage prévu |
|---|---|---|---|
| `saison-sceau` | saisons et événements | P4 | Récompense de saison : sceau |
| `saison-recompense` | saisons et événements | P4 | Récompense de saison : colis |
| `defi-evenement` | saisons et événements | P4 | Défis d'événement / de saison spéciale |
| `objectif-collectif-atteint` | saisons et événements | P4 | Objectif collectif atteint, célébration |

En attendant, chaque emplacement utilise l'icône de substitution du tableau de réutilisation (`direction-artistique-13-6-1.json` → `reutilisation`) : aucune place vide.
