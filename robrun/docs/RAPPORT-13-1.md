# Rapport — phase 13.1 « Fiabilité et infrastructure avancée »

Branche `claude/robrun-phase1-infra-auth-ex6u8m`. Aucune dépense Pollinations, aucun message ni transaction réels, aucun changement du vrai serveur Discord, aucun nom/logo modifié (noms provisoires conservés). La phase 13.2 n'est **pas** commencée.

## 1. Marque centralisée (sans rien renommer)
- `SiteSettings` porte désormais plateforme, bot, assistant, slogan, pied de page, mascotte, couleur secondaire, liens https (migration additive `20270115090000_phase131_brand_backups`). Valeurs par défaut = noms actuels.
- `packages/core/src/brand` réécrit les textes à UN seul point (client Discord + réponses d'interaction du bot). Marque d'origine = messages strictement identiques ; les repères « n° » de reprise ne changent jamais.
- Procédure de changement de serveur Discord : `docs/CHANGEMENT-SERVEUR-DISCORD.md` + `scripts/discord-migration-plan.ts` (lecture seule, aucune migration exécutée). Un test vérifie qu'il couvre toutes les colonnes de rôles/salons du schéma.
- Limite : pages légales et note de scène volontairement inchangées.

## 2. Sauvegardes et restauration
- Chiffrement AES-256-GCM, empreinte SHA-256, historique `BackupRecord`, rétention 7 j / 4 sem. / 6 mois, `db:migrate:safe` (sauvegarde + vérification avant migration).
- **Test de restauration réel** sur bases temporaires isolées : 76 tables, 0 écart de comptage, 8 déclencheurs d'immuabilité restaurés ; altération et mauvaise clé détectées ; restauration refusée vers une base configurée ou non vide. Jamais effectué sur la production.
- Doc : `docs/SAUVEGARDES-ET-RESTAURATION.md`. Aucun stockage payant.

## 3. Centre de supervision
- `/admin/sante` + `GET /api/admin/health` (`admin.access` + `bot.status.view`, aucune permission nouvelle) : base, saturation, site, bot, synchro, automatisations, files, sources externes, sauvegarde, version. Chaque problème = explication + action. Lecture seule, aucun secret. `/api/health` public inchangé.

## 4. Résilience
- `createBackoff` (délai doublé jusqu'à 10 min) sur les 6 boucles à file du bot. Garde-fous financiers et messages collectifs inchangés. Audit : `docs/RESILIENCE-13-1.md`.

## 5. Étude ZOBIUM INTELLIGENCE 2.0
- `docs/ETUDE-ZOBIUM-INTELLIGENCE-2-0.md` : mesure locale gratuite sur 65 questions — lexical 85/94/98/100 % (hit@1/3/5/10), embeddings 91/97/98/100 %, fusion RRF 91/100/100/100 %. Architecture 13.2 proposée, aucune refonte.

## 6. Qualité
- Favicon (`app/icon.svg`), cache des illustrations (`Cache-Control`), provenance (`public/scenes/PROVENANCE.json`), messages d'erreur clairs (`statusMessage`), libellés tronqués corrigés sur téléphone (carte « Connecté », titres d'actualités), `tools/truncation-audit.mjs`.

## 7. Résultats de validation
- format, lint, typecheck : OK. `npm audit --omit=dev` : 0 vulnérabilité. Build : OK.
- Suite complète (propriétaire) : 1744 réussis, 6 ignorés après correction de 2 tests touchés par la phase (en-têtes de `/scenes`, clés du DTO des réglages) ; web sous rôle restreint `robrun_app` : 1068 réussis, 5 ignorés.
- Incident : un premier passage a montré 172 échecs, dus à des exécutions simultanées sur la même base de test (le fichier incriminé passe seul, y compris sans mes changements) ; la relance isolée est verte.
- Suite visuelle Playwright : **non concluante dans cet environnement** — les références ne correspondent pas au jeu de démonstration actuel (menus et données différents, hors de mes changements) ; aucune référence régénérée à l'aveugle. À régénérer après relecture sur l'environnement d'origine.
- Captures : `docs/captures-phase-13-1/` (supervision, configuration, automatisation, accueil ; PC / iPhone SE / Pixel 7).

## 8. Limites honnêtes
Aucun test avec un vrai Discord ni Railway ; restauration jamais testée sur production ; mesures d'embeddings sur un jeu de 65 questions ; références visuelles à régénérer.
