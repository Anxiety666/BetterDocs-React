<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 272-307 avant allègement). -->

## Tests

- Vitest, **PostgreSQL réel** (migrations appliquées par `test-support/global-setup.ts`) ; refuse une base sans « test »
  dans son nom.
- `test-support/fake-discord.ts` simule l'API Discord **en mémoire** (injectée via `fetch`). `fake-discord-server.ts` la
  sert en HTTP pour des essais navigateur en `next dev` (la surcharge `DISCORD_API_BASE_URL` est refusée en production).
  Ces outils **ne remplacent pas** un test avec de vrais identifiants Discord.
- Toute nouvelle route protégée doit avoir des tests : non connecté (401), sans permission (403), CSRF/origine,
  validation d'entrée, et — si sensible — Discord indisponible (503) et rôle retiré pendant la session.
- Technique « mutation » (phases 1 et 1.1) pour valider les tests : désactiver une garde (state, CSRF, origine,
  anti-élévation, hiérarchie, verrou, fraîcheur, limiteur partagé, invalidation par le bot, expiration) et vérifier qu'au
  moins un test échoue.
- État : **802 tests** (phase 5.1 : `principal-admins`, `doctor-admins`, `phase51-admins` = 63) ; avant la phase 5.1 : **739 tests** (phase 5 : `phase5-*` = 113) ; avant la phase 5 : **626 tests** (phase 4 : `phase4-commands-read/write`, `phase4-registration-admin` = 97 ; mutations documentées au rapport §6) ; avant la phase 4 : **528 tests** (phase 3.1 : `phase3-recrue.test.ts`, `recruit-role.test.ts`) ; avant la phase 3.1 : **500 tests** (dont `phase3-audit.test.ts` : audit final, oracle `BigInt` indépendant, matrice acteur × cible, mutations ciblées documentées au rapport §10) — détail : (phase 3 : `phase3-*.test.ts` côté web, `packages/core/test/phase3*.test.ts` ; complément : `phase3-finance.test.ts`, `finance.test.ts`, `phase3-finance-migration.test.ts`). Un test dont le résultat dépend de l'horloge (`env.deps.now()` avance en temps réel) doit fixer ses dates.
- Variables de test facultatives : `TEST_APP_DATABASE_URL` exécute le code applicatif des tests web avec le rôle
  restreint (la préparation reste faite par le propriétaire).
- **Ne jamais présenter un test simulé comme une validation Discord réelle** : le faux Discord ne prouve pas le
  comportement de l'API réelle (intents, limites, positions). La validation réelle est le §11 de
  `docs/GUIDE-INSTALLATION.md`.

## Limitations connues (à traiter dans les phases suivantes si besoin)

- **Aucune validation avec un vrai Discord** n'a été faite (le bac à sable bloque discord.com et n'a pas d'identifiants) :
  parcours OAuth2, intents, positions de rôles et événements du bot ne sont vérifiés que contre le faux Discord.
- Les images Docker n'ont pas été construites. La CI GitHub Actions **a tourné et est verte** (dernier run audité : commit `38ce36d`) mais avec le faux Discord. `cancel-in-progress` annule les runs d'une même branche poussée en rafale : ne pas y voir un échec.
- Le rôle restreint `robrun_app` est créé à l'initialisation d'un volume vierge ; pour un volume existant, rejouer le même
  script idempotent et non destructif `docker/postgres-init/01-app-role.sh` (guide §12). Son comportement est testé
  (`packages/core/test/app-role-script.test.ts`) ; l'exécution via Docker n'a jamais été faite.
- Le limiteur partagé coûte une requête SQL par appel limité ; à remplacer par Redis seulement si la charge l'exige.
- Les permissions « effectives » reposent sur les positions Discord lues à chaque édition : pas de verrou côté Discord
  entre la lecture et l'écriture (fenêtre de quelques ms, acceptée).
- **Phase 2** : l'URL d'avatar contient l'ID Discord (format du CDN) : `members.view` seul permet de déduire l'ID des membres ayant un avatar
  personnalisé (proxifier les avatars si cela compte). Script `scripts/demarrer.ps1` jamais exécuté sous Windows ni analysé par PowerShell.
- Avatar : si `cdn.discordapp.com` est injoignable, l'image est simplement cassée (pas de repli client).
- **Phase 3** : montants entiers uniquement (10¹⁵ max) ; libellé « pièces » = placeholder ; un capitaine ne peut pas corriger les dons d'un pair (le fondateur le peut) ; annulation définitive ;
  l'historique expose commentaires/enregistreurs/motifs à tout détenteur de `history.view` ; jamais testé avec un vrai Discord (hiérarchie en direct vérifiée sur le faux seulement).
- Non retenu (documenté dans le rapport 1.1) : liaison de session à l'User-Agent, CSP sans `style-src 'unsafe-inline'`.
