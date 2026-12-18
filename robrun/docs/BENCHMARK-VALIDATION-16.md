# Benchmark n° 16 — compagnon du QG (phase 13.4)

Jeu **indépendant** (`packages/core/benchmark/clan-held-out-16.ts`, 60 questions, `npm`-less : `node node_modules/tsx/dist/cli.mjs scripts/clan-benchmark-16.ts`).
Il porte sur le classifieur **déterministe** du compagnon du QG (`packages/core/src/command/companion.ts`) : aucune base, aucun réseau,
**aucun modèle de langage**. Il est distinct des jeux n° 9 à 15 (encyclopédie publique) et n'a pas été écrit en lisant les mots-clés du classifieur.

## Premier passage (conservé tel quel, avant toute correction)

**47 / 60 (78,3 %)**. Par catégorie : références 8/8, familier 14/16, fautes de frappe 8/10, jours 3/4, ambiguës 0/2, questions publiques 11/14, demandes privées ou actions 3/6.

Défauts réels révélés :
- « banque » reconnu comme « manque » (tolérance aux fautes trop large sur la première lettre) : une question financière était détournée vers « il vous manque… » (aucune fuite, mais mauvaise lecture) ;
- une action (« Supprime ma prochaine opération », « Inscris-moi… ») traitée comme une question ;
- des questions sur le jeu public (« Quelles missions existent dans le jeu ? », « prochain wipe officiel ») détournées vers le clan ;
- « se soir », « matos », « qui peut jouer demain soir » non reconnus.

## Corrections puis nouveau passage (NON indépendant)

Corrections : une faute de frappe garde la première lettre ; verbes d'action écartés ; marqueurs « dans le jeu / officiel / banque / solde / contribution » écartent le compagnon ; « se soir », « matos », « qui peut jouer + jour » ajoutés.
Après correction : **56 / 60 (93,3 %)** — ce score n'est **plus une preuve indépendante** (les corrections viennent des échecs du jeu). Toute amélioration future se mesure sur un jeu n° 17.

Écarts conservés volontairement (attentes discutables, non adaptées) : « est-ce que j'ai tout pour ma prochaine opération ? » (lu comme *prochaine opération*), « ce soir je suis prêt ? » (lu comme *prêt*), « prochaine mission » (lu comme *missions*), « quest ce quil me mank » (abréviation extrême non reconnue).

## Garanties testées (`packages/core/test/command-companion.test.ts`, `apps/web/test/phase134-command-assistant.test.ts`)
- aucune question publique, financière ou action n'est détournée vers le clan ;
- sans `events.view` : aucune donnée du clan ; disponibilités d'équipe réservées aux responsables (noms seulement pour les membres qui ont accepté d'être listés) ;
- un brouillon n'est jamais cité à un membre ; réponses jamais enregistrées dans l'historique ni envoyées à un modèle ; rien d'inventé (« aucun départ planifié », « aucun objectif actif »).
