# Rapport comparatif des fournisseurs de modèles de langage — phase 13.2.1

**Consultation : 17 décembre 2026**, pages de documentation officielles lues en direct (HTTP, aucun compte, aucune clé, **aucun appel d'API**, aucune donnée envoyée). Ce rapport complète et remplace sur ces points `docs/ETUDE-LLM-13-2-1.md`.

## 0. Ce que ce rapport est — et n'est pas

| Nature de l'information | Statut |
| --- | --- |
| **Documenté** : prix, quotas, tailles de contexte, conditions, URL d'API lus sur les pages officielles ci-dessous | ✔ lu le 17/12/2026 ; peut changer sans préavis |
| **Calculé** : coûts par volume de questions | calcul à partir des prix documentés et d'un profil de requête **supposé** (1 800 jetons en entrée, 350 en sortie) |
| **Mesuré** : latence, qualité du français, taux d'erreur, taille réelle des requêtes de production | **AUCUNE mesure** : aucun appel réel n'a été fait (consigne). Les résultats du fournisseur simulé testent la chaîne technique, **jamais** l'intelligence d'un modèle |

Toute case « non vérifié » signifie : la page officielle lue ne donnait pas l'information (ou elle était illisible pour notre outil). Ce n'est pas un « non ».

## 1. Tableau comparatif (documenté)

| Critère | Cloudflare Workers AI | Groq | Google Gemini API | Mistral AI | Cerebras | OpenRouter | Pollinations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Modèle recommandé ici** | `@cf/meta/llama-3.1-8b-instruct-fp8-fast` (défaut du préréglage) ; `gpt-oss-20b/120b` au catalogue | `openai/gpt-oss-20b` (défaut) ou `-120b` | `gemini-2.5-flash-lite` (défaut) | `mistral-small-latest` | `gpt-oss-120b` | un modèle `:free` ou un modèle payant au choix | `openai/gpt-oss-20b` |
| **Quota gratuit exact** | **10 000 « neurons » / jour**, remise à 00:00 UTC | Plan gratuit : **10 req/min, 100 req/jour, 8 000 jetons/min, 200 000 jetons/jour** (gpt-oss-20b/120b) | Gratuit « par modèle » ; **chiffres non publiés** sur la page lue (voir AI Studio) | **Aucun usage d'API en « Free mode »** : les requêtes échouent en HTTP 402 | **Aucun palier gratuit durable** ; 5 $ d'essai, expirant sous 30 jours | Modèles `:free` : **50 req/jour** (20/min) sans achat de crédits, 1 000/jour après 10 crédits | Modèles « free » de sécurité/communautaires seulement (20 req/min) |
| **Prix payant (entrée → sortie, $/M jetons)** | llama-3.1-8b 0,045 → 0,384 ; au-delà du gratuit : 0,011 $ / 1 000 neurons | gpt-oss-20b 0,17 → 0,36 ; gpt-oss-120b 0,33 → 0,71 | 2.5 Flash-Lite 0,10 → 0,40 ; 3.1 Flash-Lite 0,25 → 1,50 | Small ≈ 0,15 → 0,60 (indicatif) ; Large 0,5 → 1,5 | non extrait par modèle (non vérifié) | prix du fournisseur sous-jacent, sans majoration ; frais de crédits 5,5 % (min. 0,80 $) | gpt-oss-20b 0,03 → 0,14 ; mistral-small-4 0,15 → 0,60 |
| **Taille de contexte** | 131 072 (GLM-4.7-Flash) ; 1 M (DeepSeek V4 Pro, GLM-5.3) ; llama-3.1-8b : voir fiche modèle | **131 072** (gpt-oss, llama 3.x) ; sortie max 65 536 | **1 M** jetons, sortie max 64 K | non extrait (non vérifié) | 65 K (gratuit) / 131 K (payant) pour gpt-oss-120b | selon le modèle | selon le modèle |
| **Raisonnement** | gpt-oss, DeepSeek-R1-distill, GLM, Qwen3 au catalogue | gpt-oss (raisonnement annoncé) | « thinking » facturé comme sortie | non vérifié | gpt-oss-120b | selon le modèle | selon le modèle |
| **Sortie structurée / appels d'outils** | « JSON Mode » documenté ; appels d'outils selon le modèle | **JSON Schema strict (`strict: true`) et appels d'outils** documentés | compatibilité OpenAI documentée | non vérifié | « Tool Calling » documenté | selon le modèle | selon le modèle |
| **Qualité du français** | **non vérifiée** (8 B : doute) | **non vérifiée** | annoncée multilingue ; non mesurée | modèle d'origine française ; non mesurée | non vérifiée | non vérifiée | non vérifiée |
| **Carte / moyen de paiement** | Plan **Workers Free** sans paiement ; certains modèles exigent un paiement | Plan gratuit sans paiement (limites ci-contre) | Gratuit sans facturation ; paliers payants prépayés ou postpayés | **Oui** pour toute utilisation de l'API (402 sinon) | Carte vérifiée pour l'essai ; ensuite crédits | Crédits payants pour dépasser 50/jour | Solde (pollen) |
| **Dépassement du quota gratuit** | **Les opérations échouent avec une erreur** sur Workers Free ; facturé seulement sur Workers Paid | limites du plan gratuit appliquées ; code de refus attendu 429 (non testé) | selon le palier ; limites de dépense par 10 min sur les paliers payants | 402 (pas de crédit) | l'API s'arrête (essai épuisé/expiré) jusqu'à l'achat de crédits | limite de 50/jour (`:free`) ; code de refus attendu 429 (non testé) | consommation du solde |
| **Compatibilité d'API** | `https://api.cloudflare.com/client/v4/accounts/{id}/ai/v1/chat/completions` ✔ | `https://api.groq.com/openai/v1` ✔ | `https://generativelanguage.googleapis.com/v1beta/openai/` ✔ | `https://api.mistral.ai/v1` (non relu aujourd'hui) | `https://api.cerebras.ai/v1` ✔ | `https://openrouter.ai/api/v1` | `https://gen.pollinations.ai/v1` (non relu) |
| **Conservation / entraînement** | « Zero data retention » et pas d'entraînement (page data-usage) | **Pas de conservation par défaut** des entrées/sorties (exceptions : lots, réglage fin, enquêtes d'abus) ; SOC 2 Type II | **Palier gratuit : prompts et réponses réutilisés pour améliorer les produits, relecture humaine possible** ; palier payant distinct ; **EEE/Suisse/Royaume-Uni : palier payant seulement** | non confirmé sur les pages lues (option « zero data retention » citée) | non vérifié | **dépend du fournisseur**, modèles gratuits souvent journalisés ; option « zéro rétention » | **non vérifié** (pages illisibles) |
| **Localisation des données** | non vérifiée | non vérifiée | non vérifiée | société française ; hébergement non vérifié | non vérifiée | variable | non vérifiée |

