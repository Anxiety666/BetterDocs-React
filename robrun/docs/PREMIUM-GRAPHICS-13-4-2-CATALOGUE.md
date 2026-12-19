# Catalogue graphique premium — phase 13.4.2

> Généré par `node tools/imagegen/premium-13-4-2.mjs`. **Aucune génération lancée, aucune dépense.** Relevé du 2026-12-19.

## 1. État réel de l’usage

Au 2026-12-19, GameIcon n’est utilisé que par assistant-client.tsx (catégories armes/véhicules/guides/objets) et le manifeste public est vide : aucune icône premium n’est encore affichée. Les écrans listés ci-dessous passent par des composants vectoriels (Emblem, scènes) ou n’ont pas de visuel.

| Écran | Emplacement prévu |
| --- | --- |
| Accueil / QG | cartes d’univers (UniverseWalk) → univers-* |
| Encyclopédie / STRATEGY / ACADEMY / INTELLIGENCE / LIVE / COMMAND CENTER | en-tête de page (variante d’en-tête, PageHero) → univers-* |
| Banque | carte d’univers uniquement, jamais à côté d’un montant → univers-banque |
| Opérations / Escouades / Missions / Wipe | onglets et blocs de la préparation → cc-* |
| Progression / Profils / Trophées / Titres / Défis / Récompenses | galerie de succès, vitrine du profil, célébration de niveau → niveau-*, medaille-*, trophee-*, titre-*, defi-*, recompense-*, profil-* |
| Discord | vignette d’embed (thumbnail) → bot-embleme, niveau-*, medaille-* ; jamais sur une URL non https du site |
| États vides | vide-* dans les listes et recherches sans résultat |

- Image décorative = alt vide ; image porteuse de sens = libellé.
- Aucun écran ne dépend de l’image : GameIcon ne rend rien tant que l’identifiant n’est pas au manifeste.
- Pas d’icône à côté d’une donnée financière.

## 2. Doublons éliminés

- **classement-trophees / classement-medailles / classement-ecussons / classement-chevrons / classement-etoiles / emblème-niveau** — Cinq familles quasi identiques (même objet décliné) : fusionnées en trois familles distinctes — Niveaux (écusson), Médailles (disque + ruban), Trophées (coupes) — avec une échelle de rareté unique.
- **radar (doublon de l’univers INTELLIGENCE)** — Supprimé : l’univers INTELLIGENCE porte déjà l’émetteur radio.
- **univers admin / compte-aide / communauté** — Retirés du lot raster : surfaces sobres, restent vectorielles (peu de valeur visuelle, risque de surcharge).
- **grades (8 écussons)** — Remplacés par les 5 niveaux (acier → légendaire), qui correspondent aux paliers réels de la courbe 1-100.
- **accomplissements (8) + récompenses (5)** — Réorganisés par rareté (médailles) et par usage (récompenses : caisse, coffre, clé, jeton) ; les icônes sans emplacement d’interface réel sont écartées.

## 3. Familles et identité

| Famille | Identité visuelle | Où elle apparaît |
| --- | --- | --- |
| Univers | Emblème-objet en acier noirci, un seul accent (couleur d’univers) en lumière de contour. | Cartes d’univers de l’accueil, en-têtes de page, menu, recherche rapide |
| COMMAND CENTER | Objets tactiques de table d’état-major : métal brut, cuivre, ambre. | Hub /commandement, préparation d’opération, escouades, missions, état vide |
| Niveaux | Écusson-bouclier gravé d’un chevron ; la matière monte acier → bronze → argent → or → platine. | Profil, classement, célébration de niveau, embed /niveau |
| Médailles | Disque suspendu à un ruban rouge ; le liseré et l’éclat montent avec la rareté. | Galerie de succès, profil, embed /succes |
| Trophées | Coupes et couronne sur socle d’acier ; bronze, argent, or, puis saison et couronne. | Vitrine du profil, saisons, classements |
| Titres | Plaques rectangulaires rivetées, sans texte : seule la matière et le cadre changent. | Profil (titre porté), liste des titres |
| Défis | Jetons-cibles ronds à graduation : le nombre de crans marque la période. | Page Défis, embed /defis, accueil |
| Récompenses | Contenants de butin : caisse, coffre, clé, jeton — cuivre et acier, serrures lumineuses. | Galerie des récompenses, notifications de gain |
| Profils | Cadres de vitrine : métal ouvragé autour d’un vide central transparent. | Fiche de joueur, bannière de profil |
| ACADEMY | Objets de formation : diplôme scellé, cible, tableau de classement. | Parcours, quiz, fin de module |
| États vides | Objet seul, posé, éclairé de biais : sobre, jamais décoratif. | États vides (recherche, coffre, hors ligne) |
| Clan et bot | Objets du clan : sac, objectif, série, emblème du bot. | Objectifs collectifs, série d’assiduité, embeds Discord |

