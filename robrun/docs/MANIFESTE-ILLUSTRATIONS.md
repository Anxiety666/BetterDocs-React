# Manifeste final des illustrations EL ZOBIUM (phase 12.9.3)

Document de référence **unique** : il remplace les chiffres divergents de `docs/ILLUSTRATIONS-A-FOURNIR.md` (supprimé du rôle de référence) et du guide d'outils (§7). Les illustrations sont de **vraies images générées par un modèle d'IA** (outil `tools/imagegen/`, `docs/GUIDE-GENERATION-IMAGES.md`) : jamais de SVG converti, de dessin Python/Canvas ou de dégradé CSS, jamais de capture officielle ROB RUN. Les scènes vectorielles actuelles (`components/ui/scenes.tsx`) restent le repli fonctionnel tant qu'une image n'est pas validée.

## Règles communes (valables pour les 10 univers)
- **Nom exact de l'original** : `assets/illustrations/originaux/<univers>.<ext>` (`.jpg`/`.png` tel que rendu par le modèle, jamais modifié ni écrasé). Provenance (modèle, prompt, graine, date, licence) : `assets/illustrations/imagegen/provenance-<univers>.json` + historique `history.jsonl`. Variantes écartées : `originaux/alternatives/`.
- **Génération** : 1536 × 1024 natif (FLUX.2 Pro) ou 2448 × 1632 (Seedream 5.0 Pro) ; ratio 3:2. **Largeur minimale 1536 px, aucun agrandissement artificiel** ; pas de super-résolution IA.
- **Sorties optimisées** (`node tools/illustrations.mjs`, WebP, sRGB) dans `apps/web/public/scenes/` : large `<nom>.webp` ≤ **120 Ko** (scènes sombres photographiques), téléphone `<nom>-tel.webp` 1200 × 700 ≤ **60 Ko** (valeurs de l'outil ; l'ancien « ≤ 40 Ko compact » est abandonné : un seul bandeau large recadré par CSS pour les en-têtes compacts). Budget total ≤ **500 Ko**.
- **Recadrages** : *bureau* = `background-size: cover` sur le bandeau (ratio ≈ 3,05:1 en-tête immersif, ≈ 2,8:1 compact), sujet dans la zone centrale/droite ; *téléphone* = 1200 × 700 (≈ 1,7:1), sujet dans le tiers bas/centre. Marge de sécurité 12 % par bord. Variante `-tel` **dédiée** seulement si le recadrage centré cache le sujet (sinon dérivée automatiquement par l'outil, à relire).
- **Zone de texte** : moitié gauche (bureau) / tiers haut (téléphone) calme et sombre ; contraste du titre ≥ 4,5:1 vérifié par `tools/imagegen/verify.mjs` (axe-core) sur ordinateur, iPhone SE et Pixel 7.
- **Intégration** : `ScenePhoto` (`components/ui/hero.tsx`) ; une image n'est demandée que si elle figure dans `apps/web/src/lib/scenes-manifest.ts` (généré). `alt=""` (décorative). Aucune image au-dessus de la ligne de flottaison sans `width/height` (CLS 0).

## Tableau par univers
| Univers (`name`) | Original | Emplacement dans le site | Dim. génération | Ratio bureau / tél. | Couleur dominante | Zone de texte | Sujet | Recadrage bureau | Recadrage téléphone | Poids max (large / tél.) | Statut |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| login | `login.jpg` | `/connexion` (fond immersif plein écran) | 1536 × 1024 | plein écran `cover` / `-tel` dédiée | rouge `#e5483a` + ambre | gauche | droite (portail du complexe) | `cover`, centre-droit | dédiée si le sujet sort du cadre | 120 / 60 Ko | **démonstration** |
| home | `home.jpg` | `/tableau-de-bord` (en-tête du QG) | 1536 × 1024 | ≈ 3,05:1 / 1,7:1 | rouge `#e5483a` | gauche | droite (table tactique) | bande horizontale centrée | 1200 × 700 | 120 / 60 Ko | **démonstration** |
| strategy | `strategy.jpg` | `/strategie` (en-tête compact) | 1536 × 1024 | ≈ 2,8:1 / 1,7:1 | orange `#ef7d3c` | gauche | droite (établi d'équipement générique) | bande centrée | 1200 × 700 | 120 / 60 Ko | **démonstration** |
| wiki | `wiki.jpg` | `/encyclopedie` (en-tête immersif) | 1536 × 1024 | ≈ 3,05:1 / 1,7:1 | ambre `#e3a53c` | gauche | droite (carte, relief, boussole) | bande centrée | 1200 × 700 | 120 / 60 Ko | à générer après validation |
| academy | `academy.jpg` | `/academie` | 1536 × 1024 | ≈ 2,8:1 / 1,7:1 | vert `#52c48f` | gauche | droite (escalier, fanion, rayons) | bande centrée | 1200 × 700 | 120 / 60 Ko | à générer |
| live | `live.jpg` | `/renseignements`, `/live` | 1536 × 1024 | ≈ 2,8:1 / 1,7:1 | turquoise `#36c2b4` | gauche | droite (radar, skyline) | bande centrée | 1200 × 700 | 120 / 60 Ko | à générer |
| intel | `intel.jpg` | `/zobium-intelligence` (option) | 1536 × 1024 | ≈ 2,8:1 / — | bleu `#62aee6` | gauche | droite (réseau de nœuds lumineux) | bande centrée | dérivée | 120 / 60 Ko | à générer (option) |
| ops | `ops.jpg` | `/operations` (en-tête compact) | 1536 × 1024 | ≈ 2,8:1 / 1,7:1 | rouge `#e5483a` | gauche | droite (route, convoi) | bande centrée | 1200 × 700 | 120 / 60 Ko | à générer |
| admin | `admin.jpg` | aucune par défaut (en-tête fonctionnel sans décor) | — | — | gris `#9aa6bb` | — | — | — | — | — | **non prévue** (en-tête `functional`) |
| clan | `clan.jpg` | aucune par défaut (finances : rigueur, sans décor) | — | — | violet `#a794ee` | — | — | — | — | — | **non prévue** |

### Écarts résolus
| Point | Guide d'outils | `ILLUSTRATIONS-A-FOURNIR.md` | Décision |
| --- | --- | --- | --- |
| Dimension large | 2560 px | 2560 × 840 | Génération 1536 × 1024 ; sortie WebP large redimensionnée à 2560 de large seulement si l'original le permet sans flou excessif (PSNR ≥ 32 dB), sinon à la largeur native. |
| Variante téléphone | 1200 × 700 ≤ 60 Ko | idem, facultative | Dérivée automatiquement ; **dédiée uniquement** si le recadrage cache le sujet (relu à la validation). |
| Bandeau compact 1280 × 460 ≤ 40 Ko | absent | présent | Abandonné : le bandeau large est recadré en CSS (un seul fichier par univers). |
| Noms | home, login, wiki, academy, strategy, live, intel, ops, admin, clan | home, wiki, academy, strategy, live, ops, intel | Les 10 noms de l'outil sont conservés ; `login` pris en charge ; `admin` et `clan` sans illustration. |

## Prompts (démonstration)
Source de vérité : `tools/imagegen/prompts.json` (style commun + sujet par scène). Les sujets de `wiki`, `academy`, `live`, `intel`, `ops` seront ajoutés à ce fichier au moment de leur génération. Aucun nom de membre, aucune donnée du clan, aucun texte, logo ni équipement précis du jeu dans les prompts.

## Modèles retenus (phase 12.9.3, budget payant plafonné)

- Extérieurs / intérieurs d'ambiance (connexion, QG, encyclopédie, académie, live) : **FLUX.2 Pro** (≈ 0,034 pollen l'image, meilleur photoréalisme et meilleur rapport qualité/prix).
- Scènes d'objets que la modération de FLUX refuse (STRATEGY : atelier d'équipement) : **Seedream 5.0 Pro** (≈ 0,09 pollen, 2448 × 1632).
- GPT Image 2 / 2.5 : écartés pour cet univers (dérive vers des pagodes asiatiques). Nano Banana Pro : indisponible (erreur 400 en amont, non facturée).
- Le prompt de style interdit enseignes, affiches et inscriptions lisibles, ainsi que l'architecture asiatique ou fantastique. Les chemins `/scenes/*` sont publics (page de connexion).
- Rapport complet : `docs/RAPPORT-ILLUSTRATIONS-12-9-3.md`.
