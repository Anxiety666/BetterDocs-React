---
name: rob-run-check
description: Vérification complète de ROB RUN (Prettier, ESLint, TypeScript, tests, tests sous rôle PostgreSQL restreint, migrations, build, audit, secrets, configuration Docker) sur bases de test isolées, avec compte rendu en français. À lancer à la demande, avant un push ou une livraison.
disable-model-invocation: true
allowed-tools: Bash(bash .claude/skills/rob-run-check/check.sh:*), Bash(pg_ctlcluster 16 main start), Read
---

# rob-run-check — vérification complète

Lance **uniquement sur demande de l'utilisateur** (`/rob-run-check`). Ne modifie ni code, ni données réelles, ni permissions.

## Procédure

1. PostgreSQL local de développement requis : s'il est arrêté, `pg_ctlcluster 16 main start`.
2. Lancer en arrière-plan si la durée dépasse la limite (`run_in_background`) :
   `bash .claude/skills/rob-run-check/check.sh` (depuis la racine du dépôt). Variables facultatives : `CHECK_PG_ADMIN_URL` (instance **locale** uniquement, défaut `postgresql://robrun:robrun_dev@localhost:5432/postgres`), `CHECK_APP_PASSWORD`.
3. Lire le tableau final `RESULTAT|étape|statut|détail` (statuts `OK`, `ECHEC`, `SAUTE`) ; pour un échec, lire le journal indiqué (dossier temporaire) et citer l'erreur exacte.
4. Rédiger le **compte rendu en français** : une ligne par étape (OK / ÉCHEC / SAUTÉ + raison), nombre de tests passés, puis causes probables et correctifs proposés pour chaque échec. Une étape SAUTÉE n'est **pas** un succès : le dire (ex. images Docker non construites sans démon).

## Étapes

Prettier · ESLint · TypeScript (strict) · bases de test · tests complets (PostgreSQL réel + faux Discord) · tests du site sous le rôle restreint `robrun_app` (base distincte) · migrations (application sur base vierge, état, absence de dérive avec `schema.prisma`, aucune migration commitée modifiée) · build de production · `npm audit --omit=dev` · recherche de secrets (fichiers `.env` réels, clés privées, jetons Discord/GitHub/AWS/Slack/Stripe) · `docker compose config` avec valeurs factices.

## Garde-fous

- Bases créées puis **recréées** à chaque exécution : `robrun_check_test` et `robrun_check_approle_test` (leur nom contient « test » ; le script refuse sinon, et refuse une instance non locale). Jamais la base de développement ni de production.
- Aucun appel à Discord (faux Discord en mémoire). Une réussite **ne valide pas** le comportement avec le vrai Discord : ne jamais le présenter ainsi.
- Ne supprimer ni affaiblir aucun test pour obtenir un vert ; corriger la cause.
- Construction et démarrage réels des images Docker : job `docker` de la CI (`.github/workflows/robrun-ci.yml`).