Échelle de rareté commune à toutes les familles : commune (acier) → peu commune (bronze) → rare (argent) → épique (or) → légendaire (or + platine + émail rouge, rendu héros).

## 4. Les 50 icônes

P1 : 28 · P2 : 18 · P3 : 4. Rendu héros (case seule) : 5.

| Id | Famille | Libellé | P | Héros | Utilité |
| --- | --- | --- | --- | --- | --- |
| `univers-qg` | Univers | Quartier général | P1 |  | Carte d’univers Accueil/QG, en-tête |
| `univers-encyclopedie` | Univers | Encyclopédie | P1 |  | Carte d’univers, en-tête Encyclopédie |
| `univers-strategy` | Univers | STRATEGY | P1 |  | Carte d’univers, en-tête STRATEGY |
| `univers-academy` | Univers | ACADEMY | P1 |  | Carte d’univers, en-tête ACADEMY |
| `univers-intelligence` | Univers | INTELLIGENCE | P1 |  | Carte d’univers, en-tête INTELLIGENCE |
| `univers-live` | Univers | LIVE | P1 |  | Carte d’univers, en-tête LIVE |
| `univers-command-center` | Univers | COMMAND CENTER | P1 |  | Carte d’univers, hub /commandement |
| `univers-banque` | Univers | Banque | P1 |  | Carte d’univers, en-tête Banque (sans montant) |
| `univers-progression` | Univers | Progression | P1 |  | Carte d’univers, en-tête Progression |
| `cc-operations` | COMMAND CENTER | Opérations | P1 |  | Liste et préparation des opérations |
| `cc-escouades` | COMMAND CENTER | Escouades | P1 |  | Composition des escouades |
| `cc-missions` | COMMAND CENTER | Missions | P1 |  | Objectifs et missions d’une opération |
| `cc-wipe` | COMMAND CENTER | Départ collectif | P1 |  | Planification du départ collectif |
| `niveau-1` | Niveaux | Niveau — acier | P1 |  | Palier 1-19 |
| `niveau-2` | Niveaux | Niveau — bronze | P1 |  | Palier 20-39 |
| `niveau-3` | Niveaux | Niveau — argent | P1 |  | Palier 40-59 |
| `niveau-4` | Niveaux | Niveau — or | P1 |  | Palier 60-79 |
| `niveau-5` | Niveaux | Niveau — légendaire | P1 | oui | Palier 80-100 (rendu héros) |
| `medaille-commune` | Médailles | Médaille commune | P1 |  | Succès communs |
| `medaille-peu-commune` | Médailles | Médaille peu commune | P1 |  | Succès peu communs |
| `medaille-rare` | Médailles | Médaille rare | P1 |  | Succès rares |
| `medaille-epique` | Médailles | Médaille épique | P1 |  | Succès épiques |
| `medaille-legendaire` | Médailles | Médaille légendaire | P1 | oui | Succès légendaires (rendu héros) |
| `trophee-bronze` | Trophées | Coupe de bronze | P1 |  | Trophées communs |
| `trophee-argent` | Trophées | Coupe d’argent | P1 |  | Trophées rares |
| `trophee-or` | Trophées | Coupe d’or | P1 |  | Trophées épiques |
| `trophee-saison` | Trophées | Trophée de saison | P1 |  | Fin de saison |
| `trophee-couronne` | Trophées | Couronne | P1 | oui | Classement n° 1 (rendu héros) |
| `titre-commun` | Titres | Plaque commune | P2 |  | Titres communs |
| `titre-rare` | Titres | Plaque rare | P2 |  | Titres rares |
| `titre-legendaire` | Titres | Plaque légendaire | P2 | oui | Titres légendaires (rendu héros) |
| `defi-quotidien` | Défis | Défi quotidien | P2 |  | Défis du jour |
| `defi-hebdo` | Défis | Défi hebdomadaire | P2 |  | Défis de la semaine |
| `defi-saison` | Défis | Défi de saison | P2 |  | Défis de saison |
| `recompense-caisse` | Récompenses | Caisse | P2 |  | Récompense standard |
| `recompense-coffre` | Récompenses | Coffre | P2 |  | Récompense rare |
| `recompense-cle` | Récompenses | Clé dorée | P2 |  | Déblocage |
| `recompense-jeton` | Récompenses | Jeton | P2 |  | Gain simple |
| `profil-cadre-vitrine` | Profils | Cadre de vitrine | P2 |  | Vitrine du profil |
| `profil-cadre-legendaire` | Profils | Cadre légendaire | P2 | oui | Profil d’exception (rendu héros) |
| `academie-diplome` | ACADEMY | Diplôme | P2 |  | Fin de parcours |
| `academie-podium` | ACADEMY | Podium | P2 |  | Classements |
| `academie-cible` | ACADEMY | Quiz | P2 |  | Quiz |
| `vide-recherche` | États vides | Aucun résultat | P2 |  | État vide recherche |
| `vide-coffre` | États vides | Rien à afficher | P2 |  | État vide galerie |
| `vide-hors-ligne` | États vides | Hors ligne | P2 |  | État vide hors ligne |
| `clan-sac-butin` | Clan et bot | Sac de butin | P3 |  | Équipement / butin |
| `clan-objectif` | Clan et bot | Objectif collectif | P3 |  | Objectifs collectifs |
| `clan-serie` | Clan et bot | Série d’assiduité | P3 |  | Série d’assiduité |
| `bot-embleme` | Clan et bot | Emblème du bot | P3 |  | Embed Discord (vignette) |

