# Audit des icônes premium et direction artistique — phase 13.6.1

Généré par `node tools/icons-audit.mjs --json=docs/ressources/audit-icones-13-6-1.json` (hors ligne, lecture seule) et `node tools/imagegen/graphics-plan-13-6-1.mjs` (estimation, aucun appel réseau).

Principe : illustrations ORIGINALES générées par IA, jamais présentées comme des images du jeu ; aucun nom, logo ni marque modifié (identité provisoire).

> **État actualisé (fin de phase 13.6.1)** : le **lot A est réalisé** (8 icônes générées, détourées et intégrées : `recompense-caisse`, `vide-recherche`, `erreur-verrou`, `erreur-introuvable`, `erreur-serveur`, `notif-cloche`, `vide-hors-ligne`, `trophee-saison`) pour **0,14625 pollen** sur 0,16875 autorisés (`docs/RAPPORT-DEPENSES-13-6-1.md`). La bibliothèque compte désormais **54 icônes retenues, 0 refusée, 54 utilisées** ; 7 anciennes icônes ont été retouchées localement (`docs/ressources/qualite-detourage-13-6-1.json`, 0 à retoucher). Les sections 1 et 2 ci-dessous décrivent l'état AVANT le lot A (46 retenues, 4 refusées) ; l'état courant est dans `docs/ressources/audit-icones-13-6-1.json` et la bibliothèque `docs/bibliotheque-graphique-13-6-1/index.html`. Lots B à E : préparés, jamais lancés (`docs/CATALOGUE-PROCHAINES-GENERATIONS-13-6-1.md`).

## 1. Les 46 icônes retenues

