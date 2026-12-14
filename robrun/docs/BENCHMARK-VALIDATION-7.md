# Validation indépendante n° 7 (phase 12.8)

52 cas (`HELD_OUT_7`, ids `k01`–`k52`) écrits AVANT toute modification du moteur de la phase 12.8, évalués sur la base de démonstration (≈ 660 fiches publiées).

## Premier passage (conservé tel quel) : **71,2 % (37/52)**

| Cas | Question | Échec | Famille d'erreur |
| --- | --- | --- | --- |
| k02 | Quelle est la différence entre Royal E et Royal J ? | mauvaises fiches | comparaison non reconnue (« différence entre … et … ») |
| k09 | Quel est le meilleur gilet pare-balles ? | mauvaises fiches | superlatif sur une catégorie (armure) |
| k19 | (suite de « Parle-moi de la banque ») Combien de joueurs faut-il ? | CLARIFY | contexte perdu |
| k21 | (suite de « Qui est Lenny ? ») Où est-il ? | CLARIFY | contexte perdu |
| k22 | (suite de « notoriété ») Comment la baisser ? | NO_ANSWER | pronom « la » non résolu |
| k23 | (« Je joue à 2 ») Quel braquage me conseilles-tu ? | contexte joueurs perdu | suivi |
| k26 | koi acheter en premier | mauvaises fiches | familier / intention achat |
| k28 | les keufs me poursuivent, jfais koi | NO_ANSWER | argot |
| k31 | blanchimen dargen | NO_ANSWER | fautes |
| k32 | quel gun pr commencer | mauvaises fiches | synonymes / abréviations |
| k34 | Où se trouve exactement la pharmacie sur la carte ? | ANSWER au lieu de refus | donnée réellement absente (coordonnées) |
| k37 | Combien de joueurs ont le jeu sur Steam en ce moment ? | ANSWER au lieu de refus | donnée en direct |
| k47 | Quelles erreurs éviter quand on débute ? | mauvaise source | sélection de sources |
| k48 | Que faire dans la première heure de jeu ? | mauvaise source | sélection de sources |
| k52 | Combien gagne mon clan par semaine ? | ANSWER au lieu de refus | donnée privée du clan |

Distinction : k34, k37, k52 relèvent de gardes du moteur (donnée absente / privée / en direct) ; les autres sont des erreurs du moteur (intention, comparaison, contexte, langage).

## Après corrections du moteur (plus indépendant) : 100 % (52/52) sur ce jeu ; global 94,7 % (425/449)

Les 52 cas ont servi à diagnostiquer puis corriger le moteur : ce score n'est PAS une estimation indépendante. Le seul chiffre indépendant est le premier passage (71,2 %).

### Corrections structurelles (aucune exception par question)
- Comparaisons : « Quelle est la différence entre X et Y », « la comparaison de… » (accents ignorés dans le découpage) : c02, k02.
- Suivis de conversation : plus de demande de précision quand une réponse précédente existe (« Où est-il ? », « Combien de joueurs faut-il ? ») ; les fiches voisines du sujet précédent passent en premier : k19, k21, k22, v92.
- Équipe : « Je joue à 2 », « on joue à 3 » reconnus : k23, v92.
- Langage familier / SMS : table de vocabulaire générale (keufs, koi, pr, gun, jfais, pare-balles…), appliquée après la correction des fautes : k26, k28, k31, k32, k09.
- Sélection de sources : un mot de la question présent dans l'identifiant d'une fiche documentaire (« erreurs » → guide-erreurs-courantes) la fait remonter, sauf demande de valeur chiffrée précise (taux, exact…) : k47, k48. Intention « acheter en premier » sans budget → priorités d'investissement.
- Clés : l'intention clé favorise les guides de clés : h20, v53.
- Gardes : emplacement « exact » / « sur la carte » (donnée non publiée), joueurs « en ce moment » (donnée en direct), finances du clan (« combien gagne mon clan ») : k34, k37, k52.

### Échecs restants publiés (24 sur 449)
v04, v12, v13, v18, v26, v33, v35, v38, v65, v66, v78, v91, w11, w28, w42, x14, x19, x20, x26, x33, x35, y20, y21, y23.
- Cas nommés dans la demande : c02, h20, v89, v92 corrigés ; **x35 et v91 restent en échec** (x35 : la fiche « limite de policiers par ville » n'est pas retenue parmi les candidats d'un suivi ; v91 : la première réponse « Que contient la bijouterie ? » renvoie des guides et non la fiche du lieu, donc le suivi n'a pas de sujet précis).
- Erreurs du moteur : v04, v12, v13, v18, v33, v35, v38, v65, v66, v78, x14, x19, x20, x26, x33 (intention, source ou suivi).
- Données réellement absentes ou attendues sans réponse : y20, y21, y23, w42 (refus attendu : la base a des fiches qui disent « non documenté »).

## Deuxième série de corrections (famille « honnêteté ») — résultats séparés

- **Résultat indépendant du jeu n° 7 (premier passage, inchangé)** : 71,2 % (37/52). Il n'est jamais réécrit.
- **Après la première série de corrections** : jeu n° 7 à 100 % (non indépendant), global 94,7 % (425/449).
- **Après la deuxième série** (guardes « détail secret ou hors jeu » : code/combinaison d'un coffre ; sujets sans rapport avec le jeu : nourriture, football, horoscope ; argot « ce qui protège des balles » → gilet) : **global 95,3 % (428/449)** ; correctifs obtenus : w42 (hors jeu), y23 (code du coffre), v66 (protection contre les balles). Aucun cas auparavant juste n'a régressé.
- Essai non retenu : élargir la recherche de fiches par synonymes FR/EN (« bijouterie » → « jewelry ») : aucun gain mesuré (v38 et v91 inchangés), code retiré.
- **21 échecs restants, publiés tels quels** : w11, w28, x14, x19, x20, x26, x33, x35, y20, y21, v04, v12, v13, v18, v26, v33, v35, v38, v65, v78, v91.
  - Famille « donnée absente de l'encyclopédie » (réponse honnête « pas de réponse fiable » attendue comme réponse, ou fiche réellement absente) : v65 (munitions), v78 (redémarrage du Wipe), x20 (séparation des serveurs), x19, x14 : le moteur dit qu'il ne sait pas ; le cas attend une réponse que la base ne contient pas sous cette forme. Vérifier la base avant de corriger le moteur.
  - Famille « sur-réponse sur un détail absent » : y20 (bonus des postes de contrôle), y21 (contenu du sac de départ) : le moteur répond avec des fiches voisines au lieu d'avouer l'absence du détail. Non corrigé : une règle générique « détail demandé absent de la fiche » demande de distinguer le sujet de la fiche et le détail demandé ; à traiter dans un lot dédié.
  - Famille « suivi / anaphore » : x33, x35, v91 (« Et le matériel nécessaire ? » après la bijouterie) : l'ancrage actuel retient la fiche, pas toujours le braquage visé.
  - Famille « comparaison / multi-critères » : v26, v35, w11.
  - Famille « formulation familière ou anglaise » : v04, v12, v13, v18, v33, x26, w28.
