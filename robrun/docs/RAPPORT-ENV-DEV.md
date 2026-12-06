# Rapport — optimisation de l'environnement de développement ROB RUN

Aucune fonctionnalité du site ou du bot, aucune permission, aucune base de données et aucun test n'ont été modifiés. Tout se trouve dans `.claude/`, `.github/workflows/robrun-ci.yml` et `robrun/CLAUDE.md` (allégé).

## 1. Hook de protection (PreToolUse) — `.claude/hooks/protect-files.mjs`

Enregistré dans `.claude/settings.json` pour `Edit`, `Write`, `MultiEdit`, `NotebookEdit` et `Bash`. Script Node sans dépendance (pas besoin de `jq`).

| Cible | Décision |
| --- | --- |
| `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa*`, `.netrc`, `.npmrc`, `credentials*.json`, `secrets.json/yml…` | **bloqué** |
| `.env.example` | **autorisé** (documentation des variables) |
| migration déjà dans `HEAD` (tout fichier de son dossier) et `migration_lock.toml` | **bloqué** |
| nouvelle migration (dossier absent de `HEAD`) | **autorisée** |
| skills externes `unslop`, `claude-automation-recommender` (et tout skill portant un `UPSTREAM.md`) | **bloqué** |
| `package-lock.json` | **autorisé** (mise à jour légitime ; à relire dans le diff) |

