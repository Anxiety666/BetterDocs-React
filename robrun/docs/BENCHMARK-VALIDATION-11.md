# Benchmark indépendant n° 11 (phase 13.2)

41 questions neuves (`packages/core/benchmark/held-out-11.ts`), écrites après les corrections de la phase : paraphrases (16), objets/braquages (8), argot (6), conversations (5), refus/clarifications (6).

## Premier passage (conservé tel quel)
| Configuration | Acceptables |
| --- | --- |
| Moteur à règles seul | **73,2 %** (30/41) |
| + second avis sémantique (seuils du jalon : sauvetage ≥ 0,80, z ≥ 3) | **73,2 %** (30/41) — aucun gain net |

Constat honnête : le second avis a sauvé une question (« partie qui bugue » → fiche approximative, comptée *partielle*) mais a aussi **répondu à tort** à une question hors périmètre (« cours du bitcoin », similarité 0,819) : un refus justifié est devenu une réponse incorrecte.

## Après correction (NON indépendant)
Seuil de sauvetage relevé à similarité ≥ 0,83 et z ≥ 3,5, valeurs issues de la calibration sur les jeux de **développement** (`scripts/semantic-calibrate.ts` : 88 % de précision, moins de refus franchis), pas des questions du n° 11. Résultats : n° 11 **75,6 %** (31/41), n° 9 86,0 % (aucune régression), n° 10 64,4 %. Ces chiffres ne sont plus une preuve indépendante ; un jeu n° 12 serait nécessaire pour toute correction suivante.

Échecs restants communs (moteur seul) : formulations sans mot de fiche (« thunes », « planque », « sacoches »), « Dis-moi quelque chose » (entrée vague avec contenu), cambriolage de pharmacie (clarification inutile). Ils constituent la liste de travail du moteur ; le modèle sémantique seul ne les résout pas car les cosinus du petit modèle sont compressés.
