# Phase 13.4 — EL ZOBIUM COMMAND CENTER : rapport de livraison

Branche `claude/robrun-phase1-infra-auth-ex6u8m`. Aucune pull request, aucun déploiement, aucune dépense, aucun appel LLM réel, aucune action sur le vrai Discord, aucun nom changé. La phase 13.5 n'est pas commencée.

## Ce qui est livré

| Domaine | Livré |
|---|---|
| **QG** `/commandement` | 7 onglets : Centre, Ma préparation, Calendrier, Disponibilités, Escouades, Missions, Préparation du Wipe. Prochaine opération avec compte à rebours, « À décider », « Mes missions », prochain Wipe. |
| **Calendrier** | Jour / Semaine / Mois / Agenda, filtres par type, séries (hebdomadaire, tous les 15 jours, mensuelle) avec heure de Paris conservée au changement d'heure, détection de conflits, export `.ics` sans service externe. |
| **Ma préparation** | Prochaine opération, responsable, escouade, briefing, cases personnelles, équipement recommandé comparé à l'équipement **déclaré** (jamais l'inventaire réel du jeu, dit explicitement), missions, disponibilités, lien vers les objectifs de progression. Éditeur d'équipement personnel en recherche + « je l'ai ». |
| **Responsable** | Synthèse collective : confirmés / incertains / remplaçants / prêts, besoins non couverts, conflits, missions sans responsable, objectifs non préparés ; actions directes. |
| **Création guidée** | 7 étapes (type, modèle, date, équipe, équipement/objectifs, briefing, publication), brouillon, duplication sans participants ni résultats ni dépenses. |
| **Escouades, missions** | Escouades permanentes/temporaires (aucun droit du site ni rôle Discord), tableau de missions (5 colonnes ≥ 1 150 px, liste sur téléphone, déplacement par menu = alternative accessible au glisser-déposer), jamais d'expérience. |
| **Wipe** | Préparation réutilisant le départ collectif existant ; ne déclenche aucun Wipe ni remise à zéro. |
| **Discord** | Annonce enrichie (responsable, difficulté, inscriptions, objectif principal, bouton Briefing, bouton site), **message existant modifié** plutôt que republié, réponses refusées hors « inscriptions ouvertes ». Rappels : configurables par opération, **aucun par défaut**. |
| **INTELLIGENCE** | Compagnon déterministe (8 intentions : ce soir, prochaine opération, prêt ?, manque, disponibles, missions, Wipe, objectifs du clan), tolère le familier et les fautes, demande une précision si ambigu, refuse les questions financières. Aucun appel LLM. |
| **Administration** | `/admin/commandement` : utilité, fonctionnement, valeur recommandée, conséquences, permission requise par réglage. |
| **Liens entre univers** | Encyclopédie → préparation (arme), STRATEGY → opération, opération → Académie / encyclopédie / STRATEGY, PROGRESSION → activités (`METRIC_ACTION`), accueil → prochaine opération, départ collectif ↔ préparation du Wipe, Discord → page de l'opération. |

