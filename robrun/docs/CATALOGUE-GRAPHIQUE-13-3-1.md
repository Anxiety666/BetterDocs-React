# Catalogue graphique recalculé — phase 13.3.1

**Aucune génération d’image, aucune dépense, aucune recharge.** Ce document recalcule le nombre exact d’icônes raster après la phase 13.3 et prépare les planches ; rien n’est lancé sans accord explicite de l’utilisateur. Les visuels vectoriels originaux provisoires (`trophy-art.tsx`, scènes) restent en production ; droits des sorties du fournisseur d’images **non établis** : site privé uniquement (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`).

## 1. Ce qui change depuis la 13.3

- **Les 5 icônes de « récompenses physiques » (caisse, coffre, clé dorée, jeton, pack) sont inutiles** : la progression ne distribue ni objet ni monnaie. Retirées du besoin (−5 par rapport aux 47 icônes « A » de `docs/ICONES-REVUE-158-13-2-4.md`).
- **Les niveaux comptent 9 tranches d’emblème** (Recrue, Éclaireur, Combattant, Vétéran, Tacticien, Maître, Champion, Légende, Mythe), non plus 5 : +4 emblèmes.
- **Réutilisation par variantes de rareté** : un trophée = un *emblème* (14 emblèmes distincts pour les 17 trophées et 56 paliers) posé sur un *cadre de rareté* (5 cadres). On génère 15 emblèmes (14 + le cadenas « secret ») + 5 cadres = 20 images au lieu de 56 médailles ; l’état verrouillé, le palier et la rareté sont obtenus en CSS (désaturation, pastilles de palier). Les 3 trophées secrets réutilisent des emblèmes existants.
- Les 52 icônes « inutiles/fusionnées » et les 37 « objets du jeu » du catalogue de 158 restent hors périmètre (objets du jeu : vraies icônes si l’éditeur l’autorise, sinon silhouettes originales).

## 2. Décompte exact : **46 icônes raster** (chiffre à jour)

| Lot (ordre de priorité) | Icônes | Où elles servent |
| --- | ---: | --- |
| 1. Emblèmes de niveau | 9 | `LevelHero` (grand orbe), `LevelPath` (rail des 9 tranches), profil du membre, embeds Discord (miniature) |
| 2. Médailles de rareté (cadres) | 5 | `TrophyArt` : cadre de rareté sur lequel se pose l’emblème du trophée ; remplace les 5 formes vectorielles |
| 3. Emblèmes de trophées | 15 | `TrophyArt` ; les 3 trophées secrets réutilisent flame, book et bolt ; état verrouillé = désaturation CSS (aucune image dédiée) |
| 4. Univers PROGRESSION et classements | 7 | Menu, en-tête, onglets Saisons / Classements / Objectifs, accomplissements du clan |
| 5. Identité du site (univers existants) | 10 | Menu et en-têtes d’univers ; scènes vectorielles actuelles conservées en attendant |
| **Total** | **46** | |

Disposition retenue : planches 2×2 (≈ 4 mégapixels, ≈ 1 000 px par icône, WebP 512 px en production) = **12 planches** (2 emplacements libres sur la dernière, utilisables en reprise).

## 3. Coût estimé et marge de reprise

Base **mesurée** : 3 planches d’essai 2×2 = 0,16875 pollen, soit **0,05625 pollen la planche** (`docs/ICONES-PILOTE-13-2-2.md`).

| Scénario | Planches | Pollen |
| --- | ---: | ---: |
| Tout, sans reprise | 12 | 0.67500 |
| Tout + marge de reprise de 25 % (3 planches) | 15 | 0.84375 |
| Lots 1 et 2 seuls (identité de la progression : 14 icônes) | 4 | 0.22500 |
| Lots 1 à 4 (progression complète : 36 icônes) | 9 | 0.50625 |
| *Variante écartée* : une médaille raster par palier de trophée (56 paliers au lieu de 20 emblèmes+cadres) | +9 | +0.50625 |

Le solde autorisé précédemment (≈ 0,40 pollen) **ne suffit pas** : toute génération exige une nouvelle autorisation et une recharge, **non demandées**. Le coût par planche reste une hypothèse tarifaire (mégapixels × 0,01125 + 0,01125) confirmée par une seule série de mesures.

## 4. Feuilles de génération (non lancées)

Un prompt par planche : style *semi-réaliste premium, fond uni détourable, éclairage doux, cohérent d’une planche à l’autre* (palette de l’univers PROGRESSION `#ee6aa7`, accents par rareté). Seed fixe par lot ; détourage local `tools/imagegen/icons-cutout-pilote.py`. **Aucun texte dans l’image.**

| Planche | Lot | Icônes (2×2, de gauche à droite puis de haut en bas) |
| --- | --- | --- |
| 01 | 1 | emblème de niveau — Recrue ; emblème de niveau — Éclaireur ; emblème de niveau — Combattant ; emblème de niveau — Vétéran |
| 02 | 1 | emblème de niveau — Tacticien ; emblème de niveau — Maître ; emblème de niveau — Champion ; emblème de niveau — Légende |
| 03 | 1/2 | emblème de niveau — Mythe ; cadre Commun ; cadre Peu commun ; cadre Rare |
| 04 | 2/3 | cadre Épique ; cadre Légendaire ; emblème « time (ancienneté) » ; emblème « flame (régularité) » |
| 05 | 3 | emblème « target (présence) » ; emblème « banner (départ groupé) » ; emblème « coin (bienfaiteur) » ; emblème « quill (contributeur) » |
| 06 | 3 | emblème « book (étudiant) » ; emblème « cap (diplôme) » ; emblème « scroll (érudit) » ; emblème « star (sans-faute) » |
| 07 | 3 | emblème « link (esprit d’équipe) » ; emblème « bolt (relève-défis) » ; emblème « peak (ascension) » ; emblème « cycle (saisonnier) » |
| 08 | 3/4 | emblème « secret (cadenas / inconnu) » ; icône de l’univers PROGRESSION ; trophée de saison ; podium — or |
| 09 | 4 | podium — argent ; podium — bronze ; jalon du clan (drapeau) ; objectif collectif atteint |
| 10 | 5 | communauté ; encyclopédie ; ZOBIUM ACADEMY ; ZOBIUM LIVE |
| 11 | 5 | ZOBIUM INTELLIGENCE ; ZOBIUM STRATEGY ; clan et finances ; administration |
| 12 | 5 | compte et aide ; opérations |

## 5. Emplacements et intégration

- Fichiers : `apps/web/public/progression/<clé>.webp` + manifeste `apps/web/src/lib/progression-art.manifest.json` (vide aujourd’hui ; entrée absente = visuel vectoriel, jamais d’image cassée).
- Clés prévues : `level-<tranche>`, `frame-<rareté>`, `emblem-<nom>`, `season`, `podium-<rang>`, `clan-milestone`, `clan-goal`, `universe-<nom>`.
- Déploiement conditionné à la confirmation écrite des droits ; en attendant, site privé uniquement.

## 6. Priorités

1. Lot 1 (niveaux) : ce que le membre voit en premier. 2. Lot 2 (cadres) : débloque tous les trophées d’un coup. 3. Lot 3 (emblèmes). 4. Lot 4 (saisons, classements, clan). 5. Lot 5 (identité des univers) : indépendant de la progression, peut attendre.

