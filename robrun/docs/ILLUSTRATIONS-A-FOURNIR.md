> **Remplacé** par `docs/MANIFESTE-ILLUSTRATIONS.md` (manifeste final des 10 univers) et `docs/GUIDE-GENERATION-IMAGES.md`. Conservé pour mémoire.

# Illustrations à fournir pour enrichir l'immersion (EL ZOBIUM)

État actuel : chaque univers a une **scène vectorielle originale** (`apps/web/src/components/ui/scenes.tsx`, 0 octet réseau).
Elle fonctionne sans aucun fichier. Les visuels ci-dessous sont **facultatifs** : ils remplaceraient ou complèteraient ces scènes.
Je ne les intègre qu'à votre demande ; aucune refonte n'est engagée.

## Règles qui s'appliquent à tout fichier fourni

- **Droits** : image originale, ou dont vous détenez/obtenez le droit d'usage sur un site privé de clan. Une capture d'écran du jeu ROB RUN ne doit pas être présentée comme une illustration du site : si vous en fournissez une, indiquez sa source, elle sera légendée « capture du jeu » et non « illustration EL ZOBIUM ». Pas de logo de tiers.
- **Format** : **WebP** (repli AVIF accepté), sRGB, sans texte incrusté (le texte reste en HTML : lisible, traduisible, accessible). Pas de GIF animé, pas de vidéo.
- **Poids** : ≤ 80 Ko par bandeau large, ≤ 40 Ko par bandeau compact (qualité WebP 70–78). Budget total conseillé ≤ 500 Ko pour tout le site.
- **Fond** : sombre (le site est en thème sombre, fond ≈ `#0d0d10`) ; les bords gauche/droite/bas doivent se fondre dans le noir (le site applique un dégradé de masque, mais un bord déjà sombre rend mieux). Évitez le blanc pur et les aplats clairs : le texte blanc est posé par-dessus.
- **Zone calme** : laisser la **moitié gauche** (ordinateur) ou le **tiers haut** (téléphone) peu chargée, car le titre et les boutons s'y superposent (contraste ≥ 4,5:1 à vérifier après intégration).
- **Teinte** : une couleur dominante par univers, déjà utilisée par l'interface (voir tableau) ; le reste en niveaux de gris teintés.
- **Accessibilité** : image décorative (`alt=""`), jamais porteuse d'information.

## Emplacements et dimensions

Toutes les tailles sont en pixels ; fournir la version **@2x** (le site réduit), nommée comme indiqué. Dossier d'arrivée prévu : `apps/web/public/scenes/` (servi en `/scenes/<nom>.webp`, autorisé par la CSP `img-src 'self'`). Il n'existe pas encore : je le créerai à l'intégration.

| Univers | Fichier | Bandeau large (en-tête immersif, ordinateur) | Bandeau compact (en-tête sobre, ≥ 1024 px) | Version téléphone (en-tête, option) | Ambiance suggérée | Teinte |
| --- | --- | --- | --- | --- | --- | --- |
| Accueil / QG | `home.webp` | 2560 × 840 (affiché ≈ 1280 × 420) | — | 1200 × 700 | skyline nocturne, lune, lumières de ville | rouge `#e5483a` |
| Encyclopédie | `wiki.webp` | 2560 × 840 | 1280 × 460 | 1200 × 700 | carte, relief, itinéraire, boussole | ambre `#e3a53c` |
| ZOBIUM ACADEMY | `academy.webp` | 2560 × 840 | 1280 × 460 | 1200 × 700 | escalier, drapeau, progression, rayons | vert `#52c48f` |
| ZOBIUM STRATEGY | `strategy.webp` | 2560 × 840 | 1280 × 460 | 1200 × 700 | plan, tracé en pointillé, viseur | orange `#ef7d3c` |
| ZOBIUM LIVE | `live.webp` | 2560 × 840 | 1280 × 460 | 1200 × 700 | radar, skyline, ligne de pouls | turquoise `#36c2b4` |
| Opérations | `ops.webp` | 2560 × 840 | 1280 × 460 | 1200 × 700 | route, convoi, silhouette urbaine | rouge `#e5483a` (comme l'accueil) |
| INTELLIGENCE (option) | `intel.webp` | — | 1280 × 460 | — | réseau de nœuds | bleu `#62aee6` |

Ratios : large **≈ 3,05:1** (2560 × 840), compact **≈ 2,8:1** (1280 × 460), téléphone **≈ 1,7:1** (1200 × 700). Le sujet important doit rester dans la zone centrale (marge de sécurité de 12 % sur chaque bord, car l'image est recadrée en `cover`).

### Emblèmes de rôles ou de parcours (option)
5 parcours Académie (Recrue, Combattant, Vétéran, Expert, Commandement) : **SVG** de préférence (optimisé, ≤ 4 Ko, une seule couleur `currentColor`, viewBox carré 64 × 64) ; à défaut WebP 256 × 256 fond transparent ≤ 15 Ko.

### Illustration de fiche (option, à discuter)
Vignette d'arme/véhicule/lieu : **uniquement** si vous détenez les droits ; 640 × 400 WebP ≤ 40 Ko, un fichier par fiche, nommé par slug (`/fiches/<slug>.webp`). Sans fournir tout le catalogue : l'interface garde les silhouettes originales pour les fiches sans image.

## Ce que j'intégrerai à réception (sans refonte)

1. Dépôt des fichiers dans `apps/web/public/scenes/` ; l'image **remplace ou se superpose** à la scène vectorielle correspondante (le SVG reste en repli tant que l'image charge, donc pas de saut de mise en page).
2. Chargement paresseux hors de la première vue ; `width`/`height` explicites (CLS = 0) ; une seule image au-dessus de la ligne de flottaison par page.
3. Légende discrète si l'image est une capture du jeu ; mention « Illustration originale » sinon.
4. Contrôle du contraste du titre, du poids total et des captures (ordinateur, iPhone SE, Pixel 7), build, tests, CI.

Si vous préférez que je génère de nouvelles scènes vectorielles plus détaillées plutôt que d'attendre des fichiers, dites-le : c'est possible sans coût ni dépendance, mais avec un rendu graphique, pas photographique.
