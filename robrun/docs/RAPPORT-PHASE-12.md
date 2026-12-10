# Rapport — Phase 12 : Encyclopédie ROB RUN

Date de la recherche : 10/12/2026. Branche `claude/robrun-phase1-infra-auth-ex6u8m`. Aucune pull request. La phase 12.1 n'est pas commencée.

## 1. Ce qui est livré

- Un espace **Encyclopédie ROB RUN** (menu « Le jeu et l'aide »), avec sa propre navigation : Accueil, Objets, Clés, Armes, Protections, Véhicules, Braquages, Guides, Mécaniques, Astuces, Outils, Glossaire.
- **619 fiches publiées** dans la base de démonstration (import réel) : 510 issues de MetaForge et 109 rédigées en français pour cette phase.
- Recherche centrale avec autocomplétion, tolérance aux fautes (pg_trgm), synonymes français/anglais, filtres (type, famille, niveau débutant/intermédiaire/expert, fiabilité), favoris, récemment consultés, fiches associées, sommaire des fiches longues, tableaux, listes numérotées, cases à cocher, sections repliables.
- **Outils** : comparateur d'armes (DPS théorique), comparateur de véhicules, rentabilité d'un déblocage, années de peine. Chaque outil affiche ses hypothèses et se déclare estimation.
- **Administration** (`/admin/encyclopedie`) : liste filtrable, création et correction, aperçu, brouillon / publication / archivage, historique des révisions, import (MetaForge puis fiches rédigées).
- **Services partagés** pour les futures commandes Discord (aucune commande enregistrée) : réponse avec passages cités, recherche par type, signalement des fiches possiblement touchées par une mise à jour officielle.

## 2. Chiffres réels

| Contenu | Nombre | Origine |
| --- | --- | --- |
| Objets | 380 | MetaForge (53 recoupés avec le wiki) |
| Protections et sacs | 14 | MetaForge (13 recoupés) |
| Véhicules | 8 | MetaForge, recoupés avec le wiki |
| Armes | 46 | MetaForge (7 recoupées) |
| Clés et cartes | 34 | MetaForge (1 recoupée) |
| Braquages | 28 | MetaForge, tous « à confirmer » |
| Guides rédigés | 41 | 13 débutant, 21 intermédiaire, 7 expert |
| Mécaniques | 19 | rédigées |
| Astuces | 12 | rédigées |
| Termes du glossaire | 37 | rédigés |
| Sources enregistrées dans les fiches | 834 | |
| Passages indexables | 1 532 | |
| Relations entre fiches | 325 | |
| Fiches avec avertissement de données à revérifier | 10 | |

Fiabilité des fiches rédigées : 20 guides vérifiés par plusieurs sources, 9 officiels, 10 à confirmer, 2 potentiellement obsolètes (premiers 100 000 $, jouer solo : le patch du 10/12/2026 les contredit) ; mécaniques 8 / 8 / 2 / 1.

« Stratégies avancées » : 7 guides de niveau expert et 11 guides avancés (cycle de la semaine, Wipe, pyramide des taxes, clans, lotissements, équipement par budget, combat de base, etc.). Le nombre d'**astuces (12)** est volontairement modeste : seules des astuces dont la source est identifiée ont été retenues. 88 astuces de chargement du jeu ont été lues ; elles sont reformulées dans les fiches de mécanique plutôt que recopiées une à une.

## 3. Sources consultées

- **Officielles** : centre d'aide Kefir Games (51 articles ROB RUN, codes d'erreur, politique de bannissement) ; actualités Steam (30 annonces : FAQ d'octobre, gestion des bases, pyramide du pouvoir, correctifs de novembre, anti-triche, mise à jour solo du 10/12/2026).
- **Communautaires** : robrunbase.com (15 guides), robrunwikijp.com (26 guides, données du build 4055 du 27/11/2026), robrun.run (35 guides), rob-run.app, robrun.city (astuces du jeu relayées, questions de Lenny), robrun.info et robrunplay.com (listes seulement).
- **Données** : API MetaForge (objets, armes, braquages), via le cache partagé et ses quotas.
- **Langues lues** : anglais (principal), russe, portugais, polonais (extraits), japonais et arabe (existence seulement), français et allemand (liste de robrun.info). Espagnol : non lu. **Non consultés** : pages web MetaForge (403), YouTube, Reddit, forums.

Les sites de recherche ont été lus à la main, jamais par l'application : celle-ci ne joint que `metaforge.app` et `api.steampowered.com`. Tout est reformulé en français ; aucun guide, carte ou image n'est recopié.

## 4. Fiabilité et contradictions

- OFFICIAL : aide et annonces de l'éditeur. MULTI_SOURCE : seulement si deux sources **indépendantes** concordent (robrunbase et robrunwikijp viennent de la même famille de données et ne comptent pas l'une pour l'autre). TO_CONFIRM sinon.
- Recoupement automatique MetaForge ↔ wiki (`crosscheck.ts`) : si toutes les valeurs relevées concordent la fiche passe en « vérifié par plusieurs sources », au moindre écart elle reste « à confirmer » avec une note.
- Contradictions signalées dans les fiches : départ en notoriété en solo (wiki : 4 ; patch du 10/12/2026 : 5 en mode Mixte) ; accès à l'hélicoptère (« district central » officiel contre « niveau 3 » du wiki) ; coût et gain de l'établi de contrebande ; masque exigé pour le receleur ; réparation de la durabilité (annoncée comme « prévue » le 13/11, décrite par un wiki le 27/11) ; durée de blocage de raid (inconnue).

## 5. Limites et couverture

- **Aucune catégorie n'est présentée comme exhaustive.** Objets, armes, clés, véhicules et braquages reprennent MetaForge à la date de l'import ; leurs textes d'origine restent en anglais. Les 28 braquages sont tous « à confirmer » : MetaForge est la seule source structurée.
- Pas de carte interactive, d'arbre de recherche ni de planificateur de braquage : aucune coordonnée autorisée et fiable n'a été trouvée (les coordonnées MetaForge sont dans le repère propre à leur carte). L'architecture est prête (données structurées, relations, tags) mais rien n'est inventé ni copié.
- Pas de fiches « lieux » : seules des valeurs de wiki et de MetaForge existent, sans source officielle.
- Suggestions des membres : non traitées (elles exigeraient d'étendre la chaîne d'export et d'effacement RGPD) ; l'administration couvre brouillons, corrections, publication, archivage et historique.
- Veille automatique : la détection de mises à jour **signale** (« à revérifier ») sans modifier la fiabilité ni écraser une note ; elle n'est pas branchée à une boucle du bot, seulement exposée (`flagEntriesAffectedByUpdates`).
- Les prix et valeurs de MetaForge peuvent être périmés dès le prochain correctif : la date de vérification et la version des données sont affichées sur chaque fiche.

## 6. Sécurité

- Migration additive uniquement ; droits PostgreSQL explicites par table pour `robrun_app` et `robrun_bot` (script d'initialisation et test synchronisés).
- Permissions : `wiki.view` (ordinaire), `wiki.edit` et `wiki.manage` (sensibles, jamais accordées automatiquement) ; la publication, l'archivage, la modification d'une fiche publiée et l'import exigent `wiki.manage`. Écritures : contrôle d'origine, jeton CSRF, vérification Discord en direct, limitation de débit.
- XSS : le rendu des fiches n'accepte ni HTML, ni lien, ni image ; les URL de source doivent être en `https`. SQLi : requêtes paramétrées, requête de recherche réduite à `[a-z0-9 ]`. SSRF : liste d'hôtes exacte inchangée.
- Séparation stricte : aucune donnée de clan ou de membre dans les fiches ni dans les services partagés ; aucun service d'IA externe.

## 7. Tests et validation

- Validation complète locale (format, lint, typecheck, build, `npm audit --omit=dev`) : **0 erreur, 0 vulnérabilité**. Tests : **1 278 réussis** (propriétaire PostgreSQL, 1 ignoré) et **875 réussis** sous le rôle restreint `robrun_app` ; le test du script de droits PostgreSQL (`app-role-script`) est inclus. Aucune régression de la phase 11.1 constatée.
- Nouveaux tests phase 12 : import MetaForge et rédigé idempotents, corrections manuelles préservées, recherche, rendu markdown sans HTML, administration (401/403, CSRF/origine, séparation rédiger/publier, validation, historique), services partagés, signalement de mise à jour, champs absents conservés.
- **Revue de sécurité indépendante** (`security-reviewer`, lecture seule) : aucune injection SQL, XSS, SSRF, contournement d'accès ni fuite de données de membre. Défaut confirmé et corrigé : une correction manuelle d'une fiche importée remettait `data` à zéro et le verrouillait. Corrigés aussi : contrôle « brouillon seulement » relu dans la transaction, création concurrente du même identifiant (409), audit `wiki.import_run` de l'acteur, validation des catégories, ancres préfixées, texte d'aide de la page d'administration. Non retenus, documentés : lien de source libre en `https` (publication soumise à `wiki.manage`), import synchrone sans verrou (limité à 3 par 10 min), déclencheur d'immuabilité sur les révisions (droits seuls).
- **CI GitHub** sur le commit final : jobs `verifier` et `docker` réussis (le job `docker` construit les images et contrôle routes et sources). Les images n'ont pas été reconstruites en local.
- **Navigateur** (Chromium, faux Discord, import réel MetaForge) : ordinateur et téléphone, huit pages × 2 formats, outils manipulés (comparateur, rentabilité), aucun débordement horizontal, aucune erreur HTTP. Audit ergonomique `ui-audit-phase111` : pages de l'encyclopédie sans cible tactile trop petite, sans contrôle sans nom. Une passe Unslop ciblée a été faite (pas de refonte) : sections et chrome calmes, graphite/rouge EL ZOBIUM, aucun emoji ni effet décoratif.
- Captures : `docs/captures-phase-12/`.

## 8. Couverture du cahier des charges

| Exigence | État |
| --- | --- |
| §2 Recherche multi-sources et multilingue | Fait (limites : espagnol, YouTube, Reddit, forums, pages MetaForge non lus) |
| §3 Fiabilité : source, date, version, niveau, contradictions | Fait sur toutes les fiches ; aucune estimation présentée comme certitude |
| §4 Contenu (débutant, objets, clés, armes, braquages, économie, bases, véhicules, police, Wipe, avancé) | Fait, sans prétendre à l'exhaustivité ; pas de fiche « lieux » |
| §5 UX (navigation distincte, recherche tolérante, filtres, favoris, récents, relations, tableaux, étapes, checklists, glossaire, niveaux, sections repliables, mobile) | Fait |
| §6 Carte et outils | Outils fiables livrés ; carte, arbre de recherche, planificateur : non livrés faute de données autorisées |
| §7 Administration | Fait ; suggestions des membres non traitées (chaîne RGPD) |
| §8 Préparation RAG | Fait : identifiants stables, relations, passages, citations, séparation jeu / clan, aucune IA externe |
| §9 Services pour commandes Discord | Services prêts, aucune commande enregistrée |
| §10 Actualisation | Cache partagé, signalement des fiches touchées ; non branché à une boucle automatique |
| §11 Sécurité | Voir §6 et §7 |
| §12 Tests | Voir §7 |
| §13 Rapport | Ce document |

La phase 12.1 n'est pas commencée.
