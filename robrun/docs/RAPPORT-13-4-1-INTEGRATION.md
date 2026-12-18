# Phase 13.4.1 (suite) — intégration des ressources graphiques : rapport

Date : 18/12/2026, reprise depuis `d326e78`. Aucune dépense, aucun pollen, aucun déploiement, aucune action sur le vrai Discord.

## 1. Résultat

| Question | Réponse constatée |
| --- | --- |
| Images authentiques intégrées | **0 sur 495**, car aucune source ne permet la réutilisation (voir §2) |
| Objets avec une illustration | **495 sur 495** : illustration originale de classe, clairement indiquée comme telle |
| Correspondance objet ↔ fichier d'image préparée | 495 objets, 493 associations sûres par identifiant d'icône, 2 à trancher à la main (`defense_module_1` : `electronic-fuse-1`, `electronic-fuse-4`), 17 familles de variantes Mk |
| Modèles 3D authentiques | aucun trouvé (seulement des packs génériques de places de marché) → pas d'inspecteur, aucun faux modèle |

## 2. Conditions de réutilisation lues (sans contournement)

| Source | Ce qui est écrit | Conséquence |
| --- | --- | --- |
| MetaForge (API) | Données libres avec lien visible vers metaforge.app ; aucune clause sur les images ; ressources des jeux réservées à leurs propriétaires | **Images non récupérées.** L'hôte d'images (`static.metaforge.app`) n'est d'ailleurs pas joignable depuis ce poste (réseau de l'environnement) ; je n'ai pas demandé son ouverture |
| robrun.info | « Tous droits réservés » ; « les droits du jeu et de ses images appartiennent à leurs propriétaires » | Non réutilisable |
| robrunbase.com | « Textes et images © Kefir, utilisés comme matériel de référence sur un site de fans » ; extraction en masse automatisée interdite sans permission | Non réutilisable, extraction interdite |
| robrunfr.fr, robrunwiki.fr/.com, robrun.pro, robfun.ru, robrunmap.wiki | Hôtes injoignables depuis ce poste (DNS) ; aucune licence lue | Non lus, aucune hypothèse de droit |
| Dépôts GitHub `k11pa/rob-run-atlas`, `RKANOTAI/robrun-carte` | Existent (cartes, listes d'objets) ; leur rattachement à la session a été **refusé** par le garde-fou de l'environnement, je ne l'ai donc pas contourné | Licences et images **non vérifiées** : à examiner si vous autorisez leur lecture |

Aucune politique de « contenu communautaire » de Kefir n'a été trouvée. Le constat de `RECHERCHE-SOURCES-13-4-1.md` est inchangé : seule une autorisation écrite de Kefir (ou une redistribution autorisée par MetaForge) permet d'afficher les images.

## 3. Ce qui a été réalisé

- **Illustrations originales pour 31 classes d'objets** (`components/ui/glyphs.tsx`, `lib/glyph-kind.ts`) : armes (5 classes), munitions, grenades, protection, casque, sac, médical, clé, outil, feuille de cargaison, preuve, trophée/collection, bouteille, pièce de véhicule, drogue, argent, jeton, électronique, bijou, caisse, mallette d'équipement, meuble, structure, établi, cadenas, véhicules. Chaque couple catégorie/type des 495 objets (31 couples) et chaque libellé français de l'encyclopédie reçoit une silhouette dédiée (**64 tests**, `phase1341-glyph-coverage`). Elles ne sont jamais présentées comme des images du jeu (mention `GlyphNote`).
- **Inventaire illustré complet** : `docs/captures-13-4-1/inventaire-illustre.html` (495 objets, silhouette + bordure de rareté lue dans la source) et captures bureau (haut, complet, armes, objets de valeur) et téléphone.
- **Correspondance prête pour l'import** : `npm run assets:correspondance` → `docs/CORRESPONDANCE-IMAGES-13-4-1.md` et `docs/ressources/correspondance-images-2026-12-18.json` (fichier attendu `<clé d'icône>.webp`, droits `NON_ETABLIS`, statut `NON_TELECHARGE`). L'import existant (`assets:import`) associe par identifiant, détecte les doublons et refuse les identifiants partagés.
- **Intégrations terminées** : encyclopédie (inventaire, détail), STRATEGY (comparateur d'armes, équipement), COMMAND CENTER (équipement recommandé et éditeur de composition, désormais avec silhouette), centre Wipe (équipement recommandé du départ), LIVE (fiches mises à jour), INTELLIGENCE (vignette des sources), Discord (vignette de la première source de l'assistant). **Toutes basculent automatiquement sur l'image authentique dès qu'elle est validée** (VALIDÉE + licence vérifiée + fichier local + empreinte).
- **Non fait** : ACADEMY (les modules ne référencent pas d'objets du catalogue : rien à illustrer sans modifier le contenu éditorial) ; embeds Discord de comparaison d'armes (une vignette sans image validée n'a pas d'URL à joindre).

## 4. Captures

Planche d'inventaire seulement (page autonome : 495 objets). Je n'ai **pas** relancé la pile de démonstration complète : les pages du site n'affichent encore que ces silhouettes, et le résultat visuel du site est celui de la planche.

## 5. Pour débloquer les vraies images

1. Message à Kefir (`DEMANDES-AUTORISATION-13-4-1.md` §2) ou à MetaForge (§3), depuis votre identité.
2. Ou autoriser la lecture des deux dépôts GitHub ci-dessus : si leur licence l'autorise (MIT, CC…), leurs images seraient importables légalement ; je vérifierais la licence avant tout.
3. Dès un accord : `npm run assets:import -- --dir=<dossier> --apercu`, puis `--appliquer`, puis validation groupée dans `/admin/ressources`.
