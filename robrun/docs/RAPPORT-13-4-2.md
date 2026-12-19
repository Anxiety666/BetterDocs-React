# Rapport — phase 13.4.2 · EL ZOBIUM PREMIUM GRAPHICS

## 1. Résumé

- **46 icônes premium livrées sur 50 prévues** (4 refusées à la revue visuelle, avec repli en place).
- **Dépense exacte de la phase : 0,90 pollen** sur les 0,945 autorisés. Plafond cumulé de l'outil relevé à 1,90, limite de phase indépendante de 0,945 ajoutée. Aucune recharge.
- Intégration dans le site (catalogue central), refonte de la progression, correction des onglets mobiles, vignettes Discord, tests complets verts.
- Aucune permission, migration, règle d'attribution ni nom modifié. Aucun déploiement, aucun appel LLM payant, aucun envoi sur le vrai Discord. Phase 13.5 non commencée.

## 2. Dépenses (mesurées sur le solde, `depenses.jsonl`)

| Lot | Taille | Nombre | Coût unitaire | Total |
| --- | --- | --- | --- | --- |
| Planches P1–P7 (3×3 et 2×2) | 2000×2000 (4 MP) | 7 | 0,05625 | 0,39375 |
| Planches Q1–Q2 | 2000×2000 | 2 | 0,05625 | 0,11250 |
| Reprises R1–R4 (2×2) | 2000×2000 | 4 | 0,05625 | 0,22500 |
| Rendus héros (niveau-5, médaille légendaire, couronne, titre légendaire, cadre légendaire) | 1408×1408 (2 MP) | 5 | 0,03375 | 0,16875 |
| **Total** | | | | **0,90000** |

- Cumul outil : 0,7675 → 1,6675 (plafond 1,90). Marge restante de la phase : 0,045, inférieure au coût d'une planche : plus aucune génération possible sans nouvelle autorisation.
- **Solde payant restant : 0,3325 pollen** (relevé après le dernier appel).
- Appels non facturés : un rejet HTTP 400 (dimensions non multiples de 16, 1400 → 1408) et un refus de modération (Q1, reformulé ensuite). Le journal contient une ligne en double pour j041 (écrite deux fois) : elle n'est comptée qu'une fois dans le cumul.
- Seul le modèle `flux.2-pro` a été utilisé.

## 3. Icônes

- Retenues : 46, toutes inspectées une à une sur fonds sombre et clair (contrôles 24, 32, 48, 64, 128 px ; exports WebP 32 à 512 px). Provenance, graine, SHA-256 de l'original et du master : `assets/illustrations/premium-13-4-2/provenance.json`.
- **Refusées** : `recompense-caisse` (rendu en lanterne ou calendrier), `vide-recherche` (verre rose / jumelles dérivées en câble), `vide-hors-ligne` (prise creusée par le détourage, antenne illisible), `trophee-saison` (disque encoché sans rapport). Replis : états vides → `vide-coffre`, caisse → `recompense-coffre`, trophée légendaire → `trophee-couronne`.
- Leçon : les planches 2×2 donnent de bien meilleurs objets que les 3×3 (planche Q1 3×3 inexploitable : objets surdimensionnés et coupés).
- Détourage local (`tools/imagegen/premium-process.py`) : clé de couleur relative au bord, fondu sur fond dégradé, intérieur forcé opaque, restauration des zones sombres, suppression de la frange violette.

### Défauts et limites connus
- Légère frange rose sur quelques bords ; résidu de lueur rose très faible au sol de la radio (`univers-intelligence`).
- Le contrôle automatique signale un « résidu de fond » de 0,4 à 4 % sur environ 11 icônes ; relues visuellement et acceptées.
- Quelques objets larges ont un faible taux de remplissage.
- Le test existant `nearestIconSize(20) === 32` impose de ne pas ajouter de taille 24 px : cette taille n'existe que dans les images de contrôle.

## 4. Droits d'utilisation (à lire honnêtement)

- Aucune confirmation écrite de Pollinations. Seul `flux.2-pro` a été utilisé. Les conditions développeur de Black Forest Labs autorisent l'utilisateur et ses « End Users » à employer les productions à titre personnel ou commercial, interdisent de retirer les métadonnées C2PA et d'entraîner d'autres modèles : base contractuelle raisonnable **par interprétation** ; les conditions de Pollinations n'ont pas de clause de propriété des sorties et renvoient à la vérification des licences de modèles.
- La protection de ces images par le droit d'auteur est incertaine. Le caractère privé du site n'est pas considéré comme suffisant à lui seul.
- Mesures : mention visible dans le pied de page (« Illustrations générées par IA, originales : ce ne sont pas des images du jeu ROB RUN »), originaux et provenance conservés, C2PA des originaux non retiré, demande à Pollinations seulement rédigée (jamais envoyée).
- Ces icônes **ne remplacent aucune image ROB RUN** (0 image authentique sur 495, en attente de la réponse de Kefir).

## 5. Intégration

