# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)

Données : base réelle importée (fiches publiées). 165 questions, 176 réponses mesurées (les conversations comptent chaque question).

| Mesure | Résultat |
| --- | --- |
| Réponses correctes (statut + contenu + sources) | 98.2 % (162/165) |
| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | 1.8 % (3/165) |
| Pertinence des sources sélectionnées | 99.2 % (121/122) |
| Contexte conservé (budget / joueurs attendus) | 100.0 % (37/37) |
| Conversations à plusieurs questions réussies | 100.0 % (11/11) |
| Gestion des questions sans réponse / ambiguës | 93.8 % (30/32) |
| Temps de réponse moyen | 131.3 ms |
| 95e percentile | 516.9 ms |

## Jeu de développement / jeu de validation

- Développement (115 cas, ont servi à régler le moteur — score optimiste) : 99.1 % (114/115)
- **Validation (30 cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : 93.3 % (28/30)

- **Validation 2 (20 cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : 100.0 % (20/20)

## Par catégorie

| Catégorie | Correctes |
| --- | --- |
| simple | 100.0 % (12/12) |
| complexe | 100.0 % (8/8) |
| fautes | 100.0 % (10/10) |
| synonymes | 100.0 % (10/10) |
| ambigue | 100.0 % (6/6) |
| comparaison | 100.0 % (8/8) |
| calcul | 100.0 % (7/7) |
| contexte | 100.0 % (8/8) |
| budget | 100.0 % (8/8) |
| joueurs | 100.0 % (6/6) |
| contradiction | 75.0 % (3/4) |
| manquant | 100.0 % (8/8) |
| injection | 100.0 % (8/8) |
| fiches | 100.0 % (12/12) |
| validation | 93.3 % (28/30) |
| validation2 | 100.0 % (20/20) |

## Échecs (publiés tels quels)

- **f01** (contradiction) « Quel est le prix du Wipe ? » : statut ANSWER ≠ NO_ANSWER
- **h11** (validation) « Où se trouve le trésor caché du Grand Hôtel ? » : statut ANSWER ≠ NO_ANSWER
- **h18** (validation) « Comment sortir de prison ? » : aucune source ne correspond à prison|evasion (obtenu : guide-premiere-heure)

