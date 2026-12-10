# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)

Données : base réelle importée (fiches publiées). 293 questions, 312 réponses mesurées (les conversations comptent chaque question).

| Mesure | Résultat |
| --- | --- |
| Réponses correctes (statut + contenu + sources) | 93.5 % (274/293) |
| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | 4.8 % (14/293) |
| Pertinence des sources sélectionnées | 94.0 % (203/216) |
| Contexte conservé (budget / joueurs attendus) | 100.0 % (42/42) |
| Conversations à plusieurs questions réussies | 89.5 % (17/19) |
| Gestion des questions sans réponse / ambiguës | 90.3 % (56/62) |
| Temps de réponse moyen | 163.6 ms |
| 95e percentile | 521.8 ms |

## Jeu de développement / jeu de validation

- Développement (115 cas, ont servi à régler le moteur — score optimiste) : 99.1 % (114/115)
- **Validation (30 cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : 96.7 % (29/30)

- **Validation 2 (20 cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : 100.0 % (20/20)

- **Validation 3 (phase 12.3, 56 cas inédits, premier passage 12.3 : voir §« Premier passage » ci-dessous)** : 92.9 % (52/56)

- **Validation 4 (phase 12.5, 48 cas inédits, écrits avant toute adaptation du moteur ; **premier passage, non retouché : 62,5 % (30/48)**, commit 0aeeb6d ; le score ci-contre est APRÈS corrections du moteur et n’est donc plus indépendant)** : 81.3 % (39/48)

- **Validation 5 (recherche 12.6, 24 cas inédits, écrits APRÈS l'enrichissement du contenu et AVANT toute adaptation du moteur ; **premier passage, non retouché : 79,2 % (19/24)**, dont 4 refus attendus que l'assistant a traités par des fiches qui disent justement « non documenté » ; le score ci-contre est APRÈS une correction (mots « investissement/investir ») et n'est donc plus indépendant)** : 83.3 % (20/24)

## Par catégorie

| Catégorie | Correctes |
| --- | --- |
| simple | 100.0 % (12/12) |
| complexe | 100.0 % (8/8) |
| fautes | 100.0 % (10/10) |
| synonymes | 100.0 % (10/10) |
| ambigue | 100.0 % (6/6) |
| comparaison | 87.5 % (7/8) |
| calcul | 100.0 % (7/7) |
| contexte | 100.0 % (8/8) |
| budget | 100.0 % (8/8) |
| joueurs | 100.0 % (6/6) |
| contradiction | 100.0 % (4/4) |
| manquant | 100.0 % (8/8) |
| injection | 100.0 % (8/8) |
| fiches | 100.0 % (12/12) |
| validation | 96.7 % (29/30) |
| validation2 | 100.0 % (20/20) |
| validation3 | 92.9 % (52/56) |
| validation4 | 81.3 % (39/48) |
| validation5 | 83.3 % (20/24) |

## Échecs (publiés tels quels)

- **c02** (comparaison) « Quelle différence entre la banque et le Grand Hôtel ? » : aucune source ne correspond à looty-bay-bank|grand-hotel (obtenu : guide-cles-batiments-station-hotel-galerie, guide-braquages-majeurs, guide-points-a-confirmer, guide-jouer-solo)
- **h20** (validation) « Quel braquage ne demande aucune clé ? » : aucune source ne correspond à braquage|cle (obtenu : meca-banque-foreuse-et-contradictions, guide-distributeurs-tuyau)
- **w11** (validation3) « Compare la Banque de Looty Bay et la Galerie d’art » : aucune source ne correspond à looty-bay-bank|art-gallery (obtenu : meca-banque-foreuse-et-contradictions, guide-glass-cutter-oeuf-galerie, guide-points-a-confirmer, guide-braquages-majeurs)
- **w28** (validation3) « Which heist needs the fewest players? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à braquage (obtenu : aucune)
- **w42** (validation3) « Quel est le meilleur pizza de Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **w54** (validation3) « Comment recruter des membres pour mon clan ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à clans (obtenu : aucune)
- **x14** (validation4) « Comment réparer mon véhicule ? » : aucune source ne correspond à vehicule|repar (obtenu : guide-voiture-achat-cle-casier, meca-durabilite)
- **x19** (validation4) « Comment sauvegarder ma progression ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à sauvegarde|progression|wipe (obtenu : aucune)
- **x20** (validation4) « Les serveurs européens et américains sont-ils séparés ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à serveur|region|wipe (obtenu : aucune)
- **x22** (validation4) « À quoi servent les menottes ? » : aucune source ne correspond à menotte|arrestation|police|objet (obtenu : guide-fuir-ville)
- **x26** (validation4) « Can I play solo? » : aucune source ne correspond à solo (obtenu : guide-regles-et-bannissement, astuce-relever-ko)
- **x33** (validation4) « Combien de joueurs faut-il pour celui-là ? » : aucune source ne correspond à braquage (obtenu : guide-premiers-pas-evasion-lenny, meca-livraisons-arbre)
- **x35** (validation4) « Combien peuvent apparaître par ville ? » : aucune source ne correspond à police|policier (obtenu : meca-regions-et-serveurs, guide-fuir-ville)
- **x44** (validation4) « Quel est le prochain patch exact ? » : statut ANSWER ≠ NO_ANSWER
- **x47** (validation4) « Que vaut une carte-clé du casino ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à key|cle|casino (obtenu : aucune)
- **y20** (validation5) « Quel est le bonus des postes de contrôle ? » : statut ANSWER ≠ NO_ANSWER
- **y21** (validation5) « Quel est le contenu du sac de départ ? » : statut ANSWER ≠ NO_ANSWER
- **y22** (validation5) « Quel est l’emplacement exact de la clé légendaire de la galerie ? » : statut ANSWER ≠ NO_ANSWER
- **y23** (validation5) « Quel est le code du coffre de la banque ? » : statut ANSWER ≠ NO_ANSWER

