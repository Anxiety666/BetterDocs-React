# Hooks Claude Code de ROB RUN

Enregistrés dans `.claude/settings.json`. Scripts Node (pas de dépendance, pas de `jq`), testés par `node --test .claude/hooks/hooks.test.mjs` (lancé aussi en CI).

## `protect-files.mjs` — PreToolUse (Edit, Write, MultiEdit, NotebookEdit, Bash)

Bloque (code de sortie 2, message en français renvoyé à Claude) :

| Cible | Règle |
| --- | --- |
| `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `id_rsa*`, `.netrc`, `.npmrc`, `credentials*.json`, `secrets.json/yml…` | bloqué, **sauf `.env.example`** (documentation des variables) |
| `prisma/migrations/<dossier existant dans HEAD>/**` et `migration_lock.toml` | bloqué (une migration commitée est immuable : Prisma vérifie sa somme de contrôle) |
| nouvelle migration (dossier absent de HEAD) | **autorisée** |
| `.claude/skills/<skill externe>/**` (`unslop`, `claude-automation-recommender`, ou tout skill contenant `UPSTREAM.md`) | bloqué (copies à l'identique, licence et attribution) |
| `package-lock.json` | **autorisé** (mise à jour légitime par `npm install`/`npm ci`) |

Chemins : séparateurs `\` et `/`, `.`/`..`, casse (Windows/macOS) et chemins relatifs ou absolus sont normalisés. `MultiEdit` : tous les `edits[].file_path` sont contrôlés. `Bash` : si la commande contient un verbe d'écriture (`>`, `sed -i`, `tee`, `cp`, `mv`, `rm`, `git checkout/restore`, `writeFile`…), chaque mot qui désigne un chemin protégé la fait refuser. Entrée illisible ⇒ refus (échec fermé).

## `format-prettier.mjs` — PostToolUse (Edit, Write, MultiEdit)

Formate le fichier modifié avec le Prettier **installé** dans `robrun/node_modules` (aucun `npx`, aucun téléchargement : s'il est absent, rien n'est fait). Périmètre : `robrun/` uniquement, avec `.prettierrc.json` et `.prettierignore` du projet. Exclus : migrations, `node_modules`, `.next`, `*.tsbuildinfo`, `next-env.d.ts`, `package-lock.json`, `.env*`/clés/secrets, tout `.claude/skills/**`, Markdown. Ne bloque jamais (sortie 0).

## Limites — ce n'est PAS une frontière de sécurité

- Le hook protège contre l'**accident**, pas contre une action délibérée ou un contournement : un chemin construit dynamiquement (`p=robrun/.e; … > "${p}nv"`), un script écrit puis exécuté, un outil MCP ou une commande sur une autre machine échappent à l'analyse de `Bash` (test « LIMITE documentée »).
- L'analyse `Bash` est heuristique : faux positifs possibles (un `>` et un chemin protégé dans la même commande) ; lecture seule (`cat`, `grep`) non bloquée, y compris pour un `.env` réel.
- Qui peut modifier `.claude/settings.json` peut désactiver les hooks ; seules les protections du dépôt (revue, CI, droits de la base, secrets hors dépôt) font foi. Les fichiers `.env` réels doivent rester hors du dépôt (`.gitignore`).
- Les migrations sont comparées à `HEAD` : une migration créée mais non commitée reste modifiable ; sans `git`, tout est refusé par prudence.
- `package-lock.json` n'est pas protégé : toute modification doit être revue dans le diff (`npm audit` en CI).