Aucune permission ajoutée (catalogue = 45) : voir `events.view`, répondre / disponibilités / équipement `events.respond`, planifier `events.update`, réglages `events.manage`, budget `contributions.view`. Migration additive unique `20270310090000_phase134_command_center` (aucune modification d'une migration existante).

## Vérifications effectuées

- **Revue de sécurité indépendante** (agent en lecture seule) : aucune élévation de droits, aucune fuite financière directe. Corrigés après la revue : brouillons publiés par les automatisations « opérations » (3 requêtes), quantité d'équipement déclarée révélée aux non-gestionnaires, inscriptions acceptées hors ouverture, audit d'archivage d'escouade hors transaction, noms d'auteur stockés dans `OperationPlan.updatedBy` / `CommandSettings.updatedBy` (désormais identifiant Discord, pseudonymisé par l'effacement, ou rien), injection ICS par retour chariot seul. Tests de non-régression ajoutés.
- **axe-core** : 0 violation sur 9 pages × 3 appareils (27 mesures), aucune règle désactivée.
- **Performance** (`docs/PERFORMANCE-COMMAND-13-4.md`, 45 / 100 / 250 membres fictifs, 30 opérations) : toutes les vues sous 80 ms côté cœur, sans HTTP ; mesures indicatives de la machine de travail, pas de Railway.
- **Captures réelles** du jeu de démonstration (`npm run command:demo`) sur ordinateur, iPhone SE et Pixel 7, deux passages (`tools/reports/command/passe1|passe2`) : ont mené à trois corrections (5ᵉ colonne des missions rognée, libellé du calendrier à la ligne, jours vides trop hauts).

## Limites restantes (honnêtes)

- Aucune validation avec un vrai Discord (boutons, éphémères, mentions) : faux Discord uniquement.
- L'équipement est **déclaré** par les membres ; il ne reflète pas leur inventaire réel dans ROB RUN, auquel nous n'avons pas accès.
- Les brouillons ne peuvent pas être publiés sur Discord après coup sans nouveau code ; ils sont masqués aux non-gestionnaires.
- Série d'opérations : création non atomique et sans clé d'idempotence (un double clic peut doubler la série) — signalé par la revue, non corrigé.
- L'export RGPD d'accès n'inclut pas encore les nouvelles tables personnelles (disponibilités, équipement, missions) ; l'effacement les couvre.
- Le rôle PostgreSQL du bot a SELECT sur toutes les nouvelles tables alors qu'il n'a besoin que du plan et des objectifs : à restreindre par une migration dédiée.
- Benchmark n° 16 : premier passage 78,3 % conservé ; le score postérieur (93,3 %) n'est pas indépendant — utiliser un jeu n° 17 pour toute correction.
- Les rappels « désactivés par défaut » sont obtenus par l'absence de décalage dans la création guidée ; il n'y a pas de réglage global dédié.
- Modèles d'automatisation propres au COMMAND CENTER : non ajoutés au centre d'automatisation (les automatisations « opérations » existantes sont réutilisées).
- Lighthouse en build de production et deux passages de références visuelles : voir la section « Validation finale » ci-dessous.

## Validation finale

- **Lighthouse, build de production local** (`next build` + `next start`, port 3100, session de membre ordinaire minée en base de démonstration ; cette machine, **pas Railway** ; poids JS sous-estimé car sans compression/CDN) — 5 vues × ordinateur/téléphone émulé, 2 passages chacune, 0 échec : performance 100, accessibilité 100, bonnes pratiques 96 partout ; CLS 0 ; LCP 0,2–0,45 s (ordinateur) et 0,8–1,3 s (téléphone, 4G simulée) ; TBT ≤ 19 ms. Résultat brut : `tools/reports/lighthouse-prod-134.json` (non commité).
- axe-core : 0 violation sur 9 pages × 3 appareils.
- **Références visuelles** (`tools/visual/PROCEDURE.md`, horloge de test `ROBRUN_TEST_CLOCK=2026-12-14T12:00:00Z`, base neuve à chaque passage) : trois pages (accueil, opérations, LIVE) et trois pages PROGRESSION ont été **relues puis régénérées** : seuls écarts = entrée « COMMAND CENTER » du menu (voulue), opération à venir grâce à l’horloge fixe, données du cache LIVE de démonstration, et état de la progression (le re-semis sur une même base donne un autre état que le semis unique de la procédure : l’empreinte `de0ef344db9f8c57` est enregistrée). Journal : `tools/visual/REFERENCES-JOURNAL.md` (v7 à v9). **Deux passages complets consécutifs sans écart** sur base neuve : 51/51 + 27/27, deux fois (empreintes `e3dba226b3a16ab6` puis `de0ef344db9f8c57`). Un passage antérieur avait connu un délai d’attente (`encyclopedie-armes`, images du CDN Discord refusées par le proxy), non compté.
- **Aperçus Discord** des annonces d’opération (vrai constructeur `buildEventMessage`, valeurs fictives, rien envoyé) : `docs/captures-zobbot/groupe-command-ordinateur.png` et `-telephone.png` (inscriptions ouvertes, équipe prête, planifiée, annulée, sans plan). Limite : l’imitation de thème ne rend pas les horodatages `<t:…>` (affichés bruts) ; Discord les rend nativement. Les boutons de réponse restent affichés sur une opération « planifiée » ; un clic répond « inscriptions fermées ».
- **Catalogue graphique révisé** : `docs/CATALOGUE-GRAPHIQUE-13-4.md` (46 → 50 icônes proposées, aucune génération).
