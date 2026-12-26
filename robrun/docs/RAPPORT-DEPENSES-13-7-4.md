# Dépenses graphiques — phase 13.7.4 (chiffrage soumis à autorisation)

## Soldes lus en direct (lecture seule, `node tools/imagegen/cli.mjs quest-plan`)

| Poste | Valeur |
| --- | --- |
| Solde Quest (palier) | **1,0065** |
| Solde payant | **0,18625** (inchangé, jamais touché) |
| Dépensé Quest, cumul de l'outil | 4,2415 sur 5,1895 (reste 0,948 sous le plafond cumulé) |
| Clé Quest seule (vérifiée en direct) | oui |
| Dépensé pendant 13.7.4 | **0** (aucune génération lancée) |

## Chiffrage des créations encore nécessaires (Z-Image Turbo, 0,004 Quest / mégapixel, 1 MP ≈ 0,0042)

| Lot | Contenu | Rendus (avec reprises) | Coût estimé |
| --- | --- | --- | --- |
| A | Emblème du centre Discord + bannière large (1536×640) | 6 | 0,025 |
| B | Illustrations de modération (avertir, exclure, expulser, bannir, supprimer, signaler) | 12 | 0,050 |
| C | Sondages, annonces, annonces programmées | 6 | 0,025 |
| D | États vides et connexion (reconnexion, aucune annonce, historique vide, droits retirés, synchronisation en direct/repli) | 10 | 0,042 |
| E | Remplacement des icônes décoratives vectorielles (état de synchronisation, modération) par du raster | 8 | 0,034 |
| F | Derniers défauts de découpe des 495 objets (régénération ciblée, ~30 objets × 2) | 60 | 0,252 |
| | **Total estimé** | **102** | **≈ 0,43 Quest** |

Marge de sécurité à prévoir : +25 % (reprises supplémentaires) → **plafond d'étape demandé : 0,55 Quest**.
Reste du solde Quest après plafond : ≈ 0,46. Paiement : **0**. Aucun modèle `paid_only`.

## Ce qui est déjà fait gratuitement
- Réutilisation des illustrations raster existantes (`emb-discord`, `vide-salon`, `vide-recherche`, `vide-hors-ligne`) dans le centre ; l'état « connexion interrompue » affiche désormais l'illustration hors ligne.
- Retouche locale de six icônes de niveau (commit `12b155c`).

## Dépenses réelles (autorisation du 26/12/2026 : enveloppe maximale 0,55 Quest, solde Quest exclusivement)

| Poste | Valeur |
| --- | --- |
| Rendus prévus au catalogue | 102 (A 6 · B 12 · C 6 · D 10 · E 8 · F 60), tous produits : **0,408 Quest** |
| Reprises de qualité (détourage) | 22 rendus supplémentaires (fond vert, graine 81) : **0,088 Quest** |
| **Total dépensé** | **0,496 Quest** sur 0,55 autorisés (124 rendus × 0,004) |
| Solde Quest | 1,0065 → **0,5105** |
| Solde payant | **0,18625, inchangé** (aucune recharge, aucun modèle `paid_only`) |
| Cumul de l'outil | ≈ 4,74 sur 5,1895 (plafond cumulé inchangé) |

Constat : le détourage en clé magenta laissait des ombres roses au sol sur les objets sombres ; 18 des 19 nouvelles icônes ont été
régénérées sur fond vert (même prompt, autre clé) puis détourées localement, ce qui supprime les reflets. Les 49 retenues sont
dans `assets/illustrations/premium-13-7-4/provenance.json` (19 nouvelles icônes + 30 objets, dont 28 remplacés ; `objet-i-fluffy-handcuffs`
et `objet-i-unique-collection` conservent l'ancienne version, la nouvelle n'étant pas meilleure) ; la bannière `fond-discord-centre` est une scène (`public/scenes/`).

## Intégration
- Bandeau `fond-discord-centre` : fond de l'en-tête de `/admin/discord` (`sceneOf`) ; emblème `emb-discord-centre`.
- Modération : `mod-avertir|exclure-temporaire|expulser|bannir|supprimer-message|signaler` dans le sélecteur d'action ; `vide-droits`, `vide-historique`.
- Atelier : `annonce-programmee`, `sondage`, `vide-annonces`, `vide-historique` ; états : `vide-direct`, `vide-reconnexion`.
- Synchronisation : lampes `etat-direct|repli|reconnexion|coupe` (le texte et la forme vectorielle portent toujours l'état ; la forme sert de repli).
- Contrôles : planches sur fond clair/sombre, 24 et 48 px, captures PC et iPhone SE/Pixel 7 (démo, faux Discord).
