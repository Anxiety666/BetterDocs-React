# Lighthouse sur construction de production — recette (25/12/2026)

**Méthode** : `npm run build` puis `next start -p 3100` en `NODE_ENV=production` sur la machine de travail, base de démonstration `robrun_recette_test` (données fictives), session de membre ordinaire « Ombre » minée par `tools/lib/prod-session.mjs` (`--auth=minted`), 2 passages par page et par format, médiane, Lighthouse seul (aucun autre traitement lourd). Commande : `node tools/lighthouse.mjs --mode=prod --base=http://localhost:3100 --auth=minted --db=robrun_recette_test --user=<id d'Ombre> --runs=2 --filter=…`.
**Ce n'est pas Railway** : réseau, processeur et région de cette machine ≠ ceux de la production. À refaire sur l'URL Railway après déploiement (checklist, section C).

| Page | Format | Performance | Accessibilité | Bonnes pratiques | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Connexion (publique) | PC | 100 | 100 | 100 | 537 ms | 0,004 | 0 ms |
| Connexion (publique) | Téléphone | 99 | 100 | 100 | 2 120 ms | 0,022 | 25 ms |
| Accueil | PC | 100 | 100 | 96 | 184 ms | 0 | 0 ms |
| Accueil | Téléphone | 100 | 100 | 96 | 653 ms | 0 | 107 ms |
| Atelier d'identité | PC | 100 | 100 | 96 | 299 ms | 0 | 0 ms |
| Atelier d'identité | Téléphone | 100 | 100 | 96 | 698 ms | 0 | 93 ms |
| Collection | PC | 100 | 100 | 96 | 294 ms | 0,00 | 12 ms |
| Collection | Téléphone | 100 | 100 | 96 | 667 ms | 0 | 225 ms |
| COMMAND CENTER (escouades) | PC | 100 | 100 | 96 | 293 ms | 0 | 0 ms |
| COMMAND CENTER (escouades) | Téléphone | 100 | 100 | 96 | 676 ms | 0 | 13 ms |

Aucun échec de mesure (`failures` : 0). JavaScript de la page de connexion (sans cache) : 124 Ko.

**Lecture honnête**
- « Bonnes pratiques 96 » sur les pages connectées : l'avatar Discord (`cdn.discordapp.com`) est refusé par le réseau de ce conteneur (403), ce qui produit une erreur de console. C'est une limite de **cette machine**, pas du site ; à revérifier sur Railway.
- Le poids JS des pages connectées est **sous-estimé** (cache du navigateur conservé entre passes) ; seule la page de connexion est exacte.
- Les pages à permission sensible (administration, finances détaillées) ne sont pas mesurables avec une session minée (fraîcheur 10 s, vérification en direct) : elles ne sont pas dans ce tableau.
- `en-partie`, `progression-saisons` et `erreur-404`, listées dans le filtre, n'ont pas été mesurées dans cette série (le filtre ne les a pas retenues) ; elles l'ont été à la phase 13.6.1 (100/100).
- Le rapport brut est `tools/reports/lighthouse-prod-recette.json` (non commité).
