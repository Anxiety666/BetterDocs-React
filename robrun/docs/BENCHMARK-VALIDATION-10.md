# Benchmark indépendant n° 10 (phase 13.2)

Jeu de **73 questions** (`packages/core/benchmark/held-out-10.ts`), écrit AVANT toute adaptation du moteur : paraphrases (28), objets (10), braquages (5), conversations (8), argot (9), formulations naturelles (5), refus attendus (8).

## Premier passage (moteur à règles seul, figé — seule preuve indépendante)

**58,9 %** acceptables (43/73) : 37 correctes, 18 partielles, 12 incorrectes, 6 refus justifiés.
Par catégorie : paraphrases 13/28, objets 5/10, braquages 3/5, conversations 6/8, argot 7/9, naturel 3/5, refus 6/8.
Défaillances typiques : questions sans mot-clé de fiche (« caméras », « drogue », « hélicoptère ») → « pas de réponse fiable » ; sources étrangères citées avec confiance haute ; entrées vagues (« Aide-moi », « Et celui-là ? ») traitées au lieu d'être clarifiées.

## Après corrections (NON indépendant : les échecs du jeu ont été analysés)

| Jeu | Moteur seul | + second avis sémantique + garde « entrée vague » |
| --- | --- | --- |
| n° 9 (développement, consommé) | 84,0 % | 86,0 % (aucune régression) |
| n° 10 (analysé) | 58,9 % | 65,8 % |

Les seuils sémantiques (score z ≥ 3, similarité ≥ 0,80 pour sauver ; ≥ 3,5 et ≥ 0,83 pour remplacer) ont été calibrés sur les jeux de développement antérieurs (`scripts/semantic-calibrate.ts`), pas sur le n° 10. La règle « entrée vague » (clarification sans sujet ni contexte) a en revanche été décidée après lecture des échecs du n° 10 : ce score n'est donc plus une preuve indépendante. **Un jeu n° 11 neuf mesure les corrections** (`docs/BENCHMARK-VALIDATION-11.md`).

Limite assumée : le gain sémantique reste modeste (≈ +4 points) car les cosinus du petit modèle multilingue sont compressés (0,82–0,89) ; la porte reste volontairement stricte pour ne jamais remplacer une bonne réponse par une mauvaise.