- Catalogue graphique unique `apps/web/src/lib/premium-art.ts` (+ table des écussons de niveau dans le cœur), contrôlé par test contre le catalogue et le manifeste.
- En-têtes d'univers (`PageHero`), accueil (tuiles `UniverseWalk`), COMMAND CENTER (icônes d'onglets), PROGRESSION (écusson de niveau, médailles à halo de rareté, silhouettes verrouillées, plaques de titres par rareté, icônes de défis), états vides illustrés, pied de page avec mention IA.
- `TitleDto.rarity` : champ d'affichage uniquement ; aucune règle d'attribution modifiée.
- **Onglets mobiles** : l'encyclopédie, le COMMAND CENTER et la PROGRESSION utilisent un rail défilant avec dégradé de bord du côté où il reste du contenu et onglet courant centré (`ScrollRail`, `useScrollHints`). Contrôlé sur iPhone SE et Pixel 7.
- **Discord** : `iconThumb` ajoute une vignette d'icône originale sur `/niveau` (écusson du palier) et `/aide` (emblème du bot), uniquement si le site est en https ; aperçu local lisant les icônes sur disque ; galerie `docs/captures-zobbot/` régénérée avec les vrais constructeurs. Rien envoyé sur Discord.

### Non réalisé dans cette phase (limites assumées)
- Les 3 icônes refusées n'ont pas pu être regénérées (budget de phase épuisé) ; le trophée de saison utilise la couronne.
- L'intégration visuelle n'a pas été étendue page par page à tous les écrans listés au cahier des charges (STRATEGY, ACADEMY, INTELLIGENCE, LIVE, Banque, Opérations, profils conservent leur en-tête d'univers existant avec la puce d'icône) ; les icônes `ACADEMY_ICON`, `CLAN_ICON`, `PROFILE_FRAME_ICON`, `REWARD_ICON` sont au catalogue mais pas encore toutes affichées.
- Vignettes Discord limitées à `/niveau` et `/aide` ; les autres embeds ne sont pas modifiés.

## 6. Résultats de validation

| Contrôle | Résultat |
| --- | --- |
| Suite complète (base propriétaire) | 170 fichiers passés, 4 ignorés ; **2126 tests réussis**, 26 ignorés, 0 échec |
| Suite web + bot sous rôles PostgreSQL restreints (`robrun_app`, `robrun_bot`) | 99 fichiers, **1260 tests réussis** |
| Tests ajoutés | `phase1342-premium-art` (catalogue, manifeste, fichiers, contenu public de `/icons`), `phase1342-discord-premium` (vignettes https seulement, URL durcie, vraies réponses `/niveau` et `/aide`) |
| TypeScript (core, web, bot), ESLint, Prettier, gardes d'API (216 gestionnaires) | propres |
| `npm run build` | réussi |
| `npm audit --omit=dev` | 0 vulnérabilité |
| axe-core (8 pages × iPhone SE et ordinateur, 16 mesures) | **0 violation** (`tools/reports/a11y-axe-13-4-2.json`) |
| Lighthouse production locale (`next start`, session de membre ordinaire, base de démonstration) | performance 100 / accessibilité 100 / bonnes pratiques 96 sur accueil, ACADEMY, STRATEGY, PROGRESSION, COMMAND CENTER, ordinateur et mobile (LCP 217–332 ms ordinateur, 788–1519 ms mobile ; CLS 0). Mesure sur la machine de travail, pas sur Railway |
| Revue de sécurité (sous-agent en lecture seule) | 0 faille confirmée ; recommandations appliquées (test de contenu de `/icons`, URL de vignette sans identifiants/requête, appel unique) |
| CI GitHub | 5e8af38 : verifier réussi après relance (test de migration instable, délai dépassé), docker réussi ; f2ee624 : échec Prettier (9 fichiers générés), corrigé ; 12c23ba : échec ESLint (`startsWith`), corrigé en 665bb76 ; **665bb76 : verifier et docker réussis** |

Note de la revue de sécurité (code antérieur à cette phase, non modifié ici) : `titlesFor` évalue les titres de niveau sur l'expérience complète du membre pour sa propre vue ; la règle « fuites indirectes » de la phase 13.3 vise la vue des autres membres. À reconfirmer par un test si cette vue évolue.

Captures avant/après : « avant » = captures de la phase 13.4.1, « après » = captures de cette phase, mêmes pages et mêmes appareils (ordinateur, iPhone SE, Pixel 7). Deux passages de lecture visuelle ont été faits (encyclopédie et progression mobile, COMMAND CENTER, ACADEMY), avec correction du rail d'onglets de la progression au second passage (fondu de bord absent).

## 7. Limites de validation
- Aucun envoi sur un vrai Discord : le rendu réel des vignettes dans Discord n'est pas validé (aperçu local et faux Discord seulement).
- La page d'encyclopédie n'a pas été remesurée par Lighthouse dans le dernier lot (axe : 0 violation).
- Les icônes de récompenses (`REWARD_ICON`) et de cadres de profil (`PROFILE_FRAME_ICON`) sont au catalogue mais n'ont pas d'emplacement dans l'interface actuelle (aucune galerie de récompenses de ce type n'existe encore).
