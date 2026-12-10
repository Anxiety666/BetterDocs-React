# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)

Données : base réelle importée (fiches publiées). 221 questions, 236 réponses mesurées (les conversations comptent chaque question).

| Mesure | Résultat |
| --- | --- |
| Réponses correctes (statut + contenu + sources) | 97.3 % (215/221) |
| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | 1.8 % (4/221) |
| Pertinence des sources sélectionnées | 96.9 % (155/160) |
| Contexte conservé (budget / joueurs attendus) | 100.0 % (41/41) |
| Conversations à plusieurs questions réussies | 100.0 % (15/15) |
| Gestion des questions sans réponse / ambiguës | 97.9 % (46/47) |
| Temps de réponse moyen | 142.1 ms |
| 95e percentile | 541.1 ms |

## Jeu de développement / jeu de validation

- Développement (115 cas, ont servi à régler le moteur — score optimiste) : 100.0 % (115/115)
- **Validation (30 cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : 100.0 % (30/30)

- **Validation 2 (20 cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : 100.0 % (20/20)

- **Validation 3 (phase 12.3, 56 cas inédits, premier passage 12.3 : voir §« Premier passage » ci-dessous)** : 89.3 % (50/56)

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
| contradiction | 100.0 % (4/4) |
| manquant | 100.0 % (8/8) |
| injection | 100.0 % (8/8) |
| fiches | 100.0 % (12/12) |
| validation | 100.0 % (30/30) |
| validation2 | 100.0 % (20/20) |
| validation3 | 89.3 % (50/56) |

## Échecs (publiés tels quels)

- **w11** (validation3) « Compare la Banque de Looty Bay et la Galerie d’art » : aucune source ne correspond à looty-bay-bank|art-gallery (obtenu : guide-braquages-majeurs, guide-blanchiment-banque, meca-roles-civil-criminel-policier, guide-jouer-solo)
- **w12** (validation3) « Armure légère ou lourde ? » : aucune source ne correspond à body-armor|armure (obtenu : guide-combat-bases, guide-equipement-budget, meca-livraisons-arbre)
- **w13** (validation3) « Quel sac choisir ? » : aucune source ne correspond à bag|pouch|sac (obtenu : guide-choisir-arme)
- **w28** (validation3) « Which heist needs the fewest players? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à braquage (obtenu : aucune)
- **w42** (validation3) « Quel est le meilleur pizza de Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **w54** (validation3) « Comment recruter des membres pour mon clan ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à clans (obtenu : aucune)

