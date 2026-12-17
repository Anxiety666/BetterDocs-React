# Guide — brancher une vraie IA gratuite (depuis votre téléphone)

**Durée : environ 20 minutes. Coût : 0 €. Aucune carte bancaire.** Vous allez créer deux comptes gratuits (Groq et Cloudflare), récupérer trois valeurs, les coller dans Railway, puis me dire « go ». **Ne m'envoyez jamais une clé dans le chat.** Vérifié sur les pages officielles le **17/12/2026** : les quotas peuvent changer, reconfirmez-les sur la page indiquée.

> Si un site vous demande une **carte bancaire**, un **abonnement** ou « Upgrade » : **arrêtez-vous et fermez la page**. Rien de ce guide n'en a besoin.

## Ce dont vous avez besoin à la fin (3 valeurs)

| Nom de la variable | D'où elle vient | Ressemble à |
| --- | --- | --- |
| `LLM_GROQ_API_KEY` | clé Groq (partie 1) | `gsk_…` (longue) |
| `LLM_CLOUDFLARE_API_KEY` | jeton Cloudflare (partie 2) | longue suite de lettres/chiffres |
| `LLM_CLOUDFLARE_ACCOUNT_ID` | identifiant de compte Cloudflare (partie 2) | 32 caractères (0-9, a-f) |

Plus un interrupteur : `LLM_ENABLED` = `on`.

Astuce téléphone : ouvrez l'application **Notes**, créez une note « clés IA » et collez-y chaque valeur au fur et à mesure. Supprimez la note à la fin.

---

## Partie 1 — Groq (clé gratuite)

1. Ouvrez **https://console.groq.com** (Safari/Chrome).
2. Touchez **Sign up** (inscription) ; choisissez Google, GitHub ou e-mail. Validez l'e-mail si demandé.
3. Ouvrez **https://console.groq.com/keys** (ou menu ☰ → **API Keys**).
4. Touchez **Create API Key**. Nom : `zobium`. Touchez **Submit**.
5. **Copiez la clé tout de suite** (elle ne s'affiche qu'une fois) et collez-la dans votre note : c'est `LLM_GROQ_API_KEY`.

À savoir (page officielle *Rate Limits*, plan gratuit) : modèle **openai/gpt-oss-20b** — 10 requêtes/minute, **100 requêtes/jour**, 8 000 tokens/minute, 200 000 tokens/jour. Données : « par défaut, Groq ne conserve pas les données de vos requêtes d'inférence » (page *Your Data*). Limites exactes de votre compte : https://console.groq.com/settings/limits

## Partie 2 — Cloudflare Workers AI (jeton gratuit)

