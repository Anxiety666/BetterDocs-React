# Bilan général — ROB RUN / EL ZOBIUM (état au commit `fc76edd`, 16 décembre 2026)

## 1. Ce qui existe
Plateforme web privée + bot Discord « El Zobbot » pour le clan du jeu ROB RUN. Monorepo TypeScript : site Next.js 15, bot discord.js, logique partagée `@robrun/core`, PostgreSQL (Prisma, 33 migrations). Environ 113 000 lignes de code et de tests, **1715 tests** automatisés, 42 pages, 129 routes d'API, 45 permissions, 34 commandes Discord, 26 automatisations. Déployé sur Railway (site en ligne, 17/17 contrôles publics verts le 16/12).

## 2. Phases réalisées
| Phase | Contenu |
| --- | --- |
| 1 | Infrastructure, connexion Discord OAuth2, rôles/permissions (RBAC), audit immuable |
| 2 | Membres, profils, annonces, configuration, signal de vie du bot |
| 3 / 3.1 | Contributions (dons), comptabilité individuelle, classement de rentabilité, rôles Capitaine/Officier/Recrue |
| 4 | Commandes Discord (`/profil`, `/rapporte`…), confirmations, réponses privées |
| 5 / 5.1 | Banque et trésorerie (solde dérivé, rapprochement), plusieurs administrateurs principaux |
| 6 / 6.1–6.3 | Annonces publiées sur Discord, pages légales, RGPD complet (export, effacement à deux validateurs, purges, attestations signées) |
| 7 / 7.1 | Opérations du clan (inscriptions, rappels, publication Discord), refonte ergonomique |
| 8 / 8.1–8.3 | Sessions de jeu et Wipe financier (deux administrateurs), corrections financières, notifications Discord |
| 9 | Centre d'automatisation (messages programmés, aperçus, anti-spam) |
| 10 | Renseignements (MetaForge + Steam, serveurs, Wipe estimé), diagnostics Discord |
| 11 / 11.1 | Rappels privés, refonte du centre d'automatisation |
| 12 → 12.4 | Encyclopédie du jeu, ZOBIUM INTELLIGENCE (assistant à règles), STRATEGY (calculateurs), départ collectif `/wipe` |
| 12.5 | ZOBIUM ACADEMY (parcours, quiz) et ZOBIUM LIVE (veille avec validation humaine) |
| 12.6 → 12.8 | Automatisations clés en main, identité d'El Zobbot, consolidation et finition |
| 12.9 → 12.9.4 | EL ZOBIUM EXPERIENCE : direction artistique par univers, 7 illustrations IA, accessibilité, performances, atelier de génération sécurisé, identité propre à chaque univers, revue des 134 messages du bot |
Plus un chantier d'outillage (axe-core, Lighthouse, Playwright visuel, Knip, Semgrep, Sharp, hooks de protection, CI Docker).

## 3. Fonctionnalités disponibles (résumé)
- **Accès** : connexion Discord, permissions recalculées à chaque requête, hiérarchie anti-élévation, audit append-only.
- **Clan** : annuaire, profils, annonces ciblées, opérations avec inscriptions et rappels, départ collectif, rappels privés.
- **Finances** : contributions, classement, banque calculée, corrections motivées, Wipe à double validation, notifications.
- **Savoir** : encyclopédie sourcée avec niveaux de fiabilité, assistant « Zobium Intelligence » (à règles, jamais un LLM), Académie (5 parcours, quiz), LIVE, STRATEGY (comparateurs, rentabilité, équipement, progression).
- **Discord** : 34 commandes, 26 automatisations désactivées par défaut, messages cohérents (embeds), `/aide` par permissions.
- **Conformité** : RGPD (export/effacement/purge), pages légales, aucune donnée de membre envoyée à l'extérieur.