## 5. Planches et lots

| Planche | Grille | Icônes |
| --- | --- | --- |
| P1 | 2×2 | univers-qg, univers-encyclopedie, univers-strategy, univers-academy |
| P2 | 2×2 | univers-intelligence, univers-live, univers-command-center, univers-banque |
| P3 | 2×2 | univers-progression, cc-operations, cc-escouades, cc-missions |
| P4 | 2×2 | cc-wipe, niveau-1, niveau-2, niveau-3 |
| P5 | 2×2 | niveau-4, medaille-commune, medaille-peu-commune, medaille-rare |
| P6 | 2×2 | medaille-epique, trophee-bronze, trophee-argent, trophee-or |
| P7 | 2×2 | trophee-saison, titre-commun, titre-rare, defi-quotidien |
| Q1 | 3×3 | defi-hebdo, defi-saison, recompense-caisse, recompense-coffre, recompense-cle, recompense-jeton, profil-cadre-vitrine, academie-diplome, academie-podium |
| Q2 | 3×3 | academie-cible, vide-recherche, vide-coffre, vide-hors-ligne, clan-sac-butin, clan-objectif, clan-serie, bot-embleme, univers-academy |

| Lot | Contenu |
| --- | --- |
| lot-0-essai | Planche P1 seule : porte de contrôle qualité (revue humaine, détourage local, lecture à 32 px). Les autres lots ne partent qu’après validation de ce premier rendu. (P1) |
| lot-1-priorite-1 | Planches P2 à P7 (reste du lot prioritaire). (P2, P3, P4, P5, P6, P7) |
| lot-2-heros | Cinq rendus héros (rareté la plus haute de chaque famille), en cases seules. (— ; héros : niveau-5, medaille-legendaire, trophee-couronne, titre-legendaire, profil-cadre-legendaire) |
| lot-3-secondaire | Planches 3×3 (priorités 2 et 3). (Q1, Q2) |

