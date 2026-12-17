# Étude des modèles de langage (LLM) — phase 13.2.1

Recherche faite le **17 décembre 2026** sur les documentations OFFICIELLES (pages lues en direct, pas de souvenirs). **Aucun appel d'API, aucune clé, aucune donnée envoyée** : seulement des pages de documentation. La qualité en français n'a PAS été mesurée (elle exige de vrais appels, donc votre autorisation) : les colonnes « français » reprennent seulement ce que les éditeurs annoncent, ou « non vérifié ».

## 1. Faits vérifiés par fournisseur
| Fournisseur | Palier gratuit | Prix payants (USD / million de tokens, entrée → sortie) | Confidentialité / conditions | Source |
| --- | --- | --- | --- | --- |
| **Google Gemini API** | Oui (« Free of charge » par modèle) ; **chiffres RPM/RPD non publiés dans la page de limites** (consultables dans AI Studio) | 2.5 Flash-Lite 0,10 → 0,40 ; 3.1 Flash-Lite 0,25 → 1,50 ; 3.5 Flash-Lite 0,30 → 2,50 (la sortie inclut les tokens de réflexion) ; 3.8 Flash 0,75 → 3,75 | **Palier gratuit : Google utilise prompts et réponses pour améliorer ses produits, relecture humaine possible, « ne soumettez aucune donnée personnelle ».** **Pour des utilisateurs de l'EEE, Suisse et Royaume-Uni, seul le palier PAYANT est autorisé.** Réservé aux 18 ans et plus (service non destiné à des mineurs) | aistudio.google.com/docs/pricing, ai.google.dev/gemini-api/terms |
| **Groq** | Oui : gpt-oss-120b, gpt-oss-20b, qwen3.8-27b à **10 req/min, 100 req/jour, 8 000 tokens/min, 200 000 tokens/jour** | gpt-oss-20b 0,17 → 0,36 ; gpt-oss-120b 0,33 → 0,71 (plan Developer, 1 000 req/min, 250 000 tokens/min) | **Par défaut Groq ne conserve pas les entrées/sorties** (sauf lots, fine-tuning, enquête de fiabilité/abus) ; SOC 2 Type II | console.groq.com/docs/models, /rate-limits, /your-data |
| **OpenRouter** | Modèles « :free » : **50 req/jour** (20/min) sous 10 crédits achetés, **1 000 req/jour** après 10 crédits | Prix du fournisseur sous-jacent, sans majoration ; frais d'achat de crédits 5,5 % (min. 0,80 $) | Chaque fournisseur a sa politique : possibilité d'interdire l'entraînement et d'imposer le routage « zéro rétention » ; **modèles gratuits souvent journalisés ou utilisés selon le fournisseur** ; routage régional UE seulement en offres Business/Entreprise | openrouter.ai/docs/faq, /api-reference/limits, /guides/privacy/provider-logging |
| **Cerebras** | **Pas de palier gratuit durable** : 5 $ de crédit d'essai (carte vérifiée), expire sous 30 jours ; page tarifaire : l'essai est « pour le développement, pas pour la production » | Catalogue : gpt-oss-120b, qwen-3.8-27b (prix par modèle non extraits : non vérifié) | Non vérifié (page de politique non trouvée) | inference-docs.cerebras.ai/support/rate-limits, www.cerebras.ai/pricing |
| **Mistral AI** | « Free » existe pour les produits grand public/Studio ; **palier gratuit de l'API et limites : non confirmés** sur les pages lues | Mistral Large 0,5 → 1,5 ; Small 4 indicatif 0,15 → 0,60 (via la grille de Pollinations, non officielle chez Mistral) | Société française ; politique : entraînement sur données publiques, pas d'entraînement sur vos données « pour l'API » **non confirmé** sur les pages lues ; option « zero data retention » citée dans la doc | docs.mistral.ai, mistral.ai/pricing |
| **Cloudflare Workers AI** | **Oui : 10 000 « neurons » par jour gratuits** (≈ 510 questions/jour avec notre profil, voir §3), au-delà plan Workers Payant à 0,011 $/1 000 neurons | llama-3.1-8b-instruct-fp8-fast 0,045 → 0,384 ; llama-3.2-3b 0,051 → 0,335 ; llama-3.2-1b 0,027 → 0,201 ; llama-3.1-70b-fp8-fast 0,293 → 2,253 | **« Zero data retention » pour l'inférence standard et « Cloudflare ne s'en sert pas pour entraîner des modèles »** (page data-usage) ; limites 720–3 000 req/min selon la tâche | developers.cloudflare.com/workers-ai/platform/pricing, /limits, /data-usage |
| **Hugging Face Inference Providers** | **Aucun crédit pour les comptes gratuits** ; PRO 2 $/mois de crédits | « Sans majoration », tarif du fournisseur, pas de grille publiée sur ces pages ; routage `:cheapest`/`:fastest` | Dépend du fournisseur ; limites de débit non trouvées | huggingface.co/docs/inference-providers/pricing, /routing |
| **Pollinations (texte)** | Modèles « free » : seulement de sécurité ou communautaires (20 req/min) ; **tous les autres consomment du solde** | gpt-oss-20b 0,03 → 0,14 ; qwen3.7-flash 0,03 → 0,13 ; nemotron-3.5-lightning 0,045 → 0,165 ; mistral-small-4 0,15 → 0,60 ; deepseek-v4.1-flash 0,15 → 0,60 | **Pages de confidentialité et de CGU illisibles pour notre outil (rendu JavaScript) : non vérifiées.** Les modèles communautaires envoient les prompts au fournisseur amont | gen.pollinations.ai/text/models |
| **Modèles locaux quantifiés** | Sans abonnement, mais RAM/CPU de votre hébergement | — | Aucune donnée ne sort | huggingface.co (cartes), llama.cpp |

