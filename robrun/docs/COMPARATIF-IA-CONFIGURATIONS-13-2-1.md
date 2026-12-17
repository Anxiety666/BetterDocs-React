# Comparatif des véritables IA et trois configurations — phase 13.2.1

Base : `docs/RAPPORT-COMPARATIF-LLM-13-2-1.md` (pages officielles lues le **17/12/2026**) et les prix des préréglages (`packages/core/src/llm/presets.ts`). **Aucun appel réel, aucun compte, aucune clé.** Tout ce qui suit est **documenté ou calculé**, jamais **mesuré** : la qualité du français et la latence réelles sont inconnues tant qu'un essai n'a pas été autorisé.

**Hypothèse de calcul** : 1 800 jetons en entrée (consigne + extraits de fiches + historique court) et 350 en sortie par question envoyée au modèle. **Borne haute** : si toutes les questions partaient au modèle. Le routage de l'assistant répond seul à ~65–85 % des questions (fiches, calculs) : les montants réels sont alors ÷ 3 à ÷ 7. Les prix et quotas peuvent changer sans préavis.

## 1. Tableau par fournisseur

| Fournisseur | Meilleur modèle gratuit | Meilleur modèle économique | Quotas gratuits | 1 000 q. | 5 000 q. | 10 000 q. | Paiement requis | Confidentialité | Limites | Français attendu | Compatibilité |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Cloudflare Workers AI** | llama-3.1-8b-instruct-fp8-fast | idem (0,045 → 0,384 $/M) ; gpt-oss au catalogue | 10 000 neurons/jour ≈ 510 questions/jour (~15 000/mois) | 0 $ (dans le gratuit) | 0 $ si ≤ 510/jour ; sinon ≈ 1,1 $ au tarif payant | ≈ 2,2 $ au tarif payant | Non pour le plan gratuit ; **au-delà du quota gratuit : erreurs** (pas de facturation sur Workers Free) | Pas de rétention ni d'entraînement (page data-usage) | Modèle de 8 B : raisonnement limité ; quota quotidien dur | **Moyen** (non vérifié) | Complète : `/ai/v1/chat/completions`, mode JSON |
| **Groq** | openai/gpt-oss-20b | gpt-oss-20b (0,17 → 0,36 $/M) ; 120b à 0,33 → 0,71 | 10 req/min, **100 req/jour**, 200 000 jetons/jour (≈ 3 000/mois) | 0 $ jusqu'à 100/jour (au-delà : 0,43 $) | 2,2 $ au tarif payant | 4,3 $ au tarif payant | Non pour le gratuit ; carte pour dépasser | Pas de conservation par défaut ; SOC 2 Type II | 100 req/jour seulement ; 429 attendu au-delà | **Bon à très bon** (non vérifié) | Complète : JSON Schema strict + outils, 131 072 jetons |
| **Google Gemini** | gemini-2.5-flash-lite (palier gratuit) | 2.5 Flash-Lite 0,10 → 0,40 | Gratuit « par modèle », **chiffres non publiés** sur la page lue | 0 $ (gratuit) / 0,32 $ | 1,6 $ | 3,2 $ | Non pour le gratuit ; **UE/Suisse/R.-U. : palier payant obligatoire** | **Gratuit : données réutilisées pour améliorer les produits, relecture humaine possible** | Contexte 1 M ; conditions défavorables en UE | **Bon** (annoncé multilingue, non mesuré) | Compatibilité OpenAI documentée |
| **Mistral AI** | aucun (mode gratuit = HTTP 402) | mistral-small-latest ≈ 0,15 → 0,60 | **Aucun** usage d'API sans paiement | 0,48 $ | 2,4 $ | 4,8 $ | **Oui**, dès le premier appel | Politique non confirmée sur les pages lues (option « zero data retention » citée) | Aucun gratuit ; hébergement à confirmer | **Très bon** (éditeur français, non mesuré) | `https://api.mistral.ai/v1` (non relu aujourd'hui) |
| **Cerebras** | aucun durable (5 $ d'essai, 30 jours) | gpt-oss-120b (0,35 → 0,75 $/M, préréglage) | Aucun palier gratuit permanent | 0,76 $ (préréglage, non revérifié) | 3,8 $ | 7,6 $ | **Oui** (carte pour l'essai, puis crédits) | Non vérifié | L'API s'arrête à l'épuisement de l'essai | **Bon** (non vérifié) | Compatible OpenAI, appels d'outils |
| **OpenRouter** | un modèle `:free` | modèle payant au choix (prix du fournisseur sous-jacent) | **50 req/jour** (20/min) ; 1 000/jour après 10 crédits | 0 $ si ≤ 50/jour | selon le modèle | selon le modèle | Crédits payants pour dépasser ; frais 5,5 % (min. 0,80 $) | **Dépend du fournisseur**, modèles gratuits souvent journalisés | 50/jour seulement ; qualité variable, modèle non fixé | Variable | Compatible OpenAI |
| **Pollinations** | aucun pour ce besoin | gpt-oss-20b (0,03 → 0,14 $/M) | Aucun | 0,10 $ | 0,5 $ | 1,0 $ | Solde (pollen) ; **budget imagegen déjà quasi épuisé** | **Non vérifiée** (pages illisibles) | Confidentialité inconnue | Non vérifié | Compatible (non relu) |

