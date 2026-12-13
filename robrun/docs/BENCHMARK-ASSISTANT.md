# Benchmark de pertinence — ZOBIUM INTELLIGENCE (moteur `rules-v1`)

Données : base réelle importée (fiches publiées). 397 questions, 422 réponses mesurées (les conversations comptent chaque question).

| Mesure | Résultat |
| --- | --- |
| Réponses correctes (statut + contenu + sources) | 91.2 % (362/397) |
| Réponses incorrectes (réponse donnée alors qu'elle ne devait pas l'être, ou mauvaise source) | 6.8 % (27/397) |
| Pertinence des sources sélectionnées | 90.3 % (278/308) |
| Contexte conservé (budget / joueurs attendus) | 94.3 % (50/53) |
| Conversations à plusieurs questions réussies | 80.0 % (20/25) |
| Gestion des questions sans réponse / ambiguës | 93.2 % (69/74) |
| Temps de réponse moyen | 261.1 ms |
| 95e percentile | 791.6 ms |

## Jeu de développement / jeu de validation

- Développement (115 cas, ont servi à régler le moteur — score optimiste) : 99.1 % (114/115)
- **Validation (30 cas ; 83,3 % au premier passage, puis corrigés : plus indépendant)** : 96.7 % (29/30)

- **Validation 2 (20 cas écrits après les corrections de la validation 1, jamais utilisés pour régler le moteur — estimation non biaisée)** : 100.0 % (20/20)

- **Validation 3 (phase 12.3, 56 cas inédits, premier passage 12.3 : voir §« Premier passage » ci-dessous)** : 94.6 % (53/56)

- **Validation 4 (phase 12.5, 48 cas inédits, écrits avant toute adaptation du moteur ; **premier passage, non retouché : 62,5 % (30/48)**, commit 0aeeb6d ; le score ci-contre est APRÈS corrections du moteur et n’est donc plus indépendant)** : 85.4 % (41/48)

