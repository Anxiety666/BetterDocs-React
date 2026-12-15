# Comparatif artistique des modèles

Test à sujet identique : écran de **connexion** (portail de complexe fortifié, nuit, pluie, sujet à droite, zone calme à gauche), 1536 × 1024 demandé, **même graine 3001**, mêmes contraintes. Images : `originaux/alternatives/login-j007.jpg` (FLUX.2 Pro), `login-j008.jpg` (Seedream), `login-j010.png` (GPT Image 2), `login-j011.png` (GPT Image 2.5).

| Modèle | Job | Photoréalisme | Cinéma | Détails | Cohérence / respect du prompt | Éclairage | Composition / zone de texte | Intégration | Coût réel |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FLUX.2 Pro | j007 | **excellent** | très bon | très bon | bon : portail industriel moderne ; **deux panneaux « WARNING » lisibles** | pluie et volumes de lumière naturels | sujet à droite, ciel calme à gauche | bon après retrait des inscriptions (j012, j020) | **0,03375** |
| Seedream 5.0 Pro | j008 | très bon | **le plus cinématographique** | très bon (2448 × 1632) | **hors sujet** : portail médiéval avec gargouille démoniaque | ambiance la plus riche | calme à gauche | impossible tel quel (fantastique) | 0,09 |
| GPT Image 2 | j010 | bon | bon | bon | **pagode asiatique** | belle lumière ambrée | correcte | écarté | 0,05 |
| GPT Image 2.5 | j011 | moyen | dramatique | bon | **pagodes**, rendu HDR saturé | sur-saturée | surchargée | écarté | 0,065 |
| Nano Banana Pro | j009 | — | — | — | erreur 400 du fournisseur amont, aucune image | — | — | — | 0 (non facturé) |

## Verdicts

- **FLUX.2 Pro** : meilleur rapport qualité/prix et meilleur réalisme pour les **extérieurs et intérieurs d'ambiance** (connexion, QG). À surveiller : il écrit du texte sur des panneaux malgré « no text » (corrigé en interdisant explicitement signes, affiches et inscriptions) et sa **modération refuse** les sujets d'armes ou d'équipement offensif (422, non facturé).
- **Seedream 5.0 Pro** : le plus « cinéma » et la plus haute résolution ; à privilégier pour les **scènes d'objets** que FLUX refuse (atelier de STRATEGY) et pour les plans serrés. Il dérive vers l'architecture médiévale/fantastique si on ne la bannit pas.
- **GPT Image 2 / 2.5** : beaux mais dérivent vers des motifs asiatiques pour ce vocabulaire visuel ; écartés pour cet univers, utilisables au cas par cas.
- **Nano Banana Pro** : non évalué (indisponible via le routeur utilisé).

## Choix finaux

| Écran | Retenue | Pourquoi |
| --- | --- | --- |
| Connexion | j020 (FLUX.2 Pro, graine 3401) | portail industriel propre, sans texte, ciel calme à gauche, portail à droite |
| Quartier général | j013 (FLUX.2 Pro, graine 3201) | table tactique lumineuse, lampes ambrées, silhouette de soldat à droite, gauche sombre |
| Atelier STRATEGY | j019 (Seedream 5.0 Pro, graine 3306) | établi, étau, panneau d'outils, lampe ambrée, gauche calme ; FLUX avait refusé le sujet 4 fois |

## Limites honnêtes de l'évaluation

Notes données par l'IA qui a généré, d'après mesures (luminance, contraste, dimensions) et relecture visuelle des captures. Un avis humain ou tiers indépendant est précisément ce que ce dossier demande. Les images n'ont pas été testées avec un vrai jeu de joueurs.