**Modèles locaux** : Qwen3.5-0.8B (GGUF Q4 563 Mo, Q8 834 Mo, Apache 2.0, source : carte ggml-org) est le seul candidat plausible dans 1–2 Go de RAM ; Ministral 3 3B (Apache 2.0, français annoncé) est trop gros (≈ 2,4 Go en Q4, estimation). Aucune mesure de vitesse CPU publiée ; un 0,8 B donne des réponses faibles en français pour de la conversation. **Non retenu** : il consommerait de la mémoire Railway (que vous avez refusée pour les embeddings) pour une qualité douteuse.

## 2. Ce qui a été impossible à vérifier (honnêteté)
Limites chiffrées du palier gratuit Gemini ; palier gratuit et politique « API » de Mistral ; prix Cerebras par modèle ; limites Hugging Face ; confidentialité et CGU de Pollinations ; qualité en français de TOUS les modèles ; localisation des données (UE ou non) de Cloudflare, Groq, Cerebras. Ces points doivent être confirmés avant toute activation réelle.

## 3. Scénarios mensuels (calcul, profil mesuré par hypothèse : 1 800 tokens en entrée — consigne + extraits de fiches + historique — et 350 en sortie)
Coût par question et par mois si TOUTES les questions allaient au LLM (borne haute ; avec routage, multiplier par la part envoyée, §4) :

| Modèle | $/question | 100 q | 1 000 q | 5 000 q | 10 000 q |
| --- | --- | --- | --- | --- | --- |
| Pollinations gpt-oss-20b / qwen3.7-flash | 0,0001 | 0,01 $ | 0,10 $ | 0,5 $ | 1,0 $ |
| Cloudflare llama-3.1-8b (hors quota gratuit) | 0,00022 | 0,02 $ | 0,22 $ | 1,08 $ | 2,15 $ |
| Gemini 2.5 Flash-Lite | 0,00032 | 0,03 $ | 0,32 $ | 1,60 $ | 3,20 $ |
| Groq gpt-oss-20b | 0,00043 | 0,04 $ | 0,43 $ | 2,16 $ | 4,32 $ |
| Pollinations mistral-small-4 | 0,00048 | 0,05 $ | 0,48 $ | 2,40 $ | 4,80 $ |
| Groq gpt-oss-120b | 0,00084 | 0,08 $ | 0,84 $ | 4,21 $ | 8,43 $ |
| Gemini 3.1 Flash-Lite | 0,00097 | 0,10 $ | 0,97 $ | 4,88 $ | 9,75 $ |
| Gemini 3.5 Flash-Lite | 0,00142 | 0,14 $ | 1,42 $ | 7,08 $ | 14,15 $ |

**Cloudflare, gratuit** : 19,6 neurons par question → **≈ 510 questions par jour couvertes gratuitement**, soit plus de 15 000 par mois : 100, 1 000, 5 000 et 10 000 questions/mois (même avec 100 % au LLM) restent à **0 $**. Réserves : modèle 8 B à qualité de conversation française non vérifiée ; quota quotidien, pas mensuel.

## 4. Routage recommandé
1. **Moteur déterministe d'abord** (garde-fous, calculs, outils STRATEGY, réponses sourcées) : il traite les questions simples sans coût ni transmission.
2. **LLM seulement pour** : reformuler/résumer une réponse déjà composée, questions de suivi ambiguës que les règles ne résolvent pas, synthèse de plusieurs fiches, repli quand le moteur dit « pas de réponse fiable » — on estime 15 à 35 % des questions, donc 3 à 5 fois moins que les chiffres de §3.
3. **Le LLM ne reçoit que** la question (sans mention ni identifiant), des extraits de fiches PUBLIÉES et, si le membre l'a autorisé et que l'administrateur l'a activé, des préférences de jeu grossières. Jamais de donnée de clan, de finances, de membre. Sa réponse est vérifiée (sources citées parmi celles fournies, chiffres présents dans les faits) avant affichage ; en cas d'échec, on affiche la réponse déterministe.
4. **Ordre de repli** proposé (gratuit d'abord) : Cloudflare gratuit → Groq gratuit → (désactivé) fournisseurs payants. **Aucun appel payant automatique** : un fournisseur payant n'est utilisé que si l'administrateur l'a activé ET fixé un plafond.

## 5. Recommandation
Pour une vraie conversation sans dépense notable : **Cloudflare Workers AI en palier gratuit** (confidentialité documentée « sans rétention ni entraînement », quota suffisant), **Groq gratuit en secours** (limite basse : 100 req/jour). **Gemini est à éviter pour des membres de l'UE** hors palier payant (conditions) et le palier gratuit réutilise les données. Pollinations est le moins cher mais sa confidentialité n'est pas vérifiée. Avant toute activation : valider la qualité en français sur un échantillon avec VOTRE accord, puis créer une clé côté serveur (jamais dans le dépôt).
