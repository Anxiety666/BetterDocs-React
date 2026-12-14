# Benchmark indépendant n° 8 (phase 12.8) — premier passage publié tel quel

**Méthode.** 24 questions inédites (`HELD_OUT_8`, `packages/core/benchmark/assistant-cases.ts`) ont été écrites et commitées AVANT toute mesure, sans regarder les réponses du moteur. Aucune adaptation du moteur n'a été faite entre l'écriture et la mesure. Base : démonstration `robrun_ui127_test` (664 fiches publiées, 2150 passages). Aucune IA payante.

**Premier passage : 91,7 % (22/24).** Par famille : simple 4/5, familier 3/3, anglais 3/3, suivi 3/3, comparaison 2/2, ambigu 2/2, inconnu 3/4, fiabilité 2/2.

| Cas | Question | Écart | Nature |
| --- | --- | --- | --- |
| m05 | « Comment fonctionne le coffre de la voiture ? » | sources obtenues : fiches de véhicules (`longhorn-van`…) au lieu de `meca-coffre-voiture` | défaut du moteur (le mot « voiture » attire les fiches véhicules ; la fiche mécanique existe) |
| m20 | « Combien de membres dans le meilleur clan ? » | une réponse est donnée alors que l'information n'existe pas | défaut du moteur (sur-réponse : un repli documentaire sur « clan » répond à côté) |

**Lecture honnête.** Ce score est plus élevé que le 71,2 % du jeu n° 7, mais il ne le remplace pas : 24 cas ne donnent qu'une fourchette large, et les formulations ont été écrites par la même personne que les jeux précédents (biais de style). Le score global du banc (95,1 % sur 473 cas) mélange des jeux déjà utilisés pour régler le moteur : il ne prouve pas la généralisation. Seuls les premiers passages publiés (jeu 7 : 71,2 % ; jeu 8 : 91,7 %) sont indépendants, chacun une seule fois.

## Expérience écartée : garde de couverture du sujet
Idée : répondre « pas de réponse fiable » quand moins de la moitié des mots distinctifs de la question apparaissent dans ce que la réponse a retenu (cibles : y20 « bonus des postes de contrôle », y21 « contenu du sac de départ »). Résultat mesuré sur le banc complet : **92,9 % (417/449) contre 95,3 % (428/449)**, y20 et y21 toujours en échec (les fiches trouvées par nom contournent le contrôle) et de nouvelles régressions (h20, w18…). Garde **retirée**, aucun code conservé.

## Inventaire des lacunes connues (défaut du moteur ou donnée absente)
| Cas | Cause | Type |
| --- | --- | --- |
| y20, y21 | sur-réponse : des fiches voisines sont servies pour une information absente | moteur |
| x33, x35, v91 | question de suite (« celui-là », « par ville ») : le contexte ne reprend pas le sujet du tour précédent | moteur |
| v26, w11, v35 | comparaison de deux entités du même type (véhicules, braquages) : fiches génériques servies | moteur |
| x14, x19, x26, v13, v18 | formulation éloignée du vocabulaire des fiches (réparer, sauvegarde, solo, base) | moteur (synonymes) |
| w28, x20, v04, v12, w18, h20 | information partiellement présente seulement dans des fiches « à confirmer » | donnée (fiabilité TO_CONFIRM) |
| lieux, coordonnées, taux de drop | absents **volontairement** (jamais inventés) ; type LOCATION non importé | donnée |
Base de démonstration : 492 fiches sur 664 sont « à confirmer », 497 à revérifier ; ce n'est pas un défaut du moteur mais l'état des sources.

## À faire (non réalisé en 12.8)
Suite des familles de suivi/comparaison sans exception propre à un cas ; nouveau jeu inédit après correction (jeu 9) pour mesurer l'effet réel.
