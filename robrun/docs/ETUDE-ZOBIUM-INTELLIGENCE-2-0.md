# Étude ZOBIUM INTELLIGENCE 2.0 et architecture proposée pour la phase 13.2

*Étude seulement : aucune refonte, aucun service payant, aucune requête facturable. Une mesure locale gratuite (modèle téléchargé depuis Hugging Face) a été faite ; rien n'a été envoyé à l'extérieur.*

## 1. Fonctionnement actuel (`rules-v1`, `packages/core/src/assistant`, ≈ 3 200 lignes)

Assistant **à règles**, jamais présenté comme un modèle de langage. Chaîne : normalisation et correction de fautes (`typos.ts`) → analyse d'intention et d'entités (`parse.ts`, 558 l.) → moteur (`engine.ts`, 1 245 l.) → recherche PostgreSQL dans les fiches publiées (nom exact/préfixe, `pg_trgm`, `tsvector`, passages `KnowledgeChunk`) → réponse structurée sourcée (`Answer`) ; calculs purs (`calc.ts`, STRATEGY). Garde-fous : « pas de réponse fiable » plutôt qu'inventer, garde « données en direct », codes de coffre, hors-sujet.

| Axe | Constat | Limite |
| --- | --- | --- |
| Capacités | 664 fiches publiées ; 17 commandes Discord ; comparaisons et budgets chiffrés par calcul | Couverture = ce que les règles savent exprimer |
| Compréhension | Fautes, synonymes, argot et anglais gérés par listes et lexiques écrits à la main | Toute tournure nouvelle exige une règle ; plateau visible dans les jeux indépendants |
| Contexte conversationnel | Mémoire par utilisateur, en mémoire de processus (budget, joueurs, fiche courante), expire à 15 min / au redémarrage | Suivi limité à des cas prévus (« celui-là », « et elle coûte combien ? ») ; perdu à chaque redémarrage |
| Mémoire des conversations | Historique facultatif en base, purge 90 j ; jamais réinjecté dans les réponses | Aucune préférence durable exploitée |
| Recherche sémantique | **Lexicale** (trigrammes + plein texte), pas de vecteurs | Une question sans mot commun avec la fiche échoue (« où je vends mes trucs volés ») |
| Questions complexes | Plusieurs critères numériques gérés ; raisonnement en plusieurs étapes absent | Les « avant/après », « débutant solo avec peu d'argent » donnent des réponses partielles |
| Comparaisons d'équipement | Calculs STRATEGY exacts, « n.d. » si donnée absente | Limité aux champs structurés |
| Recommandations personnalisées | Budget/style via STRATEGY ; aucune donnée de membre utilisée (volontaire) | Pas de profil de progression exploité |
| Encyclopédie / Académie / LIVE | Encyclopédie = source unique de l'assistant ; Académie et LIVE (brouillons validés) non interrogés comme sources | Pas de renvoi vers modules Académie ni actualités validées dans les réponses |
| Qualité mesurée | Jeux indépendants : n°4 62,5 %, n°6 73,1 %, n°8 91,7 %, **n°9 84 %** au premier passage (`docs/BENCHMARK-*.md`) ; 95,3 % sur l'ensemble de développement (optimiste, réglé dessus) | Les scores sur jeux déjà utilisés ne sont plus indépendants ; les échecs sont surtout des formulations familières, ambiguës et des suivis |

## 2. Mesure locale gratuite (réalisée)

Protocole : 664 fiches publiées de la base de démonstration, texte = nom + résumé + 3 premiers passages (≤ 1 500 car.) ; 65 questions à un tour du jeu indépendant n° 9 ayant une source attendue ; critère « une source attendue figure dans les k premiers résultats » (**récupération seule**, pas la qualité de rédaction). Modèle : `Xenova/multilingual-e5-small` quantifié 8 bits, `@huggingface/transformers` sur CPU, **sans GPU**.

| Méthode | hit@1 | hit@3 | hit@5 | hit@10 |
| --- | --- | --- | --- | --- |
| Recherche actuelle (PostgreSQL, noms + passages) | 85 % | 94 % | 98 % | 100 % |
| Embeddings seuls | 91 % | 97 % | 98 % | 100 % |
| **Fusion rang réciproque (lexical + sémantique)** | 91 % | **100 %** | 100 % | 100 % |

Ressources : chargement 4,7 s ; **RSS ≈ 520 Mo après chargement, ≈ 980 Mo pendant l'indexation** ; indexation 664 fiches 18,9 s (28 ms/fiche, CPU partagé) ; requête 4 ms (hors chargement). **Limites honnêtes** : un seul jeu, un seul modèle, des fiches courtes, des questions déjà connues du projet ; sur 65 questions, ±5 points d'incertitude. Cela montre un gain réel mais modeste sur la récupération ; **le gain attendu est surtout sur les formulations sans mots communs**, que ce jeu mesure peu.

## 3. Options comparées

