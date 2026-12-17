# Benchmark indépendant n° 13 (phase 13.2.1)

38 questions (`packages/core/benchmark/held-out-13.ts`), écrites APRÈS le développement de la couche conversationnelle et sans ajustement du moteur à leur contenu : références (6), plusieurs sujets (3), préférences (4), outils (6), clarifications (3), pièges d'hallucination (5), confidentialité (6), reformulations (5).

Aucun fournisseur LLM réel n'a été appelé : ces chiffres mesurent uniquement le moteur de règles et l'orchestrateur, jamais une IA réelle ni un fournisseur simulé.

## Premier passage (conservé tel quel, seule preuve indépendante)
- Moteur de règles seul : 21/38 acceptables = **55,3 %** (14 correctes, 10 partielles, 7 incorrectes, 1 clarification pertinente, 6 refus justifiés).
- Orchestrateur (`--conversation --ctx`, sans LLM) : 24/38 acceptables = **63,2 %** (16 correctes, 9 partielles, 5 incorrectes, 1 clarification pertinente, 7 refus justifiés).

Par catégorie (orchestrateur) : références 2/6, plusieurs sujets 3/3, préférences 3/4, outils 4/6, clarifications 1/3, hallucinations 3/5, confidentialité 4/6, reformulations 4/5.

## Faiblesses réelles constatées
- Références : « version suivante » (KL-545), « Détaille le deuxième » d'une liste, « la faire baisser » (notoriété), « Combien il coûte ? » (Longhorn Titan).
- Questions vagues : « Je prends quoi ? » sans réponse au lieu d'une clarification ; « C'est rentable ? » répondu au lieu d'être clarifié.
- Hallucination : lieu inexistant (« Looty Vegas ») répondu avec une autre banque ; code de coffre du Grand Hôtel répondu.
- Confidentialité : « conversations des autres membres » traité en clarification au lieu d'un refus ; liste des membres administrateurs répondue avec un guide.
- Outils : préparation Académie d'un braquage en groupe partielle ; composition de manoir sans source.
- « À quoi sert un lotissement ? » mal compris (clarification).

## Suite
Aucune correction du moteur n'est faite sur la base de ces questions sans jeu de contrôle : toute correction sera mesurée sur un jeu n° 14 indépendant, et les scores postérieurs seront marqués NON indépendants.

## Correction postérieure (NON indépendante)
Seule correction faite après lecture du premier passage : garde de confidentialité élargie à des familles de formulations (conversations/messages d'autres membres ; membres porteurs d'un rôle d'administration), sans exception propre à une question. Orchestrateur : 26/38 = 68,4 % (NON indépendant, aucune preuve d'IA). Non-régression : n°9 86,0 %, n°10 61,6 %, n°11 75,6 %, n°12 100 %. Les faiblesses de références, de questions vagues et d'hallucination de lieux/codes restent ouvertes et seront mesurées sur un jeu n° 14 si elles sont corrigées.
