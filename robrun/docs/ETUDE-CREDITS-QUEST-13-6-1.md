# Étude des crédits Quest Pollinations — phase 13.6.1 (20/12/2026)

> **Mise à jour 20/12/2026 (après essai)** : la nouvelle clé « Quest Balance Only » est installée comme secret réseau ; elle a été vérifiée en lecture seule (`GET /account/key` → `valid: true`, `questPollenOnly: true`, aucun plafond propre) et chaque génération a laissé le solde payant inchangé (0,18625). Résultats de l'essai : `docs/RAPPORT-QUEST-13-6-1.md`. Les sections 3 et 5 ci-dessous décrivent l'état AVANT l'essai (historique conservé). Sources : catalogue en direct
> `gen.pollinations.ai/image/models` (relevé le 20/12/2026), `/account/balance`, documentation officielle lue par sous-agent.

## 1. Soldes relevés

| Solde               | Valeur (pollen) |
| ------------------- | --------------- |
| Quest (champ `tier`) | 5,248           |
| Payant (`paid`)      | 0,18625         |
| Total                | 5,43425         |

Les 0,25 pollen de récompense restants se récupèrent **uniquement depuis le tableau de bord** : l'atelier ne le fait pas.

## 2. Ce qui est établi

- **FLUX.2 Pro (`black-forest-labs/flux.2-pro`) est marqué `paid_only` : il n'accepte PAS les crédits Quest.** Idem pour toute la famille Nano Banana (Gemini image), Seedream, GPT Image (1-mini, 1.5, 2, 2.5…), FLUX.2 Max, FLUX.3, Ideogram, Recraft, Stability, Qwen Image, Wan, Grok Imagine, Muse Image 2.
- **Compatibles Quest (non `paid_only`)** : `flux.1-schnell`, `flux.2-klein-4b`, `z-image-turbo`, `moss-image`, `flux.1.1-pro`, `flux.1-kontext-pro`, `flux.2-flex`, `microsoft/mai-image-2.6|2.7` (+ `-flash`, tarif au jeton : coût incertain), et quelques modèles communautaires à 0,25/image (écartés : trop chers).

## 3. Ce qui n'est PAS établi (et pourquoi on ne dépense pas)

- **Ordre de consommation Quest / payant : non documenté.** Un appel à un modèle compatible Quest pourrait, en théorie, débiter le solde payant d'abord.
- **Expiration des crédits Quest : non documentée** (aucune condition trouvée).
- **Droits d'usage des images : aucun texte de licence de sortie trouvé** chez Pollinations (la licence MIT ne couvre que le logiciel). Même réserve que pour FLUX.2 Pro : site privé, droits non établis, jamais présentées comme des images du jeu.
- Limites : opérations de compte 120/60 s ; modèles à tarif nul 20 req/min et 2000/24 h ; `per_user_rpm` 60 pour schnell, klein-4b, z-image, 12 pour MAI.
- Résolutions maximales : non publiées par le catalogue pour la plupart des modèles Quest (seul FLUX.1.1 Pro est documenté : 256–1440 px, multiples de 32, ≤ 1,6 MP).

**Conséquence** : la consigne « aucun appel pouvant consommer le solde payant si l'exclusivité Quest n'est pas garantie » **interdit de lancer l'essai avec la clé actuelle**. Le seul moyen de garantir l'exclusivité est une **clé API limitée au solde Quest** (la documentation décrit des clés « Quest seulement », erreurs `QUEST_POLLEN_ONLY`/`QUEST_POLLEN_RESTRICTED`), à créer dans le tableau de bord puis à enregistrer en secret réseau pour `gen.pollinations.ai` (jamais dans le chat ni le dépôt).

## 4. Tableau comparatif (modèles compatibles Quest)

Coût = catalogue (pollen). Pour FLUX.2, la mesure historique de Pro (0,01125 × (1 + MP)) laisse penser que flex suit la même formule ; **à vérifier sur la première génération**. La qualité attendue est une **estimation à confirmer par l'essai**, pas une mesure.

