# Benchmark indépendant n° 14 (phase 13.2.1)

51 questions (`packages/core/benchmark/held-out-14.ts`), écrites AVANT toute correction du moteur issue des jeux n° 12 et n° 13 : références aux réponses précédentes (8), questions vagues (5), fautes de frappe (5), changements de sujet (3), lieux inexistants (4), codes inexistants (4), informations inventées (5), recommandations personnalisées (4), comparaisons d'équipements (4), compositions d'équipe (3), questions à plusieurs contraintes (4), confidentialité (2).

Aucun fournisseur LLM réel n'a été appelé et aucun fournisseur simulé n'est compté : ces chiffres mesurent le moteur de règles et l'orchestrateur déterministes, jamais une IA réelle.

## Premier passage — moteur de la phase 13.2.1 AVANT correction (conservé tel quel, seule preuve indépendante)
- Moteur de règles seul : 22/51 acceptables = **43,1 %** (13 partielles, 16 incorrectes).
- Orchestrateur (`--conversation --ctx`) : 28/51 acceptables = **54,9 %** (19 correctes, 9 partielles, 14 incorrectes, 2 clarifications pertinentes, 7 refus justifiés).

Par catégorie (orchestrateur) : références 3/8, vagues 2/5, fautes de frappe 4/5, changements de sujet 2/3, lieux inexistants 1/4, codes inexistants 2/4, informations inventées 3/5, recommandations 4/4, comparaisons 2/4, compositions d'équipe 2/3, contraintes multiples 2/4, confidentialité 1/2.

Faiblesses mesurées : lieux voisins pris pour le lieu demandé (« banque de Sunny Hills » → braquages de Sunny Beach), objets de lieux inexistants (« casino du port », « mine d'or »), code d'alarme générique répondu comme s'il existait, questions sans sujet (« Je fais quoi maintenant ? ») répondues au lieu d'être clarifiées, références ordinales et « version d'après » mal résolues, fautes de frappe en tête de phrase (« meiler »).

Les résultats après correction seront publiés plus bas, marqués NON indépendants ; un jeu n° 15 mesurera toute correction postérieure.

## Correction postérieure (NON indépendante)

Après la première passe publiée ci-dessus, le moteur a reçu des corrections génériques : refus des « codes » de coffre, porte, digicode, etc. (code non publié) ; refus d'un nom propre inconnu de l'encyclopédie ; demande de précision pour les questions vagues sans sujet (« C'est rentable ? », « Lequel je prends ? »).

| Mesure (orchestrateur, `--conversation --ctx`) | Avant | Après |
| --- | --- | --- |
| Benchmark n°14 | 28/51 = 54,9 % | **32/51 = 62,7 %** |
| n°13 | 71,1 % | 73,7 % |
| n°12 | 100 % | 100 % |
| n°11 / n°10 / n°9 | 75,6 / 61,6 / 86,0 % | 75,6 / 61,6 / 86,0 % |

**Limite à lire avant toute conclusion** : la liste de mots génériques (« maintenant », « mieux », « lequel », « coup »…) a été écrite après avoir vu les échecs du n°14. Le score « après » de ce jeu **n'est donc pas indépendant** : il mesure ce que j'ai corrigé, pas la généralisation. Seule une nouvelle série (n°15), écrite sans regarder ces échecs, pourra la mesurer. Le moteur seul (sans orchestrateur LLM) n'a pas été remesuré ici.
