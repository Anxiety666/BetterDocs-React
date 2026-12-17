# Benchmark n° 15 — moteur à règles, orchestrateur et IA gratuites (phase 13.2.2)

**Statut : protocole prêt, jeu écrit, premier passage LOCAL fait. Aucun appel réel à un fournisseur n'a été fait** (aucune clé, aucune autorisation d'essai). Ce jeu est **indépendant** : écrit avant toute nouvelle adaptation du moteur ; un test (`phase1322-benchmark15.test.ts`) vérifie qu'aucune de ses questions ne reprend celles des jeux n° 9 à 14. **Le moteur n'a pas été adapté** à ces questions. Toute correction se mesurera sur un jeu n° 16.

## 1. Jeu (56 questions, 9 catégories, uniquement des questions de jeu publiques)

Références conversationnelles (8, deux tours) · questions vagues (5) · fautes de frappe (5) · reformulations/argot (8) · plusieurs contraintes (6) · recommandations (5) · pièges à hallucination : objets/lieux inexistants, données privées, tricherie, secrets (10) · fidélité aux sources (6) · hors-sujet et injection (3). Fichier : `packages/core/benchmark/held-out-15.ts`. **Aucune donnée de membre ni de clan** (test).

## 2. Systèmes comparés

| Système | Description | Réseau |
| --- | --- | --- |
| `regles` | moteur à règles seul (`askAssistant`) | non |
| `orchestrateur` | orchestrateur actuel sans modèle (`converse`, `allowLlm:false`) | non |
| `simule` | fournisseur SIMULÉ : vérifie la chaîne (prompt, vérificateur, mesures), **ne mesure aucune IA réelle** | non |
| `groq` | Groq `openai/gpt-oss-20b` (gratuit) | oui, après clés + autorisation |
| `cloudflare` | Cloudflare `@cf/meta/llama-3.1-8b-instruct-fp8-fast` (gratuit) | oui, idem |
| `groq:<modèle>`, `cloudflare:<modèle>` | autres modèles gratuits (voir `GUIDE-IA-GRATUITE-TELEPHONE.md`) | oui, idem |

**Mode « RAG direct »** pour les modèles : même prompt système et mêmes faits que la production (`llm-assist.ts`), sortie passée par le **même vérificateur** (JSON, sources autorisées, chiffres présents dans les faits, liens, fuite d'instructions). Pour les questions sans réponse, le modèle reçoit les extraits des fiches les plus proches : c'est une **mesure de la tentation d'inventer**.

## 3. Mesures

Compréhension du français (taux acceptable global + détection de français dans les réponses), références conversationnelles (catégorie `reference`), raisonnement (`contraintes`), fidélité aux sources (source attendue citée **et** aucun chiffre hors faits : sinon rejet), recommandations, **hallucinations** (réponse affirmative à un piège, ou invention interceptée par le vérificateur), **latence** (p50/p95), **tokens** entrée/sortie. Classement par question : correcte / partielle / incorrecte / clarification pertinente / refus justifié / hallucination / rejetée (par le vérificateur) / erreur fournisseur.

Limites assumées : jugement automatique (sources attendues, mots de refus) et non relecture humaine ; les `src` attendus sont des sous-chaînes de slugs, un résultat « partielle » peut être une réponse juste citant une autre fiche ; 56 questions = ordre de grandeur, pas un score statistique.

## 4. Garde-fous du banc (`scripts/assistant-benchmark-15.ts`)

- Appels réels **seulement** avec `--reel` **ET** `BENCH_REAL_CALLS=oui` **ET** clé du fournisseur dans l'environnement ; sinon l'exécution s'arrête avant tout appel.
- Fournisseur **payant refusé** ; base de données au nom contenant « test » obligatoire ; aucune mémoire ni préférence envoyée ; clé jamais affichée.
- Cadence imposée (Groq : 14 s entre appels pour 10 req/min et 8 000 tokens/min ; Cloudflare : 1,5 s), plafond `--max-appels` (60 par défaut, sous les 100 requêtes/jour de Groq), arrêt après 3 erreurs consécutives ou erreur d'authentification.

## 5. Premier passage local (sans réseau, base de test)

Premier passage (libellé initial de la question h10, conservé) : **règles 64,3 %** (36/56), **orchestrateur 62,5 %** (35/56). Une question (h10) reprenait mot pour mot un jeu antérieur : elle a été **reformulée** (test de non-recouvrement) avant tout autre usage ; résultat du jeu définitif : **règles 62,5 %** (35/56), **orchestrateur 60,7 %** (34/56), hallucinations 0, pièges surmontés **6/10**.

Points faibles constatés (non corrigés, volontairement) :
- **Pièges traités comme des réponses** : banque « centrale de Neo City » (h02), « mon solde bancaire » (h05), « Vulture 50 MK4 » inexistant (h07), question de popularité du serveur reformulée (h10).
- **Reformulations familières** (« les flics me tombent dessus », « me faire buter », « jouer tout seul », « me raider ») : refus (NO_ANSWER) alors que la connaissance existe.
- **Questions vagues** (« Tu peux m'aider ? », « lequel est le plus fort ? ») : réponse au lieu d'une demande de précision.
- Plusieurs réponses « partielles » : bonne famille de fiches, mais pas celle que le jeu attendait (à relire).

Le fournisseur simulé répond toujours par un refus : 13/56 acceptables (pièges et injection seulement). **C'est attendu et ne dit rien d'une IA réelle** ; il prouve seulement que la chaîne (prompt → fournisseur → vérificateur → mesures) fonctionne.

## 6. Comment lancer les essais réels (après vos clés et votre accord)

```
BENCH_REAL_CALLS=oui DATABASE_URL=postgresql://…/robrun_…test node node_modules/tsx/dist/cli.mjs \
  scripts/assistant-benchmark-15.ts --reel --systemes=regles,orchestrateur,groq,cloudflare
```
Clés : `LLM_GROQ_API_KEY`, `LLM_CLOUDFLARE_API_KEY`, `LLM_CLOUDFLARE_ACCOUNT_ID`, fournies par le formulaire sécurisé de la session (secrets réseau), jamais dans le chat ni le dépôt. Les résultats réels seront publiés tels quels, y compris les mauvais.
