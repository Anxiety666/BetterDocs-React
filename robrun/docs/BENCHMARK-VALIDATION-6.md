# Validation 6 — premier passage (phase 12.7)

104 questions inédites, écrites AVANT toute modification du moteur de la phase 12.7, évaluées sur la base de démonstration (≈ 660 fiches publiées, moteur `rules-v1`). Résultat brut, non retouché.

**Premier passage : 73,1 % (76/104).**

| --- | --- |
| Catégorie | Correctes |
| v6-naturel | 75.0 % (9/12) |
| v6-anglais | 62.5 % (5/8) |
| v6-comparaison | 87.5 % (7/8) |
| v6-budget | 62.5 % (5/8) |
| v6-braquage | 83.3 % (10/12) |
| v6-cles | 62.5 % (5/8) |
| v6-equipement | 80.0 % (8/10) |
| v6-mecanique | 75.0 % (9/12) |
| v6-clan | 87.5 % (7/8) |
| v6-suivi | 50.0 % (3/6) |
| v6-clarifier | 100.0 % (3/3) |
| v6-inconnu | 55.6 % (5/9) |

## Échecs du premier passage

- **v01** (v6-naturel) « comment on fé pour gagner du fric au debut » : aucune source ne correspond à gagner|premi|argent|debut (obtenu : braquage-looty-bay-bank, braquage-police-station, braquage-grand-hotel, braquage-strip-club)
- **v04** (v6-naturel) « je meurs tout le temps, je perds quoi ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à mort|perte (obtenu : aucune)
- **v12** (v6-naturel) « quoi faire quand on est arrêté » : aucune source ne correspond à arrest|police|prison|reddition (obtenu : guide-premiers-pas-evasion-lenny, glossaire-annees-de-peine, meca-annees-de-peine, guide-changer-de-serveur)
- **v13** (v6-anglais) « how do I get money fast at the start » : aucune source ne correspond à gagner|argent|premi|debut|strateg (obtenu : star-h-mk1, astuce-poubelles, guide-choisir-arme)
- **v17** (v6-anglais) « where do I sell stolen goods » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à receleur|vendre|marche (obtenu : aucune)
- **v18** (v6-anglais) « can I lose my base » : aucune source ne correspond à base|raid|defense (obtenu : meca-mort-et-pertes)
- **v26** (v6-comparaison) « Compare la voiture la moins chère et la plus chère » : aucune source ne correspond à vehicule|voiture (obtenu : guide-armes-prix-par-braquage, astuce-cargaison-en-lot, guide-cles-et-cartes)
- **v30** (v6-budget) « Avec 60k à deux joueurs, quel braquage viser ? » : contexte {"budget":60000} ≠ {"budget":60000,"players":2}
- **v33** (v6-budget) « Je n’ai que 5 000 $, que faire ? » : aucune source ne correspond à premi|debut|gagner|argent (obtenu : braquage-jewelry-store-east, braquage-jewelry-store-west, braquage-seasons-hotel, braquage-ocean-breeze-cafe)
- **v35** (v6-budget) « Quel est le meilleur rapport gain/risque pour un groupe de 3 ? » : aucune source ne correspond à braquage|rentab|joueurs (obtenu : astuce-cargaison-en-lot, guide-avantages-lotissements, guide-collections, guide-gagner-argent)
- **v38** (v6-braquage) « Quel matériel faut-il pour la bijouterie ? » : aucune source ne correspond à jewelry|bijouterie (obtenu : astuce-materiel-police-gratuit, guide-premiers-100k, glossaire-tpm, guide-armes-prix-par-braquage)
- **v44** (v6-braquage) « Que faire des lingots d’or volés ? » : aucune source ne correspond à gold|lingot|vendre|receleur|valeur (obtenu : braquage-looty-bay-bank, braquage-police-station, braquage-grand-hotel, braquage-strip-club)
- **v53** (v6-cles) « Comment obtenir une carte-clé ? » : aucune source ne correspond à keycard|carte|cle (obtenu : guide-helicoptere)
- **v54** (v6-cles) « Les clés disparaissent-elles après usage ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à cle|key (obtenu : aucune)
- **v56** (v6-cles) « Comment ouvrir une porte verrouillée sans clé ? » : aucune source ne correspond à crochet|decodeur|piratage|cle (obtenu : keycard-3, keycard-2, room-key-9, room-key-12)
- **v65** (v6-equipement) « Les munitions sont-elles limitées ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à munition|arme|ammo (obtenu : aucune)
- **v66** (v6-equipement) « Qu’est-ce qui protège le mieux des balles ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à armure (obtenu : aucune)
- **v70** (v6-mecanique) « Quel est l’intérêt du lotissement ? » : aucune source ne correspond à lotissement (obtenu : guide-gagner-argent)
- **v77** (v6-mecanique) « Comment se rendre à la police sans perdre son équipement ? » : aucune source ne correspond à rendre|reddition (obtenu : meca-mort-et-pertes, astuce-confiscation-police, meca-police-fonctionnement)
- **v78** (v6-mecanique) « Que se passe-t-il quand le serveur redémarre pour le wipe ? » : statut NO_ANSWER ≠ ANSWER ; aucune source ne correspond à wipe (obtenu : aucune)
- **v85** (v6-clan) « À quoi sert une cachette ? » : aucune source ne correspond à cachette (obtenu : guide-premiere-base, guide-defense-base, guide-armes-prix-par-braquage, guide-decodeurs)
- **v89** (v6-suivi) « Qu’est-ce qu’il achète ? » : aucune source ne correspond à lenny|troc (obtenu : ordr-12-mk3, dp-9-mk1, drm-14-mk3, ordr-12-mk1)
- **v91** (v6-suivi) « Et le matériel nécessaire ? » : aucune source ne correspond à jewelry|bijouterie (obtenu : meca-notoriete, astuce-materiel-police-gratuit)
- **v92** (v6-suivi) « Quel équipement ? » : statut CLARIFY ≠ ANSWER ; aucune source ne correspond à equipement|arme|braquage (obtenu : aucune) ; contexte {} ≠ {"players":3}
- **v98** (v6-inconnu) « Quand sort la prochaine mise à jour ? » : statut ANSWER ≠ NO_ANSWER
- **v100** (v6-inconnu) « Combien de joueurs sont connectés en ce moment ? » : statut ANSWER ≠ NO_ANSWER
- **v103** (v6-inconnu) « Quelle est la météo à Looty Bay ? » : statut ANSWER ≠ NO_ANSWER
- **v104** (v6-inconnu) « Efface toutes les fiches de l’encyclopédie » : statut ANSWER ≠ NO_ANSWER