## 4. Limitations restantes (honnêtes)
1. **Jamais testé avec un vrai Discord** (tout est validé sur faux Discord) : c'est l'objet de `PROCEDURE-TEST-ELZOBBOT.md`.
2. **Licences des illustrations non établies par écrit** pour le clan (`LICENCES-ILLUSTRATIONS-12-9-4.md`) ; originaux Seedream avec C2PA, WebP du site sans métadonnées ; pas de mention « générées par IA » sur le site.
3. Les chiffres du jeu viennent de MetaForge/Steam et de sources recoupées à la main ; aucune API ROB RUN officielle n'existe (pas d'automatisation du jeu).
4. Assistant à règles : benchmarks indépendants entre 62 et 91 % au premier passage ; ne pas le présenter comme intelligent au sens d'un LLM.
5. Mesures de performance : machine de travail, pas de suivi continu sur Railway ; contrastes sur photos non calculables par axe (relus visuellement).
6. Pas de sauvegardes vérifiées de la base hors Railway ; RGPD : ré-identification possible dans un petit clan, sauvegardes hors périmètre.
7. Images `/scenes/*.webp` servies sans cache long (`max-age=0`) ; pas de favicon dédié (404) ; SEO volontairement nul (site privé).
8. Tâches héritées de l'ancien suivi (P10.x, P11-3…) marquées « en attente » dans le suivi mais couvertes par les phases suivantes.

## 5. Outils installés
Node 22, TypeScript 5.9, Next 15.5, React 19, Tailwind 4, Prisma 6, discord.js 14, Vitest 5, ESLint 10, Prettier. Dossier `tools/` : axe-core, Lighthouse, Playwright (suite visuelle, 51 références), Knip, Sharp, SVGO, Semgrep (venv), atelier `imagegen` (lots, budget, provenance), aperçu hors ligne des embeds `zobbot-preview`. CI GitHub (`verifier` + `docker`). Hooks de protection (secrets, migrations commitées).

## 6. Coûts de fonctionnement
| Poste | Coût |
| --- | --- |
| Railway (web + bot + migrate + PostgreSQL) | À relever sur votre facture Railway : facturation à l'usage, je n'y ai pas accès ; l'application est légère (le site répond en ≈ 0,25 s) |
| Discord, MetaForge, Steam (API publiques) | 0 |
| GitHub + CI | 0 sur dépôt privé dans le quota gratuit (à confirmer selon votre offre) |
| Génération d'images (Pollinations) | **0,59875 USD cumulés** (plafond 1 pollen = 1 USD), aucune dépense récurrente |
| Domaine | Aucun (sous-domaine Railway) |

## 7. Recommandations de maintenance
- **Mensuel** : `npm audit --omit=dev`, mises à jour mineures des dépendances épinglées, CI verte ; relire `/admin` (alertes bot, automatisations en échec).
- **À chaque évolution** : migrations nouvelles uniquement (jamais d'édition d'une migration commitée), `npm run check`, ne rien désactiver (lint, axe).
- **Sauvegardes** : programmer un `pg_dump` Railway régulier hors plateforme et **tester une restauration** ; vérifier `PRIVACY_ATTEST_KEY`.
- **Jeu** : à chaque mise à jour du jeu ou Wipe, lancer l'actualisation LIVE et relire les brouillons ; revoir les données d'équipement.
- **Visuel** : `npm run visual:update` seulement après relecture des images ; Lighthouse en production locale avant publication.
- **Secrets** : rotation du jeton du bot et du secret de session si un doute apparaît ; clés d'images uniquement en secret d'environnement.
- **Licences** : résoudre les points du §4.2 avant toute diffusion hors du clan.

## 8. Orientations possibles pour la phase 13 (aucune n'est commencée)
1. **Validation réelle et mise en service** *(recommandé en premier)* : recette Discord, activation progressive des automatisations, corrections issues du terrain, supervision (alertes, sauvegardes testées).
2. **Qualité des connaissances** : enrichir et recouper l'encyclopédie, élargir les jeux de test indépendants, améliorer l'assistant à règles ; option LLM + RAG **sur accord et avec budget plafonné**.
3. **Expérience membre** : notifications personnalisées, vues « mon clan » (objectifs, progression collective), mode hors connexion/PWA, favoris synchronisés.
4. **Outils de commandement** : planification d'opérations avancée (modèles, équipes), tableaux de bord de retour sur investissement, rapports hebdomadaires automatiques (lecture seule).
5. **Identité et contenus** : remplacer/valider les illustrations avec des droits clairs, mascotte « lanterne » finalisée, mention IA, version anglaise.
6. **Industrialisation** : environnement de préproduction, tests de charge, suivi Lighthouse/erreurs en continu, journalisation centralisée.
