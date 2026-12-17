# Étude des embeddings et de l'hébergement (phase 13.2)

Mesures locales (664 fiches publiées, 2 150 passages, 59 questions à une seule réponse du jeu n° 10 ; chaque modèle dans un processus isolé). Pourcentages = la bonne fiche est dans les N premières (hit@1/3/5/10).

| Modèle | Recherche | hit@1/3/5/10 | RAM chargé | Pic (indexation) | Requête |
| --- | --- | --- | --- | --- | --- |
| Lexical PostgreSQL (actuel) | — | 42/61/69/78 | 0 | 0 | ms |
| multilingual-e5-small q8 (384 d) | embeddings | 64/85/86/88 | 517 Mo | 1 084 Mo | 4 ms |
|  | hybride RRF | 53/76/83/88 | | | |
| e5-small fp32 | embeddings | 66/81/88/88 | 960 Mo | 1 498 Mo | |
| e5-small q4 | embeddings | 64/75/86/90 | 789 Mo | 1 587 Mo | |
| e5-base q8 (768 d) | embeddings | 64/83/86/92 | 706 Mo | 1 352 Mo | 7 ms |
| paraphrase-multilingual-MiniLM-L12 q8 | embeddings | 34/41/47/64 | — | — | français faible |
| distiluse-multilingual q8 | embeddings | 36/53/61/71 | — | — | français faible |

Conclusions : la quantification int8 divise la mémoire par ≈ 2 sans perte de qualité ; int4 n'est pas plus léger ici ; fp32 n'apporte rien ; e5-base gagne en rappel@10 au prix de ≈ +190 Mo ; les deux petits modèles « paraphrase » sont inutilisables en français. **Modèle retenu : multilingual-e5-small q8** (ONNX via `@huggingface/transformers`).

## Mémoire TOTALE (processus enfant, mesure réelle)
Parent 131 Mo + enfant 486 Mo chargé ≈ **617 Mo** ; premier appel avec chargement 2,5 s ; réponse en cache 0 ms ; 4 requêtes simultanées 13 ms ; après inactivité l'enfant est arrêté : 16 Mo (le parent retombe à 105 Mo). Décharger le modèle dans le même processus ne rend que ≈ 15 % de la mémoire : d'où le **processus enfant**, arrêté après 120 s d'inactivité. L'indexation (≈ 57 s, pic ≈ 1,1 Go) se fait hors production (`npm run wiki:embed`) ; les vecteurs sont précalculés en base.

## Protections implémentées (`knowledge/semantic.ts`)
chargement à la demande ; arrêt après inactivité ; 2 requêtes simultanées max + file de 8 (sinon « occupé » → repli) ; plafond mémoire (le modèle n'est pas chargé si le RSS dépasse 900 Mo) ; cache LRU des questions fréquentes (en mémoire, 300 entrées) ; délai maximal 8 s avec arrêt de l'enfant ; disjoncteur (3 échecs → pause 5 min) ; un seul encodeur par processus (`semantic-shared.ts`), site et bot ne partagent pas de processus mais chacun reste borné. Toute indisponibilité = moteur à règles, sans erreur visible.

## Configurations de production (aucune souscription sans votre accord)
1. **Désactivé (défaut)** — lexical + règles : 0 € de plus, 0 Mo. Qualité actuelle.
2. **À la demande sur le service web existant** — `ASSISTANT_SEMANTIC=on`, +≈ 0,6 Go pendant l'usage puis rendu. Gratuit si le plan Railway a la marge (sinon relèvement de RAM = coût : à vous de décider). Latence de la première question ≈ 2,5 s.
3. **Service dédié petit (≈ 1 Go)** — isolation totale, modèle chargé en permanence : coût d'un service Railway supplémentaire (estimation de l'ordre de quelques dollars/mois selon l'usage mesuré ; à confirmer sur votre grille).
4. **e5-base** — + rappel, ≈ +200 Mo ; à réserver au service dédié.
5. **Vecteurs précalculés + requête hors ligne** — ne résout pas l'encodage de la question (toujours un modèle) : écarté.

Gain mesuré : modeste (≈ +4 à +7 points sur un jeu difficile, aucune régression) ; la décision d'activer en production est la vôtre.