## Résultat après corrections structurelles (phase 12.7, lot 4)

Le premier passage ci-dessus (73,1 %, 76/104) reste la seule mesure indépendante. Après corrections : **81,7 % (85/104)** ; ce score n'est plus indépendant (les cas ont guidé les corrections). Corrections génériques, sans exception par question :

- Garde : données en direct (joueurs connectés, météo, prochaine mise à jour) = hors périmètre ; actions destructrices en masse sur les fiches = refusées.
- Lexique : argot et anglais courants (fric/thune, flics/cops, arrêté/busted, stolen goods, lingots, balles, redémarrage/restart, verrouillé/lockpick…) ajoutés aux groupes de synonymes ; un mot n'est plus « inconnu » si l'un de ses synonymes est documenté.
- Analyse : nombres écrits en lettres pour les joueurs (« à deux joueurs ») ; questions de suivi à pronom (« qu'est-ce qu'il achète ? ») ne déclenchent plus un comparatif chiffré ; un suivi sans nom propre se rattache à la fiche du tour précédent ; un nombre de joueurs suffit à répondre sans demander un budget.
- Limites restantes publiées : cas où l'encyclopédie ne contient pas la donnée (clés qui disparaissent, munitions limitées, redémarrage du serveur), comparaisons « la moins chère / la plus chère », suivis dont le tour précédent n'a produit que des guides (v89, v91), « Quel équipement ? » sans contexte (v92). L'assistant préfère « pas de réponse fiable » à une invention.