| Modèle                  | Coût catalogue          | Coût estimé / image          | Qualité attendue (icônes)                                  | Planches 2×2 / 3×3                | Fond / détourage                       |
| ----------------------- | ----------------------- | ---------------------------- | ---------------------------------------------------------- | --------------------------------- | -------------------------------------- |
| flux.2-flex             | 0,0375 /MP (entrée+sortie) | 1 MP ≈ 0,075 · 2 MP ≈ 0,1125 · 4 MP ≈ 0,1875 | Même famille que Pro, bonne tenue du prompt et de la cohérence | 2×2 oui (3×3 déconseillé, cf. 13.4.2) | Fond uni violet respecté en général  |
| flux.2-klein-4b         | 0,005 /image            | ≈ 0,005–0,02                 | Plus petit/distillé : détails et cohérence inférieurs     | À tester en 2×2                   | Fond uni probable, contours moins nets |
| flux.1.1-pro            | 0,03 /image             | 0,03 (≤ 1,6 MP)              | Bon rendu d'objet, cohérence d'une planche moyenne         | 2×2 à 1,6 MP : ~640 px/icône      | Correct                                |
| flux.1-kontext-pro      | 0,03 /image             | 0,03                         | Orienté édition par image de référence (cohérence de style possible) | Non conçu pour planches         | Correct                                |
| z-image-turbo           | 0,004 /image            | ≈ 0,004                      | Rapide, rendu stylisé ; cohérence de série incertaine      | 2×2 incertain                      | À tester                               |
| flux.1-schnell / moss   | 0,002 /image            | ≈ 0,002                      | Qualité brouillon : utile seulement pour valider un prompt | Non                                | Non                                    |
| MAI-image-2.6/2.7       | au jeton, ≈ 0,03–0,05   | incertain                    | Probablement bon, coût non forfaitaire                     | À tester                           | À tester                               |

**Meilleure alternative à FLUX.2 Pro : `flux.2-flex`** (même lignée, planches 2×2). Contrainte : il coûte ≈ 3,3× plus que Pro au mégapixel. Budget Quest total 0,80 : au plus ~7 planches 1 MP (0,525) ou ~7 planches 2 MP (0,79), donc **sans marge pour des reprises à 2 MP**. Les 28 icônes tiennent en 7 planches 2×2 seulement si l'essai valide la qualité à 1 MP (≈ 512 px par icône, limite basse pour le master 512).

## 5. Plan d'essai proposé (≤ 0,15 Quest) — NON LANCÉ

Après création de la clé « Quest seule » : (1) `klein-4b` 1 planche 2×2 ≈ 0,01 ; (2) `flux.2-flex` 1 planche 2×2 à 1 MP ≈ 0,075 ; (3) au besoin `flux.1.1-pro` 0,03. Total attendu ≈ 0,12 ≤ 0,15. Chaque appel : soldes relus avant/après, arrêt immédiat à la moindre baisse du solde payant, aucun nouvel essai automatique après un refus de modération.

## 6. Adaptation de l'atelier (faite, sans dépense)

- `tools/imagegen/lib/quest.mjs` : garde pure (clé Quest seule obligatoire, liste de modèles, refus `paid_only` et tarifs variables, plafond d'étape 0,15 puis 0,80, réserve, solde Quest suffisant) et `questDelta` (arrêt si le solde payant baisse).
- CLI : `quest-plan` (lecture seule : soldes séparés, modèles compatibles) et `quest-one` (une génération, soldes avant/après, journal `depenses-quest.jsonl`, code de sortie 4 si le payant baisse).
- `imagegen.config.json` : bloc `questBudget` (plafond 0,80, étape 0,15, `autoTopUp: "jamais"`, modèles autorisés). **Le drapeau `exclusiveKeyConfirmed` a été supprimé** : l'exclusivité est désormais vérifiée EN DIRECT avant chaque appel (`keyInfo().questPollenOnly === true`), la clé n'est jamais lue (secret injecté par le proxy), aucune variable `POLLINATIONS_QUEST_KEY`.
- Test : `packages/core/test/imagegen-quest.test.ts` (4 tests, aucun réseau).
