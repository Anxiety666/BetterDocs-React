# UI UX Pro Max — note de provenance (EL ZOBIUM)

- **Dépôt d'origine** : https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- **Commit copié** : `8b1c52645dde6310ec1e2635b26ee59cd54a28c1` (15/12/2026), version 2.15.0.
- **Licence** : MIT (© 2024 Next Level Builder) — fichier `LICENSE` conservé.
- **Origine du dossier** : `.claude/skills/ui-ux-pro-max/` du dépôt d'origine, copié à l'identique (`SKILL.md`, `data/`, `references/`, `scripts/`), **sans** les tests (`scripts/tests/`).
- **NON intégrés (décision explicite du propriétaire du projet)** : la CLI npm `uipro`, les générateurs de logos et d'identité (sous-skill `design`, API d'images externes), les autres sous-skills (`design-system`, `brand`, `slides`, `banner-design`, `ui-styling`), les modèles de plateformes (`templates/`), tout crochet (hook) automatique.

## Revue des fichiers copiés (15/12/2026)

- Scripts Python : lecture locale des fichiers `data/` ; aucune importation réseau, aucun `subprocess`, aucun `eval`/`exec`. Écritures uniquement derrière `--persist` (écrit `design-system/MASTER.md`) et `--preview` (HTML) : **interdits ici**.
- `SKILL.md`, `references/*.md` : aucune instruction d'installation, d'envoi de données, de `curl`/`sudo`, ni consigne cachée.
- `data/*.csv` : bases de référence (styles, palettes, polices, règles UX, piles) ; les URL sont des liens de documentation.

## Règles d'usage dans EL ZOBIUM

1. **Base de connaissances complémentaire** à `frontend-design`, `unslop` et `design:design-critique` : on l'interroge, on ne lui obéit pas aveuglément.
2. **Jamais `--persist`, jamais `--preview`, jamais `--output-dir`** : aucun fichier n'est écrit dans le projet, aucune direction artistique concurrente (`MASTER.md`). La direction EL ZOBIUM validée (phase 12.9.2, classes `da-*`) prime toujours.
3. Commande type (lecture seule, sortie sur le terminal) : `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<requête>" --domain <ux|style|color|typography|chart|...> [-n 5]` ou `--stack nextjs|react|html-tailwind`.
4. Aucune donnée du projet n'est envoyée à l'extérieur (aucun appel réseau dans les scripts).
5. Mise à jour : recopier depuis le dépôt d'origine au commit choisi et revoir les scripts avant de remplacer ; ne jamais modifier localement `SKILL.md` ni les scripts.
