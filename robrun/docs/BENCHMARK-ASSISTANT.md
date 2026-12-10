# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)

Données : base réelle importée (fiches publiées). 269 questions, 288 réponses mesurées (les conversations comptent chaque question).

| Mesure | Résultat |
| --- | --- |
| Réponses correctes (statut + contenu + sources) | 94.1 % (253/269) |
| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | 4.5 % (12/269) |
| Pertinence des sources sélectionnées | 92.3 % (181/196) |
| Contexte conservé (budget / joueurs attendus) | 100.0 % (42/42) |
| Conversations à plusieurs questions réussies | 89.5 % (17/19) |
| Gestion des questions sans réponse / ambiguës | 98.3 % (57/58) |
| Temps de réponse moyen | 165.8 ms |
| 95e percentile | 538.1 ms |

## Jeu de développement / jeu de validation

- Développement (115 cas, ont servi à régler le moteur — score optimiste) : 100.0 % (115/115)
- **Validation (30 cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : 100.0 % (30/30)

- **Validation 2 (20 cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : 100.0 % (20/20)

- **Validation 3 (phase 12.3, 56 cas inédits, premier passage 12.3 : voir §« Premier passage » ci-dessous)** : 89.3 % (50/56)

- **Validation 4 (phase 12.5, 48 cas inédits, écrits avant toute adaptation du moteur ; **premier passage, non retouché : 62,5 % (30/48)**, commit 0aeeb6d ; le score ci-contre est APRÈS corrections du moteur et n’est donc plus indépendant)** : 79.2 % (38/48)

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
| validation4 | 79.2 % (38/48) |

## Échecs (publiés tels quels)

- **w11** (validation3) « Compare la Banque de Looty Bay et la Galerie d’art » : aucune source ne correspond à looty-bay-bank|art-gallery (obtenu : guide-braquages-majeurs, guide-blanchiment-banque, meca-roles-civil-criminel-policier, guide-jouer-solo)
- **w12** (validation3) « Armure légère ou lourde ? » : aucune source ne correspond à body-armor|armure (obtenu : guide-combat-bases, guide-equipement-budget, meca-livraisons-arbre)
- **w13** (validation3) « Quel sac choisir ? » : aucune source ne correspond à bag|pouch|sac (obtenu : guide-choisir-arme)
- **w28** (validation3) « Which heist needs the fewest players? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à braquage (obtenu : aucune)
- **w42** (validation3) « Quel est le meilleur pizza de Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **w54** (validation3) « Comment recruter des membres pour mon clan ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à clans (obtenu : aucune)
- **x09** (validation4) « Peut-on voler une voiture ? » : aucune source ne correspond à vehicule|voiture|vol (obtenu : meca-argent-sale-propre, guide-vendre-receleur, meca-notoriete-points, guide-blanchiment-banque)
- **x14** (validation4) « Comment réparer mon véhicule ? » : aucune source ne correspond à vehicule|repar (obtenu : meca-durabilite, guide-problemes-techniques, meca-blocage-raid, astuce-fusibles-decodeurs)
- **x18** (validation4) « Que contient le sac à dos de départ ? » : aucune source ne correspond à sac|bag|inventaire|depart (obtenu : guide-premiers-100k, meca-notoriete, meca-notoriete-points, astuce-poubelles)
- **x19** (validation4) « Comment sauvegarder ma progression ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à sauvegarde|progression|wipe (obtenu : aucune)
- **x20** (validation4) « Les serveurs européens et américains sont-ils séparés ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à serveur|region|wipe (obtenu : aucune)
- **x22** (validation4) « À quoi servent les menottes ? » : aucune source ne correspond à menotte|arrestation|police|objet (obtenu : guide-fuir-ville)
- **x26** (validation4) « Can I play solo? » : aucune source ne correspond à solo (obtenu : guide-regles-et-bannissement, astuce-relever-ko)
- **x33** (validation4) « Combien de joueurs faut-il pour celui-là ? » : aucune source ne correspond à braquage (obtenu : guide-premiers-pas-evasion-lenny, meca-livraisons-arbre)
- **x36** (validation4) « Laquelle est la moins chère ? » : aucune source ne correspond à mk|arme (obtenu : guide-cles-et-cartes, guide-ferme-grow-room, guide-taxes-pyramide, astuce-cargaison-en-lot)
- **x47** (validation4) « Que vaut une carte-clé du casino ? » : aucune source ne correspond à key|cle|casino (obtenu : guide-outils-piratage)

