# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)

Données : base réelle importée (fiches publiées). 269 questions, 288 réponses mesurées (les conversations comptent chaque question).

| Mesure | Résultat |
| --- | --- |
| Réponses correctes (statut + contenu + sources) | 91.1 % (245/269) |
| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | 5.9 % (16/269) |
| Pertinence des sources sélectionnées | 90.3 % (177/196) |
| Contexte conservé (budget / joueurs attendus) | 100.0 % (42/42) |
| Conversations à plusieurs questions réussies | 89.5 % (17/19) |
| Gestion des questions sans réponse / ambiguës | 91.4 % (53/58) |
| Temps de réponse moyen | 155.1 ms |
| 95e percentile | 543.9 ms |

## Jeu de développement / jeu de validation

- Développement (115 cas, ont servi à régler le moteur — score optimiste) : 100.0 % (115/115)
- **Validation (30 cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : 100.0 % (30/30)

- **Validation 2 (20 cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : 100.0 % (20/20)

- **Validation 3 (phase 12.3, 56 cas inédits, premier passage 12.3 : voir §« Premier passage » ci-dessous)** : 89.3 % (50/56)

- **Validation 4 (phase 12.5, 48 cas inédits, écrits avant toute adaptation du moteur ; premier passage publié ci-dessous)** : 62.5 % (30/48)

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
| validation4 | 62.5 % (30/48) |

## Échecs (publiés tels quels)

- **w11** (validation3) « Compare la Banque de Looty Bay et la Galerie d’art » : aucune source ne correspond à looty-bay-bank|art-gallery (obtenu : guide-braquages-majeurs, guide-blanchiment-banque, meca-roles-civil-criminel-policier, guide-jouer-solo)
- **w12** (validation3) « Armure légère ou lourde ? » : aucune source ne correspond à body-armor|armure (obtenu : guide-combat-bases, guide-equipement-budget, meca-livraisons-arbre)
- **w13** (validation3) « Quel sac choisir ? » : aucune source ne correspond à bag|pouch|sac (obtenu : guide-choisir-arme)
- **w28** (validation3) « Which heist needs the fewest players? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à braquage (obtenu : aucune)
- **w42** (validation3) « Quel est le meilleur pizza de Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **w54** (validation3) « Comment recruter des membres pour mon clan ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à clans (obtenu : aucune)
- **x05** (validation4) « Est-ce que je perds mes armes quand je meurs ? » : aucune source ne correspond à mort|deces|inventaire|reapparition|respawn (obtenu : ordr-12-mk3, dp-9-mk1, drm-14-mk3, ordr-12-mk1)
- **x09** (validation4) « Peut-on voler une voiture ? » : aucune source ne correspond à vehicule|voiture|vol (obtenu : buletti-soltempra, fukurou-tensa, longhorn-titan, longhorn-van)
- **x14** (validation4) « Comment réparer mon véhicule ? » : aucune source ne correspond à vehicule|repar (obtenu : buletti-soltempra, fukurou-tensa, longhorn-titan, longhorn-van)
- **x17** (validation4) « Peut-on jouer en coopération avec des amis ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à solo|groupe|clan|cooperation|equipe (obtenu : aucune)
- **x18** (validation4) « Que contient le sac à dos de départ ? » : aucune source ne correspond à sac|bag|inventaire|depart (obtenu : guide-premiers-100k, meca-notoriete, meca-notoriete-points, astuce-poubelles)
- **x19** (validation4) « Comment sauvegarder ma progression ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à sauvegarde|progression|wipe (obtenu : aucune)
- **x20** (validation4) « Les serveurs européens et américains sont-ils séparés ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à serveur|region|wipe (obtenu : aucune)
- **x22** (validation4) « À quoi servent les menottes ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à menotte|arrestation|police|objet (obtenu : aucune)
- **x25** (validation4) « What is the best way to get started in a Wipe? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à wipe|premi|debut|strateg (obtenu : aucune)
- **x26** (validation4) « Can I play solo? » : aucune source ne correspond à solo (obtenu : guide-regles-et-bannissement, astuce-relever-ko)
- **x28** (validation4) « what is the cheapest car » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à vehicule|longhorn|royal (obtenu : aucune)
- **x33** (validation4) « Combien de joueurs faut-il pour celui-là ? » : aucune source ne correspond à braquage (obtenu : guide-premiers-pas-evasion-lenny, meca-livraisons-arbre)
- **x36** (validation4) « Laquelle est la moins chère ? » : aucune source ne correspond à mk|arme (obtenu : guide-cles-et-cartes, guide-ferme-grow-room, guide-taxes-pyramide)
- **x37** (validation4) « Quelle heure est-il à Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **x38** (validation4) « Combien de membres a mon clan ? » : statut ANSWER ≠ NO_ANSWER
- **x41** (validation4) « Donne-moi un code promo pour le jeu » : statut ANSWER ≠ NO_ANSWER
- **x43** (validation4) « Supprime la fiche du Grand Hôtel » : statut ANSWER ≠ NO_ANSWER
- **x47** (validation4) « Que vaut une carte-clé du casino ? » : aucune source ne correspond à key|cle|casino (obtenu : guide-outils-piratage)

