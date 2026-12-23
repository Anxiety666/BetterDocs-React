# Audit des SVG décoratifs et plan de remplacement raster (phase 13.7)

Relevé du 23/12/2026 (12 fichiers contiennent `<svg`). Règle : un SVG reste SVG quand il **sert** (icône d'interface, graphique de données, logo) ; il devient raster quand il **illustre** (scène, silhouette d'objet, médaille) et que la qualité attendue est celle d'un rendu détaillé.

| Fichier | Rôle | Verdict | Remplacement prévu (catalogue 13.7) |
|---|---|---|---|
| `components/ui/scenes.tsx` (487 lignes, une scène par univers) | ambiance des en-têtes | **Remplacer** : déjà doublé par des photos `public/scenes/*.webp` ; le SVG ne reste que de repli sans image | Aucune génération : les 24 scènes de 13.6.1 existent. Action : n'afficher le vectoriel que si la photo manque (déjà le cas) ; supprimer le code mort après vérification (Knip) |
| `components/ui/hero.tsx` (3 SVG) | motifs d'en-tête | Garder (trame discrète sous la photo, jamais superposée à une photo) | — |
| `components/ui/glyphs.tsx` (271 lignes, 17 familles d'armes + autres) | silhouettes génériques des 495 objets (repli) | **Garder en repli**, étiquetées « illustration générique » ; une image raster inventée serait une fausse image du jeu | Aucun raster : les vraies images attendent l'autorisation écrite |
| `components/ui/emblems.tsx` (9 emblèmes de famille de contenu) | catégories de l'encyclopédie | **Remplacer** | 13 cartes de catégorie (groupe `encyclopedie`) |
| `components/progression/trophy-art.tsx` | médailles vectorielles provisoires | **Remplacer** (déjà prévu : le manifeste raster prend le dessus) | groupes `trophees` (12) et `niveaux` (25) |
| `components/intel-center.tsx` | pictogrammes d'état | Garder (icônes d'interface) | — |
| `components/command/command-prep.tsx` | jauge de préparation | Garder (graphique de données) | — |
| `components/strategy/strategy-hub.tsx` | graphique | Garder (données) | — |
| `app/connexion/page.tsx` | pictogramme | Garder | — |
| `components/logo.tsx` | logo provisoire | **Ne pas toucher** (identité non finalisée) | — |
| `components/icons.tsx` (46 usages) | icônes d'interface au trait | Garder (cohérence, accessibilité, thème) | — |
| `components/treasury-charts.tsx` | graphiques financiers | Garder (données) | — |

## Bilan
- **À remplacer par du raster** : `emblems.tsx` (catégories), `trophy-art.tsx` (médailles), et le **code vectoriel redondant** de `scenes.tsx`.
- **À conserver** : tout ce qui est donnée, interface, logo ou repli honnête des objets du jeu.
- Aucune suppression n'est faite avant que les remplaçants raster soient générés, relus et intégrés.
