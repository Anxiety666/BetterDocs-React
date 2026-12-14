# Benchmark indépendant n° 9 (phase 12.8) — 100 questions, premier passage publié tel quel

**Méthode.** Les corrections du moteur de la phase (suivi « celui-là » sur une fiche de braquage/arme/véhicule) ont été **figées avant** l'écriture du jeu (`packages/core/benchmark/held-out-9.ts`, 100 questions : simples, à plusieurs critères, familières/anglaises, conversations à plusieurs tours, comparaisons/superlatifs, ambiguës, réponse réellement inconnue). Le moteur **n'a pas été adapté** à ces questions ensuite. Base : démonstration `robrun_ui127_test` (664 fiches). Exécution : `DATABASE_URL=… node node_modules/tsx/dist/cli.mjs scripts/assistant-held-out-9.ts` (lecture seule, aucune IA payante).

**Classement mécanique** (défini avant la mesure) : *correcte* = réponse donnée avec au moins une source attendue ; *partielle* = réponse donnée mais aucune source attendue (ou clarification/refus là où l'autre était attendu) ; *incorrecte* = réponse donnée alors qu'une clarification ou un refus était attendu, ou refus alors qu'une réponse existait ; *clarification pertinente* et *refus justifié* = comportement attendu.

## Résultat du premier passage
| Classe | Nombre |
| --- | --- |
| Réponse correcte | 69 |
| Réponse partiellement correcte | 10 |
| Réponse incorrecte | 6 |
| Demande de clarification pertinente | 4 |
| Refus justifié par l'absence de connaissances | 11 |

**Acceptables (correcte + clarification pertinente + refus justifié) : 84 % (84/100).** Par famille :

| Famille | Acceptables |
| --- | --- |
| v9-simple | 25/25 |
| v9-multi | 13/15 |
| v9-familier | 5/8 |
| v9-anglais | 7/7 |
| v9-suivi | 11/15 |
| v9-comparaison | 4/5 |
| v9-superlatif | 4/5 |
| v9-ambigu | 4/8 |
| v9-inconnu | 11/12 |

## Échecs et réponses partielles (publiés sans retouche)
- n33 [partielle] « Que dois-je faire avant le Wipe et après le Wipe ? » attendu ANSWER, obtenu ANSWER (guide-cycle-semaine)
- n34 [partielle] « Débutant solo avec peu d’argent : par où commencer et que éviter ? » attendu ANSWER, obtenu ANSWER (braquage-looty-bay-bank, braquage-ocean-breeze-cafe, braquage-rusty-burgers-cafe)
- n45 [partielle] « on peut jouer à plusieurs ou pas » attendu ANSWER, obtenu ANSWER (guide-jouer-solo, astuce-ponts-police, guide-armes-prix-par-braquage)
- n46 [incorrecte] « ou je vends mes trucs volés » attendu ANSWER, obtenu NO_ANSWER
- n48 [partielle] « mon coffre de voiture il fait quoi » attendu ANSWER, obtenu ANSWER (buletti-soltempra, fukurou-tensa, longhorn-titan)
- n59 [partielle] « Quelle arme pour débuter ? → Et elle coûte combien ? » attendu ANSWER, obtenu ANSWER (meca-annees-de-peine, astuce-cargaison-en-lot, guide-ferme-grow-room)
- n62 [partielle] « Comment blanchir de l’argent ? → Et c’est risqué ? » attendu ANSWER, obtenu ANSWER (guide-premiers-100k, guide-premiers-pas-evasion-lenny, guide-gagner-argent)
- n65 [partielle] « Je suis débutant → J’ai 30 000 $, que faire ? » attendu ANSWER, obtenu ANSWER (braquage-looty-bay-bank, braquage-ocean-breeze-cafe, braquage-rusty-burgers-cafe)
- n67 [partielle] « Que se passe-t-il si je meurs ? → Et si je suis arrêté ? » attendu ANSWER, obtenu ANSWER (guide-premiere-heure, guide-premiers-pas-evasion-lenny, guide-changer-de-serveur)
- n73 [partielle] « Mk2 ou Mk3, qu’est-ce qui change ? » attendu ANSWER, obtenu ANSWER (guide-changer-de-serveur, astuce-changer-serveur, guide-choisir-arme)
- n79 [partielle] « Quel est le plus gros butin possible ? » attendu ANSWER, obtenu ANSWER (guide-premiere-heure, guide-cles-batiments-station-hotel-galerie)
- n82 [incorrecte] « Explique-moi » attendu CLARIFY, obtenu ANSWER (meca-banque-foreuse-et-contradictions, guide-points-a-confirmer, astuce-eviter-pieges-solo)
- n83 [incorrecte] « Je fais quoi ? » attendu CLARIFY, obtenu ANSWER (astuce-collection-complete, guide-choisir-arme, guide-equipement-budget)
- n84 [incorrecte] « C’est mieux lequel ? » attendu CLARIFY, obtenu ANSWER (astuce-arrestation-vs-mort, astuce-casser-camera, astuce-collection-complete)
- n87 [incorrecte] « Le plus rentable ? » attendu CLARIFY, obtenu ANSWER (braquage-looty-bay-bank, braquage-police-station, braquage-grand-hotel)
- n100 [incorrecte] « Quel est le meilleur bonus d’un hélicoptère à quatre rotors ? » attendu NO_ANSWER, obtenu ANSWER (guide-helicoptere)

## Lecture honnête
- Points forts : questions simples (25/25), anglais (7/7), refus justifiés (11/12).
- Faiblesses confirmées (défauts du moteur, pas des données) : **questions ambiguës** (4/8 : « Explique-moi », « Je fais quoi ? », « C’est mieux lequel ? » reçoivent une réponse au lieu d’une demande de précision), **suivis sans sujet explicite** (« Et elle coûte combien ? », « Et c’est risqué ? » ne retrouvent pas la fiche précédente), **comparaison d’armes** (Mk2/Mk3) et **superlatif sur le butin**.
- Surréponse sur un sujet inventé (hélicoptère « à quatre rotors ») : la fiche générale est servie.
- Réserves : certaines attentes sont discutables (par ex. « Le plus rentable ? » reçoit le classement des braquages, défendable) ; le jeu est écrit par la même personne que les précédents (biais de style) ; 100 cas donnent une fourchette de l'ordre de ±7 points. **Ne pas lire 84 % comme une garantie** : un seul passage, non répété.
- Aucune correction n'est faite à partir de ce jeu ; elles seront à planifier avec un nouveau jeu (n° 10) pour mesurer l'effet réel.