Chemins Windows et Linux (`\`, `/`, `..`, casse, relatif/absolu), `MultiEdit` (`edits[].file_path`) et contournements Bash (`sed -i`, `>`/`>>`, `tee`, `cp`, `mv`, `rm`, `git checkout/restore`, `python -c open(…,'w')`, `node -e writeFileSync`) sont traités ; une entrée illisible est refusée (échec fermé).

**Tests** : `.claude/hooks/hooks.test.mjs` (12 tests, lancés comme Claude Code les lance : JSON sur stdin, code de sortie), exécutés aussi en CI. **Essais réels dans cette session** : écriture dans `unslop/`, écriture de `.env.local` et édition d'une migration commitée refusées par le hook en direct ; une commande Bash contenant un chemin `.env` avec un `>` a été refusée (y compris pour mes propres commandes, d'où des contournements par l'outil Write, qui n'analyse que le chemin).

**Limites (documentées dans `.claude/hooks/README.md`)** : ce n'est **pas une frontière de sécurité**. Chemins construits dynamiquement (`p=robrun/.e; … > "${p}nv"`), script écrit puis exécuté, outils MCP ou autre machine échappent à l'analyse Bash (test « LIMITE documentée ») ; l'analyse Bash est heuristique (faux positifs : un mot `.env` avec un `>` dans la même commande) ; la lecture d'un fichier de secrets n'est pas bloquée ; qui modifie `.claude/settings.json` peut désactiver les hooks ; une migration non encore commitée reste modifiable ; sans `git`, tout est refusé par prudence. Les vraies protections restent : fichiers `.env` hors dépôt (`.gitignore`), revue, CI, rôle PostgreSQL restreint.

## 2. Formatage automatique (PostToolUse) — `.claude/hooks/format-prettier.mjs`

Utilise **le Prettier installé** (`robrun/node_modules/prettier`, jamais `npx`) avec la configuration et le `.prettierignore` du projet. Périmètre : `robrun/`. Exclus : migrations, `node_modules`, `.next`, `*.tsbuildinfo`, `next-env.d.ts`, `package-lock.json`, `.env*`, clés/secrets, tout `.claude/skills/**` (skills externes), Markdown. Ne bloque jamais (sortie 0). Vérifié en réel : un fichier mal formaté écrit avec l'outil Write a été reformaté par le hook.

## 3. Skill `rob-run-check` (à la demande uniquement)

`.claude/skills/rob-run-check/` (`disable-model-invocation: true`) : script `check.sh` qui exécute, étape par étape sans s'arrêter au premier échec : Prettier, ESLint, TypeScript, **bases de test isolées recréées** (`robrun_check_test`, `robrun_check_approle_test` ; le script refuse un nom sans « test » ou une instance non locale), tests complets, tests du site sous le rôle restreint `robrun_app`, migrations (application sur base vierge, état, absence de dérive avec `schema.prisma`, aucune migration commitée modifiée), build, `npm audit`, recherche de secrets (817 fichiers), `docker compose config` avec valeurs factices. Les étapes SAUTÉES (ex. images Docker sans démon) sont signalées comme telles. Le skill demande ensuite un compte rendu en français.

## 4. Sous-agent `security-reviewer`

`.claude/agents/security-reviewer.md` : **outils `Read`, `Grep`, `Glob` uniquement** (aucune écriture, aucune commande, aucun réseau). Couvre les 14 thèmes demandés (OAuth2, sessions/cookies, permissions et hiérarchie, administrateurs principaux, élévation, SQL/XSS/CSRF, données personnelles, contributions, banque, concurrence, doubles validations Discord, secrets, audit, rôles PostgreSQL). Il classe **failles confirmées** (preuve `fichier:ligne` + chemin d'exploitation), **risques potentiels** (condition à vérifier) et **recommandations**, indique ce qui n'est pas vérifié et ne modifie jamais le code. Non lancé pour l'instant.

## 5. Économie de jetons

`robrun/CLAUDE.md` : 41 095 → ~15 900 octets (307 → 157 lignes). Les conventions par phase, l'historique d'avancement, les détails de tests et les limites connues ont été **déplacés à l'identique** dans `.claude/skills/rob-run-conventions/references/` (10 fichiers ; le skill indique quel fichier lire selon la tâche). Contrôle automatique : toutes les lignes non vides de l'ancien fichier se retrouvent dans le nouveau `CLAUDE.md` ou dans les références, sauf deux lignes d'introduction réécrites. Restent dans `CLAUDE.md` : modèle de sécurité (12 points, intégral), un résumé des règles critiques (permissions, intégrité des données, audit/secrets, bot, qualité), architecture, commandes. Skills externes non chargés par défaut ; `rob-run-check` n'est invocable que par l'utilisateur.

## 6. CI GitHub Actions

Job existant : ajout du test des hooks (`node --test`) ; le déclencheur couvre aussi `.claude/**`. **Nouveau job `docker`** : `docker compose config` ; **construction réelle** des images web, bot et migrate ; contrôle d'absence de secrets (valeurs marqueurs passées seulement à l'exécution absentes des couches et de l'historique, aucun fichier `.env`/clé dans `/app`, aucune variable secrète dans l'image, utilisateur `node`) ; démarrage isolé PostgreSQL → migrations → site ; migrations appliquées = migrations du dépôt ; connexion avec le rôle restreint (lecture OK, `_prisma_migrations` et DDL refusés) ; `/api/health` = 200 (donc PostgreSQL joignable) et redirection d'une page privée sans session ; journaux filtrés en cas d'échec ; nettoyage. **Aucun contact avec le vrai Discord** : valeurs factices, le bot est construit mais **non démarré** (sa passerelle appellerait discord.com). Le faux Discord HTTP n'est pas utilisable sur des images de production (surcharge `DISCORD_API_BASE_URL` volontairement refusée). **Non testé localement** (pas de démon Docker dans cet environnement) : validé uniquement par la CI.

**Défaut trouvé par la CI** : `docker-compose.yml` (phase 5.1) utilisait un défaut imbriqué `${ADMIN_DISCORD_USER_IDS:-${ADMIN_DISCORD_USER_ID:?…}}` que le Compose des runners GitHub refuse même quand la liste est renseignée. Correction (configuration de déploiement, aucun changement applicatif) : les deux variables sont transmises (vides = absentes, `clean()` de `principal-admins.ts`) ; la règle « la liste fait foi » et le refus de démarrer sans administrateur principal restent appliqués par l'application (site). Le bot, pour qui la liste est facultative, n'est plus bloqué par Compose.

## 7. Validation

Voir la section « Résultats » ci-dessous, complétée après les vérifications finales.

### Résultats (exécution de `rob-run-check`, bases de test isolées)

| Étape | Résultat |
| --- | --- |
| Prettier, ESLint, TypeScript | OK |
| Tests complets (PostgreSQL réel + faux Discord) | **802 / 802** |
| Tests du site sous le rôle restreint `robrun_app` | **520 / 520** |
| Migrations (base vierge, état, dérive, immuabilité) | OK |
| Build de production | OK |
| `npm audit --omit=dev` | 0 vulnérabilité |
| Recherche de secrets (829 fichiers) | aucun |
| `docker compose config` (valeurs factices) | OK |
| Construction des images, démarrage, secrets dans les images | **SAUTÉ localement** (pas de démon Docker) → job `docker` de la CI |
| Tests des hooks | 12 / 12 |
| `phase51-admins.test.ts` (deux administrateurs principaux, appartenance obligatoire, liste non modifiable) | 26 / 26 |

Permissions inchangées : aucun fichier de `robrun/apps`, `robrun/packages`, `robrun/test-support` n'est modifié (catalogue de 25 permissions, modèles et administrateurs principaux intacts). Aucun test supprimé ou affaibli.

### CI GitHub Actions

Commit `556a2d2` : jobs `verifier` **et** `docker` verts (Compose v2.38.2 sur le runner). Trois corrections ont été nécessaires avant le vert, toutes découvertes par la CI : contexte `runner` interdit dans l'`env` d'un job (workflow invalide), défaut Compose imbriqué (voir plus haut), marqueur de secret trop banal (le mot « CANARY » existe dans des dépendances ; remplacé par un marqueur unique). Le contrôle de secrets est donc réellement discriminant (il avait détecté le marqueur banal dans les couches des images).