| Icône | Variantes WebP | Statut | Constantes du catalogue | Placements (fichiers) |
|---|---|---|---|---|
| `academie-cible` | 7/7 | utilisée | ACADEMY_ICON | academy-home.tsx, module-player.tsx |
| `academie-diplome` | 7/7 | utilisée | ACADEMY_ICON | academy-home.tsx, module-player.tsx, catalog.ts |
| `academie-podium` | 7/7 | utilisée | ACADEMY_ICON | academy-home.tsx, module-player.tsx |
| `bot-embleme` | 7/7 | utilisée | BOT_ICON | embeds.ts |
| `cc-escouades` | 7/7 | utilisée | COMMAND_ICON | command-app.tsx |
| `cc-missions` | 7/7 | utilisée | COMMAND_ICON | command-app.tsx |
| `cc-operations` | 7/7 | utilisée | COMMAND_ICON | command-app.tsx, catalog.ts |
| `cc-wipe` | 7/7 | utilisée | COMMAND_ICON | command-app.tsx, command-app.tsx |
| `clan-objectif` | 7/7 | utilisée | CLAN_ICON | catalog.ts |
| `clan-sac-butin` | 7/7 | inutilisée | CLAN_ICON | — |
| `clan-serie` | 7/7 | inutilisée | CLAN_ICON | — |
| `defi-hebdo` | 7/7 | utilisée | CHALLENGE_ICON | progression-app.tsx, catalog.ts |
| `defi-quotidien` | 7/7 | utilisée | CHALLENGE_ICON | progression-app.tsx |
| `defi-saison` | 7/7 | utilisée | CHALLENGE_ICON | progression-app.tsx |
| `medaille-commune` | 7/7 | utilisée | MEDAL_ICON | atelier-app.tsx, trophy-art.tsx |
| `medaille-epique` | 7/7 | utilisée | MEDAL_ICON | atelier-app.tsx, trophy-art.tsx |
| `medaille-legendaire` | 7/7 | utilisée | MEDAL_ICON | atelier-app.tsx, trophy-art.tsx |
| `medaille-peu-commune` | 7/7 | utilisée | MEDAL_ICON | atelier-app.tsx, trophy-art.tsx |
| `medaille-rare` | 7/7 | utilisée | MEDAL_ICON | atelier-app.tsx, trophy-art.tsx |
| `niveau-1` | 7/7 | utilisée | LEVEL_EMBLEM_LABEL | progression-app.tsx, page.tsx, atelier-app.tsx, curve.ts |
| `niveau-2` | 7/7 | utilisée | LEVEL_EMBLEM_LABEL | progression-app.tsx, page.tsx, curve.ts |
| `niveau-3` | 7/7 | utilisée | LEVEL_EMBLEM_LABEL | progression-app.tsx, page.tsx, curve.ts |
| `niveau-4` | 7/7 | utilisée | LEVEL_EMBLEM_LABEL | progression-app.tsx, page.tsx, curve.ts |
| `niveau-5` | 7/7 | utilisée | LEVEL_EMBLEM_LABEL | progression-app.tsx, page.tsx, curve.ts |
| `profil-cadre-legendaire` | 7/7 | utilisée | PROFILE_FRAME_ICON | catalog.ts |
| `profil-cadre-vitrine` | 7/7 | utilisée | PROFILE_FRAME_ICON | catalog.ts |
| `recompense-cle` | 7/7 | utilisée | REWARD_ICON | atelier-app.tsx |
| `recompense-coffre` | 7/7 | utilisée | REWARD_ICON | atelier-app.tsx |
| `recompense-jeton` | 7/7 | utilisée | REWARD_ICON | atelier-app.tsx |
| `titre-commun` | 7/7 | utilisée | TITLE_ICON | atelier-app.tsx, progression-app.tsx |
| `titre-legendaire` | 7/7 | utilisée | TITLE_ICON | atelier-app.tsx, progression-app.tsx |
| `titre-rare` | 7/7 | utilisée | TITLE_ICON | atelier-app.tsx, progression-app.tsx |
| `trophee-argent` | 7/7 | utilisée | — | catalog.ts, curve.ts |
| `trophee-bronze` | 7/7 | utilisée | — | curve.ts |
| `trophee-couronne` | 7/7 | utilisée | — | catalog.ts, curve.ts |
| `trophee-or` | 7/7 | utilisée | — | catalog.ts, curve.ts |
| `univers-academy` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-banque` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-command-center` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-encyclopedie` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-intelligence` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-live` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-progression` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-qg` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `univers-strategy` | 7/7 | utilisée | UNIVERSE_ICON | hero.tsx, dashboard-hq.tsx, command-app.tsx |
| `vide-coffre` | 7/7 | utilisée | EMPTY_ICON | states.tsx |

## 2. Les 4 icônes refusées

| Icône refusée | Repli actuel | Remplacement proposé (lot A) |
|---|---|---|
| `recompense-caisse` | voir `lib/premium-art.ts` | a closed steel military supply crate with stencil-less riveted panels and a brass latch |
| `vide-recherche` | voir `lib/premium-art.ts` | a pair of heavy steel binoculars with scratched lenses reflecting amber light |
| `vide-hors-ligne` | voir `lib/premium-art.ts` | a field radio with a bent telescopic antenna and a dark dial, no signal |
| `trophee-saison` | voir `lib/premium-art.ts` | a dark steel trophy cup with a small bronze hourglass at its foot |

## 3. Intégrations faites gratuitement dans cette phase

- `clan-objectif` / `clan-sac-butin` : en-tête des cartes d'objectifs collectifs (PROGRESSION).
- `profil-cadre-vitrine` / `profil-cadre-legendaire` : titre de la vitrine du profil.
- `clan-serie` : prête, en attente d'une métrique de série visible (aucune interface n'en expose).

## 4. Nouvelles icônes proposées (aucune générée)

| Lot | Priorité | Identifiant | Catégorie | Usage |
|---|---|---|---|---|
| A | P0 | `recompense-caisse` | récompenses | Remplace la caisse refusée (REWARD_ICON.crate) : coffres de récompense, saisons |
| A | P0 | `vide-recherche` | états vides | Remplace vide-recherche : recherche sans résultat (encyclopédie, recherche universelle) |
| A | P0 | `vide-hors-ligne` | états vides | Remplace vide-hors-ligne : page hors ligne de la PWA (13.6), erreurs réseau |
| A | P0 | `trophee-saison` | trophées | Remplace trophee-saison : récompenses saisonnières, classements de saison |
| A | P0 | `erreur-verrou` | erreurs | Erreur 403 / accès refusé / contenu réservé |
| A | P0 | `erreur-introuvable` | erreurs | Erreur 404 / opération ou fiche introuvable |
| A | P0 | `erreur-serveur` | erreurs | Erreur 500 / indisponibilité / panne Discord (503) |
| A | P0 | `notif-cloche` | notifications | Notifications (site, aperçu Discord, étude Web Push) |
| B | P1 | `identite-atelier` | identité | Atelier d'identité (en-tête, raccourcis) |
| B | P1 | `identite-collection` | identité | Collection de cosmétiques |
| B | P1 | `identite-carte` | identité | Carte de joueur, export PNG, aperçu Discord |
| B | P1 | `identite-raccourcis` | identité | Raccourcis personnels, favoris, En partie |
| B | P1 | `pocket-minuteur` | mode En partie | Minuteurs du mode En partie |
| B | P1 | `pocket-aide-memoire` | mode En partie | Aide-mémoire du mode En partie |
| B | P1 | `pocket-installer` | mode En partie | Installation de l'application (PWA), invite « Installer » |
| B | P1 | `notif-rappel` | notifications | Rappels d'opération, comptes à rebours |
| C | P2 | `mission-combat` | missions et escouades | Mission : combat |
| C | P2 | `mission-butin` | missions et escouades | Mission : butin / collecte |
| C | P2 | `mission-logistique` | missions et escouades | Mission : logistique / ravitaillement |
| C | P2 | `mission-escorte` | missions et escouades | Mission : escorte / transport |
| C | P2 | `mission-reconnaissance` | missions et escouades | Mission : reconnaissance |
| C | P2 | `mission-construction` | missions et escouades | Mission : construction |
| C | P2 | `banniere-escouade` | missions et escouades | Bannière d'escouade (COMMAND CENTER, cartes) |
| C | P2 | `notif-depart` | missions et escouades | Départ collectif, annonces de départ |
| D | P3 | `grade-eclaireur` | grades et niveaux | Grade Éclaireur (niveaux 10-19) |
| D | P3 | `grade-tacticien` | grades et niveaux | Grade Tacticien (niveaux 40-49) |
| D | P3 | `grade-champion` | grades et niveaux | Grade Champion (niveaux 60-74) |
| D | P3 | `grade-legende` | grades et niveaux | Grade Légende (niveaux 75-89) |
| D | P3 | `anneau-niveau-acier` | grades et niveaux | Cadre de niveau (centre vide : le numéro est écrit en code) — niveaux 1-29 |
| D | P3 | `anneau-niveau-bronze` | grades et niveaux | Cadre de niveau — niveaux 30-59 |
| D | P3 | `anneau-niveau-or` | grades et niveaux | Cadre de niveau — niveaux 60-89 |
| D | P3 | `anneau-niveau-mythe` | grades et niveaux | Cadre de niveau — niveaux 90-100 |
| E | P4 | `saison-sceau` | saisons et événements | Récompense de saison : sceau |
| E | P4 | `saison-recompense` | saisons et événements | Récompense de saison : colis |
| E | P4 | `defi-evenement` | saisons et événements | Défis d'événement / de saison spéciale |
| E | P4 | `objectif-collectif-atteint` | saisons et événements | Objectif collectif atteint, célébration |

## 5. Réutilisation avant génération

| Élément | Décision | Identifiants |
|---|---|---|
| Les 100 niveaux | 9 paliers → 5 écussons existants (niveau-1…5) + 4 grades nouveaux (lot D) + 4 anneaux ; le numéro 1-100 est écrit en code (texte), pas dans l'image | niveau-1…niveau-5, anneau-niveau-*, grade-* |
| Médailles et trophées | existants : medaille-* (5), trophee-argent/bronze/or/couronne ; seul trophee-saison est à remplacer | MEDAL_ICON, TROPHY_ICON |
| Titres et distinctions | plaques titre-commun/rare/legendaire existantes | TITLE_ICON |
| Cadres de profil | profil-cadre-vitrine/legendaire existants ; 7 cadres cosmétiques rendus par CSS à partir de ces deux images (teinte) | PROFILE_FRAME_ICON |
| Bannières de profil | 8 bannières = fonds en code (dégradés neutres) : aucune image nécessaire | — |
| Cartes de joueur | composées à partir des cadres, anneaux, médailles : aucune image supplémentaire hors identite-carte | cardsFor, card-image.ts |
| Catégories de missions | cc-missions (générique) existe ; 6 icônes spécialisées proposées (lot C) | COMMAND_ICON |
| Objectifs collectifs | clan-objectif, clan-sac-butin (intégrés en 13.6.1), clan-serie (prête, en attente de la métrique de série) + objectif-collectif-atteint (lot E) | CLAN_ICON |
| Défis | defi-quotidien/hebdo/saison existants + defi-evenement (lot E) | CHALLENGE_ICON |
| Notifications | bot-embleme + notif-cloche, notif-rappel, notif-depart (lots A, B, C) ; niveau/trophée réutilisent niveau-* et medaille-* | BOT_ICON |
| Mode En partie | cc-operations, cc-wipe réutilisés ; 3 nouvelles (lot B) ; écran allumé = pictogramme interface existant | COMMAND_ICON |
| États vides et erreurs | vide-coffre existant ; 2 remplacements + 3 erreurs (lot A) | EMPTY_ICON |
| Fonctionnalités du bot | réutilisation des icônes d'univers existantes (univers-*), aucune génération : 6 catégories de commandes → univers-encyclopedie, -strategy, -intelligence, -command-center, -progression, -banque | UNIVERSE_ICON, iconThumb |

## 6. Coût prévisionnel (à valider, rien n'est lancé)

Planche 2×2 à 4 MP = 0,05625 pollen (mesuré). Solde payant 0,3325 ; reste sous le plafond autorisé 0,2325 ; aucune recharge.

| Lot | Icônes | Planches | Coût de base | Avec reprises (~1 sur 3) | Cumul |
|---|---|---|---|---|---|
| A | 8 | 2 | 0.11250 | 0.16875 | 0.16875 |
| B | 8 | 2 | 0.11250 | 0.16875 | 0.33750 |
| C | 8 | 2 | 0.11250 | 0.16875 | 0.50625 |
| D | 8 | 2 | 0.11250 | 0.16875 | 0.67500 |
| E | 4 | 1 | 0.05625 | 0.11250 | 0.78750 |

Recommandation : lot A seul (0,16875 avec reprises) : couvert par le solde payant (0,3325) et par le reste du plafond autorisé (0,2325). Les lots B à E dépassent le plafond autorisé et le solde : il faudrait une recharge et un nouveau plafond, décision de l'utilisateur.

## 7. Objets ROB RUN

Aucune image authentique autorisée (495 objets, 0 image) ; aucun modèle 3D authentique trouvé : pas d'inspecteur 3D, aucun faux modèle. Emplacements et repli : voir `docs/RAPPORT-13-4-1-ASSETS.md` et `docs/RECHERCHE-SOURCES-13-4-1.md`. Ne jamais confondre illustration originale et ressource du jeu.