Prompts complets : `tools/imagegen/premium-prompts-13-4-2.json`.

## 6. Coût recalculé

Tarifs mesurés : planche 4 MP = 0.05625 ; case seule 1 024² = 0.03375.

- 9 planches × 0.05625 + 5 héros × 0.03375 = **0.675 pollen**.
- Avec 40 % de marge de correction (reprises) : **0.945 pollen**.
- Solde relevé en lecture seule : gratuit 0.248 + payant 1.2325 = 1.4805 ; le payant suffit, aucune recharge.
- Cumul déjà dépensé : 0.7675 / 1 (marge de sécurité de l’outil 0.15) → reste 0.0825 : **le plafond de l’outil doit être relevé** (≥ 1.862) avec l’autorisation de l’utilisateur.

| Stratégie | Planches | Cases seules | Base | Avec marge |
| --- | --- | --- | --- | --- |
| A — mixte (recommandée) ✔ | 9 | 5 | 0.675 | 0.945 |
| B — économique | 5 | 5 | 0.45 | 0.63 |
| C — cases seules | 0 | 50 | 1.6875 | 2.3625 |
| D — tout en 2×2 + héros | 12 | 5 | 0.84375 | 1.18125 |

- **A — mixte (recommandée)** : 2×2 pour le lot prioritaire (≈ 1 024 px par icône), 3×3 pour le secondaire (≈ 682 px), héros en cases seules.
- **B — économique** : Tout en 3×3 (45 icônes = 5 planches) + 5 héros seuls : plus petit, mais 682 px par icône même pour les emblèmes affichés en grand.
- **C — cases seules** : 50 images de 1 024² : qualité maximale, mais 2,5 fois plus cher et sans gain visible à 32–128 px.
- **D — tout en 2×2 + héros** : 12 planches 2×2 (48 cases) + 5 héros : mêmes résolutions que A, sans lot secondaire en 3×3.

## 7. Contrôles qualité et provenance

- Un seul modèle (flux.2-pro), une graine consignée par planche
- Détourage local (premium-process.py) : clé magenta, dé-contamination des bords, îlots supprimés, marge de 7 %
- Contrôles automatiques : résidu magenta > 0,4 %, objet touchant le bord, remplissage < 30 %, maître < 512 px, contraste à 32 px, semi-transparence > 12 %
- Limite connue : un objet réellement magenta serait effacé (les sujets évitent le magenta)
- Relecture humaine obligatoire (revue.json en « a-relire ») : rien n’entre au manifeste sans validation explicite
- Originaux conservés intacts (originaux/, SHA-256), provenance dans rapport.json (modèle, graine, prompt, empreinte)
- Exports WebP 32/48/64/96/128/256/512 + PNG maître + contrôle à 32/64 px sur fond sombre et clair

## 8. Licences

Conditions de réutilisation NON établies par écrit pour le clan (docs/LICENCES-ILLUSTRATIONS-12-9-4.md, vérifié le 2026-12-16).

- BFL (FLUX.2 Pro) : le « Développeur » API est Pollinations, pas le clan ; la propriété des sorties n’est pas transmise explicitement.
- Pollinations : « les licences de modèles varient, à vérifier avant usage commercial » ; aucune clause sur la propriété des sorties.
- Usage retenu : site privé du clan, sans exploitation commerciale. Aucun modèle Seedream (droits BytePlus non établis).
- C2PA : ne jamais retirer les métadonnées des originaux conservés.

Une demande de confirmation écrite à Pollinations est à RÉDIGER seulement ; rien n’est envoyé sans l’accord de l’utilisateur.
