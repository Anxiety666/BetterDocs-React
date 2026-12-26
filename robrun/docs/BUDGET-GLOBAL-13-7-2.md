# Budget global — phase 13.7.2 « VISUAL COMPLETION » (proposition, rien n'est dépensé)

Mesuré en direct le 26/12/2026 : **solde Quest 2,4585** · solde payant **0,18625** (jamais touché) · clé « Quest seul » vérifiée · CI de la 13.7.1 verte (`verifier`, `docker`).

## 1. État mesuré du catalogue d'objets

495 objets, **200 illustrations distinctes** : **295 objets** partagent encore un visuel (94 groupes). Plus gros groupes : établi 14, cartes 11, cadeau 11, ordinateur 10, bande dessinée 10, statuette 10, appareil photo 9, trophée 9, sachet 9, entrepôt 9. Beaucoup de groupes sont des objets **homonymes** (clés de chambre/coffre, tableaux, fusibles, décodeurs, jetons…) : une variante distincte (matière, couleur, usure) sera dessinée pour chacun.

## 2. Tarifs mesurés

Z-Image Turbo 0,004 Quest / image (≈ 1 MP) ; FLUX.2 Klein 4B 0,005 ; scènes 1536² ≈ 0,0094. Taux de reprise observé en 13.7.1 : 1,05 (objets simples) à 2,6 (silhouettes difficiles).

## 3. Chiffrage (sujets × tarif × coefficient de reprise)

| Chantier | Sujets | Calcul | Quest |
| --- | ---: | --- | ---: |
| A. Objets individuels manquants (par lots de familles cohérentes) | 295 | 295 × 0,004 × 1,3 | 1,53 |
| B. Redessiner les 27 paires trop similaires | 27 | 27 × 0,004 × 1,5 | 0,16 |
| C. Défauts connus (boucles, carte dorée, insigne, escouade-orchidée, intérieurs détourés) | ≈ 8 | 8 × 0,004 × 2 | 0,06 |
| D. Refonte premium des icônes du site : emblèmes d'univers (≈ 12), grades/niveaux/anneaux (≈ 19), écussons (20), médailles, trophées, jalons, distinctions (≈ 51), récompenses par rareté dont secrète (≈ 12), cadres (16), bannières escouade/saison (≈ 23), spécialisations (≈ 8), écrans de célébration (≈ 8) | ≈ 169 | 169 × 0,004 × 1,6 | 1,08 |
| E. Scènes raster : fonds admin et opérations (PC + téléphone), remplacement des derniers SVG décoratifs (héros, scènes de repli) | ≈ 14 | 14 × 0,0094 × 1,6 | 0,21 |
| **Sous-total** | | | **3,04** |
| Marge de sécurité 10 % (arrêts, refus de modération, reprises imprévues) | | | 0,30 |
| **Total recommandé** | | | **≈ 3,34** |

## 4. Écart avec le solde réel

Solde 2,4585 − total 3,34 = **manque ≈ 0,88 Quest**. Je ne recharge rien et n'achète rien. Deux façons de procéder :

- **Option 1 (recommandée)** : enveloppe de **2,40 Quest** (marge de 0,06 sous le solde). Ordre de priorité : A (1,53) → B (0,16) → C (0,06) → D par ordre d'impact visible (emblèmes d'univers, grades/niveaux, récompenses par rareté, cadres, médailles et trophées, bannières, célébrations), jusqu'à épuisement de l'enveloppe ; E (scènes) en dernier. Le reliquat de D et E (≈ 0,9) est livré en **liste précise** et ne sera produit que si votre solde Quest remonte et que vous autorisez un complément.
- **Option 2** : attendre que le solde Quest permette l'enveloppe complète (≈ 3,34), puis tout faire d'un seul tenant.

## 5. Garde-fous (inchangés)

Quest seul (`quest-one` refuse tout modèle payant, code 4 si le solde payant baisse), plafond d'étape fixé à l'enveloppe autorisée, arrêt au plafond, aucune recharge automatique, journal `depenses-quest.jsonl` par image. Contrôle qualité : relecture de **toutes** les nouvelles illustrations (planches complètes), détourage local, audit automatique (franges, magenta, doublons, contraste, taille 16–32 px), toutes les captures PC et téléphone revues une à une. Le logo principal et le nom du clan ne sont pas modifiés ; les créations restent étiquetées « originales, non issues du jeu ».


## Réel (clôture)
Dépensé : ≈ 1,39 Quest sur l'enveloppe autorisée de 2,40 (solde 2,4585 → 1,0665). Payant 0,18625 inchangé. Détail : `docs/RAPPORT-DEPENSES-13-7-2.md`.