- **Validation 5 (recherche 12.6, 24 cas inédits, écrits APRÈS l'enrichissement du contenu et AVANT toute adaptation du moteur ; **premier passage, non retouché : 79,2 % (19/24)**, dont 4 refus attendus que l'assistant a traités par des fiches qui disent justement « non documenté » ; le score ci-contre est APRÈS une correction (mots « investissement/investir ») et n'est donc plus indépendant)** : 83.3 % (20/24)

- **Validation 6 (phase 12.7, 104 cas inédits, écrits AVANT toute adaptation du moteur ; premier passage publié dans la section « Validation 6 » ci-dessous)** : 81.7 % (85/104)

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
| validation3 | 94.6 % (53/56) |
| validation4 | 85.4 % (41/48) |
| validation5 | 83.3 % (20/24) |
| v6-naturel | 83.3 % (10/12) |
| v6-anglais | 75.0 % (6/8) |
| v6-comparaison | 87.5 % (7/8) |
| v6-budget | 75.0 % (6/8) |
| v6-braquage | 83.3 % (10/12) |
| v6-cles | 75.0 % (6/8) |
| v6-equipement | 80.0 % (8/10) |
| v6-mecanique | 83.3 % (10/12) |
| v6-clan | 87.5 % (7/8) |
| v6-suivi | 50.0 % (3/6) |
| v6-clarifier | 100.0 % (3/3) |
| v6-inconnu | 100.0 % (9/9) |

## Échecs (publiés tels quels)

- **c02** (comparaison) « Quelle différence entre la banque et le Grand Hôtel ? » : aucune source ne correspond à looty-bay-bank|grand-hotel (obtenu : guide-cles-batiments-station-hotel-galerie, guide-braquages-majeurs, guide-points-a-confirmer, guide-jouer-solo)
- **h20** (validation) « Quel braquage ne demande aucune clé ? » : aucune source ne correspond à braquage|cle (obtenu : meca-banque-foreuse-et-contradictions, guide-distributeurs-tuyau)
- **w11** (validation3) « Compare la Banque de Looty Bay et la Galerie d’art » : aucune source ne correspond à looty-bay-bank|art-gallery (obtenu : meca-banque-foreuse-et-contradictions, guide-glass-cutter-oeuf-galerie, guide-points-a-confirmer, guide-braquages-majeurs)
- **w28** (validation3) « Which heist needs the fewest players? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à braquage (obtenu : aucune)
- **w42** (validation3) « Quel est le meilleur pizza de Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **x14** (validation4) « Comment réparer mon véhicule ? » : aucune source ne correspond à vehicule|repar (obtenu : guide-voiture-achat-cle-casier, meca-durabilite)
- **x19** (validation4) « Comment sauvegarder ma progression ? » : aucune source ne correspond à sauvegarde|progression|wipe (obtenu : braquage-looty-bay-bank, braquage-police-station, braquage-grand-hotel, braquage-strip-club)
- **x20** (validation4) « Les serveurs européens et américains sont-ils séparés ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à serveur|region|wipe (obtenu : aucune)
- **x26** (validation4) « Can I play solo? » : aucune source ne correspond à solo (obtenu : guide-regles-et-bannissement, astuce-relever-ko)
- **x33** (validation4) « Combien de joueurs faut-il pour celui-là ? » : aucune source ne correspond à braquage (obtenu : guide-premiers-pas-evasion-lenny)
- **x35** (validation4) « Combien peuvent apparaître par ville ? » : aucune source ne correspond à police|policier (obtenu : meca-regions-et-serveurs, guide-fuir-ville)
- **x47** (validation4) « Que vaut une carte-clé du casino ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à key|cle|casino (obtenu : aucune)
- **y20** (validation5) « Quel est le bonus des postes de contrôle ? » : statut ANSWER ≠ NO_ANSWER
- **y21** (validation5) « Quel est le contenu du sac de départ ? » : statut ANSWER ≠ NO_ANSWER
- **y22** (validation5) « Quel est l’emplacement exact de la clé légendaire de la galerie ? » : statut ANSWER ≠ NO_ANSWER
- **y23** (validation5) « Quel est le code du coffre de la banque ? » : statut ANSWER ≠ NO_ANSWER
- **v04** (v6-naturel) « je meurs tout le temps, je perds quoi ? » : aucune source ne correspond à mort|perte (obtenu : guide-glass-cutter-oeuf-galerie)
- **v12** (v6-naturel) « quoi faire quand on est arrêté » : aucune source ne correspond à arrest|police|prison|reddition (obtenu : guide-premiers-pas-evasion-lenny, glossaire-annees-de-peine, meca-annees-de-peine, guide-changer-de-serveur)
- **v13** (v6-anglais) « how do I get money fast at the start » : aucune source ne correspond à gagner|argent|premi|debut|strateg (obtenu : star-h-mk1, astuce-poubelles, guide-choisir-arme)
- **v18** (v6-anglais) « can I lose my base » : aucune source ne correspond à base|raid|defense (obtenu : meca-mort-et-pertes, astuce-confiscation-police, guide-devenir-policier)
- **v26** (v6-comparaison) « Compare la voiture la moins chère et la plus chère » : aucune source ne correspond à vehicule|voiture (obtenu : guide-armes-prix-par-braquage, astuce-cargaison-en-lot, guide-cles-et-cartes)
- **v33** (v6-budget) « Je n’ai que 5 000 $, que faire ? » : aucune source ne correspond à premi|debut|gagner|argent (obtenu : braquage-jewelry-store-east, braquage-jewelry-store-west, braquage-seasons-hotel, braquage-ocean-breeze-cafe)
- **v35** (v6-budget) « Quel est le meilleur rapport gain/risque pour un groupe de 3 ? » : aucune source ne correspond à braquage|rentab|joueurs (obtenu : astuce-cargaison-en-lot, guide-avantages-lotissements, guide-collections, guide-gagner-argent)
- **v38** (v6-braquage) « Quel matériel faut-il pour la bijouterie ? » : aucune source ne correspond à jewelry|bijouterie (obtenu : guide-equipement-budget, guide-outils-piratage, guide-premiers-100k, guide-braquage-petit-commerce)
- **v44** (v6-braquage) « Que faire des lingots d’or volés ? » : aucune source ne correspond à gold|lingot|vendre|receleur|valeur (obtenu : braquage-looty-bay-bank, braquage-police-station, braquage-grand-hotel, braquage-strip-club)
- **v53** (v6-cles) « Comment obtenir une carte-clé ? » : aucune source ne correspond à keycard|carte|cle (obtenu : guide-helicoptere)
- **v54** (v6-cles) « Les clés disparaissent-elles après usage ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à cle|key (obtenu : aucune)
- **v65** (v6-equipement) « Les munitions sont-elles limitées ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à munition|arme|ammo (obtenu : aucune)
- **v66** (v6-equipement) « Qu’est-ce qui protège le mieux des balles ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à armure (obtenu : aucune)
- **v77** (v6-mecanique) « Comment se rendre à la police sans perdre son équipement ? » : aucune source ne correspond à rendre|reddition (obtenu : meca-mort-et-pertes, meca-annees-de-peine, astuce-confiscation-police)
- **v78** (v6-mecanique) « Que se passe-t-il quand le serveur redémarre pour le wipe ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à wipe (obtenu : aucune)
- **v85** (v6-clan) « À quoi sert une cachette ? » : aucune source ne correspond à cachette (obtenu : guide-premiere-base, guide-defense-base, guide-armes-prix-par-braquage, guide-decodeurs)
- **v89** (v6-suivi) « Qu’est-ce qu’il achète ? » : aucune source ne correspond à lenny|troc (obtenu : guide-glass-cutter-oeuf-galerie, meca-livraisons-arbre, guide-colonies-et-bonus-territoire, guide-voiture-achat-cle-casier)
- **v91** (v6-suivi) « Et le matériel nécessaire ? » : aucune source ne correspond à jewelry|bijouterie (obtenu : guide-premiers-100k, guide-devenir-policier, guide-equipement-budget, guide-points-a-confirmer)
- **v92** (v6-suivi) « Quel équipement ? » : statut CLARIFY ≠ ANSWER ; aucune source ne correspond à equipement|arme|braquage (obtenu : aucune) ; contexte {} ≠ {"players":3}

