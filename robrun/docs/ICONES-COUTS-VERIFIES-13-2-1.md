# Bibliothèque d'icônes — résolutions et coûts vérifiés (phase 13.2.1)

Consultation le **17 décembre 2026**. **Aucune génération lancée, aucune dépense** (lecture de pages et d'un catalogue public). La bibliothèque des **158 icônes raster personnalisées** (`tools/imagegen/icons-catalogue.json`, 22 catégories) reste à générer après autorisation.

## 1. Ce qui a été vérifié, et où

| Fait | Source | Statut |
| --- | --- | --- |
| FLUX.2 [pro] produit **jusqu'à 4 MP** (≈ 2000×2000) | docs.bfl.ai/flux_2/flux2_overview (« up to 4MP output », page modifiée le 09/12/2026) | **documenté par l'éditeur** |
| Tarification Pollinations de `black-forest-labs/flux.2-pro` : **par mégapixel** (0,01125 pollen / mégapixel en entrée et en sortie) **+ 0,01125 pollen « initial output megapixel premium »** par génération | `gen.pollinations.ai/image/models` (catalogue public, `pricing_units: megapixel`) | **documenté** |
| `bytedance/seedream-5.0-pro` : forfait 0,035 pollen par image, « image 2K » | même catalogue | **documenté** |
| `openai/gpt-image-2.5-flare|sunburst` : facturés au jeton d'image (0,0225 pollen / million de jetons de sortie…) | même catalogue | documenté, coût par image **non calculable sans mesure** |
| Limite de taille imposée par Pollinations en plus de celle de BFL | — | **non vérifié** (la page ne la publie pas) |

## 2. Correction d'une hypothèse antérieure

`docs/FEUILLE-DE-ROUTE.md` supposait que le coût d'une image ne dépend pas du nombre d'icônes qu'elle contient et que des planches 3×3 à 3072 px donneraient 1 020 px par icône. **C'est faux pour flux.2-pro** : (1) le prix croît avec les mégapixels ; (2) l'éditeur plafonne à ≈ 4 MP, donc 3072×3072 (9,4 MP) n'est **pas** possible.

Seule mesure réelle disponible (atelier, 1 image 1024×1024 = 1,05 MP) : **0,03375 pollen**. Elle correspond à la formule « mégapixels arrondis à l'entier supérieur × 0,01125 + 0,01125 » (2 × 0,01125 + 0,01125). **C'est une hypothèse cohérente avec une seule mesure**, pas un fait : à confirmer par une génération d'essai autorisée.

## 3. Scénarios pour 158 icônes (flux.2-pro)

Deux hypothèses de calcul : « proportionnel » (0,01125 × MP exacts + 0,01125) et « arrondi » (MP arrondis à l'entier supérieur, cohérent avec la mesure).

| Disposition | Images | Pixels par icône | Pollen (proportionnel) | Pollen (arrondi) |
| --- | --- | --- | --- | --- |
| 1 icône par image, 1024×1024 | 158 | 1 024 | **3,64** | **5,33** |
| Planches 2×2, 2000×2000 | 40 | 1 000 | 2,25 | 2,25 |
| Planches 3×3, 2000×2000 | 18 | ≈ 666 | 1,01 | 1,01 |
| Planches 3×3, 3072×3072 | 18 | 1 024 | 2,11 | 2,23 — **impossible (> 4 MP)** |

**Recommandation** : planches **2×2 de 2000×2000** (≈ 1 000 px par icône, assez pour le catalogue : originaux 1024 px, WebP jusqu'à 512 px) — **≈ 2,25 pollen** — après **une** planche d'essai (≈ 0,056) pour valider cohérence, détourage et lisibilité à 32 px. **Le reliquat autorisé (≈ 0,40 pollen) ne suffit pas** : une nouvelle autorisation est nécessaire. Les droits d'usage commerciaux des sorties restent **non confirmés** (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`) : site privé uniquement.

## 4. Points d'intégration préparés (sans image)

- `apps/web/src/lib/game-icons.ts` + `game-icons.manifest.json` : liste des identifiants **réellement disponibles** (vide aujourd'hui), tailles WebP du catalogue (32 → 512), choix de la plus petite taille suffisante.
- `apps/web/src/components/ui/game-icon.tsx` (`GameIcon`) : ne rend **rien** tant que l'icône n'est pas au manifeste (aucune image cassée, aucune requête). Déjà utilisé par les puces de sources du chat (`KIND_ICON`).
- À brancher ensuite, au même endroit : cartes d'équipement du chat, accomplissements de l'Académie, menu, classements, embeds Discord (versions 128/256 px).
- Procédure d'ajout : générer (autorisé) → relire → détourer (`tools/imagegen/icons-cutout.py`) → exporter les 7 tailles → ajouter l'identifiant au manifeste + provenance (`PROVENANCE.json`).
