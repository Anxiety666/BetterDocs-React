# Étude — génération d'images par un vrai modèle d'IA (phase 12.9.3)

Exigence : de vraies images raster produites par un modèle spécialisé. Aucune alternative vectorielle, Canvas, Python ou dégradé CSS.
Date de l'étude : décembre 2026. Les sources web citées sont des résumés de recherche : **vérifier chaque page officielle avant de s'engager** (offres et modèles changent vite).

## 1. Ce que permet l'environnement cloud actuel (constaté)

| Élément | Constat |
| --- | --- |
| Matériel | 4 cœurs, 15 Go de RAM, **aucun GPU**, 41 Go de disque libre. SDXL/FLUX en CPU : plusieurs dizaines de minutes par image, mémoire limite, et poids introuvables (voir ci-dessous). |
| Réseau | Liste blanche : `*.googleapis.com`, `*.amazonaws.com`, registres npm/PyPI/Docker, GitHub… **Non autorisés** : huggingface.co, Pollinations, Replicate, OpenAI, fal.ai, etc. Je n'ai pas sondé ni contourné ces hôtes. |
| API Google (hôte déjà autorisé) | `generativelanguage.googleapis.com` est joignable, mais la génération d'images Gemini/Imagen n'est **pas incluse dans le niveau gratuit** (sources : [forum Google AI](https://discuss.ai.google.dev/t/free-tier-api-image-generation/177423), [page tarifs](https://ai.google.dev/gemini-api/docs/pricing)) : facturation requise, donc **pas sans votre accord**. |
| Connecteurs/plugins du catalogue | « Hugging Face » (connecteur : recherche de modèles/Spaces, pas de génération directe, hôte bloqué), plugins « image-generation » (guide de prompts seulement), plugins de crédits tiers (ManyMotions, Abracadabrax : comptes et crédits payants, avis communautaires non vérifiés). Aucun n'est un générateur gratuit prêt à l'emploi. |

Conclusion cloud : **impossible aujourd'hui sans une autorisation réseau ou une clé de votre part.**

## 2. Les cinq pistes demandées

### A. Autorisation réseau ciblée pour un service distant (Pollinations, Hugging Face, autre)
- **Prérequis** : vous ajoutez les hôtes exacts à la liste d'hôtes de l'environnement (Paramètres de l'environnement → réseau ; je peux le proposer avec `update_environment`, vous approuvez l'invite). Aucun joker.
- **Pollinations** (modèles dont FLUX) : d'après les sources, l'ancien point d'entrée `image.pollinations.ai` fonctionnerait sans clé, avec limitation (~1 requête / 15 s) et filigrane possible ; le nouveau `gen.pollinations.ai` demande une clé gratuite créée sur `enter.pollinations.ai`. Hôtes à autoriser : `image.pollinations.ai` et/ou `gen.pollinations.ai` (+ `enter.pollinations.ai` pour la clé, côté votre navigateur uniquement). **Coût** : gratuit annoncé ; qualité variable, conditions d'usage à relire (usage commercial, filigrane). Les prompts partent chez eux : ils ne contiendront aucune donnée privée.
- **Hugging Face Inference Providers** : les comptes gratuits reçoivent un crédit mensuel très faible (≈ 0,10 $ annoncé, soit peu d'images ; « ne peut pas payer au-delà »), PRO ≈ 2 $. FLUX.1-schnell (Apache-2.0) est le modèle d'exemple, mais un message de forum signale son retrait de `hf-inference` (non confirmé officiellement) ; il faudrait passer par un fournisseur tiers du routage. Hôtes à autoriser : `huggingface.co`, `router.huggingface.co` (+ éventuellement l'hôte du fournisseur). Jeton d'accès via `request_credential` (jamais dans le chat). **Coût** : 0 $ dans le crédit gratuit ; au-delà, rien sans votre accord.
- **Restrictions** : quota faible, qualité « AAA photoréaliste » non garantie avec les modèles rapides (schnell), résolutions modestes (≈ 1 Mpx) ; amélioration possible par plusieurs essais + montée en échelle locale (Sharp) mais pas de super-résolution IA.
- **Procédure** : (1) vous choisissez le service ; (2) j'envoie la demande d'autorisation réseau (hôtes exacts) ; (3) si clé : `request_credential` (formulaire sécurisé, je ne vois jamais la valeur) ; (4) test sur UNE image ; (5) génération des 3 démonstrations.

### B. ComfyUI sur votre PC Windows avec votre carte graphique (recommandé pour la qualité)
- **Prérequis** : GPU NVIDIA ≥ 8 Go de VRAM (12–16 Go recommandé pour FLUX ; SDXL tourne dès 8 Go), ~30–40 Go de disque, ComfyUI (version portable Windows ou ComfyUI Desktop), un modèle téléchargé par vous depuis Hugging Face/Civitai : FLUX.1-schnell (Apache-2.0, usage commercial permis), FLUX.1-dev (licence non commerciale : **à éviter pour le site**), SDXL (licence OpenRAIL++, usage commercial permis sous conditions). Vérifier la licence exacte du modèle choisi.
- **Coût** : 0 (électricité). Aucun envoi de donnée à l'extérieur. Pas de quota, retouches/régénérations illimitées, résolution élevée + upscalers locaux (ex. 4x) possibles.
- **Restrictions** : ma machine cloud ne peut pas piloter votre PC. Deux montages possibles :
  1. **Sur votre PC, avec Claude Code installé localement** : un serveur MCP ComfyUI (officiel [Comfy-Org/comfy-mcp](https://github.com/Comfy-Org/comfy-mcp), [doc locale](https://docs.comfy.org/agent-tools/local) ; ou projets communautaires comme [comfyui-mcp](https://github.com/artokun/comfyui-mcp)) est branché à Claude Code par `claude mcp add` ; Claude Code local génère, enregistre dans `robrun/assets/illustrations/originaux/`, puis commit/push sur la branche. **À auditer** avant installation (provenance, dépendances, tâches exécutées) ; préférer l'officiel.
  2. **Sans MCP** : vous lancez ComfyUI, je vous fournis les prompts, le workflow et les dimensions exactes ; vous déposez les PNG générés dans `assets/illustrations/originaux/` (ou me les envoyez) ; j'optimise (Sharp), intègre et vérifie (Playwright). Zéro risque, légèrement plus manuel.
  Une session cloud peut aussi se rattacher à votre ordinateur via Remote Control (`request_computer_folder`) : aucun dossier n'est exposé actuellement (`list_computer_folders` renvoie une liste vide). Pour l'activer : application Claude de bureau → Paramètres → Claude Code → Remote Control, choisir un dossier (pas le dossier personnel) ; ComfyUI pourrait alors être appelé depuis ce dossier — **non vérifié**, dépend de la version de l'application.
- **Procédure détaillée (montage 2, la plus sûre)** : installer ComfyUI portable → télécharger FLUX.1-schnell (fp8 pour 12 Go) → charger le workflow texte→image → 1536×1024 (puis variantes) → enregistrer en PNG → copier dans `originaux/` avec le nom du manifeste → me prévenir.

### C. Serveur MCP de génération d'images connecté à une instance locale de Claude Code
- C'est le montage B.1 (ComfyUI) ou un MCP vers un fournisseur distant (Replicate, fal.ai, Stability, OpenAI Images) avec **votre** clé stockée sur **votre** machine.
- **Prérequis** : Claude Code installé sur votre PC, Node/Python selon le serveur, clé API éventuelle (stockée dans vos variables d'environnement locales, jamais dans le dépôt).
- **Coûts** : ComfyUI local 0 ; fournisseurs distants payants à l'usage (de l'ordre de quelques centimes par image, tarifs à vérifier, aucun achat sans vous).
- **Restrictions** : un serveur MCP exécute du code sur votre PC : n'installer que des paquets au dépôt public, étoilé, relu ; fixer la version ; limiter ses accès.
- **Procédure** : `claude mcp add comfyui -- <commande du serveur retenu>` (commande exacte selon le README épinglé), puis `/mcp` pour vérifier, puis une image de test.

### D. Fournisseur distant avec crédits gratuits
- Pistes : Hugging Face (crédit mensuel faible, voir A), Pollinations (gratuit avec clé), Google AI Studio/Vertex (crédits d'essai possibles pour les nouveaux comptes Cloud, **à vérifier**, carte bancaire en général demandée), fournisseurs d'inférence (fal.ai, Replicate, Together, Stability) : crédits d'essai variables, souvent liés à une carte.
- **Restriction majeure** : tout fournisseur doit être autorisé côté réseau (hôte exact) et sa clé saisie via le formulaire sécurisé. **Je ne crée aucun compte ni ne saisis de carte.**
- **Procédure** : vous choisissez un fournisseur et vérifiez ses crédits ; hôte autorisé ; clé via `request_credential` ; un essai ; je m'arrête au plafond gratuit.

### E. API externe avec une clé que vous fournissez de façon sécurisée
- **Canal sûr** : `request_credential` (formulaire, valeur jamais visible dans le chat ni dans le dépôt, injectée par le proxy vers l'hôte désigné seulement).
- **Google (Imagen / Gemini image)** : l'hôte est déjà autorisé ; il faut un projet avec facturation activée (≈ 0,03 à 0,13 $ par image selon le modèle, sources non officielles) → **je ne l'utiliserai que si vous activez la facturation et fixez un plafond**. Qualité élevée, bon rendu cinématographique et texte lisible.
- **OpenAI Images, Replicate, fal.ai, Stability** : hôtes à autoriser un à un ; payant (crédit prépayé).
- **Procédure** : vous créez la clé chez le fournisseur, fixez un plafond de dépense, me l'indiquez par le formulaire ; j'applique un garde-fou de budget (nombre d'images maximal annoncé d'avance).

## 3. Recommandation

1. **Meilleure qualité, gratuit, sans fuite de données : B (ComfyUI + FLUX.1-schnell/SDXL sur votre GPU)**, montage 2 (vous générez avec mes prompts, je traite) ou montage B.1 (MCP sur Claude Code local).
2. **Test rapide depuis le cloud sans dépense : A** avec Pollinations (hôte `image.pollinations.ai` ou clé gratuite), qualité à juger sur les 3 images de démonstration.
3. Google/OpenAI uniquement si vous acceptez un petit budget plafonné.

Pour avancer, il me faut votre choix parmi : (1) autoriser un ou des hôtes précis (lesquels) ; (2) ComfyUI local (quel GPU/VRAM ?) et montage souhaité ; (3) clé via formulaire (quel fournisseur, quel plafond).

## 4. Garde-fous communs (inchangés)
- Aucune image vectorielle/Canvas/Python/CSS ne remplace une image générée ; si rien n'est accessible, la demande reste « bloquée ».
- Aucune donnée privée dans les prompts ; aucune dépense, souscription ou création de compte sans accord ; aucun contournement du réseau.
- Originaux conservés (`assets/illustrations/originaux/`) avec prompt, modèle, version, paramètres, graine, licence et date ; les images ne sont **jamais** présentées comme des captures officielles ROB RUN, et aucun aspect d'équipement non documenté n'est inventé.
- Première démonstration (3 images : connexion, QG d'accueil, atelier d'équipement STRATEGY) à valider avant toute généralisation ; prompts prêts dans le manifeste.

## 5. Complément — abonnement Google AI Pro de l'utilisateur (étude)

Constats (sources web, à confirmer sur les pages officielles) :
- **Application Gemini (gemini.google.com)** : l'abonnement AI Pro donne des quotas quotidiens de génération d'images Nano Banana (chiffres variables selon les sources : ~100/jour pour Pro ; limites changeantes, voir la [page d'aide Google](https://support.google.com/gemini/answer/16275805)). C'est une **interface web utilisateur** : la génération s'y fait par vous, dans votre navigateur.
- **API Gemini (clé)** : facturée **séparément** de l'abonnement ([plans Google AI](https://ai.google.dev/gemini-api/docs/google-ai-plans)). Un abonnement Pro ne donne pas de quota d'API image (erreurs 429 « limit 0 » rapportées : [forum](https://discuss.ai.google.dev/t/pro-subscription-gemini-advanced-vs-api-quota-0-resource-exhausted/113011)). AI Pro inclut en revanche des **crédits Google Cloud mensuels** (~10 $/mois d'après Google, à vérifier) utilisables sur l'API, mais l'utilisation de l'API avec facturation Cloud exige l'activation de la facturation et un prépaiement minimal (~5 $) : **action financière réservée à l'utilisateur**.
- **Gemini CLI** : se connecte avec « Se connecter avec Google » (OAuth officiel, navigateur). L'extension [nanobanana](https://github.com/gemini-cli-extensions/nanobanana) génère/édite des images mais lit une **clé API** (`NANOBANANA_API_KEY`/`GEMINI_API_KEY`), pas l'OAuth du compte → même facturation API que ci-dessus. Aucun MCP officiel n'utilise le quota de l'application Gemini.
- **Utiliser le compte via cookies/mots de passe/automatisation de l'interface web** : exclu (contraire aux conditions de Google et à vos consignes).

Voies réalistes :
1. **Clé API Google AI Studio avec facturation que VOUS activez** (plafond de dépense + crédits AI Pro) : clé saisie via `request_credential` pour `generativelanguage.googleapis.com` (déjà autorisé). Je génère en autonome avec Nano Banana / Imagen, avec un plafond d'images annoncé d'avance.
2. **Génération manuelle dans l'application Gemini** (quota d'abonnement, sans frais API) : je fournis les prompts et dimensions, vous déposez les images dans `assets/illustrations/originaux/` ; je retouche, optimise et intègre. Pas d'autonomie, mais aucun coût supplémentaire.
3. Repli : Pollinations (limité à 1 image / 45 s par réseau partagé : plusieurs refus constatés) ou ComfyUI local.

## 6. Décision du 15/12 : Pollinations gratuit abandonné, étude Hugging Face et Pollinations payant

**Pollinations gratuit** : désactivé dans `tools/imagegen/imagegen.config.json` (`disabled: true`) ; plus aucune tentative automatique. Motif : `402 FREE_LIMIT` systématique (quota « 1 image / 45 s / réseau » partagé), alors que la clé est valide.

### Hugging Face (vérifié sur la documentation officielle)
- **Inference Providers (API `router.huggingface.co`) : PAS gratuit.** Page officielle de tarification : comptes gratuits = « Monthly Credits : None », usage uniquement en achetant des crédits ; PRO = 2,00 $ de crédits/mois. Coût identique au fournisseur, sans marge.
- **Voie gratuite réelle : les Spaces ZeroGPU** (clients Gradio). Quota GPU quotidien officiel : 2 min sans compte, **5 min compte gratuit**, 40 min PRO. Un FLUX.1-schnell prend quelques secondes de GPU par image : de l'ordre de plusieurs dizaines d'images/jour, sans garantie (file d'attente, Space pouvant disparaître).
- Modèles populaires : FLUX.1-schnell (Apache-2.0, usage commercial OK), FLUX.1-dev (licence NON commerciale : à éviter pour le site), Z-Image-Turbo, Qwen-Image, Stable Diffusion 3.5 Large, Krea-2-Turbo.
- **Non vérifié** : aucune génération réelle (pas de jeton ; chaque Space a son propre hôte `*.hf.space`, à autoriser un par un, les jokers étant refusés).
- Connexion : créer un jeton fin (lecture) sur huggingface.co → Settings → Access Tokens, l'ajouter aux secrets réseau de l'environnement pour `huggingface.co` et pour l'hôte du Space retenu (en-tête `Authorization`). Jamais dans le chat ni le dépôt.

### Pollinations payant (code du tableau de bord officiel + API)
- 1 pollen = 1 dollar américain (documentation de l'API). Recharge de **5 $ minimum à 100 $** (Stripe, frais de service et taxes inclus au paiement ; conversion en euros au taux de la carte, non vérifiée).
- **Recharge automatique : option désactivée tant qu'elle n'est pas activée** (« Auto top-up », 5 $ ou plus).
- **Plafond strict** : clé secrète avec `pollenBudget` (budget restant, estimation vérifiée avant chaque requête ; la facturation finale peut le dépasser légèrement) ; garde locale de l'outil en plus.
- Prix par image (pollen) : flux.2-pro 0,011 ; seedream-5.0-flash 0,019 ; nano-banana-2.1 (via chigwell) 0,032 ; flux.1.1-pro 0,03 ; seedream-5.0-pro 0,035 ; flux-3-image 0,051 ; gpt-image-2 (chigwell) 0,05 ; gpt-image-2.6 0,055 ; gpt-image-2.5 0,065 ; gemini-3-pro-image (Nano Banana Pro, chigwell) 0,05.
- Images par 1 $ / 5 $ / 10 $ (avant frais et taxes) : à 0,03 → 33 / 166 / 333 ; à 0,05 → 20 / 100 / 200 ; à 0,065 → 15 / 76 / 153.