Sources officielles (17/12/2026) : `developers.cloudflare.com/workers-ai/platform/pricing` et `/limits` et `/data-usage` · `console.groq.com/docs/rate-limits` et `/models` et `/your-data` · `aistudio.google.com/docs/pricing` et `ai.google.dev/gemini-api/terms` · `docs.mistral.ai/deployment/laplateforme/tier/` · `inference-docs.cerebras.ai/support/rate-limits` · `openrouter.ai/docs/faq` · `gen.pollinations.ai/text/models`.

## 2. Trois configurations

Dans les trois cas : **aucune clé n'est jamais saisie dans le chat, le dépôt ou le site** (variables d'environnement du serveur Railway uniquement) ; le modèle ne reçoit jamais d'identité, d'historique de clan ni de permission ; tout changement de plafond ou de tarif dans le centre d'administration exige l'administrateur principal et la phrase de confirmation `AUTORISER LA DEPENSE`.

### A. Entièrement gratuite (0 $ garanti)

- **Composition** : Cloudflare llama-3.1-8b (principal, ≈ 510 q/jour) → Groq gpt-oss-20b (repli, 100 q/jour). Plafond payant : **0 $** partout ; aucun fournisseur payant activé.
- **Capacité** : ≈ 600 questions envoyées au modèle par jour, bien au-delà du besoin d'un clan (le moteur local en traite la majorité). Au-delà : réponses locales uniquement, jamais de facturation.
- **Démarches** :
  1. Créer un compte Cloudflare (aucun paiement) ; activer Workers AI ; noter l'**ID de compte** (32 caractères hexadécimaux) ; créer un jeton d'API limité à « Workers AI ».
  2. Créer un compte Groq (plan gratuit) ; créer une clé d'API.
  3. Dans Railway (service **web** seulement : le bot n'appelle aucun modèle), ajouter : `LLM_CLOUDFLARE_ACCOUNT_ID`, `LLM_CLOUDFLARE_API_KEY`, `LLM_GROQ_API_KEY`, `LLM_ENABLED=on`. Aucune augmentation de ressources Railway.
  4. Dans l'administration (Encyclopédie → IA), activer Cloudflare puis Groq, laisser les plafonds mensuels à 0 $ et l'envoi des préférences désactivé.
  5. Avec votre accord écrit pour l'essai : lancer un échantillon fixe de questions, mesurer français, latence, erreurs.
- **Risques** : français d'un modèle 8 B à valider ; Groq limité à 100/jour ; changement de conditions chez les fournisseurs.

### B. Meilleur rapport qualité-prix (≈ 1–3 $/mois)

- **Composition** : A, plus **Gemini 2.5 Flash-Lite payant** (0,10 → 0,40 $/M) comme repli de qualité, plafond mensuel **2 $**. Alternative : Mistral small (0,48 $ / 1 000 q.) si vous préférez un éditeur français.
- **Coût** : 0,32 $ pour 1 000 questions envoyées, 1,6 $ pour 5 000 (borne haute). Avec le routage : généralement < 1 $.
- **Démarches** : celles de A, plus un compte Google AI Studio avec **facturation activée** (palier payant, nécessaire pour l'UE et pour que les données ne soient pas réutilisées) ; clé `LLM_GEMINI_API_KEY` ; dans le centre d'administration : activer Gemini, mode « paiement autorisé », plafond 2 $/mois, confirmer avec la phrase par l'administrateur principal.
- **Risques** : moyen de paiement requis ; **aucun paiement n'est effectué tant que vous n'avez pas fait ces démarches vous-même**.

### C. Qualité maximale, budget maîtrisé (≈ 5–10 $/mois plafonné)

- **Composition** : Groq gpt-oss-120b ou Gemini 3.1 Flash-Lite en principal sur les questions complexes (comparatifs, compositions d'équipe), le gratuit A pour le reste. Plafond mensuel dur **10 $** (le gateway refuse tout appel au-delà et l'arrêt général coupe tout).
- **Coût** : 0,84 $ (Groq 120b) à 0,97 $ (Gemini 3.1 FL) pour 1 000 questions envoyées ; 4,2–4,9 $ pour 5 000 ; 8,4–9,8 $ pour 10 000 (borne haute, avant routage).
- **Démarches** : celles de B, plus la carte côté Groq (plan Developer) si Groq est retenu ; clé `LLM_GROQ_API_KEY` à jour ; plafond 10 $ validé par l'administrateur principal.
- **Risques** : qualité non mesurée avant essai ; les tarifs affichés dans le site sont des **estimations**, la facture du fournisseur fait foi.

## 3. Recommandation

Commencer par **A** (gratuit, sans moyen de paiement), mesurer sur un échantillon fixé à l'avance avec votre autorisation, puis ne passer à B ou C que si la qualité du français l'exige. Rien n'est activé en production aujourd'hui.
