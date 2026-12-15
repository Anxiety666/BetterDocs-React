# Revue d'usage des outils de design (phase 12.9.3)

Ce qui a **réellement** été utilisé, sur quoi, et ce que cela a changé. Les trois écrans critiqués : Connexion, Quartier général, ZOBIUM STRATEGY (captures `tools/reports/imagegen/` après, `tools/reports/imagegen-avant/` avant).

## Design Critique (skill `design:design-critique`, appliqué aux captures)

**Impression d'ensemble** : l'illustration apporte enfin de la matière au monde EL ZOBIUM ; la connexion est la plus réussie (portail à droite, ciel calme à gauche). Le risque principal est l'inverse du manque d'image : le voile de lisibilité en cache trop sur certains écrans.

| Constat | Gravité | Recommandation |
| --- | --- | --- |
| Accueil sur téléphone : l'image du QG est quasiment invisible (voile + carte « Prochaine opération » qui recouvre l'en-tête) | 🟡 Modérée | Alléger le voile sur téléphone (≤ 0,45) ou assombrir l'image à la source ; décider avec l'avis artistique externe |
| STRATEGY ordinateur : le sujet (établi) est bien lisible à droite, le sous-titre passe sur la zone des outils en fin de ligne | 🟡 Modérée | Le voile ajouté suffit (contraste axe = 0 violation) ; pour un gain net : sujet plus à droite dans le prompt |
| Hiérarchie : le titre display (Oxanium) domine, la pastille d'univers et le sous-titre restent secondaires | 🟢 Bonne | Rien à changer |
| Cohérence : les trois images ont des lumières ambrées communes mais des lieux différents | 🟢 Bonne | Garder le principe « un lieu, une heure, une lumière » (docs/DIRECTION-ARTISTIQUE-UNIVERS.md) |
| Indicateur de développement Next (« N ») superposé à l'onglet Accueil sur les captures téléphone | 🟢 Mineure | Artefact du serveur de développement (absent en production) |

À retenir : la lisibilité du texte est prioritaire sur la visibilité de l'image ; mesurée par axe (0 violation de contraste sur les 9 combinaisons).

## Accessibility Review (méthode du skill `design:accessibility-review`, WCAG 2.1 AA, exécutée avec `tools/a11y-manual.mjs` + axe)

| Critère | Résultat |
| --- | --- |
| Clavier : 40 tabulations sur le QG, focus toujours visible, lien « Aller au contenu » en premier | ✅ |
| Ctrl + K : `<dialog>` natif modal, focus à l'intérieur, Échap ferme et rend le focus au bouton d'origine | ✅ |
| Menu mobile (Pixel 7) : s'ouvre au clavier, focus dans la feuille | ✅ ; **piège de focus et retour du focus ajoutés** (`mobile-nav.tsx`) : absents auparavant |
| Reflow 320 px et zoom 200 % (640 px) sur 9 pages clés | ✅ aucun défilement horizontal |
| Cibles tactiles ≥ 44 px (Pixel 7) | ✅ après correction : liens du pied de page, `.btn`, `.input`, résumés repliables, interrupteurs d'automatisation. **Cause racine** : `.btn`/`.input` sont hors couche CSS et l'emportent sur les utilitaires `min-h-*` de Tailwind ; règle globale `@media (pointer: coarse)` placée en fin de `globals.css` |
| Contraste sur images : axe `color-contrast` | 0 violation ; reste « à vérifier » (calcul impossible sur dégradé) relu sur les captures |
| axe-core, 4 familles de défauts de l'audit initial | corrigées, 0 violation sur `/banque` (3 appareils) ; **aucune règle désactivée** |

Limites : pas de lecteur d'écran réel (NVDA/VoiceOver) ; la modale native `<dialog>` est annoncée par les navigateurs mais l'annonce vocale n'est pas testée.

## Frontend Design (skill de guidance, copie officielle)

Utilisé comme cadre pour la direction artistique : éviter les « looks de template », choisir une direction nette, soigner la typographie. Appliqué à : bandeaux d'en-tête avec photo, voile dégradé, une seule seconde lumière par univers, héros compact pour STRATEGY. Aucune bibliothèque ajoutée.

## UI UX Pro Max (skill principal installé, MIT)

Recherches effectuées : taille des cibles tactiles, espacements, interface de jeu (0 résultat), reflow des puces, tableaux, cyberpunk/mode sombre OLED, images Next.js (`fill`), types de graphiques. **Appliqué** : cible tactile 44 px, mode sombre avec noirs relevés, images décoratives `alt=""` avec dimensions réservées (CLS). **Non appliqué** : suggestions de produits/palettes (la direction EL ZOBIUM validée prime). Jamais `--persist`/`--preview`/`--output-dir`.

## Unslop

Non relancé sur le site (règle du dépôt : sur demande seulement) ; sa grille de lecture (une seule teinte d'accent par écran, chrome calme, un « moment riche ») a servi à écrire la direction par univers (« le Complexe »).