Sources (consultées le 17/12/2026) : `developers.cloudflare.com/workers-ai/platform/pricing`, `/limits`, `/data-usage`, `/configuration/open-ai-compatibility/`, `/features/json-mode/`, `/models/` · `console.groq.com/docs/models`, `/rate-limits`, `/openai`, `/structured-outputs`, `/tool-use`, `/your-data` · `aistudio.google.com/docs/pricing`, `/rate-limits`, `/models`, `/openai-compatibility`, `ai.google.dev/gemini-api/terms` · `docs.mistral.ai/deployment/laplateforme/tier/` (Free mode : requêtes d'API refusées, HTTP 402, code 2314) · `inference-docs.cerebras.ai/support/rate-limits`, `/models/overview`, `/resources/openai` · `openrouter.ai/docs/faq`, `/api-reference/limits` · `gen.pollinations.ai/text/models`.

## 2. Coûts mensuels estimés

Hypothèse : 1 800 jetons en entrée (consigne + extraits de fiches + historique court), 350 en sortie. **Borne haute** : si TOUTES les questions allaient au modèle. Avec le routage (§3), seules ~15 à 35 % y vont ; les montants sont alors ÷ 3 à ÷ 7.

| Fournisseur / modèle | $/question | 100 | 1 000 | 5 000 | 10 000 |
| --- | --- | --- | --- | --- | --- |
| Cloudflare llama-3.1-8b — dans le gratuit (≈ 510 q/jour) | 0 | 0 $ | 0 $ | 0 $ | 0 $ |
| Pollinations gpt-oss-20b | 0,0001 | 0,01 $ | 0,10 $ | 0,5 $ | 1,0 $ |
| Gemini 2.5 Flash-Lite | 0,00032 | 0,03 $ | 0,32 $ | 1,60 $ | 3,20 $ |
| Groq gpt-oss-20b (au-delà du gratuit) | 0,00043 | 0,04 $ | 0,43 $ | 2,16 $ | 4,32 $ |
| Groq gpt-oss-120b | 0,00084 | 0,08 $ | 0,84 $ | 4,21 $ | 8,43 $ |
| Gemini 3.1 Flash-Lite | 0,00097 | 0,10 $ | 0,97 $ | 4,88 $ | 9,75 $ |

Gratuit réel : Cloudflare couvre ≈ 15 000 questions/mois (19,6 neurons par question dans ce profil) ; Groq gratuit s'arrête à **100 requêtes/jour** (≈ 3 000/mois) ; les volumes de 5 000 et 10 000 questions/mois exigent donc Cloudflare, ou un plafond payant explicite.

## 3. Décisions d'architecture tirées de ce rapport

1. **Rien n'est activé** : `LLM_ENABLED` absent, aucun fournisseur activé, aucun plafond de dépense (0 $). Un administrateur doit choisir, mode par mode, avec plafonds.
2. **Gratuit d'abord, jamais de bascule payante automatique** : ordre de repli Cloudflare → Groq ; un fournisseur payant n'est appelé que s'il est autorisé **et** muni d'un plafond mensuel > 0 (testé).
3. **Dépassements** : Cloudflare gratuit échoue proprement (pas de facturation) ; Mistral en « Free mode » répond 402 → classé « refus d'accès » (le disjoncteur s'ouvre, aucune relance) ; 429 → repli.
4. **Gemini** : à éviter pour les membres de l'UE tant que le palier gratuit réutilise les données (conditions de Google) ; le préréglage reste désactivé.
5. **Pollinations** : prix bas mais confidentialité **non vérifiée** ; désactivé.
6. **Confidentialité par construction** (voir `RAPPORT-13-2-1.md`) : le modèle ne reçoit jamais d'identité, d'historique, de donnée de clan ni de permission ; un masquage n'est pas une anonymisation, d'où l'envoi du strict nécessaire seulement.

## 4. Limites et suite

- Qualité du français, latence, taux d'erreur réels, taille réelle des requêtes : **à mesurer** lors d'un essai réel, sur échantillon fixé à l'avance, **avec votre accord** (envoi de données à un tiers).
- Points non lus aujourd'hui : politique de données de Mistral et Cerebras, limites Gemini chiffrées, hébergement (UE ou non) de tous les fournisseurs. À confirmer avant toute activation.
- Les prix et quotas ci-dessus sont ceux du 17/12/2026 ; le panneau d'administration permet de saisir la grille réellement facturée, et les coûts affichés restent des **estimations**.