1. Ouvrez **https://dash.cloudflare.com/sign-up**. Entrez e-mail + mot de passe, validez l'e-mail reçu. (Pas de carte demandée pour le plan gratuit.)
2. Connectez-vous. Sur téléphone, touchez le menu **☰**, puis **AI** → **Workers AI**.
3. Touchez **Use REST API** (utiliser l'API REST).
4. Touchez **Create a Workers AI API Token** → **Create API Token** → **Copy API Token**. Collez-le dans la note : c'est `LLM_CLOUDFLARE_API_KEY`.
5. Sur la même page, copiez la ligne **Account ID** (32 caractères). Collez-la dans la note : c'est `LLM_CLOUDFLARE_ACCOUNT_ID`.

À savoir (pages officielles *Pricing* et *Data usage*) : **10 000 « neurons » gratuits par jour** ; au-delà, il faudrait passer à un plan payant — **vous ne le faites pas**, et sans plan payant les appels sont simplement refusés. Environ **600 questions/jour** avec Llama 3.1 8B. « Zero data retention » et **aucun entraînement** sur vos contenus.

## Partie 3 — Railway (coller les 4 variables)

Seul le service **web** en a besoin (le bot n'appelle aucun modèle). **Ne touchez ni aux ressources, ni au plan, ni aux services `bot` et `migrate`.**

1. Ouvrez **https://railway.com** → votre projet → touchez le service **web**.
2. Onglet **Variables**.
3. Pour chaque ligne ci-dessous : **New Variable** → nom → valeur → **Add** :
   - `LLM_ENABLED` → `on`
   - `LLM_GROQ_API_KEY` → (valeur de la note)
   - `LLM_CLOUDFLARE_API_KEY` → (valeur de la note)
   - `LLM_CLOUDFLARE_ACCOUNT_ID` → (valeur de la note)
4. Touchez **Deploy** (bandeau « Apply changes ») et attendez que le déploiement passe au vert.
5. Supprimez la note « clés IA ».

## Partie 4 — Dans le site

1. Connectez-vous en administrateur principal → **Administration → Encyclopédie** (`/admin/encyclopedie`), bloc **IA**.
2. Activez **Cloudflare** puis **Groq** (dans cet ordre : Cloudflare d'abord, Groq en repli).
3. Laissez les **plafonds de dépense à 0 $**, l'envoi des préférences **désactivé**, le mode **Économique**.

Le site ne fait alors **que** de la rédaction à partir de fiches publiques déjà retenues ; il n'envoie jamais de nom, de donnée de clan ni de montant. Tout changement de tarif ou de plafond demande la phrase `AUTORISER LA DEPENSE` : **ne la saisissez pas**.

## Tout couper à tout moment

Railway → service **web** → Variables → `LLM_ENABLED` → mettez `off` (ou supprimez-la) → **Deploy**. Ou, dans le site : **Arrêt général** du bloc IA. Rien n'est facturé dans les deux cas.

## Ensuite : les essais du benchmark n°15 (avec votre accord)

Dites-moi **« J'autorise le benchmark n°15 »**. Je vous ouvrirai alors un **formulaire sécurisé** (c'est lui qui reçoit vos clés : je ne les vois jamais). Les essais n'envoient que 56 questions de jeu **publiques et fictives** (aucun membre, aucun clan), à raison d'environ 60 appels (limite Groq : 100/jour). Résultat : français, références, hallucinations, latence, consommation.

## Liens officiels (pour vérifier)

- Groq : limites https://console.groq.com/docs/rate-limits · modèles https://console.groq.com/docs/models · données https://console.groq.com/docs/your-data · compatibilité OpenAI https://console.groq.com/docs/openai (adresse : `https://api.groq.com/openai/v1`)
- Cloudflare : tarifs https://developers.cloudflare.com/workers-ai/platform/pricing/ · jeton + Account ID https://developers.cloudflare.com/workers-ai/get-started/rest-api/ · compatibilité OpenAI https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/ (adresse : `https://api.cloudflare.com/client/v4/accounts/<ID>/ai/v1`) · données https://developers.cloudflare.com/workers-ai/platform/data-usage/

## Modèles gratuits repérés (17/12/2026)

| Fournisseur | Modèle | Quota gratuit | Questions/jour (≈ 1 500 tokens entrée, 300 sortie) |
| --- | --- | --- | --- |
| Cloudflare | `@cf/meta/llama-3.1-8b-instruct-fp8-fast` | 10 000 neurons/jour | **≈ 600** |
| Cloudflare | `@cf/google/gemma-4-26b-a4b-it` | idem | ≈ 460 |
| Cloudflare | `@cf/openai/gpt-oss-20b` | idem | ≈ 280 |
| Cloudflare | `@cf/mistralai/mistral-small-3.1-24b-instruct` | idem | ≈ 160 |
| Cloudflare | `@cf/openai/gpt-oss-120b` | idem | ≈ 145 |
| Groq | `openai/gpt-oss-20b` | 100 req/jour, 200 000 tokens/jour | **100** |
| Groq | `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` | mêmes limites gratuites | 100 (partagées par organisation) |

Les modèles Groq `llama-3.1-8b-instant` et `llama-3.3-70b-versatile` n'apparaissent pas dans la grille gratuite : **non retenus**. Les estimations « questions/jour » sont un calcul à partir des tarifs en neurons, pas une garantie.
