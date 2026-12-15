# Outil de génération d'illustrations EL ZOBIUM (développement uniquement)

Emplacement : `tools/imagegen/` (hors workspaces, hors images Docker, jamais importé par le site ni le bot). Données : `assets/illustrations/imagegen/` (`queue.json`, `history.jsonl`, sans secret) ; images : `assets/illustrations/originaux/` (retenues) et `originaux/alternatives/` (toutes les générations + provenance `.json`).

## Principes
- **Vrais modèles d'image uniquement.** Jamais de SVG converti, de dessin Python/Canvas ni de dégradé CSS comme illustration.
- **Aucune dépense automatique.** Les fournisseurs payants (`gemini`) exigent `--confirm-paid` ; une réponse « crédits épuisés » (402 hors limite de débit) arrête tout.
- **Quotas respectés, jamais contournés.** Intervalle minimal par fournisseur (`imagegen.config.json`), limite de débit → attente croissante, 3 refus consécutifs → fournisseur en pause 20 min ; clé absente/invalide (401) → pause 6 h. Nombre maximal de tentatives : 4. Aucune boucle infinie.
- **File persistante** (`queue.json`, écriture atomique) : reprise après interruption avec `run`.
- **Aucun envoi de donnée privée** : les prompts ne décrivent que des scènes d'ambiance. Jamais de nom de membre, de capture privée ni de donnée du clan.
- Les images ne sont **jamais présentées comme des captures officielles ROB RUN** ; aucun aspect d'équipement non documenté n'est inventé (équipement générique).

## Clés (jamais dans le dépôt ni dans le chat)
- **Pollinations** (gratuit, clé requise : `gen.pollinations.ai` répond 401 sans clé) : créer la clé sur `enter.pollinations.ai`, puis l'ajouter dans les réglages de l'environnement cloud (menu de l'environnement → Modifier → *Network secrets*, hôte `gen.pollinations.ai`, en-tête `Authorization`, préfixe `Bearer`). Une nouvelle session la prend en compte ; le proxy l'injecte, l'outil ne la lit pas. Variante : variable `POLLINATIONS_API_KEY`.
- **Hugging Face** : `HF_TOKEN` + hôte `router.huggingface.co` à autoriser (crédit gratuit mensuel faible).
- **ComfyUI** local : `COMFYUI_URL` (poste avec GPU) ; adaptateur à compléter selon le workflow retenu.
- **Gemini/Imagen** (payant) : `GEMINI_API_KEY` en secret réseau de `generativelanguage.googleapis.com` ; facturation activée par l'utilisateur seulement.

## Commandes (depuis `robrun/tools`)
```bash
node imagegen/cli.mjs models [--provider=pollinations]   # modèles disponibles (vidéo/audio filtrés)
node imagegen/cli.mjs add --scene=login [--provider=… --model=… --seed=… --count=3]
node imagegen/cli.mjs run [--max=3] [--confirm-paid]     # génère, contrôle (dimensions, ratio, poids, contraste, luminosité)
node imagegen/cli.mjs status | history
node imagegen/cli.mjs retry --job=j001 --note="trop clair"   # régénération (nouvelle graine), l'ancienne reste conservée
node imagegen/cli.mjs pick --job=j001 [--replace]        # retient l'image : copie dans originaux/ (l'ancienne est archivée)
node illustrations.mjs                                   # optimisation Sharp (WebP, variantes téléphone) + manifeste scenes-manifest.ts
node imagegen/verify.mjs [--scenes=login,home,strategy]  # Playwright : image servie (200), contraste axe, défilement horizontal, captures
```
Le **jugement artistique** (cohérence avec la direction EL ZOBIUM, absence de texte parasite, de mains/objets aberrants, zone calme pour le texte) se fait en regardant l'image (outil de lecture d'image) ; les contrôles automatiques ne le remplacent pas. Une image rejetée ou jugée insatisfaisante → `retry`.

## Intégration
`ScenePhoto` (`components/ui/hero.tsx`) ne demande une image que si elle figure dans `apps/web/src/lib/scenes-manifest.ts` (généré par `tools/illustrations.mjs`) : aucune ressource 404 tant qu'une illustration n'existe pas. Noms : `login`, `home`, `wiki`, `academy`, `strategy`, `live`, `intel`, `ops`, `admin`, `clan` (variante `-tel`).