| Option | Avantages | Coûts / ressources | Compatibilité Railway | Risques |
| --- | --- | --- | --- | --- |
| **A. Statu quo + règles enrichies** | Aucun coût, déterministe | Temps de maintenance des règles | Oui | Plateau de qualité |
| **B. Embeddings locaux (e5-small q8) + recherche hybride dans PostgreSQL**, réponses toujours rédigées par les règles | Gratuit, aucune donnée sortante, sources et garde-fous conservés ; 664 fiches = vecteurs de 384 floats ≈ 1 Mo | ≈ 0,5–1 Go de RAM **si chargé dans le service web/bot** ; index calculé hors ligne | Possible mais **mémoire** : calculer les vecteurs en tâche locale ou CI (pas en ligne), les stocker en base ; seule la requête (une phrase) nécessite le modèle | Mémoire ; alternative sans modèle en production : embeddings précalculés + modèle uniquement dans un petit service séparé |
| C. pgvector (extension) | Recherche vectorielle SQL | Extension à installer ; 664 vecteurs : inutile (calcul en JS suffit, < 1 ms) | Image Postgres Railway avec pgvector possible (service séparé) | Complexité sans bénéfice à cette échelle |
| **D. LLM via API gratuite ou économique** (rédaction à partir de passages récupérés) | Meilleure souplesse conversationnelle | Gratuit limité (quotas) ou payant au jeton : **aucune souscription sans accord** ; données = extraits publics de fiches seulement (`ragContextOf`) | Appel sortant simple | Hallucinations, dérive de ton, dépendance et quotas ; exige validation de chaque fait contre les fiches |
| E. LLM local (petit modèle 1–3 Go) | Aucune donnée sortante | 2–8 Go de RAM + CPU lent | Hors budget Railway raisonnable | Qualité insuffisante en français sans GPU |

## 4. Recommandation et architecture 13.2

**Principe** : garder le moteur à règles comme **socle déterministe et filet de sécurité**, ajouter une récupération hybride, puis (option, avec accord explicite) une rédaction par LLM strictement contrainte.

1. **Index vectoriel dans PostgreSQL, sans pgvector** : table `KnowledgeEmbedding(entryId, chunkOrd, model, dim, vector real[], contentHash)` (droits explicites `robrun_app`, aucun au bot). Calcul de similarité cosinus en JS sur ≈ 2 000 passages (quelques ms). Recalcul incrémental par `contentHash` à chaque publication/correction de fiche.
2. **Calcul des vecteurs hors production** : commande `npm run wiki:embed` (locale ou tâche CI), qui télécharge le modèle une fois et écrit les vecteurs ; la production ne charge le modèle que pour **encoder la question** (≈ 0,5 Go) — ou, si la mémoire est contrainte, un service dédié minuscule. Décision à prendre avec la mesure de RAM sur Railway (**aucun coût sans accord**).
3. **Recherche hybride** : fusion de rang (RRF) lexical + sémantique, filtres (type, fiabilité, publication) conservés ; seuils de confiance calibrés ; en dessous du seuil → « pas de réponse fiable » inchangé.
4. **Sources multiples sourcées** : ajouter à la récupération les modules **Académie publiés** et les **modifications LIVE validées** (jamais les brouillons), chacun étiqueté avec sa fiabilité et sa date.
5. **Mémoire de conversation fiable** : état de dialogue (entités courantes, budget, joueurs) persisté par conversation (table existante `Assistant*`, rétention 90 j), reprise après redémarrage ; résolution des anaphores par entités et non par règles ad hoc.
6. **Questions complexes** : décomposition en sous-questions (règles + entités), réponse composée de blocs sourcés ; comparaisons par calculs STRATEGY, jamais par texte libre.
7. **Rédaction (optionnelle, « 13.3 » après accord)** : `AnswerProvider` LLM recevant uniquement `RagContext` (extraits publics), sortie validée : chaque affirmation chiffrée doit exister dans les extraits, sinon retour au moteur à règles ; quotas, coupe-circuit de dépense, journal sans contenu privé, désactivée par défaut.
8. **Évaluation** : jeu indépendant n° 10 écrit **avant** toute adaptation, premier passage publié tel quel ; métriques : hit@k, réponses correctes, refus justifiés, hallucinations (réponse non couverte par les sources = 0 toléré).
9. **Garde-fous maintenus** : aucune donnée de membre ni de clan dans les entrées d'embedding ou les prompts ; aucune action dans ROB RUN ; aucune IA payante sans accord ; moteur déclaré honnêtement (`usesLanguageModel`).

**Jalons proposés** : (1) vecteurs + hybride + évaluation n° 10 (sans LLM, coût nul) ; (2) sources Académie/LIVE + état de dialogue persistant ; (3) décision sur la rédaction par LLM avec chiffrage réel des quotas.

## 5. Décisions que seul le propriétaire peut prendre
- Autoriser ou non le chargement du modèle (≈ 0,5 Go) en production, ou un service séparé (coût Railway éventuel).
- Autoriser ou non un fournisseur LLM (gratuit à quota ou payant) pour la rédaction, avec plafond de dépense.
